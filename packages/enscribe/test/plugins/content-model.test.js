// The content-model check (#571, #590): a tag holding a kind its declaration does not allow is
// flagged, once in the page and once on the stream; everything it holds still renders.
// The rule and the wording: notes/specs/shape-tokens.md §"What a tag may hold is checked".
import assert from 'node:assert/strict';
import { buildEnscribePipeline, liftToCanonicalMdast } from '../../src/interpreter/index.js';

const RULE = 'not-allowed';
const SOURCE = 'content-model';

function render(src) {
  const file = buildEnscribePipeline({ embedResources: false }).processSync(src);
  const html = String(file);
  const warnings = file.messages.filter((m) => m.source === SOURCE && m.ruleId === RULE);
  return { html, warnings };
}
const marks = (html) => html.match(/<tag-error>\?\?tag: &#x3C;[a-z-]+> — [^<]*<\/tag-error>/g) ?? [];
const place = (m) => `${m.place.start.line}:${m.place.start.column}-${m.place.end.line}:${m.place.end.column}`;
const mark = (name, text) => `<tag-error>??tag: &#x3C;${name}> — ${text}??</tag-error>`;

function flagsOnce(src, label) {
  const r = render(src);
  assert.equal(marks(r.html).length, 1, `${label}: one mark in the page — ${marks(r.html).join(' | ')}`);
  assert.equal(r.warnings.length, 1, `${label}: one warning on the stream`);
  return r;
}
/**
 * A tag its place does not read: the reader shows it as typed, with one warning that names the place
 * (shorthand-syntax.md, "What each place reads"), so the check never meets it.
 */
function readerShows(src, label, typed, says) {
  const file = buildEnscribePipeline({ embedResources: false }).processSync(src);
  const html = String(file);
  const said = file.messages.filter((m) => m.ruleId === 'not-read').map((m) => m.reason);
  assert.ok(html.includes(typed), `${label}: shown as typed (${typed}) — ${html}`);
  assert.ok(said.some((reason) => reason.startsWith(says)), `${label}: the reader says "${says}" — ${said.join(' | ')}`);
  return { html, messages: file.messages, marks: marks(html) };
}
function flagsNothing(src, label) {
  const r = render(src);
  assert.equal(marks(r.html).length, 0, `${label}: no mark — ${marks(r.html).join(' | ')}`);
  assert.equal(r.warnings.length, 0, `${label}: no warning — ${r.warnings.map((w) => w.reason).join(' | ')}`);
  return r;
}

export function run() {
  // ── A. A tag that holds only words, holding blocks (#571) ──────────────────────────────────
  {
    const r = flagsOnce('<b | one\n\ntwo>\n', 'bold of two paragraphs');
    assert.ok(r.html.includes(`<b><p>${mark('b', 'holds 2 paragraphs, which it may not hold')}one</p><p>two</p></b>`),
      `the mark leads the first paragraph, and the bold keeps both — ${r.html}`);
    assert.equal(r.warnings[0].reason,
      '<b> holds 2 paragraphs, which it may not hold: it holds only words. A closing > is probably missing: the tag ran on to the next >, where this range ends.');
    assert.equal(place(r.warnings[0]), '1:1-3:5', 'the warning is located at the tag, opener to closer');
    console.log('PASS: content-model — a bold of two paragraphs is flagged in the page and on the stream, and keeps them');
  }
  {
    const src = 'Some <b | bold text with the closer forgotten.\n\nSecond paragraph.\n\nThird paragraph, where 3 > 2 holds.\n\nFourth paragraph.\n';
    const r = flagsOnce(src, 'a forgotten >');
    assert.ok(r.html.includes(`<b><p>${mark('b', 'holds 3 paragraphs, which it may not hold')}bold text with the closer forgotten.</p>`), r.html);
    assert.equal(place(r.warnings[0]), '1:6-5:27', 'the range ends at the stray > that closed the tag');
    console.log('PASS: content-model — a forgotten > closed by a later > is flagged where the tag opens; the range ends at the stray >');
  }
  {
    const r = flagsOnce('Start <i | a list:\n\n- one\n- two\n\nend> here.\n', 'italic holding a list');
    assert.ok(r.html.includes(mark('i', 'holds 2 paragraphs and a list, which it may not hold')), r.html);
    const l = flagsOnce('A <b | <list>\n<li> x\n<li> y\n</list>> b.\n', 'bold holding a <list>');
    assert.ok(l.html.includes(`<b>${mark('b', 'holds a list, which it may not hold')}<ul>`), `a mark stands before a list — ${l.html}`);
    assert.ok(l.html.includes('<li>x</li>') && l.html.includes('<li>y</li>'), 'the list still renders');
    console.log('PASS: content-model — an italic holding a list, and a bold holding a <list> (one tag in both spellings), are flagged');
  }
  {
    const r = readerShows('A <b | <sub-section | x>> b.\n', 'bold holding a heading on one line', '<b>&#x3C;sub-section | x></b>', 'sub-section — not read inside <b>');
    assert.deepEqual(r.marks, [], 'the check meets nothing');
    console.log('PASS: content-model — a heading tag in a bold is shown as typed by the reader; the check meets nothing');
  }
  // ── Positions: inside a tag's content, in a book, in a table cell, in a minipage ─────────────
  {
    flagsOnce('<aside>\nText <b | one\n\ntwo> end.\n</aside>\n', 'inside a long-form aside');
    flagsOnce('<meta type=book>\n<title | B>\n</meta>\n\n<chapter | One>\n\nA <b | x\n\ny> b.\n', 'in a book');
    // In a table cell a heading sign is in a line of text, which the reader shows as typed, so the check meets nothing
    // there (shorthand-syntax.md, "What each place reads"): the reader's warning reaches the cell.
    const cell = readerShows('| Col |\n|---|\n| A *x <## H ##> y* b |\n', 'a heading sign in a table cell', '<i>x &#x3C;## H ##> y</i>', 'heading — not read in a line of text');
    assert.deepEqual(cell.marks, [], 'in a table cell the check meets nothing');
    const box = render('<minipage>\nA <b | one\n\ntwo> b.\n</minipage>\n');
    assert.equal(marks(box.html).length, 1, `inside a minipage the page is marked (the warning does not reach the stream yet, #583) — ${box.html}`);
    console.log('PASS: content-model — flagged inside a tag\'s content, in a book and in a minipage; in a table cell the reader says it');
  }
  {
    // A data table's cells are parsed at step 5.5; the check runs after, so a cell is checked like body content.
    // Their headings are not read: the cells' reader shows them as typed, and says so.
    const src = '<table csv +parse-text>\nTerm,Meaning\nA <note | ## Head h>,first\nB <i | <sub-section #sec:cell | Cell head>>,second\n</table>\n';
    const note = readerShows(src, 'a heading in a note in a data cell', '## Head h', 'heading — not read inside <note>');
    readerShows(src, 'a heading tag in an italic in a data cell', '<i>&#x3C;sub-section #sec:cell | Cell head></i>', 'sub-section — not read inside <i>');
    assert.deepEqual(note.marks, [], 'the check meets nothing in the cells');
    assert.ok(!/<sub-section/.test(note.html), 'no section survives in a data cell');
    // A heading sign among an emphasis's words in a data cell stands in a line of text: the reader shows it as typed.
    const r = readerShows('<table csv +parse-text>\nTerm,Meaning\nA *x <## H ##> y* b,first\n</table>\n', 'a heading sign in an emphasis in a data cell', '&#x3C;## H ##>', 'heading — not read in a line of text');
    assert.deepEqual(r.marks, [], 'the check meets nothing there');
    console.log('PASS: content-model — the cells of a data table that opted in to markup are checked, and read as every tag\'s words');
  }
  // ── What must not be flagged ───────────────────────────────────────────────────────────────
  {
    flagsNothing('A claim.<note | First paragraph.\n\nSecond, then a list:\n\n- one\n- two\n\nLast.> More.\n', 'note of paragraphs and a list');
    flagsNothing('A claim.<note | Code:\n\n```\nx = 1\n```\n\nand an equation:\n\n$$\nE = mc^2\n$$\n\nEnd.> More.\n', 'note with code and an equation');
    flagsNothing('A <b | bold run\nacross two lines> ends here.\n', 'bold across two lines of one paragraph');
    flagsNothing('A <b | <i | x>> b.\n', 'bold holding italic');
    flagsNothing('A <b | <cite @k />> b.\n', 'bold holding a citation');
    flagsNothing('<note | <b | x>>\n', 'note holding only a bold');
    flagsNothing('<p | Text <$$ x $$> more.>\n', 'a paragraph holding a display equation (JATS allows it)');
    flagsNothing('<aside>\nBox.\n\n## In aside\n\nMore.\n</aside>\n', 'aside holding a heading');
    flagsNothing('<frame>\nBox.\n\n## In frame\n</frame>\n', 'frame holding a heading');
    flagsNothing('<abstract>\nAbstract.\n\n## Background\n\nText.\n</abstract>\n', 'abstract holding a heading');
    console.log('PASS: content-model — paragraphs, lists, code and equations in a note, a bold across lines, and a heading in an aside, a frame or an abstract are not flagged');
  }
  // ── The mark is the parser's error node, says its warning is on the stream, and never reaches lift ──
  {
    const proc = buildEnscribePipeline({});
    const tree = proc.runSync(proc.parse('<b | one\n\ntwo>\n'));
    const found = [];
    (function walk(nodes) { for (const n of nodes ?? []) { if (n?.type === 'enscribeTagError') found.push(n); walk(n?.content); walk(n?.children); } })(tree.children);
    assert.ok(found.some((n) => n.warnedAs === 'content-model:not-allowed'), 'the mark is an enscribeTagError carrying warnedAs');
    const lifted = liftToCanonicalMdast('<b | one\n\ntwo>\n');
    let onLift = 0;
    (function walk(nodes) { for (const n of nodes ?? []) { if (n?.warnedAs) onLift++; walk(n?.content); walk(n?.children); } })(lifted.children);
    assert.equal(onLift, 0, 'the lift path does not run the check: lift writes back what the author wrote');
    console.log('PASS: content-model — the mark is an enscribeTagError carrying warnedAs; the lift path is untouched');
  }
  // ── B. A heading where no section may stand is not read: shown as typed, as the author wrote it (#590) ──
  {
    const md = readerShows('Alpha <note | First.\n\n## Head h\n\nLast.> omega.\n', 'note holding ## Head h', '<p>## Head h</p>', 'heading — not read inside <note>');
    const tag = readerShows('Alpha <note | First.\n\n<sub-section | Head h>\n\nLast.> omega.\n', 'note holding <sub-section>', '<p>&#x3C;sub-section | Head h></p>', 'sub-section — not read inside <note>');
    assert.deepEqual([...md.marks, ...tag.marks], [], 'the check meets neither');
    assert.ok(!/<sub-section/.test(md.html) && !/<sub-section/.test(tag.html), 'no section is built inside the note');
    console.log('PASS: content-model — a heading in a note is shown as typed, in either spelling, by the reader');
  }
  {
    const r = render('<config number-sections=true toc=true toc-location=body />\n\n# A\n\nText<note | x\n\n## H\n\ny>.\n\n## B\n\n# C\n');
    const numbers = [...r.html.matchAll(/<section-number>([^<]*)<\/section-number>/g)].map((m) => m[1]);
    assert.deepEqual(numbers, ['1', '1.1', '2'], `the sections around it keep their numbers — ${numbers}`);
    const toc = (r.html.match(/<nav[\s\S]*?<\/nav>/) ?? [''])[0].replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).join(' ');
    assert.ok(toc.includes('1 A') && toc.includes('1.1 B') && toc.includes('2 C'), `the contents list the real sections — ${toc}`);
    assert.ok(!/Untitled/.test(toc) && !/\bH\b/.test(toc), `the line has no entry in the contents — ${toc}`);
    console.log('PASS: content-model — the line is never numbered or listed; the sections around it keep their numbers');
  }
  {
    const r = readerShows('Text<note | x\n\n<sub-section #sec:x | Head>\n\ny>. See <xref @sec:x>.\n', 'a heading with an id in a note',
      '&#x3C;sub-section #sec:x | Head>', 'sub-section — not read inside <note>');
    assert.ok(r.html.includes('??xref: sec:x??'), 'a <xref> to it prints the unresolved marker, never a number');
    assert.ok(r.messages.some((m) => m.source === 'xref' && m.ruleId === 'target-not-found' && /sec:x/.test(m.reason)), 'and the reference warns');
    assert.ok(!/section 1/.test(r.html), 'no section number is printed');
    console.log('PASS: content-model — a heading not read has no id; a <xref> to it prints ??xref: id?? and warns');
  }
  {
    const r = readerShows('<blockquote>\nQuote.\n\n## H\n\nMore.\n</blockquote>\n', 'quotation holding a heading', '<p>## H</p>', 'heading — not read inside <blockquote>');
    assert.ok(/<blockquote>\s*<p>Quote\.<\/p>\s*<p>## H<\/p>\s*<p>More\.<\/p>\s*<\/blockquote>/.test(r.html), `the quotation keeps its blocks in order — ${r.html}`);
    // The italic runs over three paragraphs (the check's), and its heading is not read (the reader's).
    const i = flagsOnce('Before.\n\n<i | a\n\n# Heading\n\nmore>\n\nAfter.\n', 'italic holding a heading');
    assert.ok(!/<section/.test(i.html) && /<p># Heading<\/p>/.test(i.html), `the heading in the italic is shown as typed — ${i.html}`);
    assert.ok(i.html.includes(mark('i', 'holds 3 paragraphs, which it may not hold')), i.html);
    const two = readerShows('A<note | x\n\n## One\n\n## Two\n\ny> b.\n', 'note holding two headings', '<p>## Two</p>', 'heading — not read inside <note>');
    assert.equal(two.messages.filter((m) => m.ruleId === 'not-read').length, 2, 'each heading is said once');
    console.log('PASS: content-model — a quotation\'s heading, an italic\'s and two in a note are shown as typed');
  }
  {
    const r = flagsNothing('<aside>\nBox.\n\n## In aside\n\nMore.\n</aside>\n', 'aside holding a heading');
    assert.ok(/<sub-section-title>/.test(r.html), 'an aside may hold a heading: it stays a titled section');
    console.log('PASS: content-model — a heading in an aside stays a section');
  }

  // ── C. A heading of depth 4 to 6 (#590, reply 22 question 6a) ──────────────────────────────
  {
    const r = readerShows('Alpha <note | First.\n\n#### Deep head\n\nLast.> omega.\n', 'note holding ####', '<p>#### Deep head</p>', 'heading — not read inside <note>');
    assert.ok(!/<h4>/.test(r.html), 'no <h4> inside the note');
    const top = flagsNothing('#### Deep head\n\nText.\n', '#### at the top level');
    assert.ok(/<h4>Deep head<\/h4>/.test(top.html), 'at the top level it stays <h4>, as the gate passes it through');
    const box = flagsNothing('<aside>\nBox.\n\n#### Deep head\n</aside>\n', '#### in an aside');
    assert.ok(/<h4>Deep head<\/h4>/.test(box.html), 'an aside may hold a heading: it stays <h4>');
    console.log('PASS: content-model — a heading of depth 4 to 6 in a note is shown as typed; at the top level and in an aside it stays');
  }

  // ── The page mark depends only on what the tag holds; the cause is on the stream (review) ──
  {
    // A heading in a bold is not read, in either form (the reader's); the check meets neither.
    const one = readerShows('<b | ## Head h>\n', 'a heading in a bold, on one line', '<b>## Head h</b>', 'heading — not read inside <b>');
    const two = readerShows('<b>\n<sub-section | Head h>\n</b>\n', 'the same, as lift writes it back', '<b>&#x3C;sub-section | Head h></b>', 'sub-section — not read inside <b>');
    assert.deepEqual([...one.marks, ...two.marks], [], 'no mark in either form');
    const pipe = flagsOnce('<b | one\n\ntwo>\n', 'a pipe form across lines');
    const long = flagsOnce('<b>\nalpha\n\nbeta\n</b>\n', 'a long form across lines');
    assert.ok(/A closing > is probably missing/.test(pipe.warnings[0].reason), 'a pipe form that ran on names the likely missing >');
    assert.ok(!/closing >/.test(long.warnings[0].reason), `a long form closes at its own closing tag: no > is blamed — ${long.warnings[0].reason}`);
    // A display alone between blank lines is a paragraph that holds it (#482: it sits in a line of text), so the bold
    // holds two paragraphs: the words, and the display.
    const odd = flagsOnce('A <b | one\n\n<$$ x $$>\n\n> b.\n', 'a paragraph beside a display');
    assert.ok(odd.warnings[0].reason.startsWith('<b> holds 2 paragraphs, which it may not hold: it holds only words.'), odd.warnings[0].reason);
    console.log('PASS: content-model — the mark is the same for every form and layout; only a pipe form that ran on is told of a missing >');
  }
  {
    // A heading sign among an emphasis's words stands in a line of text: the reader shows it as typed, and its warning is
    // located where the sign stands (the emphasis has no range of its own).
    const r = readerShows('Line one.\n\nSome *alpha <## Head h ##> beta* after.\n', 'a heading sign among an emphasis\'s words', '&#x3C;## Head h ##>', 'heading — not read in a line of text');
    const said = r.messages.find((m) => m.ruleId === 'not-read');
    assert.ok(said?.place && (said.place.start?.line ?? said.place.line) === 3, `the warning is located where the sign stands — ${JSON.stringify(said?.place)}`);
    readerShows('A<note | x\n\n##\n\ny> b.\n', 'a heading with no words in a note', '<p>##</p>', 'heading — not read inside <note>');
    console.log('PASS: content-model — a warning always has a place; a heading with no words in a note is shown as typed');
  }

  // ── A paragraph holds words; among words a heading's words stand in its place (review) ─────
  {
    // In a note or a theorem the heading is not read (the reader's): shown as typed in its sentence.
    const r = readerShows('<config toc=true toc-location=body />\n\n# One\n\nA claim.<note | The note says <sub-section #sec:inl | Head h> in a sentence.> More.\n\nSee <xref @sec:inl>.\n',
      'a heading inside a note\'s sentence', '<p><sup>1</sup> The note says &#x3C;sub-section #sec:inl | Head h> in a sentence. <a href="#noteref-1"', 'sub-section — not read inside <note>');   // the note's number and arrow stand in its paragraph (#816)
    assert.ok(!/<sub-section/.test(r.html), 'no section is built inside the sentence');
    const toc = (r.html.match(/<nav[\s\S]*?<\/nav>/) ?? [''])[0];
    assert.ok(!/Untitled|Head h/.test(toc), `no contents entry — ${toc}`);
    assert.ok(r.html.includes('??xref: sec:inl??'), 'a <xref> to it is unresolved, not a number');
    readerShows('<theorem | Every bounded sequence <## Head in theorem ##> has a convergent subsequence.>\n', 'a heading in a theorem\'s sentence', '&#x3C;## Head in theorem ##>', 'heading — not read inside <theorem>');
    // In a line of text no section begins, at the top level too (shorthand-syntax.md, "What each place reads"): the
    // heading is shown as typed in its sentence, and the check meets nothing.
    const top = readerShows('Line one.\n\nThe paragraph says <sub-section | Head h> in a sentence.\n', 'a heading inside a paragraph at the top level', 'The paragraph says &#x3C;sub-section | Head h> in a sentence.', 'sub-section — not read in a line of text');
    const said = top.messages.find((m) => m.ruleId === 'not-read');
    assert.equal(`${said.line}:${said.column}`, '3:20', 'located at the heading, not the paragraph');
    assert.deepEqual(top.marks, [], 'the check meets nothing');
    console.log('PASS: content-model — a heading inside a paragraph, at the top level, in a note or in a theorem, is shown as typed');
  }
  {
    readerShows('A <b | alpha <## Head h ##> beta> b.\n', 'a heading among the words of a bold', '<b>alpha &#x3C;## Head h ##> beta</b>', 'heading — not read inside <b>');
    // An emphasis is Markdown's, not a tag: its words are its paragraph's, a line of text, where a heading sign is shown
    // as typed.
    const i = readerShows('Some *alpha <## Head h ##> beta* after.\n', 'a heading among the words of an emphasis', '<i>alpha &#x3C;## Head h ##> beta</i>', 'heading — not read in a line of text');
    assert.deepEqual(i.marks, [], 'the check meets nothing');
    console.log('PASS: content-model — among a bold\'s words and an emphasis\'s a heading is shown as typed');
  }
  {
    // A section in a note is not read, however it is written (the reader's): its tags are shown as typed, and its words
    // stay the note's.
    readerShows('A claim.<note | First.\n\n<#### A deep heading ####>\n\nLast.> More.\n', 'a heading sign in a note', '<p>&#x3C;#### A deep heading ####></p>', 'heading — not read inside <note>');
    readerShows('A claim.<note | First.\n\n<sub-section | Head <# Inner #>>\n\nLast.> More.\n', 'a section in a section\'s title, in a note', '<p>&#x3C;sub-section | Head &#x3C;# Inner #>></p>', 'sub-section — not read inside <note>');
    readerShows('A<note | x\n\n<section | Body one.\n\nBody two.>\n\ny> b.\n', 'a two-paragraph pipe title in a note', '<p>&#x3C;section | Body one.</p>', 'section — not read inside <note>');
    const closed = readerShows('A<note | x\n\n<section>\nBody one.\n\nBody two.\n</section>\n\ny> b.\n', 'a section closed around two paragraphs in a note', '&#x3C;section>', 'section — not read inside <note>');
    assert.ok(/<p>Body two\.<\/p>\s*<p>&#x3C;\/section><\/p>/.test(closed.html), `its words stay the note's, its closing tag shown as typed — ${closed.html}`);
    // Its closing tag pairs with the opener the reader showed as typed, and says nothing of its own: the opener's warning
    // covers both (shorthand-syntax.md, "A closing tag that pairs with no opener"; design-typed-in-the-reader-1).
    assert.deepEqual(closed.messages.map((w) => `${w.source}:${w.ruleId}`).sort(), ['enscribe:not-read'], 'one warning: the opening tag not read; its closing tag pairs with it');
    console.log('PASS: content-model — a section in a note, in every spelling, is shown as typed and its words stay the note\'s');
  }

}
