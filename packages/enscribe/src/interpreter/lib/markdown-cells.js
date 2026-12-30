// A Markdown table's cells, read by the one cell reader (#1077, #898; interpreter.md §3.1.5; design-table-form-1.md).
//
// The Markdown library finds a table and cuts its rows and cells, and the parse keeps each cell's own words on its node:
// `words`, as typed with the table's escape taken off, and `contentPlaces`, where they stand in the file
// (parser/from-markdown.js, exitTableContent). Here each cell's words are read by the one cell reader, as a data table's
// cells are, and what it reads takes the place of the words the library kept there, which it does not read
// (parser/index.js, tableKeepingWords): this is the only reading of a cell's words. The reading does this for the
// document right after every tag's words are read (index.js, `enscribeMarkdownCells`), so each step after it, the
// gate and each reader of a name in it among them, sees a cell as it sees a paragraph. The gate does it for a `<table md>`'s
// rows, which it reads itself (normalize-to-canonical.js, readMarkdownRows).

import { unwrapSingleParagraph } from '../../core/paragraph-unwrap.js';

/**
 * Read the words of every Markdown table cell in `tree`, through children and a tag's content.
 *
 * @param {object} tree
 * @param {(text: string, file?: object, places?: Array<object>) => object} readWords - the one cell reader's reading of
 *   words into a root (lib/parse-inline.js, makeCellWordsReader)
 * @param {object} [file] - the run's file: its strict mode, and what is said about the cell
 */
export function readMarkdownCells(tree, readWords, file = null) {
  const visit = (node) => {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'tableCell' && typeof node.words === 'string') {
      node.children = unwrapSingleParagraph(readWords(node.words, file, node.contentPlaces).children ?? []);
      barsWithBackslash(node.children, node.contentPlaces ?? [], new Set(node.escapedBars ?? []));
      delete node.words;
      delete node.escapedBars;
      delete node._wordPieces;
      delete node.contentPlaces;
      return;
    }
    if (Array.isArray(node.children)) node.children.forEach(visit);
    if (Array.isArray(node.content)) node.content.forEach(visit);
  };
  visit(tree);
}

/**
 * In a cell a tag's bar is written `\|`, and the backslash, the table's, is part of the bar (source-constructs.md). The
 * words were read with that backslash taken off, so a
 * bar's part starts at the `|`. The parse noted which characters of the words were bars written `\|` (`escapedBars`);
 * the record, which is placed with the rows, says which character stands where.
 */
function barsWithBackslash(nodes, record, escapedBars) {
  // The character of the words that stands at `point` (its record's entry), and whether it is a bar written `\|`.
  const backslashBefore = (point) => escapedBars.has(record.find((entry) => entry.offset === point.offset)?.at);
  const visit = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node.constructs)) {
      node.constructs = node.constructs.map((part) => (part.kind === 'bar' && part.start && backslashBefore(part.start)
        ? { ...part, start: { ...part.start, column: part.start.column - 1, offset: part.start.offset - 1 } }
        : part));
    }
    if (Array.isArray(node.children)) node.children.forEach(visit);
    if (Array.isArray(node.content)) node.content.forEach(visit);
  };
  nodes.forEach(visit);
}
