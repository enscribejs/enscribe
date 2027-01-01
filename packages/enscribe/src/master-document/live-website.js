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
import { nameWhereNeeded, NO_FILE_TAB } from '../core/name-where-needed.js';
import { composeRel, fileStem } from '../core/paths.js';
import { ENSCRIBE_SLUG, ENSCRIBE_TITLE } from '../core/file-data-keys.js';
import { slugifyPage, titleName, tooLongForAName, uniqueId, wordsInASentence } from '../interpreter/lib/slugs.js';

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
 * @returns {{ page: object|null, said: string|null, at?: object }} the item that makes the home page, what is said of it,
 *   and the place of the item it is said at
 */
export function homePage(pages, again) {
  const pageOf = (item) => again.get(item)?.first ?? item;
  const items = pages.filter((item) => item.homepage === true);
  const marked = [...new Set(items.map(pageOf))];
  if (marked.length > 1) {
    const names = marked.map((p) => `"${p.title}"`);
    // Said at the first item marked that does not make the home page.
    const at = items.find((item) => pageOf(item) !== marked[0])?.place;
    return { page: marked[0], said: `the site's menu marks ${marked.length === 2 ? 'two' : marked.length} pages +homepage, ${names.slice(0, -1).join(', ')} and ${names.at(-1)}: the first, ${names[0]}, is the home page`, at };
  }
  const first = pages[0] ?? null;
  if (marked.length === 0 && first?.homepage === false) {
    return { page: first, said: `the site's menu marks its first page, "${first.title}", -homepage, and no page +homepage: "${first.title}" is the home page all the same; mark the home page +homepage`, at: first.place };
  }
  return { page: marked[0] ?? first, said: null };
}

/**
 * A website's menu read for its pages, the one reading both surfaces make (website.md, "Page identity", "The home page"):
 * the items that name a page's file again (pagesNamedAgain) and the home page (homePage). What each finds is said, in
 * that order, on the site's record at the item it is about (sayOnSite; website.md, "What a site says of itself"); a
 * reading given no record says nothing (the README's list of pages, the live folder's build).
 * @param {Array<object>} pages - the menu's pages, in its order (flattenNavPages)
 * @param {(page: object) => string|null} fileOf - an item's file, as pagesNamedAgain takes it
 * @param {{ record?: import('vfile').VFile|null, told?: (message: object) => void }} [o] - as sayOnSite takes them
 * @returns {{ again: Map<object, { first: object, said: string|null }>, home: object|null }}
 */
export function menuPages(pages, fileOf, o = {}) {
  const say = sayOnSite(o);
  const again = pagesNamedAgain(pages, fileOf);
  for (const [item, { said }] of again) if (said) say(said, MENU_NAMED_AGAIN, { place: item.place });
  const home = homePage(pages, again);
  if (home.said) say(home.said, MENU_HOME_PAGE, { place: home.at });
  return { again, home: home.page };
}

/**
 * How a website says a fact of itself, the one way both sites say one (website.md, "What a site says of itself";
 * delivery-modes.md, "Diagnostics"): a message of its kind on the site's `record` (the command's record of the site
 * built, the main file's run live), at the item of the menu it is about (`place`), or about a page's file (`file`, from
 * the site's top: a fact of the whole page names no line); `told(message)` is called with each (the live site prints it
 * there). Given no record, it says nothing.
 * @param {{ record?: import('vfile').VFile|null, told?: (message: object) => void }} o
 * @returns {(sentence: string, kind: string, at?: { place?: object, file?: string|null }) => void}
 */
export function sayOnSite({ record = null, told = () => {} } = {}) {
  return (sentence, kind, { place, file = null } = {}) => {
    if (!record) return;
    const message = record.message(sentence, file != null ? undefined : place, kind);
    if (file != null) message.file = composeRel(String(record.path ?? ''), file);
    told(message);
  };
}

/** The kinds of what a website says of its menu and of a page that cannot be read or made (website.md, "What a site
 *  says of itself"). */
export const MENU_NAMED_AGAIN = 'menu:named-again';
export const MENU_HOME_PAGE = 'menu:home-page';
export const PAGE_NOT_READ = 'page:not-read';
export const PAGE_NOT_MADE = 'page:not-made';

/** The one sentence of a page that cannot be read or made, on both sites: why, then that its page says so (the failed
 *  page, pageErrorViewHtml, at its address; website.md, "Always-render invariants"). */
export const pageFailed = (reason) => `${reason}; its page says so`;

/**
 * Every page of a website named, in the menu's order, for the built site and the live site alike (website.md, "Page
 * identity"; design-one-site-maker-1.md, step 2). A page's name is a name where a name is needed (nameWhereNeeded;
 * title.md, "Names where they are needed"): its `<meta slug>`, the author's words for this place; else its title; else
 * its label in the menu; else its file's name; else `page`, each as a name keeps it (slugifyPage; a title or a label
 * cut to a name's length, titleName). Its `<meta slug>` and its title are those its run records (ENSCRIBE_SLUG,
 * ENSCRIBE_TITLE), so no page is read again for its name; a page with no run, one written in the menu or one that was
 * not read, is named by its label. The site's "page not found" page has the name `not-found` first. A name another
 * page has already is changed, `-2`, `-3`, unless a `<meta slug>` gives it: that is never changed. Each item that names
 * a page's file again (`again`, pagesNamedAgain) takes its page's name. Each page's menu entry is given its name
 * (`slug`) and its own title (`ownTitle`, which an entry with no label shows).
 *
 * Each fact it finds is said once, in one sentence, on the site's `record` (sayOnSite; delivery-modes.md, "Diagnostics"): a message
 * of its kind about the page's file (a name is a fact of the whole page, so it names no line), or at the item's place in
 * the main file for a page with no file of its own; `told(message)` is called with each (the live site prints it). The
 * menu's own step asks it with no run and no record, and says nothing (website-structuring.js), so a page named by its
 * label has the same name there.
 *
 * @param {Array<{ entry: object, run?: import('vfile').VFile|null, file?: string|null }>} pages - in the menu's order:
 *   the menu's entry (flattenNavPages), the page's run, and its file from the site's top (null for none)
 * @param {{ again?: Map<object, { first: object }>, record?: import('vfile').VFile|null, told?: (message: object) => void }} [o]
 * @returns {Array<{ slug: string, pinned: boolean, title: string }>} for each page, in order: its name, whether its
 *   `<meta slug>` gives it, and the words a link to it with none of its own shows (nameWhereNeeded)
 */
export function settlePageNames(pages, { again = new Map(), record = null, told = () => {} } = {}) {
  const saying = sayOnSite({ record, told });
  const used = new Set([NOT_FOUND_SLUG]);
  const holders = new Map([[NOT_FOUND_SLUG, NOT_FOUND_PAGE]]);
  const named = pages.map(({ entry, run = null, file = null }) => {
    const fixed = run?.data?.[ENSCRIBE_SLUG] ?? null;
    const ownTitle = run?.data?.[ENSCRIBE_TITLE] ?? '';
    const label = entry.title ?? '';
    const written = fixed == null ? '' : slugifyPage(fixed);
    const fromTitle = { words: ownTitle, ...titleName(ownTitle) };
    const fromLabel = { words: label, ...titleName(label) };
    const base = nameWhereNeeded({
      written, title: fromTitle.name, other: fromLabel.name, file: entry.src == null ? null : slugifyPage(fileStem(entry.src)), fixed: 'page',
    });
    const pinned = written !== '';
    const byLabel = run == null;
    const say = (sentence, kind) => saying(sentence, kind, { place: entry.place, file });
    if (pinned && written !== fixed) say(nameWritten(fixed, written), 'page-name:written');
    let slug = base;
    if (used.has(base)) {
      if (pinned) say(`${holders.get(base)} has the name "${base}" already: a <meta slug> is never changed, so a link to "${base}" `
        + `leads to this page alone. To choose another name, change its <meta slug>.`, 'page-name:taken');
      else {
        slug = uniqueId(base, used);
        say(`${holders.get(base)} has the name "${base}" already: this page is named "${slug}". To choose another name, `
          + `${byLabel ? 'give it another label in the menu' : 'give it a <meta slug> or another title'}.`, 'page-name:taken');
      }
    } else used.add(base);
    // Who has a name, as a later page is told: a page by its file, or the name the menu writes for one it does not read.
    if (!holders.has(slug)) holders.set(slug, (file ?? entry.src) != null ? `the page "${file ?? entry.src}"` : `the menu's page "${wordsInASentence(label)}"`);
    // A name made from a title or a label too long for one is cut (titleName, #1054): said with the name written.
    const cut = pinned ? null : [fromTitle, fromLabel].find((from) => from.name === base && from.whole);
    if (cut) say(tooLongForAName(cut.words, slug, byLabel ? 'shorten its label in the menu' : 'give the page a <meta slug>'), 'page-name:cut');
    Object.assign(entry, { slug, ownTitle });
    return { slug, pinned, title: nameWhereNeeded({ title: ownTitle, other: label, file: entry.src, fixed: slug }) };
  });
  for (const [entry, { first }] of again) Object.assign(entry, { slug: first.slug, ownTitle: first.ownTitle });
  return named;
}

/** Who has the name `not-found` before any page: the site's "page not found" page (NOT_FOUND_SLUG). */
const NOT_FOUND_PAGE = 'the site\'s "page not found" page';

/** The one sentence of a `<meta slug>` written another way than a name keeps it (settlePageNames). */
const nameWritten = (fixed, name) => `its <meta slug="${fixed}"> gives the name "${name}": a name keeps lower-case letters and `
  + `digits, with a hyphen between words. Link to the page as <a ${name}>.`;

/**
 * A website page's name in its tab, where a name is needed (title.md, "Names where they are needed"; reply 97): the title
 * the page shows (`title`: its run's, or a book's page's tab, bookPageTab), else its menu label, else its own file's
 * name; never empty, so a tab never begins with " — ". The built site and the live site ask it.
 * @param {string} title
 * @param {object} page - the page's menu entry
 * @returns {string}
 */
export const pageTabName = (title, page) => nameWhereNeeded({ title, other: page.title, file: page.src, fixed: NO_FILE_TAB });

/**
 * A website page's tab (website.md, "Page head metadata"): the page's name, then the site's name; the home page's is the
 * site's name, else the page's. The built page's `<title>`, and the live site's tab as the reader moves from page to page
 * and from chapter to chapter (book-navigation.md, "One maker of a book's pages, built and live").
 * @param {string} name - the page's name in its tab (pageTabName)
 * @param {string|undefined} siteTitle - the site's main file's title
 * @param {boolean} home - the page shown is the home page (a home book's cover only)
 * @returns {string}
 */
export const siteTab = (name, siteTitle, home) => (home ? siteTitle || name : !siteTitle || name === siteTitle ? name : `${name} — ${siteTitle}`);

/** The tab of the site's "page not found" page, built and live, before the site's name. */
export const NOT_FOUND_TAB = 'Page not found';

/**
 * The name a page's own file is built at, without `.html` (spec-internal-links.md, "Output URLs"): the home page's
 * `index`, another's its main file's name (`thesis` for `thesis.emd`, `index` for `guide/index.emd`). A book's cover
 * stands there, so none of its chapters takes the name, in either phase of either site (#1125).
 * @param {string} main - the page's main file's name
 * @param {boolean} home - the page is the site's home page
 * @returns {string}
 */
export const pageFileStem = (main, home) => (home ? 'index' : fileStem(main));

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
