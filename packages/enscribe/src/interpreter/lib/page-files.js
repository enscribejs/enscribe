// The files the compiler puts on a page, each named with what it serves (pipeline.md, "Each file is named";
// design-page-from-its-own-tree-1.md, step 2). The compiler names them as it puts them on the page (putFiles); a page
// that shows one part of a document, a book's chapter, asks the tree its compile wrote for the files named for the
// document (documentFiles), and chooses none of them itself.

/** The key of a file's name on its element's `data`, which the page writer never writes. */
const PAGE_FILE = 'enscribePageFile';

/** What a file serves. Shared: the same file for every page (the document fonts, the math styles). Frame: the page's
 *  layout and lists (a contents list's, the margin column's, a book's lists' styles and scripts). Document: what the
 *  document's own words and settings need (strict mode's style, the theme, the hover preview, the diagrams' scripts). */
export const SHARED = 'shared';
export const FRAME = 'frame';
export const DOCUMENT = 'document';

/**
 * Put files on a page, named: each element gets the file's name and what it serves, and the files stand at the page's
 * root, before what is there (the compiler's steps each put theirs first, so their order is the reverse of the steps').
 * @param {object} page - the page's tree (its root)
 * @param {{ name: string, serves: string }} file - the file's name, and SHARED, FRAME or DOCUMENT
 * @param {...object} elements - the file's elements, in their order
 */
export function putFiles(page, file, ...elements) {
  for (const element of elements) element.data = { ...element.data, [PAGE_FILE]: file };
  page.children.unshift(...elements);
}

/** The files at a page's root that serve the document, in their order on the page. */
export function documentFiles(page) {
  return (page?.children ?? []).filter((node) => node.data?.[PAGE_FILE]?.serves === DOCUMENT);
}
