// The one writer of a page's HTML from its tree (hast-util-to-html, with the options the compiler has always used): the
// compiler writes the whole page with it, and a book's chapter page is written with it from the chapter's place in the
// tree the compiler wrote (renderChapter, master-document/render-chapter.js). One writer, so the two cannot differ.

import { toHtml } from 'hast-util-to-html';

const OPTIONS = Object.freeze({ allowDangerousHtml: true });

/**
 * The HTML of a page's tree, or of a part of it.
 * @param {object} tree - a hast root or element
 * @returns {string}
 */
export function writePage(tree) {
  return toHtml(tree, OPTIONS);
}
