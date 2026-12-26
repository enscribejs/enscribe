// The page's layout (notes/specs/page-columns.md): the one markup every page stands in — an article, a book's page,
// a document with margin notes, a plain document. The wrapper, a box for each margin a list stands in (for a book,
// each side its settings put a list on, empty on a page with nothing for it), and the text. default.css lays it out in three columns, left-margin | text | right-margin, and works each margin's width out
// from what the page holds; nothing here decides a width.
//
// The compiler builds a page with these functions (applyBookToc, applyToc and applyConfigToc in toc.js; margin notes in
// sidenotes.js; ensurePageLayout for a plain document). A book's page composer (composeBookBody in
// assets/book-nav-asset.js) writes the same markup as text, with the same class names.

import { ENSCRIBE_CONFIG, ENSCRIBE_SITE_LOOK } from '../../core/file-data-keys.js';
import { pageLook } from './document-tokens.js';

/** The wrapper's classes: `enscribe-layout` names a layout, `enscribe-layout--columns` the page's columns. */
export const PAGE_LAYOUT_CLASSES = ['enscribe-layout', 'enscribe-layout--columns'];

/** The box that holds one side's lists, and the modifier that names its side (`--left`, `--right`). */
export const MARGIN_BOX_CLASS = 'enscribe-margin-box';

/** The class of a page whose text also takes each margin nothing stands in (`<config wide>`; page-columns.md, "The
 *  text's width"). */
export const WIDE_LAYOUT_CLASS = 'enscribe-layout--wide';

/**
 * Whether the run's document has `wide` (page-columns.md, "The text's width"): its own `<config wide>` or `wide=false`
 * (an article's, or a book's main file's), else the look of the website it is a page of, else off; the page's look
 * decides it (document-tokens.js pageLook). The compiler and a book's page composer both read it here.
 * @param {object} file - the run's VFile
 */
export const readWide = (file) => pageLook(file?.data?.[ENSCRIBE_SITE_LOOK], file?.data?.[ENSCRIBE_CONFIG]).wide === true;

const el = (tagName, properties, children) => ({ type: 'element', tagName, properties, children });
const hasClass = (node, cls) => {
  const c = node?.properties?.className;
  return Array.isArray(c) ? c.includes(cls) : typeof c === 'string' && c.split(/\s+/).includes(cls);
};

/**
 * The box of one side, holding its lists in reading order; null when the side has none, unless `kept`: a book keeps a
 * box on each side its settings put a list on, empty on a page that has nothing for it (page-columns.md, "The rule").
 */
export function marginBox(side, lists = [], kept = false) {
  const inner = lists.filter(Boolean);
  return inner.length || kept ? el('div', { className: [MARGIN_BOX_CLASS, `${MARGIN_BOX_CLASS}--${side}`] }, inner) : null;
}

/** The text: the document in `<main class="enscribe-body">`. */
export const textElement = (doc) => el('main', { className: ['enscribe-body'] }, [doc]);

/**
 * A page: the left box, the text, the right box, in the page's layout. The boxes stand before and after the text in
 * the page's HTML, so a narrow window shows the left side's lists above the text and the right side's below it.
 *
 * @param {object} o
 * @param {object} o.text - the text element (textElement)
 * @param {object[]} [o.left] - the lists that stand in the left margin
 * @param {object[]} [o.right] - the lists that stand in the right margin
 * @param {string[]} [o.kinds] - more classes: what the page is (`enscribe-layout--book`, `enscribe-layout--toc`, …)
 * @param {{left: boolean, right: boolean}} [o.kept] - the sides that have a box even with no list in it (a book's:
 *   bookListSides in assets/book-nav-asset.js)
 */
export function pageLayout({ text, left = [], right = [], kinds = [], kept = { left: false, right: false } }) {
  const children = [marginBox('left', left, kept.left), text, marginBox('right', right, kept.right)].filter(Boolean);
  return el('div', { className: [...PAGE_LAYOUT_CLASSES, ...kinds] }, children);
}

/** The page's layout at the root of `hast`, if one stands there. */
export const findPageLayout = (hast) =>
  (hast.children ?? []).find((c) => c.type === 'element' && hasClass(c, 'enscribe-layout')) ?? null;

/**
 * Put the document at the root of `hast` (its `<article>` or `<book>`) in the page's layout, when nothing has yet: a
 * plain document is the same layout with both margins at no width. With `wide`, the layout is marked so, whoever made
 * it. Returns the layout, or null when the root holds no document (a website master rendered on its own, a chapter
 * file alone).
 */
export function ensurePageLayout(hast, { wide = false } = {}) {
  let layout = findPageLayout(hast);
  if (!layout) {
    const kids = hast.children ?? [];
    const idx = kids.findIndex((c) => c.type === 'element' && (c.tagName === 'article' || c.tagName === 'book'));
    if (idx === -1) return null;
    kids[idx] = pageLayout({ text: textElement(kids[idx]) });
    layout = kids[idx];
  }
  if (wide && !hasClass(layout, WIDE_LAYOUT_CLASS)) layout.properties.className = [...(layout.properties.className ?? []), WIDE_LAYOUT_CLASS];
  return layout;
}
