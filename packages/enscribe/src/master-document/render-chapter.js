// Per-chapter render entry (lazy live book rendering, L1 — #204).
//
// Renders a single <book-part> (chapter) to its HTML content fragment — byte-
// identical to that chapter's fragment within the full-book render, but for the notes
// the book lists outside the chapter, which the page adds (below). This is the
// engine half of lazy book rendering: the GLOBAL pass (proc.runSync) is cheap —
// it numbers every target and resolves every cross-reference WITHOUT rendering —
// and the expensive RENDER (mdast -> hast -> HTML; images, diagrams, tables, code)
// is bound here to one chapter, run only when that chapter is viewed (L2).
//
// WHY IT IS BYTE-IDENTICAL (the gate, confirmed): proc.runSync bakes every cross-
// chapter concern (cross-reference text "figure 1.1", per-chapter numbering, per-chapter notes)
// into the tree. A <book-part> subtree taken from that tree is therefore self-
// contained; stringify-ing it is a pure projection of an already-resolved subtree.
// The only depth-sensitive detail is rehype-format's indentation, so the subtree is
// wrapped at its in-context nesting depth (book > book-body > book-part) before
// stringify — the book-part content is region-independent, so a fixed book-body
// wrapper reproduces the in-context indentation for any chapter.
//
// The `registry` (harvestXrefRegistry's output) is threaded for the L3 cross-
// chapter preview overlay: a cross-chapter <xref> whose rich target was never
// rendered falls back to the registry's number+title. The rendered fragment itself
// does NOT need it under L1 (the cross-reference's number is already baked from the global pass)
// — it is plumbed here so L2/L3 have it at the per-chapter boundary.

import { makeTag, isEnscribeTag } from '../core/tag.js';
import { discover } from '../core/walkers/discover.js';
import { ENSCRIBE_CONFIG, ENSCRIBE_WRITTEN_TREE } from '../core/file-data-keys.js';
import { findPageLayout } from '../interpreter/lib/page-layout.js';
import { writePage } from '../interpreter/lib/page-writer.js';
import { VFile } from 'vfile';

// ── #467 / #773: the notes of a page ──────────────────────────────────────────────────────
//
// A book lists some of a chapter's notes outside the chapter: those set in the margin (#333), and with
// note-scope=document or section the others too. A page of this chapter alone does not have that list, so the
// entries of the notes it marks are added to its own (withItsNotes): no note is hidden (notes/specs/sidenotes.md),
// and applySidenotes, inside proc.stringify, finds there what it copies into the margin. It is display only: the
// book's own lists, and so eHTML and JATS, are untouched.
//
// The layout wrapper (Problem B): the compiler puts every document in the page's layout, a div and a
// <main> around the whole <book> (ensurePageLayout), with notes or without. renderChapter runs the
// compiler per chapter, so each chapter's book-parts nest as deep as the full render's, and the
// interior indents the same (notes/specs/page-columns.md).

/**
 * The content of a page (a chapter's, or the cover's) with every note it marks: those the book lists elsewhere join
 * the list that stands in this content, in the order of their numbers; where there is none, they make one at its end.
 *
 * @param {object[]} content - the nodes the page shows; returned as they are when they lack no note
 * @param {object} numbered - the full numbered tree (proc.runSync output)
 * @returns {object[]}
 */
export function withItsNotes(content, numbered) {
  const lacking = new Set();
  discover({ children: content }, new Map([['__note-marker', (n) => lacking.add(n.kwargs.noteId)]]));
  discover({ children: content }, new Map([['__note-list-item', (n) => lacking.delete(n.id)]]));
  if (lacking.size === 0) return content;
  let elsewhere = null;
  discover(numbered, new Map([['__note-list', (list) => {
    const items = list.content.filter((item) => lacking.has(item.id));
    if (items.length > 0) elsewhere = { ...list, content: items };
  }]]));
  if (!elsewhere) return content;
  const own = content.find((n) => isEnscribeTag(n, '__note-list'));
  if (!own) return [...content, elsewhere];
  const items = [...own.content, ...elsewhere.content].sort((a, b) => a.kwargs.number - b.kwargs.number);
  return content.map((n) => (n === own ? { ...own, content: items } : n));
}

/**
 * Does the FULL render mark this document's layout `.enscribe-layout--margin` (its right margin the notes')? The
 * layout itself it always writes (ensurePageLayout). True exactly when
 * applySidenotes copies ≥1 note into the margin: one that is set there (a `sidenote:true` list item), or any note
 * when the document sets them all (`note-position=margin`), whose marker stands where a margin is beside it: not
 * in a table's cell, which this walk does not enter.
 */
export function isMarginBook(numbered, file) {
  const all = file?.data?.[ENSCRIBE_CONFIG]?.get?.('note-position') === 'margin';
  const wanted = new Set();
  const marked = [];
  (function walk(node) {
    if (node?.tagname === '__note-list-item' && (all || node.kwargs?.sidenote)) wanted.add(node.id);
    if (node?.tagname === '__note-marker') marked.push(node.kwargs.noteId);
    for (const kids of [node?.children, node?.content, node?.minipageResolved]) if (Array.isArray(kids)) for (const kid of kids) walk(kid);
  })(numbered);
  return marked.some((id) => wanted.has(id));
}

// The one element named `name` among a node's children. The stand-in page a chapter is compiled in holds exactly one at
// each step down to the chapter, so any other count is a fault of the compiler, said as such, not a document's.
function onlyChild(node, name) {
  const found = (node?.children ?? []).filter((c) => c.type === 'element' && c.tagName === name);
  if (found.length !== 1) throw new Error(`renderChapter: the chapter's page holds ${found.length} <${name}> where it holds one`);
  return found[0];
}

/**
 * Render one chapter (a <book-part> from the numbered runSync tree) to its HTML
 * content fragment: the in-context full-render fragment, with the notes the book lists elsewhere.
 * The part of a book's list of references (#764, #994) is a part, and renders the same way.
 *
 * @param {object} bookPartNode - a `<book-part>` node from the numbered tree
 * @param {Map} registry - the harvested cross-reference registry (L3 plumbing; not needed
 *   for cross-reference text under L1, where cross-references are baked by the global pass)
 * @param {object} opts
 * @param {object} opts.proc - a configured pipeline (buildEnscribePipeline(options));
 *   its stringify MUST use the SAME options as the full render for byte-identity
 * @param {object} [opts.file] - the VFile threading compiler config (loadedSources,
 *   <config>, …); pass the same one used for the full render
 * @param {object} [opts.numbered] - the full numbered tree (proc.runSync output). Needed only
 *   for the chapter's notes (#467, #773): it carries the lists that stand outside the chapter and the
 *   note-position config. Omit it and the chapter lacks the notes the book lists elsewhere.
 * @param {object|null} [opts.within] - the part (`<part>`) that holds this chapter, from the book's list of pages
 *   (book-scaffold.js, collectBookParts, `within`), or null: the chapter is rendered at its depth inside it (#684)
 * @returns {string} the chapter's `<book-part>` HTML fragment, written from its place in the tree the compiler wrote
 */
export function renderChapter(bookPartNode, registry, opts = {}) {
  const { proc, file, numbered, within = null } = opts;
  if (!proc || typeof proc.stringify !== 'function') {
    throw new Error('renderChapter: opts.proc must be a configured pipeline (buildEnscribePipeline(options))');
  }

  // A page shows one book part (#684; book-navigation.md, "A part's page"): a part's page shows its heading and its own
  // text, and leaves out the chapters it holds, each of which has a page of its own.
  const ownContent = (Array.isArray(bookPartNode.content) ? bookPartNode.content : []).filter((c) => !isEnscribeTag(c, 'book-part'));
  const part = { ...bookPartNode, content: numbered ? withItsNotes(ownContent, numbered) : ownContent };
  // A chapter a part holds stands one level deeper in the book: it is rendered inside a shell of its part (the part
  // with this chapter alone in it), and taken out of it below.
  const placed = within ? { ...within, content: [part] } : part;

  // The compiler puts every document in the page's layout (ensurePageLayout; notes/specs/page-columns.md), so a
  // chapter's render nests its book-parts as deep as the whole book's does, with notes or without. The chapter is taken
  // from the tree the compiler wrote the page from, by its place (the page's layout, its main, the book, its body, the
  // chapter, and in a part the chapter in it), and written with the compiler's own writer: nothing reads the page's
  // text back (design-page-from-its-own-tree-1.md, step 1).
  const book = makeTag('book', [makeTag('book-body', [placed])]);
  const run = file ?? new VFile();   // the compiler gives its tree through the run's file
  const asked = {};
  run.data[ENSCRIBE_WRITTEN_TREE] = asked;
  try {
    proc.stringify({ type: 'root', children: [book] }, run);
  } finally {
    delete run.data[ENSCRIBE_WRITTEN_TREE];
  }
  const layout = findPageLayout(asked.tree ?? {});
  if (!layout) throw new Error("renderChapter: the chapter's page holds no layout");
  const outer = onlyChild(onlyChild(onlyChild(onlyChild(layout, 'main'), 'book'), 'book-body'), 'book-part');
  return writePage(within ? onlyChild(outer, 'book-part') : outer);
}
