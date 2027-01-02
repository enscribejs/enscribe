// Who owns a line that comes while a tag is open: the tag, or a Markdown block (#1152;
// `design-who-owns-the-line-1.md`, accepted in reply 104 to session 41).
//
// The rule (notes/specs/shorthand-syntax.md, "A tag holds its paragraph open"): a tag holds the lines it runs over
// from its `<` to its closer, whatever they begin with, and no Markdown block starts outside it in between. The
// exceptions that are meant are data here (`shouldBe`): a blank line ends Markdown's `$$`, a formula tag opened in a
// line, and an opener's settings; a container ends first; inside the tag its text is read as its text is read.
//
// The table is made, not written by hand. Rows are every way Markdown starts or ends a block at the start of a line;
// columns are every state an open tag can be in when that line comes. Each cell is a small document: the column's
// lines before, the row's lines, the column's lines after. The pipeline's own parser reads it, and the parsed tree
// says who owns the row's first line: the tag when the node the tag made (at its opener) holds that line's first
// character. What the tag then makes of the line is its own reading (a list mark in its settings is a grammar error
// of the settings; a quotation line's `>` closes a short form), so the line is the tag's either way.
//
// A new Markdown form is a new row, a new tag state a new column. The cells wrong today are listed in KNOWN_WRONG
// with their issue; the test fails when a right cell turns wrong, and when a listed cell turns right (take it off
// the list in the branch that mends it).
//
//   node test/who-owns-the-line.test.js           the checks
//   node test/who-owns-the-line.test.js --table   the table, as the design note shows it

import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { VFile } from 'vfile';
import { buildEnscribePipeline } from '../src/interpreter/index.js';

// ─── Rows: the lines Markdown reads at the start of a line ─────────────────────────────────────────────────────
export const ROWS = [
  { key: 'quote', label: '`>` a quotation', lines: ['> a quotation'] },
  { key: 'dash', label: '`-` a list item', lines: ['- a list item'] },
  { key: 'star', label: '`*` a list item', lines: ['* a list item'] },
  { key: 'plus', label: '`+` a list item', lines: ['+ a list item'] },
  { key: 'num', label: '`1.` a numbered item', lines: ['1. a numbered item'] },
  { key: 'heading', label: '`#` a heading', lines: ['# A heading'] },
  { key: 'fence', label: '```` ``` ```` a fence', lines: ['```', 'code', '```'] },
  { key: 'tilde', label: '`~~~` a fence', lines: ['~~~', 'code', '~~~'] },
  { key: 'rule-star', label: '`***` a rule', lines: ['***'] },
  { key: 'rule-under', label: '`___` a rule', lines: ['___'] },
  { key: 'setext-eq', label: '`===` an underline', lines: ['==='] },
  { key: 'setext-dash', label: '`---` an underline', lines: ['---'] },
  { key: 'indent', label: 'four spaces', lines: ['    indented code'] },
  { key: 'html', label: 'an HTML block', lines: ['<!-- a comment -->'] },
  { key: 'table', label: '`|` a table', lines: ['| a | b |', '|---|---|', '| 1 | 2 |'] },
  { key: 'linkdef', label: 'a link definition', lines: ['[x]: https://example.com'] },
  { key: 'notedef', label: 'a note definition', lines: ['[^1]: A note.'] },
  { key: 'blank', label: 'a blank line', lines: [''] },
  { key: 'dollars', label: '`$$` a display', lines: ['$$', 'x^2', '$$'] },
  { key: 'enscribe', label: 'an Enscribe block', lines: ['<aside | Aside text.>'] },
];

// ─── Columns: the state an open tag is in when the row's line comes ────────────────────────────────────────────
// `opener`: the characters in the first line before where the tag's node starts; `closer`: the characters in the
// last line after that end the tag; `prefix`: what each of the row's lines begins with (a quotation's `> `).
export const COLUMNS = [
  { key: 'none', head: 'M', label: 'no tag open (Markdown)', before: ['Some text'], after: ['more text.'] },
  { key: 'set-in', head: 'S·l', label: 'settings, in a line', before: ['Text <b .wide'], after: ['.narrow> text</b> end.'], opener: '<b', closer: '</b>' },
  { key: 'set-block', head: 'S·b', label: 'settings, a block tag', before: ['<aside .wide'], after: ['.narrow | Body.>'], opener: '<aside', closer: 'Body.>' },
  { key: 'text-in', head: 'W·l', label: 'text after the bar, in a line', before: ['Text <b | text'], after: ['more> end.'], opener: '<b', closer: 'more>' },
  { key: 'text-block', head: 'W·b', label: 'text after the bar, a block tag', before: ['<aside | Text.'], after: ['More.>'], opener: '<aside', closer: 'More.>' },
  { key: 'text-quote', head: 'W·q', label: 'text after the bar, in a quotation', before: ['> Text <b | text'], after: ['> more> end.'], prefix: '> ', opener: '<b', closer: 'more>' },
  { key: 'long-in', head: 'L·l', label: 'a long form opened after text', before: ['Text <b>text'], after: ['more</b> end.'], opener: '<b', closer: '</b>' },
  { key: 'long-block', head: 'L·b', label: 'a long form\'s body, a block tag', before: ['<aside>', 'Text.'], after: ['</aside>'], opener: '<aside', closer: '</aside>' },
  { key: 'typed-set', head: 'T·s', label: 'shown as typed, settings', before: ['Text <item .wide'], after: ['.narrow | text> end.'], opener: '<item', closer: 'text>' },
  { key: 'typed-text', head: 'T·w', label: 'shown as typed, text after the bar', before: ['Text <item | text'], after: ['more> end.'], opener: '<item', closer: 'more>' },
  { key: 'typed-block', head: 'T·b', label: 'shown as typed, a block line', before: ['<item | Text.'], after: ['More.>'], opener: '<item', closer: 'More.>' },
  { key: 'code-in', head: 'K·c', label: 'kept as written: the code sign, in a line', before: ['Text <`code'], after: ['more`> end.'], opener: '<`', closer: '`>' },
  { key: 'math-in', head: 'K·m', label: 'kept as written: the math sign, in a line', before: ['Text <$ x +'], after: ['y $> end.'], opener: '<$', closer: '$>' },
  { key: 'formula-in', head: 'K·f', label: 'kept as written: a formula tag, in a line', before: ['Text <math>x +'], after: ['y</math> end.'], opener: '<math', closer: '</math>' },
  { key: 'code-block', head: 'K·cb', label: 'kept as written: a code block', before: ['<code-block>'], after: ['</code-block>'], opener: '<code-block', closer: '</code-block>' },
  { key: 'dollars-block', head: 'K·$$', label: 'kept as written: a `$$` display', before: ['$$', 'x +'], after: ['y', '$$'], opener: '$$', closer: '$$' },
];

// ─── What the rule says each cell should be ────────────────────────────────────────────────────────────────────
// A blank line ends Markdown's `$$` and a formula tag opened in a line (#967, #1011); the math sign `<$` is a sign like
// any other, which a blank line does not end. A blank line ends an opener's settings (reply 104 to session 41: an
// author does not mean one inside them). A blank line inside a tag's text stays held.
const BLANK_ENDS = new Set(['formula-in', 'dollars-block', 'set-in', 'set-block', 'typed-set']);
export function shouldBe(row, column) {
  if (column.key === 'none') return 'markdown';
  if (row.key === 'blank' && BLANK_ENDS.has(column.key)) return 'markdown';
  return 'tag';
}

// The cells wrong today, each with the issue that holds it. A branch that mends a cell takes it off this list.
const ALL_BUT = (...rows) => ROWS.map((r) => r.key).filter((k) => !rows.includes(k));
// Markdown keeps four spaces, a link definition and a `$$` line in a paragraph anyway, so those are right by accident
// in the states that hold nothing.
const KEPT_BY_MARKDOWN = ['indent', 'linkdef', 'dollars'];
export const KNOWN_WRONG = {
  'set-in': { issue: 1152, rows: ALL_BUT(...KEPT_BY_MARKDOWN, 'blank') }, // the quotation row is #1144 too
  'set-block': { issue: 1152, rows: ['blank'] },
  'long-in': { issue: 1152, rows: ALL_BUT(...KEPT_BY_MARKDOWN) },
  'typed-set': { issue: 1152, rows: ALL_BUT('blank') }, // the quotation row is #1144 too
  'typed-text': { issue: 1152, rows: ALL_BUT() },
  'typed-block': { issue: 1152, rows: ALL_BUT() },
};

// ─── Reading one cell ──────────────────────────────────────────────────────────────────────────────────────────
export function cellDocument(row, column) {
  const prefix = column.prefix ?? '';
  const rowLines = row.lines.map((line) => (line === '' ? prefix.trimEnd() : prefix + line));
  return [...column.before, ...rowLines, ...column.after].join('\n') + '\n';
}

function nodesOf(node, into = []) {
  into.push(node);
  for (const child of node.children ?? []) nodesOf(child, into);
  if (Array.isArray(node.content)) for (const child of node.content) if (child?.type) nodesOf(child, into);
  return into;
}
const startOf = (n) => n.position?.start?.offset;
const endOf = (n) => n.position?.end?.offset;
// The tag's own node: an Enscribe tag, its error, or the text of a tag shown as typed; never a block that happens to
// begin where the tag begins (a heading whose text begins with it).
const TAG_NODES = new Set(['enscribeTag', 'enscribeTagError', 'text']);

/**
 * Who owns the row's first line in the cell's document: `tag` or `markdown`.
 * @param {ReturnType<typeof buildEnscribePipeline>} pipeline
 */
export function ownerOf(pipeline, row, column) {
  const doc = cellDocument(row, column);
  const lineStart = column.before.join('\n').length + 1;
  const first = doc.split('\n')[column.before.length];
  const indent = column.prefix && first.startsWith(column.prefix) ? column.prefix.length : 0;
  // The row's first line: where its first character stands (a blank line: where the line is).
  const at = lineStart + indent + first.slice(indent).match(/^ */)[0].length;
  if (column.opener === undefined) return 'markdown';
  const opener = column.before[0].indexOf(column.opener);
  const tree = pipeline.parse(new VFile({ path: 'cell.emd', value: doc }));
  const nodes = nodesOf(tree);
  const tag = nodes.find((n) => startOf(n) === opener && TAG_NODES.has(n.type));
  if (!tag) return 'markdown';
  // A tag shown as typed is shown in pieces, one for each line it runs over, each a text node marked `shownAsTyped`:
  // its extent runs through the pieces that follow its first without a gap (a piece with a warning of its own begins
  // another tag).
  let end = endOf(tag);
  if (tag.type === 'text' && tag.data?.shownAsTyped) {
    const pieces = nodes.filter((n) => n.type === 'text' && n.data?.shownAsTyped && !n.data?.enscribeWarning);
    for (let next = pieces.find((n) => startOf(n) === end); next; next = pieces.find((n) => startOf(n) === end)) end = endOf(next);
  }
  return startOf(tag) <= at && at < end ? 'tag' : 'markdown';
}

/** Every cell: its owner, what the rule says, and whether it is listed as wrong. */
export function readTable(pipeline = buildEnscribePipeline({ embedResources: false })) {
  const cells = [];
  for (const row of ROWS) {
    for (const column of COLUMNS) {
      const owner = ownerOf(pipeline, row, column);
      const want = shouldBe(row, column);
      const listed = KNOWN_WRONG[column.key]?.rows.includes(row.key) ?? false;
      cells.push({ row, column, owner, want, right: owner === want, listed });
    }
  }
  return cells;
}

export function run() {
  const cells = readTable();
  const turnedWrong = cells.filter((c) => !c.right && !c.listed);
  const turnedRight = cells.filter((c) => c.right && c.listed);
  const show = (c) => `${c.column.head} × ${c.row.key}: ${JSON.stringify(cellDocument(c.row, c.column))} is the ${c.owner}'s line`;
  assert.deepEqual(turnedWrong.map(show), [], 'a line the rule gives to one owner went to the other');
  assert.deepEqual(turnedRight.map(show), [], 'a cell listed as wrong is right now: take it off KNOWN_WRONG');
  for (const [key, { rows }] of Object.entries(KNOWN_WRONG)) {
    assert.ok(COLUMNS.some((c) => c.key === key), `KNOWN_WRONG names a column that is not in the table: ${key}`);
    for (const r of rows) assert.ok(ROWS.some((x) => x.key === r), `KNOWN_WRONG names a row that is not in the table: ${r}`);
  }
  const wrong = cells.filter((c) => !c.right).length;
  console.log(`PASS: who owns the line — ${cells.length} cells (${ROWS.length} lines × ${COLUMNS.length} states), ${cells.length - wrong} right, ${wrong} listed as wrong (#1152)`);
}

function table() {
  const cells = readTable();
  let out = `| line that comes | ${COLUMNS.map((c) => c.head).join(' | ')} |\n|---|${COLUMNS.map(() => ':-:').join('|')}|\n`;
  for (const row of ROWS) {
    out += `| ${row.label.replace(/\|/g, '\\|')} | ${COLUMNS.map((column) => {
      const c = cells.find((x) => x.row === row && x.column === column);
      return column.key === 'none' ? '·' : c.right ? '✓' : '**✗**';
    }).join(' | ')} |\n`;
  }
  out += `\nColumns: ${COLUMNS.map((c) => `**${c.head}** ${c.label}`).join('; ')}.\n`;
  console.log(out);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--table')) table();
  else run();
}
