// The reader of a table's cell (#21; #531, #1047, #1078; interpreter.md §3.5.5).
//
// A data table that parses its cells, and a table written in HTML, read each cell's words with it. A cell's words are
// read by the same step that reads every tag's words, given its one statement (tagWordsOptions, lib/tag-words.js): in
// the document's strict mode, a tag left open recovered, a note's paragraph kept, a setting that is content (a figure's
// `caption=`) read as content. Then the gate runs, with the options the rendering gives its own. The result is canonical
// inline `enscribeTag` / text nodes: `<a>` links, `<i>` / `<b>` emphasis, inline `<code>`, inline math, and the still-
// authorable `<xref>` / `<cite>` (resolved later by the resolution plugins, once the table-cell-parse plugin has made
// these nodes tree-resident).
//
// One rule is a cell's own: it is the words of one line, as a Markdown table's cell is (table.md, "What 'parse' means";
// #990). So the cell's top level is read with the constructs that begin a block switched off by name (micromark's
// `disable`, as the strict modes switch the Markdown idioms off, lib/strict-mode.js): `# of plots`, `- none`,
// `1. first` and `>65 years` are words. A tag's own words inside the cell (a note's) are read whole, by the step. A
// single-line cell parses to one paragraph, which is unwrapped to its inline children (`unwrapSingleParagraph`).

import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { languageParser } from './content-model.js';
import { buildStrictOffProcessor } from './strict-mode.js';
import { innerReader, tagWordsOptions } from './tag-words.js';
import remarkRecursiveContent from '../../parser/recursive-content.js';
import { LINE_OF_TEXT } from '../../parser/reader-states.js';
import { enscribeNormalizeToCanonical } from '../plugins/normalize-to-canonical.js';
import { unwrapSingleParagraph } from '../../core/paragraph-unwrap.js';
import { placeIn, withoutPlaces } from '../../core/content-places.js';
import { readMarkdownCells } from './markdown-cells.js';
import { ENSCRIBE_STRICT_MODE } from '../../core/file-data-keys.js';

// The constructs that begin a block, by their names in micromark, CommonMark's and GFM's (remark-math's display block is
// read nowhere: parser/index.js, MARKDOWN_DISPLAY_CONSTRUCTS). A cell has
// none of them (table.md, "What 'parse' means").
const CELL_BLOCK_CONSTRUCTS = Object.freeze([
  'headingAtx', 'setextUnderline', 'list', 'blockQuote', 'codeFenced', 'codeIndented', 'thematicBreak', 'htmlFlow',
  'table', 'gfmFootnoteDefinition',
]);

/** Switch off the constructs that begin a block, for the reader of a cell. @this {import('unified').Processor} */
function cellWords() {
  const data = this.data();
  data.micromarkExtensions ??= [];
  data.micromarkExtensions.push({ disable: { null: [...CELL_BLOCK_CONSTRUCTS] } });
}

/**
 * A reader of a cell's words into a root: the step that reads a tag's words, given `words` (its one statement,
 * tagWordsOptions). The cell's own top-level reader, with no construct that begins a block, is made for each strict mode
 * the first time a cell of that mode is read. Where the reading says where the words stand (a Markdown table's cell:
 * `places`, the record it made of them, interpreter.md §3.1.5; a cell of a table written in HTML, the record its reader
 * made, #968), what is read from them stands there, before their tags' words are read (#524). A data table's reader
 * does not say where a cell stands (and its rows may be another file's): then what is read has no place, and it
 * carries the file the cell's words stand in, where the reader gives it as `places` (a string; #1087).
 *
 * @param {object} words - remarkRecursiveContent's options (tagWordsOptions)
 * @returns {(text: string, file?: object, places?: Array<object>|string) => object} the root read from `text`
 */
export function cellWordsReaderOf(words) {
  const readWords = remarkRecursiveContent(words);
  const readers = new Map();
  // `places`, where the cell's words stand: the record of their places, or, for a data table's cell, the file they stand
  // in alone, with no line (a string; #1087): what is read then has no place, and carries that file (withoutPlaces).
  const read = (text, file = null, places = null) => {
    const mode = file?.data?.[ENSCRIBE_STRICT_MODE] ?? 'off';
    if (!readers.has(mode)) {
      const reader = mode === 'sigil' || mode === 'canonical' ? buildStrictOffProcessor(mode) : unified().use(remarkParse).use(languageParser());
      readers.set(mode, reader.use(cellWords));
    }
    const reader = readers.get(mode);
    // A cell's words are a line of text, whatever they hold (shorthand-syntax.md, "What each place reads"): a tag alone in
    // a cell is read as one in a sentence is, not as a line at the top of a file.
    const reading = reader.freeze().data('enscribeReading');
    reading?.holders.push(LINE_OF_TEXT);
    let tree;
    try {
      tree = reader.parse(text);
    } finally {
      reading?.holders.pop();
    }
    words.recover?.(tree, reader, text);
    const record = Array.isArray(places) && places.length > 0 ? places : null;
    if (record) placeIn(tree.children ?? [], record);
    readWords(tree, file);
    // A Markdown table in a tag's words in the cell (a note in a data table's cell, its value over lines) is read so too.
    readMarkdownCells(tree, read, file);
    if (!record) withoutPlaces(tree.children ?? [], typeof places === 'string' ? places : '');
    return tree;
  };
  return read;
}

/**
 * A reader of a table's cells: the words, read as `cellWordsReaderOf` reads them, then the gate, given `gate`. A data
 * table's and an HTML table's cells are read so, after the gate has run on the document (table-cell-parse.js).
 *
 * @param {object} words - remarkRecursiveContent's options (tagWordsOptions)
 * @param {object} gate - enscribeNormalizeToCanonical's options
 * @returns {(text: string, file?: object, places?: Array<object>|string) => Array<object>} canonical inline mdast
 *   (phrasing) nodes, placed by `places` where they are a record, else with no places, each carrying the file `places`
 *   names where it is one (a data table's cell; #1087)
 */
export function cellReaderOf(words, gate) {
  const read = cellWordsReaderOf(words);
  return (text, file = null, places = null) => {
    const tree = read(text, file, places);
    unified().use(enscribeNormalizeToCanonical, gate).runSync(tree, file ?? undefined);
    return unwrapSingleParagraph(tree.children ?? []);
  };
}

/** The reader of a cell's words, as the reading and the gate use it for a Markdown table's cells (#1077, #898). */
export function makeCellWordsReader() {
  return cellWordsReaderOf(tagWordsOptions());
}

/** The reader of a table's cells, as the rendering makes it: the step's one statement, and the rendering's gate. */
export function makeCellReader() {
  // The cell's own gate reads a `<table md>`'s rows (a note in a data table's cell, its value over lines, may hold one).
  return cellReaderOf(tagWordsOptions(), { processor: innerReader(), readCellWords: makeCellWordsReader() });
}
