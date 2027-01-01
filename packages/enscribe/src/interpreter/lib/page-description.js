// A page's description, for its head (website.md, "Page head metadata"; design-page-from-its-own-tree-1.md, step 5): the
// first paragraph of the page's own words, asked of the tree the compiler wrote the page from, where each word stands,
// and not read back from the page's HTML.

import { fromHtml } from 'hast-util-from-html';
import { EXHIBIT_WRAPPERS } from './frameable.js';
import { firstElement } from './page-writer.js';

/** A search engine shows about this many characters of a page's description, so it is cut there, at the end of a word. */
const SHOWN = 155;

/** Where a paragraph is not the page's own words: an exhibit's (the elements an exhibit stands in: its title and words
 *  are the exhibit's, #992), a list Enscribe writes (`nav`: the contents, a book's chapters), a script's or a style's. */
const NOT_THE_PAGES = new Set([...EXHIBIT_WRAPPERS, 'nav', 'script', 'style']);

/** What shows no words of the line: a note, written in the margin beside its number (`sidenote`, lib/sidenotes.js), a
 *  script, a style. */
const NO_WORDS = new Set(['sidenote', 'script', 'style']);

/**
 * The description of a page: the words of its first paragraph of its own words (outside every exhibit, and outside the
 * lists Enscribe writes), in reading order, as the page shows them, in plain text; a paragraph the author wrote in HTML
 * counts, read into a tree as the page's reader sees it. A note is left out, its number (its marker, `sup[data-note-id]`)
 * and, beside it in the margin, its words; a formula is as the author wrote it (the formula handler keeps it with its
 * element, `data.written`); a citation says what the page shows, its words read from the HTML the citation program gave
 * (a raw node, read into a tree here, as the list of works is, handlers/cite.js). Spaces run together are one; a longer
 * text is cut at the end of a word, with `…`. '' when the page has no such paragraph: its head then says nothing of it.
 * The head escapes it, once.
 * @param {import('hast').Root|import('hast').Element|null|undefined} tree - the page's written tree
 * @returns {string}
 */
export function pageDescription(tree) {
  const paragraph = firstElement(tree, 'p', { outside: NOT_THE_PAGES, raw: true });
  if (!paragraph) return '';
  let text = wordsOf(paragraph).replace(/\s+/g, ' ').trim();
  if (text.length > SHOWN) text = `${text.slice(0, SHOWN).replace(/\s+\S*$/, '')}…`;
  return text;
}

/** The words a node shows, as plain text. */
function wordsOf(node) {
  if (node.type === 'text') return node.value;
  if (node.type === 'raw') return wordsOf(fromHtml(node.value, { fragment: true }));
  if (node.type === 'element') {
    if (NO_WORDS.has(node.tagName)) return '';
    if (node.tagName === 'sup' && node.properties?.dataNoteId != null) return '';   // a note's number
    if (typeof node.data?.written === 'string') return node.data.written;          // a formula, as written
    if (node.tagName === 'br') return ' ';
  }
  return (node.children ?? []).map(wordsOf).join('');
}
