// #483 — a tag that sits in a line of text never changes whether a line is a paragraph.
//
// notes/specs/shorthand-syntax.md, "A tag that sits in a line of text": only a blank line starts a
// new paragraph. A line that holds only a tag which sits in a line of text (its vocabulary entry
// declares `source_position: inline`) is paragraph text, as the words in it would be; on the line
// under or over a paragraph's line it continues that paragraph. Every other tag that fills its line
// is a block, as before. The rule is decided where a line is read, so the tree is right from the
// parse: every check reads the lifted tree (`liftToCanonicalMdast`, the parse + recursive content +
// gate) or the rendered body, in every position a line can stand.
//
// Every input was written for #483. Each check is recorded and the file fails at the end, so a run
// shows every check that does not hold.

import { buildEnscribePipeline, liftToCanonicalMdast, INLINE_TAGNAMES, innerReader } from '../src/interpreter/index.js';
import { canonicalTagname } from '../src/interpreter/plugins/normalize-to-canonical.js';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { enscribeParser } from '../src/parser/index.js';
import { makeCellReader } from '../src/interpreter/lib/parse-inline.js';
import { recoverUnclosed } from '../src/interpreter/plugins/recover-unclosed-tags.js';

const L = (...lines) => lines.join('\n') + '\n';
const render = (src) => String(buildEnscribePipeline({ embedResources: false }).processSync(src));
const body = (src) => {
  const html = render(src);
  const m = html.match(/<article-body>([\s\S]*?)<\/article-body>/);
  return (m ? m[1] : html).replace(/\s*\n\s*/g, ' ').trim();
};
const notesOf = (src) => {
  const m = render(src).match(/<note-list[\s\S]*?<\/note-list>/);
  return (m ? m[0] : '').replace(/\s*\n\s*/g, ' ');
};
// The shape of a lifted tree: `p[…]` for a paragraph, `<name>` for a tag (its content in brackets
// when parsed), `"…"` for text, the type otherwise.
const shape = (nodes) => (nodes ?? []).map((n) => {
  if (n.type === 'enscribeTag') return `<${n.tagname}>${Array.isArray(n.content) && n.content.length ? `[${shape(n.content)}]` : ''}`;
  if (n.type === 'paragraph') return `p[${shape(n.children)}]`;
  if (n.type === 'text') return JSON.stringify(n.value);
  return n.children ? `${n.type}[${shape(n.children)}]` : n.type;
}).join(' ');
const lifted = (src) => shape(liftToCanonicalMdast(src).children);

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

// ─── Every tag that sits in a line, alone between blank lines, is a paragraph ─────────────────

// The set is the vocabulary's (source_position: inline), not a list kept here.
check('the set the parser is handed is the vocabulary\'s', () => {
  ok(INLINE_TAGNAMES.size >= 21, `INLINE_TAGNAMES has ${INLINE_TAGNAMES.size} names`);
  // A display sits in a line of text too, and shows as a block (#482, ruled 2026-12-24).
  for (const t of ['b', 'i', 'a', 'q', 'inline-code', 'inline-math', 'display-math', 'xref', 'cite', 'note']) ok(INLINE_TAGNAMES.has(t), `${t} sits in a line`);
  for (const t of ['aside', 'p', 'code', 'section', 'fig']) ok(!INLINE_TAGNAMES.has(t), `${t} does not`);
});

for (const tagname of INLINE_TAGNAMES) {
  check(`<${tagname} | …> alone between blank lines is a paragraph holding it`, () => {
    const parts = liftToCanonicalMdast(L('Before.', '', `<${tagname} | word>`, '', 'After.')).children;
    equal(parts.map((n) => n.type).join(' '), 'paragraph paragraph paragraph', 'three paragraphs');
    // An alias (`<math>`) is held under the name the gate gives it (`display-math`).
    equal(parts[1].children.map((n) => n.tagname ?? n.type).join(' '), canonicalTagname(tagname), 'the middle paragraph holds the tag alone');
  });
  check(`<${tagname} /> alone on a line is a paragraph holding it`, () => {
    const parts = liftToCanonicalMdast(L(`<${tagname} />`)).children;
    equal(parts.map((n) => n.type).join(' '), 'paragraph', 'one paragraph');
  });
}

const spellings = [
  ['the same-line long form', '<b>Warning.</b>', 'b'],
  ['the same-line long form with arguments', '<em #key .x>Warning.</em>', 'em'],
  ['arguments', '<b type=lead | Warning.>', 'b'],
  ['a link with its text', '<a href=https://example.org | the example site>', 'a'],
  ['the inline code sigil', '<`x = 1`>', 'inline-code'],
  ['the inline code sigil with a language', '<`python | factorial(n) `>', 'inline-code'],
  ['the inline math sigil', '<$ x^2 $>', 'inline-math'],
  ['a cross-reference', '<xref @sec-a />', 'xref'],
  ['a citation', '<cite @knuth84 />', 'cite'],
  ['a note', '<note | A note.>', 'note'],
  ['the footnote sigil', '<^ A note.>', 'note'],
  ['a note across lines', '<note | One line\nand the next.>', 'note'],
  ['a bold across lines', '<b | one\ntwo>', 'b'],
];
for (const [what, line, tagname] of spellings) {
  check(`${what} alone between blank lines is a paragraph: ${JSON.stringify(line)}`, () => {
    const parts = liftToCanonicalMdast(L('Before.', '', line, '', 'After.')).children;
    equal(parts.map((n) => n.type).join(' '), 'paragraph paragraph paragraph', 'three paragraphs');
    equal(parts[1].children.map((n) => n.tagname ?? n.type).join(' '), tagname, 'the middle paragraph holds the tag alone');
  });
}

// The review of the build (findings F3, F4). A sigil whose run is longer than a registered sigil is
// read as the grammar reads it, the longest registered sigil that begins the run: `` <``x``> `` is
// inline code holding `` `x` ``, so it sits in a line. A name is compared as written: the interpreter
// knows `<B>` as no tag (it echoes it), so `<B | …>` is not a tag that sits in a line.
check('a sigil run the grammar reads as inline code alone is a paragraph: <``x``>', () => {
  const parts = liftToCanonicalMdast(L('Before.', '', '<``x``>', '', 'After.')).children;
  equal(parts.map((n) => n.type).join(' '), 'paragraph paragraph paragraph', 'three paragraphs');
  equal(parts[1].children.map((n) => n.tagname ?? n.type).join(' '), 'inline-code', 'the middle paragraph holds the inline code');
});
check('a name in another case is not one of the set: <B | …> and <B>…</B> read as before', () => {
  equal(lifted(L('Words.', '<B | Warning.>')), 'p["Words."] <B>["Warning."]', 'under a paragraph line, the unknown tag stands as a block, as on main');
  equal(lifted(L('<B>Warning.</B>')), '<B>["Warning."]', 'the same-line long form alone');
  equal(lifted(L('Words.', '<Note | A note.>')), 'p["Words."] <Note>["A note."]', 'a note\'s name in another case');
});

check('the page: a bold alone is a paragraph, as its Markdown spelling is', () => {
  equal(body(L('Before.', '', '<b | Warning.>', '', 'After.')), '<p>Before.</p> <p><b>Warning.</b></p> <p>After.</p>', 'tag spelling');
  equal(body(L('Before.', '', '<b | Warning.>', '', 'After.')), body(L('Before.', '', '**Warning.**', '', 'After.')), 'the same page as **Warning.**');
});
check('the page: inline code and inline math alone are paragraphs', () => {
  ok(/^<p><code>x = 1<\/code><\/p>$/.test(body(L('<`x = 1`>'))), `inline code: ${body(L('<`x = 1`>'))}`);
  ok(/^<p><inline-math>/.test(body(L('<$ x $>'))) && /<\/inline-math><\/p>$/.test(body(L('<$ x $>'))), `inline math: ${body(L('<$ x $>'))}`);
});

// ─── Other tags alone on a line stay as they are ──────────────────────────────────────────────

const blocks = [
  ['a box', '<aside | A box.>', /^<aside\b/],
  ['a quotation', '<blockquote | Quoted.>', /^<blockquote\b/],
  ['a display equation', '<$$ x = 1 $$>', /^<display-math\b/],
  ['a heading', '<# A heading #>', /^<section\b/],
  ['a paragraph tag', '<p | Words.>', /^<p>Words\.<\/p>$/],
  ['the HTML-named code tag', '<code | x>', /^<code>x<\/code>$/],
  ['a rule', '<hr />', /^<hr\b/],
];
for (const [what, line, pattern] of blocks) {
  check(`${what} alone on a line stays a block: ${JSON.stringify(line)}`, () => {
    const got = body(L(line));
    ok(pattern.test(got), `body: ${got}`);
  });
}
check('a link written with no text, alone on a line, is the link showing its address (#596; ruled 2026-12-08)', () => {
  equal(body(L('<a https://example.org>')), '<p><a href="https://example.org">https://example.org</a></p>', 'the page');
});
check('the multi-line long form is a paragraph holding the tag, as its one-line spellings are (#596)', () => {
  equal(lifted(L('<b>', 'Warning.', '</b>')), 'p[<b>["Warning."]]', 'the tree');
  equal(body(L('<b>', 'Warning.', '</b>')), '<p><b>Warning.</b></p>', 'the page');
});
check('a formula between $$ lines is read as the sign alone on its line is, wherever it stands (#1009)', () => {
  // `blocks`: the place holds blocks, so the formula stands in a paragraph of its own there. A tag that holds only
  // words reads no display, in either spelling.
  const places = [
    ['a document', (f) => L(...f), true],
    ['a box', (f) => L('<aside>', ...f, '</aside>'), true],
    ['a box with its words after |', (f) => L('<aside |', ...f, '>'), true],
    ['a frame', (f) => L('<frame |', ...f, '>'), true],
    ['a quotation', (f) => L(...f.map((line) => `> ${line}`)), true],
    ['a list item', (f) => L(`- ${f[0]}`, ...f.slice(1).map((line) => `  ${line}`)), true],
    ['a note', (f) => L('Words.<note |', ...f, '>'), true],
    ['a bold', (f) => L('<b>', ...f, '</b>'), false],
    ['a theorem\'s name', (f) => L('<theorem>', '<name>', ...f, '</name>', 'Words.', '</theorem>'), false],
    ['the document\'s title', (f) => L('<meta type=article>', '<title>', ...f, '</title>', '</meta>', '', 'Words.'), false],
    ['a term of a definition list', (f) => L('<dl>', '<dt>', ...f, '</dt>', '<dd | Words.>', '</dl>'), false],
    ['the summary of a details', (f) => L('<details>', '<summary>', ...f, '</summary>', 'Words.', '</details>'), false],
  ];
  for (const [where, put, blocks] of places) {
    const lines = lifted(put(['$$', 'x^2', '$$'])), sign = lifted(put(['<$$x^2$$>']));
    if (blocks) {
      equal(lines, sign, `${where}: the tree of $$ lines, beside the sign's`);
      ok(lines.includes('p[<display-math>]'), `${where}: a paragraph holding the display: ${lines}`);
      equal(body(put(['$$', 'x^2', '$$'])), body(put(['<$$x^2$$>'])), `${where}: the page of $$ lines, beside the sign's`);
    } else {
      // A place that holds only words does not read a display, in either spelling: each is shown as typed
      // (shorthand-syntax.md, "A sign"; reply 91 to session 41, (A)).
      ok(!lines.includes('<display-math>') && !sign.includes('<display-math>'), `${where}: no display in either spelling — ${lines} | ${sign}`);
    }
  }
});
check('$$ … $$ is the sign written Markdown\'s way: a display wherever it stands, its paragraph held to its closer (#1011; "Just as it would in Latex")', () => {
  // Each spelling gives the tree and the page the sign gives on the same lines.
  const pairs = [
    ['words just above and under the $$ lines', L('Words before.', '$$', 'x^2', '$$', 'Words after.'), L('Words before.', '<$$', 'x^2', '$$>', 'Words after.')],
    ['words after the opening $$ and after the closing $$', L('Words before $$', 'x^2', '$$ and after.'), L('Words before <$$', 'x^2', '$$> and after.')],
    ['a formula in a sentence', L('a $$x^2$$ b'), L('a <$$x^2$$> b')],
    ['alone on its line', L('$$ x^2 $$'), L('<$$ x^2 $$>')],
    ['words after the opening $$, alone between blank lines', L('Before.', '', '$$ meta words', 'x', '$$', '', 'After.'), L('Before.', '', '<$$ meta words', 'x', '$$>', '', 'After.')],
    ['rows that begin as Markdown blocks would', L('Words', '$$', 'a = b', '+ c', '- d', '# e', '> f', '$$'), L('Words', '<$$', 'a = b', '+ c', '- d', '# e', '> f', '$$>')],
    ['two in one paragraph', L('Words $$ x $$ and $$ y', '$$ end.'), L('Words <$$ x $$> and <$$ y', '$$> end.')],
    ['in a quotation, a row beginning with -', L('> Words $$', '> x', '> - y', '> $$ after.'), L('> Words <$$', '> x', '> - y', '> $$> after.')],
    ['in a quotation\'s lazy lines', L('> $$', 'x', '$$'), L('> <$$', 'x', '$$>')],
    ['in a list item', L('- item', '', '  $$', '  x', '  + y', '  $$'), L('- item', '', '  <$$', '  x', '  + y', '  $$>')],
    ['in a box, words just under', L('<aside>', '$$', 'x^2', '$$', 'Words after.', '</aside>'), L('<aside>', '<$$', 'x^2', '$$>', 'Words after.', '</aside>')],
    ['in a heading', L('# Title $$x^2$$ here', '', 'Words.'), L('# Title <$$x^2$$> here', '', 'Words.')],
  ];
  for (const [what, lines, sign] of pairs) {
    equal(lifted(lines), lifted(sign), `${what}: the tree, beside the sign's`);
    equal(body(lines), body(sign), `${what}: the page, beside the sign's`);
  }
  // A blank line ends an open $$ (its closer is its opener): it is flagged where it stands, and what it held is read
  // again, as an unclosed sign's words are.
  const flagsIn = (html) => (html.match(/<tag-error>/g) ?? []).length;
  const stray = body(L('Costs $$ 5 and', '- item', '', 'Next paragraph.'));
  equal(flagsIn(stray), 1, `a stray $$: one flag: ${stray}`);
  ok(/opens a formula with no closing `\$\$`/.test(stray), `its flag names what was written: ${stray}`);
  ok(/<ul>\s*<li>item<\/li>\s*<\/ul>/.test(stray) && stray.includes('Next paragraph.'), `what it held is read again: ${stray}`);
  equal(flagsIn(body(L('$$', 'a', '', 'b', '$$'))), 2, 'a blank line inside $$ … $$: both $$ are unclosed, as in LaTeX');
  equal(flagsIn(body(L('Words', '$$', 'x'))), 1, 'a $$ never closed at the end of the document');
  // What does not change: a single $, money, $$ in code, the sign, three dollars, and the strict modes.
  equal(lifted(L('Price \\$5 and $x$ and \\$10.')), 'p["Price $5 and " <inline-math> " and $10."]', 'money and a formula in the line');
  ok(lifted(L('Code `$$` here.')).includes('<inline-code>'), '$$ in code is code');
  ok(!lifted(L('A $$$x$$$ run.')).includes('display-math'), 'a run of three dollars is not the display');
  // The finder's closer is the one: a longer run of dollars before a `>` is the formula's words, with no grammar error.
  const longer = body(L('a $$ x $$$> y $$ b'));
  ok(longer.includes('<display-math') && !longer.includes('<tag-error>'), `a run of three dollars before a > is words of the formula: ${longer}`);
  for (const mode of ['sigil', 'canonical']) {
    const page = body(L(`<config strict-mode=${mode} />`, '', 'Costs $$ here.'));
    ok(page.includes('$$') && !page.includes('<tag-error>') && !page.includes('<display-math'), `${mode}: $$ is two characters: ${page}`);
  }
});
check('a $$ or a formula tag left open before a blank line: the page reads as with its opener escaped, apart from the flag (#1049)', () => {
  // shorthand-syntax.md, "A tag that a blank line ends" (reply 56 to session 41): the document is read again from the
  // start of the top-level block that holds the flag. Each input, its flag written back as the opener's own text, reads
  // as the same input with the opener escaped.
  const fence = ['```', 'code', '', 'more code', '```'];
  const cases = [
    [L('Use $$ for a display:', ...fence, '', '## Next section', '', 'Words.'), '$$'],
    [L('> Use $$ for a display:', ...fence.map((l) => `> ${l}`.trimEnd()), '', 'After the quote.'), '$$'],
    [L('- Use $$ for a display:', ...fence.map((l) => (l ? `  ${l}` : '')), '- second item'), '$$'],
    [L('Use $$ for a box:', '<aside>', 'one', '', 'two', '</aside>', '', 'Words.'), '$$'],
    [L('Use $$ for a list:', '- one', '', '- two', '', 'Words.'), '$$'],
    [L('Use $$ alone.', '', 'Next paragraph.'), '$$'],
    [L('Use $$ for a display:', '```', 'code', '```', '', 'Words.'), '$$'],
    [L('Before.', '', 'Use $$ here:', ...fence, '', 'After.'), '$$'],
    [L('Words <math> x', ...fence, '', 'After.'), '<math>'],
    [L('> Words <math> x', ...fence.map((l) => `> ${l}`.trimEnd()), '', 'After the quote.'), '<math>'],
  ];
  const escapedOf = (src, opener) => src.replace(opener, () => (opener === '$$' ? '\\$\\$' : `\\${opener}`));
  const asText = (opener) => opener.replace(/</g, '&#x3C;');
  for (const [src, opener] of cases) {
    const page = body(src);
    const flags = (page.match(/<tag-error>/g) ?? []).length;
    ok(flags === 1, `one flag: ${JSON.stringify(src)} — ${page}`);
    const flagBack = page.replace(/<tag-error>[\s\S]*?<\/tag-error>/, () => asText(opener));
    equal(flagBack, body(escapedOf(src, opener)), `reads as with ${opener} escaped: ${JSON.stringify(src)}`);
  }
});
check('a tag that a blank line ends, read again from its block: the review\'s cases (#1049)', () => {
  const fence = ['```', 'code', '', 'more', '```'];
  const flagsOf = (page) => (page.match(/<tag-error>/g) ?? []).length;
  const whole = (page) => /<pre><code>code more ?<\/code><\/pre>/.test(page.replace(/\s+/g, ' ').replace(/> </g, '><'));
  // Many strays: each flagged, the page made.
  const nine = body(Array.from({ length: 9 }, (_, k) => `P${k} $$ x.`).join('\n\n') + '\n');
  ok(flagsOf(nine) === 9, `nine stray $$, nine flags: ${nine}`);
  ok(flagsOf(body(Array.from({ length: 5 }, (_, k) => `P${k} <math> x\ny`).join('\n\n') + '\n')) === 5, 'five formula tags that held lines, five flags');
  // A block that begins after a closing tag on the same line.
  const afterCloser = body(L('<aside>', 'box', '</aside>Use $$ x', ...fence, '', 'After.'));
  ok(flagsOf(afterCloser) === 1 && whole(afterCloser) && afterCloser.includes('<p>After.</p>'), `after a closing tag on its line: ${afterCloser}`);
  // In the words of another unclosed tag: both flagged, its opener not shown again, the fence whole.
  const inWords = body(L('Text <b | words $$ x', ...fence, '', 'After.'));
  ok(flagsOf(inWords) === 2 && !inWords.replace(/<tag-error>[\s\S]*?<\/tag-error>/g, '').includes('&#x3C;b') && whole(inWords), `in another unclosed tag's words: ${inWords}`);
  // Nothing in a formula tag's opening tag reads as Markdown; inside another tag's words its > is its own.
  const settings = body(L('Use <math title=a*b*c> x', ...fence, '', 'After.'));
  ok(flagsOf(settings) === 1 && !settings.includes('<i>') && whole(settings), `an opener whose settings would read as Markdown: ${settings}`);
  const inAside = body(L('<aside | Words <math> x', ...fence, '', 'more>'));
  ok(flagsOf(inAside) === 1 && whole(inAside) && /<p>more<\/p>\s*<\/aside>/.test(inAside), `inside another tag's words: ${inAside}`);
  // In a heading or a table's cell, one line, the flag keeps its whole source, as before.
  const heading = render(L('# Title $$ x', '', 'Words.'));
  ok(heading.includes('id="sec:title"'), `a heading keeps its address: ${heading.slice(0, 300)}`);
  // The words beside the flag keep their places: a later warning keeps its line and column.
  const file = buildEnscribePipeline({ embedResources: false }).processSync(L('[^1]: The note.', '', 'Use $$ x[^1]', ...fence, '', 'After.'));
  ok(file.messages.some((m) => /markdown-as-typed/.test(m.ruleId ?? '') && m.line === 3 && m.column === 9), `a later warning keeps its place: ${file.messages.map((m) => `${m.line}:${m.column} ${m.ruleId}`).join(' | ')}`);
});
check('a tag that a blank line ends: every flag read again once, from the characters micromark read (marked-reading-once)', () => {
  // shorthand-syntax.md, "A tag that a blank line ends" (design-marked-reading-1.md, steps 2 and 3).
  const fence = ['```', 'code', '', 'more', '```'];
  const whole = (page) => /<pre><code>code more ?<\/code><\/pre>/.test(page.replace(/\s+/g, ' ').replace(/> </g, '><'));
  // A file that begins with a byte order mark: micromark does not count it, so the reading again is given the text
  // without it, and the flag in the first block is read again as in any file.
  const marked = body('\uFEFF' + L('Use $$ for a display:', ...fence, '', 'After.'));
  ok((marked.match(/<tag-error>/g) ?? []).length === 1 && whole(marked) && marked.includes('<p>After.</p>'), `a file that begins with a byte order mark: ${marked}`);
  // Fifty flags: one reading again, told all their places. A plugin of the reader counts each reader built from it.
  const built = { count: 0 };
  const counted = () => { built.count += 1; };
  const reader = innerReader().use(counted);
  const source = Array.from({ length: 50 }, (_, k) => `P${k} $$ x.`).join('\n\n') + '\n';
  const tree = reader.parse(source);
  const before = built.count;
  recoverUnclosed(tree, reader, source);
  equal(built.count - before, 1, 'fifty flags, one reading again');
});
check('the parser alone, without the set, reads a lone tag as a block (the vocabulary-free reading)', () => {
  const tree = unified().use(remarkParse).use(enscribeParser()).parse(L('<b | Warning.>'));
  equal(tree.children.map((n) => n.type).join(' '), 'enscribeTag', 'enscribeParser() alone');
});

// ─── Only a blank line starts a new paragraph (the ruling's cases) ────────────────────────────

const LIBRARY = L('<data>', '<library |', '@book{knuth84, author = {Knuth, Donald E.}, title = {The TeXbook}, publisher = {Addison-Wesley}, year = 1984}', '>', '</data>');
check('a sentence that breaks round a citation is one sentence', () => {
  const src = L('This was first shown by', '<cite @knuth84 />', 'and later confirmed by two other groups.', '', LIBRARY);
  const parts = liftToCanonicalMdast(src).children.filter((n) => !(n.type === 'enscribeTag' && n.tagname === 'data'));
  equal(parts.map((n) => n.type).join(' '), 'paragraph', 'one paragraph');
  equal(parts[0].children.map((n) => n.tagname ?? n.type).join(' '), 'text cite text', 'the citation inside the sentence');
  const page = body(src);
  ok(/^<p>\s?This was first shown by <cite[^>]*>.*<\/cite> and later confirmed by two other groups\.\s?<\/p>$/.test(page), `the page: ${page}`);
  ok(!page.includes('cite-error'), `the citation resolves: ${page}`);
});
check('a footnote on the line under its sentence belongs to that sentence', () => {
  const src = L('The result holds for every prime.', '<note | Proved in the appendix.>');
  const parts = liftToCanonicalMdast(src).children;
  equal(parts.map((n) => n.type).join(' '), 'paragraph', 'one paragraph');
  equal(parts[0].children.map((n) => n.tagname ?? n.type).join(' '), 'text note', 'the sentence, then its note');
  ok(/^<p>\s?The result holds for every prime\.\s*<sup id="noteref-1"[^>]*><a href="#note-1">1<\/a><\/sup>\s?<\/p>$/.test(body(src)), `the marker ends the sentence: ${body(src)}`);
  ok(notesOf(src).includes('Proved in the appendix.'), 'the note is listed');
});
check('a footnote after a blank line stands alone: a paragraph holding only its marker', () => {
  const src = L('The result holds for every prime.', '', '<note | Proved in the appendix.>');
  const parts = liftToCanonicalMdast(src).children;
  equal(parts.map((n) => n.type).join(' '), 'paragraph paragraph', 'two paragraphs');
  equal(parts[1].children.map((n) => n.tagname ?? n.type).join(' '), 'note', 'the second holds the note alone');
  ok(/<\/p> <p><sup id="noteref-1"[^>]*><a href="#note-1">1<\/a><\/sup><\/p>$/.test(body(src)), `the page: ${body(src)}`);
});

// ─── Every position a line can stand in ───────────────────────────────────────────────────────

check('the line under a paragraph\'s line continues the paragraph', () => {
  equal(lifted(L('The reactor is stable.', '<b | Do not open the valve.>')), 'p["The reactor is stable.\\n" <b>["Do not open the valve."]]', 'the tree');
});
check('the line over a paragraph\'s line begins the paragraph', () => {
  equal(lifted(L('<b | Warning.>', 'The valve is open.')), 'p[<b>["Warning."] "\\nThe valve is open."]', 'the tree');
});
check('in a block quote', () => {
  equal(lifted(L('> <b | Warning.>')), 'blockquote[p[<b>["Warning."]]]', 'the tree');
  equal(body(L('> <b | Warning.>')), '<blockquote> <p><b>Warning.</b></p> </blockquote>', 'the page');
});
check('a lazy line after a block quote continues the quote\'s paragraph', () => {
  equal(lifted(L('> A quotation.', '<b | Warning.>')), 'blockquote[p["A quotation.\\n" <b>["Warning."]]]', 'the tree');
});
check('in a list item, and as a lazy line after one', () => {
  equal(lifted(L('- <b | Warning.>')), '<list>[<li>[p[<b>["Warning."]]]]', 'the item');
  equal(body(L('- <b | Warning.>')), '<ul> <li><b>Warning.</b></li> </ul>', 'a one-paragraph item stays tight on the page');
  equal(lifted(L('- An item.', '<b | Warning.>')), '<list>[<li>[p["An item.\\n" <b>["Warning."]]]]', 'the lazy line');
});
check('in a tag\'s content, pipe and long form', () => {
  equal(lifted(L('<aside | <b | Warning.>>')), '<aside>[p[<b>["Warning."]]]', 'pipe');
  equal(lifted(L('<aside>', '<b | Warning.>', '</aside>')), '<aside>[p[<b>["Warning."]]]', 'long form');
  equal(lifted(L('<aside | First.', '', '<b | Warning.>', '', 'Last.>')), '<aside>[p["First."] p[<b>["Warning."]] p["Last."]]', 'among paragraphs');
  equal(lifted(L('Text<note | <b | Warning.>> more.')), 'p["Text" <note>[p[<b>["Warning."]]] " more."]', 'a note\'s content');
});
// A backslash before a letter is a backslash in a tag's words, as everywhere (reply 100 to session 41): the words around it
// and the tag after it are one paragraph (F26 on #482).
check('after a backslash before a letter (F26 on #482): one paragraph', () => {
  const b = body(L('Text <u | \\z<b | x>> more.'));
  ok(/^<p>Text <u>\\z<b>x<\/b><\/u> more\.<\/p>$/.test(b), `bold: ${b}`);
  const c = body(L('Text <u | \\z<cite @k />> more.'));
  ok(/^<p>Text <u>\\z<cite[^>]*>.*<\/cite><\/u> more\.<\/p>$/.test(c), `citation: ${c}`);
});
check('in a data-table cell that reads markup', () => {
  const cell = makeCellReader()('<b | x>');
  equal(shape(cell), '<b>["x"]', 'the cell\'s inline content');
  ok(/<td><b>x<\/b><\/td>/.test(body(L('<table csv +parse-text>', 'A', '<b | x>', '</table>'))), 'the page');
});
check('in the strict modes', () => {
  for (const mode of ['sigil', 'canonical']) {
    const src = L(`<config strict-mode=${mode} />`, '', '<b | Warning.>', '', 'After.');
    ok(/<p><b>Warning\.<\/b><\/p>/.test(body(src)), `${mode}: ${body(src)}`);
  }
});

// ─── What follows from the rule (design note §5.5, accepted) ──────────────────────────────────

check('over a line ---, a heading\'s title, as a line of words is (until #480 turns Setext off)', () => {
  equal(lifted(L('<b | x>', '---')), '<sub-section>[p[<b>["x"]]]', 'the tag');
  equal(lifted(L('x', '---')), '<sub-section>[p["x"]]', 'a line of words');
});
check('unclosed at the start of a line: the flag and the words it took are one paragraph', () => {
  const b = body(L('Before.', '', '<b | Warning.', '', 'After.'));
  ok(/^<p>Before\.<\/p> <p><tag-error>.*<\/tag-error> Warning\.<\/p> <p>After\.<\/p>$/.test(b), `the page: ${b}`);
});
check('holding blocks, on a line of its own: inside a paragraph in the tree; the page as on main, with the content check\'s mark', () => {
  equal(lifted(L('<b | One.', '', 'Two.>')), 'p[<b>[p["One."] p["Two."]]]', 'the tree');
  // The interpreter lifts a tag that holds blocks out of its paragraph, and the content-model check
  // (#571) marks it where the first thing it may not hold begins: the same page as main's.
  equal(body(L('<b | One.', '', 'Two.>')), '<b><p><tag-error>??tag: &#x3C;b> — holds 2 paragraphs, which it may not hold??</tag-error>One.</p><p>Two.</p></b>', 'the page');
});

// ─── Summary ──────────────────────────────────────────────────────────────────────────────────

if (failures.length) {
  console.log(`FAIL: ${failures.length} of ${failures.length + passed} lone-inline-tag (#483) checks do not hold:`);
  for (const f of failures) console.log(`  ${f}`);
  process.exit(1);
}
console.log(`PASS: ${passed} lone-inline-tag (#483) checks: a tag that sits in a line of text never changes whether a line is a paragraph`);
