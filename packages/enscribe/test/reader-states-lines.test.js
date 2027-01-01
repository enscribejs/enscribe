// What each place reads (shorthand-syntax.md, "What each place reads"; design-reader-states-1.md, branch 2): a tag the
// place does not recognize is shown as typed, with a warning that names it, where it stands and its line; a closing tag
// that pairs with nothing is shown as typed too. Which tags a place recognizes comes from the vocabulary. Every input
// here is written for this test.

import assert from 'node:assert/strict';
import { VFile } from 'vfile';
import { buildEnscribePipeline } from '../src/interpreter/index.js';

function render(source) {
  const file = buildEnscribePipeline({ embedResources: false }).processSync(new VFile({ path: '/tmp/states.emd', value: source }));
  const html = String(file);
  const body = (html.match(/<article-body>([\s\S]*?)<\/article-body>/) ?? ['', ''])[1].replace(/\s+/g, ' ');
  return { html, body, warnings: file.messages.map((m) => `${m.line}:${m.column} ${m.reason}`), kinds: file.messages.map((m) => m.ruleId) };
}

/** The line and column where `piece` begins in `source`, as `line:column`. */
function at(source, piece, from = 0) {
  const index = source.indexOf(piece, from);
  assert.ok(index >= 0, `the input holds ${piece}`);
  const before = source.slice(0, index).split('\n');
  return `${before.length}:${before[before.length - 1].length + 1}`;
}

let passed = 0;
const failures = [];
function check(label, fn) {
  try { fn(); passed++; console.log(`PASS: reader-states-lines — ${label}`); }
  catch (err) { failures.push(`${label}\n    ${String(err.message).split('\n')[0]}`); }
}

/** One warning of the kind not-read or no-opening-tag, exactly as said. */
function saysOnce(got, warning) {
  assert.deepEqual(got.warnings.filter((w) => / — (not read inside|closing tag with no opening tag)/.test(w)), [warning], `the warning — ${got.warnings.join(' | ')}`);
}

export function run() {
  // A tag placed at the top of a file, inside a box: shown as typed; the document is not set by it.
  check('a <config> in a box is shown as typed, and sets nothing', () => {
    const src = '<aside>\nIn a box.\n\n<config +toc />\n</aside>\n\n# One\n\nWords.\n';
    const got = render(src);
    assert.match(got.body, /<aside[^>]*> <p>In a box\.<\/p> <p>&#x3C;config \+toc \/><\/p> <\/aside>/, got.body);
    assert.ok(!got.html.includes('enscribe-contents-heading'), 'no contents list');
    saysOnce(got, `${at(src, '<config')} config — not read inside <aside>; shown as typed. A <config> stands at the top of a file.`);
  });
  check('a <meta> in a box is shown as typed; the box keeps its own title', () => {
    const src = '<aside>\n<meta>\n<title | A box title>\n</meta>\n\nIn a box.\n</aside>\n';
    const got = render(src);
    assert.ok(got.body.includes('&#x3C;meta>') && got.body.includes('&#x3C;/meta>'), got.body);
    assert.ok(!got.body.includes('<title-block>'), 'no title block in the box');
    assert.equal(got.warnings.filter((w) => w.includes('meta — not read inside <aside>; shown as typed. A <meta> stands at the top of a file.')).length, 1, got.warnings.join(' | '));
  });
  check('a <library> in a box is shown as typed: it stands only in a tag that holds it', () => {
    const src = '<aside>\n<library bibtex>\n@book{kay, title={Notes}, author={Kay, Ana}, year={2020}}\n</library>\n</aside>\n';
    const got = render(src);
    assert.ok(got.body.includes('&#x3C;library bibtex>'), got.body);
    assert.ok(got.warnings.includes(`${at(src, '<library')} library — not read inside <aside>; shown as typed. A <library> stands only in a <data>.`), got.warnings.join(' | '));
  });

  // A heading is a section: in a place that holds no sections it is its line's words.
  check('a Markdown heading in a quotation is shown as typed', () => {
    const src = '> ## Quoted\n>\n> Words.\n';
    const got = render(src);
    assert.match(got.body, /<blockquote> <p>## Quoted<\/p> <p>Words\.<\/p> <\/blockquote>/, got.body);
    saysOnce(got, `${at(src, '## Quoted')} heading — not read inside a quotation; shown as typed.`);
  });
  check('a Markdown heading in a list item is shown as typed', () => {
    const src = '- ## In a list\n- second\n';
    const got = render(src);
    assert.match(got.body, /<li>## In a list<\/li>/, got.body);
    saysOnce(got, `${at(src, '## In')} heading — not read inside a list item; shown as typed.`);
  });
  check('a heading sign in a note is shown as typed', () => {
    const src = 'Text.<note | <## In a note ##>>\n';
    const got = render(src);
    assert.ok(got.html.includes('&#x3C;## In a note ##>'), got.html.slice(got.html.indexOf('<note-list'), got.html.indexOf('</note-list>')));
    saysOnce(got, `${at(src, '<##')} heading — not read inside <note>; shown as typed.`);
  });
  check('a heading in a box that holds sections is a heading', () => {
    const got = render('<aside>\n# In a box\n\nWords.\n</aside>\n');
    assert.ok(!got.warnings.some((w) => w.includes('not read')), got.warnings.join(' | '));
  });

  // A tag of a kind its holder does not hold, and a tag its holder excludes.
  check('a display in a bold is shown as typed', () => {
    const src = 'A <b | see <math | x> here>.\n';
    const got = render(src);
    assert.match(got.body, /<p>A <b>see &#x3C;math \| x> here<\/b>\.<\/p>/, got.body);
    saysOnce(got, `${at(src, '<math')} math — not read inside <b>, which holds only words; shown as typed.`);
  });
  check('a tag whose kind the vocabulary does not record is read in a bold, as before (#597)', () => {
    const got = render('A <b | see <code | x> and <aside | a box> here>.\n');
    assert.match(got.body, /<b>see <code>x<\/code> and<aside\b/, got.body);
    assert.ok(!got.warnings.some((w) => w.includes('not read')), got.warnings.join(' | '));
  });
  check('a link in a link is shown as typed', () => {
    const src = 'See <a https://x.org | and <a https://y.org | the other>>.\n';
    const got = render(src);
    assert.match(got.body, /<a href="https:\/\/x\.org">and &#x3C;a https:\/\/y\.org \| the other><\/a>/, got.body);
    saysOnce(got, `${at(src, '<a https://y')} a — not read inside <a>, which may not hold it; shown as typed.`);
  });
  check('a cross-reference in a link is shown as typed', () => {
    const src = 'See <a https://x.org | the <xref @fig:a>>.\n';
    const got = render(src);
    assert.ok(got.body.includes('the &#x3C;xref @fig:a>'), got.body);
    saysOnce(got, `${at(src, '<xref')} xref — not read inside <a>, which may not hold it; shown as typed.`);
  });
  check('a link in a cross-reference is shown as typed', () => {
    const src = '<figure #fig:a | A cup.>\n\nSee <xref @fig:a | the <a https://x.org | cup>>.\n';
    const got = render(src);
    assert.ok(got.body.includes('&#x3C;a https://x.org | cup>'), got.body);
    saysOnce(got, `${at(src, '<a https')} a — not read inside <xref>, which may not hold it; shown as typed.`);
  });
  check('a note in a note is shown as typed, and the warning says how to refer to another note', () => {
    const src = 'The wells rise.<note | Measured at dawn.<note | By hand.>>\n';
    const got = render(src);
    assert.ok(got.html.includes('Measured at dawn.&#x3C;note | By hand.>'), 'the inner note, as typed, in the outer');
    assert.ok(!got.html.includes('noteref-2'), 'one note only');
    saysOnce(got, `${at(src, '<note | By')} note — not read inside <note>, which may not hold it; shown as typed. To refer to another note, give that note an id and write <xref @id>.`);
  });
  check('a note in a link stays allowed', () => {
    const got = render('See <a https://x.org | the cup<note | A cup.>>.\n');
    assert.ok(!got.warnings.some((w) => w.includes('not read')), got.warnings.join(' | '));
    assert.ok(got.html.includes('noteref-1'), 'the note has its number');
  });

  // A closing tag that pairs with nothing.
  check('a closing tag with no opener in a line is shown as typed', () => {
    const src = 'Words </b> more.\n';
    const got = render(src);
    assert.match(got.body, /<p>Words &#x3C;\/b> more\.<\/p>/, got.body);
    saysOnce(got, `${at(src, '</b>')} b — closing tag with no opening tag; shown as typed.`);
  });
  check('a closing line with no opener is shown as typed', () => {
    const src = 'Before.\n\n</aside>\n\nAfter.\n';
    const got = render(src);
    assert.match(got.body, /<p>Before\.<\/p> <p>&#x3C;\/aside><\/p> <p>After\.<\/p>/, got.body);
    saysOnce(got, `${at(src, '</aside>')} aside — closing tag with no opening tag; shown as typed.`);
  });

  // Places that are a document of their own, and names the vocabulary does not hold.
  // A minipage excludes <config> (Ariel, 1 January 2027, "B1: Agree no."; shape-tokens.md): one written in it is shown
  // as typed, and the box's run warning is the document's (#958, group D), where it was once lost with the box's run.
  check("a <config> in a minipage's words is shown as typed, and said", () => {
    const got = render('<minipage>\n<config +number-sections />\n\n# A heading\n\nWords.\n</minipage>\n');
    assert.ok(got.warnings.some((w) => w.includes('config — not read inside <minipage>')), got.warnings.join(' | '));
  });
  check('a name the vocabulary does not hold is read as a tag, as before', () => {
    const got = render('<aside>\n<frobnicate | x>\n</aside>\n');
    assert.ok(!got.warnings.some((w) => w.includes('not read')), got.warnings.join(' | '));
    assert.ok(got.warnings.some((w) => /frobnicate/.test(w)), `the run says it is unknown — ${got.warnings.join(' | ')}`);
  });

  // Inside code nothing is a tag (#984), and a box opened in a quotation ends with it (#1114).
  check('a box shows its own closing tag in a fenced block (#984)', () => {
    const got = render('<aside>\nShown:\n\n```\n</aside>\n```\n\nAfter the code.\n</aside>\n\nAfter the box.\n');
    assert.match(got.body, /<aside[^>]*> <p>Shown:<\/p> <pre><code>&#x3C;\/aside>\s*<\/code><\/pre> <p>After the code\.<\/p> <\/aside> <p>After the box\.<\/p>/, got.body);
  });
  check('a box left open in a quotation ends with the quotation (#1114)', () => {
    const got = render('> <aside>\n\nMore.\n');
    assert.match(got.body, /<blockquote><tag-error>\?\?tag: aside — long-form tag has no closing tag\?\?<\/tag-error><\/blockquote> <p>More\.<\/p>/, got.body);
  });

  if (failures.length) throw new Error(`${failures.length} of ${passed + failures.length} reader-states-lines checks do not hold:\n  ${failures.join('\n  ')}`);
}

if (import.meta.url === `file://${process.argv[1]}`) run();
