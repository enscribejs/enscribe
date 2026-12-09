// Data-table cell parsing (#21).
//
// Table cells can carry Enscribe inline markup, but data-format tables
// (<table csv|tsv|json|yaml | …>) hold *data*, so the safe default is
// LITERAL cells. This plugin implements the opt-in that overrides that default,
// keyed by table kind:
//   - a Markdown table is NOT a data format. Bare or tagged (<table md>), its rows
//     are read by the Markdown library and its cells always parse; the gate does
//     that (normalize-to-canonical.js), and this plugin never sees one. The parse
//     flags below are accepted on <table md> and change nothing.
//   - data-format tables are literal UNLESS the author opts in:
//       +parse-text                 parse all cells
//       -parse-text                 force all literal (overrides a global default)
//       parse-columns="a, b"        parse only the named columns
//     or a doc-wide <config parse-data-tables=true> default (per-table wins).
//
// Precedence (per-table attribute > global config > kind baseline) falls out of
// readBoolKwarg's priority (booleans > kwargs > config > default) for the
// all-cells flag, with parse-columns adding named columns on top.
//
// WHY a plugin (not the render handlers): an opted-in cell may contain a <note>,
// <ref>, or <cite>, which only resolve if they are tree-resident when the
// resolution passes (notes / numbering / ref-resolution / cite-resolution) run.
// So this plugin runs in the mdast phase, BEFORE all of those, and parses
// opted-in cells into canonical inline mdast stamped on `node._parsedCells`. The
// shared walkers (discover / walkReplace) descend that stamp, so those passes
// reach the cell content for free — a cell footnote registers/numbers/hoists, and
// a cell ref/cite resolves, exactly like a body one. (#21 originally placed this
// AFTER the notes pass, leaving footnotes-in-cells out of scope; #105 moved it
// before notes to bring them in.) Both render channels (HTML table handler, JATS
// table emitter) then read `_parsedCells` — a parsed column parses in BOTH.
//
// Data payload stays literal: parsing happens on a READ of node.content / the
// src= file; nothing is written back. parse-columns is a display/semantic
// directive on the table, not a mutation of the asset (the asset three-layer
// model — format/identity untouched, display interpreted).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { discover } from '../../core/walkers/discover.js';
import { readBoolKwarg } from '../lib/bool-kwarg.js';
import { parseTableData, DATA_TABLE_FORMATS } from '../handlers/table.js';
import { parseInlineCellToMdast } from '../lib/parse-inline.js';
import { stampHtmlTable } from './html-table-cells.js';
import { ENSCRIBE_CONFIG, ENSCRIBE_LOADED_SOURCES } from '../../core/file-data-keys.js';

// The formats this opt-in applies to: the table host's DATA formats, taken from its one
// format map. A Markdown table is not among them (its cells were read at the gate).
const DATA_FORMAT_SET = new Set(DATA_TABLE_FORMATS);

/** Doc-wide default for whether data-format tables parse their cells. */
const GLOBAL_CONFIG_KEY = 'parse-data-tables';

/**
 * Unified mdast-transform plugin. Stamps `node._parsedCells` on data-format
 * `<table>` nodes whose cells opted into Enscribe markup. A no-op for every
 * other table (so non-opted documents are byte-identical).
 *
 * @param {object} [options]
 * @param {string|null} [options.assetsDir] base dir for resolving `src=` paths
 * @returns {(tree: object, file: object) => void}
 */
export function enscribeTableCellParse(options = {}) {
  const { assetsDir = null } = options;
  return function tableCellParse(tree, file) {
    const config = file?.data?.[ENSCRIBE_CONFIG] ?? null;
    // #195: source-agnostic src= — pre-loaded sources (browser fetch / CLI async) ride
    // file.data, exactly as library-load reads them.
    const loaded = file?.data?.[ENSCRIBE_LOADED_SOURCES] ?? null;
    // Wave-1 walk merge: the #108 raw-HTML-grid stamp (stampHtmlTable) rides this same
    // `table` walk as a second branch. The two stamps are mutually exclusive on
    // positional[0] truthiness (data-format vs no-format), and each branch keeps its own
    // early-return guards — do NOT hoist either's guards above the other. Branch order is
    // cell-parse first (preserves the pre-merge pass order: stampHtmlTable's `_parsedCells`
    // read sees anything this branch stamped). One semantic superset vs the two-pass shape,
    // deliberate: discover descends a just-written `_htmlTable` stamp, so a data-format
    // `<table csv|…>` nested inside a raw-grid cell now gets cell-parsed too (previously
    // invisible to the earlier, already-finished walk; unreachable in the fixture corpus).
    discover(tree, new Map([['table', (node) => {
      stampTable(node, config, assetsDir, loaded);
      stampHtmlTable(node);
    }]]));
  };
}

function stampTable(node, config, assetsDir, loaded) {
  // A table that already carries parsed cells is done — re-stamping would clobber it.
  // This happens for a GFM pipe table: normalize-to-canonical rewrites it to a canonical
  // `<table md>` that CARRIES `_parsedCells` (#280), and `md` is in TABLE_FORMATS, so under a
  // doc-wide <config parse-data-tables=true> this plugin would otherwise re-parse it from a
  // (now empty) content string and wipe the carried markup. Skip it.
  if (node._parsedCells) return;
  const format = node.positional?.[0] ?? null;
  // Only data-format tables. The no-format raw-HTML escape-hatch and any
  // out-of-accept-set token are left to the handler untouched.
  if (!format || !DATA_FORMAT_SET.has(format)) return;

  // Resolve the opt-in directive. `parse-text` (the +/- all-cells flag) goes
  // through readBoolKwarg so per-table +/- beats the global config beats the
  // off baseline. `parse-columns` adds named columns on top.
  const parseAll = readBoolKwarg(node, 'parse-text', config, GLOBAL_CONFIG_KEY, false);
  const parseColsRaw = node.kwargs?.['parse-columns'];
  const parseCols = typeof parseColsRaw === 'string'
    ? parseColsRaw.split(',').map((s) => s.trim()).filter(Boolean)
    : null;
  if (!parseAll && (!parseCols || parseCols.length === 0)) return; // no opt-in → literal

  // Read the data string (src= file or inline content). Read-only — the stored
  // payload is never mutated.
  let rawData;
  const srcPath = node.kwargs?.src ?? null;
  if (srcPath) {
    // #195: pre-loaded src (browser fetch / CLI async) first, else a filesystem read.
    if (loaded && Object.prototype.hasOwnProperty.call(loaded, srcPath)) {
      const entry = loaded[srcPath];
      if (entry?.error != null || typeof entry?.content !== 'string') return; // handler emits the error
      rawData = entry.content;
    } else if (assetsDir) {
      try { rawData = readFileSync(join(assetsDir, srcPath), 'utf8'); }
      catch { return; }                     // read error → handler emits the error table
    } else {
      return;                               // can't read → leave to the handler (literal)
    }
  } else {
    rawData = typeof node.content === 'string' ? node.content : '';
  }

  const hasHeaders = readBoolKwarg(node, 'headers', null, null, true);
  let parsed;
  try { parsed = parseTableData(format, rawData, { hasHeaders }); }
  catch { return; }                         // parse error → handler emits the error table

  const headers = parsed.headers;
  const columnParses = (c) => {
    if (parseAll) return true;
    if (parseCols && headers && parseCols.includes(headers[c])) return true;
    return false;
  };

  // Body cells: parsed columns → canonical inline mdast (resolved later by the
  // resolution plugins via the walkers); other columns → literal text. Headers
  // (column names) stay literal.
  const rows = parsed.rows.map((row) =>
    row.map((cell, c) =>
      columnParses(c)
        ? { inline: parseInlineCellToMdast(String(cell)) }
        : { text: String(cell) },
    ),
  );

  node._parsedCells = { headers, rows };
}
