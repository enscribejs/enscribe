// Note handlers — render internal note nodes created by the notes plugin.
//
// Handler functions correspond to internal node types:
//
//   __note-marker    → <sup id="noteref-N" data-note-id="ID"><a href="#ID">N</a></sup>
//   __note-list      → <note-list class="..."><ol>...</ol></note-list>
//   __note-list-item → <li id="ID" [class="sidenote-fallback"]>
//                        <sup>N</sup> content...
//                        <a href="#noteref-N" class="note-backref">↩</a>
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
  const liChildren = convertChildren(state, node, node.content);
  return {
    type: 'element',
    tagName: 'note-list',
    properties: {
      className: node.classes,
    },
    children: [
      {
        type: 'element',
        tagName: 'ol',
        properties: {},
        children: liChildren,
      },
    ],
  };
}

/**
 * Note list-item handler.
 * Number and backlink share the boundary paragraphs when present. An inline-only
 * note (such as a table-cell note) keeps its markers directly in the list item.
 *
 * When kwargs.sidenote is true, flag the entry for margin projection.
 *
 * @param {object} state
 * @param {object} node - enscribeTag with tagname '__note-list-item'
 * @returns {import('hast').Element}
 */
export function noteListItemHandler(state, node) {
  const { number, refId, sidenote } = node.kwargs;
  const contentChildren = convertChildren(state, node, node.content);

  const props = { id: node.id };
  if (sidenote) props.className = ['sidenote-fallback'];

  const space = () => ({ type: 'text', value: ' ' });
  const numberMarker = {
    type: 'element',
    tagName: 'sup',
    properties: {},
    children: [{ type: 'text', value: String(number) }],
  };
  const backlink = {
    type: 'element',
    tagName: 'a',
    properties: {
      href: `#${refId}`,
      className: ['note-backref'],
      ariaLabel: 'back to text',
    },
    children: [{ type: 'text', value: '↩' }],
  };
  const isParagraph = (child) => child?.type === 'element' && child.tagName === 'p';
  const children = [...contentChildren];
  if (isParagraph(children[0])) {
    numberMarker.properties.className = ['note-number'];
    const first = children[0];
    children[0] = { ...first, children: [numberMarker, space(), ...first.children] };
  } else {
    children.unshift(numberMarker, space());
  }
  if (isParagraph(children.at(-1))) {
    const last = children.at(-1);
    children[children.length - 1] = { ...last, children: [...last.children, space(), backlink] };
  } else {
    children.push(space(), backlink);
  }

  return { type: 'element', tagName: 'li', properties: props, children };
}
