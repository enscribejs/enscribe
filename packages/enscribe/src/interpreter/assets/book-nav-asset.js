// Conditionally-injected CSS/JS for the configurable book navigation chrome (#221).
//
// The stylesheets are files in page-parts/ (page-parts.js), outside default.css, so a DEFAULT
// book — chapter-nav on, chapter-nav-depth 1, back-to-top off — receives NONE of them. Each is
// appended only when its feature is active, by BOTH the static page shell (publish-pages.js)
// and the live shell, so the static build and the live render gate the same chrome with the
// same files. Authority: notes/specs/book-navigation.md.

// The book layout class list: the page's layout (notes/specs/page-columns.md) and what it is. Single-sourced here so
// the static and live book bodies cannot drift, and written with the class names the compiler's page-layout.js uses.
import { pagePart } from './page-parts.js';
import { PAGE_LAYOUT_CLASSES, MARGIN_BOX_CLASS, WIDE_LAYOUT_CLASS } from '../lib/page-layout.js';

export const BOOK_LAYOUT = [...PAGE_LAYOUT_CLASSES, 'enscribe-layout--toc', 'enscribe-layout--book'].join(' ');

/** #459 part 1 — which side each of the two navs (chapter rail, on-this-page) stands on, from a bookNav
 *  config: the chapter rail left and the on-this-page rail right unless the author moved one. Shared by BOTH
 *  book layout assemblers (composeBookBody here + applyBookToc in lib/toc.js) so the placement rule has one
 *  source (notes/specs/book-navigation.md, "The columns"). */
export function resolveBookPlacement(bookNav = {}) {
  const chapterNavSide = bookNav?.chapterNavSide === 'right' ? 'right' : 'left';
  const onThisPageSide = bookNav?.onThisPageSide === 'left' ? 'left' : 'right';
  return { chapterNavSide, onThisPageSide };
}

/** The sides of a book on which its settings put a list (notes/specs/page-columns.md, "The rule"): the chapter rail's
 *  side when the rail is on (`chapter-nav`; with `combined-nav` its one list stands there, and with the rail off there
 *  is none: buildCombinedNav), and the on-this-page list's side when that list is on and not combined. Every page of the book has a box on each of these
 *  sides, an empty one where the page has nothing for it (the cover's on-this-page list, a chapter with no sections),
 *  so the margins a page uses are the book's, and with `wide` the text keeps one width and one place on every page.
 *  Shared by both book layout assemblers (composeBookBody here + applyBookToc in lib/toc.js). */
export function bookListSides(bookNav = {}) {
  const { chapterNavSide, onThisPageSide } = resolveBookPlacement(bookNav);
  const rail = bookNav?.chapterNav !== false;
  const onThisPage = bookNav?.combined !== true && bookNav?.onThisPage !== false;
  const on = (side) => (rail && chapterNavSide === side) || (onThisPage && onThisPageSide === side);
  return { left: on('left'), right: on('right') };
}

/** Compose a book chapter/cover body from the chrome pieces present (#221 / #459 / #952). Every page is the
 *  page's layout, whatever the book shows (notes/specs/page-columns.md; book-navigation.md, "The columns"): a box
 *  for each side's lists (`enscribe-margin-box`), the text, and the other side's box, which default.css lays out in
 *  three columns. Two navs on one side stand in its box, the chapter rail first. A side the book's settings put a
 *  nav on has its box on every page, empty where the page has nothing for it (bookListSides); a book without `wide`
 *  keeps both margins all the same, so the text keeps its width and its place. The back-to-top
 *  control rides inside `<main>` (fixed-positioned, so its place there is immaterial). Shared by the static
 *  separate-pages build (publish-pages.js) and the live render (live-book.js); the compiler builds the same layout
 *  with lib/page-layout.js (applyBookToc in lib/toc.js, for the single scroll). */
export function composeBookBody({ rail = '', content = '', prevNext = '', onThisPage = '', backToTop = '', arrows = '', bookNav = {} }) {
  // `arrows` (#293): the persistent edge prev/next chapter arrows, per chapter (so the live router re-renders them
  // with the right targets on each chapter swap). Their box must be the LAST child of `<main>`: it is as wide as the
  // text, which places the arrows in the gaps beside it, and it sticks at the window's middle only within `<main>`,
  // from its end up (page-parts/chapter-arrows.css; book-navigation.md, "The columns"; #970).
  const main = `<main class="enscribe-body">${content}${prevNext}${backToTop}${arrows}</main>`;

  // #467: on the per-chapter surfaces the page's layout is its frame's (renderChapter takes the chapter alone, not the
  // layout the compiler's markMarginLayout marks), so a MARGIN book carries the class HERE, and the frame's styles bring
  // page-parts/margin.css to match (bookFrameStyles; a website's head holds it for every page).
  // `bookNav.margin` is set from isMarginBook where the numbered tree is available. Non-margin books
  // leave it falsy → BOOK_LAYOUT is byte-identical to before. `bookNav.wide` is the book's `<config wide>`, else its
  // website's (resolveBookNavConfig, through the one reader of settings), which the compiler's mark is stripped with too (page-columns.md, "The
  // text's width").
  const layout = [BOOK_LAYOUT, bookNav.margin && 'enscribe-layout--margin', bookNav.wide && WIDE_LAYOUT_CLASS].filter(Boolean).join(' ');

  const { chapterNavSide, onThisPageSide } = resolveBookPlacement(bookNav);
  const kept = bookListSides(bookNav);
  // Group the present navs by their chosen side; within a side, the whole-book rail sits above the in-page
  // on-this-page rail (reading order). A side the book's settings put a list on has a box on every page, empty
  // where this page has nothing for it; any other side has none.
  const dock = (side) => {
    const inner = [chapterNavSide === side ? rail : '', onThisPageSide === side ? onThisPage : ''].filter(Boolean).join('');
    return inner || kept[side] ? `<div class="${MARGIN_BOX_CLASS} ${MARGIN_BOX_CLASS}--${side}">${inner}</div>` : '';
  };
  return `<div class="${layout}">${dock('left')}${main}${dock('right')}</div>`;
}

// chapter-nav-depth >= 2: the rail nests each chapter's sections beneath it. The nested
// list reuses the rail anchor styling; page-parts/book-nav-depth.css indents and de-emphasises
// the section links.

// #293 (+ the mobile follow-up) — prev/next chapter arrows (`‹` / `›`). ONE control (chapterNavArrows),
// reading ONE prev/next source (prevNextParts), with TWO responsive renderings, styled by
// page-parts/chapter-arrows.css. Gated on `page-navigation` (the SAME flag as the bottom prev/next bar).
//
//  - MOBILE (< 61.5em, 984px at the browser's default text size; single full-width column, no gutter): the
//    arrows render IN-FLOW at the FOOT of the chapter as tappable buttons showing the chevron + the
//    destination chapter title (the FPP3 pattern —
//    a reader who finishes the chapter lands right on them). The redundant text foot links
//    (`.enscribe-chapter-nav`) are HIDDEN below 61.5em, so the foot has ONE coherent affordance (the
//    arrows REPLACE the text links on mobile). No overlap, no shrinking the narrow column.
//  - DESKTOP (>= 61.5em): each arrow is a GUTTER chevron CENTERED in the gap between the text and a
//    margin, placed from the text: their box stands at the text's end, as wide as the text, and sticks at
//    the window's middle (book-navigation.md, "The columns"; #952, #970) — with clearance on BOTH sides,
//    never over a list, margin notes or the text, at any width, beside a website's sidebar too; the text
//    foot links stay. The mobile title label is hidden here (bare chevron).
//
// Guarded by a headless width-sweep-vs-all-neighbors check (packages/cli/test/arrows-clearance.test.js):
// both chevrons rect-intersect none of {column, left rail, right rail, back-to-top} across 984–1700px;
// and in every combination of a book's lists by packages/cli/test/book-columns.test.js.

// #459 part 2 — the scrollable expanding COMBINED nav. Engaged by `<config combined-nav>`: the chapter
// rail becomes `.enscribe-chapter-rail--combined` and ABSORBS the on-this-page rail (one panel). It
// stands in its side's box like any nav (default.css gives the box its place and its scroll), so
// page-parts/combined-nav.css only adds the EXPAND/COLLAPSE behavior on top: every chapter's section list is collapsed by
// default and shown ONLY under an `--open` chapter. The CURRENT chapter is `--open` in the static
// markup (buildChapterRail combined) — so it is expanded with NO JS (the ruling's static-correctness
// constraint). COMBINED_NAV_JS reveals the carets and toggles `--open` on click (progressive
// enhancement for other chapters). Depends on page-parts/book-nav-depth.css for the nested-section styling (the
// caller ships both when combined). Authority: notes/specs/book-navigation.md ("The combined expanding nav").

// #459 part 2 — the combined nav's click-to-expand (progressive enhancement). Pure layer over static
// markup, mirroring page-parts/on-this-page.js: with JS off, the CURRENT chapter is expanded (CSS `--open` in the
// static markup) and the others are collapsed with no dead affordance (the carets are `hidden`). With
// JS on, this reveals the carets and toggles `--open` (with its aria-expanded) on click, so any chapter
// expands/collapses in place. Idempotent (a per-button dataset flag) and re-runnable, so it rides
// executeAssets after every `swapLiveContent` and survives live chapter navigation (the #462 lesson).
export function bindCombinedNav() {
  var nav = document.querySelector('nav.enscribe-chapter-rail--combined');
  if (!nav) return;
  var toggles = Array.prototype.slice.call(nav.querySelectorAll('.enscribe-rail-toggle'));
  toggles.forEach(function (btn) {
    if (btn.dataset.enscribeCombinedBound === '1') return;
    btn.dataset.enscribeCombinedBound = '1';
    btn.hidden = false;
    btn.addEventListener('click', function () {
      var li = btn.closest('.enscribe-rail-item');
      if (!li) return;
      var open = li.classList.toggle('enscribe-rail-item--open');
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  });
}

export const COMBINED_NAV_JS = `(function () {
  var run = ${bindCombinedNav.toString()};
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
})();`;

// back-to-top ON: a fixed scroll-to-top control (page-parts/back-to-top.css), hidden until the
// reader scrolls down past one viewport. JS off → the control stays `hidden` (no broken affordance).

// The control markup, inserted into each chapter view when back-to-top is on. `hidden`
// until the script enables it, so a no-JS reader never sees a dead button.
export const BACK_TO_TOP_HTML =
  '<button type="button" class="enscribe-back-to-top" data-enscribe-back-to-top aria-label="Back to top" hidden>↑</button>';

// Reveal the control past one viewport of scroll; clicking it smooth-scrolls to top.
// Idempotent and re-bindable (guards a dataset flag) so the live router can call it after
// each chapter swap. The static separate-pages path runs the IIFE-wrapped string form
// (BACK_TO_TOP_JS) as an inline <script>; the live path imports and calls this directly.
export function bindBackToTop() {
  var btn = document.querySelector('[data-enscribe-back-to-top]');
  if (!btn || btn.dataset.enscribeBound === '1') return;
  btn.dataset.enscribeBound = '1';
  btn.hidden = false;
  function onScroll() {
    var y = window.pageYOffset || document.documentElement.scrollTop || 0;
    btn.classList.toggle('enscribe-back-to-top--visible', y > window.innerHeight);
  }
  btn.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}

export const BACK_TO_TOP_JS = `(${bindBackToTop.toString()})();`;

/**
 * The styles a book's frame brings, from the book's settings (book-navigation.md, "What a chapter's page carries"): the
 * return-to-cover masthead's (page-parts/book-home.css), and those of each list and control the book shows. One list
 * for every surface that frames a book's page: the built pages' shell (publish-pages.js, pageShell) and the live book's
 * head (injectBookNavStyles). (A website's head holds every book's: website-shell.js, universalHeadStyle.)
 * @param {object} bookNav - the book's settings (book-scaffold.js, resolveBookNavConfig), with `margin` (isMarginBook)
 * @returns {string[]} the stylesheets, in their order
 */
export function bookFrameStyles(bookNav) {
  const css = [pagePart('book-home.css')];
  // book-nav-depth.css styles the nested section list — needed at chapter-nav-depth>=2 AND for the
  // combined nav (which renders the current chapter's sections). #459 part 2.
  if (bookNav.chapterNavDepth >= 2 || (bookNav.combined && bookNav.onThisPage)) css.push(pagePart('book-nav-depth.css'));
  if (bookNav.backToTop) css.push(pagePart('back-to-top.css'));
  if (bookNav.pageNavigation) css.push(pagePart('chapter-arrows.css'));   // #293 — same gate as the bottom prev/next bar
  if (bookNav.combined) css.push(pagePart('combined-nav.css'));   // #459 part 2 — the expand/collapse layer
  if (bookNav.margin) css.push(pagePart('margin.css'));   // #467 — the book+margin layering: the page's layout is its frame's (composeBookBody)
  return css;
}

/**
 * The scripts a book's frame brings, from the book's settings, as bookFrameStyles its styles: the rails' (scroll-spy,
 * on-this-page), the back-to-top control's where the page runs it as a script, and the combined nav's (#459 part 2).
 * The live book binds the back-to-top control itself on each view (bindBackToTop), so it asks without it.
 * @param {object} bookNav - the book's settings
 * @param {{ backToTop?: boolean }} [run] - `backToTop`: the page runs the control's script (the built pages)
 * @returns {string[]} the scripts, in their order
 */
export function bookFrameScripts(bookNav, { backToTop = false } = {}) {
  return [
    pagePart('scroll-spy.js'),
    pagePart('on-this-page.js'),
    ...(backToTop && bookNav.backToTop ? [BACK_TO_TOP_JS] : []),
    ...(bookNav.combined ? [COMBINED_NAV_JS] : []),
  ];
}

/** Inject the active book-nav CSS as a single <style> in the document head — the live
 *  path, where chapter views are swapped via innerHTML (so they can't carry head CSS).
 *  Every book gets the return-to-cover masthead's CSS (page-parts/book-home.css, which a book's
 *  static pages carry too); at defaults the chapter-arrows CSS joins it (#293 — `page-navigation`
 *  is on by default). Idempotent-UPDATE via a fixed element id (#420): a live website mounts
 *  different books under one document, so a second book with a different nav config must
 *  REFRESH the style element, not inherit the first book's (the old early-return did the
 *  latter; a standalone book, which calls this once, is unaffected). */
export function injectBookNavStyles(bookNav, doc) {
  const d = doc || (typeof document !== 'undefined' ? document : null);
  if (!d) return;
  const text = bookFrameStyles(bookNav).join('\n');
  const existing = d.getElementById('enscribe-book-nav-style');
  if (existing) {
    if (existing.textContent !== text) existing.textContent = text;
    return;
  }
  const style = d.createElement('style');
  style.id = 'enscribe-book-nav-style';
  style.textContent = text;
  d.head.appendChild(style);
}
