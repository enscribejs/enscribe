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
    assert.ok(r.html.includes(`<b><p>${mark('b', 'holds 2 paragraphs: a closing > may be missing')}one</p><p>two</p></b>`),
      `the mark leads the first paragraph, and the bold keeps both — ${r.html}`);
    assert.equal(r.warnings[0].reason,
      '<b> holds 2 paragraphs, but it holds only words within one paragraph. A closing > is probably missing: the tag ran on to the next >, where this range ends.');
    assert.equal(place(r.warnings[0]), '1:1-3:5', 'the warning is located at the tag, opener to closer');
    console.log('PASS: content-model — a bold of two paragraphs is flagged in the page and on the stream, and keeps them');
  }
  {
    const src = 'Some <b | bold text with the closer forgotten.\n\nSecond paragraph.\n\nThird paragraph, where 3 > 2 holds.\n\nFourth paragraph.\n';
    const r = flagsOnce(src, 'a forgotten >');
    assert.ok(r.html.includes(`<b><p>${mark('b', 'holds 3 paragraphs: a closing > may be missing')}bold text with the closer forgotten.</p>`), r.html);
    assert.equal(place(r.warnings[0]), '1:6-5:27', 'the range ends at the stray > that closed the tag');
    console.log('PASS: content-model — a forgotten > closed by a later > is flagged where the tag opens; the range ends at the stray >');
  }
  {
    const r = flagsOnce('Start <i | a list:\n\n- one\n- two\n\nend> here.\n', 'italic holding a list');
    assert.ok(r.html.includes(mark('i', 'holds 2 paragraphs and a list: a closing > may be missing')), r.html);
    const l = flagsOnce('A <b | <list>\n<li> x\n<li> y\n</list>> b.\n', 'bold holding a <list>');
    assert.ok(l.html.includes(`<b>${mark('b', 'holds a list: a closing > may be missing')}<ul>`), `a mark stands before a list — ${l.html}`);
    assert.ok(l.html.includes('<li>x</li>') && l.html.includes('<li>y</li>'), 'the list still renders');
    console.log('PASS: content-model — an italic holding a list, and a bold holding a <list> (lowered first), are flagged');
  }
  {
    const r = flagsOnce('A <b | <sub-section | x>> b.\n', 'bold holding a heading on one line');
    assert.ok(r.html.includes(mark('b', 'holds a heading, which it may not hold')), r.html);
    assert.equal(r.warnings[0].reason.split('.')[0], '<b> holds a heading, but it holds only words within one paragraph');
    console.log('PASS: content-model — within one line no > is blamed');
  }
  // ── Positions: inside a tag's content, in a book, in a table cell, in a minipage ─────────────
  {
    flagsOnce('<aside>\nText <b | one\n\ntwo> end.\n</aside>\n', 'inside a long-form aside');
    flagsOnce('<meta type=book title="B" />\n\n<chapter | One>\n\nA <b | x\n\ny> b.\n', 'in a book');
    const cell = render('| Col |\n|---|\n| A *x <## H ##> y* b |\n');
    assert.equal(marks(cell.html).length, 1, `in a table cell — ${cell.html}`);
    const box = render('<minipage>\nA <b | one\n\ntwo> b.\n</minipage>\n');
    assert.equal(marks(box.html).length, 1, `inside a minipage the page is marked (the warning does not reach the stream yet, #583) — ${box.html}`);
    console.log('PASS: content-model — flagged inside a tag\'s content, in a book, in a table cell and in a minipage');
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
}
