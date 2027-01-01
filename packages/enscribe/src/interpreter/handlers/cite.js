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
//   `refs`: the entry each work goes to, aligned with `keys` (bibliography.js: the list of the named place it stands in,
//   else a list of the whole document, else the first that holds it; `-` where no list holds it).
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
//   Renders: <bibliography>{bibBodyHtml}</bibliography>; a titled list, <bibliography><bibliography-title>…, its works,
//   then what follows them (interpreter.md §3.12, "A titled list"). A list has a heading only when its author writes
//   one (reply 39-85). bibBodyHtml is citation-js output with id="ref-KEY" injected on each entry, read into
//   elements.

import { fromHtml } from 'hast-util-from-html';
import { stripPositions } from './math.js';
import { emptyListChildren } from '../lib/empty-list.js';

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
 * A list's works, as elements (none for a list that holds no work): read from the HTML citation-js writes, so the list is
 * a block to the step that splits a paragraph around one, which reads elements only (lib/split-block-paragraphs.js,
 * #464), and a list written in a line stands between the paragraph's two halves (interpreter.md, "Placement").
 * Positions point into citation-js's string, not the document: stripped, as the math handler strips KaTeX's. The one
 * reading of a list's works: the page's list (bibliographyHandler) and the entries a page carries for the works it
 * cites (render-chapter.js, citedEntries).
 * @param {object} node - the `__bibliography` node
 * @returns {object[]} hast nodes
 */
export function listWorks(node) {
  return node.kwargs.bibBodyHtml ? stripPositions(fromHtml(node.kwargs.bibBodyHtml, { fragment: true }).children) : [];
}

/**
 * Handler for __bibliography nodes (the rendered bibliography block).
 *
 * @param {object} state - mdast-util-to-hast state (renders a titled list's title and what follows its works)
 * @param {object} node   - enscribeTag with tagname '__bibliography'
 * @returns {import('hast').Element}
 */
export function bibliographyHandler(state, node) {
  // Its body as elements (listWorks); a list that holds no work shows what lib/empty-list.js gives every empty list the
  // author placed.
  const works = node.kwargs.bibBodyHtml ? listWorks(node) : emptyListChildren('bibliography');
  // A titled list (interpreter.md §3.12, "A titled list") holds its title element first, as a section does, then its
  // works, then what follows them up to the next heading of its depth; a list with no title holds its works alone.
  const content = Array.isArray(node.content) ? node.content : [];
  const [title, rest] = content[0]?.tagname === 'bibliography-title' ? [[content[0]], content.slice(1)] : [[], content];
  const flags = {
    // Its flags, where they differ from the default (#230): +numbered, its presence; -listed, `listed="false"`.
    ...(node.booleans?.numbered === true ? { numbered: true } : {}),
    ...(node.booleans?.listed === false ? { listed: 'false' } : {}),
  };
  return {
    type: 'element',
    tagName: 'bibliography',
    // The id of the marker it replaced (plugins/bibliography.js, replaceMarker), so a link reaches it.
    // A list of every work of the libraries (references-from=library) says so (#155), and a list says where its works come
    // from where its author wrote it (data-references-from).
    // A titled list's address is its heading's, made from its words where its author wrote no id (heading-addresses.js).
    properties: { ...((node.id ?? node.computedAddress) ? { id: node.id ?? node.computedAddress } : {}), ...(node.kwargs.type ? { dataBibliographyType: node.kwargs.type } : {}), ...(node.kwargs.referencesFrom ? { dataReferencesFrom: node.kwargs.referencesFrom } : {}), ...flags },
    children: [
      ...(title.length ? state.all({ type: 'root', children: title }) : []),
      ...works,
      ...(rest.length ? state.all({ type: 'root', children: rest }) : []),
    ],
  };
}
