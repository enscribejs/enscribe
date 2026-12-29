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
import { enscribeNormalizeToCanonical, contentAttributesOf } from '../plugins/normalize-to-canonical.js';
import { unwrapSingleParagraph } from '../../core/paragraph-unwrap.js';
import { withoutPlaces, placeIn } from '../../core/content-places.js';
import { ENSCRIBE_STRICT_MODE } from '../../core/file-data-keys.js';

// The constructs that begin a block, by their names in micromark, CommonMark's and GFM's (remark-math's display block is
// read nowhere: parser/index.js, MARKDOWN_DISPLAY_CONSTRUCTS). A cell has
// none of them (table.md, "What 'parse' means").
export const CELL_BLOCK_CONSTRUCTS = Object.freeze([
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
 * A reader of a table's cells: the step that reads a tag's words, given `words` (its one statement, tagWordsOptions),
 * then the gate, given `gate`. The cell's own top-level reader, with no construct that begins a block, is made for each
 * strict mode the first time a cell of that mode is read.
 *
 * A cell whose words stand in the document's file is given where they stand (`places`, the record `cellPlaces` gives;
 * core/content-places.js): what is read from it is placed in the file, its file, line and column, as what is read from
 * a tag's words is, and what is said about it names that line (#968; recursive-content-spec.md, "What is not placed").
 * A cell given no record (a data table's) is read with no place.
 *
 * @param {object} words - remarkRecursiveContent's options (tagWordsOptions)
 * @param {object} gate - enscribeNormalizeToCanonical's options
 * @returns {(text: string, file?: object, places?: Array<object>|null) => Array<object>} canonical inline mdast
 *   (phrasing) nodes: placed in the file when `places` is given, else with no places
 */
export function cellReaderOf(words, gate) {
  const readWords = remarkRecursiveContent(words);
  const readers = new Map();
  return (text, file = null, places = null) => {
    const mode = file?.data?.[ENSCRIBE_STRICT_MODE] ?? 'off';
    if (!readers.has(mode)) {
      const reader = mode === 'sigil' || mode === 'canonical' ? buildStrictOffProcessor(mode) : unified().use(remarkParse).use(languageParser());
      readers.set(mode, reader.use(cellWords));
    }
    const reader = readers.get(mode);
    const tree = reader.parse(text);
    words.recover?.(tree, reader, text);   // reads the cell's own words by their offsets, before they are placed
    // A cell whose words stand in the file stands where the file has them, placed before the tags in it are read (#524,
    // #968), as a box's words are.
    if (places) placeIn(tree.children ?? [], places);
    readWords(tree, file);
    // Where a data table's cell stands, the table's reader does not say (and its rows may be another file's): what is read
    // from it has no place (#524; recursive-content-spec.md, "What is not placed"). The places are taken off before the
    // gate, so that what the gate says about such a cell names no line, not a line of the cell's own words.
    if (!places) withoutPlaces(tree.children ?? []);
    unified().use(enscribeNormalizeToCanonical, gate).runSync(tree, file ?? undefined);
    return unwrapSingleParagraph(tree.children ?? []);
  };
}

/** The reader of a table's cells, as the rendering makes it: the step's one statement, and the rendering's gate. */
export function makeCellReader() {
  return cellReaderOf(tagWordsOptions(), { processor: innerReader(), contentAttributesOf });
}
