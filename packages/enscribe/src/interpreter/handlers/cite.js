// Cite handlers — render __cite-marker, __cite-error, and __bibliography
// internal nodes to hast.
//
// These internal node types are produced by:
//   - cite-resolution.js  → __cite-marker, __cite-error
//   - bibliography.js     → __bibliography
//
// They are registered in interpret-plugin.js INTERNAL_REGISTRY.
//
// __cite-marker kwargs: { keys, html, refs }
//   Renders: <cite class="cite" data-keys="..." data-refs="...">FORMATTED HTML</cite>
//   `refs`: the entry each work goes to, aligned with `keys` (bibliography.js: its own part's list, else a list of the
//   whole document, else the first that holds it; `-` where no list holds it).
//   The `html` string is citation-js output, e.g. "(Smith, 2020)".
//   It is emitted via a raw node to preserve HTML entities and markup
//   that citation-js may produce (e.g., <i> for journal names).
//
// __cite-error kwargs: { keys }
//   Renders: <cite class="cite-error" data-keys="...">??cite: KEY??</cite>
//   Visible error marker so authors see unresolved citations immediately.
//   No hover preview is attached to cite-error elements.
//
// __bibliography kwargs: { bibBodyHtml }
//   Renders: <bibliography>{bibBodyHtml}</bibliography>, with no heading: a list has a heading only when its author
//   writes one (reply 39-85). bibBodyHtml is citation-js output with id="ref-KEY" injected on each entry, read into
//   elements.

import { fromHtml } from 'hast-util-from-html';
import { stripPositions } from './math.js';

/**
 * Handler for __cite-marker nodes (resolved citations).
 *
 * @param {object} _state - mdast-util-to-hast state (unused)
 * @param {object} node   - enscribeTag with tagname '__cite-marker'
 * @returns {import('hast').Element}
 */
export function citeMarkerHandler(_state, node) {
  const { keys, html, style, refs } = node.kwargs;

  return {
    type: 'element',
    tagName: 'cite',
    properties: {
      className: ['cite'],
      dataKeys: keys,
      ...(refs ? { dataRefs: refs } : {}),
      // #418: an AUTHORED per-citation form is reflected as data-citation-style
      // (cite.md's maps_to); absent for the unauthored default, so existing
      // cites stay byte-identical.
      ...(style ? { dataCitationStyle: style } : {}),
    },
    // data.verbatim: to smart typography the citation's words are a word of their line, as an inline literal's text
    // is, so a mark typed right after them curls as after a word (#964).
    children: [{ type: 'raw', value: html, data: { verbatim: true } }],
  };
}

/**
 * Handler for __cite-error nodes (unresolved citation keys).
 *
 * @param {object} _state - mdast-util-to-hast state (unused)
 * @param {object} node   - enscribeTag with tagname '__cite-error'
 * @returns {import('hast').Element}
 */
export function citeErrorHandler(_state, node) {
  const keys = node.kwargs?.keys ?? '(unknown)';

  return {
    type: 'element',
    tagName: 'cite',
    properties: {
      className: ['cite-error'],
      dataKeys: keys,
    },
    children: [{ type: 'text', value: `??cite: ${keys}??` }],
  };
}

/**
 * The sentence a `__library-error` says — the one home for its wording, read by this handler
 * (the page) and by library-load.js (the stream, #539: both channels say the same thing).
 * A source that loaded only in part (`partial`, #539) must not be said "could not load".
 *
 * @param {string}  src     - the library's src ('' for an inline library or a src-less flag)
 * @param {string}  message - what happened
 * @param {boolean} [partial] - the source loaded, but some of its entries could not be read
 */
export function libraryErrorText(src, message, partial = false) {
  if (!src) return message;
  return partial ? `library source "${src}": ${message}` : `could not load library source "${src}": ${message}`;
}

/**
 * Handler for __library-error nodes (#133): a <library src> that could not be
 * loaded (unreachable / 404 / CORS-blocked / parse-fail), a library that loaded only in
 * part (#539), or a key collision / misplacement flag. always-renders: a visible block
 * naming the source, never a silent drop. Injected into the visible body by library-load.js.
 *
 * @param {object} _state - mdast-util-to-hast state (unused)
 * @param {object} node   - enscribeTag with tagname '__library-error'
 * @returns {import('hast').Element}
 */
export function libraryErrorHandler(_state, node) {
  const src = node.kwargs?.src ?? '';
  const message = node.kwargs?.message ?? 'load failed';
  const label = libraryErrorText(src, message, node.kwargs?.partial === true);
  return {
    type: 'element',
    tagName: 'div',
    properties: {
      className: ['enscribe-library-error'],
      role: 'alert',
      ...(src ? { dataSrc: src } : {}),
    },
    children: [{ type: 'text', value: `⚠ ${label}` }],
  };
}

/**
 * Handler for __bibliography nodes (the rendered bibliography block).
 *
 * @param {object} _state - mdast-util-to-hast state (unused)
 * @param {object} node   - enscribeTag with tagname '__bibliography'
 * @returns {import('hast').Element}
 */
export function bibliographyHandler(_state, node) {
  return {
    type: 'element',
    tagName: 'bibliography',
    // The id of the marker it replaced (plugins/bibliography.js, replaceMarker), so a link reaches it.
    // `type=full`: the list says that it holds every work of the libraries (#155).
    properties: { ...(node.id ? { id: node.id } : {}), ...(node.kwargs.type ? { dataBibliographyType: node.kwargs.type } : {}) },
    // Its body as elements, read from the HTML citation-js writes (or the empty list's placeholder): so the list is a
    // block to the step that splits a paragraph around one, which reads elements only (lib/split-block-paragraphs.js,
    // #464), and a list written in a line stands between the paragraph's two halves (interpreter.md, "Placement").
    // Positions point into citation-js's string, not the document: stripped, as the math handler strips KaTeX's.
    children: stripPositions(fromHtml(node.kwargs.bibBodyHtml, { fragment: true }).children),
  };
}
