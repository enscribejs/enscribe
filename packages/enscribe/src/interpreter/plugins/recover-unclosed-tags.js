// Always-render recovery for an unclosed tag.
//
// THE CASE (always-render invariant): a tag whose closer never comes — a long-form `<tag>` with no
// `</tag>`, a short-form `<tag | …` or `<$$ …` with no closing `>` — makes the finder take everything
// after its opener, to the end of its input, as the tag's content, and from-markdown flags the whole
// span as one `enscribeTagError`. Its handler (handlers/parser-errors.js, `createParserErrorHandlers`) renders
// only the inline `<tag-error>` marker, so without this pass every block after the opener vanishes.
// The always-render invariant (notes/specs/principles.md) requires the opposite: malformed input flags
// inline AND the rest of the document still renders. Since a paragraph holds its lines while a tag in
// it is open (#562), a short-form tag opened in a paragraph runs to the end of the document too.
//
// THE RECOVERY: each unclosed error is split into
//     [ the flagged opener , ...reparse(swallowed content) ]
// The marker keeps the inline `<tag-error>` flag and shows the opener alone; its position ends where
// the opener ends. The swallowed content is read again as the document would read it had the tag's
// `<` been plain text, and spliced in after the marker, carrying its places in the document (the
// error records where its content stands, `contentPlaces`, and the one mover places what is read from
// it: core/content-places.js; #524):
//   - Where the content continues the opener's line (a short form opened in running text, or one
//     with words after it on its line), it is not the start of a line: `- item`, `# x` or three
//     backticks right after `<b |` are words of that line. So it is read behind the opener itself,
//     each of the opener's punctuation characters escaped (CommonMark's escapable characters), and
//     the opener's text is then taken off the first text node. Inside a paragraph, the paragraph that
//     first line falls in joins what stood before the tag and the marker.
//   - Where the content starts on the next line (a long form, whose opener ends its line), it is
//     read as it stands.
// Recurses, so an unclosed tag inside the recovered content is recovered too.
//
// The split is made only where blocks may stand: in the document, a block quote, a list item or a
// footnote definition. Elsewhere (a heading, for one) the tag could only run to the end of its
// line, and the flag stands alone with its whole source, as for any other parse error; a long form
// opened in a line (a formula tag, #967), whose error keeps only its opener, is followed there by the
// words it took, as typed.
//
// Runs after strict-mode resolution and before recursive-content, so the recovered flow is processed
// by the rest of the pipeline exactly as top-level flow is. An unclosed tag inside another tag's
// content is found only when recursive content reads that content; it calls `recoverUnclosed` on
// each tree it parses (plugins/recursive-content.js, option `recover`).

import { unified } from 'unified';
import { visit } from 'unist-util-visit';
import { descendCarried } from '../../core/walkers/cell-descent.js';
import { htmlFlow } from 'micromark-core-commonmark';
import { ENSCRIBE_STRICT_MODE } from '../../core/file-data-keys.js';
import { getContentHandler } from '../../core/dsl-registry.js';
import { defaultEnscribeTagAttrs } from '../lib/default-tag-attrs.js';
import { placeAt, placeIn } from '../../core/content-places.js';
import { wholeWithoutCloser } from '../../core/opener-shows.js';
import { NO_CLOSING_TAG } from '../../parser/from-markdown.js';
import { VOCABULARY } from '@enscribejs/ehtml';

/**
 * @param {object} opts
 * @param {import('unified').Processor} opts.processor - the default (mode `off`) parse-only processor,
 *   matching the top-level document parse (remarkParse + enscribeParser()), used to re-parse the
 *   swallowed content back into document flow.
 * @param {import('unified').Processor} [opts.processorSigil] - the `sigil`-mode processor.
 * @param {import('unified').Processor} [opts.processorCanonical] - the `canonical`-mode processor.
 *   In a strict mode the recovered flow must parse with the SAME register(s) off as the top-level
 *   document (resolveStrictMode uses these), so the recovery mirrors recursive-content's selection.
 */
export default function remarkRecoverUnclosedTags(readers = {}) {
  const recover = recoveryOf(readers);
  return function transform(tree, file) {
    // A tree its reader has recovered (the page reader, assembly, a box, the colours) is left as it is (recoveryOf): the
    // run is handed it placed, or put together, and its file's text is not the text it was read from.
    recover(tree, file?.value === undefined ? undefined : String(file.value), file?.data?.[ENSCRIBE_STRICT_MODE]);
  };
}

/**
 * The recovery of a text (shorthand-syntax.md, "A tag that a blank line ends": each text is read again right after it
 * is read, with its own characters). The one function every reader of a text calls on the tree it has just read from
 * that text, before anything places the tree or puts it together with other files: the run's own step for the text it
 * parses, the page reader and every assembly for each file (`resolveAssemblyStrict`), a box's run and the colours' reading
 * of a box. The pipeline keeps it (`enscribeRecoverText`), with the readers the recovery reads again with, one for
 * each strict mode.
 * @param {{ processor: import('unified').Processor, processorSigil?: import('unified').Processor, processorCanonical?: import('unified').Processor }} readers
 * @returns {(tree: object, text: string|undefined, mode?: string) => void}
 */
export function recoveryOf({ processor, processorSigil, processorCanonical } = {}) {
  if (!processor) {
    throw new Error('remarkRecoverUnclosedTags: a `processor` is required to re-parse recovered content.');
  }
  return (tree, text, mode) => {
    // A tree is recovered once, by the reader that read it: one handed on to another reader is left as it is.
    if (tree?.data?.enscribeRecovered) return;
    const active =
      mode === 'canonical' && processorCanonical ? processorCanonical :
      mode === 'sigil' && processorSigil ? processorSigil :
      processor;
    recoverUnclosed(tree, active, text);
    // The tree is recovered once, by the reader that read it; the run's own step then leaves it (above).
    if (tree?.type === 'root') tree.data = { ...tree.data, enscribeRecovered: true };
  };
}

/** An unclosed tag: the error node that captured content it should not have. */
function isUnclosed(node) {
  return !!node
    && node.type === 'enscribeTagError'
    && (node.form === 'long' || node.form === 'short')
    && typeof node.content === 'string'
    && node.content.length > 0;
}

/**
 * A closed box whose children the one reading read (shorthand-syntax.md, "What is read is kept"; design-one-reading-1.md,
 * (A)): its children are blocks, where recovered flow is spliced in. A box left open gives its words as a string, read
 * again here as every unclosed tag's are.
 */
function readBox(node) {
  return node?.type === 'enscribeTag' && node.contentRead === true && Array.isArray(node.content);
}

/** Where a tag's words end in the file: its words part's end (from-markdown.js), or null when it has none. */
function wordsEndOf(node) {
  const words = (node.constructs ?? []).find((part) => part.kind === 'words');
  return typeof words?.end?.offset === 'number' ? words.end.offset : null;
}

/** The nodes whose children are blocks: only there can recovered flow be spliced in. */
const FLOW_PARENTS = new Set(['root', 'blockquote', 'listItem', 'footnoteDefinition', 'box']);

/** A blank line: what separates two paragraphs. */
const BLANK_LINE = /\r?\n[ \t]*\r?\n/;

/** CommonMark's escapable characters: ASCII punctuation. */
const ASCII_PUNCTUATION = /[!-/:-@[-`{-~]/g;

/**
 * Split each unclosed error in `tree` into marker + recovered flow, in place, at every depth.
 * @param {object} tree - an mdast tree, or a node of one
 * @param {import('unified').Processor} processor - parses the swallowed content as document flow
 * @param {string} [source] - what `tree` was parsed from, where `tree` is a root: a tag that a blank line ends is read
 *   again from its top-level block (readAgainFromBlock)
 */
export function recoverUnclosed(tree, processor, source) {
  if (!tree || !Array.isArray(tree.children)) return;
  if (tree.type === 'root' && typeof source === 'string') {
    readAgainFromBlock(tree, processor, source);
    fencesLeftOpen(tree, source);
  }
  const flow = FLOW_PARENTS.has(tree.type);
  for (let i = 0; i < tree.children.length; i++) {
    const child = tree.children[i];
    if (flow && (isUnclosed(child) || isTagWithNoContent(child))) {
      // At block position: the flagged opener, or the tag it stands for where it is whole with no closer (#1112), then
      // the recovered blocks. On the document's last line such a tag took nothing, and nothing follows it.
      const { blocks } = reparse(child, processor, false);
      tree.children.splice(i, 1, isTagWithNoContent(child) ? withNoContent(child) : shownFor(child), ...blocks);
      i += blocks.length; // skip the just-spliced (already-recovered) flow
    } else if (flow && child?.type === 'paragraph' && isUnclosed(child.children?.[child.children.length - 1])) {
      // Inside a paragraph: the tag ran to the end of the paragraph, so it is its last child.
      const error = child.children[child.children.length - 1];
      const { blocks, gap, joins } = reparse(error, processor, true);
      const flag = isTagWithNoContent(error) ? withNoContent(error) : shownFor(error);
      const head = { ...child, children: [...child.children.slice(0, -1), flag] };
      if (head.position && flag.position) head.position = { ...head.position, end: flag.position.end };
      if (joins) {
        // The paragraph the rest of the opener's line falls in: its text as written, its own
        // whitespace and line endings included.
        const rest = blocks.shift();
        head.children.push(...rest.children);
        if (head.position && rest.position) head.position = { ...head.position, end: rest.position.end };
      } else if (gap !== undefined) {
        const rest = blocks.shift();
        if (gap) head.children.push({ type: 'text', value: /\n/.test(gap) ? '\n' : ' ' });
        head.children.push(...rest.children);
        if (head.position && rest.position) head.position = { ...head.position, end: rest.position.end };
      }
      tree.children.splice(i, 1, head, ...blocks);
      i += blocks.length;
    } else if (!flow && isUnclosed(child) && ((child.form === 'long' && typeof child.opener === 'string') || child.noClosingGt)) {
      // Where no block may stand (a heading, a table's cell), a long form opened in a line (a formula tag, #967), or an
      // opener left in its settings (#1152), is not split; its flag, or its characters as typed (`shownFor`), stand at
      // its opener, and the words it took are read as the words of that line, behind the opener, as in a paragraph
      // (reparse), so the heading keeps them read.
      const { blocks } = reparse(child, processor, true);
      const line = blocks.length === 1 && blocks[0].type === 'paragraph' ? blocks[0].children : null;
      const typed = { type: 'text', value: child.content };
      if (child.contentPlaces?.length && child.position) typed.position = { start: placeAt(child.contentPlaces, 0), end: child.position.end };
      const words = line ?? [typed];
      tree.children.splice(i, 1, shownFor(child), ...words);
      i += words.length;
    } else if (child?.type === 'enscribeTagError' && child.noClosingGt && !isUnclosed(child)) {
      // A named tag whose `>` never came, with nothing after it: its characters as typed, and nothing to read.
      tree.children.splice(i, 1, shownFor(child));
    } else if (readBox(child)) {
      // A box that kept its children: they are blocks, read once; an unclosed tag among them is recovered in place, and
      // its words are read again in the box's place, the box among their holders, as its words were read (the reader's
      // states, parser/reader-states.js): an item left open in a website's menu gives back the menu's other items.
      const reading = processor.freeze().data('enscribeReading');
      reading?.holders.push(child.tagname);
      try {
        // Its words stand in the file's text, read once (recursive-content-spec.md, "A tag's words are read once"), so
        // they get from that text, up to where they end, what the top of a file gets from it: a tag a blank line ends
        // among them is read again from its block, and a fence left open among them carries its warning.
        const end = wordsEndOf(child);
        if (typeof source === 'string' && end !== null) {
          const words = { type: 'root', children: child.content };
          readAgainFromBlock(words, processor, source.slice(0, end));
          fencesLeftOpen(words, source);
        }
        recoverUnclosed({ type: 'box', children: child.content }, processor, source);
      } finally {
        reading?.holders.pop();
      }
    } else {
      recoverUnclosed(child, processor, source); // descend: a list holds list items, a list item blocks
    }
  }
}


/**
 * The swallowed content, read again as document flow, recovered in turn, placed in the document.
 *   - `joins`: the content was read behind its opener, and its first block is the paragraph the
 *     rest of the opener's line falls in.
 *   - `gap`, where the content was read as it stands: the first block is a paragraph that continues
 *     the opener's own, and this is what stands between them (spaces, or one line ending).
 * @param {boolean} inParagraph - the tag was opened in running text
 */
function reparse(error, processor, inParagraph) {
  const opener = openerText(error, inParagraph);
  const lead = opener === undefined ? '' : opener.replace(ASCII_PUNCTUATION, '\\$&');
  const reparsed = processor.parse(lead + error.content);
  // A tag that a blank line ends, left open in these words, is read again from its block first, while the escaped
  // opener read ahead of them is still there to be taken off (#1049).
  readAgainFromBlock(reparsed, processor, lead + error.content);
  // The escapes in the opener read ahead of the content are the recovery's, not the author's: their parts go (#815).
  if (lead) visit(reparsed, (node) => { if (node.constructs) node.constructs = node.constructs.filter((part) => part.start.offset >= lead.length); });
  const joins = opener !== undefined && takeOffOpener(reparsed, opener, lead.length, inParagraph);
  recoverUnclosed(reparsed, processor);
  const blocks = Array.isArray(reparsed.children) ? reparsed.children : [];
  const first = blocks[0];
  let gap;
  if (opener === undefined && first?.type === 'paragraph' && typeof first.position?.start?.offset === 'number') {
    const before = error.content.slice(0, first.position.start.offset);
    if (!BLANK_LINE.test(before)) gap = before;
  }
  // What was read stands in the file: the escaped opener where the opener stands, the content where its record says.
  if (error.contentPlaces) {
    const read = opener === undefined ? [] : openerPlaces(opener, error.position.start);
    placeIn(blocks, [...read, ...error.contentPlaces.map((entry) => ({ ...entry, at: entry.at + lead.length }))]);
  }
  return { blocks, gap, joins };
}

/** CommonMark's escapable characters, one at a time. */
const ESCAPABLE = /[!-/:-@[-`{-~]/;

/**
 * Where the escaped opener read ahead of the content stands (#524): each of its characters, and the backslash put
 * before one, where that character of the opener stands. The opener is one line, from the tag's start. Each point is
 * made from the start and keeps the rest of it, its file too (#619).
 * @param {string} opener - the opener as written
 * @param {{line: number, column: number, offset: number}} start - where it stands
 */
function openerPlaces(opener, start) {
  const places = [];
  let at = 0;
  for (let i = 0; i < opener.length; i++) {
    const place = { ...start, column: start.column + i, offset: start.offset + i };
    if (ESCAPABLE.test(opener[i])) places.push({ at: at++, ...place });
    places.push({ at: at++, ...place });
  }
  return places;
}

/**
 * The opener the content must be read behind, or undefined where the content starts a line of its
 * own. A short-form error's `source` is its opener followed by its content. A long form's content
 * starts on the line after its opener (a multi-line long form's opener ends its line), unless words
 * follow its opener on its line, as after a formula tag opened in a line (#967): then it is read
 * behind its opener, kept as typed (`opener`), as a short form's is. At block position a content
 * whose first line is empty starts on the next line too. An opener over more than one line is not
 * read behind (its lines would be placed wrongly).
 */
function openerText(error, inParagraph) {
  const firstLine = typeof error.content === 'string' ? error.content.split(/\r\n|\r|\n/, 1)[0] : '';
  let opener;
  if (error.form === 'short' && typeof error.source === 'string') opener = error.source.slice(0, error.source.length - error.content.length);
  else if (error.form === 'long' && typeof error.opener === 'string' && /\S/.test(firstLine)) opener = error.opener;
  else return undefined;
  if (opener === '' || /[\r\n]/.test(opener)) return undefined;
  return inParagraph || /\S/.test(firstLine) ? opener : undefined;
}

/**
 * Take the opener's text off the first text node of a tree read behind it (the escaped opener is
 * `length` characters of source, and read as the opener's own text). Its place starts where the
 * content does. At block position the rest of the opener's line starts a paragraph of its own, so
 * its leading spaces go too, as at the start of any paragraph. A text left empty goes, and so does
 * a first paragraph left empty: the rest of the opener's line was blank. Is the first block now a
 * paragraph that the rest of that line falls in?
 */
function takeOffOpener(tree, opener, length, inParagraph) {
  let found;
  visit(tree, 'text', (node, index, parent) => {
    if (found) return false;
    found = { node, index, parent };
    return false;
  });
  if (!found || !found.node.value.startsWith(opener) || found.node.position?.start?.offset !== 0) return false;
  const { node, index, parent } = found;
  node.value = node.value.slice(opener.length);
  const spaces = inParagraph ? '' : /^[ \t]*/.exec(node.value)[0];
  node.value = node.value.slice(spaces.length);
  const contentStart = { line: 1, column: 1 + length + spaces.length, offset: length + spaces.length };
  if (node.position) node.position = { ...node.position, start: { ...contentStart } };
  if (node.value === '') parent.children.splice(index, 1);
  const first = tree.children[0];
  if (first?.type !== 'paragraph' || first.position?.start?.offset !== 0) return false;
  if (first.children.length === 0) {
    tree.children.shift();
    return false;
  }
  first.position = { ...first.position, start: { ...contentStart } };
  return true;
}

/**
 * The long form of a tag opened alone on its line with no closer, that is whole with no closer (#596, reply 35-2;
 * #1096; #1112; shorthand-syntax.md, "An opener with no closer"): its tag holds no words, or its opener gives it an
 * address or a file, or it shows what it refers to, as `<a https://…>`, `<cite @key>` and `<fig src=cup.png>` are
 * written with no closer on purpose. It is not a mistake to flag but the tag with no content, as it is written with its
 * slash, in a line of text or as a block; its arguments are kept as written. With nothing else to show (`<note>`, `<b>`,
 * `<b .warn>`, `<aside .x>`) it is unfinished, and flagged like any unclosed tag. So is a tag whose content is a
 * language of its own (a formula, code: its content handler is not the default one), whatever follows its name: its
 * words are its content, and no argument stands for them (#482). The question is answered from the tag's entry in the
 * vocabulary, by the name it is written with; a tag with no entry is not asked, and is flagged as an unclosed tag is.
 */
function isTagWithNoContent(error) {
  return error?.type === 'enscribeTagError' && error.error === NO_CLOSING_TAG && error.form === 'long'
    && VOCABULARY[error.tagname] !== undefined && wholeWithoutCloser(error.tagname, error)
    && getContentHandler(error.tagname) === 'default';
}

/** The tag an unclosed error stood for, with no content: the node the opener gives written with its slash. */
function withNoContent(error) {
  const tag = { type: 'enscribeTag', form: 'short', tagname: error.tagname };
  for (const key of Object.keys(defaultEnscribeTagAttrs())) tag[key] = error[key] ?? defaultEnscribeTagAttrs()[key];
  Object.assign(tag, { content: null, isOpaqueContent: false, contentHandler: error.contentHandler });
  if (error.position && error.contentPlaces) tag.position = { start: error.position.start, end: placeAt(error.contentPlaces, 0) };
  // Its parts: those its opening was read with, and the marks recorded on it (#815; source-constructs.md); and where
  // its settings' values stand.
  if (error.constructs) tag.constructs = error.constructs;
  if (error.valuePlaces) tag.valuePlaces = error.valuePlaces;
  return tag;
}

/**
 * The flagged opener left where the unclosed tag stood. A short-form error's `source` is its whole
 * span, opener and swallowed content; the marker shows the opener alone, and its position ends where
 * the opener ends. The content is dropped from the marker: it no longer holds the rest of the
 * document.
 */
/**
 * What stands where an opener left open stood. An opener whose settings reached the end of their paragraph before its
 * `>` (`noClosingGt`, from-markdown.js; #1152) is shown as typed: its `<` and name stand where the author wrote them, as
 * text that carries its warning to the run, and nothing on the page is flagged (reply 106 to session 41: "the page reads
 * as if the `<` were plain text"; `leftOpenWords`, as for an HTML opener left open). Every other opener left open is
 * flagged where it opens (`marker`), until one rule shows them all (session 42's `opener-left-open-typed`).
 * @param {object} error - the opener's error node
 * @param {object} [position] - where the reading marked the opener, where it did
 */
function shownFor(error, position) {
  if (!error.noClosingGt) return marker(error);
  const typed = error.source.slice(0, error.source.length - error.content.length);
  const at = position ?? (error.position && error.contentPlaces?.length
    ? { start: error.position.start, end: placeAt(error.contentPlaces, 0) } : error.position);
  return leftOpenWords({ typed, words: `${typed.replace(/\s+/g, ' ')} — ${error.error}`, rule: 'tag-error' }, at);
}

function marker(error) {
  const flagged = { ...error, content: '' };
  delete flagged.contentPlaces;
  if (error.form === 'short' && typeof error.source === 'string') {
    flagged.source = error.source.slice(0, error.source.length - error.content.length);
  }
  if (error.position && error.contentPlaces) {
    flagged.position = { start: error.position.start, end: placeAt(error.contentPlaces, 0) };
  }
  return flagged;
}

// ─── A tag that a blank line ends (#1049) ─────────────────────────────────────────────────────────

/**
 * Markdown's `$$` and a formula tag opened in a line hold their paragraph's lines up to a blank line, which ends them
 * (`endsAtBlankLine`). Left open, what they took is not enough to read again: the blocks after the blank line were read
 * without the lines they held, so a fence or a long form opened there was cut. So the document is read again from
 * where the top-level block that holds the flag begins, and that reading is told, by place, which openers were found
 * unclosed: at each such place it reads the opener whole as the flag's place, and nothing else (`byPlace`). The text is
 * read as it is: nothing in it is replaced, no place moves, and the opener reads as a word whose characters mean nothing,
 * so the rest reads as it reads with the opener escaped (shorthand-syntax.md, "A tag that a blank line ends"). Starting
 * at a top-level block, the parser takes a quotation's or a list item's marks off as always. Only a flag that stands in a
 * paragraph is read again: in a heading, which is one line, it held nothing, and its flag keeps its
 * whole source. The tree was read from `source`: every reader of a text recovers it right after reading it
 * (`recoveryOf`), so a flag's place is its opener's in `source`.
 *
 * @param {object} tree - a root, parsed from `source`
 * @param {import('unified').Processor} processor
 * @param {string} source
 */
export function readAgainFromBlock(tree, processor, source) {
  if (!tree || tree.type !== 'root' || !Array.isArray(tree.children) || typeof source !== 'string') return;
  // The characters micromark read: it does not count a byte order mark at the start, and so neither do the tree's places.
  const text = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source;
  /** @type {Map<number, { length: number, error?: object, words?: string }>} each opener the reading has been told of */
  const told = new Map();
  const skipped = new Set();
  // Every flag first, then one reading from the block that holds the first of them, told all their places; again only
  // for a flag that reading finds and was not told of. Each round tells the reading of a new place, so it ends.
  for (let found = flagsToRead(tree, text, told, skipped); found.length; found = flagsToRead(tree, text, told, skipped)) {
    for (const flag of found) told.set(flag.at, flag);
    const first = found[0].block;
    const start = tree.children[first].position.start;
    const here = [...told].filter(([at]) => at >= start.offset);
    const blocks = new Set(here.filter(([, flag]) => flag.htmlBlock).map(([at]) => at - start.offset));
    const read = freshReader(processor, byPlace(new Map(here.map(([at, flag]) => [at - start.offset, flag.length])), blocks))
      .parse(text.slice(start.offset));
    placeIn(read.children, lineRecord(text, start));
    putFlagsBack(read, new Map(here.map(([at, flag]) => [at - start.offset, flag])));
    tree.children.splice(first, tree.children.length - first, ...read.children);
  }
}

/**
 * Every flag in `tree` to read again, in the document's order, each with the index of the top-level block that holds
 * it. The tree was read from `text` (every reader of a text recovers it right after reading it, `recoveryOf`), so a
 * flag's place is its opener's in `text`. A flag is left to the walk (`skipped`) where the reading was told of its
 * place and left it open, so the reading always ends.
 * @param {object} tree
 * @param {string} text - the characters the tree was read from
 * @param {Map<number, object>} told
 * @param {Set<object>} skipped
 * @returns {Array<{ at: number, length: number, error: object, block: number }>}
 */
function flagsToRead(tree, text, told, skipped) {
  const found = [];
  tree.children.forEach((block, index) => {
    for (const error of endedAtBlankLine(block, skipped)) {
      const at = error.position?.start?.offset;
      const opener = openerOf(error);
      if (!block.position?.start || typeof at !== 'number' || told.has(at)) {
        skipped.add(error);
        continue;
      }
      found.push({ at, length: opener.length, error, block: index });
    }
    for (const left of htmlLeftOpen(block, text, told)) found.push({ ...left, block: index });
  });
  return found.sort((a, b) => a.at - b.at);
}

/**
 * A reader made fresh from the plugins of `processor`, with `plugin` after them (#1083; shorthand-syntax.md, "An opener
 * whose closer never comes"). Not a copy (`processor()`): unified's copy of a processor that has already read keeps the
 * extensions its plugins registered, so running the plugins again registers Enscribe's syntax twice, and the two copies
 * of the paragraph that holds a tag's lines then ask each other without end. Inside `reparse`, recursive content, a
 * table's cell and the strict modes, the processor has read before it gets here; at the document's top level it has not.
 * It reads in the place the processor reads in: its reader's states start from the tags the processor's reading stands
 * in (`enscribeReading`'s holders, parser/index.js), as a box's words are read again "the box among their holders"
 * (shorthand-syntax.md, "A long form whose closer starts a later line"). So an `<item>` after a block read again in a
 * `<nav>` is the nav's item (#1155).
 * @param {import('unified').Processor} processor
 * @param {import('unified').Plugin} plugin
 */
function freshReader(processor, plugin) {
  const reader = unified();
  for (const [attacher, ...options] of processor.attachers) reader.use(attacher, ...options);
  reader.use(plugin);
  const holders = processor.freeze().data('enscribeReading')?.holders ?? [];
  reader.freeze().data('enscribeReading')?.holders.push(...holders);
  return reader;
}

/**
 * The reading told, by place, where an opener found unclosed stands: there, ahead of every other construct, it reads
 * the opener whole as one token, `enscribeFlaggedOpener`, which becomes a node marking the flag's place.
 * @param {Map<number, number>} places - each opener's offset in the words read, and its length
 */
function byPlace(places, blocks = new Set()) {
  /** @type {import('micromark-util-types').Construct} */
  const flaggedOpener = {
    tokenize(effects, ok, nok) {
      const self = this;
      let left = 0;
      return function start(code) {
        left = places.get(self.now().offset) ?? 0;
        if (!left) return nok(code);
        effects.enter('enscribeFlaggedOpener');
        return opener(code);
      };
      function opener(code) {
        if (left === 0) {
          effects.exit('enscribeFlaggedOpener');
          return ok(code);
        }
        left--;
        effects.consume(code);
        return opener;
      }
    },
  };
  // Markdown's HTML block, except where a place is marked: an HTML block left open is refused there, so its line reads
  // as words, and the text mark above takes its opener (shorthand-syntax.md, "An HTML opener left open").
  const htmlFlowElsewhere = {
    ...htmlFlow,
    name: 'htmlFlowExceptAtAPlace',
    tokenize(effects, ok, nok) {
      // At a marked place the block is refused, but it still ends the paragraph above it, so its line starts a
      // paragraph of its own (asked whether it may interrupt one, it may; asked to start a block, it does not).
      if (blocks.has(this.now().offset)) return this.interrupt ? ok : nok;
      return htmlFlow.tokenize.call(this, effects, ok, nok);
    },
    add: 'after',   // where Markdown's own HTML block stands: after Enscribe's constructs for a line that opens a tag
  };
  return function () {
    const data = this.data();
    // Only a reading that refuses an HTML block changes it; where the reader has it off already (a table's cell), it stays off.
    const htmlFlowOff = blocks.size === 0 || (data.micromarkExtensions ?? []).flat(Infinity).some((ext) => ext?.disable?.null?.includes('htmlFlow'));
    // Combined last, so tried first: micromark tries a later extension's constructs first (parser/index.js).
    data.micromarkExtensions = [...(data.micromarkExtensions ?? []), {
      text: { 36: flaggedOpener, 60: flaggedOpener },
      ...(htmlFlowOff ? {} : { disable: { null: ['htmlFlow'] }, flow: { 60: htmlFlowElsewhere } }),
    }];
    data.fromMarkdownExtensions = [...(data.fromMarkdownExtensions ?? []), {
      enter: { enscribeFlaggedOpener(token) { this.enter({ type: 'enscribeFlaggedOpener', at: token.start.offset, children: [] }, token); } },
      exit: { enscribeFlaggedOpener(token) { this.exit(token); } },
    }];
  };
}

/** The opener as typed: a formula tag's opening tag, or the `<` and name of an opener whose settings a blank line
 * ended (#1152), which the error names; else Markdown's `$$`. */
function openerOf(error) {
  return typeof error.opener === 'string' ? error.opener : '$$';
}

/** The unclosed errors in `node`, in document order, that a blank line ended and that stand in a paragraph. */
function endedAtBlankLine(node, skipped) {
  const found = [];
  visit(node, (n, index, parent) => {
    if (n.endsAtBlankLine && isUnclosed(n) && !skipped.has(n) && parent?.type === 'paragraph'
      && (n.form === 'short' || typeof n.opener === 'string')) {
      found.push(n);
      return 'skip';
    }
    return undefined;
  });
  return found;
}

/** The record of `text` from where `start` stands: each line's first character, where it stands in `text`. */
function lineRecord(text, start) {
  let line = start.line;
  const places = [{ at: 0, line, column: start.column, offset: start.offset }];
  for (let k = start.offset; k < text.length; k++) {
    if (text[k] === '\n' || (text[k] === '\r' && text[k + 1] !== '\n')) {
      line++;
      places.push({ at: k + 1 - start.offset, line, column: 1, offset: k + 1 });
    }
  }
  return places;
}

/** Each place the reading marked as a flag's gets its flag, which stands where the error found it. */
function putFlagsBack(tree, openers) {
  visit(tree, 'enscribeFlaggedOpener', (node, index, parent) => {
    // The reading was told exactly the places of these openers, so each marked place has its opener: a flag where an
    // error found it, or an HTML opener's characters as words that carry their warning.
    const opener = openers.get(node.at);
    parent.children.splice(index, 1, opener.error ? shownFor(opener.error, node.position) : leftOpenWords(opener, node.position));
    return index + 1;
  });
}

// ─── An HTML opener left open (#1063) ────────────────────────────────────────────────────────────

// The HTML openers of the table in shorthand-syntax.md ("An opener whose closer never comes"), each as it stands on its
// one line, and the words of its warning. A comment's closer is looked for to the end of its paragraph, as Markdown's
// reader looks for it; each of the others' on its own line (`closer`; for a quoted value, its quote).
const HTML_OPENERS = [
  { opener: /<!--/y, closer: null, words: 'opens an HTML comment with no closing `-->` in its paragraph',
    block: { closer: '-->', from: 2, words: 'opens an HTML comment with no closing `-->`' } },   // `<!-->` closes
  { opener: /<!\[CDATA\[/y, closer: ']]>', words: 'opens a CDATA section with no closing `]]>` on its line',
    block: { closer: ']]>', words: 'opens a CDATA section with no closing `]]>`' } },
  { opener: /<![A-Za-z]+/y, closer: '>', words: 'opens a declaration with no closing `>` on its line',
    block: { closer: '>', words: 'opens a declaration with no closing `>`' } },
  { opener: /<\?/y, closer: '?>', words: 'opens a processing instruction with no closing `?>` on its line',
    block: { closer: '?>', words: 'opens a processing instruction with no closing `?>`' } },
  // A tag's name and settings up to the quote that opens a value.
  { opener: /<[A-Za-z][A-Za-z0-9-]*(?:[ \t]+[A-Za-z_:][\w.:-]*(?:[ \t]*=[ \t]*(?:[^\s"'=<>`]+|"[^"\r\n]*"|'[^'\r\n]*'))?)*[ \t]+[A-Za-z_:][\w.:-]*[ \t]*=[ \t]*["']/y, closer: 'quote', words: 'opens a tag whose quoted value has no closing quote on its line' },
];

/**
 * The HTML openers left open in `block` (shorthand-syntax.md, "An HTML opener left open"), not yet told. Markdown's
 * reader (micromark's `htmlText`) makes an opener it closes raw HTML, so one that stands in a text node's words was not
 * closed in its paragraph: a comment so is left open; any other is left open where its closer is not on its line, in
 * the text, not only in the node's words. Raw HTML in a line whose closer came only on a later line is left open too,
 * where its closer is looked for on its own line. A backslash before the `<` makes it no opener.
 * @param {object} block - a top-level block of a tree read from `text`
 * @param {string} text
 * @param {Map<number, object>} told
 * @returns {Array<{ at: number, length: number, typed: string, words: string }>}
 */
function htmlLeftOpen(block, text, told) {
  const found = [];
  const add = (kind, at, typed) => { if (!told.has(at) && !/[\r\n]/.test(typed)) found.push({ at, length: typed.length, typed, words: `${typed} — ${kind.words}`, ...(kind.htmlBlock ? { htmlBlock: true } : {}) }); };
  visit(block, (node, index, within) => {
    const from = node.position?.start?.offset;
    if (typeof from !== 'number') return undefined;
    const parent = within ?? (node === block ? { type: 'root' } : undefined);   // a top-level block stands in the root
    if (node.type === 'text') {
      const to = node.position.end.offset;
      for (let k = text.indexOf('<', from); k !== -1 && k < to; k = text.indexOf('<', k + 1)) {
        let backslashes = 0;
        while (text[k - backslashes - 1] === '\\') backslashes++;
        if (backslashes % 2) continue;
        const kind = kindAt(text, k);
        if (kind && (kind.closer === null || !closerOnItsLine(text, k, kind))) add(kind, k, kind.typed);
      }
    } else if (node.type === 'html' && parent && !FLOW_PARENTS.has(parent.type)) {
      const kind = kindAt(text, from);
      if (kind && kind.closer !== null && !closerOnItsLine(text, from, kind)) add(kind, from, kind.typed);
    } else if (node.type === 'html' && parent && FLOW_PARENTS.has(parent.type) && typeof node.value === 'string') {
      // An HTML block (Markdown's types 2 to 5) that ran to the end of its container: its closer never came.
      const at = from + node.value.length - node.value.trimStart().length;
      const kind = kindAt(text, at);
      if (kind?.block && !node.value.trimStart().includes(kind.block.closer, kind.block.from ?? kind.typed.length)) add({ words: kind.block.words, htmlBlock: true }, at, kind.typed);
    }
    return undefined;
  });
  return found;
}

/** The kind of HTML opener at index `k` of `text`, with its characters as typed. */
function kindAt(text, k) {
  for (const kind of HTML_OPENERS) {
    kind.opener.lastIndex = k;
    const m = kind.opener.exec(text);
    if (m) return { ...kind, typed: m[0] };
  }
  return null;
}

/** Whether the opener at `k` finds its closer on its own line of `text`. */
function closerOnItsLine(text, k, kind) {
  const after = k + kind.typed.length;
  const lineEnd = text.slice(after).search(/[\r\n]/);
  const line = text.slice(after, lineEnd === -1 ? text.length : after + lineEnd);
  return line.includes(kind.closer === 'quote' ? kind.typed[kind.typed.length - 1] : kind.closer);
}

/**
 * An HTML opener left open, put back as words of the page that carry their warning: the characters as typed, coloured
 * as Markdown that Enscribe shows as typed is (source-constructs.md, `shown-as-typed`). The gate says the warning, from
 * the words where they stand (`sayWarnings`).
 */
function leftOpenWords(opener, position) {
  return {
    type: 'text', value: opener.typed, position,
    data: { enscribeWarning: { words: opener.words, rule: opener.rule ?? 'html-left-open' } },
    ...(position ? { constructs: [{ kind: 'shown-as-typed', start: position.start, end: position.end }] } : {}),
  };
}

// ─── A fence left open (#1097) ─────────────────────────────────────────────────────────────────

/**
 * Each fenced code block in `tree` that ran to the end of its container, its closing fence never come (shorthand-syntax.md,
 * "A fence left open"): code to the end, as CommonMark reads it, and its block carries its warning. Its last line, in
 * `text`, is not a closing fence: the fence's character, at least as many, and nothing else (a container's marks before).
 * @param {object} tree - a root read from `text`
 * @param {string} text
 */
function fencesLeftOpen(tree, text) {
  visit(tree, 'code', (node) => {
    const from = node.position?.start?.offset;
    const to = node.position?.end?.offset;
    if (typeof from !== 'number' || typeof to !== 'number') return;
    const block = text.slice(from, to).replace(/\r?\n$|\r$/, '');
    const fence = /^(`{3,}|~{3,})/.exec(block);
    if (!fence) return;   // an indented code block has no fence
    const lines = block.split(/\r\n|\r|\n/);
    const closer = new RegExp(`^[ \\t>]*\\${fence[1][0]}{${fence[1].length},}[ \\t]*$`);
    if (lines.length > 1 && closer.test(lines[lines.length - 1])) return;
    node.data = { ...node.data, enscribeWarning: { words: `${fence[1]} — opens a code block with no closing fence: the rest of its container is code`, rule: 'fence-left-open' } };
  });
}

/**
 * A closing tag the reader showed as typed pairs with an opener it showed as typed: the nearest one before it, of its
 * name, in the same holder (the top of the file, a tag's words, a Markdown quotation or list item), that no closing tag
 * has taken. It says nothing of its own: the opener's warning covers both (shorthand-syntax.md, "What each place reads",
 * "A closing tag that pairs with no opener"; design-typed-in-the-reader-1). Read on the tree, in the order of the file, so
 * the order in which the reader read the file's parts does not matter; the names the reader marked them with go after.
 * @param {object} tree
 */
export function pairTypedTags(tree) {
  const walk = (node, place) => {
    if (!node || typeof node !== 'object') return;
    const typed = node.data?.typedTag;
    if (typed) {
      const open = place.get(typed.name) ?? [];
      if (typed.opener) place.set(typed.name, [...open, node]);
      else if (typed.closer && open.length) {
        place.set(typed.name, open.slice(0, -1));
        if (!node.data.enscribeWarningSaid) delete node.data.enscribeWarning;
      }
      delete node.data.typedTag;
    }
    // A tag's words, a quotation and a list item are holders of their own.
    const own = node.type === 'enscribeTag' || node.type === 'blockquote' || node.type === 'listItem' ? new Map() : place;
    for (const child of node.children ?? []) walk(child, own);
    if (Array.isArray(node.content)) for (const child of node.content) walk(child, own);
    descendCarried(node, (carried) => carried.forEach((child) => walk(child, new Map())));
  };
  walk(tree, new Map());
}

/**
 * Say each node that carries its warning (`data.enscribeWarning`), once, where it stands, by its own rule: an HTML
 * opener left open (`enscribe:html-left-open`), a fence left open (`enscribe:fence-left-open`), and, from the reader, a
 * tag its place does not read (`enscribe:not-read`) and a closing tag that pairs with no opening tag
 * (`enscribe:no-opening-tag`; shorthand-syntax.md, "What each place reads"); through a tag's words and a table's cells
 * too. The reader has no file to say them to; the gate runs on every path, and on each cell read at rendering.
 * @param {object} tree - the gate's tree
 * @param {import('vfile').VFile} file
 */
export function sayWarnings(tree, file) {
  if (typeof file?.message !== 'function') return;
  pairTypedTags(tree);
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    const left = node.data?.enscribeWarning;
    if (left && !node.data.enscribeWarningSaid) {
      node.data.enscribeWarningSaid = true;
      file.message(left.words, node, `enscribe:${left.rule}`);
    }
    for (const child of node.children ?? []) walk(child);
    if (Array.isArray(node.content)) for (const child of node.content) walk(child);
    descendCarried(node, (carried) => carried.forEach(walk));   // a caption's parts, a table's cells
  };
  walk(tree);
}
