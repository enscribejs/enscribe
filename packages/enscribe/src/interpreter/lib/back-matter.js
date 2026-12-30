// Single source of truth for the tags that belong in a document's back-matter
// region (<article-back> / <book-back>).
//
// Shared by article-structuring.js and book-structuring.js, which each keep a
// trivial local isBackMatter() predicate over this set (the membership is the
// shared fact; the predicate is one line per plugin). The two used to hand-list
// identical sets (BACK_MATTER_TAGS / BOOK_BACK_TAGS) — add a back-matter tag to
// one and articles vs books would route it differently.
//
// <data> is deliberately NOT here: it is a root-level sibling of <article> /
// <book> (a citation registry processed by the library-load plugin), not
// document content rendered inside a back region.
//
// <config> is not here either (#578): it is in no region. It holds options that
// never render, which config discovery has already read into the run's settings
// (file.data, where every later reader looks), so both sorters take every
// root-level configuration tag out of the children FIRST (takeOutConfiguration,
// below) and set it at root after the document element. Taken out first, it ends
// nothing: a book chapter it is written inside goes on past it, as an article's
// section does (interpreter.md §3.3, "Region classification").
import { findTag } from './ast-helpers.js';
import { makeTag, isEnscribeTag } from '../../core/tag.js';
import { APPARATUS_TAGS } from './apparatus-allowlists.js';
import { tagnamesInCategory } from './vocab-categories.js';
import { isFrameable } from '../../core/frameable-elements.js';
import { isTitledList } from './section-kinds.js';

export const BACK_MATTER_TAGS = new Set(['bibliography', 'note-list']);

/** A comment the author wrote (`<!-- … -->`): no part of what the page shows. */
export const isComment = (node) => node?.type === 'html' && /^\s*<!--/.test(node.value ?? '');

/**
 * Whether a node ends a part at a book's own level (interpreter.md, "Body absorption", "Book placement"): a list of
 * notes, or a titled list of references the main file writes, which opens a part of its own (#994). A list with no title
 * is a block the part before it holds (reply 39-90), and a list written in a part's own file (`_srcFile`, assemble.js)
 * stands in that part. Book structuring's grouping and the assembler's splice ask the same.
 */
export const endsABookPart = (node) => isEnscribeTag(node) && BACK_MATTER_TAGS.has(node.tagname)
  && (node.tagname !== 'bibliography' || (isTitledList(node) && node._srcFile == null));

/**
 * A part of the type `bibliography`: the part that holds a book's list of references at the book's level, and the words
 * written after it (#994; interpreter.md, "Book placement"). It is the book's list's own, so where a list's part is asked
 * (bibliography.js) it counts as no part, and where a book's chapters are asked (book-scaffold.js) as no chapter.
 */
export const isReferencesPart = (node) => isEnscribeTag(node, 'book-part') && node.kwargs?.type === 'bibliography';

/**
 * Visit every list of references (`<bibliography>`) in `nodes`, in document order, not inside a box (a figure, an
 * aside, a minipage): what stands in a box is an example, as its headings are (#521). `visit(parent, index, path)` gets
 * the array that holds the list, its place there, and the nodes it stands inside, outermost first. The one walk that
 * finds lists: enscribeBibliography fills what it finds, and book structuring asks it whether a book's parts hold a
 * list (interpreter.md, "The list that closes a book"), so the two cannot disagree.
 *
 * @param {Array} nodes
 * @param {(parent: Array, index: number, path: object[]) => void} visit
 */
export function eachList(nodes, visit, path = []) {
  for (const [index, child] of nodes.entries()) {
    if (!child || typeof child !== 'object') continue;
    if (isEnscribeTag(child, 'bibliography')) {
      visit(nodes, index, path);
      // A titled list holds what follows its works (interpreter.md §3.12, "A titled list"): a list there is found too.
      if (Array.isArray(child.content)) eachList(child.content, visit, [...path, child]);
      continue;
    }
    if (isFrameable(child.tagname)) continue;
    for (const held of [child.content, child.children]) if (Array.isArray(held)) eachList(held, visit, [...path, child]);
  }
}

/**
 * Whether the page shows something after `siblings[index]`, before a node at which `endsAt` says the sequence ends for
 * this question (the back matter's start) or its end. What the page never shows does not count: a comment, an
 * apparatus tag (APPARATUS_TAGS: <meta>, <config>, <data>, <library>) and back matter itself (another list, a list of
 * notes). An article's list asks it (listStandsInBody, below), and so does the list that closes a book of one file
 * (book-structuring.js, reply 29-112, (b)).
 *
 * @param {Array} siblings - a sequence of nodes
 * @param {number} index - the place of the node asked about
 * @param {(node: object) => boolean} [endsAt] - whether the sequence ends, for this question, at a node
 */
export function showsSomethingAfter(siblings, index, endsAt = () => false) {
  for (const node of siblings.slice(index + 1)) {
    if (endsAt(node)) return false;
    if (isComment(node) || (node?.type === 'text' && !String(node.value ?? '').trim())) continue;
    if (isEnscribeTag(node) && (APPARATUS_TAGS.has(node.tagname) || BACK_MATTER_TAGS.has(node.tagname))) continue;
    return true;
  }
  return false;
}

/**
 * Where an article's list of references stands (#521; interpreter.md, enscribeBibliography, "Placement"; Ariel,
 * 2026-12-24: "if they choose it, that's where it goes"): in the body when it stands before the back matter begins and
 * something the body shows follows it (showsSomethingAfter); otherwise it is back matter, as it always was. The back
 * matter begins at `startsBack(node)` (an appendix). Every reader of an article's list asks here, and so does the part
 * that holds a book's list at the book's level (book-structuring.js, bookLayout; #994); a list in a book's part stands
 * in that part.
 *
 * @param {Array} siblings - the article's sequence of nodes
 * @param {number} index - the list's place in it
 * @param {(node: object) => boolean} [startsBack] - whether a node begins the back matter
 */
export function listStandsInBody(siblings, index, startsBack = () => false) {
  // After the back matter has begun (an appendix before it), the list is back matter, in its place there.
  if (siblings.slice(0, index).some(startsBack)) return false;
  return showsSomethingAfter(siblings, index, startsBack);
}

// The configuration tags, from the vocabulary's `configuration` category (#251: today exactly {config}).
const CONFIGURATION_TAGS = new Set(tagnamesInCategory('configuration'));

/**
 * #578: split a document's root children into its configuration tags and the rest, each in
 * document order. Both sorters call it before they partition, and set `configuration` at root
 * after the document element.
 * @returns {{ configuration: Array, rest: Array }}
 */
export function takeOutConfiguration(children) {
  const configuration = [];
  const rest = [];
  for (const node of children ?? []) {
    (isEnscribeTag(node) && CONFIGURATION_TAGS.has(node.tagname) ? configuration : rest).push(node);
  }
  return { configuration, rest };
}

/**
 * Find — or create — the document's back-matter region: <article-back> for an
 * article, <book-back> for a book. A document has exactly one root, so order is
 * moot; returns null if the tree has neither root.
 *
 * #264: consolidated from the equivalent copies that lived in note-placement.js
 * and bibliography.js. <article>/<book> are root children and <…-back> is a direct
 * child of their content, so the shallow `findTag` is correct for both — making
 * this the single home is output-neutral (proven by the empty fixture diff).
 */
export function findOrCreateBackMatter(treeChildren) {
  const article = findTag(treeChildren, 'article');
  if (article) {
    let back = findTag(article.content ?? [], 'article-back');
    if (!back) { back = makeTag('article-back'); (article.content ??= []).push(back); }
    return back;
  }
  const book = findTag(treeChildren, 'book');
  if (book) {
    let back = findTag(book.content ?? [], 'book-back');
    if (!back) { back = makeTag('book-back'); (book.content ??= []).push(back); }
    return back;
  }
  return null;
}
