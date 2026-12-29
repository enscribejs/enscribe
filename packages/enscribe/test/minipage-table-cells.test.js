// A box renames the ids and the links in its tables' cells too (minipage.md, "DOM id namespace"; reply 17 to session
// 41, section 3: the comparison page's table stands in a minipage, with a note in some of its cells). A note, an id or
// a link written in a cell is renamed with the box's name, like one in the box's words, so it still leads where it did.
//
// Every input here is written for this test.

import assert from 'node:assert/strict';
import { buildEnscribePipeline } from '../src/interpreter/index.js';

function render(body) {
  const html = String(buildEnscribePipeline({ embedResources: false }).processSync(`<meta type=article>\n<title | Cells>\n</meta>\n\n${body}\n`));
  return html.slice(html.indexOf('<article-body'), html.indexOf('</article-body>'));
}
/** Every id on the page, and every in-page link. */
const ids = (html) => [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
const links = (html) => [...html.matchAll(/ href="#([^"]+)"/g)].map((m) => m[1]);

const CASES = [];
const test = (name, fn) => CASES.push([name, fn]);

test('a note in a data table\'s cell, in a box: its mark and its entry lead to each other', () => {
  const html = render('<minipage #mp:t>\n<table csv +parse-text caption="Marks">\nNeed,Enscribe\nA PDF,"Partly<note | Planned: <a https://example.org/issues/1 | issue 1>.>"\n</table>\n</minipage>');
  for (const target of links(html)) assert.ok(ids(html).includes(target), `#${target} leads to an id on the page: ${JSON.stringify(ids(html))}`);
  assert.ok(ids(html).includes('mp-t-note-1') && ids(html).includes('mp-t-noteref-1'), JSON.stringify(ids(html)));
});

test('a row\'s anchor in a Markdown table, in a box, and a link to it in the box: both renamed, the link lands', () => {
  const html = render('<minipage #mp:m>\n| Need | Enscribe |\n|---|---|\n| <a #row-pdf />A PDF | Partly |\n\nSee <a href=#row-pdf | the PDF row>.\n</minipage>');
  assert.ok(ids(html).includes('mp-m-row-pdf'), JSON.stringify(ids(html)));
  assert.ok(links(html).includes('mp-m-row-pdf'), JSON.stringify(links(html)));
});

test('a link in a box\'s table cell to a place of the page stays as written, and lands', () => {
  const html = render('<# #sec:top | Top #>\n\n<minipage #mp:o>\n| Need | Where |\n|---|---|\n| A | <a href=#sec:top \\| the top> |\n</minipage>');
  assert.ok(links(html).includes('sec:top') && ids(html).includes('sec:top'), JSON.stringify(links(html)));
});

test('a box in a box: a note in the inner box\'s table cell takes both boxes\' names, and its links land', () => {
  const html = render('<minipage #mp:outer |\n<minipage #mp:inner |\n<table csv +parse-text>\nNeed\n"Partly<note | Not planned.>"\n</table>\n>\n>');
  for (const target of links(html)) assert.ok(ids(html).includes(target), `#${target} leads to an id on the page: ${JSON.stringify(ids(html))}`);
  assert.ok(ids(html).some((id) => id.startsWith('mp-outer-mp-inner-note')), JSON.stringify(ids(html)));
});

// A box written in a table's cell is run like any box (#1075; minipage.md, the deferred phase): its words and its notes
// show. Before, the cell held only its label, and nothing said so.
test('a box in a data table\'s cell shows its words and its note', () => {
  const html = render('<table csv +parse-text>\nKind\n"<minipage #mp:c | Words of the box in a cell.<note | The note of the box in a cell.>>"\n</table>');
  assert.ok(html.includes('Words of the box in a cell.'), `its words: ${html}`);
  assert.ok(html.includes('The note of the box in a cell.') || /mp-c-note-1/.test(html), `its note: ${html}`);
  assert.ok(!html.includes('<tag-error'), `no flag: ${html}`);
});

test('a box in a Markdown table\'s cell shows its words', () => {
  const html = render('| Kind |\n|---|\n| <minipage #mp:d \\| Words of the box in a Markdown cell.> |');
  assert.ok(html.includes('Words of the box in a Markdown cell.'), `its words: ${html}`);
});

// The review of #1075: two bare boxes in cells take names of their own (a box in a data table's cell has no place in
// the file); a box written in a box's own caption is run too.
test('two bare boxes in data table cells: each note\'s ids are their own, and every link lands', () => {
  const html = render('<table csv +parse-text>\nKind\n"<minipage | First bare box.<note | First note.>>"\n"<minipage | Second bare box.<note | Second note.>>"\n</table>');
  const all = ids(html);
  assert.equal(new Set(all).size, all.length, `ids are unique: ${JSON.stringify(all)}`);
  for (const target of links(html)) assert.ok(all.includes(target), `#${target} leads to an id on the page: ${JSON.stringify(all)}`);
  assert.ok(html.includes('First bare box.') && html.includes('Second bare box.'), 'both boxes show their words');
});

// Reply 64: the walk into the cells (#1075) and the rule that no two boxes share a slug (box-id-unique) together. Two
// boxes in two cells of one table whose ids give one slug (`mp:x` and `mp-x` are both `mp-x`): both are run, and the
// later box's ids take `-2`.
test('two boxes in two cells whose ids give one slug: both are run, and the later box\'s ids take -2', () => {
  const html = render('<table csv +parse-text>\nKind\n"<minipage #mp:x | First box.<note | First note.>>"\n"<minipage #mp-x | Second box.<note | Second note.>>"\n</table>');
  const all = ids(html);
  assert.ok(html.includes('First box.') && html.includes('Second box.'), `both boxes show their words: ${html}`);
  assert.equal(new Set(all).size, all.length, `ids are unique: ${JSON.stringify(all)}`);
  for (const target of links(html)) assert.ok(all.includes(target), `#${target} leads to an id on the page: ${JSON.stringify(all)}`);
  assert.ok(all.includes('mp-x-note-1') && all.includes('mp-x-2-note-1'), `the later box's note is mp-x-2-…: ${JSON.stringify(all)}`);
});

test('a box in a box\'s caption shows its words and its note', () => {
  const html = render('<minipage #mp:o caption="Outer <minipage #mp:cap | Box in the caption.<note | Caption box note.>>" | Outer words.>');
  assert.ok(html.includes('Box in the caption.'), `its words: ${html}`);
  assert.ok(ids(html).some((id) => id.startsWith('mp-cap-note')), `its note: ${JSON.stringify(ids(html))}`);
});

export function run() {
  const failed = [];
  for (const [name, fn] of CASES) {
    try { fn(); console.log(`PASS: ${name}`); }
    catch (err) { failed.push(name); console.log(`FAIL: ${name}\n  ${String(err.message).split('\n').join('\n  ')}`); }
  }
  if (failed.length) throw new Error(`minipage-table-cells: ${failed.length} of ${CASES.length} cases failed`);
}
