// Compile-step handlers for parser-error mdast node types.
//
// The parser produces two error-node shapes when it cannot parse a construct
// (see `notes/specs/shorthand-syntax.md` §"Error nodes" and
// `packages/enscribe/src/core/error-nodes.js`):
//
//   enscribeParseError — produced by the grammar for malformed escape
//     sequences or empty/unterminated shortcut constructs. Shape:
//       { type: 'enscribeParseError', subtype, source, position? }
//     subtype ∈ { 'unknown-escape-sequence', 'empty-shortcut',
//                 'unterminated-shortcut', 'max-recursion-depth' }
//
//   enscribeTagError — produced when the grammar rejects a construct's interior,
//     or a tag's closer is missing (a short-form or long-form opener that
//     reaches the end of its input). Variants (shorthand-syntax.md, "Error nodes"):
//       Grammar error:       { type, source, error, position? }
//       Unclosed short form: { type, source, form: 'short', content, contentPlaces, error, position? }
//       Long-form:           full enscribeTag fields + `error` (no `source`)
//
// Before this slice, neither node type had a compile-step handler — they fell
// through silently in the rendered output. The always-renders guarantee
// (`notes/specs/principles.md`) requires the opposite: every error renders
// visibly at its source location, in the same house style the interpreter
// already uses for unresolved cross-references (`??xref: id??`) and unresolved cites
// (`??cite: key??`). These handlers register that visible rendering.
//
// Rendered output, by node type (a derived-display diagnostic element, not
// vocabulary — stripped from any archival export):
//   enscribeParseError → <parse-error>??parse: SUBTYPE "SOURCE"??</parse-error>
//   enscribeTagError   → <tag-error>??tag: NAME — ERROR??</tag-error>
//                         (NAME is `tagname` for the long-form variant, or the
//                          `source` fragment for the others, where no tagname was
//                          ever populated; the recovery cuts an unclosed short
//                          form's `source` to its opener)
//
// Both handlers preserve mdast `position` on the emitted hast element so the
// rendered output carries the source location and the error message.
//
// In a run, each also puts one warning on the run's file, at the node's place and in the flag's words
// (createParserErrorHandlers; shorthand-syntax.md, "Error nodes"; #512): the page and the stream say the same mistake.

import { counterpartTip } from '../../core/markdown-forms.js';
import { isShownAsTyped } from '../../core/as-typed.js';

/**
 * The words of a parse error, as its flag and its warning say them: one wording for both channels (#512).
 * @param {object} node - enscribeParseError node
 * @returns {string}
 */
function parseErrorWords(node) {
  const subtype = node.subtype ?? 'unknown';
  const source = typeof node.source === 'string' ? node.source : '';
  return source ? `${subtype} ${JSON.stringify(source)}` : subtype;
}

/**
 * The words of a tag error, as its flag and its warning say them. Branches on the variants per the error-node spec:
 * those with `source` (a grammar error, an unclosed short form) vs long-form (full tag fields + `error`).
 * @param {object} node - enscribeTagError node (either variant)
 * @returns {string}
 */
function tagErrorWords(node) {
  const error = node.error ?? 'parse error';
  // Long-form variant carries `tagname`; the others carry `source` (the raw
  // fragment, cut to the opener for an unclosed short form).
  const name = node.tagname
    ? node.tagname
    : (typeof node.source === 'string' ? node.source : 'unknown');
  // #817: a tag left open that is an HTML tag Enscribe has a tag of its own for (`<img …>` alone on its line) ends its
  // error with the tip, on both channels.
  const tip = node.tagname ? counterpartTip({ tagname: node.tagname, kwargs: node.kwargs, words: '' }) : null;
  return `${name} — ${error}${tip ? `. ${tip}` : ''}`;
}

/**
 * The flag of an error node: a derived-display element holding its words. data.verbatim: the words embed the literal
 * source fragment or grammar tokens (an escape sequence in quotes, Expected "$", ="'[\],]); smart typography (#54)
 * must not curl them. The node's `position` is kept on the element, so the page carries the source location.
 * @param {string} tagName - parse-error or tag-error
 * @param {string} text
 * @param {object} node
 * @returns {import('hast').Element}
 */
function flag(tagName, text, node) {
  const el = {
    type: 'element',
    tagName,
    properties: {},
    children: [{ type: 'text', value: text, data: { verbatim: true } }],
  };
  if (node.position) el.position = node.position;
  return el;
}

/** An opener left open, as typed: its characters, at its place. @param {object} node @returns {object} */
function typedOpener(node) {
  const text = { type: 'text', value: node.opener ?? `<${node.tagname}>`, data: { verbatim: true } };
  if (node.position) text.position = node.position;
  return text;
}

/**
 * The handlers of the parser's error nodes for one run (shorthand-syntax.md, "Error nodes"). Each draws the node's
 * flag. With the run's file, each also puts one warning on it, at the node's place and in the flag's words
 * (`enscribe:parse-error`, `enscribe:tag-error`), so the mistake is said on both channels (principles.md, "Always both
 * channels"; #512). A mark whose check has already put its warning on the stream carries `warnedAs` and is drawn only.
 * Without a file (a caller that compiles with none), the flag alone, as before.
 *
 * @param {{ file?: import('vfile').VFile }} [opts]
 * @returns {{ enscribeParseError: Function, enscribeTagError: Function }}
 */
export function createParserErrorHandlers({ file } = {}) {
  const say = (words, node, ruleId) => {
    // The node, not only its place: a message names the tree node it is about (ehtml-spelling.md, "Messages").
    if (!node.warnedAs) file?.message?.(words, node, `enscribe:${ruleId}`);
  };
  return {
    enscribeParseError(_state, node) {
      const words = parseErrorWords(node);
      say(words, node, 'parse-error');
      return flag('parse-error', `??parse: ${words}??`, node);
    },
    enscribeTagError(_state, node) {
      // An opener left open that is shown as typed where it has no meaning (core/as-typed.js; an `<article #x>` written
      // alone, title-block.js): its characters, as the author typed them; the step that marked it said why.
      if (isShownAsTyped(node)) return typedOpener(node);
      const words = tagErrorWords(node);
      say(words, node, 'tag-error');
      return flag('tag-error', `??tag: ${words}??`, node);
    },
  };
}
