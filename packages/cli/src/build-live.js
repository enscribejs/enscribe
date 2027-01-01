// Live-folder build helper (#215).
//
// The file-I/O half of the live-shell emitter: pure `emitLiveShell` (params -> shell HTML) lives in
// the engine package; THIS resolves the shipped shell assets + engine bundle (via the package exports)
// and copies them, the master, and the document bodies into an output dir, then writes the emitted shell
// with `assetBase: './'`. Layout (#1069): the chrome assets copy FLAT; every file the document reads, shows or links
// to is held at its own path, as its folder holds it — for a WEBSITE master, each page's file and the files it names,
// read from the page's own folder (the runtime fetches a page at its path, from the `enscribe-pages` block, and
// resolves its names from its folder). A path holds one file, so two pages' same-named files stay distinct. The
// result is a portable, self-standing LIVE FOLDER — open it (served over HTTP) to read; `?edit` mounts
// the #211 edit loop — with no CDN dependency for the chrome (the CodeMirror-from-CDN load inside the
// editor factory is the #117-deferred asset concern).
//
// This is the Live delivery mode with sibling assets (the wired default); the delivery-mode model
// (shell / fetch / asset seam, and the unbuilt single-file mode) is specced in
// `notes/specs/delivery-modes.md`.

import { readFileSync, writeFileSync, copyFileSync, statSync } from 'node:fs';
import { VFile } from 'vfile';
import { dirname, basename, join, resolve, extname, relative, sep } from 'node:path';
import { createRequire } from 'node:module';
import { buildEnscribePipeline, namesFilesOfTheProject, emitLiveShell, emitSingleFileShell, getInlineDisplayHead, SINGLE_FILE_ASSETS, siteFooterSource, notAFooterFile, footerNotShown, FOOTER_NOT_SHOWN, footerFolderOf, tabTitle } from '@enscribejs/enscribe';
import { ENSCRIBE_NAV_MODEL, ENSCRIBE_SITE_MENU, ENSCRIBE_FILES_READ, ENSCRIBE_LOADED_SOURCES, ENSCRIBE_PAGE_NAMES, ENSCRIBE_PAGE_DIAGRAMS, ENSCRIBE_TITLE, ENSCRIBE_CONFIG, ENSCRIBE_SITE_SETTINGS } from '@enscribejs/enscribe/core/file-data-keys';
import { classifyDocType } from '@enscribejs/enscribe/interpreter/lib/classify-doc-type';
import { FILE_NOT_FOUND } from '@enscribejs/enscribe/core/read-failure';
import { pathFromTheTop, namesAFile } from '@enscribejs/enscribe/core/paths';
import { CliError } from './lib/cli-error.js';
import { writeFileGuarded, copyFileGuarded, mkdirGuarded } from './lib/safe-write.js';
import { pdfSayings, pdfSvg, makePdfPicture, pdfLines } from './pdf-pictures.js';
import { resolvePageSource, pageReading, menuItems } from './static-website.js';
import { filesOfReading, fileOfTheSite, checkPlaces, ENSCRIBE_FILE_WORDS, notThere, iconNotThere } from './lib/output-files.js';
import { renderArticleFile, fromTheProjectTop } from './render-document.js';
import { landsOutside, placeOf } from './lib/folder-names.js';
import { fileAt } from '@enscribejs/enscribe/interpreter/lib/file-at';
import { isWebAddress } from '@enscribejs/enscribe/core/web-address';

const require = createRequire(import.meta.url);

// The shipped assets a live shell references, resolved via @enscribejs/enscribe's package exports
// (filename in the deployment -> export specifier). Adding ./shell/* + ./browser-global made these
// resolvable from outside the package. SINGLE AUTHORITY: this is the one list of "what a live shell
// needs" — buildLiveFolder copies them flat into its folder; a multi-page site (docs-live, #207)
// copies them ONCE into a shared dir via copyShellAssets and points many shells' assetBase at it. A
// fifth asset added here flows to both consumers, no drift.
export const SHELL_ASSET_SPECS = {
  'enscribe.browser.global.js': '@enscribejs/enscribe/browser-global',
  'default.css': '@enscribejs/enscribe/default.css',
  'enscribe-shell.css': '@enscribejs/enscribe/shell/enscribe-shell.css',
  'editor-codemirror.js': '@enscribejs/enscribe/shell/editor-codemirror.js',
};

/**
 * Copy the live-shell assets (SHELL_ASSET_SPECS) into `destDir`, once. The reusable copy step for ANY
 * live deployment: a self-standing folder (buildLiveFolder, assets beside the shell) OR a shared
 * asset dir many per-page shells point their `assetBase` at (docs-live, #207 — the ~3 MB engine bundle
 * must not be copied per page). Resolves each asset via the package exports, so the caller needs no
 * knowledge of the package's internal layout. If the engine bundle isn't built the shipped asset does
 * not resolve; #413 C3 turns that into a clean CliError naming the build remedy (see below). Callers
 * wanting graceful degradation (the static website inlines its own CSS) still catch and soften it.
 *
 * @param {string} destDir - directory to copy the assets into (created if missing).
 * @param {string[]} [only] - copy just this subset of SHELL_ASSET_SPECS names (the `inlined` delivery
 *   copies ONLY the editor sibling — engine + CSS are inlined into the shell). Default: all four.
 * @returns {string[]} the copied filenames.
 */
export function copyShellAssets(destDir, only) {
  mkdirGuarded(destDir);
  const names = only ?? Object.keys(SHELL_ASSET_SPECS);
  for (const name of names) {
    // #413 C3: a shipped asset (esp. the ~3 MB engine bundle) is a tsup build artifact, absent on a
    // fresh tree. Without this, require.resolve throws a raw MODULE_NOT_FOUND (or copyFileSync a raw
    // ENOENT when the export path was resolution-cached before the file was removed), which surfaces
    // as a Node stack. Map both to a CliError naming the problem AND the remedy — the build command.
    try {
      copyFileSync(require.resolve(SHELL_ASSET_SPECS[name]), join(destDir, name));
    } catch (e) {
      if (e.code === 'MODULE_NOT_FOUND' || e.code === 'ENOENT') {
        throw new CliError(`live build: the shipped asset "${name}" is not built — run \`npm run build:lib -w @enscribejs/enscribe\` to build the engine bundle first`);
      }
      throw e;
    }
  }
  return names;
}

// Read the chrome + display bytes for the INLINED asset-delivery mode (#364/#365): the engine bundle,
// the two chrome stylesheets, the document-display <style> pair (fonts + KaTeX, via the single-source
// getInlineDisplayHead), and the bundled editor (#365 — so an inlined editable artifact edits offline
// too). All resolved from the SAME package exports copyShellAssets copies — one authority
// (SHELL_ASSET_SPECS), so inlined and siblings can never ship different bytes.
function readInlineChrome() {
  // #413 (no-stack sweep): the same guard copyShellAssets carries (C3) — the ~3 MB engine bundle is a
  // tsup artifact absent on a fresh tree, so require.resolve/readFileSync throw a raw MODULE_NOT_FOUND /
  // ENOENT here on `--assets inlined`. Map it to a clean CliError naming the build remedy.
  try {
    return {
      engine: readFileSync(require.resolve(SHELL_ASSET_SPECS['enscribe.browser.global.js']), 'utf8'),
      defaultCss: readFileSync(require.resolve(SHELL_ASSET_SPECS['default.css']), 'utf8'),
      shellCss: readFileSync(require.resolve(SHELL_ASSET_SPECS['enscribe-shell.css']), 'utf8'),
      displayHead: getInlineDisplayHead(),
      editor: readFileSync(require.resolve(SHELL_ASSET_SPECS['editor-codemirror.js']), 'utf8'),
    };
  } catch (e) {
    if (e.code === 'MODULE_NOT_FOUND' || e.code === 'ENOENT') {
      throw new CliError('live build (--assets inlined): the shipped engine bundle is not built — run `npm run build:lib -w @enscribejs/enscribe` to build it first');
    }
    throw e;
  }
}

// The asset-delivery values the CLI `--assets` option exposes (delivery-modes.md §"Asset delivery").
const DELIVERY_VALUES = new Set(['siblings', 'cdn', 'inlined']);

/** The external page `src`s of a website nav model (descending `<nav-group>`s), deduped, document order.
 *  The per-nav-model core (#316/1-E), reused by buildLiveFolder's single pass. A page named by a web address has no
 *  file to hold: `onRefused` is told the rule's sentence the website's step gave it (#1050). */
function collectWebsitePageSrcs(navModel, onRefused = () => {}) {
  const srcs = [];
  const walk = (entries) => {
    for (const e of entries ?? []) {
      if (e.kind === 'group') walk(e.children);
      else if (e.kind === 'page' && e.refused) onRefused(e.refused);   // named by a web address: not read (#1050)
      else if (e.kind === 'page' && e.src) srcs.push(e.src);
    }
  };
  walk((navModel ?? { entries: [] }).entries);
  return [...new Set(srcs)];
}

/**
 * Discover a WEBSITE master's pages (#223 / #246). A website's pages are `<item src>` entries nested
 * inside `<nav>` — NOT assembler children (MASTER_SRC_TAGS excludes `<item>`), so assembly reads none of them
 * and the live folder would 404 on every page fetch. The pages live in the nav
 * model: run the website pipeline once and read the external page srcs (descending `<nav-group>`s) — the
 * SAME set mountLiveWebsite fetches at runtime, so the folder ships exactly the pages the shell requests.
 * Deduped, document order.
 *
 * @param {string} masterSource - the website master's `.emd` source text.
 * @returns {{ pages: string[], title: string }} the external page `src` filenames, deduped, and the site's title as the
 *   run read it (ENSCRIBE_TITLE)
 */
export function discoverWebsitePages(masterSource) {
  const proc = buildEnscribePipeline({});
  const file = { data: {} };
  // Recovered with its own text as it is read: a tag or an HTML block left open hides no page from the menu.
  const tree = proc.parse(masterSource);
  proc.data('enscribeRecoverText')(tree, masterSource);
  proc.runSync(tree, file);
  return { pages: collectWebsitePageSrcs(file.data[ENSCRIBE_NAV_MODEL]), title: file.data[ENSCRIBE_TITLE] };
}

// #626 (delivery-modes.md §"What travels with a document"): the files a book or an article names, made by
// the reading itself. The document is rendered once, as `render` renders it; the run's record holds every
// file it read — the files assembly read and the libraries and tables' data the engine read — and its page
// writer lists the files the page shows (each `src`) and links to (each `href`; ENSCRIBE_PAGE_NAMES, #625). A URL
// names no file here, except one whose text the command fetched and gave the run (`given`, #944): the record
// holds that text, and the page carries it under its address (`fetched`). Each name is in the one spelling,
// relative to the master's folder, or from `/`. The same page says whether it holds a diagram (`diagrams`), whose
// library no delivery puts inside (#715). `file` is the run's file, whose record says what the run missed.
// `projectDir`: the project's folder, the site's for a website's page (#625). `siteSettings`: a website's page is read
// with its website's main file's settings, as every read of it is (master-document.md, "A website's settings reach its
// pages"), so that its list holds what the page reads and shows on the site (a file a setting names, the pictures its
// strict mode reads).
function documentFiles(masterPath, given = null, projectDir = dirname(masterPath), trailing = undefined, value = undefined, siteSettings = null) {
  // `trailing`: a website's page is read with the menu's text after its item, which a one-file copy shows (#824).
  // `value`: a page written in the site's menu is read from no file of its own: its text is all `trailing`, named from
  // the main file (`masterPath`).
  const data = { ...(given ? { [ENSCRIBE_LOADED_SOURCES]: given } : {}), ...(siteSettings ? { [ENSCRIBE_SITE_SETTINGS]: siteSettings } : {}) };
  const file = renderArticleFile({ value: value ?? readFileSync(masterPath, 'utf8'), path: masterPath, data, ...(trailing ? { trailing } : {}) },
    { assetsDir: dirname(masterPath), projectDir });
  const record = file.data[ENSCRIBE_FILES_READ] instanceof Map ? [...file.data[ENSCRIBE_FILES_READ]] : [];
  const documents = record.filter(([, r]) => r.document).map(([name]) => name);
  const read = [...documents, ...record.filter(([name, r]) => !r.document && !isWebAddress(name)).map(([name]) => name)];
  const fetched = record.filter(([name, r]) => isWebAddress(name) && typeof r.content === 'string');
  // A web address the command could not fetch: the reader's words (a run that fetched nothing holds none).
  const unfetched = record.filter(([name, r]) => isWebAddress(name) && r.error != null);
  const page = file.data[ENSCRIBE_PAGE_NAMES];
  const shown = page.shown.filter((name) => !read.includes(name));
  const linked = page.linked.filter((name) => !read.includes(name) && !shown.includes(name));
  return { file, title: file.data[ENSCRIBE_TITLE], documents, read, fetched, unfetched, shown, linked, pdfs: page.pdfs, web: page.web, diagrams: (file.data[ENSCRIBE_PAGE_DIAGRAMS] ?? []).length > 0 };
}

const isFileOn = (path) => { try { return statSync(path).isFile(); } catch { return false; } };
// A name is a web address (#625): read in the document's folder (`fileAt`), and held in the live folder where the page asks
// for it, the name read in the live folder (`placeOf`, lib/folder-names.js); a name from `/` is read in the project's
// folder and held from the live folder's top. A name with no place inside (one that climbs out of the folder, however it
// is spelled) is read where it is; the folder cannot hold it without writing outside itself.

// The words a build says of a document's files, in one place (plain words; no issue numbers).
const listFiles = (names) => (names.length === 1 ? `the file it names: ${names[0]}` : `the ${names.length} files it names: ${names.join(', ')}`);
// A file that is not there is said in the one wording, `file not found` (principles.md; #919): a file a page shows by
// notThere, the site's icon by iconNotThere (lib/output-files.js), a file a page links to by linkNotThere.
const linkNotThere = (master, name) => `${master} links to ${name}: ${FILE_NOT_FOUND}`;

/**
 * Build a self-standing live folder for a master document — book OR article (#216): copy the master
 * + its `src` children + the shell assets + engine bundle into `outDir` (flat), and write the
 * emitted live shell there. The shell is type-agnostic (it mounts via mountLiveShell, which
 * dispatches by `<meta type>` at runtime), so this helper does not care which kind the master is.
 *
 * @param {object} opts
 * @param {string} opts.master - path to the master `.emd` (a `<meta type=book>` with book-part `src`
 *   children, or a `<meta type=article>` — single-file, or with `<section src>` children).
 * @param {string} opts.outDir - the live folder to write (created if missing).
 * @param {string} [opts.title] - the shell <title>. Order: explicit `title` → the master
 *   document's own `<title>` → the master filename (#228).
 * @param {boolean} [opts.edit=false] - default the shell to the editor (#213; `?edit` always works).
 * @param {'siblings'|'cdn'|'inlined'} [opts.delivery='siblings'] - the chrome asset-delivery mode
 *   (#363/#364; delivery-modes.md §"Asset delivery"). `siblings` (default) copies the four chrome assets
 *   flat and references them; `cdn` copies none and references the pinned jsDelivr package; `inlined`
 *   embeds engine + CSS + display assets + the editor in the shell (copying NO chrome), so the served
 *   folder needs no network. The document `.emd` content is copied flat in every mode (it is fetched).
 * @param {object|null} [opts.given] - the files the command fetched, by address (#944): a read made here is given them
 * @param {object|null} [opts.read] - the read the command made already (readLiveDocument), which the folder is written
 *   from: an article's or a book's run; a website's pages' (those written in the menu too) and footer's reads, and what
 *   they fetched, which it holds
 * @param {import('vfile').VFile} [opts.record] - the build's own record: what it says of the files the folder holds (one
 *   that is not there, one outside the folder, a picture in PDF), each a message of the kind `files:…`, which the command
 *   prints (delivery-modes.md, "Diagnostics": a message is said in one way, to the run). The page says its run's own
 *   messages when it is opened. A new record when none is given; the result carries it.
 * @returns {{ outDir: string, master: string, children: string[], assets: string[], delivery: string, held: string[],
 *   fromTheWeb: string[], record: import('vfile').VFile }} `held`: the addresses of the texts the page holds;
 *   `fromTheWeb`: what the page fetches from the web when it is opened
 */
export function buildLiveFolder({ master, outDir, title, edit = false, delivery = 'siblings', given = null, read: readGiven = null, record = new VFile({ path: master }) }) {
  if (!DELIVERY_VALUES.has(delivery)) {
    throw new CliError(`buildLiveFolder: unknown asset delivery "${delivery}" (expected siblings | cdn | inlined)`);
  }
  // The folder is written from the read the command made (readLiveDocument), or one made here the same way: there is one
  // reading of what the folder holds.
  const read = readGiven ?? readLiveDocument(master, given);
  const masterPath = resolve(master);
  const out = resolve(outDir);
  const masterName = basename(masterPath);
  const masterDir = dirname(masterPath);
  const say = (words, kind) => record.message(words, undefined, `files:${kind}`);

  // What the folder holds is listed first, as one list (lib/output-files.js; website.md, "What a website's outputs hold"),
  // and written once no two of its files, or one of them and one of the folder's own, stand at one place (#1092). Each
  // file is copied to its place, skipping a self-copy (the source may already be there, e.g. when building in place over a
  // committed example folder); a picture in PDF has its SVG made there.
  const said = pdfSayings();
  const plan = [];
  const copyInto = (srcPath, name) => {
    const dest = join(out, name);
    if (resolve(srcPath) !== dest) {
      mkdirGuarded(dirname(dest));   // a website page may sit in a subdir (sources/…); flat for book/article (no-op)
      copyFileGuarded(srcPath, dest);   // #413 no-stack sweep: clean CliError on a copy failure, not a raw stack
    }
  };

  // 1. the master + its children — so the folder is self-standing (the shell fetches them). A website's
  //    pages are NOT assembler children (`<item>` is excluded from MASTER_SRC_TAGS); discover them from
  //    the nav model instead (#223/#246), so the folder ships every page the shell will fetch. Book and
  //    article masters keep the assembler child set — byte-identical.
  //
  //    The master is parsed here for the website decision, its footer and its icon. A website's pages come from its menu,
  //    as the read ran it (readLiveDocument: `nav`); a book/article's children are the files its assembly reads (#633),
  //    from the read too (#1050). For a website that read is each page's and the footer's (#1066), which the pages and
  //    the footer below take rather than reading them again.
  const masterSource = readFileSync(masterPath, 'utf8');
  plan.push({ name: masterName, kind: 'page', by: masterName, from: masterPath, to: masterName, there: 'file' });
  const proc = buildEnscribePipeline({});
  const tree = proc.parse(masterSource);
  const isWebsite = classifyDocType(tree).type === 'website';
  let children;
  const files = [];     // #626: every file of a book or an article the folder holds, by its one name
  const missing = [];   // and every one it names that is not there
  let diagrams = null;  // whether it draws a diagram; for a website, whether a page does, from the read (null without it)
  const held = {};      // the texts the command fetched, by address, which the page holds (#1050)
  const fromTheWeb = [];  // what the page fetches from the web when it is opened (#1050)
  // The files a website's reading names (a page's, a page written in the menu, the footer), from the one list: each held
  // at its place; each one not there said, as the page shows it missing, but a name it links to, which may be a page's
  // address; each one outside the site's folder said and not held. `label`: the reading, as a line names it.
  const holdSiteFiles = (entries, label) => {
    for (const f of entries) {
      if (f.kind === 'linked' && f.there !== 'file') continue;
      if (f.there !== 'file') say(notThere(label, f.pdf ?? f.name), 'not-found');
      else if (f.to === null) say(`${label} names ${f.pdf ?? f.name}, which is outside the site's folder: the live folder does not hold ${f.pdf ? 'its picture' : 'it'}`, 'outside-folder');
      else plan.push(f);
    }
  };
  if (isWebsite) {
    // What the site's pages and footer fetched from the web (readLiveDocument, #1066): held in the page, under its address,
    // which every page's reader reads before it fetches; one the command could not fetch is said once, and the page
    // fetches it when it is opened.
    for (const [name, got] of read.fetched) held[name] = fetchedFile(name, got.content);
    for (const [name, got] of read.unfetched) say(`${got.by ?? masterName} names ${name}: ${got.error}; the folder does not hold it, and the page fetches it when it is opened`, 'not-fetched');
    fromTheWeb.push(...read.unfetched.map(([name]) => name), ...read.web);
    diagrams = read.diagrams;   // whether a page draws a diagram, from the read
    // The site's footer (master-document.md, the footer's line; #1052): its file, held where the live page fetches it, at
    // its name from the live folder's top, as the main file names it. Read off the main file before its run changes it.
    // One the site does not read, or that is not there, is said in the one sentence every surface says (footerNotShown);
    // the live page then shows the footer's marker.
    const footerSrc = siteFooterSource(tree.children);
    // A page named by a web address is not held, and the live page shows its failed page with the rule (#1050).
    children = collectWebsitePageSrcs(read.nav, (why) => say(`${why} — skipped`, 'not-held'));
    // The site's icon (#1093), one of its own files: held at its name from the live folder's top, as the built site holds
    // it, where the live page's top bar shows it.
    const icon = tree.children.find((n) => n?.type === 'enscribeTag' && n.tagname === 'meta')?.kwargs?.icon ?? null;
    if (icon && namesAFile(icon)) {   // one that names no file (a URL, `data:` among them) is written as it is
      const iconFile = fileOfTheSite(icon, 'site', masterDir, masterName);
      if (iconFile.there !== 'file') say(iconNotThere(masterName, icon, 'the live folder does not hold it'), 'not-found');
      else if (iconFile.to === null) say(`${masterName} names the icon ${icon}, which is outside its folder: the live folder does not hold it`, 'outside-folder');
      else plan.push(iconFile);
    }
    const footerNotRead = footerSrc ? notAFooterFile(footerSrc) : null;
    const footerNotShownSaid = (why) => record.message(footerNotShown(footerSrc, why), undefined, FOOTER_NOT_SHOWN);
    if (footerNotRead) footerNotShownSaid(footerNotRead);
    else if (footerSrc) {
      // A name the site reads, but that addresses no file here (`C:/x/footer.emd`, an escaped `/`), is not there, as the
      // built site finds it: notAFooterFile has already refused a name that climbs out of the site's folder.
      const footer = fileOfTheSite(footerSrc, 'site', masterDir, masterName);
      if (footer.from === null || footer.to === null || footer.there !== 'file') footerNotShownSaid(FILE_NOT_FOUND);
      else {
        plan.push(footer);
        // The files the footer reads, shows and links to, held where the live page asks for them, as a page's are (#1062):
        // read in the footer's folder, held in its folder in the live folder.
        let footerDoc = null;
        // The read's, or read again here when the read could not read it, to say why (as the folder's build always has).
        try { footerDoc = read.footer ?? documentFiles(footer.from, null, masterDir, undefined, undefined, read.settings); } catch (err) {
          say(`${masterName}: the footer ${footerSrc} could not be read for the files it names (${err.message}): the live folder holds only the footer`, 'not-read');
        }
        if (footerDoc) {
          holdSiteFiles(filesOfReading(footerDoc, { dir: dirname(footer.from), top: masterDir, folder: footerFolderOf(footerSrc), by: footer.to }),
            `${masterName}: the footer`);
        }
      }
    }
    // A page written in the menu (#1066, read by the command): the files it names, read in the main file's folder.
    for (const doc of read.inline) holdSiteFiles(filesOfReading(doc, { dir: masterDir, top: masterDir, by: masterName }), masterName);
  } else {
    // #626: a book or an article: every file it reads, shows or links to (documentFiles) is held at its one name; one it
    // names that is not there is said, once — the page shows it missing.
    const doc = read;   // the article's or the book's run (readLiveDocument)
    children = doc.documents;
    diagrams = doc.diagrams;
    // A file the command fetched (#1050; delivery-modes.md, "What a page carries"): held in the page, under its address,
    // which the page's reader reads before it fetches a name from the folder. One it could not fetch is said once, in the
    // reader's words, and the page fetches it when it is opened; so does the reader's browser each picture the page shows
    // by a web address, which a live folder does not hold. The folder's words name them (fromTheWeb).
    for (const [name, got] of doc.fetched) held[name] = fetchedFile(name, got.content);
    for (const [name, got] of doc.unfetched) say(`${masterName} names ${name}: ${got.error}; the folder does not hold it, and the page fetches it when it is opened`, 'not-fetched');
    fromTheWeb.push(...doc.unfetched.map(([name]) => name), ...doc.web);
    for (const f of filesOfReading(doc, { dir: masterDir, top: masterDir, by: masterName })) {
      // A picture in PDF (#907, "A picture in PDF"): the page shows the SVG of the PDF, made in the live folder, a build's
      // output. The PDF is the file the checks read.
      const source = f.pdf ?? f.name;
      if (f.there === 'missing' || (f.there === 'folder' && f.kind !== 'linked')) {
        missing.push(source);
        say(f.kind === 'linked' ? linkNotThere(masterName, source) : notThere(masterName, source), 'not-found');
      } else if (f.to === null) {
        say(`${masterName} names ${source}, which is outside its folder: the live folder does not hold ${f.pdf ? 'its picture' : 'it'}`, 'outside-folder');
      } else if (f.there === 'folder') {
        say(`${masterName} links to ${f.name}, a folder: the live folder does not copy it`, 'folder-linked');
      } else plan.push({ ...f, listed: true, ...(f.pdf ? { sayAs: f.pdf } : {}) });   // listed among the files it holds, once written
    }
  }
  // A live website's pages, by the `src` the main file gives each: its main file and its folder (#1060; emitLiveShell).
  const pages = {};
  for (const src of isWebsite ? children : []) {
    // #286: a website nav `<item src>` may resolve to a PAGE-DIRECTORY (src="home" → its body
    // home/index.emd, the #278 page-body model). Map it to its entry FILE via the SAME resolver the
    // static build uses (resolvePageSource — one shared resolver, not a fork) so copyFileSync gets a
    // file, not a directory (the EISDIR crash, #286). The file is held at its own path (#1069, below), which the
    // live page fetches from the page list. An unresolvable website page is skipped (warn), not a crash.
    const resolved = resolvePageSource(masterDir, src);
    if (!resolved) {
      say(`could not load "${src}": ${FILE_NOT_FOUND} — skipped`, 'not-found');
      continue;
    }
    // A page the main file names outside the site's folder is not held: its folder would stand outside the live folder
    // (#910, #625). The live page shows it as a page that could not be loaded.
    if (landsOutside(src)) {
      say(`${masterName} names the page ${src}, which is outside its folder: the live folder does not hold it`, 'outside-folder');
      continue;
    }
    // #1069: a live copy holds each file at its own path, as the site's folder holds it (delivery-modes.md, Mode: Live).
    // A website's page is held at its file's path (`pageReading`: its folder from the site's top, and its file), and
    // every file it reads, shows or links to at its path too, read from the page's folder; the live page fetches the
    // page there and reads its names from its folder with the one `new URL(rel, base)` rule. A path holds one file, so
    // two books' chapters of one name (#331) stay apart, and a page that names another page's file from `/` reads it.
    // Where the page's include chain begins and what it compares names from, as the site's build has them, for this
    // reading and for the live page (pageReading, #1060).
    const reading = pageReading(masterDir, resolved);
    pages[src] = reading;
    const pageDest = reading.folder ? `${reading.folder}/${reading.main}` : reading.main;
    plan.push({ name: src, kind: 'page', by: masterName, from: resolved.sourcePath, to: pageDest, there: 'file' });
    // The files the page names, from its reading (the one list; #1066: the read the command made, readLiveDocument): the
    // files it puts together (a book page's chapters, an included file), the libraries and tables' data its run reads,
    // the pictures it shows and the files it links to, each held at its own path, where the live page asks for it (#625;
    // delivery-modes.md, "A name is a web address"); a picture in PDF as the SVG made of it in the page's folder (#907).
    // No other file of the page's folder is held (#1088). A part that is not there is said, and the live page shows its
    // box, as the built site does.
    // The page's read; a page the read could not read is read again here, which says why (as it always has).
    const pageDoc = read.pages.get(resolved.sourcePath) ?? documentFiles(resolved.sourcePath, null, masterDir, undefined, undefined, read.settings);
    holdSiteFiles(filesOfReading(pageDoc, { dir: resolved.pageDir, top: masterDir, folder: reading.folder, by: pageDest }), `the page ${src}`);
  }

  // The folder's own files: the live page, `index.html`, and with `siblings` its four files of Enscribe (below, 2).
  const chrome = delivery === 'siblings' ? Object.keys(SHELL_ASSET_SPECS) : [];
  // Two different files at one place stop the build before it writes anything (#1092): the files listed above, and the
  // folder's own, the live page (`index.html`) and its files of Enscribe.
  checkPlaces(plan, new Map(['index.html', ...chrome].map((name) => [name, ENSCRIBE_FILE_WORDS[name]])), masterDir);
  mkdirGuarded(out);
  for (const f of plan) {
    if (f.pdf) {
      // Said by the PDF's name as an article writes it, or by its path in the site's folder, so that two pages' files of
      // one name stay two.
      if (makePdfPicture(f.from, join(out, f.to), f.sayAs ?? relative(masterDir, f.from).split(sep).join('/'), said) && f.listed) files.push(f.name);
    } else {
      copyInto(f.from, f.to);
      if (f.listed) files.push(f.name);
    }
  }

  for (const line of pdfLines(said)) say(line, 'pdf');

  // 2. the chrome assets, per the delivery mode (#363/#364). `siblings` copies all four flat; `cdn`
  //    copies none (the shell references the pinned jsDelivr package); `inlined` copies ONLY the editor
  //    sibling (engine + CSS + display are inlined into the shell). The document `.emd` content copied
  //    above is unchanged — every mode fetches it; delivery is about the chrome only.
  let copiedAssets;                 // the chrome filenames written into the folder (informational)
  let shellAssetOpts;               // the emitLiveShell asset options for this delivery
  if (delivery === 'cdn') {
    copiedAssets = [];
    shellAssetOpts = { assets: SINGLE_FILE_ASSETS };
  } else if (delivery === 'inlined') {
    copiedAssets = [];              // #365: engine + CSS + editor all inlined into the shell — copy no chrome
    shellAssetOpts = { assetBase: './', inline: readInlineChrome() };
  } else {                          // siblings (the deployed default)
    copiedAssets = copyShellAssets(out);
    shellAssetOpts = { assetBase: './' };
  }

  // 3. the emitted live shell. Title default (#228): explicit `title` → the tab (tabTitle: the document's own title,
  //    else the main file's name without its ending). The delivery-specific asset options select siblings / cdn / inlined.
  const shellTitle = title ?? tabTitle(read.title, masterName);
  writeFileGuarded(
    join(out, 'index.html'),
    emitLiveShell({ master: masterName, title: shellTitle, edit, ...shellAssetOpts, held, ...(isWebsite && { pages }) }),
    'utf8',
  );

  return { outDir: out, master: masterName, website: isWebsite, children, files, missing, diagrams, assets: copiedAssets, delivery, held: Object.keys(held), fromTheWeb, record };
}

/**
 * The read a live folder's build makes before it writes (#1050; delivery-modes.md, "What a page carries"): the
 * document's run and the files it names (documentFiles), with the files the command fetched given, so that
 * `readFetching` can fetch what the run missed; the folder is then written from it (`read`). A read writes nothing. A
 * website's live copy reads each of its pages and its footer so (#1066), as the built site reads them: their runs
 * (`files`), and what they fetched from the web, once for the whole site, which the folder holds; each page's read by its
 * file (`pages`), those written in the menu (`inline`), the footer's (`footer`), and the menu as it ran (`nav`, its model).
 * @param {string} master
 * @param {object|null} given
 * @returns {{ file: import('vfile').VFile|null, files?: import('vfile').VFile[], fetched: Array, unfetched: Array, web: string[], pages?: Map, inline?: Array, footer?: object|null, nav?: object, settings?: Map }}
 *   `settings`: a website's main file's, which each read of a page was given
 */
export function readLiveDocument(master, given = null) {
  const masterPath = resolve(master);
  const masterSource = readFileSync(masterPath, 'utf8');
  const proc = buildEnscribePipeline({});
  const tree = proc.parse(masterSource);
  if (classifyDocType(tree).type !== 'website') return documentFiles(masterPath, given);
  const masterDir = dirname(masterPath);
  // The site's pages, read for the menu as the built site reads it (ENSCRIBE_SITE_MENU): a page written in the menu
  // and the menu's text after a page's item are given to their pages, their places naming the main file (#974).
  const menu = new VFile({ path: masterPath, value: masterSource, data: { [ENSCRIBE_SITE_MENU]: true } });
  proc.runSync(proc.parse(masterSource), menu);
  const settings = menu.data[ENSCRIBE_CONFIG];   // the website's main file's, which every read of a page is given
  const docs = [];
  const pages = new Map();   // a page's file → its read, which the folder's build takes rather than reading it again
  const inline = [];         // the reads of the pages written in the menu, whose files the folder holds too
  // Each page is read once here, as the folder's build will hold it; one it will not hold (not there, outside the site's
  // folder, named by a web address) it says, and this read leaves. One that cannot be read is read by the folder's
  // build again, which says why (as it always has): this read only learns what to hold.
  const tryRead = (...args) => { try { const doc = documentFiles(...args); docs.push(doc); return doc; } catch { return null; } };
  // Each item's file, as the site's build finds it (menuItems). A file is one page, read with the menu's text after the
  // first item that names it (spec-internal-links.md, "A file is one page"): the text after a later item is not shown,
  // so the folder holds nothing it names. The live page says so.
  const { items, resolvedOf, again } = menuItems(menu.data[ENSCRIBE_NAV_MODEL]?.entries ?? [], masterDir);
  for (const page of items) {
    if (page.src == null) {   // written in the menu
      const doc = tryRead(masterPath, given, masterDir, page.body, '', settings);
      if (doc) inline.push(doc);
      continue;
    }
    if (page.refused || landsOutside(page.src) || again.has(page)) continue;
    const resolved = resolvedOf.get(page);
    if (!resolved) continue;
    const doc = tryRead(resolved.sourcePath, given, masterDir, page.body?.length ? page.body : undefined, undefined, settings);
    if (doc) pages.set(resolved.sourcePath, doc);
  }
  const footerSrc = siteFooterSource(tree.children);
  const footerPath = footerSrc && !notAFooterFile(footerSrc) && placeOf(footerSrc) !== null ? fileAt(masterDir, footerSrc, masterDir) : null;
  const footer = footerPath !== null && isFileOn(footerPath) ? tryRead(footerPath, given, masterDir, undefined, undefined, settings) : null;
  const once = (pairs) => [...new Map(pairs).entries()];   // one entry for an address several pages name
  // A file it could not fetch, with the file that names it, to be said once.
  const unfetched = once(docs.flatMap((doc) => doc.unfetched.map(([name, got]) => [name, { ...got, by: relative(masterDir, doc.file.path).split(sep).join('/') }])));
  return {
    file: null, title: menu.data[ENSCRIBE_TITLE], files: docs.map((doc) => doc.file), pages, inline, footer, nav: menu.data[ENSCRIBE_NAV_MODEL], settings,
    fetched: once(docs.flatMap((doc) => doc.fetched)), unfetched,
    web: [...new Set(docs.flatMap((doc) => doc.web))], diagrams: docs.some((doc) => doc.diagrams),
  };
}

/**
 * A one-file page with the pictures it shows by a web address carried (#1050; delivery-modes.md, "The files it names,
 * carried"): the command fetched their bytes once the page was read (`got.pictures`, by address); the page's shell is
 * written again with them (`res.emitWith`), and the document is not read again. A picture is carried only when it is one
 * a browser shows: its type as the server said it, or by its address's ending when the server said another kind (a raw
 * file on GitHub is sent as text); a picture in PDF is not. Each picture not carried has its reason: `got.failed`, and
 * these. The page's words name each still fetched when the page is opened (`fromTheWeb`).
 * @param {object} res - what buildSingleFile made
 * @param {{ pictures: object, failed: Array<[string, string]> }} got
 * @returns {{ res: object, notCarried: Array<[string, string]> }}
 */
export function withPictures(res, got) {
  const more = {};
  const notCarried = [...got.failed];
  for (const [name, picture] of Object.entries(got.pictures)) {
    if (!res.web.includes(name)) continue;
    const byEnding = FILE_MIME[extname(new URL(name, 'https://host.invalid/').pathname).toLowerCase()];
    const mime = picture.mime.startsWith('image/') ? picture.mime : byEnding ?? picture.mime;
    if (mime.startsWith('image/')) more[name] = { mime, b64: picture.b64 };
    else notCarried.push([name, `not a picture a browser shows (${mime})`]);
  }
  if (Object.keys(more).length === 0) return { res, notCarried };
  return {
    res: { ...res, html: res.emitWith(more), carried: [...res.carried, ...Object.keys(more)], fromTheWeb: res.fromTheWeb.filter((name) => !more[name]) },
    notCarried,
  };
}

/** A text the command fetched, as a page that holds its files holds it: its type by its address's ending, its bytes. */
function fetchedFile(name, content) {
  return { mime: FILE_MIME[extname(new URL(name, 'https://host.invalid/').pathname).toLowerCase()] ?? 'text/plain', b64: Buffer.from(content, 'utf8').toString('base64') };
}

// #626: the MIME type a carried file is labelled with, by its extension (a picture is shown from its bytes,
// so its type matters; a text file is read as text whatever its label).
const FILE_MIME = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.avif': 'image/avif', '.bmp': 'image/bmp',
  '.tif': 'image/tiff', '.tiff': 'image/tiff', '.ico': 'image/x-icon',
  '.bib': 'text/plain', '.emd': 'text/plain', '.csv': 'text/csv', '.tsv': 'text/tab-separated-values',
  '.json': 'application/json', '.yaml': 'text/yaml', '.yml': 'text/yaml', '.txt': 'text/plain', '.pdf': 'application/pdf',
};

/**
 * Build a SINGLE HTML file for ONE document (delivery-modes.md §Mode: Single-file): the master `.emd`,
 * EMBEDDED exactly as written (a `<template>` the engine reads at mount via `mountLiveDocument`), and
 * beside it every file the document reads and shows — its section, chapter and included files, its
 * libraries, its tables' data, its pictures — carried by their one names (#626; §"What travels with a
 * document"). The chrome/display assets come from the web, or are inlined. The page renders with no fetch
 * of the document or its files. A file the document only links to is not carried; it is named, once, as
 * is each file the document names that is not there.
 *
 * EDITABILITY GATE (scope C): the document is editable IFF it is one file — no `<… src>` entry that names a file of
 * the project (`namesFilesOfTheProject`, beside the structural gate `hasMasterSrcEntries`, #426; a part named by a web
 * address holds nothing, #1050) — and an article: not a website (whose `<item src>` pages are
 * not carried), and not a book, whose editor edits a chapter's own file, which a book written in one file
 * has none of (#783). A document kept in several files is carried whole and opens read-only; so does a
 * book written in one file; each is said.
 *
 * @param {object} opts
 * @param {string} opts.master - path to the master `.emd`.
 * @param {string} [opts.title] - the page <title>. Order: explicit → the document's `<title>` → filename.
 * @param {boolean} [opts.edit=false] - default the editable file to the editor (`?edit` always works).
 * @param {string} [opts.assetBase] - override the web asset base (default: jsDelivr; see emit-shell.js).
 * @param {'cdn'|'inlined'} [opts.delivery='cdn'] - the chrome asset-delivery mode (#363/#364). `cdn`
 *   (default) references the pinned jsDelivr package; `inlined` embeds engine + CSS + display assets in
 *   the file so it opens from `file://` with no network (a diagram's library still loads from the web). `siblings` is invalid for a single file
 *   (there are no siblings) and throws.
 * @param {object|null} [opts.site] - a one-file copy of a website's page (#824): `{slug, base, references, settings}`,
 *   the page's name, where the site is published, its references (each page's place and each target's) and the settings
 *   of its main file, by name (static-website.js); the files the page links to are the site's
 * @param {string|null} [opts.projectDir] - the project's folder, where a name from `/` is read (#625): the document's own
 *   folder, unless the copy is of a website's page, whose project's folder is the site's.
 * @param {import('vfile').VFile} [opts.record] - the build's own record: what it says of the files the page holds (one
 *   that is not there, one it links to and does not hold, a picture in PDF, why it opens read-only), each a message of
 *   the kind `files:…`, which the command prints (delivery-modes.md, "Diagnostics": a message is said in one way, to the
 *   run). The page says its run's own messages when it is opened. A new record when none is given; the result carries
 *   it. A website's one-file copies say onto the site's record.
 * @param {object|null} [opts.given] - the files the command fetched, by address (#944, readFetching): the run reads
 *   with them, and the page carries each one the run read. `file` (returned) is the run's file, whose record says
 *   what the run missed.
 * @returns {{ html: string, master: string, editable: boolean, childSrcs: string[], websitePages: string[], type: string, carried: string[], linked: string[], missing: string[], diagrams: boolean|null, delivery: string, file: import('vfile').VFile|null, web: string[], fromTheWeb: string[], emitWith: Function, record: import('vfile').VFile }}
 *   `web`: the pictures the page shows by a web address; `fromTheWeb`: what it fetches when it is opened; `emitWith`: the
 *   page's shell written again with more files (withPictures, #1050)
 *   `carried`: the files in the page; `linked`: the files it links to and does not carry; `missing`: the
 *   files it names that are not there; `diagrams`: whether it draws a diagram (null for a website).
 */
export function buildSingleFile({ master, title, edit = false, assetBase, delivery = 'cdn', site = null, projectDir = null, record = new VFile({ path: master }), pdfSaid = null, given = null }) {
  if (delivery === 'siblings') {
    throw new CliError('buildSingleFile: --assets siblings is invalid for a single file (it has no siblings); use cdn or inlined');
  }
  if (!DELIVERY_VALUES.has(delivery)) {
    throw new CliError(`buildSingleFile: unknown asset delivery "${delivery}" (expected cdn | inlined)`);
  }
  const masterPath = resolve(master);
  const masterName = basename(masterPath);
  const masterDir = dirname(masterPath);
  const masterSource = readFileSync(masterPath, 'utf8');
  const say = (words, kind) => record.message(words, undefined, `files:${kind}`);
  // The project's folder, where a name from `/` is read (#625): the document's own, or the site's for a copy of a page.
  const topDir = projectDir ?? masterDir;

  // One structuring read: parse once, derive the type and the editability gate from it.
  const proc = buildEnscribePipeline({});
  const tree = proc.parse(masterSource);
  const type = classifyDocType(tree).type;
  const siteRun = type === 'website' ? discoverWebsitePages(masterSource) : null;
  const websitePages = siteRun?.pages ?? [];
  // Kept in several files: the master names another file of the project (a part named by a web address holds nothing).
  const several = namesFilesOfTheProject(tree);
  const editable = !several && type !== 'book' && websitePages.length === 0;

  // #626: the files the document reads and shows are carried; a file it only links to is not.
  // A copy of a website's page is read with the site's settings, as the site read it (master-document.md).
  const siteSettings = site ? new Map(Object.entries(site.settings)) : null;
  const doc = type === 'website' ? null : documentFiles(masterPath, given, topDir, site?.trailing, undefined, siteSettings);
  const files = {};
  const carried = [];
  const missing = [];
  // The website build that makes this copy says the run's lines of its pictures in PDF once, with its own (`pdfSaid`).
  const said = pdfSaid ?? pdfSayings();
  // The files it reads and shows, from the one list (lib/output-files.js): each carried by its name, wherever it lives —
  // the page's reader reads it by that name. The file is the one the name addresses, read as a web address in the master's
  // folder (#625).
  for (const f of doc ? filesOfReading(doc, { dir: masterDir, top: topDir, by: masterName, kinds: ['part', 'read', 'shown'] }) : []) {
    if (f.there !== 'file') { missing.push(f.pdf ?? f.name); continue; }
    // A picture in PDF (#907, "A picture in PDF"): the page carries the SVG made of it, not the PDF.
    if (f.pdf) {
      const svg = pdfSvg(f.from, f.pdf, said);
      if (svg) { files[f.name] = { mime: 'image/svg+xml', b64: svg.toString('base64') }; carried.push(f.name); }
      continue;
    }
    files[f.name] = { mime: FILE_MIME[extname(f.name).toLowerCase()] ?? 'application/octet-stream', b64: readFileSync(f.from).toString('base64') };
    carried.push(f.name);
  }
  // A one-file copy of a website's page carries the site's footer and the files the footer reads and shows, each under
  // its name from the site's top (`/footer.emd`), by which the copy reads it (showCopyFooter, browser.js; the design's
  // question 2, reply 70); a picture in PDF as the SVG made of it, a file fetched from the web under its address. A
  // footer the site does not read (notAFooterFile), or that is not there, is not carried; the copy shows the footer's
  // marker and says why.
  const footerCarried = [];   // the footer's files, under their names from the site's top: said apart from the page's
  const footerPath = site?.footer && !notAFooterFile(site.footer) ? fileAt(topDir, site.footer, topDir) : null;
  if (footerPath !== null && isFileOn(footerPath)) {
    const folder = footerFolderOf(site.footer).replace(/\/$/, '');   // its folder from the site's top
    const keep = (key, file) => { files[key] = file; footerCarried.push(key); };
    const fileOf = (abs) => ({ mime: FILE_MIME[extname(abs).toLowerCase()] ?? 'application/octet-stream', b64: readFileSync(abs).toString('base64') });
    keep(`/${pathFromTheTop(site.footer, '')}`, fileOf(footerPath));
    let footerDoc = null;
    try { footerDoc = documentFiles(footerPath, given, topDir, undefined, undefined, siteSettings); } catch (err) {
      say(`${masterName}: the site's footer ${site.footer} could not be read for the files it names (${err.message}): the copy holds only the footer`, 'not-read');
    }
    for (const f of footerDoc ? filesOfReading(footerDoc, { dir: dirname(footerPath), top: topDir, by: site.footer, kinds: ['part', 'read', 'shown'] }) : []) {
      if (f.there !== 'file') continue;
      if (f.pdf) {
        const svg = pdfSvg(f.from, f.pdf, said);
        if (svg) keep(`/${pathFromTheTop(f.name, folder)}`, { mime: 'image/svg+xml', b64: svg.toString('base64') });
      } else keep(`/${pathFromTheTop(f.name, folder)}`, fileOf(f.from));
    }
    for (const [name, read] of footerDoc ? footerDoc.fetched : []) keep(name, fetchedFile(name, read.content));
  }
  // A file the command fetched (#944): carried under the address the document names, which the page's reader reads
  // first (delivery-modes.md, "What a page carries"), so the page shows it with no network.
  for (const [name, read] of doc ? doc.fetched : []) {
    files[name] = fetchedFile(name, read.content);
    carried.push(name);
  }
  // One the command could not fetch is said once, in the reader's words: the page does not hold it (delivery-modes.md,
  // "The run says it reached out").
  for (const [name, read] of doc ? doc.unfetched : []) say(`${masterName} names ${name}: ${read.error}; the page does not hold it, and fetches it when it is opened`, 'not-fetched');
  // What the page will fetch from the web when it is opened: a file the command could not fetch, and each picture it shows
  // by a web address until withPictures carries it (#1050).
  const fromTheWeb = doc ? [...doc.unfetched.map(([name]) => name), ...doc.web] : [];
  if (!pdfSaid) for (const line of pdfLines(said)) say(line, 'pdf');
  // In a one-file copy of a website's page, a file it links to is where the page is published (#824), the site's to hold.
  const linked = [];
  for (const f of doc && !site ? filesOfReading(doc, { dir: masterDir, top: topDir, by: masterName, kinds: ['linked'] }) : []) {
    if (f.there !== 'missing') linked.push(f.name);
    else { missing.push(f.name); say(linkNotThere(masterName, f.name), 'not-found'); }
  }

  // A copy of a website's page says nothing of a file its page shows that is not there: the website's build said it on
  // the page's run, in the same words (static-website.js, filesToCopy; reply 42-107, question 1).
  for (const name of site ? [] : missing) if (!doc?.linked.includes(name)) say(notThere(masterName, name), 'not-found');
  for (const name of linked) say(`${masterName} links to ${name}, which is not inside the page: the link works where that file sits beside the page`, 'not-carried');
  if (websitePages.length > 0) {
    say(`${masterName} is a website: the page holds one document, and its ${websitePages.length} pages are not inside it (it opens read-only)`, 'read-only');
  } else if (several) {
    say(`${masterName} is kept in ${1 + (doc?.documents.length ?? 0)} files: the page holds them all and opens read-only (the editor edits one file)`, 'read-only');
  } else if (!editable) {
    say(`${masterName} is a book written in one file: its chapters have no file of their own, so the page opens read-only (the editor edits a chapter's file)`, 'read-only');
  }

  const fileTitle = title ?? tabTitle((doc ?? siteRun).title, masterName);
  // INLINED delivery (#364): embed the chrome + display bytes so the file needs no network (but to draw a
  // diagram, #715).
  const inline = delivery === 'inlined' ? readInlineChrome() : undefined;
  // A copy of a website's page carries the folder its names are read in, from the site's top, from which its include
  // chain compares names (#1060).
  const carriedSite = site && { ...site, folder: fromTheProjectTop(topDir, masterDir) };
  const shell = { source: masterSource, title: fileTitle, edit, editable, assetBase, inline, master: masterName, site: carriedSite };
  const html = emitSingleFileShell({ ...shell, files });   // #630: its name heads the include chain
  // The page's shell written again with more files (#1050: the pictures it shows by a web address, once fetched); the
  // document is not read again, so its lines are said once.
  const emitWith = (more) => emitSingleFileShell({ ...shell, files: { ...files, ...more } });
  return { html, master: masterName, editable, childSrcs: doc ? doc.documents : [], websitePages, type, carried, footerCarried, linked, missing, diagrams: doc ? doc.diagrams : null, delivery, file: doc?.file ?? null, web: doc ? doc.web : [], fromTheWeb, emitWith, record };
}

/**
 * What a page with everything inside still needs the network for: the library that draws a diagram (#715;
 * delivery-modes.md §"Asset delivery"), and each file it names on the web and does not hold, which it fetches when it
 * is opened (#1050): a file the command could not fetch, a picture whose address did not answer with it. `diagrams` is
 * null for a website, whose pages the build does not render.
 * @param {{diagrams: boolean|null, fromTheWeb?: string[]}} res
 */
const networkNeeded = ({ diagrams, fromTheWeb = [] }) => {
  if (fromTheWeb.length > 0) {
    const files = `the ${fromTheWeb.length} file${fromTheWeb.length === 1 ? '' : 's'} it names on the web and does not hold`;
    return `the network for ${files}: ${fromTheWeb.join(', ')}${diagrams ? ', and to draw its diagrams' : ''}`;
  }
  return diagrams === null ? 'no network, except to draw a diagram if a page has one' : diagrams ? 'no network, except to draw its diagrams' : 'no network';
};


/**
 * What a `--single-file` build wrote, in plain words, for the command line to print (#626): the page, the
 * files inside it, and how it opens. (Each file not there, or linked and not carried, was said once by
 * the build's warnings.)
 * @param {string} output - the page's file name as the reader gave it.
 * @param {ReturnType<typeof buildSingleFile>} res
 * @returns {string[]}
 */
export function singleFileWords(output, res) {
  const lines = [`Wrote ${output}. It holds ${res.master}${res.carried.length ? ` and ${listFiles(res.carried)}` : ''}.`];
  if (res.footerCarried?.length) lines.push(`It holds the site's footer too: ${res.footerCarried.join(', ')}.`);
  if (res.editable) lines.push('It can be edited in a browser, and Save writes the page again, with the changes in it.');
  lines.push(res.delivery === 'inlined' ? `It needs ${networkNeeded(res)}.` : 'It loads Enscribe from the web when it is opened.');
  return lines;
}

/**
 * What a `--live` build wrote, in plain words (#626): the folder, the document and its files, the page,
 * and the engine. (Each file not there was said once by the build's warnings.)
 * @param {string} output - the folder as the reader gave it.
 * @param {ReturnType<typeof buildLiveFolder>} res
 * @returns {string}
 */
export function liveFolderWords(output, res) {
  const n = res.files.length;
  const what = res.website
    ? `${res.master} and its ${res.children.length} page${res.children.length === 1 ? '' : 's'}`
    : `${res.master}${n ? ` and ${n === 1 ? 'the file it names' : `the ${n} files it names`} (${res.files.join(', ')})` : ''}`;
  const h = res.held?.length ?? 0;
  const fetched = h ? `, ${h === 1 ? 'the file it fetched from the web' : `the ${h} files it fetched from the web`} (in index.html)` : '';
  const engine = res.delivery === 'inlined' ? `and index.html, which holds Enscribe (it needs ${networkNeeded(res)})`
    : res.delivery === 'cdn' ? 'and index.html, which loads Enscribe from the web'
    : `index.html, and the ${res.assets.length} files of Enscribe`;
  return `Wrote a live folder to ${output.replace(/\/+$/, '')}/. It holds ${what}${fetched}, ${engine}.`;
}
