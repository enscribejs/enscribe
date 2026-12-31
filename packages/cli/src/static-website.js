// Static website build (#246 / #278). The static sibling of build-live.js: given a
// `<meta type=website>` master, walk its nav and emit a DIR-PER-PAGE static HTML site —
// a page → `<slug>/index.html`; the HOME page → the dist-root `index.html`; a page that is
// itself a `<meta type=book>` master → its per-chapter pages nested under the page's dir.
//
// PLACEMENT (a verify-first call): this lives beside build-live.js — a Node/fs, build-time
// module — NOT in master-document/, whose siblings (live-website.js, publish-pages.js) are
// browser-PURE (live-website.js is mounted in the browser). It FOLLOWS live-website.js's
// shape (the static counterpart of the live website) but, like build-live.js, owns the fs +
// asset side of a build, so the enscribe package stays browser-safe.
//
// RENDER MODEL (#300 slice 2 — COMPOSITION, replacing the #278 per-page-isolated model): the site is built
// by COMPOSITION over a merged site cross-reference registry — NOT by flattening every page to one page-scope
// assembly (the synthetic-`<book>` flatten the live SPA once used; removed in #320 — both surfaces now
// compose), and NOT by the per-page-ISOLATED render that bypassed the site registry (the #300 regression:
// a cross-page `<xref>` could not resolve, since each page was a separate pass). Two numbering/render phases,
// then a framing pass.
// PHASE 1 numbers each page in its OWN native
// scope — an article as an article, a book as a book (prepareBook) — and harvests its
// cross-reference registry, MERGING every anchor into ONE site registry (anchor → its NATIVE number + the
// page/chapter-page that owns it). PHASE 2 renders each page NATIVELY, written as the CLI single-document build
// writes a page (stringified for an article, publishBookPageBodies for a book), with the page's numbering registry
// pre-seeded to a read-through over the
// site registry — so a cross-page `<xref>` resolves to its target's native number — then rewrites the outbound
// cross-reference href to the owning page's file. Each page is framed by the ONE static website shell
// (composeWebsiteShellPage, #295). Nothing is flattened: books keep book numbering, articles keep article
// numbering, and cross-page cross-references resolve in every direction. Each phase reads each page, and the footer,
// through the engine's readPage, from the disk (website.md, "One reading of a page"). A website page passes only assetsDir, keeping
// its embed/dsl at the library defaults (a multi-page site does not inline KaTeX CSS into every page).

import { CliError } from './lib/cli-error.js';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync, statSync, lstatSync, readdirSync } from 'node:fs';
import { join, dirname, basename, posix } from 'node:path';
import { VFile } from 'vfile';
import {
  publishBookPageBodies,
  composeSiteRegistry,
  flattenNavPages,
  menuPages,
  nameWhereNeeded,
  NO_FILE_TAB,
  buildWebsiteTopBar,
  buildWebsiteSidebar,
  buildShellActions,
  composeWebsiteShellPage,
  makeFooter,
  FOOTER_NOT_SHOWN,
  siteFooterSource,
  documentTokensCss,
  siteLook,
  pageLook,
  lookTokensCss,
  collectDslNames,
  buildWebsiteDslHead,
  titleName,
  titleAsQuoted,
  resolvePageSlug,
  allocatePageSlug,
  rewriteCrossPageHrefs,
  siteOwnerOf,
  footerFolderOf,
  ownerOfPlace,
  sitePlacesOf,
  routesToAddresses,
  fileOfChapter,
  notFoundViewHtml,
  pageErrorViewHtml,
  NOT_FOUND_SLUG,
  readPage,
  EXHIBIT_WRAPPERS,
} from '@enscribejs/enscribe';
import { TAGS } from '@enscribejs/enscribe/core/html-tag';
import { ENSCRIBE_NAV_MODEL, ENSCRIBE_SITE_MENU, ENSCRIBE_PAGE_LINK_RESOLVER, ENSCRIBE_SITE_PLACES, ENSCRIBE_PLACES, ENSCRIBE_CONFIG, ENSCRIBE_FILES_READ, ENSCRIBE_LOADED_SOURCES, ENSCRIBE_LISTED_ADDRESSES, ENSCRIBE_SITE_LOOK, ENSCRIBE_PAGE_PLACE, ENSCRIBE_PAGE_NAMES, ENSCRIBE_TITLE } from '@enscribejs/enscribe/core/file-data-keys';
import { pageAddressOf, fromTheTop, lookedForFromTheTop, addressOfPath, namesAFile } from '@enscribejs/enscribe/core/paths';
import { readFailureReason, FILE_NOT_FOUND } from '@enscribejs/enscribe/core/read-failure';
import { readConfigBool } from '@enscribejs/enscribe/interpreter/lib/config-helpers';
import { buildDocumentPipeline, fromTheProjectTop } from './render-document.js';
import { diagnosticsScript } from './diagnostics.js';
import { filesOfReading, fileOfTheSite } from './lib/output-files.js';
import { landsOutside } from './lib/folder-names.js';
import { fileAt, readFileAt } from '@enscribejs/enscribe/interpreter/lib/file-at';
import { escapeHtmlAttr } from '@enscribejs/enscribe/core/escape-html';

/**
 * Where a website's page is built (spec-internal-links.md, "Output URLs — a page stands where its file stands"; #939;
 * Ariel, reply 79: "I think any rule that makes website layout more consistent and less fragile is the right move"): the
 * folder of the built site it stands in ('' at the top, `guide/`) and its file there. The one statement of a page's
 * place: every writer of an address asks it (readSitePages keeps it for each page):
 *   - a folder's page, `guide/index.emd`, at `guide/index.html`, whose address is `guide/`;
 *   - a page's own file, `guide/intro.emd`, at `guide/intro.html`;
 *   - the home page (homePage: the page an item marks `+homepage`, else the first of the menu) at the site's top,
 *     `index.html`, wherever its file stands;
 *   - a page written in the menu, or one named by a web address or whose file stands outside the site's folder (neither
 *     is read), at `<slug>.html` beside the main file;
 *   - a page whose file is not there where its name points: `drafts/missing.emd` at `drafts/missing.html`, `drafts` at
 *     `drafts/`, so that it meets no other page and keeps its address when its file comes.
 * The menu makes no folder: a page's place is its file's. A home page whose file stands in a folder of its own
 * (`home/index.emd`) is the one page built away from its folder: `here` is that folder (`home/`), whose files stand there
 * in the built site as in the site's folder, and the page writes each name from the site's top to it, as the footer
 * does (pageAddressOf).
 * @param {{ page: object, resolved: { sourcePath: string, pageDir: string }|null }} p - a page of the menu
 * @param {string} siteDir - the site's folder
 * @param {boolean} home - the page is the home page
 * @returns {{ folder: string, file: string, here?: string }}
 */
function pagePlace({ page, resolved }, siteDir, home) {
  const top = { folder: '', file: 'index.html' };
  const besideTheMain = { folder: '', file: `${page.slug}.html` };
  if (home && (page.src == null || !resolved)) return top;   // written in the menu, or not read: the site's top
  if (page.src == null || page.refused) return besideTheMain;
  if (!resolved) {
    const name = posix.normalize(String(page.src)).replace(/\/+$/, '');
    if (landsOutside(name) || name === '.') return besideTheMain;
    if (!/\.emd$/i.test(name)) return { folder: `${name}/`, file: 'index.html' };
    const at = posix.dirname(name);
    return { folder: at === '.' ? '' : `${at}/`, file: `${posix.basename(name, posix.extname(name))}.html` };
  }
  const folder = fromTheProjectTop(siteDir, resolved.pageDir);
  if (home) return folder === '' ? top : { ...top, here: `${folder}/` };
  const stem = basename(resolved.sourcePath).replace(/\.[^.]*$/, '');
  return { folder: folder ? `${folder}/` : '', file: stem === 'index' ? 'index.html' : `${stem}.html` };
}

/** A page's address from the folder it is built in, written as a web address (addressOfPath): a folder's page by the
 *  folder (`guide/`, '' at the top), a page's file by its name (`field%20notes.html`). */
const addressAt = ({ folder, file }) => addressOfPath(file === 'index.html' ? folder : `${folder}${file}`);

/**
 * A page's slug, settled the one way (#300): the three-tier resolver (resolvePageSlug: `<meta slug>`, else
 * `<meta title>`, else the menu's title), then allocatePageSlug against the slugs the site has already given
 * out. What it says on the way (a slug normalized, a duplicate) goes to `warnings`. The build asks it for each
 * page it renders, and pageAddresses for each page it lists (#829), so the two cannot give a page two names.
 *
 * @param {object} page - a nav page (flattenNavPages)
 * @param {string} source - the page's source ('' for a page written in the main file)
 * @param {Set<string>} usedSlugs - the slugs given out so far (this call adds the page's)
 * @param {string[]} warnings
 * @returns {{ slug: string, pinned: boolean, pageTitle: string }}
 */
function settlePageSlug(page, source, usedSlugs, warnings) {
  const { slug: baseSlug, pinned, title, ownTitle, rawMetaSlug, cutFrom } = resolvePageSlug({
    source, navTitle: page.title || page.slug, src: page.src,
  });
  // The menu's entry for the page shows its own title where the menu writes no label (website-nav-asset.js, menuName).
  page.ownTitle = ownTitle;
  const pageTitle = title || page.slug;  // display title for <a> auto-labels (resolver's title else slug)
  if (pinned && rawMetaSlug && baseSlug !== rawMetaSlug) {
    warnings.push(
      `page "${page.src}": <meta slug="${rawMetaSlug}"> was normalized to "${baseSlug}" — ` +
      `author internal links to it as <a ${baseSlug}> (slugs are lowercase letters, digits, hyphens).`,
    );
  }
  // A page named by its label in the menu has no file to give a <meta slug> or a title: one written in the menu, and one
  // that is not read (`source` null; readSitePages). Another label renames it.
  const byLabel = page.src == null || source == null;
  const who = page.src ? `"${page.src}"` : `the menu's page "${titleAsQuoted(page.title)}"`;
  // #300: a duplicate slug is said, and the build completes.
  const slug = allocatePageSlug(baseSlug, pinned, usedSlugs, (kind, s) => {
    warnings.push(
      kind === 'pinned'
        ? `duplicate pinned slug "${s}" (<meta slug>) on "${page.src}" — not renamed; links to it are ` +
          `ambiguous and won't resolve, but the build completes`
        : `duplicate page slug "${s}" — ${who} disambiguated; ` +
          `${byLabel ? 'give it another label in the menu' : 'give it a distinct <meta slug=…> or title'} so the public URL is stable`,
    );
  });
  // #1054: a name made from a long title is cut (titleName); the run says so, once, with the name it wrote.
  if (cutFrom) {
    const choose = byLabel ? 'give it a shorter label in the menu' : 'give it a <meta slug>';
    warnings.push(`${page.src ? `page ${who}` : who}: its title is too long for a name: the page is named "${slug}". To choose the name, ${choose}.`);
  }
  return { slug, pinned, pageTitle };
}

// A page's name in its tab, where a name is needed (title.md, "Names where they are needed"; reply 97): the title the
// page shows (`title`: its run's, or what its book's page writer gave a book's page), else its menu label, else its own
// file's name. Never empty, so a tab never begins with " — ".
const pageTabName = (title, page) => nameWhereNeeded({ title, other: page.title, file: page.src, fixed: NO_FILE_TAB });

/**
 * A website's menu: its master read through the document pipeline, which builds the nav model (#246). The
 * build's first step, shared with pageAddresses (#829). `given`: the files the command fetched (#761).
 * @returns {{ proc: object, file: VFile, entries: Array }}
 */
function readSiteMenu(masterSource, masterDir, given = null, masterName = 'index.emd') {
  const proc = buildDocumentPipeline({ assetsDir: masterDir });
  // Named for the site's main file, which the menu's text given to a page names in its places (#974).
  const file = new VFile({ path: join(masterDir, masterName), value: masterSource, data: { [ENSCRIBE_SITE_MENU]: true, ...(given ? { [ENSCRIBE_LOADED_SOURCES]: given } : {}) } });
  proc.runSync(proc.parse(masterSource), file);
  return { proc, file, entries: file.data?.[ENSCRIBE_NAV_MODEL]?.entries ?? [] };
}

/**
 * Every page of a website, read and named, and the place the build writes it at (#300; shared by #829). In the
 * menu's order, each page's source is found (a page written in the main file has none; a page whose source cannot
 * be read is `failed`, as the build gives it an error page at its place, and is named from the menu's title); then its
 * slug is settled (settlePageSlug) and the nav model takes it; then each page's place is its file's (pagePlace), the home
 * page (homePage) at the site's top where its text stands there. The build reads its pages through this, and
 * pageAddresses lists them through it, so the README's links to the site's pages and the built site cannot disagree.
 * What settling a slug says is handed back per page (`slugWarnings`), for the build to say where it always has. An item
 * that names a page's file again makes no page (pagesNamedAgain): its link leads to the page, and what is said of it,
 * that the text after it is not shown, is handed back (`said`), with what is said of the home page.
 *
 * @returns {{ pages: Array<{ page, resolved, source, failed, slug, pinned, pageTitle, slugWarnings, at, home }>, homeSlug: string, placeOfPage: Map<string, { folder: string, file: string }>, said: string[] }}
 */
function readSitePages(entries, masterDir) {
  const usedSlugs = new Set([NOT_FOUND_SLUG]);   // #404: `not-found` is reserved for the not-found page
  const named = (page, resolved, source) => {
    const slugWarnings = [];
    const settled = settlePageSlug(page, source, usedSlugs, slugWarnings);
    page.slug = settled.slug;                      // remap the nav model → the unified slug is the page's identity
    return { page, resolved, source, failed: false, ...settled, slugWarnings };
  };
  // A page that is not read is named as the others are, from the menu's title (it has no source), so that no other page
  // takes its name, as the live page names it (website.md, "Page identity").
  const unread = (page, more = {}) => ({ ...named(page, null, null), failed: true, ...more });
  // An item that names a page's file again makes no page; it takes the page's slug, below (menuItems).
  const { items, resolvedOf, again, home, said } = menuItems(entries, masterDir);
  const pages = items.filter((page) => !again.has(page)).map((page) => {
    // #417: an inline `<item | Title>` page has no file: its body is in the main file; its slug derives from the nav title.
    if (page.src == null) return named(page, { sourcePath: join(masterDir, `${page.slug || 'index'}.emd`), pageDir: masterDir }, '');
    // A page named by a web address is not read (#1050): the website's step gave it the rule's sentence.
    if (page.refused) return unread(page);
    const resolved = resolvedOf.get(page);
    if (!resolved) return unread(page);
    // A page whose file stands outside the site's folder has no place in the built site (spec-internal-links.md, "Output
    // URLs"; a build writes only into its own output, #910), as the live copy does not hold it: it is not read.
    if (landsOutside(fromTheProjectTop(masterDir, resolved.sourcePath))) return unread(page, { outside: true });
    return named(page, resolved, readFileSync(resolved.sourcePath, 'utf8'));
  });
  // Each item named again takes the slug its page settled, so its link in the menu leads there, and its page's title.
  for (const [page, { first }] of again) Object.assign(page, { slug: first.slug, ownTitle: first.ownTitle });
  // Each page's place (pagePlace), its own (`at`); and by its slug, for the links to it (a pinned slug two pages share
  // leads to the later one, website.md).
  const placed = pages.map((p) => ({ ...p, home: p.page === home, at: pagePlace(p, masterDir, p.page === home) }));
  return { pages: placed, homeSlug: home?.slug, placeOfPage: new Map(placed.map((p) => [p.page.slug, p.at])), said };
}

/**
 * A website's menu items, in its order, each with its file, found once (resolvePageSource), and the menu read for its
 * pages (menuPages): the items that name a page's file again (spec-internal-links.md, "A file is one page"), the home
 * page (website.md, "The home page") and what both say. An item's file is the file of the site's folder it leads to, or,
 * for one that is not there, the name it writes, from the site's top; a page written in the menu (#417) and one named by
 * a web address (#1050) name none. The site's build reads its pages through it (readSitePages), and so does the live
 * folder's reading (build-live.js, readLiveDocument), so the two hold the same pages.
 * @param {Array} entries - the menu's nav model (its entries)
 * @param {string} masterDir - the site's folder
 * @returns {{ items: Array<object>, resolvedOf: Map<object, { sourcePath: string, pageDir: string }|null>, again: Map<object, { first: object, said: string|null }>, home: object|null, said: string[] }}
 */
export function menuItems(entries, masterDir) {
  const items = flattenNavPages(entries);
  const resolvedOf = new Map(items.filter((page) => page.src != null && !page.refused).map((page) => [page, resolvePageSource(masterDir, page.src)]));
  const read = menuPages(items, (page) => (resolvedOf.has(page)
    ? fromTheProjectTop(masterDir, resolvedOf.get(page)?.sourcePath ?? join(masterDir, page.src)) : null));
  return { items, resolvedOf, ...read };
}

/**
 * Each page of a website and its place on the built site, in the menu's order, without rendering a page (#829): the
 * README's links to the site's pages are made from it, and its words from the home page's file. It reads the site as
 * the build does (readSiteMenu, readSitePages). `address`: the page's address from the site's top ('' for the home page,
 * `guide/`, `notes/intro.html`); `folder` and `file`: the folder it is built in ('' at the top) and its file there;
 * `home`: the page is the home page (homePage); `sourceFile`: the file it is written in, from the site's folder, or null
 * for a page that has none it reads (one written in the menu, one that is not read).
 *
 * @param {{ masterSource: string, masterDir: string }} o
 * @returns {Array<{ slug: string, title: string, address: string, folder: string, file: string, home: boolean, sourceFile: string|null }>}
 */
export function pageAddresses({ masterSource, masterDir }) {
  const { entries } = readSiteMenu(masterSource, masterDir);
  if (flattenNavPages(entries).length === 0) throw new CliError('website master has a <meta type=website> but no nav pages');
  const { pages } = readSitePages(entries, masterDir);
  return pages.map(({ page, pageTitle, at, home, resolved, failed }) => ({
    slug: page.slug, title: pageTitle ?? page.title ?? page.slug, address: addressAt(at), folder: at.folder, file: at.file, home,
    sourceFile: page.src == null || failed ? null : fromTheProjectTop(masterDir, resolved.sourcePath),
  }));
}

/**
 * Resolve a nav `<item src>` to a renderable source file — the #278 page-body model. NO
 * resolver existed before (verify-first): a bare `src="home"` pointing at the page-directory
 * `home/` (whose body is `home/index.emd`) is what makes the live copy-path throw EISDIR.
 *
 *   <src> is a directory      → <src>/index.emd   (the page-directory body)
 *   <src>.emd exists          → <src>.emd         (a flat page)
 *   <src> is itself a file    → <src>             (src already carried its extension)
 *
 * `pageDir`, the folder the page reads the names it writes in, is its file's folder in every case, however the main file
 * names it (master-document.md §Path resolution, "A website's page reads from its own file's folder"; #1068, #969).
 *
 * @returns {{ sourcePath: string, pageDir: string }|null} null if unresolved.
 */
export function resolvePageSource(masterDir, src) {
  const direct = join(masterDir, src);
  if (existsSync(direct) && statSync(direct).isDirectory()) {
    const idx = join(direct, 'index.emd');
    if (existsSync(idx)) return { sourcePath: idx, pageDir: direct };
    // A directory without index.emd is not itself a page body — fall through to a sibling
    // `<src>.emd` rather than failing here (so a `mybook/` chapter dir does not shadow a `mybook.emd`).
  }
  if (existsSync(`${direct}.emd`)) return { sourcePath: `${direct}.emd`, pageDir: dirname(direct) };
  if (existsSync(direct) && statSync(direct).isFile()) return { sourcePath: direct, pageDir: dirname(direct) };
  return null;
}

/**
 * Where a website page's include chain begins and what it compares names from (#630, #1060; master-document.md
 * §Recursion and cycles): its main file's name, and the folder its names are read in, from the site's top. The one
 * statement of both, for the build of the site, the source it publishes beside a page, the live build and the live
 * page it writes (`enscribe-pages`).
 * @param {string} masterDir - the site's folder.
 * @param {{ sourcePath: string, pageDir: string }} resolved - the page, as resolvePageSource found it.
 * @returns {{ main: string, folder: string }}
 */
export function pageReading(masterDir, resolved) {
  return { main: basename(resolved.sourcePath), folder: fromTheProjectTop(masterDir, resolved.pageDir) };
}

// #408, #1088: what a built page names is what the built site holds of it (website.md, "What a website's outputs hold"):
// every file a page shows or links to either ships at its place (so the URL-depth resolution is correct by construction —
// the file lands exactly where the page's address points) or produces a visible build warning, and no other file of its
// folder ships. The files a page shows and links to are the names its page writer wrote as a `src` and an `href` (the
// run's ENSCRIBE_PAGE_NAMES, #625), in the one list (lib/output-files.js): each read from the page's folder, or the
// site's for a name from `/`, and placed by `placeOf`.

const PICTURE = /\.(?:png|jpe?g|gif|svg|webp|avif)$/i;

/**
 * The mark of a page: it changes with whatever a visitor sees there (#469), so by it a change made on a page that has been
 * published anew since is known (delivery-modes.md §"An editor on a built page"). It is made from the page's content as built,
 * which holds what came from other pages and from files the page reads, and the bytes of the pictures it shows.
 * @param {string} html - the page's content
 * @param {{ shown: string[], linked: string[], pdfs: Map<string, string> }} names - the files the page shows and links to,
 *   as its page writer listed them (#625)
 * @param {string} baseDir - the folder its pictures are named from
 * @param {string} siteDir - the site's folder, where a name from `/` is read
 */
function markOf(html, names, baseDir, siteDir) {
  const seen = createHash('sha256').update(html);
  const { shown, linked, pdfs } = names;
  for (const name of [...shown, ...linked.filter((n) => PICTURE.test(n))]) {   // a drawing in the page shows a picture by `href`
    // A picture in PDF is shown from the SVG made of it: the PDF's bytes are its picture's (#907).
    const named = pdfs.get(name) ?? name;
    const file = fileAt(baseDir, named, siteDir);   // a web address, read in the page's folder, or the site's from `/` (#625)
    if (file !== null && existsSync(file)) seen.update(name).update(readFileSync(file));
  }
  // 16 characters of base64url hold 96 bits of the hash: a page published anew gets the old page's mark by chance about
  // once in 2^96, and the mark stays short in the page's head.
  return seen.digest('base64url').slice(0, 16);
}

/**
 * The files a page shows and links to, to copy into the built site (the one list, lib/output-files.js): each one there at
 * its place, beside the page, or from the built site's top for a name from `/`; each one not there, or with no place
 * inside the built site, said. What a page reads is in the page.
 * @param {{ shown: string[], linked: string[], pdfs: Map<string, string> }} names - as its page writer listed them
 * @param {string} baseDir - the page's folder
 * @param {string} siteDir - the site's folder, where a name from `/` is read
 * @param {string} destPrefix - the page's folder in the built site
 * @param {Set<string>} shipped - each place and file listed already: a file is listed once for a place, and said once
 * @param {string[]} warnings
 * @param {string} label - the page, as a warning names it
 * @param {string} by - the file that names them, from the site's folder
 * @param {Map<string, string>} pageOfSource - each page's source file → the place its page is built at
 * @returns {import('./lib/output-files.js').OutputFile[]}
 */
function filesToCopy(names, baseDir, siteDir, destPrefix, shipped, warnings, label, by, pageOfSource) {
  const out = [];
  for (const f of filesOfReading(names, { dir: baseDir, top: siteDir, folder: destPrefix, by, kinds: ['shown', 'linked'] })) {
    // A name a page links to that is no file of the site's folder is left as it is: it may be a page's address, which the
    // build writes (`exhibit.html`, a book's chapter page; `paper/`, a page). So is a link to a page by its address where
    // that is its source's name too (a page written in HTML, `about.html`): the link is the page, not a file to copy.
    if (f.kind === 'linked' && (f.there !== 'file' || pageOfSource.get(f.from) === f.to)) continue;
    // Each name is a web address (#625): read in the page's folder (the site's, for a name from `/`), and placed where a
    // browser asks for it, the name read in the page's place in the site (lib/folder-names.js). Null: a place outside the
    // built site. Two different files at one place stay two entries, so that the command stops on them (checkPlaces).
    const key = `${f.to ?? `${destPrefix}${f.name}`}\0${f.from}`;
    if (shipped.has(key)) continue;
    shipped.add(key);
    const named = f.pdf ?? f.name;
    // A picture in PDF (#907, "A picture in PDF"): its SVG is made where the page is placed, of the PDF, and within the
    // site, as any file the page shows is placed.
    // #408: a file shown that is not there is said, never a silent 404.
    // One named from `/` is said with where it was looked for, and what the author can do (#625).
    if (f.there !== 'file') {
      warnings.push(`page "${label}": referenced asset "${named}" not found under ${fromTheTop(named) ? siteDir : baseDir}${lookedForFromTheTop(named)} — the emitted page will 404 ${f.pdf === undefined ? 'it' : 'its picture'}`);
    // A file whose place would stand outside the built site is said and not placed: a build writes only into its own
    // output (delivery-modes.md, "The files a static page shows travel beside it"; #910).
    } else if (f.to === null) {
      warnings.push(`page "${label}" names ${named}, which would stand outside the built site: ${f.pdf === undefined ? 'it is not copied' : 'its picture is not made'}`);
    } else out.push(f);
  }
  return out;
}

// #295: the per-page-type composition (composeArticlePage / decorateBookPage) is retired. ONE
// shell (composeWebsiteShellPage) now frames every page — the universal head + the sticky top
// nav (the outer frame) + the page's content fragment in `.content`. The book top nav is visible
// by construction (no `replace(/<body…>/, …)` to mis-splice the bar into a CSS comment in <head>).

/**
 * Build the whole static site from a website master.
 *
 * @param {object} opts
 * @param {string} opts.masterSource - the `<meta type=website>` master .emd source
 * @param {string} opts.masterDir    - the master's directory (page srcs resolve relative to it)
 * @param {string} opts.defaultCss   - default.css text, inlined into each page
 * @param {string} [opts.siteBaseUrl] - where the site is published (#824: `--site-url`), ending in `/` (the command's
 *   siteAddress adds it); with it, and the site's assets/icon-512.png, a shared page names its picture (#727: no
 *   default address)
 * @param {import('vfile').VFile} [opts.record] - the site's record (delivery-modes.md, "Diagnostics"): what the build says of
 *   the whole site goes on it, the footer not shown among it (makeFooter); a new one, named by the main file, if none
 * @returns {{ pages: Map<string,string>, files: Map<string,string>, editable: boolean, assets: import('./lib/output-files.js').OutputFile[], own: Map<string,string>, warnings: string[], record: import('vfile').VFile, site: object }}
 *   pages: outputPath → HTML; editable: the author asks for an editor on the pages (#719), and files: what is written
 *   beside them for it, outputPath → text; assets: the files to copy, of the one list (the files the pages show and link
 *   to, the footer's, the icon); own: each place the build writes itself (a page, a chapter page, a file for the editors)
 *   → what it is, in words; warnings: non-fatal diagnostics, which the command puts on `record`; record: the site's record;
 *   site: what a one-file copy of a page carries of the site (#824): its references (each page's place and each
 *   target's), the source each page is written in, and its look (theme, light or dark, the width and `wide` its main file sets).
 */
// #719 (notes/specs/delivery-modes.md, "An editor on a built page"): what the pages of a site with `<config editable />`
// load for their editor. The first three stand at the site's root; the source stands beside the page.
export const EDITOR_FILES = { engine: 'enscribe.browser.global.js', editor: 'editor-codemirror.js', styles: 'enscribe-shell.css' };
const REFERENCES_FILE = 'enscribe-references.json';
const SOURCE_FILE = 'enscribe-source.json';
// The source published beside a page for its editor (delivery-modes.md, "An editor on a built page"): `enscribe-source.json`
// beside a folder's page, `<name>.enscribe-source.json` beside a page built from its own file, as such pages share a folder.
const sourceNameAt = ({ file }) => (file === 'index.html' ? SOURCE_FILE : `${file.replace(/\.html$/, '')}.${SOURCE_FILE}`);

/**
 * A page's source: its main file and every file it reads, by its one name, as text. The run's record names them
 * (#626). A file that could not be read is there too, with the reason in plain words: the computer's own words
 * name a folder of the author's (#574).
 * @param {object} page - the pageData entry
 * @param {object} file - the run file the page was rendered with
 * @returns {Record<string, string|{error: string}>}
 */
function sourceFiles({ source, resolved }, file, siteDir) {
  const files = { [basename(resolved.sourcePath)]: source };
  for (const [name, read] of file.data[ENSCRIBE_FILES_READ] ?? []) {
    if (name in files) continue;
    if (typeof read.content === 'string') files[name] = read.content;
    else if (read.error != null) files[name] = { error: read.error };   // already plain: the one reader's words (core/read-failure.js)
    else if (read.document) {
      // The file assembly read: the name read as a web address in the page's folder, or the site's for a name from `/`
      // (interpreter/lib/file-at.js, #625).
      try { files[name] = readFileAt(resolved.pageDir, name, siteDir); } catch (err) { files[name] = { error: readFailureReason(err) }; }
    }
  }
  return files;
}

// #393/W12 — per-page head metadata (icon links, meta description, OpenGraph/Twitter cards), under the rule of #727
// (website.md, "Page head metadata"): a build puts on a page only what it made or was told of. The icons are the
// site's own files, in the assets/ folder beside its main file (the command copies that folder whole); a page links
// each one the site has, and none it does not.
const SITE_ICONS = [
  { file: 'favicon.svg', link: (href) => `<link rel="icon" href="${href}" type="image/svg+xml">` },
  { file: 'favicon.ico', link: (href) => `<link rel="icon" href="${href}" sizes="any">` },
  { file: 'apple-touch-icon.png', link: (href) => `<link rel="apple-touch-icon" href="${href}">` },
];
// The shared picture is the ONE head field that cannot be depth-relative (a crawler fetches it out of page context),
// so it needs the site's address: a page names it only when the build was told the address (`--site-url`, #824) and
// the site has the picture. There is no default address: a site not told its own names no picture.
const SHARED_PICTURE = 'icon-512.png';

/**
 * The site's own assets folder (#727): `assets/` beside the site's main file, which the command copies whole into the
 * built site, and the names of the files at its top, as written there. The one place that says where it is: the build
 * reads it for the icons and the shared picture, and the command copies the folder it names, a link as the file it
 * points to, so every name a page links is a file the built site holds. A site with no such folder has none.
 * @returns {{ dir: string|null, files: Set<string> }}
 */
function readSiteAssets(masterDir) {
  const dir = join(masterDir, 'assets');
  let kind;
  try { kind = statSync(dir); } catch {
    // Not there, or a link to nothing: a site with no assets folder has none, and a link to nothing is said (reply 22).
    let link = false;
    try { link = lstatSync(dir).isSymbolicLink(); } catch { /* not there */ }
    return { dir: null, files: new Set(), said: link ? 'assets is a link that points to nothing, so it was not copied' : null };
  }
  if (!kind.isDirectory()) return { dir: null, files: new Set(), said: 'assets is not a folder, so it was not copied' };
  let names;
  try { names = readdirSync(dir); } catch (e) { throw new CliError(`cannot read ${dir}: ${readFailureReason(e)}`); }
  const isFile = (name) => { try { return statSync(join(dir, name)).isFile(); } catch { return false; } };
  return { dir, files: new Set(names.filter(isFile)), said: null };
}

/** The elements an exhibit stands in: a paragraph inside one is the exhibit's, not the page's prose. */
const EXHIBITS = new Set(EXHIBIT_WRAPPERS);

/** A meta-description derived from a rendered page's first prose paragraph: the first `<p>…</p>`
 *  that stands outside every exhibit (a figure's title or words, a box's, a table's are the exhibit's;
 *  `EXHIBIT_WRAPPERS`, website.md "Page head metadata", #992), its text with inline tags stripped, the
 *  handful of entities the renderer emits decoded, whitespace collapsed, and truncated at a word boundary
 *  to ~155 chars. '' when the page has no such paragraph — the caller then omits the description tags
 *  rather than emitting a weak one. */
function firstParagraphText(contentHtml) {
  const html = String(contentHtml);
  let inExhibit = 0;   // how many exhibits are open where the walk stands
  let open = null;     // the paragraph's opening tag, once found
  let close = null;    // the paragraph's next tag: its closing tag
  for (const m of html.matchAll(TAGS)) {
    const name = m[3]?.toLowerCase();
    if (EXHIBITS.has(name)) inExhibit += m[2] ? -1 : 1;
    else if (name === 'p' && open) { close = m; break; }
    else if (name === 'p' && !m[2] && inExhibit === 0) open = m;
  }
  if (!open || !close) return '';
  let text = html.slice(open.index + open[0].length, close.index)
    .replace(TAGS, '')                                         // strip inline tags (cross-reference/cite anchors, emphasis, …)
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ').trim();
  // A search engine shows about 155 characters of a page's description, so it is cut there, at the end of a word.
  if (text.length > 155) text = text.slice(0, 155).replace(/\s+\S*$/, '') + '…';
  return text;
}

/** Compose the extra `<head>` tags for one page: the links to the icons the site has (`icons`, depth-relative via
 *  `up`), a meta description (omitted when empty), and OpenGraph/Twitter cards, with the shared picture only when
 *  there is one (`picture`, an absolute address, or null). Every attribute value is escaped. */
function buildHeadMeta({ up, description, ogTitle, siteName, icons, picture }) {
  const desc = escapeHtmlAttr(description);
  const lines = [
    ...icons.map((icon) => icon.link(`${up}assets/${icon.file}`)),
    `<meta property="og:type" content="website">`,
    ...(siteName ? [`<meta property="og:site_name" content="${escapeHtmlAttr(siteName)}">`] : []),
    `<meta property="og:title" content="${escapeHtmlAttr(ogTitle)}">`,
    ...(picture ? [`<meta property="og:image" content="${escapeHtmlAttr(picture)}">`] : []),
    `<meta name="twitter:card" content="summary">`,
    `<meta name="twitter:title" content="${escapeHtmlAttr(ogTitle)}">`,
    ...(picture ? [`<meta name="twitter:image" content="${escapeHtmlAttr(picture)}">`] : []),
  ];
  if (description) {
    lines.push(
      `<meta name="description" content="${desc}">`,
      `<meta property="og:description" content="${desc}">`,
      `<meta name="twitter:description" content="${desc}">`,
    );
  }
  return lines.join('\n');
}

export function buildStaticWebsite({ masterSource, masterDir, masterName = 'index.emd', defaultCss, siteBaseUrl = null, diagnostics = null, given = null, onRun = null, reader = { ran: () => {} }, record = new VFile({ path: join(masterDir, masterName) }) }) {
  // `record`: the site's record (delivery-modes.md, "Diagnostics"), what this build says of the whole site; the command
  // gives its own and prints it. The footer not shown is said there (makeFooter); the build's other sentences are still
  // handed back as `warnings`, which the command puts on the same record.
  // The files the command fetched for the site, by address (#944, #761): every page's run reads with them, and the
  // menu's run. `onRun(file)` is called on each run's file once it has run, before its messages are said and before a
  // page lists them: the command adds its note of what it fetched there (cli.js, readFetching).
  // `reader` is the command's loop's (readFetching): each page's read tells it what the run missed (readPage).
  const givenFiles = given ? { [ENSCRIBE_LOADED_SOURCES]: given } : {};
  const warnings = [];
  // #727: the icons the site has, and its shared picture only at the address the build was told.
  const siteAssets = readSiteAssets(masterDir);
  if (siteAssets.said) warnings.push(siteAssets.said);
  const icons = SITE_ICONS.filter((icon) => siteAssets.files.has(icon.file));
  const picture = siteBaseUrl && siteAssets.files.has(SHARED_PICTURE) ? `${siteBaseUrl}assets/${SHARED_PICTURE}` : null;

  // 1. Parse the master → the S1 nav model on file.data. (Nav-model extraction, not a page render —
  //    it just needs the structuring pass; it shares the one pipeline constructor all the same.)
  const { proc: navProc, file: navFile, entries } = readSiteMenu(masterSource, masterDir, given, masterName);
  onRun?.(navFile);
  // Surface the nav-parse diagnostics — website-structuring raises real ones (a pipe-label nav-group,
  // a zero-entry nav; a duplicate page slug is said below, where each page's slug is settled). They live on navFile.messages. Through the
  // diagnostics seam when the caller passed one (#402 — this loop was the seam's one pre-existing
  // ancestor, the audit's "one exception"); the legacy warnings[] account otherwise (callers and
  // tests without a collector).
  if (diagnostics) {
    diagnostics.report(navFile);
  } else {
    for (const m of navFile.messages ?? []) {
      warnings.push(m.ruleId ? `nav: ${m.ruleId}: ${m.reason}` : `nav: ${m.reason ?? m}`);
    }
  }
  const pages = flattenNavPages(entries);
  if (pages.length === 0) throw new CliError('website master has a <meta type=website> but no nav pages');

  // 2. PRE-PASS (#300/#299 slice 1): a page's SLUG is its stable identity, via the ONE three-tier
  //    resolver (resolvePageSlug — the single home in website-structuring.js, retiring this file's
  //    private META_SLUG_RE + inline title fallback): (1) `<meta slug>`, else (2) `<meta title>`,
  //    else (3) the nav menu title, through the one rule (titleName, #1054). We harvest every page up front (so
  //    an `<a {slug}>` can target ANY page), REMAP the nav model's page.slug to it (so the chrome and every link key use
  //    it uniformly; the page's place is its file's, pagePlace), and build slug → {title, isDerived, src}.
  //    Collisions are ALWAYS-RENDER (allocatePageSlug; never a build error): a derived (tier 2/3)
  //    duplicate uniquifies + warns; a pinned `<meta slug>` duplicate is NOT renamed — it warns and
  //    its links are ambiguous (the per-link non-resolution is #299 slice 3), but the build completes.
  const pageData = [];                 // [{ page, resolved, source, slug, at }] in nav order
  const failedPages = [];              // #405: [{ slug, title, reason, at }] — each ships an error page at its place
  const pageInfo = new Map();          // slug → { title, isDerived, src }
  // Each page read and named, and its place (readSitePages, shared with pageAddresses, #829). #404: `not-found` is
  // RESERVED as a slug — the lazy not-found page's route — so a page titled "Not Found" is uniquified to `not-found-2`
  // etc. The not-found page itself emits at `not-found/index.html`; a page whose file stands there would meet it, which
  // the check of one file at one place stops (claim, below).
  const site = readSitePages(entries, masterDir);
  warnings.push(...site.said);   // an item that names a page's file again: the text after it is not shown; the home page
  for (const { page, resolved, source, failed, outside, slug, pinned, pageTitle, slugWarnings, at } of site.pages) {
    warnings.push(...slugWarnings);   // what settling its name said, a page that cannot be read too
    if (page.src != null && failed) {
      // #405: the page cannot be read — it degrades to an ERROR PAGE AT ITS OWN ADDRESS
      // (the decision: never a silent skip, never a chrome link into a 404). Its name is settled
      // from the menu's title (readSitePages); the stub emits after the render loop.
      // The page's file is not there: the one wording, as the live site says it (principles.md; #919). A page named by
      // a web address says the rule's sentence instead (#1050), and one whose file stands outside the site's folder says so.
      const reason = page.refused ?? (outside ? `could not load <item src=${page.src}>: its file stands outside the site's folder`
        : `could not load "${page.src}": ${FILE_NOT_FOUND}`);
      warnings.push(`${reason} — its address ships the failed-page view`);
      failedPages.push({ slug: page.slug, title: pageTabName(page.ownTitle, page), reason, at });   // its tab: the page's name
      continue;
    }
    pageInfo.set(slug, { title: pageTitle, isDerived: !pinned, src: page.src });
    // Each phase reads the page anew through readPage (website.md, "One reading of a page").
    pageData.push({ page, resolved, source, slug, at });
  }
  // #405: an all-pages-failed site still BUILDS — shell + a failed-page stub per nav entry +
  // the loud summary (never a crash, never empty silence). Only a genuinely empty nav —
  // nothing resolvable AND nothing that failed — is a hard authoring error.
  if (pageData.length === 0 && failedPages.length === 0) throw new CliError('website master <nav> has no resolvable pages');

  // 3. A page stands where its file stands (pagePlace; spec-internal-links.md, "Output URLs"); the home page (homePage)
  //    at the dist root where its text stands there. Keyed on meta-slugs (remapped above).
  const homeSlug = site.homeSlug;
  // The site's name: its main file's title, or none (website.md, "Page head metadata"; Ariel, 31 December 2026). The bar
  // shows it; a page's tab says it after the page's name (pageTabName), and the home page's tab is it, else the page's.
  const siteTitle = navFile.data[ENSCRIBE_TITLE];   // as the run that read the menu read it
  const pageAt = (slug) => site.placeOfPage.get(slug);   // { folder, file }
  const isPage = (slug) => site.placeOfPage.has(slug);

  // Links are path URLs RELATIVE to the current page's depth: a folder's page by its folder (`guide/`), a page's file by
  // its name (`notes/intro.html`). Two link layers:
  //   - the chrome's `?page=slug` (live-SPA router form) → the target's address (staticize, PASS 2);
  //   - an authored `<a {slug}>` internal link, the <a> handler's `<a data-page-slug="X">` marker
  //     → the target's address, auto-labelled with the target's TITLE when the link has no text
  //     (makePageLinkResolver, injected on file.data per page in PHASE 2 — the engine resolves the marker
  //     IN-TREE at render time via resolvePageSlugLinksInTree, so a nested-element/link label is walked
  //     structurally, never regex-captured, and no HTML is re-parsed: 1-G / #318).
  // ALWAYS-RENDERS (1-G / 2-C, the always-render decision): a `<a {slug}>` to a missing page DEGRADES —
  // the label text stays, the live href is dropped, and the `xref-error` marker class flags it — and the
  // build COMPLETES with a warning, never a thrown build. A link to a DERIVED (un-pinned) slug warns.

  // The way up from a page at `outPath` to the dist root (`''` at the top, `../` one folder down).
  const upFrom = (outPath) => '../'.repeat((outPath.match(/\//g) || []).length);
  // The depth-relative path from a page at `outPath` to a target slug's address, or to one of its book's chapter pages
  // (`stem`), which stand in its folder. Shared by the `?page=` chrome rewrite (staticize) and the `<a {slug}>` resolver,
  // so the dist-root walk has one home.
  const relToFor = (outPath) => {
    const up = upFrom(outPath);
    return (slug, stem = null) => {
      const at = pageAt(slug);
      const to = stem ? `${addressOfPath(at.folder)}${stem}.html` : addressAt(at);
      return to === '' ? (up || './') : `${up}${to}`;
    };
  };

  // Build the authored `<a {slug}>` internal-link resolver for a page rendered at `outPath` (#318). It is
  // INJECTED on the page's file.data (ENSCRIBE_PAGE_LINK_RESOLVER) and the engine runs it over the in-memory
  // hast `<a data-page-slug>` markers at render time — no post-serialize re-parse. A resolvable slug → its
  // depth-relative URL (+ the target's title when the authored label is empty); a missing slug → DEGRADE
  // (the engine drops the href + flags `xref-error`, the label stays); a derived (un-pinned) slug → warn.
  // `<a page#place>` (spec-internal-links.md, "A link to a place"): the page's URL with `#place` after it, or the
  // chapter page of a book that holds the place; the engine says a place the page does not hold.
  const makePageLinkResolver = (outPath, currentSlug, say = (m) => warnings.push(m)) => {
    const relTo = relToFor(outPath);
    return (slug, { empty, place = null }) => {
      if (!isPage(slug)) {
        say(`"${currentSlug}": <a ${slug}> → no page has slug "${slug}" — link rendered inert (always-renders)`);
        return { broken: true, label: empty ? slug : undefined };
      }
      const info = pageInfo.get(slug);
      if (info?.isDerived) {
        say(
          `"${currentSlug}": <a ${slug}> resolves to a DERIVED slug (from "${info.src}"'s title) — pin ` +
          `<meta slug="${slug}"> there so a title rename does not silently break the link`,
        );
      }
      const owner = place != null ? ownerOfPlace(sitePlacesOf(places), place, slug) : undefined;
      const href = place == null ? relTo(slug)
        : owner != null && owner !== slug ? crossPageHref(outPath)(owner, place) : `${relTo(slug)}#${place}`;
      return { href, label: empty ? (info?.title ?? slug) : undefined };
    };
  };

  // The chrome's `?page=slug` router links → depth-relative pretty URLs (PASS 2, on the composed page).
  // Only a link that begins with the route is one (routesToAddresses).
  const staticize = (html, outPath) => {
    const relTo = relToFor(outPath);
    return routesToAddresses(html, (slug, stem) => (isPage(slug) ? relTo(slug, stem || null) : null));
  };

  // 4. The top bar (cross-site nav) is built once; its `?page=` links are relativized PER PAGE below.
  //    #456: the opt-in left site sidebar (`<config sidebar>` on the master, default OFF) is now built on
  //    the STATIC site too — parity with the LIVE website (browser.js mountLiveWebsite), which read the
  //    same key. Built once here (its `?page=` links are relativized per page by `staticize` on the whole
  //    framed page, like the top bar) and threaded into composeWebsiteShellPage. The BOOK pages keep their
  //    own chapter rail inside the book body fragment (untouched); the site sidebar is the cross-page nav
  //    tree, the top bar's opt-in second surface.
  const siteConfig = navFile.data?.[ENSCRIBE_CONFIG] ?? null;
  const siteSidebar = readConfigBool(siteConfig, 'sidebar', false) ? buildWebsiteSidebar(entries) : '';
  // #719: the author asks for an editor on the pages.
  const editable = readConfigBool(siteConfig, 'editable', false);
  const pageMap = new Map();
  const assets = [];
  const shippedAssetDests = new Set(); // #408: a file is listed once for a place, across pages (filesToCopy)
  // Each page's source file → the place its page is built at: a link to a page by its source's name is the page (filesToCopy).
  const pageOfSource = new Map(site.pages.filter((p) => p.resolved).map((p) => [p.resolved.sourcePath, `${p.at.folder}${p.at.file}`]));

  // #405 (surface parity): the live top bar renders `<meta icon>`; the static build discarded
  //   it. Read it from the parsed nav master, ship the file, and render it PER PAGE with the
  //   same depth-relative `up` treatment the favicon links get (the topBar's `?page=` hrefs are
  //   already relativized per page by staticize — the icon src needs the same, so the once-built
  //   bar becomes a per-page build; buildWebsiteTopBar is a cheap string join).
  const masterChildren = navProc.parse(masterSource).children ?? [];
  const masterMeta = masterChildren.find((n) => n?.type === 'enscribeTag' && n.tagname === 'meta');
  const brandClasses = masterMeta?.classes ?? [];   // #829: the <meta>'s classes go on the brand (`.logo`)
  const brandIconRel = (() => {
    const icon = masterMeta?.kwargs?.icon ?? null;
    if (!icon || !namesAFile(icon)) return icon; // a URL (`data:` among them): use verbatim, ship nothing
    // A web address, as every name a document writes (#625): read in the site's folder, placed where a browser asks for it,
    // and one from `/` from the site's top, which is the folder the main file names it in.
    // The icon is one of the site's own files (website.md, "What a website's outputs hold"), placed at its name at the
    // site's top; one that would stand outside the built site is not (#910).
    const iconFile = fileOfTheSite(icon, 'site', masterDir, masterName);
    if (iconFile.there === 'file') {
      if (iconFile.to === null) {
        warnings.push(`<meta icon="${icon}"> would stand outside the built site: it is not copied, and the top bar renders without it`);
        return null;
      }
      assets.push(iconFile);
      return icon;
    }
    // #405: a missing icon is said; the top bar renders without it.
    warnings.push(`<meta icon="${icon}"> not found under ${masterDir} — the top bar renders without it`);
    return null;
  })();
  // The site's footer (master-document.md, the footer's line; #1052), made by the one maker every surface asks
  // (makeFooter, site-footer.js): this build gives it the disk to read from, a link written from each page's place, and
  // the site's record to say a footer not shown on. It is rendered for each page's place, as the page is (#1062): a link
  // to a page written from that page by the page-link resolver a page has, the footer's other names read in its own
  // folder and written from the page's place (`here`, beside `top`), and the pictures it shows copied once, to their names
  // in the footer's folder in the built site (filesToCopy), as a page's are beside it, with the files it links to.
  // What it says, it says once.
  const footerFor = (() => {
    const src = siteFooterSource(masterChildren);
    if (!src) return () => '';
    // Read in the footer's own folder, as a page's files are read in the page's (master-document.md, path resolution).
    const footerPath = fileAt(masterDir, src, masterDir) ?? join(masterDir, src);
    const footerDir = dirname(footerPath);
    // Its folder, as the main file names it ('' at the site's top), where the built site holds its files: the same as the
    // live copy reads it (browser.js).
    const folder = footerFolderOf(src);
    // What it says, it says once, under its name: its own messages and its links' warnings.
    const said = new Set();
    const sayOnce = (m) => { if (!said.has(m)) { said.add(m); warnings.push(m); } };
    const sayNotShown = (sentence) => { if (!said.has(sentence)) { said.add(sentence); record.message(sentence, undefined, FOOTER_NOT_SHOWN); } };
    let first = true;
    // Its HTML depends only on the page's depth, so it is rendered once for each depth a page stands at.
    const byDepth = new Map();
    const render = (outPath, up) => {
      const html = makeFooter({
        src,
        readText: () => readFileAt(masterDir, src, masterDir),
        // Read as a page with no menu text (readPage; website.md, "One reading of a page"), in its own folder.
        readWith: (text) => readPage(text, {
          name: basename(footerPath), here: fromTheProjectTop(masterDir, footerDir), path: footerPath,
          reader: pageReader(footerDir),
          pipelineFor: () => buildDocumentPipeline({ assetsDir: footerDir, projectDir: masterDir, documentFontsCss: 'skip', katexCss: 'skip' }),
          data: {
            // What a page's run has of the site (below, PASS 2), as the footer's own: it is no page.
            ...seedRegistry(),
            ...givenFiles,
            [ENSCRIBE_PAGE_LINK_RESOLVER]: makePageLinkResolver(outPath, 'the footer', sayOnce),
            [ENSCRIBE_SITE_PLACES]: sitePlacesOf(places),
            [ENSCRIBE_SITE_LOOK]: look,
            [ENSCRIBE_PAGE_PLACE]: { top: up, here: `${up}${folder}` },
          },
        }),
        // A cross-reference to a place on a page leads to that page, as a page's does.
        finish: (written, file) => rewriteCrossPageHrefs(written, null, {
          ownerOf: siteOwnerOf({ idToOwner, site: sitePlacesOf(places) }, file.data[ENSCRIBE_PLACES]), hrefFor: crossPageHref(outPath),
        }),
        say: sayNotShown,
        ran: (file, made) => {
          if (first) { onRun?.(file); diagnostics?.report(file); }
          first = false;
          if (made) assets.push(...filesToCopy(file.data[ENSCRIBE_PAGE_NAMES], footerDir, masterDir, folder, shippedAssetDests, warnings, 'the footer', fromTheProjectTop(masterDir, footerPath), pageOfSource));
        },
      });
      // The disk answers at once (readFileAt, and readPage with the disk's reader): the command's loop reads the whole site
      // again after it fetches a file, never in the middle of it. So makeFooter gives the footer itself here, not a promise
      // of it; one-site-both-ways.test.js would find a page with no footer if it did not.
      return html;
    };
    return (outPath) => {
      const up = upFrom(outPath);
      if (!byDepth.has(up)) byDepth.set(up, render(outPath, up));
      return byDepth.get(up);
    };
  })();
  // #392 chrome corner: the GitHub mark (`<config repo=…>` on the master) and the gear; before them the one control, on
  // a page that has an editor (#719).
  const repoUrl = navFile.data?.[ENSCRIBE_CONFIG]?.get?.('repo') ?? null;
  // #431: the site's document-tier light/dark DEFAULT — `<config theme-variant=…>` on the website
  // MASTER, read the SAME site-wide way as repo/editable/icon above (a website's chrome config is the
  // master's, uniform across every page — NOT per-page-document, which would flip appearance jarringly
  // between pages of one site). Passed to composeWebsiteShellPage in the framing pass, which stamps
  // data-theme-variant on <html> for light/dark and nothing otherwise (auto/absent → follow the OS).
  // The look each page's run is given (siteLook, which the live website calls too): light or dark is stamped on each
  // page's root, and `wide` reaches the page through its run (ENSCRIBE_SITE_LOOK); a one-file copy of a page carries it.
  const look = siteLook(siteConfig);
  const themeVariant = look.variant;
  // #452, reply 77: each page's head holds its look (pageLook): the page's own theme and text width, an article's in its
  // own file and a book's in its main file, else the master's, so a `<config theme=tufte>` master themes every page
  // that sets none, and a page that sets its own shows it alone (page-columns.md, "Where it is built"). Written per page
  // below; this is the master's, for a page that has no settings of its own (a not-found or failed page's view).
  // Unknown/absent → '' → head byte-unchanged.
  const siteThemeCss = documentTokensCss(siteConfig);
  // #430: the settings gear joins the corner (reader tier — always available on a static website page;
  // the SETTINGS_PANEL_JS inline script wires it). The document tier is the editor's to put in. With the gear always
  // present, the corner renders even on a repo-less site (the empty-corner case retires).
  const topBarFor = (up, hasEditor) => buildWebsiteTopBar(
    // The icon's address from the page's place: the main file names it at the site's top (core/paths.js
    // pageAddressOf, #625).
    { title: siteTitle, icon: brandIconRel ? pageAddressOf(brandIconRel, { here: up, top: up }) : null, homeSlug, classes: brandClasses }, entries, buildShellActions({ repoUrl, settings: true, modes: hasEditor }));


  // ── #300 slice 2: COMPOSITION model. Number each page in its OWN native scope, harvest its cross-reference
  //    registry, MERGE into one SITE registry, then render each page natively and resolve cross-page cross-references
  //    against the merge. NOTHING is flattened: a book keeps book numbering (a figure is "3.2"), an article
  //    keeps article numbering; an <xref @id> across pages reads the target's NATIVE number + links to the
  //    page (or book chapter-page) it renders on. (Replaces the per-page-ISOLATED render that bypassed the
  //    site registry — the #300 regression. The live SPA's old page-scope flatten is gone too — #320 — so
  //    both surfaces share this one composition core.)

  // PHASE 1 (website.md) — number every page natively, harvest, MERGE into one site cross-reference registry, and
  // build the read-through SEED Phase 2 consumes. The composition is the BROWSER-PURE core
  // (master-document/compose-site.js, the live #300 step 1, #324) — this static build is now just one caller
  // of it; the live page is the other. The static side injects its read of a page (readOf: readPage with its reader of
  // the disk) and keeps the static URL scheme via pageAt. Returned maps: idToOwner + ownerToUrl resolve a cross-page href; bookFnameOwner is the
  // per-chapter-page "current owner" in Phase 2; seedRegistry() seeds each render's read-through over the merge;
  // linkedPlaces gives each page the places the site's links name on it (#915).
  // A page read once through readPage (website.md, "One reading of a page"), from the disk: its names in its own folder,
  // a name from `/` from the site's top (#625), its include chain from its main file's name (pageReading, #1060). `site`
  // is the run's data, given before the run (none in Phase 1); `pipeOpts(isBook)` the pipeline's options for a page of
  // that kind; `warn` what its assembly says. The menu's text joins a page written in a file; a page written in the
  // menu is that text alone (#417).
  // A read given the site's data tells the command's loop what its run missed; Phase 1's reads, which are given no file
  // the command fetched, do not: the page's Phase 2 read asks for it, reads it and notes it (delivery-modes.md).
  const pageReader = (pageDir, ran = reader.ran) => ({ readFile: (rel) => readFileAt(pageDir, rel, masterDir), ran });
  const readOf = ({ page, resolved, source }, { site = null, path, pipeOpts, warn }) => {
    const { main, folder } = pageReading(masterDir, resolved);
    return readPage(page.src == null ? null : source, {
      name: main, here: folder, path,
      reader: pageReader(resolved.pageDir, site ? reader.ran : () => {}),
      pipelineFor: (isBook) => buildDocumentPipeline(pipeOpts(isBook)),
      ...(site ? { data: site } : {}),
      ...(page.src == null ? { body: page.body } : { trailing: page.body }),
      warn,
    });
  };
  const { siteHarvest, idToOwner, ownerToUrl, bookFnameOwner, places, linkedPlaces, seedRegistry } = composeSiteRegistry({
    pages: pageData,
    pageAt: (page) => page.at,   // each page's own place (two pages may share a pinned slug)
    // Phase 1: each page read with no site data. What its assembly says is said once, here, under the page's name as
    // the main file writes it (a book's, its slug).
    read: (data) => readOf(data, {
        path: data.resolved.sourcePath,
        // Every page of the site reads a name from `/` in the site's folder (#625).
        pipeOpts: () => ({ assetsDir: data.resolved.pageDir, projectDir: masterDir }),
        warn: (m, _file, isBook) => warnings.push(`page "${isBook ? data.slug : data.page.src}": ${m}`),
      }),
    warn: (m) => warnings.push(m),
  });

  // #404 routing invariant: a cross-page cross-reference whose owner page is not among the emitted pages routes to
  // the graceful NOT-FOUND view — never the old silent bare `#anchor` (point 3). `needsNotFound` triggers
  // the lazy emission of one `not-found/` page after the render loop (so a healthy site — every owner
  // emitted — is byte-identical, no not-found page written). The URL is a pure function of ownership +
  // slug (point 2), so it is computed here without consulting the emitted output.
  let needsNotFound = false;
  // Static cross-page href resolver: ownerKey → its file, RELATIVE to the page being rendered. (LIVE keeps
  // `?page=owner#anchor` via rewriteCrossPageHrefs's default — the scheme differs by design; see hrefFor.)
  const crossPageHref = (currentOutPath) => (owner, anchor) => {
    const target = ownerToUrl.get(owner);
    if (target == null) {
      // The owner's page is not in the emitted set (a page that failed to number/render, or an internal
      // owner-map inconsistency). Route to the not-found view + warn — never a silent dead `#anchor`.
      needsNotFound = true;
      warnings.push(
        `cross-page reference to "#${anchor}" — its owning page was not emitted; the link routes to the ` +
        `not-found page. This usually means that page failed to build (see its warning).`,
      );
      return `${upFrom(currentOutPath)}${NOT_FOUND_SLUG}/`;
    }
    // A page at the site's top to the home page: `./`, not a bare `#anchor`, which would stay on its own page.
    return `${`${upFrom(currentOutPath)}${target}` || './'}#${anchor}`;
  };

  // PHASE 2 — render each page NATIVELY (book/article scope intact) with the read-through pre-seeded, then
  // rewrite OUTBOUND cross-page cross-reference hrefs to the owning page's file. (Per-page render options stay at the
  // library default dslMode 'skip'; the page shell delivers the diagram runtime — #298.)
  const rendered = [];                 // [{ outPath, slug, title, content, editor } | { outPath, slug, page }]
  const files = new Map();             // #719: what is written beside the pages for their editors
  // With the page's main file, the folder its names are read in, from which its editor's include chain compares names
  // (pageReading, #1060).
  const publishSource = (data, sources, more) => {
    const { main, folder } = pageReading(masterDir, data.resolved);
    files.set(`${data.at.folder}${sourceNameAt(data.at)}`, JSON.stringify({ main, folder, files: sources, ...more }));
  };
  for (const data of pageData) {
    const { page, resolved, slug, at } = data;
    const renderedBefore = rendered.length;   // what the page adds, which a page that fails takes back (below)
    // Where the page is built (pagePlace): its folder, and its file there; a book's chapter pages stand in its folder.
    // `filesAt`: the folder its files stand in, its own; for a home page kept in a folder of its own, that folder (`here`).
    const { folder: destPrefix, file: pageFile, here = null } = at;
    const filesAt = here ?? destPrefix;
    // The file that names the page's files, from the site's folder: its own, or the main file for a page written in it.
    const by = page.src != null ? fromTheProjectTop(masterDir, resolved.sourcePath) : masterName;
    try {
      // Phase 2: the page read anew (readPage), its run given the site's data before it: the read-through seed, so that
      // its OUTBOUND cross-page cross-references resolve to native numbers; the authored `<a {slug}>` resolver (#318),
      // which the engine runs in-tree (a book's chapters all stand at the book's depth, so one resolver built there
      // serves them); the site's places (a link to a place is checked against them, a.js) and the places its links name
      // here (#915); the site's look (`wide`, page-columns.md); the page's place (#625: a name from `/` is written from
      // there); and the files the command fetched. A page's pipeline skips the fragment's own font and KaTeX links (#296:
      // the page's head links each once); a book's chapters are written by publishBookPageBodies.
      const outPath = `${destPrefix}${pageFile}`;
      const got = readOf(data, {
        site: {
          ...seedRegistry(),
          ...givenFiles,
          [ENSCRIBE_PAGE_LINK_RESOLVER]: makePageLinkResolver(outPath, slug),
          [ENSCRIBE_SITE_PLACES]: sitePlacesOf(places, slug),
          [ENSCRIBE_LISTED_ADDRESSES]: new Set(linkedPlaces.get(slug)),
          [ENSCRIBE_SITE_LOOK]: look,
          [ENSCRIBE_PAGE_PLACE]: { top: upFrom(outPath), ...(here ? { here } : {}) },
        },
        // #402: each page's run file is named by its source file (a page written in the menu has none, #417).
        path: page.src != null ? resolved.sourcePath : undefined,
        pipeOpts: (isBook) => (isBook
          ? { assetsDir: resolved.pageDir, projectDir: masterDir }
          : { assetsDir: resolved.pageDir, projectDir: masterDir, documentFontsCss: 'skip', katexCss: 'skip' }),
        // What an article's assembly says was said in Phase 1. A book's is said on its run's file too, as it was (#405).
        warn: (m, file, isBook) => { if (isBook) file.message(m); },
      });
      const menuText = page.body?.length ? page.body : undefined;   // the menu's text, as an editor is given it (#719)
      if (got.isBook) {
        const { tree: numbered, file, proc } = got;
        // #405 (#403's unowned-anchor row for website books): routing diagnostics reach the stream.
        const addresses = new Map();
        const bookBodies = publishBookPageBodies({ numbered, file, proc, addresses, cover: pageFile,
          onUnowned: (anchor, owner) => file.message(`anchor "${anchor}" has no owning chapter — routed to ${owner}`, undefined, 'routing:unowned-anchor') });
        // #405: the book's message stream reaches BOTH seam channels (it was dropped whole
        // before): the terminal per-document report, and the embedded recap on every chapter
        // page — any chapter is an entry point, mirroring the standalone separate-pages build.
        onRun?.(file);
        diagnostics?.report(file);
        const bookRecap = diagnosticsScript(file.messages);
        // Each of the book's pages has the book's look in its head (pageLook: its own theme and width, else the site's).
        const bookThemeCss = lookTokensCss(pageLook(look, file.data[ENSCRIBE_CONFIG]));
        // A chapter can be edited when the file it is written in is a chapter's, and is there (#719). The book's source
        // is published for those: a book written wholly in its main file keeps it.
        const sources = editable ? sourceFiles(data, file, masterDir) : {};
        const canEdit = (stem) => typeof sources[fileOfChapter(addresses, stem)] === 'string';
        if ([...addresses.values()].some(canEdit)) publishSource(data, sources, { trailing: menuText, chapters: [...addresses] });
        for (const [fname, entry] of bookBodies) {
          // The cover's entry is keyed `index.html`; it is built at the book's own file (pagePlace).
          const outPath = `${destPrefix}${fname === 'index.html' ? pageFile : fname}`;
          if (entry.page != null) {
            rendered.push({ outPath, slug, at, page: entry.page });   // cover-OFF redirect — hosted as-is
          } else {
            // WITHIN-book cross-chapter hrefs are already `chapter.html#id` (publishBookPageBodies), so only
            // OUTBOUND cross-page cross-references (still bare `#anchor`) rewrite; pass this chapter-page's own owner key
            // so its OWN anchors stay intra-page. (Authored `<a {slug}>` links were already resolved in-tree
            // during the stringify above — #318.)
            const body = rewriteCrossPageHrefs(entry.body, bookFnameOwner.get(outPath), {
              ownerOf: siteOwnerOf({ idToOwner, site: sitePlacesOf(places, slug) }, file.data[ENSCRIBE_PLACES]), hrefFor: crossPageHref(outPath),
            });
            // A book chapter's static file is `<stem>.html` (its cover is `index.html`).
            const chapterStem = fname === 'index.html' ? null : fname.replace(/\.html$/, '');
            const editor = canEdit(chapterStem) ? { slug, chapter: chapterStem, mark: markOf(body, entry.names, resolved.pageDir, masterDir), ...(here ? { here } : {}) } : null;
            // A book with no title gives its cover no title (book-navigation.md, "A book with no title"): its tab is the
            // page's name (pageTabName). Only the book's cover is the home page's page: each chapter has its own tab.
            rendered.push({ outPath, slug, at, title: pageTabName(entry.title, page), home: slug === homeSlug && fname === 'index.html',
              content: body + bookRecap, editor, themeCss: bookThemeCss });
            assets.push(...filesToCopy(entry.names, resolved.pageDir, masterDir, filesAt, shippedAssetDests, warnings, slug, by, pageOfSource));
          }
        }
      } else {
        // #402: each page renders on its own vfile, reported through the seam as it completes — channel 1's
        // per-document granularity. #415: the page's own diagnostics ride the page as its recap script ('' when clean).
        // The bare-`#anchor` cross-page cross-references rewrite after the render (a disjoint href set from the slug
        // links, which carry a path URL).
        const pageFile = got.file;
        pageFile.value = String(got.proc.stringify(got.tree, pageFile));
        onRun?.(pageFile);
        diagnostics?.report(pageFile);
        const content = rewriteCrossPageHrefs(String(pageFile), slug, {
          ownerOf: siteOwnerOf({ idToOwner, site: sitePlacesOf(places, slug) }, pageFile.data[ENSCRIBE_PLACES]), hrefFor: crossPageHref(outPath),
        });
        // A page written in the website's main file has no source of its own to show (#719).
        const pageNames = pageFile.data[ENSCRIBE_PAGE_NAMES];   // the files the page shows and links to (#625)
        const editor = editable && page.src != null ? { slug, chapter: null, mark: markOf(content, pageNames, resolved.pageDir, masterDir), ...(here ? { here } : {}) } : null;
        if (editor) publishSource(data, sourceFiles(data, pageFile, masterDir), { trailing: menuText });
        // The tab's title: the page's name (pageTabName), from the title the page's run read (ENSCRIBE_TITLE).
        rendered.push({ outPath, slug, at, title: pageTabName(pageFile.data[ENSCRIBE_TITLE], page), home: slug === homeSlug,
          content: content + diagnosticsScript(pageFile.messages), editor,
          themeCss: lookTokensCss(pageLook(look, pageFile.data[ENSCRIBE_CONFIG])) });   // the page's look in its head
        assets.push(...filesToCopy(pageNames, resolved.pageDir, masterDir, filesAt, shippedAssetDests, warnings, slug, by, pageOfSource));
      }
    } catch (err) {
      // #405: a page that fails to parse/render degrades the same way — error page at its address.
      warnings.push(`page "${slug}" failed to render: ${err.message} — its address ships the failed-page view`);
      // What the page had added before it failed is taken back: its failed page stands at its place alone.
      rendered.length = renderedBefore;
      failedPages.push({ slug, title: pageTabName(page.ownTitle, page), reason: err.message, at });   // its tab: the page's name
      continue;
    }
  }

  // #404 routing invariant, point 3 (lazy emission): if any cross-page cross-reference routed to the not-found view,
  // emit ONE `not-found/` page so that route resolves to a real, explicable landing — the same view the
  // live `?page=` router already renders (notFoundViewHtml, single-sourced). Added to `rendered` BEFORE
  // the framing pass, so it is framed in the universal shell like any other page. A healthy site (every
  // owner emitted) never sets the flag → no not-found page → byte-identical output.
  if (needsNotFound) {
    const outPath = `${NOT_FOUND_SLUG}/index.html`;
    rendered.push({
      outPath, slug: NOT_FOUND_SLUG, title: 'Page not found', home: false,
      content: notFoundViewHtml('this page', relToFor(outPath)(homeSlug)),   // the home page's address from here
    });
  }

  // #405: every failed page ships the failed-page view AT ITS OWN ADDRESS (pageErrorViewHtml,
  // single-sourced with the live SPA's view) — the chrome's link to it lands on a real,
  // explicable page, so the routing invariant holds THROUGH the failure. Emitted before the
  // framing pass: the stub wears the universal shell like any page. A site whose every page
  // failed still emits its shell + stubs + a loud summary — never a crash, never empty silence.
  for (const f of failedPages) {
    const outPath = `${f.at.folder}${f.at.file}`;
    rendered.push({
      outPath, slug: f.slug, at: f.at, title: f.title, home: f.slug === homeSlug,
      content: pageErrorViewHtml(f.slug, f.reason, relToFor(outPath)(homeSlug)),   // './' from a page at the top
    });
  }
  if (failedPages.length > 0) {
    // #405: the count of failed pages, each shipped as the failed-page view.
    warnings.push(`${failedPages.length} of ${pageData.length + failedPages.length} pages failed — each ships the failed-page view at its address`);
  }

  // One file at one place (spec-internal-links.md, "Output URLs"): two pages, chapter pages or files published for the
  // pages' editors that the build would write at one place stop it before it writes anything, naming both. Two pages'
  // files cannot meet: a path holds one file; a page written in the menu, a chapter page or a page that is not read can.
  const written = new Map();   // each place → what is written there, in words
  const chapterAt = new Set();   // the places of chapter pages
  const claim = (path, what, chapter = false) => {
    if (written.has(path)) {
      // What the author can do: a chapter's page is named from its title, and a book in a folder of its own keeps its
      // chapters' pages there; any other page is named from its file, or from its title in the menu.
      const remedy = chapter || chapterAt.has(path) ? 'give one of the chapters another title, or keep the book in a folder of its own'
        : 'rename the file, or the page in the menu';
      throw new CliError(`${written.get(path)} and ${what} would both be written at ${path}: ${remedy}`);
    }
    written.set(path, what);
    if (chapter) chapterAt.add(path);
  };
  for (const { outPath, slug, at } of rendered) {
    if (!at) { claim(outPath, 'the page shown for a page that is not found'); continue; }
    const src = site.pages.find((p) => p.at === at)?.page.src;
    const page = `the page ${slug} (${src == null ? 'written in the menu' : src})`;
    const chapter = outPath !== `${at.folder}${at.file}`;
    claim(outPath, chapter ? `a chapter page of ${page}` : page, chapter);
  }
  for (const path of files.keys()) claim(path, path === REFERENCES_FILE ? "the site's references, for its pages' editors" : "the source published for a page's editor");

  // FRAMING PASS — frame each rendered fragment in the universal shell, with the runtime of the diagrams
  // the page itself holds (#298, #717), then staticize its `?page=` chrome links for the page's depth. (The
  // authored `<a {slug}>` content links were already resolved per fragment in PHASE 2.)
  for (const { outPath, slug, at, title, home, content, page, editor, themeCss = siteThemeCss } of rendered) {
    // A redirect stub (cover-OFF book root) is hosted as-is — no shell, no head, no CTA.
    if (page != null) { pageMap.set(outPath, staticize(page, outPath)); continue; }
    // #393/W12 — the per-page head: the `<title>` suffixed with the site name (the home page stays the
    // bare site name, not "Home — Enscribe"), a meta description from the page's first paragraph, favicon
    // links to the icons the site has (depth-relative to site/assets/), and OpenGraph/Twitter cards (#727).
    const up = '../'.repeat((outPath.match(/\//g) || []).length);
    const pageTitle = home ? siteTitle || title : !siteTitle || title === siteTitle ? title : `${title} — ${siteTitle}`;
    const headMeta = buildHeadMeta({
      up, description: firstParagraphText(content), ogTitle: pageTitle, siteName: siteTitle, icons, picture,
    });
    const html = composeWebsiteShellPage({
      defaultCss, title: pageTitle, topBar: topBarFor(up, !!editor), content, headMeta,
      dslHead: buildWebsiteDslHead(collectDslNames(content)),
      pageEditor: editor && {
        ...editor, up, look,
        files: { engine: `${up}${EDITOR_FILES.engine}`, editor: `${up}${EDITOR_FILES.editor}`, styles: `${up}${EDITOR_FILES.styles}`, source: sourceNameAt(at), references: `${up}${REFERENCES_FILE}` },
      },
      themeVariant, sidebar: siteSidebar,
      themeCss,   // the page's look (above); the site's for a view with no settings of its own
      footer: footerFor(outPath),
    });
    pageMap.set(outPath, staticize(html, outPath));
  }

  // A broken `<a {slug}>` does NOT fail the build (always-renders, #289 → the always-render decision):
  // PHASE 2's resolveSlugLinks already degraded each one to an inert `xref-error` marker and pushed a
  // warning. The build completes; the warnings surface on the CLI (cli.js prints the returned `warnings`).
  // What a page refers to in the others, and where each stands: what an editor needs of the rest of the site (#719), and
  // a one-file copy of a page (#824), with the source each page is written in (none for one written in the main file)
  // and the site's look.
  const references = {
    // Each page's address and folder (pagePlace), which a built page's editor and a one-file copy link it by.
    // Each page's place (pagePlace) and address: its folder and its file there, and for a home page kept in a folder of
    // its own the folder its files stand in (`here`), so that a built page's editor and a one-file copy write each address
    // from it, a chapter's page in the folder too.
    pages: Object.fromEntries([...pageInfo].map(([slug, { title, isDerived }]) => {
      const at = pageAt(slug);
      return [slug, { title, isDerived, address: addressAt(at), folder: at.folder, file: at.file, ...(at.here ? { here: at.here } : {}) }];
    })),
    targets: Object.fromEntries([...idToOwner].map(([anchor, owner]) => [anchor, { owner, ...siteHarvest.get(anchor) }])),
    // Each page's places, each → the owner it renders on (spec-internal-links.md, "A link to a place").
    places: Object.fromEntries([...places].map(([slug, held]) => [slug, Object.fromEntries(held)])),
    // The places the site's links name on each page, which it keeps with its heading signs off (#915).
    linked: Object.fromEntries([...linkedPlaces].map(([slug, spellings]) => [slug, [...spellings]])),
  };
  if (files.size > 0) files.set(REFERENCES_FILE, JSON.stringify(references));
  const sourceOf = new Map(pageData.map((d) => [d.slug, d.page?.src != null ? d.resolved?.sourcePath ?? null : null]));
  // What a one-file copy of a page shows beside the page, as the built page does (the design's question 2, reply 70): the
  // menu's text after the page's item, and the site's footer, as the main file names it.
  const trailingOf = new Map(pageData.map((d) => [d.slug, d.page?.src != null && d.page.body?.length ? d.page.body : undefined]));
  const footer = siteFooterSource(masterChildren) ?? null;
  return { pages: pageMap, files, editable: files.size > 0, assets, own: written, siteAssets: siteAssets.dir, warnings, record, site: { references, sourceOf, look, trailingOf, footer } };
}
