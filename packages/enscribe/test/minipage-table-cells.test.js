// A box and a table's cells, each way round (minipage.md, "DOM id namespace"; reply 17 to session
// 41, section 3: the comparison page's table stands in a minipage, with a note in some of its cells). A note, an id or
// a link written in a cell is renamed with the box's name, like one in the box's words, so it still leads where it did.
//
// The other way round, a box WRITTEN in a cell is found there and its body is run like any other box's (#1075): the
// box pass reaches what a node carries beside its body, by the shared descent (core/walkers/cell-descent.js), as the
// other walkers do.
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

test('a box in a data table\'s cell: its words and its note are shown, and the mark leads to the note', () => {
  const html = render('<table csv +parse-text>\nNeed\n"<minipage #mp:cell | Words in the cell box.<note | A note in the cell box.>>"\n</table>');
  assert.ok(html.includes('Words in the cell box.'), 'the box\'s words are shown');
  assert.ok(html.includes('A note in the cell box.'), 'the box\'s note is shown');
  assert.ok(ids(html).includes('mp-cell-noteref-1') && ids(html).includes('mp-cell-note-1'), JSON.stringify(ids(html)));
  assert.ok(links(html).includes('mp-cell-note-1') && links(html).includes('mp-cell-noteref-1'), JSON.stringify(links(html)));
});

test('a box in a Markdown table\'s cell: its words are shown', () => {
  const html = render('| Need | Enscribe |\n|---|---|\n| A PDF | <minipage #mp:m \\| Words in the cell box.> |');
  assert.ok(html.includes('Words in the cell box.'), 'the box\'s words are shown');
});

test('two boxes in cells: both are found, and each is numbered in the document\'s order', () => {
  const html = render('<table csv +parse-text>\nNeed\n"<minipage #mp:c1 | Words one.>"\n"<minipage #mp:c2 | Words two.>"\n</table>');
  assert.ok(html.includes('Words one.') && html.includes('Words two.'), 'both boxes\' words are shown');
  const labels = [...html.matchAll(/<minipage-label>([^<]+)<\/minipage-label>/g)].map((m) => m[1]);
  assert.deepEqual(labels, ['Minipage 1.', 'Minipage 2.'], JSON.stringify(labels));
});

export function run() {
  const failed = [];
  for (const [name, fn] of CASES) {
    try { fn(); console.log(`PASS: ${name}`); }
    catch (err) { failed.push(name); console.log(`FAIL: ${name}\n  ${String(err.message).split('\n').join('\n  ')}`); }
  }
  if (failed.length) throw new Error(`minipage-table-cells: ${failed.length} of ${CASES.length} cases failed`);
}
