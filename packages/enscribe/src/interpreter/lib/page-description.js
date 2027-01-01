// A page's description, for its head (website.md, "Page head metadata"; design-page-from-its-own-tree-1.md, step 5): the
// first paragraph of the page's own words, asked of the tree the compiler wrote the page from, where each word stands,
// and not read back from the page's HTML.

import { fromHtml } from 'hast-util-from-html';
import { EXHIBIT_WRAPPERS } from './frameable.js';

/** A search engine shows about this many characters of a page's description, so it is cut there, at the end of a word. */
const SHOWN = 155;

/** The elements an exhibit stands in: a paragraph inside one is the exhibit's, not the page's prose (#992). */
const EXHIBITS = new Set(EXHIBIT_WRAPPERS);

/**
 * The description of a page: the words of its first paragraph that stands outside every exhibit, in reading order, as
 * the page shows them, in plain text. A note's number is left out (its marker, `sup[data-note-id]`); a formula is as the
 * author wrote it (the formula handler keeps it with its element, `data.written`); a citation says what the page shows,
 * its words read from the HTML the citation program gave (a raw node, read into a tree here, as the list of works is,
 * handlers/cite.js). Spaces run together are one; a longer text is cut at the end of a word, with `…`. '' when the page
 * has no such paragraph: its head then says nothing of it. The head escapes it, once.
 * @param {import('hast').Root|import('hast').Element|null|undefined} tree - the page's written tree
 * @returns {string}
 */
export function pageDescription(tree) {
  const paragraph = firstParagraph(tree);
  if (!paragraph) return '';
  let text = wordsOf(paragraph).replace(/\s+/g, ' ').trim();
  if (text.length > SHOWN) text = `${text.slice(0, SHOWN).replace(/\s+\S*$/, '')}…`;
  return text;
}

/** The first `<p>` of the tree outside every exhibit, in reading order; null when it has none. */
function firstParagraph(node) {
  for (const child of node?.children ?? []) {
    if (child.type !== 'element' || EXHIBITS.has(child.tagName)) continue;
    if (child.tagName === 'p') return child;
    const found = firstParagraph(child);
    if (found) return found;
  }
  return null;
}

/** The words a node shows, as plain text. */
function wordsOf(node) {
  if (node.type === 'text') return node.value;
  if (node.type === 'raw') return wordsOf(fromHtml(node.value, { fragment: true }));
  if (node.type === 'element') {
    if (node.tagName === 'sup' && node.properties?.dataNoteId != null) return '';   // a note's number
    if (typeof node.data?.written === 'string') return node.data.written;          // a formula, as written
    if (node.tagName === 'br') return ' ';
  }
  return (node.children ?? []).map(wordsOf).join('');
}
