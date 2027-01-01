// The one writer of a page's HTML from its tree (hast-util-to-html, with the options the compiler has always used): the
// compiler writes the whole page with it, and a book's chapter page is written with it from the chapter's place in the
// tree the compiler wrote (renderChapter, master-document/render-chapter.js). One writer, so the two cannot differ.
// And the one way to keep the tree a page was written from, and to find an element in it, so that what is asked of a
// page is asked of its tree, and nothing reads its HTML back (design-page-from-its-own-tree-1.md, step 5).

import { toHtml } from 'hast-util-to-html';
import { fromHtml } from 'hast-util-from-html';
import { ENSCRIBE_WRITTEN_TREE } from '../../core/file-data-keys.js';

const OPTIONS = Object.freeze({ allowDangerousHtml: true });

/**
 * The HTML of a page's tree, or of a part of it.
 * @param {object} tree - a hast root or element
 * @returns {string}
 */
export function writePage(tree) {
  return toHtml(tree, OPTIONS);
}

/**
 * Write a page with its pipeline and keep the tree the compiler wrote it from, which it gives when asked
 * (ENSCRIBE_WRITTEN_TREE): a book's page maker, the website's build and the site's footer ask that tree what they need
 * to know of the page.
 * @param {import('unified').Processor} proc - the page's pipeline
 * @param {object} tree - the tree its run numbered
 * @param {import('vfile').VFile} file - the run's file
 * @returns {{ html: string, tree: object }} the page's HTML, and the tree it was written from
 */
export function writeKeepingTree(proc, tree, file) {
  const asked = {};
  file.data[ENSCRIBE_WRITTEN_TREE] = asked;
  try {
    return { html: String(proc.stringify(tree, file)), tree: asked.tree };
  } finally {
    delete file.data[ENSCRIBE_WRITTEN_TREE];
  }
}

const NONE = new Set();

/**
 * The first element named `tagName` in a written tree, in reading order; null when there is none. The walk does not
 * enter an element named in `outside`. With `raw`, it reads a raw node (HTML the page holds as written: an author's,
 * a citation program's) into a tree and looks there too, as the page's reader sees it.
 * @param {object|null|undefined} node - a hast root or element
 * @param {string} tagName
 * @param {{ outside?: Set<string>, raw?: boolean }} [o]
 * @returns {object|null}
 */
export function firstElement(node, tagName, { outside = NONE, raw = false } = {}) {
  for (const child of node?.children ?? []) {
    const inside = child.type === 'raw' && raw ? fromHtml(child.value, { fragment: true })
      : child.type === 'element' && !outside.has(child.tagName) ? child : null;
    if (inside === child && child.tagName === tagName) return child;
    const found = inside && firstElement(inside, tagName, { outside, raw });
    if (found) return found;
  }
  return null;
}
