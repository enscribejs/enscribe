// A table's header row is a row of cells (#478).
//
// The cells a table carries (`_parsedCells`) have one shape: `{ text }` for a literal cell,
// `{ inline }` for a cell that holds markup. The header row is a row of those cells too, so the
// one descent the walkers share reaches a header cell as it reaches a body cell, and the HTML
// handler and the JATS emitter build a `<th>` the way they build a `<td>`.
//
// Two producers stamp the carrier:
//   - the gate, for a Markdown table (bare, or `<table md>…</table>`);
//   - table-cell-parse, for a data-format table that opted its cells into markup. Its header
//     cells are always `{ text }` (the column names): a data table's header cells read no
//     markup, which is issue #516.

import assert from 'node:assert/strict';
import { liftToCanonicalMdast, buildEnscribePipeline } from '../src/interpreter/index.js';
import { discover } from '../src/core/walkers/discover.js';
import { descendCellArrays } from '../src/core/walkers/cell-descent.js';
import { enscribeTableCellParse } from '../src/interpreter/plugins/table-cell-parse.js';

const tables = (tree) => {
  const found = [];
  discover(tree, new Map([['table', (node) => found.push(node)]]));
  return found;
};
const gateTable = (source) => tables(liftToCanonicalMdast(source))[0];
// The rendered page with the whitespace between its tags removed (the output is indented).
const R = (source) => String(buildEnscribePipeline({}).processSync(source)).replace(/>\s+</g, '><');

const ROWS = '| A | B |\n|---|---|\n| 1 | 2 |';
const SPELLINGS = {
  'bare': (rows) => `${rows}\n`,
  '<table md>': (rows) => `<table md>\n${rows}\n</table>\n`,
};

export async function run() {
  // ── the gate: a Markdown table's header row is a row of cells, in both spellings ──────────
  for (const [spelling, write] of Object.entries(SPELLINGS)) {
    const { headers, rows } = gateTable(write(ROWS))._parsedCells;
    assert.deepEqual(headers, [{ text: 'A' }, { text: 'B' }], `${spelling}: the header row is a row of cells`);
    assert.deepEqual(rows, [[{ text: '1' }, { text: '2' }]], `${spelling}: and the body rows are rows of the same cells`);
  }
  console.log('PASS: header cells — a Markdown table carries its header row as cells, in both spellings');

  // ── table-cell-parse: a data table that opted in carries its header row as { text } cells ──
  {
    const table = {
      type: 'enscribeTag', tagname: 'table', id: null, classes: [],
      positional: ['csv'], kwargs: {}, booleans: { 'parse-text': true },
      content: 'name,note\nfoo,*bar*\n', isOpaqueContent: true,
    };
    enscribeTableCellParse()({ type: 'root', children: [table] }, { data: {} });
    assert.deepEqual(table._parsedCells.headers, [{ text: 'name' }, { text: 'note' }],
      'a data table\'s header cells are literal cells (the column names)');
    assert.deepEqual(table._parsedCells.rows[0][0].inline?.[0]?.value, 'foo', 'its body cells are read as before');
    // A column is still named by its header text.
    const named = { ...table, _parsedCells: undefined, booleans: {}, kwargs: { 'parse-columns': 'note' } };
    enscribeTableCellParse()({ type: 'root', children: [named] }, { data: {} });
    assert.deepEqual(named._parsedCells.rows[0][0], { text: 'foo' }, 'parse-columns: an unnamed column stays literal');
    assert.ok(Array.isArray(named._parsedCells.rows[0][1].inline), 'parse-columns: the column named by its header text is read');
    // No header row: no header cells.
    const headless = { ...table, _parsedCells: undefined, booleans: { 'parse-text': true, headers: false } };
    enscribeTableCellParse()({ type: 'root', children: [headless] }, { data: {} });
    assert.equal(headless._parsedCells.headers, null, '-headers: no header row');
    assert.equal(headless._parsedCells.rows.length, 2, '-headers: the first row is a body row');
  }
  console.log('PASS: header cells — a data table that opted in carries its header row as literal cells');

  // ── the one descent: header cells first, then the body, in document order ─────────────────
  {
    const head = [{ type: 'text', value: 'in the header' }];
    const body = [{ type: 'text', value: 'in the body' }];
    const node = {
      _parsedCells: {
        headers: [{ text: 'plain' }, { inline: head }],
        rows: [[{ inline: body }, { text: 'plain' }]],
      },
    };
    const seen = [];
    descendCellArrays(node, (inline) => seen.push(inline));
    assert.equal(seen.length, 2, 'both cells that hold markup are descended; literal cells are not');
    assert.equal(seen[0], head, 'the header cell is descended first');
    assert.equal(seen[1], body, 'then the body cell');
    const headless = { _parsedCells: { headers: null, rows: [[{ inline: body }]] } };
    const seenHeadless = [];
    descendCellArrays(headless, (inline) => seenHeadless.push(inline));
    assert.deepEqual(seenHeadless, [body], 'a table with no header row descends its body rows');
  }
  console.log('PASS: header cells — the shared descent reaches a header cell like a body cell, header row first');

  // ── rendering is unchanged for a literal header cell (the data formats are byte-identical) ──
  {
    assert.match(R('<table csv +parse-text | name,note\nfoo,*bar*>\n'),
      /<thead><tr><th>name<\/th><th>note<\/th><\/tr><\/thead><tbody><tr><td>foo<\/td><td><i>bar<\/i><\/td><\/tr><\/tbody>/,
      'csv +parse-text: the header row renders as before');
    for (const [spelling, write] of Object.entries(SPELLINGS)) {
      assert.match(R(write(ROWS)), /<thead><tr><th>A<\/th><th>B<\/th><\/tr><\/thead><tbody><tr><td>1<\/td><td>2<\/td><\/tr><\/tbody>/,
        `${spelling}: a plain header row renders as before`);
    }
  }
  console.log('PASS: header cells — a literal header cell renders as it did (csv +parse-text, and a Markdown table in both spellings)');
}
