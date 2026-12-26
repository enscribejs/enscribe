// Single source of truth for book-part-type → region membership.
//
// Front- and back-matter book-part-types are DERIVED from the vocab (#234): the
// `type.regions` map in `elements/book-part.md` frontmatter (front/back lists;
// body is the default — the complement). Region is NOT a vocab `category` (every
// book-part is `category: document-containers`), so it is held as a structured
// field on the `type` kwarg rather than routed through vocab-categories.js. Two
// consumers derive from these sets so they can never disagree (the F4 latent-risk
// the audit flagged):
//
//   - book-structuring.js routes each <book-part> to <book-front> / <book-body>
//     / <book-back> by these sets, defaulting to body.
//   - numbering.js numbers a book's parts with it (bookPartNumbers) — only body
//     book-parts get an arabic number. A preface must NOT push the first chapter to "2",
//     which silently mis-prefixed cross-references as "figure 2.1" before the Phase 5
//     fix (visible in doc-38's pre-fix snapshot). numbering used to re-list the
//     body types as its own closed set; deriving the check as the complement of
//     FRONT ∪ BACK keeps the two passes in lockstep.
//
// Body is the default, so a special region type is classified by adding it to the
// vocab `type.regions` map — the natural and only place to do it. The one type with no
// region of its own is `references`, the part of a book's list (#994): it stands where
// its list is written, which book-structuring.js (bookLayout) decides, and it is numbered
// as a body part unless it carries -numbered, as the part book structuring makes does.

import { VOCABULARY } from '@enscribejs/ehtml';
import { tagnamesInCategory } from './vocab-categories.js';

const TYPE_KWARG = VOCABULARY['book-part']?.enscribe_attributes?.kwargs?.type ?? {};
const TYPE_VALUES = new Set(TYPE_KWARG.values ?? []);
const REGIONS = TYPE_KWARG.regions ?? {};

export const BOOK_PART_FRONT_TYPES = new Set(REGIONS.front ?? []);
export const BOOK_PART_BACK_TYPES = new Set(REGIONS.back ?? []);

// Load-time parity guard (the section-kinds.js F14 pattern, adapted): every
// front/back region member must be a real book-part `type` value — a subset
// check, NOT size-equality. Body is the complement, so "every value is
// classified" is trivially true and carries no information; the real drift to
// catch is a region token that is not a legal type (a typo or a removed type).
{
  const stray = [...BOOK_PART_FRONT_TYPES, ...BOOK_PART_BACK_TYPES].filter((t) => !TYPE_VALUES.has(t));
  if (stray.length) {
    throw new Error(
      `book-regions: region type(s) {${stray.join(', ')}} not in vocab book-part 'type' values ` +
      `{${[...TYPE_VALUES].sort().join(', ')}} — drift between the regions map and the value list.`,
    );
  }
}

/** A body book-part (chapter, part, introduction, conclusion, other — or any
 *  type not enumerated as front- or back-matter). Body is the default region. */
export function isBodyBookPart(type) {
  return !BOOK_PART_FRONT_TYPES.has(type) && !BOOK_PART_BACK_TYPES.has(type);
}

/** The kind of book part that holds the parts of the body after it, as LaTeX's `\part` does (#684). */
export const PART_DIVISION_TYPE = 'part';
if (!TYPE_VALUES.has(PART_DIVISION_TYPE) || !isBodyBookPart(PART_DIVISION_TYPE)) {
  throw new Error(`book-regions: "${PART_DIVISION_TYPE}" is not a book-part type of the body in the vocabulary — drift.`);
}

/** Whether a book part of `type` goes inside an open part: any part of the body but a part (#684;
 *  interpreter.md, "A part holds the chapters after it"). A part, a part of the front or the back ends it. */
export function joinsAPart(type) {
  return isBodyBookPart(type) && type !== PART_DIVISION_TYPE;
}

/**
 * A book's parts in reading order, each region's in turn (#684): each part of a region, then the parts it holds, each
 * with the part it stands in (`within`, null for one a region holds). The one walk both lists of a book's pages take,
 * the one on the tree before HTML (book-scaffold.js) and the one on the HTML tree (toc.js), so their parts cannot
 * differ; each says how to read its tree. A book's list of references at the book's level stands in a part of its own
 * (#994), which the walk takes as every part.
 *
 * @param {object[]} regions - the book's region nodes, in order
 * @param {{ regionOf: (node: object) => string|null, partsIn: (node: object) => object[] }} tree - a region node's
 *   token (front, body, back) or null, and the book parts a node holds directly
 * @returns {{ node: object, region: string, within: object|null }[]}
 */
export function bookPartsInOrder(regions, { regionOf, partsIn }) {
  const out = [];
  const walk = (node, region, within) => {
    out.push({ node, region, within });
    for (const inner of partsIn(node)) walk(inner, region, node);
  };
  for (const region of regions) {
    const key = regionOf(region);
    if (key) for (const part of partsIn(region)) walk(part, key, null);
  }
  return out;
}

// ─── A book part as a unit: its own content (#684) ───────────────────────────
// What belongs to one book part (its notes, its citations, its list of references) is in its own content: what it
// holds, less the book parts it holds, each of which is a unit of its own. The three helpers below, on the tree before
// HTML, are the one statement of that, which note placement and the bibliography read.

const isBookPartNode = (node) => node?.type === 'enscribeTag' && node.tagname === 'book-part';

/**
 * Every book part of a `<book>`, in reading order, each part before the chapters it holds (bookPartsInOrder): the units
 * a chapter's notes, citations and list of references belong to.
 *
 * @param {object|null} book - the `<book>` node
 * @returns {object[]} the book part nodes
 */
export function bookPartUnits(book) {
  return bookPartsInOrder(Array.isArray(book?.content) ? book.content : [], {
    regionOf: (region) => (region?.type === 'enscribeTag' && region.tagname in BOOK_REGIONS ? BOOK_REGIONS[region.tagname] : null),
    partsIn: (node) => (Array.isArray(node?.content) ? node.content : []).filter(isBookPartNode),
  }).map(({ node }) => node);
}

/** Whether a walk of `unit`'s own content stops at `node`: a book part that `unit` holds, a unit of its own. */
export function isHeldPart(unit, node) {
  return node !== unit && isBookPartNode(node);
}

/** Where what a book part collects (its list of notes) stands: at the end of its own content, before the first book
 *  part it holds, as its "previous"/"next" bar does on one page. */
export function ownContentEnd(unit) {
  const content = Array.isArray(unit?.content) ? unit.content : [];
  const first = content.findIndex(isBookPartNode);
  return first < 0 ? content.length : first;
}

// ─── Book-region WRAPPER tagnames ────────────────────────────────────────────
// The three structural regions a <book> body is split into. Distinct from the
// book-part *type* regions above (which classify each <book-part>): these are the
// <book-front>/<book-body>/<book-back> wrapper elements themselves. Hand-encoded
// in five sites before #252 (two note-placement filters, bibliography, toc.js's
// and book-scaffold.js's BOOK_REGIONS map); now one source, mirroring section-kinds.js.

/** The three book-region wrapper tagnames, in document order. */
export const BOOK_REGION_TAGNAMES = Object.freeze(['book-front', 'book-body', 'book-back']);

/** Book-region wrapper tagname → its short presentation token (front/body/back). */
export const BOOK_REGIONS = Object.freeze({
  'book-front': 'front',
  'book-body': 'body',
  'book-back': 'back',
});

/**
 * Where a cover-off book's first words go (master-document.md, the cover-off paragraph; #439, #946). A book with
 * no cover has no page for the words written before its first part, so they lead a part, right after its title:
 * the first part of the first region in this order that has one, a chapter first (#439), else the front matter,
 * else the back (#946). The render (book-structuring.js) and the Pandoc export (pandoc-export.js, inBookOrder)
 * both read this one list, so the two cannot disagree. A book with no part of any kind keeps the words in its
 * front region, where its cover shows them (#931).
 */
export const COVER_OFF_LEAD_REGIONS = Object.freeze(['body', 'front', 'back']);

// Load-time guard (the book-regions subset-check style above): every wrapper
// tagname must be a real vocab `structural-regions` element. A SUBSET check —
// the category also holds the article-front/body/back regions, so equality would
// wrongly throw; the drift to catch is a renamed/removed book-region element.
{
  const structuralRegions = tagnamesInCategory('structural-regions');
  const stray = BOOK_REGION_TAGNAMES.filter((t) => !structuralRegions.has(t));
  if (stray.length) {
    throw new Error(
      `book-regions: wrapper tagname(s) {${stray.join(', ')}} not in vocab 'structural-regions' ` +
      `category {${[...structuralRegions].sort().join(', ')}} — drift.`,
    );
  }
}

/** Whether a tagname is one of the three book-region wrappers. */
export function isBookRegionTag(tagname) {
  return BOOK_REGION_TAGNAMES.includes(tagname);
}
