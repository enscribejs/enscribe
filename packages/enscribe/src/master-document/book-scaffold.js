// Book reading-model scaffolding (shared book-structure layer).
//
// The neutral, target-agnostic half of building a book's reading model off a
// numbered mdast tree (proc.runSync output): which nodes are the book / the
// chapters, each chapter's roster number, title, sub-sections, a deterministic
// slug STEM, and each heading's address (which the pipeline computed, #643).
//
// It is book STRUCTURE, not a publishing concern, so both consumers depend on it
// rather than one owning it: the static separate-pages publisher (P1, #205,
// publish-pages.js) and the live app-shell book render (L2, #208, live-book.js).
// The dependency points INTO here from each consumer — the publisher does not own
// the scaffolding the live path borrows. (L3 cross-chapter preview will reach for
// the same model.)
//
// TARGET PROJECTION stays in the consumer. The shared output is the neutral STEM
// (`counting-elephants` — the title slug, number-free) plus the ids both paths MUST share for content
// parity (renderChapter emits a chapter's book-part + sub-section ids into its fragment,
// so divergent ids = divergent content). P1 projects the stem to a page URL
// (`counting-elephants.html`); the live path projects it to a hash route
// (`#counting-elephants`). The `.html`-vs-`#` difference is legitimate
// per-target formatting, not drift — so it lives in each consumer, never here.
//
// It also holds the one shared piece of COVER content (#209): the book-title hero + lede.
// The static cover (P1 `pages/index.html`) and the live cover view render the SAME body —
// so the previewed cover IS the published cover — each wrapping it in its own rail + layout
// (page-URL hrefs vs hash routes). The `.html`-vs-`#` discipline again: shared body here,
// the wrapper in each consumer.

import { isEnscribeTag } from '../interpreter/lib/ast-helpers.js';
import { chapterListDepth, readTocConfig } from '../interpreter/lib/toc.js';
import { slugifyPage, titleName, uniqueId } from '../interpreter/lib/slugs.js';
import { addressOf, findTitleNode, isSectionTagname, titleTextOf } from '../interpreter/lib/section-kinds.js';
import { plainWords } from '../interpreter/lib/plain-words.js';
import { readConfigBool } from '../interpreter/lib/config-helpers.js';
import { bookPartType } from '../interpreter/plugins/book-structuring.js';
import { BOOK_REGIONS, bookPartsInOrder } from '../interpreter/lib/book-regions.js';
import { isReferencesPart } from '../interpreter/lib/back-matter.js';
import { escapeHtml } from '../core/escape-html.js';
import { ENSCRIBE_CONFIG, ENSCRIBE_LINKED_PLACES, ENSCRIBE_LISTED_ADDRESSES } from '../core/file-data-keys.js';
import { KNOWN_THEMES } from '../interpreter/assets/theme-css.js';
import { nameWhereNeeded, UNTITLED } from '../core/name-where-needed.js';

/** A section's / book-part's number, or '' when it has none. The numbering pass stamps the
 *  number on the TITLE node and nowhere else (numbering.js stampSection, #497), so it is read
 *  there — the same node the render and the JATS exporter read. */
const numberOf = (node) => findTitleNode(node)?.computedSectionNumber ?? '';

/** Sub-sections (and deeper) directly under a book-part, for the on-this-page rail. */
function collectSections(node) {
  const out = [];
  for (const c of (Array.isArray(node.content) ? node.content : [])) {
    if (isEnscribeTag(c) && isSectionTagname(c.tagname)) {
      out.push({ node: c, number: numberOf(c), clean: titleTextOf(c), id: addressOf(c), ownFile: c._ownFile ?? null, children: collectSections(c) });
    }
  }
  return out;
}

/** Find the `<book>` element in a numbered tree. */
export function findBook(tree) {
  for (const c of (tree?.children ?? [])) if (isEnscribeTag(c, 'book')) return c;
  return null;
}

/** The book's name where a name is needed (title.md, "Names where they are needed"): its title, else its main file's
 *  name. The link back to its cover and the cover's entry in its order of pages take it; its cover shows `bookTitleOf`
 *  alone (rule 1). Every surface asks this one place, built and live. */
export const bookNameOf = (bookTitle, bookFile) => nameWhereNeeded({ title: bookTitle, file: bookFile, fixed: UNTITLED });

/** The book's title (from `<meta><book-title>`), for its cover, its chapter list's link to the cover, the cover's entry
 *  in its reading order (the first chapter's "previous" link) and its pages' tabs; '' when the book has none, which then
 *  shows none (book-navigation.md, "A book with no title"). */
export function bookTitleOf(bookEl) {
  for (const region of (bookEl.content ?? [])) {
    for (const c of (Array.isArray(region.content) ? region.content : [])) {
      if (isEnscribeTag(c, 'meta')) {
        for (const g of (Array.isArray(c.content) ? c.content : [])) {
          if (isEnscribeTag(g, 'book-title')) return plainWords(g);
        }
      }
    }
  }
  return '';
}

/** Collect book-parts in reading order (front → body → back) with their region,
 *  roster number, title, and sub-sections. Read off the numbered mdast — no recompile.
 *  `src` is the file the part is written in, null for the master's own (assemble.js `_srcFile`).
 *  `id` is the heading's address (#643). `stem` starts null: assignSlugStems fills it.
 *  A part comes before the chapters it holds, each of which names the part's entry as `within` (null for one a region
 *  holds): the one walk of book-regions.js (bookPartsInOrder, #684), which the HTML side's list takes too.
 *  A book's list of references at the book's level stands in a part of its own, of the type bibliography (#764, #994;
 *  book-navigation.md "Pagination"), which is collected as every part is. */
export function collectBookParts(bookEl) {
  const entryOf = new Map();
  const isRegion = (node) => isEnscribeTag(node) && node.tagname in BOOK_REGIONS;
  // A region holds its book parts; a book part, the chapters it holds.
  const partsIn = (node) => (Array.isArray(node.content) ? node.content : []).filter((c) => isEnscribeTag(c, 'book-part'));
  return bookPartsInOrder(bookEl.content ?? [], {
    regionOf: (region) => (isRegion(region) ? BOOK_REGIONS[region.tagname] : null),
    partsIn,
  }).map(({ node, region, within }) => {
    const entry = {
      node,
      region,
      number: numberOf(node),
      clean: titleTextOf(node),
      src: node._srcFile ?? null,
      ownFile: node._ownFile ?? null,   // the file it is kept in as its own, which names it where needed (toc.js, entryLabel)
      id: addressOf(node),
      stem: null,
      sections: collectSections(node),
      within: within ? entryOf.get(within) : null,
    };
    entryOf.set(node, entry);
    return entry;
  });
}

/** The cover page's stem — the book's landing page (`index.html` on the static paths). Reserved:
 *  assignSlugStems never leaves a chapter on it. (Not live-book.js's COVER_STEM, the live router's
 *  key for the cover view.) */
export const COVER_PAGE_STEM = 'index';

/** Assign each chapter a deterministic, collision-deduped slug STEM from its TITLE —
 *  `counting-elephants`, `field-data-sheets`, `about-this-book`. An untitled chapter's stem is its
 *  authored id (`#ch:start` → `ch-start`), or with no id its book-part type (`chapter`, `chapter-2`,
 *  `appendix`, `preface`) — RQ-BOOK-M8, #506: an author who wants a stable address gives the chapter
 *  an id or a title. The stem is
 *  **decoupled from chapter numbering** (#246/core): a chapter's URL must be stable whether or not
 *  section numbering is on, so the roster number is NOT part of the slug (it is a display concern — the
 *  rail/label render it). The NEUTRAL stem: P1 appends `.html` for a page URL, the live path prepends
 *  `#` for a hash route.
 *
 *  `kept` holds the stems given before. A book that is being edited passes the same map to each build, so a
 *  chapter keeps its address while its title changes (#718). A chapter is known there by its file, and by which
 *  of that file's chapters it is. `cover`: the cover's stem, which no chapter takes either: `index`, or for a website's
 *  book written in a file of its own the file's (`thesis`, whose cover is `thesis.html`; spec-internal-links.md, "Output
 *  URLs"). */
export function assignSlugStems(parts, kept = new Map(), cover = COVER_PAGE_STEM) {
  const used = new Set(kept.values());
  const inFile = new Map();
  let lists = 0;
  // The part of a book's list (of the type bibliography, #994) is counted on its own (`references1 `, `references2 `),
  // so a list added or taken away changes no chapter's key in `kept`; it is written in no chapter's file, so
  // fileOfChapter gives null for it, as for the main file's own.
  const ofList = (p) => isReferencesPart(p.node);
  const keyOf = new Map(parts.map((p) => {
    if (ofList(p)) return [p, `references${++lists} `];
    inFile.set(p.src, (inFile.get(p.src) ?? 0) + 1);
    return [p, `${inFile.get(p.src)} ${p.src ?? ''}`];
  }));
  const authoredId = (p) => p.node.id;
  // The first of a chapter's title, its id and its type that gives a name (reply 39-80; render-quality.md RQ-BOOK-M8):
  // a title or an id with no letter and no digit (`—`, `#_`) gives none, as a heading with none is named by what it is.
  const names = (words) => Boolean(words) && slugifyPage(words) !== '';
  const titled = (p) => names(p.clean);
  const idNames = (p) => names(authoredId(p));
  const nameOf = (p) => (titled(p) ? p.clean : idNames(p) ? authoredId(p) : bookPartType(p.node));
  // Titled chapters are named first, then untitled ones with an id, then untitled ones named from
  // their type: a titled chapter's address never depends on its untitled siblings, and an id names
  // its chapter before a type can take that name (`<chapter #chapter />` is `chapter.html`). The parts of the
  // lists of references are named after every chapter, by the same order, so a list never takes a chapter's address
  // (a chapter titled "References" keeps `references.html`; #764).
  const byName = (units) => [
    ...units.filter((q) => titled(q)),
    ...units.filter((q) => !titled(q) && idNames(q)),
    ...units.filter((q) => !titled(q) && !idNames(q)),
  ];
  const order = [...byName(parts.filter((q) => !ofList(q))), ...byName(parts.filter(ofList))];
  // A name made from a title is cut to its length (titleName, #1054), and the part keeps the whole one for the run to say
  // (sayCutNames); a name from an id or a type is the author's, whole.
  const nameMadeOf = (p) => {
    if (!titled(p)) return slugifyPage(nameOf(p));
    const { name, whole } = titleName(p.clean);
    if (whole) p.nameCutFrom = whole;
    return name;
  };
  for (const p of order) p.stem = kept.get(keyOf.get(p)) ?? uniqueId(nameMadeOf(p) || 'section', used);
  // `index` is the cover's page (COVER_PAGE_STEM), and so is `cover`. A chapter whose name came out as the cover's — from
  // its title, its id or its type — would be overwritten by the cover and lost (#506), so it alone moves, last, to the
  // next free name; every other chapter keeps the name it was given above.
  for (const p of order) if (p.stem === COVER_PAGE_STEM || p.stem === cover) p.stem = uniqueId(p.stem, used);
  for (const p of parts) kept.set(keyOf.get(p), p.stem);
}

/**
 * The run says each chapter's name that a long title gave, once, with the name it wrote (#1054; website.md, "How long a
 * name made from a title may be"): `.html` after it for a book cut into pages, nothing for the live book's routes.
 * @param {object[]} parts - the book's parts, after assignSlugStems
 * @param {import('vfile').VFile} file
 * @param {string} [suffix]
 */
export function sayCutNames(parts, file, suffix = '') {
  for (const p of parts) {
    if (!p.nameCutFrom) continue;
    const letters = [...p.clean];
    const words = letters.length > 40 ? `${letters.slice(0, 40).join('')}…` : p.clean;
    // A titled chapter is named from its title, whatever id it has (RQ-BOOK-M8): a shorter title gives another name.
    file?.message?.(`"${words}" is too long for a name: its page is named "${p.stem}${suffix}". To choose another `
      + 'name, shorten the title.', p.node, 'page-name:cut');
  }
}

/** The file the chapter at this address is written in, by the map assignSlugStems keeps; null for the main file's own. */
export function fileOfChapter(kept, stem) {
  for (const [key, address] of kept) if (address === stem) return key.slice(key.indexOf(' ') + 1) || null;
  return null;
}

/**
 * With `<config heading-links=false />`, a heading has an id only where a list or a link the author wrote names it
 * (toc-and-numbering.md, "The sign that shows it"). The lists of a book cut into pages stand outside the chapter that is rendered, so the render is
 * told which headings they name: every chapter (the chapter list, and the page's own script, know it by its id), and
 * each section that "On this page", a deeper chapter list or the contents on the cover shows, and each place a link the
 * author wrote names, in any chapter (#915).
 */
export function tellListedAddresses(file, parts, bookNav) {
  const config = file?.data?.[ENSCRIBE_CONFIG];
  if (readConfigBool(config, 'heading-links', true)) return;
  const contents = readTocConfig(config ?? null);
  const depth = Math.max(
    bookNav.onThisPage && !bookNav.combined ? Infinity : 0,
    chapterListDepth(bookNav) - 1,
    contents ? contents.depth - 1 : 0,
  );
  // What the website's builder gave the page (the places other pages' links name on it, compose-site.js; #915), and the
  // book's own lists.
  const listed = new Set(file.data[ENSCRIBE_LISTED_ADDRESSES] ?? []);
  const add = (sections, level) => { for (const s of level <= depth ? sections : []) { listed.add(s.id); add(s.children, level + 1); } };
  for (const p of parts) { listed.add(p.id); add(p.sections, 1); }
  // A link the author wrote in any part of the book names its place too (#915), as the address pass found it.
  for (const place of file.data[ENSCRIBE_LINKED_PLACES]?.get(null) ?? []) listed.add(place);
  file.data[ENSCRIBE_LISTED_ADDRESSES] = listed;
}

// ─── Shared cover content (#209) ──────────────────────────────────────────────
// The one presentation fragment both render targets share. Kept as a raw string (not a
// hast builder) so P1's committed cover golden stays byte-identical to the existing form.

// escapeHtml is the shared element-text escaper from core/escape-html.js (#254);
// re-exported here so publish-pages.js keeps importing it from book-scaffold.
export { escapeHtml };

/** The book cover's `<main>` body: the book-title hero + the "select a chapter" lede.
 *  Rendered verbatim by P1's static cover (`pages/index.html`) and the live cover view, so
 *  the published cover and the previewed cover are the same artifact. Each consumer wraps
 *  this in its own `<main class="enscribe-body">` + rail + layout. A book with no part yet
 *  says so in place of the lede (#931). */
export function coverBodyHtml(bookTitle, contentsHtml = '', frontHtml = '', { chapters = true, listed = true } = {}) {
  // #404/#406: `frontHtml` is the rendered pre-first-part front-region content — it renders on the
  // cover (the front region's landing page) after the lede, before the contents. '' (the default)
  // keeps the cover byte-identical for a book with no pre-first-part content.
  // #960: "Select a chapter" stands only where the cover shows a list of chapters (`listed`: the chapter list, or the
  // cover's contents); a cover with neither leads on by its "next" link (readingOrder, toc.js).
  const lede = !chapters ? 'This book has no chapters yet.' : (listed ? 'Select a chapter to begin reading.' : '');
  // A book with no title shows none (book-navigation.md, "A book with no title").
  const title = bookTitle ? `<book-title>${escapeHtml(bookTitle)}</book-title>` : '';
  return `${title}${lede ? `<p class="enscribe-book-index-lede">${lede}</p>` : ''}${frontHtml}${contentsHtml}`;
}

/** Whether a book has a part of any kind but the parts of its lists of references (#764, #994), which hold no chapter
 *  of the author's. */
export const hasChapters = (parts) => parts.some((p) => !isReferencesPart(p.node));

/**
 * A book with no part of any kind yet is built as its cover alone, on every surface (principles.md, "Structure never fails
 * the build"; #931). The cover is shown even when the book's `cover` setting is off, since there is no page
 * to open on, and the run says so once, at the book's `<meta>`. The separate pages (publish-pages.js, prepareBook) and
 * the live book (live-book.js, buildLiveBook) each call this with their own navigation settings, a fresh object.
 *
 * @param {object[]} parts - the book's parts, as collectBookParts gives them
 * @param {object} bookNav - the book's navigation settings (resolveBookNavConfig): `cover` is set on when there are none
 * @param {object} file - the run's file, which takes the message
 * @param {object} bookEl - the book element (findBook)
 */
export function coverWhenNoChapters(parts, bookNav, file, bookEl) {
  if (hasChapters(parts)) return;
  bookNav.cover = true;
  // Where the book's words cite a work, its list of references is a page of its own after the cover (#764).
  const pages = parts.length === 0 ? 'its cover alone' : `its cover and its ${parts.length === 1 ? 'list' : 'lists'} of references`;
  file?.message?.(`the book has no chapters yet: its pages are ${pages}`, bookDeclaration(bookEl), 'book-navigation:no-chapters');
}

/** Where a message about the book as a whole stands: its `<meta>`, the line that declares it a book. The book element
 *  that structuring makes has no place in the source, and the meta is in its front region (#931). */
function bookDeclaration(bookEl) {
  const inside = (n) => [...(n?.children ?? []), ...(Array.isArray(n?.content) ? n.content : [])];
  const front = inside(bookEl).find((c) => isEnscribeTag(c, 'book-front'));
  return inside(front).find((c) => isEnscribeTag(c, 'meta') && c.position) ?? bookEl;
}

// ─── Book navigation config (#221) ────────────────────────────────────────────
// The shared read of the book-navigation <config> settings gates every book shape's chrome
// identically (the #218/#207 static≡live discipline). #454 relocated resolveBookNavConfig to
// interpreter/lib/book-nav-config.js so the COMPILER's single-scroll interface can share the ONE
// reader too (importing it here would be a cycle: this module imports interpreter/lib/toc.js). It is
// re-exported here so publish-pages.js and live-book.js keep their existing imports unchanged.
// Authority: notes/specs/book-navigation.md.
export { resolveBookNavConfig } from '../interpreter/lib/book-nav-config.js';

/**
 * Resolve the book's contents-OVERVIEW config — the `<config toc>` listing rendered on the
 * cover / landing page (#226). Returns the toc config ({depth,title,location,expand}) or null
 * when `toc` is off. Per the document-class decision (notes/decisions.md "Table of contents by
 * document class"), `<config toc>` on a book is a cover overview, not a sidebar: a
 * `toc-location=left|right` emits a located non-fatal diagnostic (the chapter rail is the
 * book's sidebar table of contents) and the listing renders on the cover regardless.
 *
 * @param {object} file - the VFile carrying file.data[ENSCRIBE_CONFIG]
 * @returns {{depth:number,title:string,location:'body'|'left'|'right',expand:number}|null}
 */
export function resolveBookContentsConfig(file) {
  const cfg = readTocConfig(file?.data?.[ENSCRIBE_CONFIG] ?? null);
  if (cfg && cfg.location !== 'body' && typeof file?.message === 'function') {
    file.message(
      `toc-location=${cfg.location} is not supported on a book — the chapter rail is the book's ` +
      `sidebar table of contents; <config +toc> renders a contents overview on the cover instead.`,
      undefined,
      'book-navigation:toc-location-on-book',
    );
  }
  return cfg;
}

/**
 * Resolve the book's document-tier light/dark DEFAULT — the `<config theme-variant=…>` on the book
 * master (#398/#431). A book has ONE config scope (unlike a website's per-page documents), so the
 * authored variant is the single default for every chapter page. Sibling of resolveBookNavConfig /
 * resolveBookContentsConfig: the book's config reads live together here. Returns the validated pin
 * ('light'/'dark') the separate-pages pageShell stamps on <html>, or undefined for auto/absent/invalid
 * (the OS follows via prefers-color-scheme) — the same light/dark-only gate the render path's
 * configThemeVariant applies. config-discovery already warned on an invalid value at the gate; this
 * just does not stamp it. The reader-tier switch overrides locally on top, unchanged.
 *
 * @param {object} file - the VFile carrying file.data[ENSCRIBE_CONFIG]
 * @returns {'light'|'dark'|undefined}
 */
export function resolveBookThemeVariant(file) {
  const v = file?.data?.[ENSCRIBE_CONFIG]?.get?.('theme-variant');
  return v === 'light' || v === 'dark' ? v : undefined;
}

/**
 * #452: resolve the book's `<config theme>` — the token theme (modern / compact / tufte). Sibling of
 * resolveBookThemeVariant: the book's config reads live together here. The compiler injects this theme's
 * `<style>` at the document root, but the per-chapter render (renderChapter, which keeps the chapter alone) takes out
 * only the `<book-part>`, discarding it — so the separate-pages / live book shell must re-inject it, exactly
 * as it re-stamps the variant. Returns the validated theme name (a KNOWN_THEMES member) or undefined
 * (default / unknown / absent → no injection; the compiler already warned on an unknown value at the gate).
 *
 * @param {import('vfile').VFile} file
 * @returns {string|undefined}
 */
export function resolveBookTheme(file) {
  const t = file?.data?.[ENSCRIBE_CONFIG]?.get?.('theme');
  return KNOWN_THEMES.has(t) ? t : undefined;
}
