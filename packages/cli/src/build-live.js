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
import { buildEnscribePipeline, assembleRecordingReads, namesFilesOfTheProject, emitLiveShell, emitSingleFileShell, extractDocumentTitle, getInlineDisplayHead, collectDslNames, SINGLE_FILE_ASSETS, siteFooterSource, notAFooterFile, footerFolderOf, flattenNavPages } from '@enscribejs/enscribe';
import { ENSCRIBE_NAV_MODEL, ENSCRIBE_SITE_MENU, ENSCRIBE_FILES_READ, ENSCRIBE_LOADED_SOURCES, ENSCRIBE_PAGE_NAMES } from '@enscribejs/enscribe/core/file-data-keys';
import { classifyDocType } from '@enscribejs/enscribe/interpreter/lib/classify-doc-type';
import { FILE_NOT_FOUND } from '@enscribejs/enscribe/core/read-failure';
import { pathFromTheTop } from '@enscribejs/enscribe/core/paths';
import { CliError } from './lib/cli-error.js';
import { writeFileGuarded, copyFileGuarded, mkdirGuarded } from './lib/safe-write.js';
import { pdfSayings, pdfSvg, makePdfPicture, pdfLines } from './pdf-pictures.js';
import { resolvePageSource, pageDirAssets, pageReading } from './static-website.js';
import { renderArticleFile, fromTheProjectTop } from './render-document.js';
import { landsOutside, placeOf } from './lib/folder-names.js';
import { fileAt, readFileAt } from '@enscribejs/enscribe/interpreter/lib/file-at';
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

/**
 * The files a master pulls in — its section and chapter files and its included files, at any depth —
 * are exactly the files assembly reads for it (#633; master-document.md §"The files assembly reads"):
 * assemble once, reading from the master's folder, and take the names assembly asked for. `read` is
 * every file, each once (the live folder's copy list); `named` is the files the master names itself.
 * A file that is not there is listed too (assembly asked for it); nothing parses a file only to find
 * the files it names. Assembly's own warnings are not said here: the page says them when it renders.
 * The chain begins with the master's own name and compares names from the master's folder, as the live
 * page's does: the live build tells the live page each page's file (`enscribe-pages`), so a loop back to
 * the page is caught at its first return in both, and no second name of the page is copied (#1060; it
 * was not seeded while the live page named a page's own file by a rule of its own, #633's comment, item 4).
 *
 * @param {object} proc - the pipeline whose parser assembly uses.
 * @param {string} source - the master's source.
 * @param {string} dir - the master's folder.
 * @param {string} [projectDir] - the project's folder, where a name from `/` is read: the master's, or the site's for a
 *   website's page (#625).
 * @param {string} [selfSrc] - the master's own file name, which heads the include chain (#630).
 * @returns {{ read: string[], named: string[] }}
 */
function filesAssemblyReads(proc, source, dir, projectDir = dir, selfSrc = '') {
  const { read, named } = assembleRecordingReads({
    source, selfSrc,
    // Each file recovered with its own text as it is read, as the page's reading does: a tag left open hides no part
    // from this record (shorthand-syntax.md, "A tag that a blank line ends").
    parse: (s) => { const tree = proc.parse(s); proc.data('enscribeRecoverText')(tree, s); return tree; },
    readFile: (name) => readFileAt(dir, name, projectDir),   // a web address, read in the master's folder (#625)
    here: fromTheProjectTop(projectDir, dir),   // the include chain compares paths from the project's top (#1060)
  });
  return { read, named };
}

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
 * @returns {string[]} the external page `src` filenames, deduped.
 */
export function discoverWebsitePages(masterSource) {
  const proc = buildEnscribePipeline({});
  const file = { data: {} };
  // Recovered with its own text as it is read: a tag or an HTML block left open hides no page from the menu.
  const tree = proc.parse(masterSource);
  proc.data('enscribeRecoverText')(tree, masterSource);
  proc.runSync(tree, file);
  return collectWebsitePageSrcs(file.data[ENSCRIBE_NAV_MODEL]);
}

// #626 (delivery-modes.md §"What travels with a document"): the files a book or an article names, made by
// the reading itself. The document is rendered once, as `render` renders it; the run's record holds every
// file it read — the files assembly read and the libraries and tables' data the engine read — and its page
// writer lists the files the page shows (each `src`) and links to (each `href`; ENSCRIBE_PAGE_NAMES, #625). A URL
// names no file here, except one whose text the command fetched and gave the run (`given`, #944): the record
// holds that text, and the page carries it under its address (`fetched`). Each name is in the one spelling,
// relative to the master's folder, or from `/`. The same page says whether it holds a diagram (`diagrams`), whose
// library no delivery puts inside (#715). `file` is the run's file, whose record says what the run missed.
// `projectDir`: the project's folder, the site's for a website's page (#625).
function documentFiles(masterPath, given = null, projectDir = dirname(masterPath), trailing = undefined, value = undefined) {
  // `trailing`: a website's page is read with the menu's text after its item, which a one-file copy shows (#824).
  // `value`: a page written in the site's menu is read from no file of its own: its text is all `trailing`, named from
  // the main file (`masterPath`).
  const file = renderArticleFile({ value: value ?? readFileSync(masterPath, 'utf8'), path: masterPath, ...(given ? { data: { [ENSCRIBE_LOADED_SOURCES]: given } } : {}), ...(trailing ? { trailing } : {}) },
    { assetsDir: dirname(masterPath), projectDir });
  const record = file.data[ENSCRIBE_FILES_READ] instanceof Map ? [...file.data[ENSCRIBE_FILES_READ]] : [];
  const documents = record.filter(([, r]) => r.document).map(([name]) => name);
  const read = [...documents, ...record.filter(([name, r]) => !r.document && !isWebAddress(name)).map(([name]) => name)];
  const fetched = record.filter(([name, r]) => isWebAddress(name) && typeof r.content === 'string');
  // A web address the command could not fetch: the reader's words (a run that fetched nothing holds none).
  const unfetched = record.filter(([name, r]) => isWebAddress(name) && r.error != null);
  const html = String(file);
  const page = file.data[ENSCRIBE_PAGE_NAMES];
  const shown = page.shown.filter((name) => !read.includes(name));
  const linked = page.linked.filter((name) => !read.includes(name) && !shown.includes(name));
  return { file, documents, read, fetched, unfetched, shown, linked, pdfs: page.pdfs, web: page.web, diagrams: collectDslNames(html).size > 0 };
}

const isFileOn = (path) => { try { return statSync(path).isFile(); } catch { return false; } };
const existsOn = (path) => { try { statSync(path); return true; } catch { return false; } };
// A name is a web address (#625): read in the document's folder (`fileAt`), and held in the live folder where the page asks
// for it, the name read in the live folder (`placeOf`, lib/folder-names.js); a name from `/` is read in the project's
// folder and held from the live folder's top. A name with no place inside (one that climbs out of the folder, however it
// is spelled) is read where it is; the folder cannot hold it without writing outside itself.

// The words a build says of a document's files, in one place (plain words; no issue numbers).
const listFiles = (names) => (names.length === 1 ? `the file it names: ${names[0]}` : `the ${names.length} files it names: ${names.join(', ')}`);
// A file that is not there is said in the one wording, `file not found` (principles.md; #919).
export const notThere = (master, name) => `${master} names ${name}: ${FILE_NOT_FOUND}; the page shows it missing`;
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
 *   from: an article's or a book's run; a website's pages' and footer's reads, and what they fetched, which it holds
 * @returns {{ outDir: string, master: string, children: string[], assets: string[], delivery: string, held: string[],
 *   fromTheWeb: string[] }} `held`: the addresses of the texts the page holds; `fromTheWeb`: what the page fetches from
 *   the web when it is opened
 */
export function buildLiveFolder({ master, outDir, title, edit = false, delivery = 'siblings', given = null, read = null }) {
  if (!DELIVERY_VALUES.has(delivery)) {
    throw new CliError(`buildLiveFolder: unknown asset delivery "${delivery}" (expected siblings | cdn | inlined)`);
  }
  const masterPath = resolve(master);
  const out = resolve(outDir);
  mkdirGuarded(out);
  const masterName = basename(masterPath);
  const masterDir = dirname(masterPath);

  // Copy `srcPath` into the folder as `name`, skipping a self-copy (the source may already be there,
  // e.g. when building in place over a committed example folder).
  const said = pdfSayings();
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
  //    ONE structuring pass here (#316/1-E): parse the master ONCE for the website decision. A website needs
  //    the structuring runSync (its pages live in the nav model on file.data); a book/article's children
  //    are the files its assembly reads (#633), from the read the command made already (`read`,
  //    readLiveDocument, #1050). For a website that read is each page's and the footer's (#1066), which the
  //    pages and the footer below take rather than reading them again.
  const masterSource = readFileSync(masterPath, 'utf8');
  copyInto(masterPath, masterName);
  const proc = buildEnscribePipeline({});
  const tree = proc.parse(masterSource);
  const isWebsite = classifyDocType(tree).type === 'website';
  let children;
  const files = [];     // #626: every file of a book or an article the folder holds, by its one name
  const missing = [];   // and every one it names that is not there
  let diagrams = null;  // whether it draws a diagram; for a website, whether a page does, from the read (null without it)
  const held = {};      // the texts the command fetched, by address, which the page holds (#1050)
  const fromTheWeb = [];  // what the page fetches from the web when it is opened (#1050)
  if (isWebsite) {
    // What the site's pages and footer fetched from the web (readLiveDocument, #1066): held in the page, under its address,
    // which every page's reader reads before it fetches; one the command could not fetch is said once, and the page
    // fetches it when it is opened.
    for (const [name, got] of read?.fetched ?? []) held[name] = fetchedFile(name, got.content);
    for (const [name, got] of read?.unfetched ?? []) console.warn(`${got.by ?? masterName} names ${name}: ${got.error}; the folder does not hold it, and the page fetches it when it is opened`);
    fromTheWeb.push(...(read?.unfetched ?? []).map(([name]) => name), ...(read?.web ?? []));
    diagrams = read?.diagrams ?? null;   // whether a page draws a diagram, from the read; unknown without it
    // The site's footer (master-document.md, the footer's line; #1052): its file, held where the live page fetches it, at
    // its name from the live folder's top, as the main file names it. Read off the main file before its run changes it.
    // One that is not there, or stands outside the site's folder, is said; the live page then shows the footer's marker.
    const footerSrc = siteFooterSource(tree.children);
    const file = { data: {} };
    proc.runSync(tree, file);
    // A page named by a web address is not held, and the live page shows its failed page with the rule (#1050).
    children = collectWebsitePageSrcs(file.data[ENSCRIBE_NAV_MODEL], (why) => console.warn(`enscribe build (--live): ${why} — skipped`));
    const footerNotAFile = footerSrc ? notAFooterFile(footerSrc) : null;
    if (footerNotAFile) console.warn(`${masterName}: <footer src="${footerSrc}">: ${footerNotAFile} — every page shows the footer's marker`);
    else if (footerSrc) {
      const from = fileAt(masterDir, footerSrc, masterDir);
      const to = from === null ? null : placeOf(footerSrc);
      if (from === null || to === null) console.warn(`${masterName} names the footer ${footerSrc}, which is not a file in its folder: the live folder does not hold it`);
      else if (!isFileOn(from)) console.warn(`${masterName} names the footer ${footerSrc}: ${FILE_NOT_FOUND}; the live folder does not hold it`);
      else {
        copyInto(from, to);
        // The files the footer reads, shows and links to, held where the live page asks for them, as a page's are (#1062):
        // read in the footer's folder, held in its folder in the live folder.
        const folder = footerFolderOf(footerSrc);
        let footerDoc = null;
        try { footerDoc = read?.footer ?? documentFiles(from, null, masterDir); } catch (err) {
          console.warn(`${masterName}: the footer ${footerSrc} could not be read for the files it names (${err.message}): the live folder holds only the footer`);
        }
        for (const name of footerDoc ? [...footerDoc.read, ...footerDoc.shown, ...footerDoc.linked] : []) {
          if (isWebAddress(name) || footerDoc.pdfs.has(name)) continue;
          const at = fileAt(dirname(from), name, masterDir);
          const there = at === null ? null : placeOf(name, folder);
          if (at === null || !isFileOn(at)) continue;
          if (there === null) console.warn(`${masterName}: the footer names ${name}, which is outside the site's folder: the live folder does not hold it`);
          else copyInto(at, there);
        }
        // A picture in PDF the footer shows: its SVG made in the footer's folder, as a page's is in the page's (#907).
        for (const [name, pdf] of footerDoc?.pdfs ?? []) {
          const at = fileAt(dirname(from), pdf, masterDir);
          const there = placeOf(name, folder);
          if (at !== null && there !== null && isFileOn(at) && !landsOutside(relative(masterDir, at))) {
            makePdfPicture(at, join(out, there), relative(masterDir, at).split(sep).join('/'), said);
          }
        }
      }
    }
  } else {
    // #626: a book or an article: every file it reads, shows or links to (documentFiles) is copied to its
    // one name; one it names that is not there is said, once — the page shows it missing.
    const doc = read ?? documentFiles(masterPath, given);   // the read the command made already (readLiveDocument)
    children = doc.documents;
    diagrams = doc.diagrams;
    // A file the command fetched (#1050; delivery-modes.md, "What a page carries"): held in the page, under its address,
    // which the page's reader reads before it fetches a name from the folder. One it could not fetch is said once, in the
    // reader's words, and the page fetches it when it is opened; so does the reader's browser each picture the page shows
    // by a web address, which a live folder does not hold. The folder's words name them (fromTheWeb).
    for (const [name, got] of doc.fetched) held[name] = fetchedFile(name, got.content);
    for (const [name, got] of doc.unfetched) console.warn(`${masterName} names ${name}: ${got.error}; the folder does not hold it, and the page fetches it when it is opened`);
    fromTheWeb.push(...doc.unfetched.map(([name]) => name), ...doc.web);
    for (const name of [...doc.read, ...doc.shown, ...doc.linked]) {
      // A picture in PDF (#907, "A picture in PDF"): the page shows the SVG of the PDF, made in the live folder, a build's
      // output. The PDF is the file the checks read.
      const pdf = doc.pdfs.get(name) ?? null;
      const source = pdf ?? name;
      const from = fileAt(masterDir, source, masterDir);
      const linkedOnly = doc.linked.includes(name);
      if (from === null || !(linkedOnly ? existsOn(from) : isFileOn(from))) {
        missing.push(source);
        console.warn(linkedOnly ? linkNotThere(masterName, source) : notThere(masterName, source));
      } else if (placeOf(source) === null) {
        console.warn(`${masterName} names ${source}, which is outside its folder: the live folder does not hold ${pdf ? 'its picture' : 'it'}`);
      } else if (!isFileOn(from)) {
        console.warn(`${masterName} links to ${name}, a folder: the live folder does not copy it`);
      } else if (pdf !== null) {
        if (makePdfPicture(from, join(out, placeOf(name)), pdf, said)) files.push(name);
      } else {
        copyInto(from, placeOf(name));
        files.push(name);
      }
    }
  }
  // A live website's pages, by the `src` the main file gives each: its main file and its folder (#1060; emitLiveShell).
  const pages = {};
  for (const src of isWebsite ? children : []) {
    // #286: a website nav `<item src>` may resolve to a PAGE-DIRECTORY (src="home" → its body
    // home/index.emd, the #278 page-body model). Map it to its entry FILE via the SAME resolver the
    // static build uses (resolvePageSource — one shared resolver, not a fork) so copyFileSync gets a
    // file, not a directory (the EISDIR crash, #286). The file is held at its own path (#1069, below), which the
    // live page fetches from the page list. Book/article children are always flat `.emd` files, so they skip the
    // resolver and copy as before (byte-identical). An unresolvable website page is skipped (warn), not a crash.
    const resolved = isWebsite ? resolvePageSource(masterDir, src) : null;
    if (isWebsite && !resolved) {
      console.warn(`enscribe build (--live): could not load "${src}": ${FILE_NOT_FOUND} — skipped`);
      continue;
    }
    // A page the main file names outside the site's folder is not held: its folder would stand outside the live folder
    // (#910, #625). The live page shows it as a page that could not be loaded.
    if (isWebsite && landsOutside(src)) {
      console.warn(`${masterName} names the page ${src}, which is outside its folder: the live folder does not hold it`);
      continue;
    }
    const pageSourcePath = resolved ? resolved.sourcePath : join(masterDir, src);
    // #1069: a live copy holds each file at its own path, as the site's folder holds it (delivery-modes.md, Mode: Live).
    // A website's page is held at its file's path (`pageReading`: its folder from the site's top, and its file), and
    // every file it reads, shows or links to at its path too, read from the page's folder; the live page fetches the
    // page there and reads its names from its folder with the one `new URL(rel, base)` rule. A path holds one file, so
    // two books' chapters of one name (#331) stay apart, and a page that names another page's file from `/` reads it.
    // A book's or an article's live folder holds its files beside its main file, as its folder does.
    const reading = isWebsite ? pageReading(masterDir, resolved) : null;
    const pageDest = reading ? (reading.folder ? `${reading.folder}/${reading.main}` : reading.main) : src;
    copyInto(pageSourcePath, pageDest);

    // A website PAGE may itself be a MULTI-FILE master — a book (`<meta type=book>` with `<chapter src>` /
    // `<appendix src>` children). Those children are NOT website pages, so collectWebsitePageSrcs never sees
    // them; without this they 404. Copy each child BESIDE the page master, under the page's own dir, so the
    // master-relative runtime fetch finds it there (and two books' same-named children stay distinct). The
    // SAME list the standalone-book path (the `else` branch) uses: the files the page's assembly reads (#633).
    if (isWebsite) {
      // Where the page's include chain begins and what it compares names from, as the site's build has them, for this
      // reading and for the live page (pageReading, #1060).
      pages[src] = reading;
      const pageFiles = filesAssemblyReads(proc, readFileSync(pageSourcePath, 'utf8'), resolved.pageDir, masterDir, pages[src].main);
      const held = new Set();   // the places this page's files are held at
      for (const childSrc of pageFiles.read) {
        // The assembler reads no part named by a web address (#1050), so each name here is a file of the site. Each is
        // read as a web address reads (#625): in the page's folder, held at its own path, where the live page asks for
        // it; one from `/`, read in the site's folder and held from the live folder's top.
        const from = fileAt(resolved.pageDir, childSrc, masterDir);
        const to = from === null ? null : placeOf(childSrc, reading.folder);
        if (from !== null && to === null) {
          console.warn(`the page ${src} names ${childSrc}, which is outside the site's folder: the live folder does not hold it`);
          continue;
        }
        // A file that is not there stops this build, in the copy's words (#941), and so does a name that addresses no file
        // on this computer (`a%2Fb.emd`), read as written; when #941 says a missing file and goes on, both go with it.
        copyInto(from ?? join(resolved.pageDir, childSrc), to ?? join(reading.folder, childSrc));
        if (to !== null) held.add(to);
      }

      // #352, #1069: the files of a page's own folder (pageDirAssets; which travel is #1088's question) are held in that
      // folder, at their own paths, as the source holds them. A `<fig src=elephant.jpg>` is written
      // `<img src="<folder>/elephant.jpg">` by the live page's page writer (the page stands at the live folder's top;
      // lib/page-addresses.js, #625), so the copy is exactly where it looks.
      for (const { from, to } of pageDirAssets(resolved.pageDir, masterDir, reading.folder ? `${reading.folder}/` : '')) {
        copyInto(from, to);
        held.add(to);
      }
      // Every other file the page reads, shows or links to, where the live page asks for it (#625; delivery-modes.md, "A
      // name is a web address"): a library or a table's data, a picture, a linked file, named from `/` or from outside the
      // page's folder, as an article's live folder holds them. One the folder would hold outside itself is said and not
      // held; one that is not there (or a folder), the live page shows missing.
      const pageDoc = read?.pages?.get(pageSourcePath) ?? documentFiles(pageSourcePath, null, masterDir);   // the read the command made
      for (const name of [...pageDoc.read, ...pageDoc.shown, ...pageDoc.linked]) {
        if (isWebAddress(name) || pageDoc.pdfs.has(name)) continue;
        const from = fileAt(resolved.pageDir, name, masterDir);
        const to = from === null ? null : placeOf(name, reading.folder);
        if (from === null || !isFileOn(from) || (to !== null && held.has(to))) continue;
        if (to === null) {
          console.warn(`the page ${src} names ${name}, which is outside the site's folder: the live folder does not hold it`);
          continue;
        }
        copyInto(from, to);
        held.add(to);
      }
      // A picture in PDF the page shows (#907): its SVG is made in the page's folder, of the PDF, by the page's own list of
      // the files it shows, as an article's live folder is.
      for (const [name, pdf] of pageDoc.pdfs) {
        const from = fileAt(resolved.pageDir, pdf, masterDir);
        const to = placeOf(name, reading.folder);
        if (from !== null && to !== null && isFileOn(from) && !landsOutside(relative(masterDir, from))) {
          makePdfPicture(from, join(out, to), relative(masterDir, from).split(sep).join('/'), said);
        }
      }
    }
  }

  for (const line of pdfLines(said)) console.warn(line);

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

  // 3. the emitted live shell. Title default (#228): explicit `title` → the document's own `<title>` →
  //    the filename. The delivery-specific asset options select siblings / cdn / inlined.
  const shellTitle = title ?? (extractDocumentTitle(masterSource) || masterName);
  writeFileGuarded(
    join(out, 'index.html'),
    emitLiveShell({ master: masterName, title: shellTitle, edit, ...shellAssetOpts, held, ...(isWebsite && { pages }) }),
    'utf8',
  );

  return { outDir: out, master: masterName, website: isWebsite, children, files, missing, diagrams, assets: copiedAssets, delivery, held: Object.keys(held), fromTheWeb };
}

/**
 * The read a live folder's build makes before it writes (#1050; delivery-modes.md, "What a page carries"): the
 * document's run and the files it names (documentFiles), with the files the command fetched given, so that
 * `readFetching` can fetch what the run missed; the folder is then written from it (`read`). A read writes nothing. A
 * website's live copy reads each of its pages and its footer so (#1066), as the built site reads them: their runs
 * (`files`), and what they fetched from the web, once for the whole site, which the folder holds.
 * @param {string} master
 * @param {object|null} given
 * @returns {{ file: import('vfile').VFile|null, files?: import('vfile').VFile[], fetched: Array, unfetched: Array, web: string[] }}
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
  const docs = [];
  const pages = new Map();   // a page's file → its read, which the folder's build takes rather than reading it again
  // Each page is read once here, as the folder's build will hold it; one it will not hold (not there, outside the site's
  // folder, named by a web address) it says, and this read leaves. One that cannot be read is read by the folder's
  // build again, which says why (as it always has): this read only learns what to hold.
  const tryRead = (...args) => { try { const doc = documentFiles(...args); docs.push(doc); return doc; } catch { return null; } };
  for (const page of flattenNavPages(menu.data[ENSCRIBE_NAV_MODEL]?.entries ?? [])) {
    if (page.src == null) { tryRead(masterPath, given, masterDir, page.body, ''); continue; }   // written in the menu
    if (page.refused || landsOutside(page.src)) continue;
    const resolved = resolvePageSource(masterDir, page.src);
    if (!resolved) continue;
    const doc = tryRead(resolved.sourcePath, given, masterDir, page.body?.length ? page.body : undefined);
    if (doc) pages.set(resolved.sourcePath, doc);
  }
  const footerSrc = siteFooterSource(tree.children);
  const footerPath = footerSrc && !notAFooterFile(footerSrc) && placeOf(footerSrc) !== null ? fileAt(masterDir, footerSrc, masterDir) : null;
  const footer = footerPath !== null && isFileOn(footerPath) ? tryRead(footerPath, given, masterDir) : null;
  const once = (pairs) => [...new Map(pairs).entries()];   // one entry for an address several pages name
  // A file it could not fetch, with the file that names it, to be said once.
  const unfetched = once(docs.flatMap((doc) => doc.unfetched.map(([name, got]) => [name, { ...got, by: relative(masterDir, doc.file.path).split(sep).join('/') }])));
  return {
    file: null, files: docs.map((doc) => doc.file), pages, footer,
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
 * @param {object|null} [opts.site] - a one-file copy of a website's page (#824): `{slug, base, references, look}`,
 *   the page's name, where the site is published, its references (each page's place and each target's) and its look
 *   (`{theme, variant, textWidth, wide}`, static-website.js); the files the page links to are the site's
 * @param {string|null} [opts.projectDir] - the project's folder, where a name from `/` is read (#625): the document's own
 *   folder, unless the copy is of a website's page, whose project's folder is the site's.
 * @param {(msg:string)=>void} [opts.warn=console.warn] - warning sink (the CLI silences it under --quiet).
 * @param {object|null} [opts.given] - the files the command fetched, by address (#944, readFetching): the run reads
 *   with them, and the page carries each one the run read. `file` (returned) is the run's file, whose record says
 *   what the run missed.
 * @returns {{ html: string, master: string, editable: boolean, childSrcs: string[], websitePages: string[], type: string, carried: string[], linked: string[], missing: string[], diagrams: boolean|null, delivery: string, file: import('vfile').VFile|null, web: string[], fromTheWeb: string[], emitWith: Function }}
 *   `web`: the pictures the page shows by a web address; `fromTheWeb`: what it fetches when it is opened; `emitWith`: the
 *   page's shell written again with more files (withPictures, #1050)
 *   `carried`: the files in the page; `linked`: the files it links to and does not carry; `missing`: the
 *   files it names that are not there; `diagrams`: whether it draws a diagram (null for a website).
 */
export function buildSingleFile({ master, title, edit = false, assetBase, delivery = 'cdn', site = null, projectDir = null, warn = (m) => console.warn(m), pdfSaid = null, given = null }) {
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
  // The project's folder, where a name from `/` is read (#625): the document's own, or the site's for a copy of a page.
  const topDir = projectDir ?? masterDir;

  // One structuring read: parse once, derive the type and the editability gate from it.
  const proc = buildEnscribePipeline({});
  const tree = proc.parse(masterSource);
  const type = classifyDocType(tree).type;
  const websitePages = type === 'website' ? discoverWebsitePages(masterSource) : [];
  // Kept in several files: the master names another file of the project (a part named by a web address holds nothing).
  const several = namesFilesOfTheProject(tree);
  const editable = !several && type !== 'book' && websitePages.length === 0;

  // #626: the files the document reads and shows are carried; a file it only links to is not.
  const doc = type === 'website' ? null : documentFiles(masterPath, given, topDir, site?.trailing);
  const files = {};
  const carried = [];
  const missing = [];
  // The website build that makes this copy says the run's lines of its pictures in PDF once, with its own (`pdfSaid`).
  const said = pdfSaid ?? pdfSayings();
  for (const name of doc ? [...doc.read, ...doc.shown] : []) {
    // A picture in PDF (#907, "A picture in PDF"): the page carries the SVG made of it, not the PDF.
    const pdf = doc.pdfs.get(name) ?? null;
    if (pdf !== null) {
      const at = fileAt(masterDir, pdf, topDir);
      if (at === null || !isFileOn(at)) { missing.push(pdf); continue; }
      const svg = pdfSvg(at, pdf, said);
      if (svg) { files[name] = { mime: 'image/svg+xml', b64: svg.toString('base64') }; carried.push(name); }
      continue;
    }
    // Carried by its name, wherever it lives — the page's reader reads it by that name. The file is the one the name
    // addresses, read as a web address in the master's folder (#625).
    const abs = fileAt(masterDir, name, topDir);
    if (abs === null || !isFileOn(abs)) { missing.push(name); continue; }
    files[name] = { mime: FILE_MIME[extname(name).toLowerCase()] ?? 'application/octet-stream', b64: readFileSync(abs).toString('base64') };
    carried.push(name);
  }
  // A one-file copy of a website's page carries the site's footer and the files the footer reads and shows, each under
  // its name from the site's top (`/footer.emd`), by which the copy reads it (showCopyFooter, browser.js; the design's
  // question 2, reply 70); a picture in PDF as the SVG made of it, a file fetched from the web under its address. A
  // footer that is not there, or names no file, the site's build has said; the copy shows the footer's marker.
  const footerCarried = [];   // the footer's files, under their names from the site's top: said apart from the page's
  const footerPath = site?.footer && !notAFooterFile(site.footer) ? fileAt(topDir, site.footer, topDir) : null;
  if (footerPath !== null && isFileOn(footerPath)) {
    const folder = footerFolderOf(site.footer).replace(/\/$/, '');   // its folder from the site's top
    const keep = (key, file) => { files[key] = file; footerCarried.push(key); };
    const fileOf = (abs) => ({ mime: FILE_MIME[extname(abs).toLowerCase()] ?? 'application/octet-stream', b64: readFileSync(abs).toString('base64') });
    keep(`/${pathFromTheTop(site.footer, '')}`, fileOf(footerPath));
    let footerDoc = null;
    try { footerDoc = documentFiles(footerPath, given, topDir); } catch (err) {
      warn(`${masterName}: the site's footer ${site.footer} could not be read for the files it names (${err.message}): the copy holds only the footer`);
    }
    for (const name of footerDoc ? [...footerDoc.read, ...footerDoc.shown] : []) {
      const pdf = footerDoc.pdfs.get(name) ?? null;
      const at = fileAt(dirname(footerPath), pdf ?? name, topDir);
      if (at === null || !isFileOn(at)) continue;
      if (pdf !== null) {
        const svg = pdfSvg(at, pdf, said);
        if (svg) keep(`/${pathFromTheTop(name, folder)}`, { mime: 'image/svg+xml', b64: svg.toString('base64') });
      } else keep(`/${pathFromTheTop(name, folder)}`, fileOf(at));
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
  for (const [name, read] of doc ? doc.unfetched : []) warn(`${masterName} names ${name}: ${read.error}; the page does not hold it, and fetches it when it is opened`);
  // What the page will fetch from the web when it is opened: a file the command could not fetch, and each picture it shows
  // by a web address until withPictures carries it (#1050).
  const fromTheWeb = doc ? [...doc.unfetched.map(([name]) => name), ...doc.web] : [];
  if (!pdfSaid) for (const line of pdfLines(said)) warn(line);
  // In a one-file copy of a website's page, a file it links to is where the page is published (#824), the site's to hold.
  const linked = [];
  for (const name of doc && !site ? doc.linked : []) {
    const at = fileAt(masterDir, name, topDir);
    if (at !== null && existsOn(at)) linked.push(name);
    else { missing.push(name); warn(linkNotThere(masterName, name)); }
  }

  for (const name of missing) if (!doc?.linked.includes(name)) warn(notThere(masterName, name));
  for (const name of linked) warn(`${masterName} links to ${name}, which is not inside the page: the link works where that file sits beside the page`);
  if (websitePages.length > 0) {
    warn(`${masterName} is a website: the page holds one document, and its ${websitePages.length} pages are not inside it (it opens read-only)`);
  } else if (several) {
    warn(`${masterName} is kept in ${1 + (doc?.documents.length ?? 0)} files: the page holds them all and opens read-only (the editor edits one file)`);
  } else if (!editable) {
    warn(`${masterName} is a book written in one file: its chapters have no file of their own, so the page opens read-only (the editor edits a chapter's file)`);
  }

  const fileTitle = title ?? (extractDocumentTitle(masterSource) || masterName);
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
  return { html, master: masterName, editable, childSrcs: doc ? doc.documents : [], websitePages, type, carried, footerCarried, linked, missing, diagrams: doc ? doc.diagrams : null, delivery, file: doc?.file ?? null, web: doc ? doc.web : [], fromTheWeb, emitWith };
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
