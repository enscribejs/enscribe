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
// footnote definition. Elsewhere (a heading, a table cell) the tag could only run to the end of its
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
import { ENSCRIBE_STRICT_MODE } from '../../core/file-data-keys.js';
import { INLINE_TAGNAMES } from '../lib/content-model.js';
import { getContentHandler } from '../../core/dsl-registry.js';
import { defaultEnscribeTagAttrs } from '../lib/default-tag-attrs.js';
import { placeAt, placeIn } from '../../core/content-places.js';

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
export default function remarkRecoverUnclosedTags({ processor, processorSigil, processorCanonical } = {}) {
  if (!processor) {
    throw new Error('remarkRecoverUnclosedTags: a `processor` is required to re-parse recovered content.');
  }
  return function transform(tree, file) {
    const mode = file?.data?.[ENSCRIBE_STRICT_MODE];
    const active =
      mode === 'canonical' && processorCanonical ? processorCanonical :
      mode === 'sigil' && processorSigil ? processorSigil :
      processor;
    recoverUnclosed(tree, active, file?.value === undefined ? undefined : String(file.value));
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

/** The nodes whose children are blocks: only there can recovered flow be spliced in. */
const FLOW_PARENTS = new Set(['root', 'blockquote', 'listItem', 'footnoteDefinition']);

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
  if (tree.type === 'root' && typeof source === 'string') readAgainFromBlock(tree, processor, source);
  const flow = FLOW_PARENTS.has(tree.type);
  for (let i = 0; i < tree.children.length; i++) {
    const child = tree.children[i];
    if (flow && isUnclosed(child)) {
      // At block position: the flagged opener, then the recovered blocks.
      const { blocks } = reparse(child, processor, false);
      tree.children.splice(i, 1, marker(child), ...blocks);
      i += blocks.length; // skip the just-spliced (already-recovered) flow
    } else if (flow && child?.type === 'paragraph' && isUnclosed(child.children?.[child.children.length - 1])) {
      // Inside a paragraph: the tag ran to the end of the paragraph, so it is its last child.
      const error = child.children[child.children.length - 1];
      const { blocks, gap, joins } = reparse(error, processor, true);
      const flag = isTagWithNoContent(error) ? withNoContent(error) : marker(error);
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
    } else if (!flow && isUnclosed(child) && child.form === 'long' && typeof child.opener === 'string') {
      // Where no block may stand (a heading, a table's cell), a long form opened in a line (a formula tag, #967) is
      // not split; its flag stands at its opener, and the words it took follow it as words, as typed, so the heading
      // or the cell keeps them.
      const words = { type: 'text', value: child.content };
      if (child.contentPlaces?.length && child.position) words.position = { start: placeAt(child.contentPlaces, 0), end: child.position.end };
      tree.children.splice(i, 1, marker(child), words);
      i += 1;
    } else {
      recoverUnclosed(child, processor); // descend: a list holds list items, a list item blocks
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
 * The long form of a tag that sits in a line of text, opened alone on its line with no closer, and with
 * something written after its name (#596, reply 35-2): its arguments say what it means, so it is not a
 * mistake to flag but the tag with no content, as it is in a line of text, where `<cite @key>` and
 * `<a https://…>` are written with no closer on purpose (shorthand-syntax.md, "A long form whose closer
 * starts a later line"). Its arguments are kept as written. With nothing after its name (`<note>`,
 * `<b>`) it is unfinished, and flagged like any unclosed tag. So is a tag whose content is a language of its own (a
 * formula, code: its content handler is not the default one), whatever follows its name: its words are its content,
 * and no argument stands for them (#482).
 */
function isTagWithNoContent(error) {
  return error.form === 'long' && INLINE_TAGNAMES.has(error.tagname) && String(error.rawArgs ?? '').trim() !== ''
    && getContentHandler(error.tagname) === 'default';
}

/** The tag an unclosed error stood for, with no content: the node the opener gives in a line of text. */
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
 * paragraph is read again: in a heading or a table's cell, which are one line, it held nothing, and its flag keeps its
 * whole source. Where the text does not hold the opener where the flag says, the flag is left to the walk, which reads
 * again what the opener took. An HTML opener left open is read again so too, wherever it stands in its block
 * (`firstHtmlLeftOpen`; #1063): Markdown's reader looked past its line for its closer, so a tag after it written over
 * lines did not hold its lines.
 *
 * @param {object} tree - a root, parsed from `source`
 * @param {import('unified').Processor} processor
 * @param {string} source
 */
export function readAgainFromBlock(tree, processor, source) {
  if (!tree || tree.type !== 'root' || !Array.isArray(tree.children) || typeof source !== 'string') return;
  /** @type {Array<{ at: number, length: number, error: object }>} */
  const flags = [];
  const skipped = new Set();
  for (let i = 0; i < tree.children.length; ) {
    const block = tree.children[i];
    const error = firstEndedAtBlankLine(block, skipped) ?? firstHtmlLeftOpen(block, source, skipped);
    if (!error) {
      i++;
      continue;
    }
    const start = block.position?.start;
    const at = error.position?.start?.offset;
    const opener = openerOf(error);
    if (!start || typeof at !== 'number' || source.slice(at, at + opener.length) !== opener) {
      skipped.add(error);
      continue;
    }
    flags.push({ at, length: opener.length, error });
    const here = flags.filter((flag) => flag.at >= start.offset);
    const read = freshReader(processor, byPlace(new Map(here.map((flag) => [flag.at - start.offset, flag.length]))))
      .parse(source.slice(start.offset));
    placeIn(read.children, lineRecord(source, start));
    putFlagsBack(read, new Map(here.map((flag) => [flag.at - start.offset, flag.error])));
    tree.children.splice(i, tree.children.length - i, ...read.children);
  }
}

/**
 * A reader made fresh from the plugins of `processor`, with `plugin` after them (#1083; shorthand-syntax.md, "An opener
 * whose closer never comes"). Not a copy (`processor()`): unified's copy of a processor that has already read keeps the
 * extensions its plugins registered, so running the plugins again registers Enscribe's syntax twice, and the two copies
 * of the paragraph that holds a tag's lines then ask each other without end. Inside `reparse`, recursive content, a
 * table's cell and the strict modes, the processor has read before it gets here; at the document's top level it has not.
 * @param {import('unified').Processor} processor
 * @param {import('unified').Plugin} plugin
 */
function freshReader(processor, plugin) {
  const reader = unified();
  for (const [attacher, ...options] of processor.attachers) reader.use(attacher, ...options);
  return reader.use(plugin);
}

/**
 * The reading told, by place, where an opener found unclosed stands: there, ahead of every other construct, it reads
 * the opener whole as one token, `enscribeFlaggedOpener`, which becomes a node marking the flag's place.
 * @param {Map<number, number>} places - each opener's offset in the words read, and its length
 */
function byPlace(places) {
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
  return function () {
    const data = this.data();
    // Combined last, so tried first: micromark tries a later extension's constructs first (parser/index.js).
    data.micromarkExtensions = [...(data.micromarkExtensions ?? []), { text: { 36: flaggedOpener, 60: flaggedOpener } }];
    data.fromMarkdownExtensions = [...(data.fromMarkdownExtensions ?? []), {
      enter: { enscribeFlaggedOpener(token) { this.enter({ type: 'enscribeFlaggedOpener', at: token.start.offset, children: [] }, token); } },
      exit: { enscribeFlaggedOpener(token) { this.exit(token); } },
    }];
  };
}

/** The opener as typed: Markdown's `$$`, a formula tag's opening tag, or an HTML opener's characters. */
function openerOf(error) {
  if (error.htmlOpener) return error.source;
  return error.form === 'short' ? '$$' : error.opener;
}

// ─── An HTML opener left open (#1063) ────────────────────────────────────────────────────────────

// The HTML openers of the table in shorthand-syntax.md ("An opener whose closer never comes"), each as it stands on its
// one line, and the words of its warning. A comment's closer is looked for to the end of its paragraph, as Markdown's
// reader looks for it; each of the others' on its own line, so its pattern holds only where its closer is not there.
const HTML_OPENERS = [
  { opener: /<!--/y, ownLine: false, error: 'opens an HTML comment with no closing `-->` in its paragraph' },
  { opener: /<!\[CDATA\[(?![^\r\n]*\]\]>)/y, ownLine: true, error: 'opens a CDATA section with no closing `]]>` on its line' },
  { opener: /<![A-Za-z]+(?![^\r\n]*>)/y, ownLine: true, error: 'opens a declaration with no closing `>` on its line' },
  { opener: /<\?(?![^\r\n]*\?>)/y, ownLine: true, error: 'opens a processing instruction with no closing `?>` on its line' },
  // A tag's name and settings up to the quote that opens a value, with no closing quote on its line.
  { opener: /<[A-Za-z][A-Za-z0-9-]*(?:[ \t]+[A-Za-z_:][\w.:-]*(?:[ \t]*=[ \t]*(?:[^\s"'=<>`]+|"[^"\r\n]*"|'[^'\r\n]*'))?)*[ \t]+[A-Za-z_:][\w.:-]*[ \t]*=[ \t]*(["'])(?![^\r\n]*\1)/y, ownLine: true, error: 'opens an HTML tag whose quoted value has no closing quote on its line' },
];

/**
 * The first HTML opener left open in `node` (shorthand-syntax.md, "An HTML opener left open"), as an error read as
 * words (`asWords`: the page shows its characters, and its warning says the rest). One stands in a line's words, where
 * Markdown's reader left it because its closer never came; or it begins raw HTML in a line that Markdown's reader closed
 * only on a later line of its paragraph, though its closer is looked for on its own line.
 * @param {object} node - a top-level block
 * @param {string} source - the words the tree was read from
 * @param {Set<object>} skipped - errors whose place the words do not hold
 */
function firstHtmlLeftOpen(node, source, skipped) {
  const passed = new Set([...skipped].map((error) => error.position?.start?.offset));
  let found;
  visit(node, (n, index, parent) => {
    if (found) return false;
    if (n.type === 'text') found = openerInWords(n, source, passed);
    else if (n.type === 'html' && parent && !FLOW_PARENTS.has(parent.type) && /[\r\n]/.test(n.value ?? '')) {
      const at = n.position?.start?.offset;
      const kind = typeof at === 'number' && !passed.has(at) ? openerAt(n.value, 0, true) : null;
      if (kind) found = leftOpen(kind, at, source);
    }
    return found ? false : undefined;
  });
  return found;
}

/** An HTML opener in a text node's words, not after a backslash, that the node's own words hold too. */
function openerInWords(text, source, passed) {
  const from = text.position?.start?.offset;
  const to = text.position?.end?.offset;
  if (typeof from !== 'number' || typeof to !== 'number' || typeof text.value !== 'string') return undefined;
  const words = source.slice(from, to);
  for (let k = words.indexOf('<'); k !== -1; k = words.indexOf('<', k + 1)) {
    let backslashes = 0;
    while (source[from + k - backslashes - 1] === '\\') backslashes++;
    const kind = backslashes % 2 || passed.has(from + k) ? null : openerAt(words, k, false);
    // Where a node's place is not in `source` (a tree some readings place before they recover it), its own words tell:
    // the guard a `$$` flag has, by its opener's place.
    if (kind && text.value.includes(kind.typed)) return leftOpen(kind, from + k, source);
  }
  return undefined;
}

/** The kind of HTML opener at index `k` of `words`, with its characters as typed; only one that looks on its own line. */
function openerAt(words, k, ownLineOnly) {
  for (const kind of HTML_OPENERS) {
    if (ownLineOnly && !kind.ownLine) continue;
    kind.opener.lastIndex = k;
    const m = kind.opener.exec(words);
    if (m) return { ...kind, typed: m[0] };
  }
  return null;
}

/** The error an HTML opener left open is: read as words, with its warning, where it stands in `source`. */
function leftOpen(kind, at, source) {
  return {
    type: 'enscribeTagError', htmlOpener: true, asWords: true, source: kind.typed, error: kind.error,
    position: { start: pointAt(source, at), end: pointAt(source, at + kind.typed.length) },
  };
}

/** Line, column and offset of `offset` in `source`. */
function pointAt(source, offset) {
  const before = source.slice(0, offset);
  const lastBreak = Math.max(before.lastIndexOf('\n'), before.lastIndexOf('\r'));
  return { line: before.split(/\r\n|\r|\n/).length, column: offset - lastBreak, offset };
}

/** The first unclosed error in `node`, in document order, that a blank line ended and that stands in a paragraph. */
function firstEndedAtBlankLine(node, skipped) {
  let found;
  visit(node, (n, index, parent) => {
    if (found) return false;
    if (n.endsAtBlankLine && isUnclosed(n) && !skipped.has(n) && parent?.type === 'paragraph'
      && (n.form === 'short' || typeof n.opener === 'string')) {
      found = n;
      return false;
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
function putFlagsBack(tree, errors) {
  visit(tree, 'enscribeFlaggedOpener', (node, index, parent) => {
    // The reading was told exactly the places of these errors, so each marked place has its error.
    parent.children.splice(index, 1, marker(errors.get(node.at)));
    return index + 1;
  });
}
