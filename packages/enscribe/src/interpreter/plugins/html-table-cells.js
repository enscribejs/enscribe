// #108: re-resolve Enscribe inline inside a no-format raw-HTML `<table>`.
//
// The JATS importer serializes a complex (HTML-layout) table to `.emd` as the
// no-format `<table>` escape hatch whose content is an HTML grid carrying
// Enscribe inline *source* in its cells (#106's `htmlGridToSource`, which
// HTML-escapes the source: `<cite @k>` → `&lt;cite @k&gt;`). On a fresh render of
// that `.emd`, the table node arrives with that content as an opaque string and
// NO `_htmlTable` stamp (the importer's in-memory stamp doesn't survive
// serialization), so the handler's raw branch emits `{type:'raw'}` and the cells
// never resolve — the `import-jats --emd` → `render` round-trip shows literal
// source.
//
// This step (`stampHtmlTable`, the second branch of table-cell-parse.js's one `table` walk) closes that round-trip.
// In the mdast phase (BEFORE the notes /
// numbering / cross-reference / cite resolution passes, like #21's cell-parse), it parses the
// escape-hatch content as an HTML grid, recovers each cell's Enscribe inline
// source, parses it to canonical inline mdast (the same reader of a cell as #21/#105,
// makeCellReader), and stamps the SAME `node._htmlTable` shape #106 defined — so the
// shared walkers descend it, and the HTML handler and JATS emitter render it,
// with zero changes to any of them. It also makes a hand-authored raw-HTML
// `<table>` whose cells carry Enscribe inline first-class (`<td>see <cite @k></td>`
// resolves), not just importer output.
//
// Scope guard: only no-format `<table>` nodes whose content actually looks like a
// grid (`<tr>`); a no-format `<table>` of other raw HTML is left as raw
// passthrough, and a data table is left to its one read (table-cell-parse.js). A table
// already carrying `_htmlTable` / `_parsedCells` (importer direct path, or the one read) is
// untouched. So documents without a raw-HTML grid table are byte-identical.

import { fromHtml } from 'hast-util-from-html';
import { makeCellReader } from '../lib/parse-inline.js';
import { isHtmlGridTable } from '../handlers/table.js';
import { placesOfWords } from '../../core/content-places.js';
import { typedWords, wordsNotReadSentence, WORDS_NOT_READ_RULE } from '../../core/words-not-read.js';

/**
 * The #108 visitor: guards itself (a table written in HTML, unstamped) and stamps. What the grid reader skips that
 * holds words, it says twice (table.md, "Reading a data table"; interpreter.md §3.5.6): a flag the handler draws as
 * a row across the grid, and a message at the table's tag.
 *
 * LIFESPAN (#865, #869; ruled 2026-12-21 as (B)): these messages go when such a table is read by Enscribe's own
 * reader (#865's design), which shows what this reader skips.
 *
 * @param {object} node
 * @param {object} [file] - the run's file, whose messages the problems are written to
 * @param {(text: string, file?: object, places?: Array<object>|string|null) => Array<object>} [readCell] - the reader of a
 *   cell's words (makeCellReader), given where they stand (placesOfWords), or the file they stand in (#1087)
 */
export function stampHtmlTable(node, file = null, readCell = makeCellReader()) {
  if (isTableWithNoRows(node)) {
    // A table with no format word, no file and no rows (#892): no reader reads its words as rows. The handler draws its
    // caption over an empty table, and its words as typed after it; the run says so, in the one sentence of words a
    // tag does not read (principles.md, "Words a tag does not read are shown as typed").
    const words = typedWords(node.content);
    if (words) {
      node._wordsNotRead = words;
      file?.message?.(wordsNotReadSentence('table', TABLE_READS_ROWS), node, `table:${WORDS_NOT_READ_RULE}`);
    }
    return;
  }
  if (!isHtmlGridTable(node)) return;
  if (node._htmlTable || node._parsedCells) return; // already structured

  // The <caption> that opened the body was taken out of it by the reading (its caption, or set aside and the gate's to
  // flag); a <caption> still in it is one the reading could not take, which this reader says it does not show.
  // A cell's words stand where the file has them (#968; recursive-content-spec.md, "What is not placed"): its reader
  // says where each cell begins in the table's words, and the decoding keeps where each character it keeps stands (an
  // entity's character at its `&`), so the cell's reader is given the record of its words (placesOfWords, the one
  // statement of where a cell's words stand).
  const places = node.contentPlaces ?? null;
  const read = (raw, from) => {
    const words = decodeEntities(raw);
    const record = places && from != null ? placesOfWords(places, words.indexes.map((at) => from + at)) : null;
    return readCell(words.text, file, record);
  };
  const grid = parseHtmlGrid(node.content, read);
  if (!grid.rows.length) return;
  node._htmlTable = grid.flags.length ? grid : { rows: grid.rows };
  for (const words of grid.flags) file?.message?.(words, node, 'table:html');
}

/**
 * A table with no format word, no file that names its rows and no row written in HTML (`<tr>`): its words are no rows
 * any reader reads (#892). A data table is its one read's (`_parsedCells`), and one written in HTML this reader's.
 * @param {object} node
 * @returns {boolean}
 */
export function isTableWithNoRows(node) {
  return node?.tagname === 'table' && !node.positional?.[0] && node.kwargs?.src == null && !node._parsedCells &&
    !node._htmlTable && !isHtmlGridTable(node);
}

// Why a table's words are not read (core/words-not-read.js): what it reads instead.
const TABLE_READS_ROWS = 'A <table> with no format word holds rows written in HTML (<tr>), and this one holds none.';

// ─── HTML grid → `_htmlTable` ────────────────────────────────────────────────
// `{ rows, flags? }`: the rows and cells the grid reader keeps, and what it skips that holds words, in the words the
// spec lists (table.md, "Reading a data table"; LIFESPAN: until #865's design reads these tables itself).

function parseHtmlGrid(content, read) {
  // Wrap in <table> so parse5 keeps thead/tbody/tr/td structure (a bare <thead>
  // fragment would be reparented). Offsets below index into this wrapped string.
  const W = `${WRAP}${content}</table>`;
  const root = fromHtml(W, { fragment: true });
  const table = findFirst(root, 'table');
  const rows = [];
  const flags = [];
  const say = (words) => { if (!flags.includes(words)) flags.push(words); };
  // Words outside a cell: an HTML parser moves them out in front of the table (foster parenting), so they are
  // beside it, not in it.
  for (const child of root.children ?? []) {
    if (child === table) continue;
    const words = textOf(child).replace(/\s+/g, ' ').trim();
    if (words) say(`Table: words outside a cell are not shown: ${words}`);
  }
  if (table) {
    for (const child of table.children) {
      if (child.type !== 'element') continue;
      if (child.tagName === 'thead') addRows(child, 'head', W, rows, say, read);
      else if (child.tagName === 'tbody' || child.tagName === 'tfoot') addRows(child, 'body', W, rows, say, read);
      else if (child.tagName === 'tr') pushRow(child, 'body', W, rows, say, read);
      // A <caption> the leading-child step did not take (its words start on its line and hold a blank line,
      // #869): the grid has no place for it.
      else if (child.tagName === 'caption' && textOf(child).trim()) say('Table: the words of its `<caption>` are not shown.');
    }
  }
  return { rows, flags };
}

function addRows(section, kind, W, rows, say, read) {
  for (const tr of section.children) {
    if (tr.type === 'element' && tr.tagName === 'tr') pushRow(tr, kind, W, rows, say, read);
  }
}

/**
 * A cell written in Enscribe's own form (`<td | North>`): an HTML parser reads `|` and the words as attributes, so
 * the cell has no words (#865). Its start tag as written, and how to write it, or null.
 */
function enscribeFormCell(el, W) {
  if (!el.properties || !Object.prototype.hasOwnProperty.call(el.properties, '|')) return null;
  const start = el.position?.start?.offset;
  if (start == null) return null;
  const written = W.slice(start, W.indexOf('>', start) + 1);
  const m = written.match(/^<(t[dh])\b([^|>]*)\|([^>]*)>$/i);
  if (!m) return null;
  return `Table: Enscribe does not read a cell written as \`${written}\`. Write \`<${m[1]}${m[2].trimEnd()}>${m[3].trim()}</${m[1]}>\`.`;
}

function pushRow(tr, section, W, rows, say, read) {
  const cells = [];
  let allDivider = true;
  for (const el of tr.children) {
    if (el.type !== 'element' || (el.tagName !== 'td' && el.tagName !== 'th')) continue;
    const own = enscribeFormCell(el, W);
    if (own) say(own);
    const divider = isDividerCell(el);
    if (!divider) allDivider = false;
    const inner = divider ? { source: '', from: null } : innerSource(el, W);
    const cell = { header: el.tagName === 'th', inline: read(inner.source, inner.from) };
    const cs = parseInt(el.properties?.colSpan ?? el.properties?.colspan, 10);
    const rs = parseInt(el.properties?.rowSpan ?? el.properties?.rowspan, 10);
    if (Number.isFinite(cs) && cs > 1) cell.colspan = cs;
    if (Number.isFinite(rs) && rs > 1) cell.rowspan = rs;
    // HTML reads the value in any case: the grid carries it in lowercase, the form every writer of a table writes (#514).
    const align = el.properties?.align;
    if (align) cell.align = String(align).toLowerCase();
    cells.push(cell);
  }
  if (!cells.length) return;            // no cells
  if (allDivider) return;               // decorative <hr>-only row → drop (matches #106)
  rows.push({ section, cells });
}

/** Raw inner source of a cell, sliced from the wrapped string by child offsets. */
function innerSource(cell, W) {
  const kids = cell.children ?? [];
  if (!kids.length) return { source: '', from: null };
  const s = kids[0].position?.start?.offset;
  const e = kids[kids.length - 1].position?.end?.offset;
  return (s == null || e == null) ? { source: textOf(cell), from: null } : { source: W.slice(s, e), from: s - WRAP.length };
}

// What the reader wraps the table's words in, so that an HTML parser keeps its rows (parseHtmlGrid).
const WRAP = '<table>';

function isDividerCell(cell) {
  return hasTag(cell, 'hr') && textOf(cell).trim() === '';
}

// The XML/HTML entities that escaping (or hand-authoring) may introduce, decoded in this order: `&amp;` last, so
// `&amp;lt;` → `&lt;` not `<`.
const ENTITIES = [
  [/&lt;/g, () => '<'],
  [/&gt;/g, () => '>'],
  [/&quot;/g, () => '"'],
  [/&apos;/g, () => "'"],
  [/&#x([0-9a-fA-F]+);/g, (_, h) => safeCodePoint(parseInt(h, 16))],
  [/&#(\d+);/g, (_, d) => safeCodePoint(parseInt(d, 10))],
  [/&amp;/g, () => '&'],
];

/**
 * Decode the entities of a cell's words, keeping where each character it keeps stood in them: `indexes[w]` is the index
 * in `s` of the character the decoded words hold at `w`, an entity's character at its `&` (placesOfWords); a character
 * that takes two units (one outside the basic plane, `&#x1F600;`) has its second one column on, inside the entity.
 * @param {string} s
 * @returns {{ text: string, indexes: Array<number> }}
 */
function decodeEntities(s) {
  let text = String(s);
  let indexes = Array.from({ length: text.length }, (_, at) => at);
  for (const [pattern, decode] of ENTITIES) {
    const kept = [];
    let last = 0;
    text = text.replace(pattern, (entity, ...rest) => {
      const at = rest[rest.length - 2];   // where the entity stands in the words before this step
      const character = decode(entity, ...rest);
      for (let k = last; k < at; k++) kept.push(indexes[k]);   // a loop, not a spread: a cell may be long
      for (let k = 0; k < character.length; k++) kept.push(indexes[at] + k);
      last = at + entity.length;
      return character;
    });
    if (last > 0 || kept.length > 0) { for (let k = last; k < indexes.length; k++) kept.push(indexes[k]); indexes = kept; }
  }
  return { text, indexes };
}
function safeCodePoint(n) {
  try { return String.fromCodePoint(n); } catch { return ''; }
}

// ─── tiny hast helpers ───────────────────────────────────────────────────────

function findFirst(node, tagName) {
  if (node.tagName === tagName) return node;
  for (const c of node.children ?? []) {
    if (c.type === 'element' || c.type === 'root') {
      const found = findFirst(c, tagName);
      if (found) return found;
    }
  }
  return null;
}
function hasTag(node, tagName) {
  if (node.tagName === tagName) return true;
  return (node.children ?? []).some((c) => c.type === 'element' && hasTag(c, tagName));
}
function textOf(node) {
  if (node.type === 'text') return node.value ?? '';
  return (node.children ?? []).map(textOf).join('');
}
