// Note handlers — render internal note nodes created by the notes plugin.
//
// Handler functions correspond to internal node types:
//
//   __note-marker    → <sup id="noteref-N" data-note-id="ID"><a href="#ID">N</a></sup>
//   __note-list      → <note-list class="..."><ol>...</ol></note-list>
//   __note-list-item → <li id="ID" [class="sidenote-fallback"]>
//                        <p><sup>N</sup> the first paragraph</p> … <p>the last <a href="#noteref-N" class="note-backref">↩</a></p>
//                      </li>
//
// These nodes are created only by the enscribeNotes plugin (not by authors).
// They do not have vocabulary entries; they are dispatched via the
// INTERNAL_REGISTRY in interpret-plugin.js before the vocabulary lookup.
//
// note-list uses a dedicated __note-list internal type (not the schema-
// dispatched 'note-list' tagname) so we can control the <ol> wrapper without
// modifying the vocabulary entry or the schema dispatcher.

import { convertChildren } from '../lib/ast-helpers.js';
import { emptyListChildren } from '../lib/empty-list.js';

/**
 * Note marker handler.
 * Produces: <sup id="noteref-N" data-note-id="ID"><a href="#ID">N</a></sup>
 *
 * @param {object} _state - unused (no child content to convert)
 * @param {object} node - enscribeTag with tagname '__note-marker'
 * @returns {import('hast').Element}
 */
export function noteMarkerHandler(_state, node) {
  const { noteId, number, refId } = node.kwargs;
  return {
    type: 'element',
    tagName: 'sup',
    properties: {
      id: refId,
      dataNoteId: noteId,
    },
    children: [
      {
        type: 'element',
        tagName: 'a',
        properties: { href: `#${noteId}` },
        children: [{ type: 'text', value: String(number) }],
      },
    ],
  };
}

/**
 * Note list handler.
 * Produces: <note-list class="..."><ol>items...</ol></note-list>
 *
 * The <ol> uses list-style: none (applied via bundled CSS) because the visible
 * numbering is provided by <sup>N</sup> inside each <li>.
 *
 * @param {object} state
 * @param {object} node - enscribeTag with tagname '__note-list'
 * @returns {import('hast').Element}
 */
export function noteListHandler(state, node) {
  // A list that holds no note, an <endnotes> the author wrote with nothing to place, shows what lib/empty-list.js gives
  // every empty list the author placed, in place of the list.
  const items = Array.isArray(node.content) ? node.content : [];
  const children = items.length
    ? [{ type: 'element', tagName: 'ol', properties: {}, children: convertChildren(state, node, items) }]
    : emptyListChildren('endnotes');
  return {
    type: 'element',
    tagName: 'note-list',
    properties: {
      className: node.classes,
    },
    children,
  };
}

/**
 * Note list-item handler.
 * Produces:
 *   <li id="ID" [class="sidenote-fallback"]>
 *     <p><sup>N</sup> the first paragraph</p> …
 *     <p>the last paragraph <a href="#noteref-N" class="note-backref" aria-label="back to text">↩</a></p>
 *   </li>
 *
 * The number begins the note's first paragraph and the arrow ends its last, so that the note is one run, as in print
 * (#816; render-quality.md, RQ-NOTE-M3). Before a note that begins with something else, a list or code, the number
 * stands outside it; so does the arrow after one that ends so. A note with no paragraph, one written in a data table's cell, is
 * one run already.
 *
 * When kwargs.sidenote is true, adds class="sidenote-fallback" to the <li>.
 * This marks items originally authored as placement=side, allowing future
 * margin-positioning themes to extract and reposition them.
 *
 * @param {object} state
 * @param {object} node - enscribeTag with tagname '__note-list-item'
 * @returns {import('hast').Element}
 */
export function noteListItemHandler(state, node) {
  const { number, refId, sidenote, ownSettings } = node.kwargs;
  const children = convertChildren(state, node, node.content);
  const parts = children.filter((child) => !(child.type === 'text' && !child.value.trim()));   // what the note holds, but the space between its parts
  const first = parts[0]?.tagName === 'p' ? parts[0].children : children;
  const last = parts.at(-1)?.tagName === 'p' ? parts.at(-1).children : children;
  first.unshift(
    { type: 'element', tagName: 'sup', properties: {}, children: [{ type: 'text', value: String(number) }] },
    { type: 'text', value: ' ' },
  );
  last.push(
    { type: 'text', value: ' ' },
    {
      type: 'element',
      tagName: 'a',
      properties: { href: `#${refId}`, className: ['note-backref'], ariaLabel: 'back to text' },
      children: [{ type: 'text', value: '↩' }],
    },
  );

  const props = { id: node.id };
  if (sidenote) props.className = ['sidenote-fallback'];
  // The note's own settings (kwargs.ownSettings, its place), which the margin step asks the one reader with
  // (lib/sidenotes.js, goesToMargin). They ride the element's data, which the page writer does not write.
  return { type: 'element', tagName: 'li', properties: props, children, ...(ownSettings ? { data: { ownSettings } } : {}) };
}
