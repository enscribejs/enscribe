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
import { ENSCRIBE_PLACE_LINKS, ENSCRIBE_PAGE_DIAGRAMS, ENSCRIBE_BOOK_PAGE } from '../core/file-data-keys.js';
import { pageDescription } from '../interpreter/lib/page-description.js';
import { settingAt } from '../interpreter/lib/config-helpers.js';
import { findPageLayout } from '../interpreter/lib/page-layout.js';
import { goesToMargin } from '../interpreter/lib/sidenotes.js';
import { writePage, writeKeepingTree } from '../interpreter/lib/page-writer.js';
import { documentFiles } from '../interpreter/lib/page-files.js';
import { listWorks } from '../interpreter/handlers/cite.js';
import { citeMarkersWithin } from '../interpreter/plugins/bibliography.js';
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
 * applySidenotes copies ≥1 note into the margin, by the one rule (goesToMargin, lib/sidenotes.js): one that is set
 * there (a `sidenote:true` list item), or, when the document sets them all (`note-position=margin`), any note but one
 * that says its own place; whose marker stands where a margin is beside it: not in a table's cell, which this walk
 * does not enter.
 */
export function isMarginBook(numbered, file) {
  const all = settingAt(file, 'note-position') === 'margin';
  const wanted = new Set();
  const marked = [];
  (function walk(node) {
    if (node?.tagname === '__note-list-item' && goesToMargin(node.kwargs ?? {}, all)) wanted.add(node.id);
    if (node?.tagname === '__note-marker') marked.push(node.kwargs.noteId);
    for (const kids of [node?.children, node?.content, node?.minipageResolved]) if (Array.isArray(kids)) for (const kid of kids) walk(kid);
  })(numbered);
  return marked.some((id) => wanted.has(id));
}

// ── The entries a page carries for the works it cites (design-page-from-its-own-tree-1.md, step 3) ─────────────────

/** Every entry of the lists in `nodes`, in order, as the list shows it (listWorks): the elements with a work's key. A
 *  list in a box or a cell shows no work (#521, #1090), so the walk need not enter one. */
function entriesOf(nodes) {
  const entries = [];
  const collect = (node) => {
    if (node?.type !== 'element') return;
    if (node.properties?.dataCslEntryId != null) entries.push(node);
    else for (const child of node.children ?? []) collect(child);
  };
  discover({ children: nodes }, new Map([['__bibliography', (list) => listWorks(list).forEach(collect)]]));
  return entries;
}

// The book's entries, read once for each numbered tree, which every page of the book asks.
const bookEntries = new WeakMap();
function entriesOfTheBook(numbered) {
  if (!bookEntries.has(numbered)) bookEntries.set(numbered, entriesOf([numbered]));
  return bookEntries.get(numbered);
}

/**
 * The entries of the book's lists for the works the words cite and do not list themselves, hidden, for the page that
 * shows the words (book-navigation.md, "What a chapter's page carries"; step 3; #1107). For each citation, the entry it
 * names (its `refs`, aligned with its `keys`), else the work's first entry in the book, with its id: so a citation's
 * preview finds its work on the page, as Quarto's chapter page carries the entries it cites (`display: none`). A work
 * the words' own list holds, and a work no list holds, bring none.
 * @param {object[]} content - the words a page shows (a chapter's, the cover's)
 * @param {object} numbered - the book's numbered tree
 * @returns {string} the hidden list, written, or '' for none
 */
export function citedEntries(content, numbered) {
  const cited = [];
  // The citations the words hold, a box's and a cell's among them: the list step's own walk (bibliography.js).
  for (const marker of content.flatMap(citeMarkersWithin)) {
    const refs = String(marker.kwargs?.refs ?? '').split(',');
    String(marker.kwargs?.keys ?? '').split(',').forEach((key, i) => {
      if (key.trim()) cited.push({ key: key.trim(), ref: refs[i] && refs[i] !== '-' ? refs[i].trim() : null });
    });
  }
  if (cited.length === 0 || !numbered) return '';
  const listed = new Set(entriesOf(content).map((entry) => String(entry.properties.dataCslEntryId)));
  const inTheBook = entriesOfTheBook(numbered);
  const carried = new Map();
  for (const { key, ref } of cited) {
    if (listed.has(key)) continue;
    const entry = (ref && inTheBook.find((e) => e.properties.id === ref && String(e.properties.dataCslEntryId) === key))
      ?? inTheBook.find((e) => String(e.properties.dataCslEntryId) === key);
    if (entry) carried.set(entry.properties.id ?? key, entry);
  }
  if (carried.size === 0) return '';
  return writePage({ type: 'element', tagName: 'div', properties: { className: ['csl-bib-body', 'enscribe-cited-here'], hidden: true }, children: [...carried.values()] });
}

// The one element named `name` among a node's children. The stand-in page a book's part is compiled in holds exactly one
// at each step down to the part, so any other count is a fault of the compiler, said as such, not a document's.
function onlyChild(node, name) {
  const found = (node?.children ?? []).filter((c) => c.type === 'element' && c.tagName === name);
  if (found.length !== 1) throw new Error(`render-chapter: the page a book's part is compiled in holds ${found.length} <${name}> where it holds one`);
  return found[0];
}

/**
 * The tree the compiler writes a page from, for a stand-in book that holds what the page shows: a chapter in its body, or
 * the book's front part (its `<meta>` and the words before its first part) as its front. The compiler gives it through the run's file when asked (ENSCRIBE_WRITTEN_TREE),
 * and nothing reads the page's text back (design-page-from-its-own-tree-1.md, steps 1 and 2). `links`: the book's step
 * for a link to a place on another of its pages, which the compiler writes on the tree (ENSCRIBE_PLACE_LINKS; step 4),
 * given the website's step the run already holds, for a place the book does not hold (null on a book of its own).
 * @param {object} book - the stand-in `<book>`, its body or its front holding what the page shows
 * @param {object} proc - a configured pipeline
 * @param {object} [file] - the run's file
 * @param {((outer: ((place: string) => string|null)|null) => (place: string) => string|null)|null} [links]
 * @returns {{ tree: object, diagrams: string[] }} the page's tree, and the kinds of diagram it draws, which the compiler
 *   records as it writes the page (ENSCRIBE_PAGE_DIAGRAMS; step 5)
 */
function pageTree(book, proc, file, links = null) {
  if (!proc || typeof proc.stringify !== 'function') {
    throw new Error("render-chapter: a book's part needs opts.proc, a configured pipeline (buildEnscribePipeline(options))");
  }
  const run = file ?? new VFile();   // the compiler gives its tree through the run's file
  const outer = run.data[ENSCRIBE_PLACE_LINKS];
  if (links) run.data[ENSCRIBE_PLACE_LINKS] = (f) => links(outer ? outer(f) : null);
  // One page of the book: its frame holds the book's lists, so the compiler writes none (book-navigation.md).
  const wasPage = run.data[ENSCRIBE_BOOK_PAGE];
  run.data[ENSCRIBE_BOOK_PAGE] = true;
  try {
    const { tree } = writeKeepingTree(proc, { type: 'root', children: [book] }, run);
    return { tree, diagrams: run.data[ENSCRIBE_PAGE_DIAGRAMS] ?? [] };
  } finally {
    if (links) { if (outer) run.data[ENSCRIBE_PLACE_LINKS] = outer; else delete run.data[ENSCRIBE_PLACE_LINKS]; }
    if (wasPage === undefined) delete run.data[ENSCRIBE_BOOK_PAGE]; else run.data[ENSCRIBE_BOOK_PAGE] = wasPage;
  }
}

// The book's body, by its place in the tree a page was written from: the page's layout, its main, the book, its body. The
// compiler puts every document in the page's layout (ensurePageLayout; notes/specs/page-columns.md), so a part's render
// nests as deep as the whole book's does, with notes or without.
function bookBodyOf(tree) {
  return onlyChild(bookOf(tree), 'book-body');
}

// The book, by its place in the tree a page was written from: the page's layout, its main, the book.
function bookOf(tree) {
  const layout = findPageLayout(tree ?? {});
  if (!layout) throw new Error("render-chapter: the page a book's part is compiled in holds no layout");
  return onlyChild(onlyChild(layout, 'main'), 'book');
}

// A region of the book the compiler wrote (`book-front`, `book-back`), or null where it wrote none.
const regionOf = (book, name) => (book.children ?? []).find((c) => c.type === 'element' && c.tagName === name) ?? null;

// The files the page's compile put on it for the document (pipeline.md, "Each file is named"), written in their order,
// the styles and the scripts, each with nothing between them, as a live view writes its own: a live book's edit moves a
// view's files, and nothing else, to their places (browser.js, liveBook); '' for none.
function filesForTheDocument(tree) {
  const files = documentFiles(tree);
  const written = (elements) => elements.map(writePage).join('');
  return { styles: written(files.filter((el) => el.tagName !== 'script')), scripts: written(files.filter((el) => el.tagName === 'script')) };
}

/** A page's files when its compile gave it none (a live view drawn with no pipeline). */
export const NO_FILES = Object.freeze({ styles: '', scripts: '' });

/**
 * A page that shows a book's part, with the files its compile put on it for the document (book-navigation.md, "What a
 * chapter's page carries"): their styles before the part (`body`), so it is drawn with them, and their scripts at the
 * page's end, so its words wait for none of them, after the frame's own (`frame`), which wait for none either: a website's
 * page has its scripts in that order (#717; website-shell.js, the shell's scripts and then a page's diagrams').
 * @param {{ styles: string, scripts: string }} files - the files (chapterPage, frontPage)
 * @param {string} body - what the page shows
 * @param {string} [frame] - the frame's scripts, written ('' when the page's host writes its own)
 * @returns {string}
 */
export function withItsFiles(files, body, frame = '') {
  return `${files.styles}${body}${frame}${files.scripts}`;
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
  return chapterPage(bookPartNode, registry, opts).html;
}

/**
 * A chapter's page, from the one compile of it (design-page-from-its-own-tree-1.md, step 2): the chapter, as renderChapter
 * gives it, and the files its compile put on the page for the document (book-navigation.md, "What a chapter's page
 * carries": its theme, strict mode's style, a preview where it holds a note, what starts its diagrams), as the compiler
 * made them, in its order. A page that shows the chapter carries these files (withItsFiles), and chooses none itself;
 * its layout and lists are its frame's, with their files.
 * @param {object} bookPartNode - as renderChapter's
 * @param {Map} registry - as renderChapter's
 * @param {object} opts - as renderChapter's, and `links`: the book's step for a link to a place on another of its pages
 *   (pageTree; step 4), which a page of the book gives and renderChapter, the chapter alone, does not
 * @returns {{ html: string, files: { styles: string, scripts: string }, cited: string, description: string, diagrams: string[] }}
 *   the chapter's `<book-part>` HTML, its page's files, written, the entries it cites that its page carries hidden after
 *   it (citedEntries), its page's description (pageDescription: the first paragraph of what the page shows) and the kinds
 *   of diagram it draws (design-page-from-its-own-tree-1.md, step 5)
 */
export function chapterPage(bookPartNode, registry, opts = {}) {
  const { proc, file, numbered, within = null, links = null } = opts;

  // A page shows one book part (#684; book-navigation.md, "A part's page"): a part's page shows its heading and its own
  // text, and leaves out the chapters it holds, each of which has a page of its own.
  const ownContent = (Array.isArray(bookPartNode.content) ? bookPartNode.content : []).filter((c) => !isEnscribeTag(c, 'book-part'));
  const part = { ...bookPartNode, content: numbered ? withItsNotes(ownContent, numbered) : ownContent };
  // A chapter a part holds stands one level deeper in the book: it is rendered inside a shell of its part (the part
  // with this chapter alone in it), and taken out of it below.
  const placed = within ? { ...within, content: [part] } : part;

  // The chapter is taken from the tree the compiler wrote the page from, by its place (the book's body, the chapter, and
  // in a part the chapter in it), and written with the compiler's own writer: nothing reads the page's text back
  // (design-page-from-its-own-tree-1.md, step 1).
  const { tree, diagrams } = pageTree(makeTag('book', [makeTag('book-body', [placed])]), proc, file, links);
  const outer = onlyChild(bookBodyOf(tree), 'book-part');
  const shown = within ? onlyChild(outer, 'book-part') : outer;
  return { html: writePage(shown), files: filesForTheDocument(tree), cited: citedEntries(part.content, numbered), description: pageDescription(shown), diagrams };
}

/**
 * The cover's page, from the one compile of the book's front part (#404; design-page-from-its-own-tree-1.md, step 6), as
 * chapterPage is a chapter's: the book's `<meta>` and the words it writes before its first part, compiled as the book's
 * front, as the book built as one page compiles them. The compiler writes the book's front (`<book-front>`: the book's
 * title block, then the words) and, of the `<meta>`, the book's back (`<book-back>`: its licence), each taken from its
 * place in the tree, and the files it put on the page for the document. A book that writes no words there gives the files
 * of a page with none, so its theme reaches the cover too (book-navigation.md, "What a chapter's page carries").
 * @param {object[]} nodes - the book's front part but its parts: its `<meta>` and the words before the first part
 *   (publish-pages.js, collectFront), with their notes
 * @param {{ proc: object, file?: object, numbered?: object }} run - the pipeline, the run's file and the numbered tree, as
 *   chapterPage's
 * @returns {{ front: string, back: string, files: { styles: string, scripts: string }, cited: string, description: string, diagrams: string[] }}
 *   the book's front and its back, written ('' where the compile wrote none), the page's files, written, the entries the
 *   words cite that the page carries hidden after them (citedEntries), and, as chapterPage's, the words' description and
 *   the kinds of diagram they draw
 */
export function frontPage(nodes, { proc, file, numbered = null, links = null }) {
  // A book with no front part (no <meta>, no words before its first part) has no front region to compile.
  const { tree, diagrams } = pageTree(makeTag('book', nodes.length > 0 ? [makeTag('book-front', nodes)] : []), proc, file, links);
  const book = bookOf(tree);
  const front = regionOf(book, 'book-front');
  const back = regionOf(book, 'book-back');
  return { front: front ? writePage(front) : '', back: back ? writePage(back) : '', files: filesForTheDocument(tree), cited: citedEntries(nodes, numbered), description: pageDescription(front), diagrams };
}
