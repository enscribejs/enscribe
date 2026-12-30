// Phase 4 slice 4a — Book structuring plugin.
//
// Reads the top-level mdast content of a book document and wraps it in the
// eHTML book structure: <book> > <book-front> + <book-body> + <book-back>.
// Book-parts (<chapter>, <part>, <appendix>, etc., already lifted to
// <book-part book-part-type="..."> by the vocab's shorthand_expansions) are
// routed into the appropriate region based on their book-part-type.
//
// This plugin is the forward-referenced `enscribeBookStructuring` declared
// in book.md's and book-part.md's related_plugins block. The vocab entries
// describe the intended behavior in detail; this implementation realizes
// that behavior.
//
// Document type detection (via <meta type=...>):
//   - type=book                          → handled here → wrapped in <book>
//   - type=book-part                     → handled here → wrapped in <book-part>
//                                          (a single-chapter file; multi-file
//                                          authoring will assemble these later)
//   - type=article (default, or absent)  → no-op; enscribeArticleStructuring handles
//
// Region placement by book-part-type (matches book-part.md §"Where book-parts
// appear", L188-200):
//   - chapter, part, introduction, conclusion, other → book-body
//   - preface, foreword, dedication                  → book-front
//   - appendix, glossary, colophon                   → book-back
//   - references (the part of a book's list, #994)    → where its list is written (bookLayout)
//
// Title promotion: <title> inside <meta> becomes <book-title>;
//                  <subtitle> inside <meta> becomes <book-subtitle>.
// Inside each <book-part>, the same promotion happens to
// <book-part-title> / <book-part-subtitle>.
//
// The title rule (#506; notes/specs/interpreter.md §3.4, shared with sections through
// lib/section-kinds.js): a book part's title element is made from the tag's OWN content (pipe or
// long form) before its body is absorbed, and every book part leaves this plugin with a <meta>
// holding its <book-part-title> — empty when it has no title, so its number has a heading to sit in.
//
// Per-book-part authorship: an <author> child of a <book-part> stays inside
// the book-part's <meta> region (or is created if no <meta> exists). This
// is the edited-volume case (book.md §"Edited volume" example, L287-302).
//
// Pipeline position: runs BEFORE enscribeArticleStructuring. If this plugin
// transforms the tree (creates <book>), article-structuring sees the
// transformed tree and skips silently (its precondition for wrapping is the
// flat list of root children at gate-output time; a tree with <book> at root
// doesn't match).

import { makeTag } from '../../core/tag.js';
import { titleFromOwnContent, ownContentIsTitle, isTitledList, alwaysHasTitleElement, isMetaBearing, isWrittenMetadata, isMetadataLine, ownContentParts } from '../lib/section-kinds.js';   // #506: the title rule
import { isEnscribeTag, findTag } from '../lib/ast-helpers.js';
import { ENSCRIBE_DOC_TYPE, ENSCRIBE_CONFIG } from '../../core/file-data-keys.js';
import { readConfigBool } from '../lib/config-helpers.js';   // #439: read the `cover` display flag
// Book-part-type → region routing (front/back enumerated, body the default) and
// the back-matter tag set are single sources of truth in lib/. numbering.js
// derives its chapter-counter gate from the same book-regions sets (F4).
import { BOOK_PART_FRONT_TYPES, BOOK_PART_BACK_TYPES, COVER_OFF_LEAD_REGIONS, PART_DIVISION_TYPE, joinsAPart } from '../lib/book-regions.js';
import { BACK_MATTER_TAGS, eachList, isComment, isReferencesPart, listHeadingWords, listStandsInBody, showsSomethingAfter, takeOutConfiguration } from '../lib/back-matter.js';
import { VOCABULARY } from '@enscribejs/ehtml';
import { markMadeFrom } from '../../core/emd-from.js';

// The full BITS book-part-type set (book-front ∪ book-body ∪ book-back), used to validate
// an author-supplied `<meta type=book-part book-part-type=…>` (#176). DERIVED from the vocab
// `book-part` `type.values` (the single source — #243), mirroring doc-type.js's META_TYPE so
// the validator can't drift from the authored vocabulary; book-regions.js routes the same
// values by region. (In-book `<book-part>` parts take their type from the shorthand name and
// aren't validated here — this guards the single-file `<meta book-part-type=…>` case.)
const BOOK_PART_TYPES = new Set(
  VOCABULARY['book-part']?.enscribe_attributes?.kwargs?.type?.values ?? [],
);

export function isBookPartTag(node) {
  return isEnscribeTag(node) && node.tagname === 'book-part';
}

/** A part of the book's back (an appendix, a glossary), by book-regions.js. */
const isBackPart = (node) => isBookPartTag(node) && BOOK_PART_BACK_TYPES.has(bookPartType(node));

/**
 * A list from a named file stands at the book's level (#620; reply 29-112, (b)): it loses the mark that keeps it in its
 * chapter (`chapter-scoped`, assemble.js), and so routes as back matter.
 */
function standsAtBookLevel(list) {
  if (!list.kwargs?.['chapter-scoped']) return;
  const { 'chapter-scoped': _standsInPlace, ...kwargs } = list.kwargs;
  list.kwargs = kwargs;
}

/**
 * How a sequence of top-level nodes groups into parts (interpreter.md, "Body absorption", "A part holds the chapters
 * after it" and "Book placement"), without changing a node. The parser gives `<chapter | Title>\nbody paragraph\n...\n
 * <chapter | Next>` as a flat list: the title is the chapter's pipe content, and the paragraphs after it are siblings
 * that belong inside the chapter. Each group is one of:
 *   - `{ part, held, parts }`: a book part, and what follows its tag up to the next part, back-matter tag or the
 *     document's `<meta>`. A part (`<part>`) holds the parts of the body after it (#684): each chapter, introduction,
 *     conclusion or part of kind `other` goes inside it (`parts`, each a group), with its own body, until the next
 *     part, a part of the front or the back, a back-matter tag, or a part of the type bibliography; what stands between
 *     the part's tag and its first chapter is the part's own text (`held`). This is the one place that decides which
 *     chapters a part holds; the numbering, the lists and the pages read the tree;
 *   - `{ list, held }`, at a book's own level only (`atBookLevel`): a list of references, which opens a part of its
 *     own, of the type `bibliography`, holding it and what follows it up to the next part or the `<meta>` (#994);
 *   - `{ node }`: a node in no part: the `<meta>`, what stands before the first part, an article's back matter, and
 *     what follows it.
 * The one grouping: book structuring builds a book from it (bookLayout), a chapter file built alone and an article's
 * appendices (assembleBookPartContents), and the Pandoc export writes a book by it (pandoc-export.js, inBookOrder), so
 * the page and the export cannot group a book apart (reply 29-120).
 *
 * @param {Array} children - the top-level nodes, in order
 * @param {object|null} metaNode - the document's <meta>, which ends the part before it
 * @param {{ inBook?: boolean, atBookLevel?: boolean }} [options] - `inBook`: the parts are a book's, whose chapters keep
 *   the lists written in them (#628), and whose closing list is the book's when no part holds another (reply 29-112,
 *   (b)); an article's appendices keep the article's rule, where a list after an appendix is back matter (#521).
 *   `atBookLevel`: the nodes stand at a book's own level, where a list opens a part of its own (#994); a chapter file
 *   built alone keeps its list its own (#617)
 * @returns {Array<{ part?: object, list?: object, node?: object, held?: Array, parts?: Array }>}
 */
export function groupParts(children, metaNode, { inBook = false, atBookLevel = false } = {}) {
  const groups = [];
  let open = null;       // the group that takes what follows
  let openPart = null;   // the group of the part the parts of the body after it go into (#684)
  // The lists that close the book (below), each kept in the part it is written in, as every list is: each with that
  // part's group (`holder`) and the group at this level that holds it (`top`: a part around its chapter, #684, or the
  // chapter).
  const closing = new Map();
  for (const [index, node] of children.entries()) {
    if (node === metaNode) {
      groups.push({ node });
      open = null;
      openPart = null;
      continue;
    }
    if (isBookPartTag(node)) {
      const type = bookPartType(node);
      const group = { part: node, held: [], parts: [] };
      // A part of the type bibliography ends a part, as the list that opens one does (#994).
      if (openPart && joinsAPart(type) && !isReferencesPart(node)) openPart.parts.push(group);
      else {
        groups.push(group);
        openPart = type === PART_DIVISION_TYPE ? group : null;
      }
      open = group;
      continue;
    }
    // A list stands in the chapter it is written in, a one-file book's too (#628); the chapter goes on after it. A
    // chapter written as `<chapter src=… />` is a part closed at the end of its file (`_srcFile`, assemble.js): a list
    // its file holds is marked `chapter-scoped`, and one its master writes after it is the book's, below (reply 29-110,
    // (d); interpreter.md, "Book placement"). A list after the book's list stands in the book's list's part.
    if (inBook && open && isEnscribeTag(node, 'bibliography') && (node.kwargs?.['chapter-scoped'] || open.list || open.part._srcFile == null)) {
      // A list written at the level of a part of the book's own file, typed or pulled in by an <include>, closes the
      // book when the book shows nothing after it but its back parts. A chapter file's list is that chapter's whatever
      // follows it (reply 29-110, (d)).
      if (open.part && !isReferencesPart(open.part) && open.part._srcFile == null && !showsSomethingAfter(children, index, isBackPart)) {
        closing.set(node, { holder: open, top: openPart ?? open });
      }
      open.held.push(node);
      continue;
    }
    // A `<bibliography>` from a named file is marked to stand where it is spliced (assemble.js; master-document.md
    // §Citations): inside a chapter it is that chapter's list. One that stands outside every chapter — before the
    // first, or after a back-matter boundary — stands at book level, so it is the book's list, and routes as back
    // matter (#620): the builder drops its mark (standsAtBookLevel). It ends a part (#684).
    if (isBackMatter(node) || (!open && isEnscribeTag(node, 'bibliography') && node.kwargs?.['chapter-scoped'])) {
      openPart = null;
      // At a book's own level, the list opens a part of its own, of the type bibliography, which holds what follows it
      // (#994).
      if (atBookLevel && isEnscribeTag(node, 'bibliography')) {
        open = { list: node, held: [] };
        groups.push(open);
        continue;
      }
      groups.push({ node });
      open = null;
      continue;
    }
    // Other content: an open part takes it; otherwise (no part yet seen, or after a back-matter tag) it stands alone.
    if (open) open.held.push(node);
    else groups.push({ node });
  }
  // (b), reply 29-112 (interpreter.md, "The list that closes a book"): where every list the parts hold, found by the
  // walk the bibliography step fills them by (eachList), closes the book, the closing lists are the book's, as in LaTeX
  // and Quarto. They leave the part they were written in, and stand right after the group at this level that holds it:
  // a list in a chapter of a part stands after the part (#684). At a book's own level the first opens a part of the type
  // bibliography there, and the others stand in that part (#994); in a chapter file built alone each stands alone, its
  // document's own. Where a part holds another list, they stay in their parts, as every list does (LaTeX's refsection).
  // The part of the book's list holds the book's list, not a part's.
  const parts = groups.filter((g) => g.part && !isReferencesPart(g.part));
  const contentOf = (g) => ({ content: [...(Array.isArray(g.part.content) ? g.part.content : []), ...g.held, ...g.parts.map(contentOf)] });
  const held = [];
  eachList(parts.map(contentOf), (parent, index) => held.push(parent[index]));
  if (closing.size > 0 && held.every((list) => closing.has(list))) {
    const after = new Map();   // a group at this level → the closing lists it holds, in order
    for (const [list, { holder, top }] of closing) {
      holder.held.splice(holder.held.indexOf(list), 1);
      after.set(top, [...(after.get(top) ?? []), list]);
    }
    // Taken last to first, each goes in right after its group, so the lists keep their order.
    for (const [top, lists] of [...after].reverse()) {
      const at = groups.indexOf(top) + 1;
      if (atBookLevel) groups.splice(at, 0, { list: lists[0], held: lists.slice(1) });
      else groups.splice(at, 0, ...lists.map((node) => ({ node })));
    }
  }
  return groups;
}

/**
 * The node a group of groupParts stands as in the sequence of top-level nodes: its part, the list that opens its part,
 * or its node.
 */
const headOf = (group) => group.part ?? group.list ?? group.node;

/**
 * Build each group of groupParts into the node it becomes, in order: a part with what follows it and the parts it holds
 * (its title made from its tag's own content first, the title rule, #506, so the title and the body never share one
 * array), or the node alone. A chapter file built alone and an article's appendices are built so; a book is built from
 * its layout (bookLayout), where a list also opens the part of a book's list (referencesPart, `listWords` its title).
 *
 * @param {Array} children - the top-level nodes (the parser's flat list)
 * @param {object|null} metaNode - the document's <meta> (kept at root)
 * @param {{ inBook?: boolean }} [options] - `inBook` as groupParts
 * @returns {Array} new children list with book-parts absorbing their body
 */
export function assembleBookPartContents(children, metaNode, { inBook = false } = {}) {
  return groupParts(children, metaNode, { inBook }).map((group) => buildGroup(group));
}

function buildGroup(group, listWords = listHeadingWords(null)) {
  if (group.part) {
    // Its title first, from its tag's own content, then its body and the parts it holds (#684), each built so.
    takeOwnTitle(group.part);
    group.part.content.push(...group.held, ...group.parts.map((child) => buildGroup(child, listWords)));   // an array since takeOwnTitle
    return group.part;
  }
  if (group.list) return referencesPart(group.list, listWords, group.held);
  if (isEnscribeTag(group.node, 'bibliography')) standsAtBookLevel(group.node);
  return group.node;
}

/**
 * The tag of the part that holds a book's list of references (#994), as if its author wrote `<book-part type=bibliography
 * -numbered | Cited Works>`: of the type `bibliography`, its own content the list's own title, its flags the list's
 * (interpreter.md, "Book placement"; design-list-title-2.md, point 3): no number unless the list carries `+numbered`, and
 * out of the contents where it carries `-listed`. A list with no title gives `words` instead ("References",
 * listHeadingWords: until the book's part of design-list-title-2.md says where a bare list stands in a book). Book
 * structuring's maker takes its title and puts the list in it (referencesPart); the Pandoc export writes it as it writes
 * every part's tag, followed by what the part holds (pandoc-export.js, inBookOrder).
 *
 * @param {string} words - the words of a part around a list with no title (listHeadingWords)
 * @param {object} [list] - the `<bibliography>` tag, whose own content and flags a titled list gives the part
 * @returns {object} the `<book-part>` tag, holding only its words
 */
export function referencesPartTag(words, list = null) {
  const titled = isTitledList(list);
  const own = titled ? [...list.content] : [{ type: 'text', value: words }];
  const booleans = {
    ...(titled && list.booleans?.numbered === true ? {} : { numbered: false }),
    ...(titled && list.booleans?.listed === false ? { listed: false } : {}),
  };
  return makeTag('book-part', own, { kwargs: { type: 'bibliography' }, booleans });
}

/**
 * The part that holds a book's list of references at the book's level (#994; interpreter.md, "Book placement"): its tag
 * (referencesPartTag), its title made from the tag's words, then the list, then `held`, the words written after it. The
 * one maker of such a part: book structuring makes it around a list the author wrote, and the bibliography step around
 * a list Enscribe adds (bibliography.js). restructureBookPart gives it its <meta>, as every part.
 *
 * @param {object} list - the `<bibliography>` tag
 * @param {string} words - the list's heading (listHeadingWords)
 * @param {Array} [held] - what follows the list, up to the next part
 * @returns {object} the `<book-part>`
 */
export function referencesPart(list, words, held = []) {
  standsAtBookLevel(list);
  const part = referencesPartTag(words, list);
  // The list that opens the part shows no title of its own: its title is the part's (interpreter.md, "Book placement").
  if (isTitledList(list)) list.content = [];
  takeOwnTitle(part);
  part.content.push(list, ...held);
  return part;
}

/**
 * Where each group of a book goes (interpreter.md, "Region routing by `book-part-type`" and "Book placement"), without
 * changing a node: the groups of groupParts in each region, in order, and the document's `<meta>` left out (the caller
 * sets it first). A part goes by its type (book-regions.js); the part of a book's list goes where its list is written
 * (reply 29-121, (b)): before the first part of the body or the back, the front, a page before chapter one; after it,
 * by the rule of an article's list asked of the part (listStandsInBody: between two body parts, the body; otherwise the
 * back), as a part an author writes with that type does; a list of notes is back matter; what stands before the first
 * part is the front's, the cover's. Without a cover (`cover=false`) it has no page there, so it leads the first part of
 * the first region in the one order of book-regions.js (COVER_OFF_LEAD_REGIONS; #439, #946), right after its title, a part
 * of the type bibliography aside (`lead`, on that group); a book with no such part keeps it in the front (#931). Book
 * structuring builds the book from this, and the Pandoc export writes it (pandoc-export.js, inBookOrder).
 *
 * @param {Array} children - the book's top-level nodes, its settings taken out (takeOutConfiguration)
 * @param {object|null} metaNode - the document's <meta>
 * @param {{ cover?: boolean }} [options]
 * @returns {{ front: Array, body: Array, back: Array }} each region's groups; a group that leads with what stands before
 *   the first part holds those nodes as `lead`
 */
export function bookLayout(children, metaNode, { cover = true } = {}) {
  const groups = groupParts(children, metaNode, { inBook: true, atBookLevel: true });
  const heads = groups.map(headOf);
  const regions = { front: [], body: [], back: [] };
  const frontLoose = [];
  let seenBookPart = false;
  let pastFront = false;   // a part of the body or the back has begun
  for (const [index, group] of groups.entries()) {
    if (group.node === metaNode && metaNode != null) continue;
    if (group.part && !isReferencesPart(group.part)) {
      seenBookPart = true;
      const type = bookPartType(group.part);
      if (BOOK_PART_FRONT_TYPES.has(type)) regions.front.push(group);
      else if (BOOK_PART_BACK_TYPES.has(type)) { pastFront = true; regions.back.push(group); }
      else { pastFront = true; regions.body.push(group); }
    } else if (group.part || group.list) {
      // The part of a book's list stands where the list is written (reply 29-109, Q3; #994; reply 29-121, (b)).
      (!pastFront ? regions.front : listStandsInBody(heads, index, isBackPart) ? regions.body : regions.back).push(group);
    } else if (isBackMatter(group.node)) {
      regions.back.push(group);
    } else if (!seenBookPart) {
      // #404/#406: content BEFORE the first structural part has no preceding part to join, so it belongs to the book's
      // FRONT region (master-document.md §"Content before the first part"). #439: with a cover it renders there; with
      // cover=off it has no landing surface, so it leads a part (below) rather than being dropped.
      (cover ? regions.front : frontLoose).push(group);
    } else {
      // Loose content AFTER a book-part but in none (after a list of notes) — kept in book-body.
      regions.body.push(group);
    }
  }
  if (frontLoose.length > 0) {
    const first = COVER_OFF_LEAD_REGIONS.map((r) => regions[r].find((g) => g.part && !isReferencesPart(g.part))).find(Boolean);
    if (first) first.lead = frontLoose.map(headOf);
    else regions.front.push(...frontLoose);
  }
  return regions;
}

export function bookPartType(node) {
  return node?.kwargs?.type ?? 'other';
}

/**
 * The title rule for a book part (#506; lib/section-kinds.js, ownContentIsTitle): before any body joins it, the part's
 * own content — what follows the pipe, or a phrase the long form encloses — becomes its title element, whatever it holds
 * (formatting, a no-break space). Metadata written in it — a <title>, <subtitle> or <author>, or a whole <meta>, on a line
 * of its own or several to a line (ownContentParts) — is not title text: it stays, and restructureBookPart gathers it into
 * the part's <meta> (a written <title> is the part's title), as for a title tag written after the tag. A part with no own
 * content is left with none: restructureBookPart then takes a title tag written for it, or makes an empty one. A
 * glossary's long form that holds more than that encloses its body, which stays as it is; any other tag's long form that
 * does was read by the gate, which put its text after it (normalize-to-canonical.js, readClosedStructuralTag). It runs
 * once for each book part, in the gathering pass, before any body joins it (#684).
 */
function takeOwnTitle(bookPart) {
  const own = Array.isArray(bookPart.content) ? bookPart.content : [];
  if (!ownContentIsTitle(bookPart)) {
    bookPart.content = own;
    return;
  }
  if (bookPart.form === 'long' && bookPart.paragraphUnwrapped !== true) {
    // Blocks: metadata on lines of its own or several to a line, and beside it a phrase (with any comment) or nothing.
    const { metadata } = ownContentParts(bookPart);
    const words = own.filter((child) => !isWrittenMetadata(child) && !isMetadataLine(child));
    const titled = words.some((n) => !isComment(n) && !(isText(n) && !/\S/.test(n.value)));
    bookPart.content = titled ? [titleFromOwnContent({ ...bookPart, content: words }), ...metadata] : metadata;
    return;
  }
  // One line (the pipe, or a phrase the parser read as one paragraph): the metadata written in it is set aside, and the
  // space that separated it from the rest goes with it (ownContentBesides).
  const written = own.filter(isWrittenMetadata);
  const rest = ownContentBesides(own, written);
  bookPart.content = rest.length > 0 ? [titleFromOwnContent({ ...bookPart, content: rest }), ...written] : written;
}

// ASCII whitespace only. A no-break or ideographic space is title text the author wrote, and stays
// (Ariel's ruling D2); ASCII whitespace at a title's ends is not, as markdown already drops it at
// the ends of a paragraph.
const ASCII_SPACE_START = /^[ \t\n\r\f]+/;
const ASCII_SPACE_END = /[ \t\n\r\f]+$/;
const isText = (node) => node?.type === 'text';
// A comment the author wrote: the one test, in lib/back-matter.js (imported above).

/**
 * What is left of a book part's own content once the metadata written in it is set aside (the
 * fourth review's findings 1 and 4). The ASCII whitespace that separated a set-aside tag from its
 * neighbours goes with it: `<title | T> <author | A>` on one line leaves nothing (so the written
 * title is the title), `Origins <author | A>` leaves "Origins", and two pieces the tag stood between
 * keep one space. ASCII whitespace at the ends is then trimmed, passing over comments, so
 * `Origins <!-- note -->` is titled "Origins". Content written with no metadata and no comment at
 * its ends is returned as it is (the parser has already trimmed its ends).
 *
 * @param {Array} own - the tag's own content
 * @param {Array} written - the metadata tags in it, set aside
 * @returns {Array} new array; text nodes it trims are copied, never changed in place
 */
function ownContentBesides(own, written) {
  const rest = [];
  let setAside = false;
  for (const child of own) {
    if (written.includes(child)) { setAside = true; continue; }
    if (setAside && rest.length > 0) {
      const before = rest[rest.length - 1];
      const spaced = (isText(before) && ASCII_SPACE_END.test(before.value)) ||
        (isText(child) && ASCII_SPACE_START.test(child.value));
      if (isText(before)) rest[rest.length - 1] = { ...before, value: before.value.replace(ASCII_SPACE_END, '') };
      let next = isText(child) ? { ...child, value: child.value.replace(ASCII_SPACE_START, '') } : child;
      if (spaced) {
        const last = rest[rest.length - 1];
        if (isText(last)) rest[rest.length - 1] = { ...last, value: `${last.value} ` };
        else if (isText(next)) next = { ...next, value: ` ${next.value}` };
        else rest.push({ type: 'text', value: ' ' });
      }
      rest.push(next);
    } else {
      rest.push(child);
    }
    setAside = false;
  }
  // The ends, passing over comments.
  const firstIndex = rest.findIndex((n) => !isComment(n));
  if (firstIndex >= 0 && isText(rest[firstIndex])) {
    rest[firstIndex] = { ...rest[firstIndex], value: rest[firstIndex].value.replace(ASCII_SPACE_START, '') };
  }
  const lastIndex = rest.findLastIndex((n) => !isComment(n));
  if (lastIndex >= 0 && isText(rest[lastIndex])) {
    rest[lastIndex] = { ...rest[lastIndex], value: rest[lastIndex].value.replace(ASCII_SPACE_END, '') };
  }
  // Nothing but emptied text and comments is no own content.
  const kept = rest.filter((n) => !(isText(n) && n.value === ''));
  return kept.some((n) => !isComment(n)) ? kept : [];
}

function isBackMatter(node) {
  // #190 split_bib: a chapter-scoped back-matter tag (the assembler stamps a <bibliography> from any
  // named file with the `chapter-scoped` kwarg) is NOT back-matter — it stays inside its
  // book-part so it renders that chapter's content only; an unmarked one routes to back-matter.
  return isEnscribeTag(node) && BACK_MATTER_TAGS.has(node.tagname) && !node.kwargs?.['chapter-scoped'];
}

/**
 * Promote <title>/<subtitle> inside a <meta> node to scope-appropriate
 * names (<book-title>/<book-subtitle> at book level;
 * <book-part-title>/<book-part-subtitle> inside a book-part).
 */
function promoteTitles(metaNode, scope) {
  const titleName = scope === 'book-part' ? 'book-part-title' : 'book-title';
  const subtitleName = scope === 'book-part' ? 'book-part-subtitle' : 'book-subtitle';
  for (const child of metaNode.content ?? []) {
    if (!isEnscribeTag(child)) continue;
    if (child.tagname === 'title') child.tagname = titleName;
    else if (child.tagname === 'subtitle') child.tagname = subtitleName;
  }
}

// The meta-bearing tags this step moves into a book part's <meta> (lib/section-kinds.js, where the title rule reads them);
// exported from here too, where the Pandoc export reads it (#536).
export { isMetaBearing };

/**
 * Predicate: true iff the tag is title-shaped (vs `<author>`). Used to
 * decide insertion position in an existing `<meta>` (titles to the front,
 * authors to the back).
 */
function isTitleish(node) {
  if (!isEnscribeTag(node)) return false;
  return node.tagname === 'title' || node.tagname === 'book-part-title' ||
         node.tagname === 'subtitle' || node.tagname === 'book-part-subtitle';
}

/**
 * Restructure a <book-part>'s content: give it a <meta> child holding the
 * book-part's metadata (title, subtitle, author), with title/subtitle
 * promoted to book-part-scoped names. Its title is the element takeOwnTitle
 * made from its own content; when it had none, a title tag written for the
 * part (`<title>` / `<book-part-title>`, in its <meta> or at the top of its
 * body) is its title; with neither, an EMPTY <book-part-title> is made —
 * the title rule (#506): every book part has a title element, which holds
 * its number.
 *
 * Per book-part.md, book-parts do NOT have nested book-part-front/body/back
 * wrappers; <meta> and body sit directly inside <book-part>.
 *
 * Also restructures any book-part nested in this one's content: a chapter a
 * part holds (#684), or one in a single-file <meta type=book-part> document.
 * The gathering pass made its title before it took its body.
 */
export function restructureBookPart(bookPartNode) {
  const content = Array.isArray(bookPartNode.content) ? bookPartNode.content : [];

  // Find the part's <meta>, if one was written for it.
  let metaNode = findTag(content, 'meta');

  // Every book part always has a title element, so it always gets a <meta>
  // to hold one — except a glossary (alwaysHasTitleElement), in every form,
  // which has a title only when one is written for it, as JATS's <glossary>
  // has `title?` and an article has a title only from its <meta>.
  const titled = alwaysHasTitleElement(bookPartNode);

  if (!metaNode) {
    // No <meta>: synthesize one holding the part's meta-bearing tags (its
    // title, subtitle, authors) in source order, ahead of the body.
    const metaBearing = content.filter(isMetaBearing);
    if (metaBearing.length > 0 || titled) {
      metaNode = makeTag('meta', metaBearing);
      bookPartNode.content = [metaNode, ...content.filter((child) => !isMetaBearing(child))];
    } else {
      bookPartNode.content = content;
    }
  } else {
    // Existing meta. Move any title-shaped or author tags still at top
    // level into it (this is the edited-volume case: `<chapter |
    // Methods>` + `<author | Guest Author>` — the author tag was
    // gathered into a meta by an earlier walk, but the lifted title
    // tag sits at top level after our pre-process).
    const stillContent = [];
    for (const child of content) {
      if (child === metaNode) {
        stillContent.push(child);
        continue;
      }
      if (isMetaBearing(child)) {
        metaNode.content = metaNode.content ?? [];
        if (isTitleish(child)) {
          // Titles to the front of meta (so the rendered HTML reads
          // title-then-author).
          metaNode.content.unshift(child);
        } else {
          // Authors append.
          metaNode.content.push(child);
        }
      } else {
        stillContent.push(child);
      }
    }
    bookPartNode.content = stillContent;
  }

  if (metaNode) {
    // Promote titles inside <meta> to book-part-scoped names.
    if (!Array.isArray(metaNode.content)) metaNode.content = [];
    promoteTitles(metaNode, 'book-part');

    // The title rule: a part that always has a title element, with no title
    // written for it, gets an empty one, which is where its number appears.
    if (titled && !metaNode.content.some((c) => isEnscribeTag(c, 'book-part-title'))) {
      metaNode.content.unshift(makeTag('book-part-title'));
    }
  }

  // Nested book parts: a part's chapters, titled when they were gathered (#684).
  for (const child of bookPartNode.content) {
    if (isBookPartTag(child)) restructureBookPart(child);
  }
}

/**
 * Enscribe book structuring plugin.
 *
 * @returns {(tree: import('mdast').Root, file: import('vfile').VFile) => void}
 */
export function enscribeBookStructuring() {
  return (tree, file) => {
    const children = tree.children ?? [];

    // Document class resolved once upstream (enscribeDocTypeResolve → file.data).
    // metaNode is still needed below for the #176 single-file book-part case + titles.
    const metaNode = findTag(children, 'meta');
    const docType = file?.data?.[ENSCRIBE_DOC_TYPE] ?? 'article';
    if (docType !== 'book' && docType !== 'book-part') {
      return; // article — let enscribeArticleStructuring handle it
    }

    // #578: a settings block is in no region — taken out before anything is gathered (so it is never
    // back matter and does not end the chapter it is written in), and set at root after the wrapper.
    const { configuration, rest } = takeOutConfiguration(children);

    // Handle type=book-part (single-chapter file; multi-file authoring
    // will assemble these in Phase 9). Wrap the content in <book-part>
    // and skip the full book-wrapping.
    if (docType === 'book-part') {
      // Author-settable book-part-type (#176): appendices, prefaces, etc. need
      // it (a single-file appendix requires book-part-type="appendix", #100), so
      // it is not always "chapter". Default to chapter when unset; an unknown
      // value gets a located, non-fatal diagnostic and still renders (mirroring
      // host format-word validation).
      const rawType = metaNode?.kwargs?.['book-part-type'];
      if (rawType != null && !BOOK_PART_TYPES.has(rawType)) {
        file?.message?.(
          `<meta type=book-part>: unknown book-part-type "${rawType}" — expected one of: ${[...BOOK_PART_TYPES].join(', ')}. Rendering anyway.`,
          metaNode,
          'book-structuring:unknown-book-part-type',
        );
      }
      // The same gathering pass as a book's (#684): a chapter written in the file takes the text after it, and keeps a
      // list written in it (#628); a list that ends the file stands after its last chapter, the part's own.
      const bookPart = makeTag('book-part', assembleBookPartContents(rest, metaNode, { inBook: true }));
      // The #176 meta kwarg is read above as `book-part-type` (on <meta>, `type` is the
      // document class); the generated <book-part> wrapper carries the canonical `type`.
      bookPart.kwargs = { type: rawType ?? 'chapter' };
      restructureBookPart(bookPart);
      tree.children = [bookPart, ...configuration];
      return;
    }

    // type=book: assemble into front, body, back regions, by the layout book structuring and the Pandoc export share
    // (bookLayout): each part with what follows its tag (book-part.md L72-80: `<chapter | Origins>`, then the
    // paragraphs that belong inside it, up to the next part), the part of a book's list with what follows the list
    // (#994), each in its region.
    //
    // #439: with a cover (the default), pre-first-part loose content is front-region content that renders on the
    // cover. With `cover=off` there is NO front landing surface on any path (static → redirect stub; live → renderCover
    // never runs), so it would be silently DROPPED. Instead it flows into the first chapter's LEAD, where it renders on
    // a page that always exists and numbers in chapter 1's scope ("Figure 1.1") — the ratified interstitial rule.
    // Because this runs at structuring (before the numbering pass), the numbering walker enters that book-part and
    // stamps the moved nodes with its number (bookPartNumbers, #560). #946: a book with a preface or an appendix but no
    // chapter yet has no chapter 1, so the first part of its front, else of its back, leads with the content
    // (COVER_OFF_LEAD_REGIONS, which the Pandoc export reads too). A book with no part at all keeps it in book-front,
    // where its cover shows it (#931).
    const cover = readConfigBool(file?.data?.[ENSCRIBE_CONFIG] ?? null, 'cover', true);
    const listWords = listHeadingWords(file?.data?.[ENSCRIBE_CONFIG]);
    const layout = bookLayout(rest, metaNode, { cover });
    const build = (group) => {
      const node = buildGroup(group, listWords);
      if (!isBookPartTag(node)) return node;
      // Restructure (synthesize meta if needed, promote titles), then lead with what stands before the first part,
      // right after the part's <meta>, where its title lives.
      restructureBookPart(node);
      if (group.lead) {
        const metaIdx = node.content.findIndex((x) => isEnscribeTag(x, 'meta'));
        node.content.splice(metaIdx + 1, 0, ...group.lead);
      }
      return node;
    };
    // The <meta> goes into book-front first.
    const frontContent = []; // book-meta + front-matter book-parts
    if (metaNode) {
      promoteTitles(metaNode, 'book');
      // Strip the type=book kwarg from the canonical meta — the document
      // type is now expressed structurally by the <book> wrapper.
      // (Preserving it does no harm; the vocab leaves it in place.)
      frontContent.push(metaNode);
    }
    frontContent.push(...layout.front.map(build));
    const bodyContent = layout.body.map(build); // chapter/part/etc. book-parts
    const backContent = layout.back.map(build); // appendix/glossary book-parts, a book's list's part, a list of notes

    // Build region wrappers. Skip empty regions (matches article behavior).
    const regions = [];
    if (frontContent.length > 0) regions.push(makeTag('book-front', frontContent));
    if (bodyContent.length  > 0) regions.push(makeTag('book-body',  bodyContent));
    if (backContent.length  > 0) regions.push(makeTag('book-back',  backContent));

    const book = markMadeFrom(makeTag('book', regions), tree);   // the root's link (ehtml-spelling.md, "The link")
    tree.children = [book, ...configuration];
  };
}
