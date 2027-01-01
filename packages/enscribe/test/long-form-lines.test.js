// #596 — a long form whose closer starts a later line.
//
// notes/specs/shorthand-syntax.md, "Long-form tags", "A long form whose closer starts a later line": a
// long form holds everything from its opener to its closer, which stands on the opener's line or at the
// start of a later line. At block position a tag that does not sit in a line holds everything up to that
// closer, blank lines included, whether text follows its opener or not; with none it is unclosed and
// flagged. A tag that sits in a line of text is never a block: its opener alone on its line holds the
// paragraph open to its closer, and with none it is the tag with no content, as in a line of text.
// In a line, an opener with text after it and no closer on its line is a tag with no content, as before.
//
// Every input was written for #596 (the ruling's input and the cases recorded on the issue, retyped).
// Each check is recorded and the file fails at the end, so a run shows every check that does not hold.

import { buildEnscribePipeline, liftToCanonicalMdast } from '../src/interpreter/index.js';
import { VOCABULARY } from '@enscribejs/ehtml';

const L = (...lines) => lines.join('\n') + '\n';
const render = (src) => String(buildEnscribePipeline({ embedResources: false }).processSync(src));
// Whitespace between tags, and at a paragraph's edges, is the formatter's.
const squash = (s) => s.replace(/>\s+</g, '><').replace(/\s+/g, ' ').replace(/<p> /g, '<p>').replace(/ <\/p>/g, '</p>').trim();
const region = (src, name) => {
  const m = render(src).match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`));
  return m ? squash(m[1]) : '';
};
const body = (src) => region(src, 'article-body');
const shape = (nodes) => (nodes ?? []).map((n) => {
  if (n.type === 'enscribeTag') return `<${n.tagname}>${Array.isArray(n.content) && n.content.length ? `[${shape(n.content)}]` : ''}`;
  if (n.type === 'paragraph') return `p[${shape(n.children)}]`;
  if (n.type === 'text') return JSON.stringify(n.value.trim());
  return n.type;
}).join(' ');

const failures = [];
let passed = 0;
function check(label, fn) {
  try {
    fn();
    passed++;
  } catch (e) {
    failures.push(`${label}\n    ${e.message}`);
  }
}
function equal(got, want, what) {
  if (got !== want) throw new Error(`${what}\n      got:  ${got}\n      want: ${want}`);
}
function ok(cond, what) {
  if (!cond) throw new Error(what);
}

const LIBRARY = L('<data>', '<library |', '@book{knuth84, author = {Knuth, Donald E.}, title = {The TeXbook}, publisher = {Addison-Wesley}, year = 1984}', '>', '</data>');
const NOTE_MARK = '<sup id="noteref-1" data-note-id="note-1"><a href="#note-1">1</a></sup>';

// ─── At block position: a tag that does not sit in a line ─────────────────────────────────────

check('the ruling: text after the opener, the closer on a line of its own after blank lines', () => {
  equal(body(L('<details><summary>Click</summary>', '', 'Hidden text.', '', '</details>')),
    '<details><summary>Click</summary><p>Hidden text.</p></details>', 'one collapsible section holding both');
});
check('the glossary of #482: text after the opener; it stands in the back matter, holding its entry', () => {
  // The book's foot links set aside (`-page-navigation`): a book written as one file shows its lists, and this check is
  // about what its chapter holds.
  const src = L('<meta type=book>\n<title | B>\n</meta>', '', '<config -page-navigation />', '', '<chapter | One>', '', 'Text.', '',
    '<glossary #gl:terms>Terms of Art', '<glossary-entry #term:alpha>', '<dt | Alpha>', '<dd | The first letter.>', '</glossary-entry>', '</glossary>');
  const html = squash(render(src));
  ok(/<book-back><book-part id="gl:terms" book-part-type="glossary">[\s\S]*<glossary-entry id="term:alpha">/.test(html), `the glossary is in the back matter, with its entry: ${html.slice(html.indexOf('<book-body>'))}`);
  ok(!/<\/glossary>/.test(html), 'no closing tag is left as raw HTML');
  // The book part's title block, the element its vocabulary file names for the page (#878), set aside.
  const block = VOCABULARY.meta.html_output.element;
  equal(region(src, 'book-body').replace(new RegExp(`<${block}>.*?</${block}>`), ''), '<book-part book-part-type="chapter" id="sec:one"><p>Text.</p></book-part>', 'chapter One holds only its text');
});
check('an opener with text after it and no closer: unclosed, flagged, and the rest still renders', () => {
  equal(body(L('<aside>Some words with no closer.', '', 'Next paragraph.')),
    '<tag-error>??tag: aside — long-form tag has no closing tag??</tag-error><p>Some words with no closer.</p><p>Next paragraph.</p>', 'the page');
});

// ─── A tag that sits in a line of text, its opener alone on its line ─────────────────────────

check('the bold on lines of its own, between blank lines, is a paragraph holding the bold', () => {
  const src = L('Before.', '', '<b>', 'Warning.', '</b>', '', 'After.');
  equal(shape(liftToCanonicalMdast(src).children), 'p["Before."] p[<b>["Warning."]] p["After."]', 'the tree');
  equal(body(src), '<p>Before.</p><p><b>Warning.</b></p><p>After.</p>', 'the page');
});
check('the bold on lines of its own inside a paragraph stays in that paragraph', () => {
  equal(body(L('Before', '<b>', 'Warning.', '</b>', 'after.')), '<p>Before <b>Warning.</b> after.</p>', 'one paragraph');
});
check('a footnote on lines of its own between paragraphs, holding a blank line: a paragraph holding its marker', () => {
  const src = L('<meta type=article>', '<title | Probe>', '</meta>', '', 'Alpha.', '', '<note>', 'First words.', '', '<$$ x^2 + y^2 $$>', '</note>', '', 'Omega.');
  equal(body(src), `<p>Alpha.</p><p>${NOTE_MARK}</p><p>Omega.</p>`, 'the page');
  const notes = region(src, 'note-list');
  ok(notes.includes('<p><sup>1</sup> First words.</p>') && notes.includes('<display-math>'), `the note holds its words, its number in their paragraph (#816), and its equation: ${notes}`);
});
check('words after the closer go on with the paragraph', () => {
  equal(body(L('<note>', 'A remark.', '</note> Then more.')), `<p>${NOTE_MARK} Then more.</p>`, 'the page');
});
// These documents write no list of references, so no list holds the work: `data-refs="-"` (reply 39-87).
check('a citation alone on a line, with no closer, is the citation in a paragraph', () => {
  equal(body(L('A sentence first.', '', '<cite @knuth84>', '', 'A sentence after.', '', LIBRARY)),
    '<p>A sentence first.</p><p><cite class="cite" data-keys="knuth84" data-refs="-">(Knuth, 1984)</cite></p><p>A sentence after.</p>', 'the page');
});
check('a citation alone on a line, with no closer, reads its arguments as it does in a line of text', () => {
  const alone = body(L('<cite @knuth84, p. 42>', '', LIBRARY));
  const inLine = body(L('See <cite @knuth84, p. 42> here.', '', LIBRARY)).match(/<cite[^>]*>.*?<\/cite>/)?.[0];
  ok(inLine && inLine.includes('p. 42'), `the citation in a line keeps its page: ${inLine}`);
  equal(alone, `<p>${inLine}</p>`, 'the same citation, in a paragraph');
});
check('a citation alone on a line inside a sentence, with no closer, stays in the sentence', () => {
  equal(body(L('This was first shown by', '<cite @knuth84>', 'and later confirmed.', '', LIBRARY)),
    '<p>This was first shown by <cite class="cite" data-keys="knuth84" data-refs="-">(Knuth, 1984)</cite> and later confirmed.</p>', 'one paragraph');
});
check('a link with no text alone on a line is the link, showing its address', () => {
  equal(body(L('<a https://example.org>')), '<p><a href="https://example.org">https://example.org</a></p>', 'the page');
});

// ─── An opener alone on its line, never closed: unfinished unless its arguments say what it means ──
// (reply 35-2): `<cite @key>` and `<a https://…>` are tags with no content, as in a line of text; `<note>` and
// `<b>`, with nothing after their name, are unfinished, and flagged where they open, as on main.

check('a footnote opened alone on its line and never closed is flagged where it opens', () => {
  const page = body(L('<note>', 'A note opened on its own line and never closed.', '', 'Next paragraph.'));
  equal(page, '<p><tag-error>??tag: note — long-form tag has no closing tag??</tag-error> A note opened on its own line and never closed.</p><p>Next paragraph.</p>', 'the page');
  ok(!page.includes('noteref'), 'no empty footnote marker');
});
// A tag whose content is a language of its own (a formula, code) is unfinished even with arguments: its words are its
// content, and no argument stands for them (#482). Read before as an empty display, with no flag.
check('a display opened alone on its line with a label and never closed is flagged where it opens', () => {
  const page = body(L('A.', '', '<display-math #eqn:u>', 'a = b', '', 'B.'));
  ok(page.includes('??tag: display-math — long-form tag has no closing tag??'), `flagged — ${page}`);
  ok(!/<display-math id="eqn:u"/.test(page), `no empty display — ${page}`);
});
check('inline math opened alone on its line with a class and never closed is flagged where it opens', () => {
  const page = body(L('A.', '', '<inline-math .k>', 'x', '', 'B.'));
  ok(page.includes('??tag: inline-math — long-form tag has no closing tag??'), `flagged — ${page}`);
});
check('a bold opened alone on its line and never closed is flagged where it opens', () => {
  equal(body(L('Words.', '', '<b>', 'Bold opened and never closed.', '', 'Next paragraph.')),
    '<p>Words.</p><p><tag-error>??tag: b — long-form tag has no closing tag??</tag-error> Bold opened and never closed.</p><p>Next paragraph.</p>', 'the page');
});

// ─── In a line: a line break inside a paragraph means nothing (reply 35-2) ──────────────────────

check('a bold opened in a line closes on the next line of its paragraph', () => {
  equal(body(L('before <b>some bold words', 'that wrap to the next line</b> and after.')),
    '<p>before <b>some bold words that wrap to the next line</b> and after.</p>', 'the page');
});
check('a long form opened in a line may run over any number of lines (three made the parser throw)', () => {
  equal(body(L('Text <b>one', 'two', 'three', 'four</b> end, <i>a', 'b', 'c</i> too.')), '<p>Text <b>one two three four</b> end, <i>a b c</i> too.</p>', 'the page');
  equal(body(L('> q <b>one', '> two', '> three</b> end')), '<blockquote><p>q <b>one two three</b> end</p></blockquote>', 'in a quotation');
  equal(body(L('a <code>x', '  y', 'z</code> b')), '<p>a <code>x y z</code> b</p>', 'raw text');
  ok(/one two three/.test(region(L('A<note>one', 'two', 'three</note> b.'), 'note-list')), 'a note');
});
check('a formula tag opened in a line holds its paragraph to its closer, as $$ does; a blank line ends it (#967)', () => {
  // The formula's words, as the tree holds them: a formula tag's content is kept as typed.
  const formula = (src) => {
    let words = null;
    (function walk(n) { if (n?.type === 'enscribeTag' && n.tagname === 'display-math') words ??= n.content; for (const c of n?.children ?? (Array.isArray(n?.content) ? n.content : [])) walk(c); })(liftToCanonicalMdast(src));
    return typeof words === 'string' ? words : null;
  };
  const oneParagraph = (page) => /^<p>Words <display-math[\s\S]*<\/display-math> (after|end)\.<\/p>$/.test(page) && !page.includes('<ul>') && !page.includes('<tag-error>');
  // The issue's input: the row that begins with + is the formula's, and the words after the closer go on.
  const issue = L('Words <display-math gather>', 'a \\\\', '+ c', '</display-math> after.');
  ok(oneParagraph(body(issue)), `the issue's input, one paragraph holding the display: ${body(issue)}`);
  ok(/\+ c/.test(formula(issue) ?? ''), `the + row is the formula's: ${formula(issue)}`);
  // Words after the opener, and an environment tag with a row that begins with -.
  ok(oneParagraph(body(L('Words <display-math gather> a \\\\', '+ c', '</display-math> after.'))), 'words after the opener');
  ok(oneParagraph(body(L('Words <align>', 'a &= b \\\\', '- c', '</align> end.'))), 'an environment tag, a row that begins with -');
  // Never closed (reply 57 to session 41, (d)). Its words on its opener's line alone: it is unclosed, as one that held
  // lines is, so it is flagged where it opens, and the words after it read as words (markdown-cell-in-place took out
  // #967's fallback, which made it an empty formula with no warning, #958). An opener that ends its paragraph is a tag
  // with no content, as any long form's is (#1096).
  const open = body(L('Words <display-math> x', '', 'Next paragraph.'));
  ok(/^<p>Words <tag-error>[\s\S]*no closing tag[\s\S]*<\/tag-error> ?x<\/p><p>Next paragraph\.<\/p>$/.test(open) && !open.includes('<display-math>'), `never closed, on its line: flagged where it opens, the words, then the next paragraph: ${open}`);
  for (const end of [L('Words <display-math>', '', 'Next.'), L('Words <display-math>')]) {
    ok(/^<p>Words <display-math>[\s\S]*<\/display-math><\/p>/.test(body(end)) && !body(end).includes('<tag-error>'), `an opener that ends its paragraph is an empty formula, as before: ${body(end)}`);
  }
  // Its words past a line ending: it held those lines, so it is flagged where it opens, and the lines it held read again
  // as on main: a block on the next line is a block. The closing tag after the blank line pairs with no opening tag, and
  // is shown as typed (shorthand-syntax.md, "What each place reads").
  const blank = body(L('Words <display-math>', 'x', '', 'y', '</display-math> after.'));
  ok(blank.includes('<tag-error>') && /<p>y &#x3C;\/display-math> after\.<\/p>$/.test(squash(blank)), `a blank line inside: a flag, then the next paragraph as on main: ${blank}`);
  const list = body(L('Words <display-math> x', '- item one', '- item two'));
  ok(/^<p>Words <tag-error>[\s\S]*<\/tag-error> x<\/p><ul><li>item one<\/li><li>item two<\/li><\/ul>$/.test(squash(list)), `a list on the line after an unclosed opener is a list: ${squash(list)}`);
  ok(/<\/tag-error><\/p><ul><li>item<\/li><\/ul>$/.test(squash(body(L('Use <math>', '- item')))), `an opener that ends its line, then a list: ${squash(body(L('Use <math>', '- item')))}`);
  // A formula tag in its pipe form in a table's cell, its bar written \| as a cell asks: a cell is one line, so it holds
  // nothing, and reads as on main, its formula's TeX included (reply 54, reply 56 to session 41).
  const cell = (tag) => body(L('| A | B |', '|---|---|', `| North | ${tag} |`));
  // Each formula's words as the page shows them (KaTeX writes no TeX annotation here): its text, without white space.
  const tex = (page) => [...page.matchAll(/<(display-math|inline-math)[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => m[2].replace(/<[^>]+>/g, '').replace(/[\u200b\s]+/g, ''));
  for (const [tag, want, words] of [['<math #eq:c \\| z=3>', /<display-math id="eq:c">/, ['z=3(1)']], ['<math \\| z=3>', /<display-math>/, ['z=3']],
    ['<inline-math \\| z=3>', /<inline-math>/, ['z=3']], ['<math \\| z=3> km', /<\/display-math> km/, ['z=3']],
    ['<math \\| z=3> and <math \\| y=2>', /<\/display-math> and <display-math>/, ['z=3', 'y=2']]]) {
    const page = cell(tag);
    ok(want.test(page) && JSON.stringify(tex(page)) === JSON.stringify(words) && !page.includes('<tag-error>'), `${tag} in a table's cell is its formula, ${words.join(' and ')} (a labelled display shows its number): ${page.slice(0, 400)}`);
  }
  // On its opener's line, words after the opener stay there (the opener, never closed, is flagged), and a heading keeps
  // its words and its address.
  for (const rest of ['- a', '# a', '> a']) {
    const page = body(L(`Words <display-math> ${rest}`, '', 'Next.'));
    ok(page.startsWith('<p>Words <tag-error>') && new RegExp(`</tag-error> ?${rest}</p>`).test(page) && page.endsWith('<p>Next.</p>') && !page.includes('<display-math>'), `the words after the opener stay on its line: ${page}`);
  }
  // The review of the fallback's first removal: a heading's words after the flag are read, not shown as typed; and an
  // opener followed only by spaces ends its text, so it is a tag with no content, as any long form's is (#1096).
  const readHeading = squash(body(L('# The <math> x *term* <b | bold> `c`', '', 'Words.')));
  ok(/<\/tag-error> ?x <i>term<\/i> ?<b>bold<\/b> ?<code>c<\/code>/.test(readHeading), `a heading's words after the flag are read: ${readHeading.slice(0, 300)}`);
  const spaces = body(L('Words <math> ', '', 'Next.'));
  ok(!spaces.includes('<tag-error>') && spaces.includes('<display-math>'), `an opener followed only by spaces ends its text: ${spaces}`);
  const heading = body(L('# The <math> x term in context', '', 'Words.'));
  ok(heading.includes('id="sec:the-x-term-in-context"') && /<\/tag-error> ?x term in context ?<\/h2>/.test(squash(heading)) && !heading.includes('<display-math>'), `a heading keeps its words and its address: ${squash(heading).slice(0, 300)}`);
  // Other tags in a line keep their rule: code across lines, code whose words come from a dataset, a bold.
  equal(body(L('a <code>x', '  y', 'z</code> b')), '<p>a <code>x y z</code> b</p>', 'code across lines, as before');
  ok(body(L('Before <b>some', '- text</b> after.')).includes('<ul>'), 'a bold opened in a line keeps the rule for tags in a line');
});
check('in a quotation, an italic opened in a line closes on its next line', () => {
  equal(body(L('> A quoted <i>paragraph whose italic', '> wraps</i> and ends.')),
    '<blockquote><p>A quoted <i>paragraph whose italic wraps</i> and ends.</p></blockquote>', 'the page');
});
check('in a list item, a bold opened in a line closes on its next line', () => {
  equal(body(L('- A list item <b>whose bold', '  wraps</b> and ends.')),
    '<ul><li>A list item <b>whose bold wraps</b> and ends.</li></ul>', 'the page');
});
check('a wrapped long form pairs as the same words on one line do (the first closer of its name)', () => {
  const wrapped = body(L('See <a https://x.org> and <a https://y.org>the other', 'link</a>.'));
  equal(wrapped, body(L('See <a https://x.org> and <a https://y.org>the other link</a>.')), 'the same page');
});
check('a tag left without its closer in a line does not hold its paragraph: a note after it keeps both its paragraphs', () => {
  const src = L('See <a https://x.org>', 'and a note<note | one', '', 'two> end.');
  equal(body(src), `<p>See <a href="https://x.org">https://x.org</a> and a note${NOTE_MARK} end.</p>`, 'the page');
  const notes = region(src, 'note-list');
  ok(/<p><sup>1<\/sup> one<\/p>/.test(notes) && /<p>two <a [^>]*>↩<\/a><\/p>/.test(notes), `the note holds both paragraphs, its number in the first and its arrow in the last (#816): ${notes}`);
});
check('in a line, a closer after a blank line is not reached (#669): the opener is left open (#1096)', () => {
  // The closer pairs with no opening tag in its paragraph, and is shown as typed.
  equal(body(L('A <b>words', '', 'more</b> end.')), '<p>A <tag-error>??tag: b — long-form tag has no closing tag??</tag-error>words</p><p>more&#x3C;/b> end.</p>', 'the page');
});
check('in a line, an opener with no closer in its paragraph is left open: its flag, then its words (#1096)', () => {
  equal(body(L('Before <b>some text and the rest.')), '<p>Before <tag-error>??tag: b — long-form tag has no closing tag??</tag-error>some text and the rest.</p>', 'the page');
});

// #810 — an opener that ends its line in the middle of a paragraph (words before it, none after) holds everything up
// to its closer later in its paragraph, as an opener with words after it does; with none there, a tag with no content.
check('#810: a footnote whose opener ends its line inside a sentence holds its words', () => {
  const src = L('Four<note>', 'long form', '</note> here.');
  equal(body(src), `<p>Four${NOTE_MARK} here.</p>`, 'the sentence keeps the marker and goes on after the closer');
  ok(region(src, 'note-list').includes('long form'), `the footnote holds its words: ${region(src, 'note-list')}`);
});
check('#810: a bold whose opener ends its line inside a sentence holds its words', () => {
  equal(body(L('Five <b>', 'bold words', '</b> here.')), '<p>Five <b>bold words</b> here.</p>', 'one bold across the line breaks');
});
check('#810: code whose opener ends its line inside a sentence holds its text', () => {
  const page = body(L('Six<code>', 'a > b', '</code> here.'));
  // The code keeps its line breaks, as typed; the page's formatter folds the space after the closer into the last one,
  // as it does for code whose opener has words after it (on main too): a reader sees one space, inside the code's box.
  ok(/^<p>Six<code>\s*a > b\s*<\/code> ?here\.<\/p>$/.test(page), `the code holds its text, the sentence goes on: ${page}`);
});
check('#810: with no closer in its paragraph, such an opener is left open (#1096)', () => {
  equal(body(L('Text <b>', 'more words.')), '<p>Text <tag-error>??tag: b — long-form tag has no closing tag??</tag-error> more words.</p>', 'its flag, the line break as a space, the words after it');
});
check('#810: the closer after a blank line is not reached (#669)', () => {
  const page = body(L('Four<note>', 'words', '', '</note> here.'));
  ok(!page.includes('<p>Four<sup') || !region(L('Four<note>', 'words', '', '</note> here.'), 'note-list').includes('words'), `the footnote does not reach past the blank line: ${page}`);
});

// #811 — at block position, words after the closer on its line begin a paragraph, as if they began the next line.
check('#811: a tag written right after a block\'s closer is read, as it is after a space', () => {
  const tight = body(L('<aside>', 'A side note.', '</aside><b | Next> sentence.'));
  const spaced = body(L('<aside>', 'A side note.', '</aside> <b | Next> sentence.'));
  ok(tight.endsWith('</aside><p><b>Next</b> sentence.</p>'), `the box, then the paragraph with its bold: ${tight}`);
  equal(tight, spaced, 'the same page as with a space after the closer');
});
check('#811: the paragraph after the closer begins at its first word, not one character late', () => {
  const src = L('<aside>', 'A side note.', '</aside><b | Next> sentence.');
  const para = liftToCanonicalMdast(src).children.find((n) => n.type === 'paragraph');
  equal(para?.position?.start?.offset, src.indexOf('<b | Next>'), 'where the paragraph starts in the source');
});
check('#811: the words after the closer and the next line are one paragraph', () => {
  equal(body(L('<aside>', 'A.', '</aside>Words', 'go on here.')), '<aside class="frameable-border"><p>A.</p></aside><p>Words go on here.</p>', 'one paragraph after the box');
});
check('#811: spaces alone after the closer change nothing', () => {
  equal(body(L('<aside>', 'A.', '</aside>  ', '', 'After.')), '<aside class="frameable-border"><p>A.</p></aside><p>After.</p>', 'the box, then the paragraph after the blank line');
});
check('#811: words after a list\'s closer', () => {
  const page = body(L('<list>', '<li> one', '</list>Then words.'));
  ok(/<\/ul><p>Then words\.<\/p>$/.test(page), `the list, then the paragraph: ${page}`);
});

// #811, the review: the words after a block's closer are read as a line's are.
check('#811: a heading written after a block\'s closer is a heading', () => {
  ok(/<\/aside><section[^>]*>\s*<section-title>\s*<h2>Heading<\/h2>/.test(body(L('<aside>', 'A.', '</aside># Heading', '', 'Body.'))), `the box, then the heading: ${body(L('<aside>', 'A.', '</aside># Heading', '', 'Body.'))}`);
});
check('#811: a table written after a block\'s closer is a table', () => {
  const page = body(L('<aside>', 'A.', '</aside>| a | b |', '|---|---|', '| 1 | 2 |'));
  ok(/<\/aside><table[\s>]/.test(page) && page.includes('<td>1</td>'), `the box, then the table: ${page}`);
});
check('#811: a comment written after a block\'s closer leaves no empty paragraph', () => {
  const page = body(L('<aside>', 'A.', '</aside><!-- c -->', '', 'After.'));
  ok(!page.includes('<p></p>'), `no empty paragraph: ${page}`);
});
check('#811: a list item\'s marker after a block\'s closer is a word, a list item only begins a line', () => {
  const page = body(L('<aside>', 'A.', '</aside>- item'));
  ok(page.endsWith('<p>- item</p>'), `a paragraph holding the marker: ${page}`);
});

if (failures.length) {
  console.error(`FAIL: ${failures.length} of ${passed + failures.length} long-form-lines (#596) checks do not hold:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`PASS: long-form-lines (#596) — ${passed} checks: a long form whose closer starts a later line holds everything up to it, at block position and, for a tag that sits in a line, as part of a paragraph`);
