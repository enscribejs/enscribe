// Live website nav helpers (live track — #246 S2a; the composition lift — #324 / #320).
//
// What remains here after the live #300 step-2 lift: the small browser-pure helpers the live
// website shell still needs — the nav-model flattener and the `?page=` not-found view — and the menu's rules both
// surfaces ask, through one reading of the menu (menuPages): a file is one page (pagesNamedAgain), and which page is home
// (homePage). The ACTUAL
// live website composition — number each page in its OWN native scope, harvest, merge ONE cross-reference registry,
// render per page — moved to the shared browser-pure core (master-document/compose-site.js) that
// BOTH surfaces (static build + live SPA) now call; browser.js's mountLiveWebsite drives it with
// the fetch + DOM + `?page=` History router.
//
// REMOVED with that lift (#320): the synthetic-`<book>` FLATTEN this file used to host —
// `buildWebsiteTree` (assembled every page as a `<book-part>` under one `isWebsiteAssembly` book),
// `buildLiveWebsite`, and `renderLiveWebsitePage` — and, with it, numbering.js's `'page'` counter
// scope. That flatten numbered a whole site as one page-scoped assembly, which collapsed a book
// page's native numbering ("figure 2.1" → a flat "figure 1"); composition replaced it, so a book
// page now keeps BOOK numbering on both surfaces. There is now ONE composition path, no flatten.

import { escapeHtmlAttr } from '../core/escape-html.js';

// The shared 4-entity attribute escaper (#316/1-A), wrapped to keep the inline copy's null-safe
// guard (escapeHtmlAttr coerces null→"null"; here an absent value → ""). Byte-identical to the
// retired inline `[&<>"]` map.
const esc = (s) => escapeHtmlAttr(s ?? '');

/**
 * Flatten the S1 nav model into an ordered page list, descending `<nav-group>`s.
 * @param {Array} entries - ENSCRIBE_NAV_MODEL.entries (page / group nodes)
 * @returns {Array<{kind:'page', title:string, slug:string, src?:string, body?:Array}>}
 */
export function flattenNavPages(entries) {
  const out = [];
  for (const e of entries ?? []) {
    if (e?.kind === 'group') out.push(...flattenNavPages(e.children));
    else if (e?.kind === 'page') out.push(e);
  }
  return out;
}

/**
 * The items of a website's menu that name a page's file again (spec-internal-links.md, "A file is one page"; reply 82 to
 * session 42). A file is one page, which the first item that names it makes, with the menu's text after that item; a
 * later item keeps its own words in the menu and leads to that page, and the menu's text after it is not shown. Each
 * surface finds an item's file its own way: the built site by the file in the site's folder, or the name it writes for
 * one that is not there; the live page by the path it fetches. `fileOf` gives null for an item that names no file (a
 * page written in the menu, one named by a web address).
 * @param {Array<object>} pages - the menu's pages, in its order (flattenNavPages)
 * @param {(page: object) => string|null} fileOf - an item's file, the same string for one file
 * @returns {Map<object, { first: object, said: string|null }>} each later item → the item that makes its page, and what
 *   the build and the live page say of it: the text after it is not shown, or nothing when it has no text
 */
export function pagesNamedAgain(pages, fileOf) {
  const firstOf = new Map();   // a file → the item that makes its page
  const again = new Map();
  for (const page of pages) {
    const file = fileOf(page);
    if (file == null) continue;
    if (!firstOf.has(file)) { firstOf.set(file, page); continue; }
    const said = page.body?.length
      ? `the site's menu names ${file} again ("${page.title}"): the item leads to its page, and the text written after it is not shown`
      : null;
    again.set(page, { first: firstOf.get(file), said });
  }
  return again;
}

/**
 * A website's home page (website.md, "The home page"; #833; Ariel: "Yes. Mark the home page."): the page of the first
 * item of the menu marked `+homepage`, else the menu's first page. The one answer to "which page is home": the site's
 * build writes it at the site's top and marks it in its list of pages (pageAddresses, the README's), the live page shows
 * it at the site's own address, and both link the site's name to it. An item that names a page's file again leads to
 * that page (pagesNamedAgain), so its mark marks that page. What the builds say: two pages marked, which one is the home
 * page, naming each; the first page marked `-homepage` and no page marked, that it is the home page all the same.
 * @param {Array<object>} pages - the menu's pages, in its order (flattenNavPages)
 * @param {Map<object, { first: object }>} again - the items that name a page's file again (pagesNamedAgain)
 * @returns {{ page: object|null, said: string|null }} the item that makes the home page, and what is said of it
 */
export function homePage(pages, again) {
  const pageOf = (item) => again.get(item)?.first ?? item;
  const marked = [...new Set(pages.filter((item) => item.homepage === true).map(pageOf))];
  if (marked.length > 1) {
    const names = marked.map((p) => `"${p.title}"`);
    return { page: marked[0], said: `the site's menu marks ${marked.length === 2 ? 'two' : marked.length} pages +homepage, ${names.slice(0, -1).join(', ')} and ${names.at(-1)}: the first, ${names[0]}, is the home page` };
  }
  const first = pages[0] ?? null;
  if (marked.length === 0 && first?.homepage === false) {
    return { page: first, said: `the site's menu marks its first page, "${first.title}", -homepage, and no page +homepage: "${first.title}" is the home page all the same; mark the home page +homepage` };
  }
  return { page: marked[0] ?? first, said: null };
}

/**
 * A website's menu read for its pages, the one reading both surfaces make (website.md, "Page identity", "The home page"):
 * the items that name a page's file again (pagesNamedAgain), the home page (homePage), and what each says, in that order,
 * which the site's build says among its messages and the live site in the console.
 * @param {Array<object>} pages - the menu's pages, in its order (flattenNavPages)
 * @param {(page: object) => string|null} fileOf - an item's file, as pagesNamedAgain takes it
 * @returns {{ again: Map<object, { first: object, said: string|null }>, home: object|null, said: string[] }}
 */
export function menuPages(pages, fileOf) {
  const again = pagesNamedAgain(pages, fileOf);
  const home = homePage(pages, again);
  return { again, home: home.page, said: [...[...again.values()].map((a) => a.said), home.said].filter(Boolean) };
}

// #404 routing invariant, point 3: a link whose target page is not among the emitted pages routes to
// ONE graceful not-found view — "the same view the `?page=` router already has for unknown pages." The
// slug both surfaces emit the not-found page at (dir-per-page on the static build; the live SPA renders
// it inline for an unknown `?page=`/`?chapter=` route).
export const NOT_FOUND_SLUG = 'not-found';

/** The shared not-found VIEW BODY — the single graceful landing both surfaces render (routing
 *  invariant point 3: "the same view"). `label` names what was not found (a page slug, a chapter
 *  stem, or a cross-page target); `homeHref` links back to a real page. The static build and the
 *  live SPA pass their own `homeHref` (a depth-relative path URL vs a `?page=` route) — the one
 *  output difference website.md allows between the surfaces. NOT a silent redirect, NOT a blank shell. */
export function notFoundViewHtml(label, homeHref) {
  return (
    `<div class="enscribe-website-notfound"><p>Page not found: <code>${esc(label)}</code>.</p>` +
    (homeHref ? `<p><a href="${esc(homeHref)}">Go to the home page</a></p>` : '') +
    `</div>`
  );
}

/** The failed-page VIEW BODY (#405 — always-renders at website scale). Distinct from the
 *  not-found view: this page EXISTS but could not be read/parsed/rendered. The static build
 *  ships it AT THE PAGE'S OWN ADDRESS (the decision: "a missing page ships as an error page at
 *  its address"), so nav chrome keeps routing to a real, explicable landing; the live SPA
 *  renders the same body inline when one page's fetch/render fails, so one bad page never takes
 *  the site down. `reason` is the human account (read error / parse error / render throw). */
export function pageErrorViewHtml(label, reason, homeHref) {
  return (
    `<div class="enscribe-website-pageerror" role="alert"><p>⚠ This page failed to build: <code>${esc(label)}</code>.</p>` +
    (reason ? `<p>${esc(reason)}</p>` : '') +
    (homeHref ? `<p><a href="${esc(homeHref)}">Go to the home page</a></p>` : '') +
    `</div>`
  );
}

/** The not-found view for an unknown `?page=` slug — the live SPA's router renders it (with a
 *  `{ homeSlug }` model, homePage's) when `?page=` names no known page. Delegates to the shared body so the
 *  static build emits byte-identical markup. */
export function renderNotFoundView(slug, model) {
  const home = model.homeSlug;
  return notFoundViewHtml(slug, home ? `?page=${home}` : '');
}
