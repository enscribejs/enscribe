// Always-render recovery for an unclosed tag.
//
// THE CASE (always-render invariant): a tag whose closer never comes — a long-form `<tag>` with no
// `</tag>`, a short-form `<tag | …` or `<$$ …` with no closing `>` — makes the finder take everything
// after its opener, to the end of its input, as the tag's content, and from-markdown flags the whole
// span as one `enscribeTagError`. Its handler (handlers/parser-errors.js `tagErrorHandler`) renders
// only the inline `<tag-error>` marker, so without this pass every block after the opener vanishes.
// The always-render invariant (notes/specs/principles.md) requires the opposite: malformed input flags
// inline AND the rest of the document still renders. Since a paragraph holds its lines while a tag in
// it is open (#562), a short-form tag opened in a paragraph runs to the end of the document too.
//
// THE RECOVERY: each unclosed error is split into
//     [ the flagged opener , ...reparse(swallowed content) ]
// The marker keeps the inline `<tag-error>` flag and shows the opener alone. The swallowed content is
// read again as ordinary document flow and spliced in after it, carrying its places in the document
// (the error records where its content began: `contentStart`). For an error inside a paragraph (a
// short-form tag opened in running text), the paragraph keeps what stood before the tag and the
// marker; the first recovered paragraph is the rest of the opener's own line, so it joins them.
// Recurses, so an unclosed tag inside the recovered content is recovered too. Runs after strict-mode
// resolution and before recursive-content, so the recovered flow is processed by the rest of the
// pipeline exactly as top-level flow is. (An unclosed tag inside another tag's content is found only
// by recursive content, after this pass; its marker keeps its whole source.)

import { visit } from 'unist-util-visit';
import { ENSCRIBE_STRICT_MODE } from '../../core/file-data-keys.js';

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
    recover(tree, active);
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

/** Walk `tree.children` in place, splitting each unclosed error into marker + recovered flow. */
function recover(tree, processor) {
  if (!tree || !Array.isArray(tree.children)) return;
  for (let i = 0; i < tree.children.length; i++) {
    const child = tree.children[i];
    if (isUnclosed(child)) {
      // At block position: the flagged opener, then the recovered blocks.
      const flow = reparse(child, processor);
      tree.children.splice(i, 1, marker(child), ...flow);
      i += flow.length; // skip the just-spliced (already-recovered) flow
    } else if (child?.type === 'paragraph' && isUnclosed(child.children?.[child.children.length - 1])) {
      // Inside a paragraph: the tag ran to the end of the paragraph, so it is its last child.
      const error = child.children[child.children.length - 1];
      const flow = reparse(error, processor);
      const head = { ...child, children: [...child.children.slice(0, -1), marker(error)] };
      if (flow[0]?.type === 'paragraph') {
        const rest = flow.shift();
        if (/^\s/.test(error.content)) head.children.push({ type: 'text', value: ' ' });
        head.children.push(...rest.children);
        if (head.position && rest.position) head.position = { ...head.position, end: rest.position.end };
      }
      tree.children.splice(i, 1, head, ...flow);
      i += flow.length;
    } else {
      recover(child, processor); // descend into normal containers
    }
  }
}

/** The swallowed content, read again as document flow, recovered in turn, placed in the document. */
function reparse(error, processor) {
  const reparsed = processor.parse(error.content);
  recover(reparsed, processor);
  if (error.contentStart) place(reparsed, error.contentStart);
  return Array.isArray(reparsed.children) ? reparsed.children : [];
}

/**
 * Move every position in a tree parsed from a tag's content to where that content stands in the
 * document. Lines are exact. On the content's first line columns are offset by where it begins; on
 * later lines they are exact outside a block quote or list item, whose prefixes the content does
 * not hold (there, columns and offsets on later lines are short by the prefix).
 */
function place(tree, start) {
  const shift = (point) => {
    if (!point) return;
    if (point.line === 1) point.column += start.column - 1;
    point.line += start.line - 1;
    if (typeof point.offset === 'number') point.offset += start.offset;
  };
  visit(tree, (node) => {
    if (node === tree || !node.position) return;
    // A point object can be shared between nodes; shift each once.
    const { start: s, end: e } = node.position;
    node.position = { start: { ...s }, end: { ...e } };
    shift(node.position.start);
    shift(node.position.end);
  });
}

/**
 * The flagged opener left where the unclosed tag stood. A short-form error's `source` is its whole
 * span, opener and swallowed content; the marker shows the opener alone. The content is dropped from
 * the marker: it no longer holds the rest of the document.
 */
function marker(error) {
  const flagged = { ...error, content: '' };
  delete flagged.contentStart;
  if (error.form === 'short' && typeof error.source === 'string') {
    flagged.source = error.source.slice(0, error.source.length - error.content.length);
  }
  return flagged;
}
