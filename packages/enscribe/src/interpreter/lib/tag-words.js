// The step that reads a tag's words, stated once (#531; interpreter.md §3.5.5).
//
// remarkRecursiveContent reads each tag's words again, with the readers and the facts it is given here: the inner
// reader, the strict modes' readers, the tags whose words are blocks (a note keeps its paragraph), the tags that sit in
// a line of text, the recovery of a tag left open, the settings that are content (a figure's `caption=`) and the child a
// body may open with. The reading runs the step over the document with this statement (index.js, enscribeReading), and a
// table's cell is read with it too (lib/parse-inline.js, makeCellReader), so a cell's words are read as every tag's
// words are. A copy of these options built by hand had drifted (#531, #1047, #1078).

import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { FLOW_TAGNAMES, INLINE_TAGNAMES, languageParser } from './content-model.js';
import { buildStrictOffProcessor } from './strict-mode.js';
import { recoverUnclosed } from '../plugins/recover-unclosed-tags.js';
import { contentAttributesOf, leadingChildOf } from '../plugins/normalize-to-canonical.js';

/**
 * The inner reader: what reads a tag's words again (remarkRecursiveContent), and a tagged Markdown table's rows (the
 * gate). The parser's registers in their one order, and no code by indentation: an indented body re-parses its inner
 * constructs (Slice 4, #279's replacement). Both stages build one.
 */
export function innerReader() {
  const disableCodeIndented = function () {
    const data = this.data();
    data.micromarkExtensions ??= [];
    data.micromarkExtensions.push({ disable: { null: ['codeIndented'] } });
  };
  return unified().use(remarkParse).use(languageParser()).use(disableCodeIndented);
}

/**
 * What the step that reads a tag's words is given (remarkRecursiveContent's options), stated once for the reading and a
 * table's cell. Two callers still build their own: lift (liftToCanonicalMdast, #486) and the gate's reading of a
 * `<table md>`'s rows (normalize-to-canonical.js, parseTagContent), which have no strict-mode readers. Each call builds
 * its own readers, so a pipeline that uses them keeps them to itself.
 */
export function tagWordsOptions() {
  return {
    processor: innerReader(),
    processorSigil: buildStrictOffProcessor('sigil'),       // #460: single-sourced construction
    processorCanonical: buildStrictOffProcessor('canonical'),
    flowTagnames: FLOW_TAGNAMES,
    inlineTags: INLINE_TAGNAMES,
    recover: recoverUnclosed,
    contentAttributesOf,
    leadingChildOf,
  };
}
