// What a line of text reads, and how tags pair in it (shorthand-syntax.md, "What each place reads", "Nested same-name
// tags"; design-reader-states-1.md, branch 3; #672, #1120). A line of text (a paragraph's words, a heading's, a table
// cell's) recognizes a tag that sits in a line, a part that the tag holding the line names, and a tag whose kind the
// vocabulary does not record; a long form in a line pairs with its own closing tag, in order. Every input here is
// written for this test.

import assert from 'node:assert/strict';
import { VFile } from 'vfile';
import { buildEnscribePipeline } from '../src/interpreter/index.js';

function render(source) {
  const file = buildEnscribePipeline({ embedResources: false }).processSync(new VFile({ path: '/tmp/line.emd', value: source }));
  const html = String(file);
  const body = (html.match(/<article-body>([\s\S]*?)<\/article-body>/) ?? ['', ''])[1].replace(/\s+/g, ' ');
  return { html, body, warnings: file.messages.map((m) => `${m.line}:${m.column} ${m.reason}`) };
}

/** No tag is flagged and no closing tag is shown as typed. */
function clean(got) {
  assert.ok(!got.html.includes('<tag-error>'), `no tag is flagged — ${got.body}`);
  assert.deepEqual(got.warnings.filter((w) => / — (not read|closing tag with no opening tag|long-form tag has no closing tag)/.test(w)), [], 'nothing is said');
}

let passed = 0;
const failures = [];
function check(label, fn) {
  try { fn(); passed++; console.log(`PASS: reader-states-line — ${label}`); }
  catch (err) { failures.push(`${label}\n    ${String(err.message).split('\n')[0]}`); }
}

export function run() {
  // ── Tags pair in order in a line (#672) ──
  check('a bold in a bold pairs in order', () => {
    const got = render('C <b>outer <b>inner</b> rest</b> end.\n');
    clean(got);
    assert.match(got.body, /<p>C <b>outer <b>inner<\/b> rest<\/b> end\.<\/p>/, got.body);
  });
  check('a closing tag in backticks is words: a bold holds a code span that shows it', () => {
    const got = render('A <b>see `</b>` here</b> end.\n');
    clean(got);
    assert.match(got.body, /<p>A <b>see <code>&#x3C;\/b><\/code> here<\/b> end\.<\/p>/, got.body);
  });
  check('a bold in a bold pairs in order across the paragraph\'s line breaks', () => {
    const got = render('A <b>outer\n<b>inner</b>\nrest</b> end.\n');
    clean(got);
    assert.match(got.body, /<b>outer <b>inner<\/b> rest<\/b> end\./, got.body);
  });
  check('tags of other names inside are the bold\'s words, as before', () => {
    const got = render('A <b>x<i>i</i>y</b> end.\n');
    clean(got);
    assert.match(got.body, /<b>x<i>i<\/i>y<\/b> end\./, got.body);
  });
  check('a price in a bold keeps the bold\'s closing tag', () => {
    const got = render('It costs <b>$5</b> and $6.\n');
    clean(got);
    assert.match(got.body, /<b>\$5<\/b> and \$6\./, got.body);
  });
  check('a code tag in a bold is read whole: its closing tag of the bold is code', () => {
    const got = render('A <b>see <code></b></code> here</b> end.\n');
    clean(got);
    assert.match(got.body, /<b>see <code>&#x3C;\/b><\/code> here<\/b> end\./, got.body);
  });
  check('a backtick in a kept long form says nothing about the words after it: the note closes', () => {
    const got = render('Words<note>See <inline-code>a `> b</inline-code> here.</note> end.\n');
    clean(got);
    assert.ok(got.html.includes('See <code>a `> b</code> here.') || got.html.includes('See <code>a `&#x3E; b</code> here.'), 'the note holds the code and its words');
  });
  check('an escaped opener of the name is words, and does not count', () => {
    const got = render('A <b>a \\<b> c</b> end.\n');
    clean(got);
    assert.match(got.body, /<b>a &#x3C;b> c<\/b> end\./, got.body);
  });
  check('a link with no closing tag of its own shows its address; the next link keeps its words', () => {
    const got = render('See <a https://x.org> and <a https://y.org>the other</a>.\n');
    assert.match(got.body, /<a href="https:\/\/x\.org">https:\/\/x\.org<\/a> and <a href="https:\/\/y\.org">the other<\/a>\./, got.body);
    assert.deepEqual(got.warnings.filter((w) => / — not read/.test(w)), [], 'no link stands in a link');
  });
  check('a link written in a link is shown as typed, opening and closing tags alike, inside the outer link', () => {
    const got = render('See <a https://x.org>outer <a https://y.org>inner</a> rest</a>.\n');
    assert.match(got.body, /<a href="https:\/\/x\.org">outer &#x3C;a https:\/\/y\.org>inner&#x3C;\/a> rest<\/a>\./, got.body);
    assert.ok(got.warnings.some((w) => w.includes('a — not read inside <a>, which may not hold it; shown as typed.')), got.warnings.join(' | '));
  });

  // ── What a line of text reads (#1120) ──
  check('a <title> in a sentence is shown as typed, with a warning (#1120)', () => {
    const got = render('Words <title | In a line> more words.\n');
    assert.match(got.body, /<p>Words &#x3C;title \| In a line> more words\.<\/p>/, got.body);
    assert.ok(got.warnings.includes('1:7 title — not read in a line of text; shown as typed. A <title> stands only in a tag that holds it.'), got.warnings.join(' | '));
  });
  check('a <title> in a table cell is shown as typed, with a warning (#1120)', () => {
    const got = render('| a | b |\n|---|---|\n| <title>In a cell</title> | x |\n');
    assert.match(got.body, /<td>&#x3C;title>In a cell&#x3C;\/title><\/td>/, got.body);
    assert.ok(got.warnings.some((w) => w.startsWith('3:3 title — not read in a line of text; shown as typed.')), got.warnings.join(' | '));
  });
  check('a <title> in a quotation is shown as typed, with a warning (#1120)', () => {
    const got = render('> Words <title | In a quote> more.\n');
    assert.match(got.body, /<blockquote> <p>Words &#x3C;title \| In a quote> more\.<\/p> <\/blockquote>/, got.body);
    assert.ok(got.warnings.some((w) => w.startsWith('1:9 title — not read')), got.warnings.join(' | '));
  });
  check('a <config> in a sentence is shown as typed and sets nothing', () => {
    const got = render('Words <config +toc /> more.\n\n# One\n\nText.\n');
    assert.match(got.body, /<p>Words &#x3C;config \+toc \/> more\.<\/p>/, got.body);
    assert.ok(!got.html.includes('enscribe-contents-heading'), 'no contents list');
    assert.ok(got.warnings.includes('1:7 config — not read in a line of text; shown as typed. A <config> stands at the top of a file.'), got.warnings.join(' | '));
  });
  check('a section tag in a sentence is shown as typed, not marked', () => {
    const got = render('Words <section | A heading> more.\n');
    assert.match(got.body, /<p>Words &#x3C;section \| A heading> more\.<\/p>/, got.body);
    assert.ok(!got.html.includes('<tag-error>'), 'no mark');
    assert.ok(got.warnings.includes('1:7 section — not read in a line of text; shown as typed.'), got.warnings.join(' | '));
  });
  check('in a strict mode that turns the signs off, a heading sign in a sentence is words by the mode, with no warning of the reader', () => {
    const got = render('<config strict-mode=canonical />\n\nWords and a sign <# like this #> in them.\n');
    assert.ok(got.body.includes('&#x3C;# like this #>'), got.body);
    assert.deepEqual(got.warnings.filter((w) => / — not read/.test(w)), [], got.warnings.join(' | '));
  });
  check('a display in a paragraph is a display, as before', () => {
    const got = render('Words <display-math | x^2> more.\n');
    clean(got);
    assert.ok(got.body.includes('<display-math>'), got.body);
  });
  check('a display in a footnote\'s paragraph is a display: a footnote holds more than words', () => {
    const got = render('Words<note | see <display-math | x^2> here>.\n');
    clean(got);
    assert.ok(got.html.includes('<display-math>'), 'the display is drawn in the note');
  });
  check('a part the line\'s tag names is read: a <caption> in a figure\'s words', () => {
    const got = render('<figure #fig:a src=a.png | <caption | A cup.> >\n');
    clean(got);
    assert.match(got.body, /<figcaption>[\s\S]*A cup\./, got.body);
  });
  check('a part the line\'s tag names is read: a <title> in a <meta>\'s words', () => {
    const got = render('<meta type=article | <title | The title> >\n\nWords.\n');
    clean(got);
    assert.ok(/<h1[^>]*>\s*The title\s*<\/h1>|<article-title[^>]*>[\s\S]*The title/.test(got.html), 'the title is the document\'s');
  });

  // ── Every sign is asked of its place as its tag is (reply 91, (A); #1140) ──
  check('a display sign in a bold is shown as typed, as <math> there is', () => {
    const got = render('A <b | a <$$ x^2 $$> b> c.\n');
    assert.match(got.body, /<b>a &#x3C;\$\$ x\^2 \$\$> b<\/b>/, got.body);
    assert.ok(got.warnings.includes('1:10 display-math — not read inside <b>, which holds only words; shown as typed.'), got.warnings.join(' | '));
  });
  check('a display sign holding a > is shown as typed up to its own closer', () => {
    const got = render('A <b | a <$$ x > y $$> b> c.\n');
    assert.match(got.body, /<b>a &#x3C;\$\$ x > y \$\$> b<\/b>/, got.body);
  });
  check('Markdown\'s $$ in a bold is the display sign written Markdown\'s way: shown as typed', () => {
    const got = render('A <b | a $$x^2$$ b> c.\n');
    assert.match(got.body, /<b>a \$\$x\^2\$\$ b<\/b>/, got.body);
    assert.ok(got.warnings.some((w) => w.startsWith('1:10 display-math — not read inside <b>')), got.warnings.join(' | '));
  });
  check('Markdown\'s $$ over lines in a bold is shown as typed, with one run warning', () => {
    const got = render('<b>\n$$\nx^2\n$$\n</b>\n');
    assert.ok(!got.body.includes('<display-math>'), got.body);
    assert.ok(/\$\$\s*x\^2\s*\$\$/.test(got.body), got.body);
    assert.equal(got.warnings.filter((w) => w.includes('display-math — not read')).length, 1, got.warnings.join(' | '));
  });
  check('a display sign in a paragraph is a display, as before', () => {
    const got = render('Words <$$ x^2 $$> more.\n');
    clean(got);
    assert.ok(got.body.includes('<display-math>'), got.body);
  });
  check('a note sign in a note is shown as typed, as <note> there is', () => {
    const got = render('Words<note | a <^ inner> b>.\n');
    assert.ok(got.html.includes('a &#x3C;^ inner> b'), 'the inner sign stands in the note as typed');
    assert.ok(got.warnings.some((w) => w.includes('note — not read inside <note>, which may not hold it; shown as typed. To refer to another note, give that note an id and write <xref @id>.')), got.warnings.join(' | '));
  });
  check('an inline formula sign and a code sign in a bold are read: their tags sit in a line', () => {
    const got = render('A <b | a <$ x $> and <` y `> b> c.\n');
    clean(got);
    assert.ok(got.body.includes('katex') && got.body.includes('<code>'), got.body);
  });

  // ── A note that refers to another note (reply 89) ──
  check('a note refers to another note by its label', () => {
    const got = render('Words <note #note:dawn | Measured at dawn.> and more <note | As in <xref @note:dawn>.>.\n');
    clean(got);
    assert.deepEqual(got.warnings.filter((w) => /target-not-found|not read/.test(w)), [], got.warnings.join(' | '));
    assert.match(got.html, /<li id="note-2">[\s\S]*?As in <a href="#note:dawn" class="xref">note 1<\/a>\./, 'the second note links to the first');
  });

  if (failures.length) {
    throw new Error(`${failures.length} of ${passed + failures.length} reader-states-line checks do not hold:\n  ${failures.join('\n  ')}`);
  }
}
