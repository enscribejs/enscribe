// Table-of-contents generation (Phase 8 Slice 1; book reading interface Slice C).
//
// Build-time ToC: walk the compiled hast for the document's section structure and
// wrap the document element in an opt-in layout container holding a <nav> of links
// beside the body. Each heading already has its address (plugins/heading-levels.js,
// #643); a list only reads it.
//
// Two shapes, chosen by document class (applyToc branches on docEl.tagName):
//   - ARTICLE: a single nested <nav class="enscribe-toc"> sidebar — chapters/sections
//     to full depth.
//   - BOOK (Slice C): a three-column reading interface — a LEFT chapter rail
//     (chapters only, region-grouped front/body/back, roster-numbered), the reading
//     column in the middle with per-chapter prev/next links at each chapter foot,
//     and a RIGHT "on this page" rail of the current chapter's sections. The book
//     renders as ONE scrolling document; scroll-spy (left) and the on-this-page
//     script (right) are the post-render highlighters.
//
// Every list names an entry by one rule (entryLabel). Every contents list writes it in one
// form (entryLink): a number and its title in their own elements, "1 Introduction", never
// "1Introduction" (toc-and-numbering.md, "Scope and links"; #965). The links at a chapter's
// foot (chapterLink) write the same two elements beside their arrow.
//
// applyToc is a strict no-op unless the ToC is enabled AND (in 'auto') the threshold is
// met. The page's layout is lib/page-layout.js's, and default.css lays it out
// (notes/specs/page-columns.md); the ToC's own look is scoped to `.enscribe-toc` (and
// `.enscribe-layout--book` for the book chrome).

import { NAV_ITEM_TAGNAMES } from './section-kinds.js';
import { nameWhereNeeded, UNTITLED } from '../../core/name-where-needed.js';
import { BOOK_REGIONS, PART_DIVISION_TYPE, bookPartsInOrder } from './book-regions.js';
import { readSettingBool, settingAt } from './config-helpers.js';
import { placeOfHref, spellingsOf } from './places.js';
import { resolveBookPlacement, bookListSides } from '../assets/book-nav-asset.js';   // #459 — the shared nav-placement rule (pure module, no cycle)
import { pageLayout, textElement } from './page-layout.js';   // the page's layout (notes/specs/page-columns.md)

// Section-like elements that become ToC entries. `book-part` (a chapter/part) is
// a top-level entry whose nested `section`s become its children — NAV_ITEM_TAGNAMES
// is the three section depths plus `book-part`, from the single source of truth.
const NAV_SECTIONS = new Set(NAV_ITEM_TAGNAMES);
/** Whether a page element is a listed heading's container: a section, a book part, or a list of references holding its
 *  title element (a titled list, interpreter.md §3.12; isHeadedContainer reads the same on the tree). A list with no
 *  title is not a heading. */
const isNavSection = (el) => NAV_SECTIONS.has(el.tagName)
  || (el.tagName === 'bibliography' && (el.children ?? []).some((c) => c.type === 'element' && c.tagName === 'bibliography-title'));

// The hast tagnames whose nested `<section>`s no list names (toc-and-numbering.md, "Scope and links": "A heading
// inside a box or an abstract is not listed"). collectEntries does not descend into them, so no list it feeds — the
// book ToC, the article's sidebar, the `<config toc>` listing, the "on this page" rail — names their headings, and
// `toc: 'auto'` does not count them. Three cases:
//   • DEMO boxes (#223/#246) — a `<frame>`/`<aside>` showing a live-rendered `<section>` (e.g. a
//     Documentation catalog's live-render box): the heading is illustration, not structure.
//   • SEALED sub-documents — a `<minipage>` (#115), whose internal sections are private to
//     the box by design (inbound cross-references forbidden, own registry) and must not enter the host ToC.
//   • An ABSTRACT (#600; Ariel's ruling of 2026-12-11): a structured abstract's Background, Methods and Results are
//     the abstract's own headings, not sections of the paper. It is treated as a box is.
// A heading no list names has no address either: heading-addresses.js (holdsNoPageStructure) knows the same elements
// in the source tree, and heading-addresses.test.js holds the two together.
// `'figure'` is the COMPILED wrapper for `<frame>`, `<fig>`, `<svg>`, AND `<minipage>` (they
// all emit `<figure …>`), so skipping it covers every one; `'aside'` covers `<aside>`; `'abstract'` the abstract.
// (frame/aside/abstract legally ACCEPT section content per their vocab content model, so a nested section is not
// "impossible" — it is simply not the page's structure.)
const UNLISTED_SECTION_HOLDERS = new Set(['figure', 'aside', 'abstract']);

const el = (tagName, properties, children) => ({ type: 'element', tagName, properties, children });
const text = (value) => ({ type: 'text', value });
const clean = (s) => s.replace(/\s+/g, ' ').trim();

/** A note's marker (`<sup data-note-id>`, whatever the note's position): no word of a title (#791; toc-and-numbering.md,
 *  "Scope and links"), as a note is no word of a caption's plain words (plain-words.js). A margin note's words are
 *  placed beside its marker only after the lists are built, so they are not in the title here. */
const isNote = (node) => node.type === 'element' && node.tagName === 'sup' && node.properties?.dataNoteId != null;

/** Concatenated text of a hast node's descendants, a note left out. */
function textContent(node) {
  if (node.type === 'text') return node.value ?? '';
  if (isNote(node)) return '';
  return (node.children ?? []).map(textContent).join('');
}

/** The `*-title` element of a nav section. Articles keep `<section><section-title>`
 *  as a direct child; books wrap it: `<book-part><title-block><book-part-title>`. So check
 *  direct `*-title` children, then one level deeper through a non-section wrapper
 *  (never descending into a nested section, whose title is its own). Returns the
 *  element (or null), so the caller can split out the number. */
function findTitleEl(node) {
  for (const c of node.children ?? []) {
    if (c.type === 'element' && /-title$/.test(c.tagName)) return c;
  }
  for (const c of node.children ?? []) {
    if (c.type !== 'element' || isNavSection(c)) continue;
    for (const g of c.children ?? []) {
      if (g.type === 'element' && /-title$/.test(g.tagName)) return g;
    }
  }
  return null;
}

/** Extract a nav entry's title: `number` / `clean` — the leading `<section-number>`
 *  separated from the rest ("1" + "Introduction"), which every list writes as
 *  "1 Introduction" (entryLink). `number` is '' when the title carries no number span
 *  (front-matter, unnumbered docs). */
export function titleParts(node) {
  const titleEl = findTitleEl(node);
  if (!titleEl) return { number: '', clean: '' };
  // #397: the heading wrap. A rendered outline title carries its inline content
  // (including the leading <section-number>) inside a single native <hN> child
  // (render-quality.md RQ-DOC-M4). Descend into the wrap so the number/clean
  // split is byte-identical to the unwrapped form. The sign beside the wrap holds no text (#643).
  const wrap = (titleEl.children ?? []).find((c) => c.type === 'element' && /^h[1-6]$/.test(c.tagName));
  const kids = (wrap ?? titleEl).children ?? [];
  let number = '';
  const rest = [];
  for (const c of kids) {
    if (c.type === 'element' && c.tagName === 'section-number') {
      number = clean(textContent(c));
    } else {
      rest.push(c);
    }
  }
  return { number, clean: clean(rest.map(textContent).join('')) };
}

/**
 * Collect the ToC tree from a container, preserving nesting. Each entry is
 * `{ el, number, clean, id, children }`: `el` is the hast section element,
 * `number`/`clean` are the title's parts (see titleParts), and `id` is its
 * address. Non-section elements are descended into,
 * EXCEPT the boxes and the abstract (UNLISTED_SECTION_HOLDERS) — their inner sections are
 * not the page's structure, and no list names them (#223/#246, #600).
 */
function collectEntries(container) {
  const out = [];
  for (const child of container.children ?? []) {
    if (child.type !== 'element') continue;
    if (isNavSection(child)) {
      const { number, clean: cleanTitle } = titleParts(child);
      out.push({ el: child, number, clean: cleanTitle, id: child.properties?.id ?? null, ownFile: child.data?.ownFile ?? null, children: collectEntries(child) });
    } else if (!UNLISTED_SECTION_HOLDERS.has(child.tagName)) {
      // Descend into ordinary non-section wrappers; a top-down walk means the skip is simply
      // NOT recursing into a box or an abstract (no `closest` needed — that idiom was for
      // 4ece570's flat client-side heading list). See UNLISTED_SECTION_HOLDERS.
      out.push(...collectEntries(child));
    }
  }
  return out;
}

/**
 * The label of a listed heading — the ONE rule every list reads (#506;
 * toc-and-numbering.md §"Scope and links"): its number and its title; an untitled heading
 * (an empty title element) by its number alone; with neither, by its file's name when it is kept in a file of its own,
 * and "Untitled" only with no file either (nameWhereNeeded; title.md, "Names where they are needed"), so no link is ever
 * empty. Read by the contents listing, the sidebar and the rails (entryLink), the prev/next link and arrow, and a
 * separate-pages chapter's `<title>` (publish-pages.js).
 *
 * @param {{number?: string, clean?: string, ownFile?: string|null}} e - an entry: `number`, the number-less `clean`
 *   title, and the file it is kept in as its own (`ownFile`, a part or a section named with `src`; none for one written
 *   in a file, a part's file among them)
 * @returns {{number: string, title: string}} either may be '' — never both
 */
export function entryLabel(e) {
  const number = e.number || '';
  const name = nameWhereNeeded({ title: e.clean, other: number, file: e.ownFile, fixed: UNTITLED });
  // The number stands in a column of its own (#965), so a name that is the number is no title beside it.
  return { number, title: e.clean || (name === number ? '' : name) };
}

// The words of a contents list's link to an entry, in every contents list (#965): the number
// and the title in their own elements, named by entryLabel's rule.
export const entryLink = (e) => {
  const { number, title } = entryLabel(e);
  const spans = [];
  if (number) spans.push(el('toc-num', {}, [text(number)]));
  if (title) spans.push(number ? el('toc-title', {}, [text(title)]) : text(title));
  return spans;
};

/** Build a nested `<ul>` of links from an entry tree, using `content` for each link and
 *  `hrefFor` for each `href`. `hrefFor` defaults to an in-page anchor (`#id`) — today's
 *  behavior for every existing caller — and is the seam #226/#246 use to emit cross-page /
 *  page-tree links (a tree + a resolver, no document-class assumptions baked in).
 *
 *  An entry with NO id is a non-navigable LABEL (#246 S2b: a website `<nav-group>` has no page
 *  of its own) — it renders a `<nav-label>`, never an `<a>` (no href).
 *  Every existing caller's entries carry an id, so this branch is never taken for them — the
 *  article/book ToC and #226 contents listing stay byte-identical. */
export function buildList(entries, content, hrefFor = (e) => `#${e.id}`) {
  return el('ul', {}, entries.map((e) => el('li', {}, [
    e.id == null
      ? el('nav-label', {}, content(e))
      : el('a', { href: hrefFor(e) }, content(e)),
    ...(e.children.length ? [buildList(e.children, content, hrefFor)] : []),
  ])));
}

/**
 * Build the article ToC `<nav>`. The links work with no JavaScript; a `<details>`
 * (open by default) gives a native, JS-free collapse on narrow viewports, while
 * the desktop CSS hides the `<summary>` and shows it as an always-open sidebar.
 */
function buildNav(entries) {
  return el('nav', { className: ['enscribe-toc'], ariaLabel: 'Table of contents' }, [
    el('details', { className: ['enscribe-toc-details'], open: true }, [
      el('summary', { className: ['enscribe-toc-summary'] }, [text('Contents')]),
      buildList(entries, entryLink),
    ]),
  ]);
}

// ─── Book reading interface (Slice C) ───────────────────────────────────────────

/**
 * Collect the book's parts in reading order (front → body → back), each with its
 * region, title forms, id, and its own nested section entries (for the right "on
 * this page" rail). Regions and the roster numbering (front unnumbered, body arabic,
 * back lettered) are already in the hast — read, never recompute.
 */
function collectBookParts(bookEl) {
  // The one walk of a book's parts (book-regions.js, bookPartsInOrder; #684): a part, then the chapters it holds, each
  // with the entry of the part it stands in (`within`).
  const entryOf = new Map();
  const isBookPartEl = (c) => c.type === 'element' && c.tagName === 'book-part';
  return bookPartsInOrder(bookEl.children ?? [], {
    regionOf: (r) => (r.type === 'element' && r.tagName in BOOK_REGIONS ? BOOK_REGIONS[r.tagName] : null),
    partsIn: (n) => (n.children ?? []).filter(isBookPartEl),
  }).map(({ node, region, within }) => {
    const { number, clean: cleanTitle } = titleParts(node);
    const entry = {
      el: node,
      type: node.properties?.['book-part-type'] ?? 'other',
      region,
      number,
      clean: cleanTitle,
      id: node.properties?.id ?? null,
      ownFile: node.data?.ownFile ?? null,   // the file the part is kept in (interpret-plugin.js), which names it where needed
      sections: collectEntries(node).filter((e) => e.el.tagName !== 'book-part'),   // its own; a part's chapters are entries of their own
      within: within ? entryOf.get(within) : null,
    };
    entryOf.set(node, entry);
    return entry;
  });
}

/** Whether a listed entry is a part (`<part>`), which stands above the depths and holds its chapters (#684). */
const isPartEntry = (e) => (e.type ?? e.el?.properties?.['book-part-type']) === PART_DIVISION_TYPE;

/** A nested rail list of a chapter's sections, pruned to `levels` depth (chapter-nav-
 *  depth minus one). Used only when chapter-nav-depth >= 2 (#221); reuses entryLink so the
 *  section links match the on-this-page rail. Returns null when there are no sections or
 *  no depth budget left. Section entries share the `{ clean, number, id, children }` shape
 *  across both part shapes (toc.js collectEntries and book-scaffold collectSections). */
function railSectionList(part, sections, sectionHref, levels) {
  if (levels <= 0 || !sections || sections.length === 0) return null;
  return el('ul', { className: ['enscribe-rail-sections'] }, sections.map((s) => {
    const kids = [el('a', { href: sectionHref(part, s) }, entryLink(s))];
    if (levels > 1) {
      const sub = railSectionList(part, s.children, sectionHref, levels - 1);
      if (sub) kids.push(sub);
    }
    return el('li', { className: ['enscribe-rail-section'] }, kids);
  }));
}

/** The LEFT chapter rail: chapters at depth 1 (default; no section nesting — that lives
 *  in the right rail), or chapters + their sections at chapter-nav-depth >= 2 (#221),
 *  region-grouped, roster-numbered. It is `nav.enscribe-toc` so the
 *  unchanged scroll-spy script highlights the active chapter, and the existing ToC
 *  CSS applies.
 *
 *  `chapterHref(part)` builds each chapter link's href; the default `#${id}` is the
 *  single-page in-page anchor (the byte-stability contract — single-page output must
 *  not move). The separate-pages publisher (P1) passes a page-URL builder so the rail
 *  links to chapter PAGES instead. `activeId` (separate-pages) statically marks the
 *  current chapter's link (scroll-spy can't, since page-URL links aren't #anchors).
 *
 *  `home` (separate-pages, #206) is the return-to-cover masthead: `{ href, title,
 *  current? }` renders a clickable book-title link at the top of the rail, pointing at
 *  the cover (index.html), so every page can get back to it; `current: true` (the cover
 *  page itself) marks the self-link `aria-current="page"`. When a masthead is present
 *  the nav is labelled "Book" — it holds the home link AND the chapter list, so a bare
 *  "Chapters" landmark name would mis-describe the home link as a chapter. Default null
 *  → no masthead and the "Chapters" label, so the single-page C rail is byte-identical
 *  (the masthead is a separate-pages-only affordance; a single-scroll book has no
 *  separate cover to return to). The `home` shape is checked (href + title), not just
 *  truthiness, so a partial object never emits a broken masthead. */
export function buildChapterRail(parts, chapterHref = (p) => `#${p.id}`, activeId = null, home = null, opts = {}) {
  // chapter-nav-depth (#221): depth 1 (default) lists chapters only — byte-identical to
  // before; depth >= 2 nests each chapter's sections beneath it, pruned to depth-1 levels.
  // `sectionHref(part, section)` projects a section link to its target (in-page anchor for
  // the single-page / live rail; `page#id` for the separate-pages build).
  // #459 part 2: `combined` turns this rail into the combined expanding nav — one panel where the
  // CURRENT chapter is expanded to its sections and the others are collapsed. It only changes markup
  // hooks (a `--combined` nav class, an `--open` li on the active chapter, a hidden caret per chapter
  // with sections); the collapse/show is CSS (page-parts/combined-nav.css) and the click-to-expand is the
  // enhancement script (COMBINED_NAV_JS). Off (the default) → byte-identical to the separate rail.
  const { navDepth = 1, sectionHref = (p, s) => `#${s.id}`, combined = false } = opts;
  // A part's chapters stand under its entry (#684), at every depth: chapter-nav-depth counts from the chapter.
  const item = (p) => {
    const linkProps = { href: chapterHref(p) };
    const isActive = activeId != null && p.id === activeId;
    if (isActive) {
      linkProps.className = ['enscribe-toc-active'];
      linkProps['aria-current'] = 'location';
    }
    const liChildren = [el('a', linkProps, entryLink(p))];
    const sub = navDepth >= 2 ? railSectionList(p, p.sections, sectionHref, navDepth - 1) : null;
    // The caret toggle rides the combined nav only, on a chapter that HAS sections. It is `hidden` in
    // the static markup so a no-JS reader never sees a dead affordance (the CURRENT chapter is expanded
    // by CSS regardless); COMBINED_NAV_JS reveals it and binds click-to-expand. It precedes the link so
    // the disclosure control reads before the chapter title.
    if (combined && sub) {
      liChildren.unshift(el('button', {
        type: 'button', className: ['enscribe-rail-toggle'],
        'aria-expanded': isActive ? 'true' : 'false', 'aria-label': 'Toggle sections', hidden: true,
      }, [text('›')]));
    }
    if (sub) liChildren.push(sub);
    const held = parts.filter((q) => q.within === p);
    if (held.length) liChildren.push(el('ul', { className: ['enscribe-rail-part-chapters'] }, held.map(item)));
    const liClass = ['enscribe-rail-item', `enscribe-rail-item--${p.region}`];
    // The current chapter is statically OPEN (its sections shown, no JS) — the ruling's static-
    // correctness constraint. Only when it actually HAS a rendered section list (so `on-this-page=false`,
    // which drops the sections, leaves nothing "open"; and a section-less chapter is never marked open).
    // COMBINED_NAV_JS toggles `--open` on any chapter on click.
    if (combined && isActive && sub) liClass.push('enscribe-rail-item--open');
    return el('li', { className: liClass }, liChildren);
  };
  const items = parts.filter((p) => !p.within).map(item);
  const details = el('details', { className: ['enscribe-toc-details'], open: true }, [
    el('summary', { className: ['enscribe-toc-summary'] }, [text('Chapters')]),
    el('ul', {}, items),
  ]);
  const hasMasthead = !!(home && home.href && home.title);
  let navChildren;
  if (hasMasthead) {
    const mastheadProps = { className: ['enscribe-book-home'], href: home.href };
    if (home.current) mastheadProps['aria-current'] = 'page';
    navChildren = [
      el('a', mastheadProps, [
        el('book-home-title', {}, [text(home.title)]),
      ]),
      details,
    ];
  } else {
    navChildren = [details];
  }
  const navClass = ['enscribe-toc', 'enscribe-chapter-rail'];
  if (combined) navClass.push('enscribe-chapter-rail--combined');   // #459 part 2
  return el('nav', {
    className: navClass,
    ariaLabel: hasMasthead ? 'Book' : 'Chapters',
  }, navChildren);
}

/** #459 part 2 — the combined expanding nav. ONE scrollable panel with the whole-book contents, the
 *  CURRENT chapter (`activeId`) expanded to its sections and the others collapsed; it ABSORBS the
 *  separate on-this-page rail (so the caller passes no on-this-page). The ONE source for all four book
 *  surfaces (single-scroll, separate-pages, live, website) — each passes its own `chapterHref` /
 *  `sectionHref` (in-page anchors on one scroll; `page#id` on separate-pages; routes live). `on-this-page`
 *  gates the expansion: on (default) → the current chapter expands to its sections (depth >= 2, deepened
 *  by `chapter-nav-depth`); off → chapters only. Returns null when `chapter-nav` is off (the combined nav
 *  IS the chapter nav — off means no nav at all). It stands in its side's box, like any nav (#952).
 *  @param {object} o
 *  @param {(p:object,s:object)=>string} o.sectionHref - project a section link to its target
 *  @param {object} o.bookNav - the resolveBookNavConfig output */
export function buildCombinedNav(parts, chapterHref, activeId, home, { sectionHref, bookNav = {} } = {}) {
  if (!bookNav.chapterNav) return null;
  return buildChapterRail(parts, chapterHref, activeId, home, { navDepth: chapterListDepth({ ...bookNav, combined: true }), sectionHref, combined: true });
}

/** How many levels the chapter list of a book shows: 0 none, 1 the chapters, 2 and more their sections too. */
export function chapterListDepth({ chapterNav, chapterNavDepth, combined, onThisPage }) {
  if (!chapterNav) return 0;
  if (!combined) return chapterNavDepth;
  return onThisPage ? Math.max(2, chapterNavDepth || 1) : 1;
}

/**
 * A book's page's rails, the one maker for the built pages and the live book (book-navigation.md, "One maker of a book's
 * pages, built and live"; design-one-site-maker-1.md, step 4): the chapter rail, or the combined nav, and the chapter's
 * "on this page" rail. `active` is the chapter the page shows, null for the cover, which has no "on this page" rail; a
 * book with no part draws no rail (#931). The two surfaces differ only in how they write a chapter's and a section's
 * address (`addresses`): `chapter.html#id` built, `?chapter=chapter#id` live.
 * @param {object[]} parts - the book's parts
 * @param {object|null} active - the part the page shows, or null for the cover
 * @param {object|null} home - the link back to the cover (buildChapterRail's `home`)
 * @param {object} bookNav - the book's navigation settings (resolveBookNavConfig)
 * @param {{ chapterHref: (p: object) => string, sectionHref: (p: object, s: object) => string }} addresses
 * @returns {{ rail: object|null, onThisPage: object|null }} hast nodes, or null where there is none
 */
export function bookRails(parts, active, home, bookNav, { chapterHref, sectionHref }) {
  const activeId = active?.id ?? null;
  let rail = null;
  if (parts.length > 0) {
    // #459 part 2: the combined nav absorbs the "on this page" rail (none when chapter-nav is off).
    if (bookNav.combined) rail = buildCombinedNav(parts, chapterHref, activeId, home, { sectionHref, bookNav });
    else if (bookNav.chapterNav) rail = buildChapterRail(parts, chapterHref, activeId, home, bookNav.chapterNavDepth >= 2 ? { navDepth: bookNav.chapterNavDepth, sectionHref } : {});
  }
  const onThisPage = active && !bookNav.combined && bookNav.onThisPage ? buildOnThisPage([active]) : null;   // #248
  return { rail, onThisPage };
}

/** The RIGHT "on this page" rail: one section group per chapter (those with
 *  sections), each tagged `data-chapter` with the chapter's id. The on-this-page
 *  script reveals the active chapter's group and highlights the in-view section;
 *  with JS off the first group shows (progressive enhancement). Omitted entirely
 *  when no chapter has sections. */
export function buildOnThisPage(parts) {
  const groups = parts
    .filter((p) => p.sections.length > 0)
    .map((p) => el('div', {
      className: ['enscribe-onthispage-chapter'],
      'data-chapter': p.id,
    }, [buildList(p.sections, entryLink)]));
  if (groups.length === 0) return null;
  return el('nav', { className: ['enscribe-onthispage'], ariaLabel: 'On this page' }, [
    el('details', { className: ['enscribe-toc-details'], open: true }, [
      el('summary', { className: ['enscribe-toc-summary'] }, [text('On this page')]),
      ...groups,
    ]),
  ]);
}

/** A prev/next chapter link (e.g. "← 1 Introduction" / "3 Results →"). The arrow is
 *  a separate decorative span; number and title reuse the rail spans so the theme
 *  styles them consistently. */
function chapterLink(dir, part, chapterHref = (p) => `#${p.id}`) {
  const arrow = dir === 'prev' ? '←' : '→';
  const { number, title } = entryLabel(part);
  const label = [];
  if (number) label.push(el('toc-num', {}, [text(number)]));
  if (title) label.push(el('toc-title', {}, [text(title)]));
  const arrowSpan = el('chapter-arrow', {}, [text(arrow)]);
  return el('a', {
    className: [`enscribe-chapter-${dir}`],
    href: chapterHref(part),
    rel: dir === 'prev' ? 'prev' : 'next',
  }, dir === 'prev' ? [arrowSpan, ...label] : [...label, arrowSpan]);
}

/**
 * A book's pages in reading order (#960; book-navigation.md, `page-navigation`): its cover first, where the book has
 * one, then its parts. Every surface builds the order with this, and reads the pages beside a page with
 * prevNextParts, so the cover leads to the first part and the first part back to the cover whether or not the chapter
 * list is shown. The cover's entry is named by the book's name where a name is needed: its title, else its main file's
 * name (nameWhereNeeded; title.md, "Names where they are needed"). Each surface's address function gives
 * `cover` entries the cover's own address.
 *
 * @param {object[]} parts - the book's parts, in order
 * @param {{ cover: boolean, name: string }} book - whether the book has a cover, and the book's name where needed
 * @returns {object[]}
 */
export function readingOrder(parts, { cover, name }) {
  return cover ? [{ cover: true, clean: name }, ...parts] : parts;
}

/**
 * The "previous" and "next" foot links and edge arrows of one page of a book, its cover (`page` null) or one of its
 * parts, by the book's reading order (#960), or none where `page-navigation` is off. Every surface asks this one
 * helper, with its own address function, which gives the cover's entry the cover's address; the bar and the arrows
 * read the same targets (prevNextParts, #293), so they cannot disagree.
 *
 * @param {object[]} parts - the book's parts, in order
 * @param {object|null} page - the part the page shows, or null for the cover
 * @param {{ cover: boolean, name: string, pageNavigation: boolean }} book - `name`: the book's name where needed
 * @param {(entry: object) => string} href - an entry's address; a `cover` entry is the cover
 * @returns {{ navBar: object|null, arrows: object|null }} hast nodes
 */
export function bookPageLinks(parts, page, { cover, name, pageNavigation }, href) {
  if (!pageNavigation) return { navBar: null, arrows: null };
  const order = readingOrder(parts, { cover, name });
  const at = page ? order.indexOf(page) : 0;
  return { navBar: chapterNavBar(order, at, href), arrows: chapterNavArrows(order, at, href) };
}

/** The prev/next chapter parts for index `i` (prev = i-1, next = i+1; null at the ends).
 *  THE single source of prev/next targets — both the bottom nav bar (`chapterNavBar`) and the
 *  persistent edge arrows (`chapterNavArrows`, #293) read it, so the two can never point to
 *  different chapters or disagree at the ends; it is driven by the chapter order, so it also
 *  cannot drift from the actual book. */
export function prevNextParts(parts, i) {
  return {
    prev: i > 0 ? parts[i - 1] : null,
    next: i < parts.length - 1 ? parts[i + 1] : null,
  };
}

/** A standalone prev/next chapter bar for the parts at index `i` (prev = i-1, next =
 *  i+1), or null if neither exists. Used by the separate-pages publisher to emit the
 *  bar with page-URL hrefs; appendChapterNav uses it for the in-page single-page form. */
export function chapterNavBar(parts, i, chapterHref = (p) => `#${p.id}`) {
  const { prev, next } = prevNextParts(parts, i);
  const links = [];
  if (prev) links.push(chapterLink('prev', prev, chapterHref));
  if (next) links.push(chapterLink('next', next, chapterHref));
  if (links.length === 0) return null;
  return el('nav', { className: ['enscribe-chapter-nav'], ariaLabel: 'Chapter navigation' }, links);
}

/** A single prev/next chapter arrow (#293) — `‹` prev / `›` next. ONE control with two responsive
 *  renderings (styled in page-parts/chapter-arrows.css): a compact GUTTER chevron on the desktop reading
 *  layout, and an in-flow tappable FOOT button on mobile that also shows the destination chapter
 *  title (the FPP3 pattern). So the markup carries BOTH a glyph span (always) and a title-label span
 *  (shown only in the mobile foot rendering; hidden in the desktop gutter). The glyph is aria-hidden
 *  and the label is decorative — the authoritative accessible name is the `aria-label`. Reuses the
 *  same `chapterHref`/`rel` the bottom link uses, so both resolve to the same page. */
function chapterArrow(dir, part, chapterHref) {
  const glyph = dir === 'prev' ? '‹' : '›';
  const { number, title } = entryLabel(part);
  const dest = [number, title].filter(Boolean).join(' ');
  const label = `${dir === 'prev' ? 'Previous' : 'Next'} ${part.cover ? 'page' : 'chapter'}: ${dest}`;
  const glyphSpan = el('span', { className: ['enscribe-chapter-arrow-glyph'], ariaHidden: 'true' }, [text(glyph)]);
  const labelSpan = el('span', { className: ['enscribe-chapter-arrow-label'] }, [text(dest)]);
  return el('a', {
    className: ['enscribe-chapter-arrow', `enscribe-chapter-arrow--${dir}`],
    href: chapterHref(part),
    rel: dir === 'prev' ? 'prev' : 'next',
    ariaLabel: label,
    title: label,
  }, dir === 'prev' ? [glyphSpan, labelSpan] : [labelSpan, glyphSpan]);
}

/** Persistent left/right edge arrows for the chapter at index `i` (#293) — the Bookdown-style
 *  affordance so a reader navigates chapters without scrolling to the footer. Reads the SAME
 *  `prevNextParts` targets as `chapterNavBar` (no second source of truth); at the first/last
 *  chapter the unavailable direction is simply omitted (as the bottom bar drops it). Returns null
 *  when neither exists (a one-chapter book). Shared by the static and live book renders. */
export function chapterNavArrows(parts, i, chapterHref = (p) => `#${p.id}`) {
  const { prev, next } = prevNextParts(parts, i);
  const arrows = [];
  if (prev) arrows.push(chapterArrow('prev', prev, chapterHref));
  if (next) arrows.push(chapterArrow('next', next, chapterHref));
  if (arrows.length === 0) return null;
  return el('nav', { className: ['enscribe-chapter-arrows'], ariaLabel: 'Chapter navigation (previous / next)' }, arrows);
}

/** Append a static prev/next chapter bar to the foot of each book-part, computed
 *  from chapter order (the one-scroll reading aid that replaces the old paging
 *  nav's runtime bar). Static markup → byte-identical static≡live. */
function appendChapterNav(parts) {
  parts.forEach((p, i) => {
    const bar = chapterNavBar(parts, i);
    if (!bar) return;
    // A part's bar ends its own text, before the first chapter it holds (#684).
    const kids = p.el.children ?? [];
    const first = kids.findIndex((c) => c.type === 'element' && c.tagName === 'book-part');
    p.el.children = first < 0 ? [...kids, bar] : [...kids.slice(0, first), bar, ...kids.slice(first)];
  });
}

/** Build the book's three-column reading interface in place. */
function applyBookToc(hast, docIdx, bookEl, toc, bookNav = {}) {
  const parts = collectBookParts(bookEl);
  if (parts.length === 0) return null;
  if (toc === 'auto' && parts.length <= 3) return null;

  // #454: the single-scroll interface now honors the SAME book-nav config the separate-pages / live
  // shapes do (resolveBookNavConfig, threaded from injectToc). Defaults match resolveBookNavConfig so a
  // book with no <config> is byte-identical to before (chapter rail on, depth 1, prev/next on,
  // on-this-page on).
  const { chapterNav = true, chapterNavDepth = 1, pageNavigation = true, onThisPage: onThisPageEnabled = true } = bookNav ?? {};

  // #459 part 2: the combined expanding nav absorbs BOTH the chapter rail and the on-this-page rail
  // into one panel. On this single scroll there is no per-page "current" chapter, so the FIRST chapter
  // (the top of the scroll — where the reader lands) is the statically-expanded one; click-to-expand
  // (COMBINED_NAV_JS) opens the others. It stands in the box of chapter-nav-side, below.
  let chapterRail, onThisPage;
  if (bookNav?.combined === true) {
    chapterRail = buildCombinedNav(parts, undefined, parts[0]?.id ?? null, null, { sectionHref: (p, s) => `#${s.id}`, bookNav });
    onThisPage = null;
  } else {
    // chapter-nav (#221): the persistent left chapter rail — hidden when false. chapter-nav-depth
    // deepens it to chapters + their sections (in-page anchors on this single scroll).
    chapterRail = chapterNav
      ? buildChapterRail(parts, undefined, null, null, { navDepth: chapterNavDepth, sectionHref: (p, s) => `#${s.id}` })
      : null;
    // #248: the on-this-page rail is config-gated, default on. When off, `onThisPage` is null → its
    // side's box holds nothing of it, and its margin stays empty (#952).
    onThisPage = onThisPageEnabled ? buildOnThisPage(parts) : null;
  }
  // page-navigation (#221): the foot prev/next chapter bar (in-page anchors on a single scroll) —
  // appended only when on.
  if (pageNavigation) appendChapterNav(parts);

  // Every page of a book is the page's layout (notes/specs/page-columns.md; book-navigation.md, "The columns"), built
  // here as composeBookBody builds it for the other three surfaces (resolveBookPlacement and bookListSides are the ONE
  // shared placement rule): a box for each side's navs, the chapter rail first, around the text. A side the book's
  // settings put a list on has a box even when it holds nothing (a book with no sections); any other side has none.
  const { chapterNavSide, onThisPageSide } = resolveBookPlacement(bookNav ?? {});
  const side = (s) => [chapterNavSide === s ? chapterRail : null, onThisPageSide === s ? onThisPage : null];
  hast.children[docIdx] = pageLayout({
    text: textElement(bookEl), left: side('left'), right: side('right'),
    kinds: ['enscribe-layout--toc', 'enscribe-layout--book'],
    kept: bookListSides(bookNav ?? {}),
  });
  return 'book';
}

/**
 * Apply the table-of-contents to a compiled hast tree, in place. No-op unless
 * `toc` is `true` or (`'auto'` with more than three top-level sections).
 *
 * @param {import('hast').Root} hast  the compiled document hast (children hold the
 *   `<article>` / `<book>` element; assets are injected by the caller afterwards).
 * @param {boolean|'auto'} toc
 * @param {object} [bookNav={}] #454 — the resolved book-navigation config (resolveBookNavConfig
 *   output: {chapterNav, chapterNavDepth, pageNavigation, onThisPage, …}) the single-scroll book
 *   interface gates its rail / depth / prev-next / on-this-page on. Ignored for articles; defaults
 *   inside applyBookToc match resolveBookNavConfig so an unconfigured book is byte-identical.
 * @returns {'article'|'book'|null} the document type when a ToC was applied (so the
 *   caller can gate book-only render assets — the on-this-page script — on it), or
 *   null when nothing was done.
 */
export function applyToc(hast, toc, bookNav = {}) {
  if (toc !== true && toc !== 'auto') return null;

  const docIdx = (hast.children ?? []).findIndex(
    (c) => c.type === 'element' && (c.tagName === 'article' || c.tagName === 'book'),
  );
  if (docIdx === -1) return null;
  const docEl = hast.children[docIdx];

  // Book: the three-column reading interface (Slice C).
  if (docEl.tagName === 'book') return applyBookToc(hast, docIdx, docEl, toc, bookNav);

  // Article: the single nested sidebar, in the left margin's box (page-columns.md).
  const entries = collectEntries(docEl);
  if (entries.length === 0) return null;
  // 'auto': only worth a sidebar past a few top-level sections.
  if (toc === 'auto' && entries.length <= 3) return null;

  hast.children[docIdx] = pageLayout({ text: textElement(docEl), left: [buildNav(entries)], kinds: ['enscribe-layout--toc'] });
  return docEl.tagName;
}

// ─── Config-driven contents listing (#218; notes/specs/toc-and-numbering.md) ──────
//
// The NEW, config-driven table of contents — read from `<config toc …>` in the SHARED
// compiler, so the static build and the live render honor it identically (the property
// the docs site's live-ToC parity fix depends on, #207). It is a contents LISTING (book
// navigation — chapter rail, prev/next — is the legacy applyToc above and a sibling
// spec); for a book the listing reflects the assembled whole-book structure (book-parts
// + their sections). Default OFF: with no `<config toc>` this is never invoked, so a
// non-ToC document is byte-identical.
//
// Three placements (toc-location): `body` (default) inserts a full listing at the top of
// the document body, after the title block; `left` / `right` render a sticky sidebar — a
// collapsible listing whose initial expansion is `toc-expand`. `toc-depth` bounds the
// listed levels; a `-listed` heading is dropped from the listing (with its subtree).

/** Coerce `toc-depth` to a positive integer (default 3). Accepts a number or a string. */
function tocDepth(v) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n >= 1 ? n : 3;
}

/** Coerce `toc-expand` to the count of initially-expanded sidebar levels: `all` →
 *  Infinity, `none` → 0, an integer → itself, anything else → the default 1. */
function tocExpand(v) {
  if (v == null) return 1;
  const s = String(v).toLowerCase();
  if (s === 'all') return Infinity;
  if (s === 'none') return 0;
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n >= 0 ? n : 1;
}

/**
 * Resolve the ToC settings of a document, as the one reader of settings gives them (settingAt; master-document.md,
 * §<config>). Returns null when `toc` is off (the default) — the signal to skip the config ToC entirely.
 *
 * @param {object} file - the run's file, whose settings settingAt reads
 * @returns {{ depth:number, title:string, location:'body'|'left'|'right', expand:number }|null}
 */
export function readTocConfig(file) {
  if (!readSettingBool(file, 'toc', null, false)) return null;
  const locationRaw = String(settingAt(file, 'toc-location') ?? 'body').toLowerCase();
  const location = locationRaw === 'left' || locationRaw === 'right' ? locationRaw : 'body';
  return {
    depth: tocDepth(settingAt(file, 'toc-depth')),
    title: settingAt(file, 'toc-title') ?? 'Contents',
    location,
    expand: tocExpand(settingAt(file, 'toc-expand')),
  };
}

/** Prune a collected entry tree for the listing: drop `-listed` headings (with their
 *  subtree — prefatory/appendix material opts out wholesale) and any level past `depth`.
 *  #230: a listed heading (the default) carries no attribute; an opted-out heading renders
 *  the transparent `listed="false"` form, so the prune test is `properties.listed === 'false'`. */
function pruneForToc(entries, depth, level = 1) {
  const out = [];
  for (const e of entries) {
    if (e.el.properties?.listed === 'false') continue;
    // A part stands above the depth (#684; toc-and-numbering.md, "A book's parts"): it is listed wherever its
    // chapters are, and the chapters it holds keep their level; its own sections are one level down, as a chapter's.
    const part = isPartEntry(e);
    if (level > depth && !part) continue;
    const children = e.children.flatMap((c) => pruneForToc([c], depth, part && c.el.tagName === 'book-part' ? level : level + 1));
    out.push({ ...e, children });
  }
  return out;
}

/** The shared `<nav class="enscribe-contents">` builder: a heading (title) + the full nested
 *  list shown in full (no collapse), each link's href from `hrefFor` (default the in-page `#id`
 *  anchor — the article body listing). A distinct class — not `enscribe-toc` — so the sidebar
 *  layout/CSS never applies; this is an in-flow block, not a sticky rail. The ONE nav shape both
 *  the article body listing (applyConfigToc, in-page anchors) and the book/website contents
 *  overview (buildContentsListing, cross-page / page-tree hrefs) render through — #266 folded the
 *  article path's former buildContentsBlock onto this builder. */
function contentsNav(entries, title, hrefFor = (e) => `#${e.id}`) {
  return el('nav', { className: ['enscribe-contents'], ariaLabel: title }, [
    el('p', { className: ['enscribe-contents-heading'] }, [text(title)]),
    buildList(entries, entryLink, hrefFor),
  ]);
}

/**
 * Build a whole-book contents OVERVIEW `<nav class="enscribe-contents">` from a book's
 * `parts` (the scaffold-level chapter/section tree from collectBookParts). Emits through the
 * shared `contentsNav` builder (the same `<nav class="enscribe-contents">` the article body
 * listing renders), so the existing `enscribe-contents` CSS applies — no new CSS. Chapters are
 * the top level; their sections nest beneath, included while their depth ≤ `depth` (chapters are
 * level 1, sections 2+).
 *
 * Generic over the link resolvers, so each book render shape passes its own hrefs — static
 * `slug#id`, live `#stem`/`#id` — and #226's two shapes (and #246's page tree, later) reuse
 * one builder. #226. (#266: the article body listing now shares `contentsNav` too — its former
 * buildContentsBlock is gone, so there is one nav-shape builder, not two.)
 *
 * @param {object[]} parts  collectBookParts output: { id, clean, number, sections }
 * @param {{chapterHref:(p:object)=>string, sectionHref:(p:object,s:object)=>string,
 *          title?:string, depth?:number}} opts
 */
export function buildContentsListing(parts, { chapterHref, sectionHref, title = 'Contents', depth = Infinity }) {
  // A section's href depends on its OWNING chapter, which a per-entry resolver can't see —
  // so resolve hrefs here (with chapter context) into a flat id→href map and hand buildList a
  // by-id lookup. Chapters are level 1; sections start at level 2 (kept while level ≤ depth).
  const hrefById = new Map();
  const sectionEntries = (part, secs, level) => {
    if (level > depth) return [];
    return (secs ?? []).map((s) => {
      hrefById.set(s.id, sectionHref(part, s));
      return { id: s.id, clean: s.clean, number: s.number, ownFile: s.ownFile, children: sectionEntries(part, s.children, level + 1) };
    });
  };
  // A part's chapters stand under its entry, at the chapters' level (#684): a part stands above the depth.
  const entryOf = (p) => {
    hrefById.set(p.id, chapterHref(p));
    const held = parts.filter((q) => q.within === p).map(entryOf);
    return { id: p.id, clean: p.clean, number: p.number, ownFile: p.ownFile, children: [...sectionEntries(p, p.sections, 2), ...held] };
  };
  const entries = parts.filter((p) => !p.within).map(entryOf);
  return contentsNav(entries, title, (e) => hrefById.get(e.id) ?? `#${e.id}`);
}

/** A collapsible nested list for a SIDEBAR listing: a parent entry wraps its children in
 *  a `<details>` whose initial open state follows `expand` (a level-D details is open iff
 *  D < expand, so its level-(D+1) children are visible iff D+1 ≤ expand). The link sits in
 *  the `<summary>` (click the marker to toggle, the text to navigate). Leaves are bare links. */
function buildCollapsibleList(entries, expand, level = 1) {
  return el('ul', {}, entries.map((e) => {
    const link = el('a', { href: `#${e.id}` }, entryLink(e));
    if (e.children.length === 0) return el('li', {}, [link]);
    const detailsProps = { className: ['enscribe-toc-sub'] };
    if (level < expand) detailsProps.open = true;
    return el('li', {}, [
      el('details', detailsProps, [
        el('summary', { className: ['enscribe-toc-sub-summary'] }, [link]),
        buildCollapsibleList(e.children, expand, level + 1),
      ]),
    ]);
  }));
}

/** The SIDEBAR listing: a `nav.enscribe-toc` (so the existing sticky-sidebar CSS + the
 *  scroll-spy highlighter apply) carrying the collapsible list, titled by toc-title. */
function buildSidebarToc(entries, title, expand) {
  return el('nav', { className: ['enscribe-toc', 'enscribe-toc--collapsible'], ariaLabel: title }, [
    el('details', { className: ['enscribe-toc-details'], open: true }, [
      el('summary', { className: ['enscribe-toc-summary'] }, [text(title)]),
      buildCollapsibleList(entries, expand),
    ]),
  ]);
}

/** Insert a body listing at the top of the document body, after the title block — the
 *  first child of `<article-body>` (article) / `<book-body>` (book). Falls back to the
 *  doc element's front if no body region is present. */
function insertBodyListing(docEl, nav) {
  const bodyTag = docEl.tagName === 'book' ? 'book-body' : 'article-body';
  const body = (docEl.children ?? []).find((c) => c.type === 'element' && c.tagName === bodyTag);
  const host = body ?? docEl;
  host.children = [nav, ...(host.children ?? [])];
}

/**
 * Apply the config-driven contents listing to a compiled hast tree, in place. Called by
 * the compiler ONLY when `readTocConfig` returned settings (i.e. `<config toc>` is on);
 * mutually exclusive with the legacy `applyToc` (the build-passed option), so output is
 * byte-identical when no `<config toc>` is present.
 *
 * @param {import('hast').Root} hast - the compiled document hast.
 * @param {{ depth:number, title:string, location:'body'|'left'|'right', expand:number }} cfg
 * @returns {'body'|'sidebar'|null} the listing shape (so the caller can gate the scroll-spy
 *   on a sidebar), or null when there was nothing to list / no doc element.
 */
export function applyConfigToc(hast, cfg) {
  const docIdx = (hast.children ?? []).findIndex(
    (c) => c.type === 'element' && (c.tagName === 'article' || c.tagName === 'book'),
  );
  if (docIdx === -1) return null;
  const docEl = hast.children[docIdx];

  const entries = pruneForToc(collectEntries(docEl), cfg.depth);
  if (entries.length === 0) return null;

  if (cfg.location === 'body') {
    insertBodyListing(docEl, contentsNav(entries, cfg.title));
    return 'body';
  }

  // The sidebar stands in the box of the margin `toc-location` names (page-columns.md).
  const nav = buildSidebarToc(entries, cfg.title, cfg.expand);
  const right = cfg.location === 'right';
  hast.children[docIdx] = pageLayout({
    text: textElement(docEl), left: right ? [] : [nav], right: right ? [nav] : [],
    kinds: ['enscribe-layout--toc', right ? 'enscribe-layout--toc-right' : 'enscribe-layout--toc-left'],
  });
  return 'sidebar';
}

// ─── With the signs off (#643; toc-and-numbering.md, "The sign that shows it") ────────

/**
 * `<config heading-links=false />`: a heading keeps its computed address only where a list or a link the author wrote
 * names it (#915). The page's own lists and links stand in `hast`; what stands elsewhere comes in `listed`: on a website,
 * the places the other pages' links name on this page (compose-site.js), and in a book read chapter by chapter, its
 * lists and the links of its other chapters. A chapter of such a book counts as listed: its page's script knows it by
 * its address.
 *
 * @param {import('hast').Root} hast - the page, its lists in it
 * @param {Set<string>} [listed] - the addresses something outside the page names: the website's other pages' links
 *   (compose-site.js linkedOn), and a book's lists and its other chapters' links (book-scaffold.js tellListedAddresses)
 * @param {boolean} [byChapter] - the page holds a whole book, read chapter by chapter (applyBookToc)
 */
export function dropUnlistedAddresses(hast, listed, byChapter = false) {
  const linked = new Set(listed);
  const computed = [];
  // Every link on the page that names a place keeps it, in every spelling a browser tries: a list's, and one the author
  // wrote (#915), also written as a link to this page of a website (`data-page-place`, which the website's last step
  // makes an address). With the signs off there is no heading sign, whose link would name every heading.
  (function walk(node) {
    if (node.data?.computedAddress && !(byChapter && node.tagName === 'book-part')) computed.push(node);
    if (node.tagName === 'a') {
      const place = placeOfHref(node.properties?.href) ?? node.properties?.['data-page-place'];
      if (place != null) for (const spelling of spellingsOf(String(place))) linked.add(spelling);
    }
    for (const c of node.children ?? []) walk(c);
  })(hast);
  for (const heading of computed) if (!linked.has(heading.properties.id)) delete heading.properties.id;
}
