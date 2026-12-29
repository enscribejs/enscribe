// One shared per-document render path.
//
// Before this module the CLI single-document build (`render` → an article via processSync;
// `build` → a book via assembleMasterDocument + runSync + publishBookPages) and the static-website
// emitter EACH reconstructed `buildEnscribePipeline(...)` + the same article/book render steps on
// their own — two copies of the same render logic ("two parsers"). This module is the single place
// that constructs the document pipeline. Every command reads a document through the engine's one reading
// of a document (readPage; website.md, "One reading of a page"), with this module's pipeline and a reader
// of this computer's files: the single-document commands through runArticleFile and assembleAndNumber,
// a website's pages through static-website.js.
//
// Options are the caller's to set. The pipeline options object is passed STRAIGHT THROUGH to
// buildEnscribePipeline — no whitelisting, no defaults injected here — so a caller gets exactly what
// an inline `buildEnscribePipeline(pipeOpts)` gave it. A standalone build passes the full set
// (embedResources / dslMode / toc / theme / chapterNav / assetsDir); a website page passes only
// `assetsDir` and `projectDir` (the site's folder, #625) and its other options stay at the library defaults — by design (a 45-page site does not
// inline ~260 KB of KaTeX CSS into every page). The construction is identical either way.

import { dirname, basename, relative, sep } from 'node:path';
import { VFile } from 'vfile';
import { readFileAt } from '@enscribejs/enscribe/interpreter/lib/file-at';
import { buildEnscribePipeline, buildRenderingPipeline, readHtmlDocument, extractTitleFromTree, readPage } from '@enscribejs/enscribe';

/**
 * Construct the document render pipeline. The one place `buildEnscribePipeline` is called for a
 * document render, and for the JATS export, which reads its source by runArticleFile (#576). (The
 * importers' tree renders are a separate, tree-not-source path.)
 * @param {object} [pipeOpts] - buildEnscribePipeline options, verbatim (assetsDir, embedResources, …).
 */
export function buildDocumentPipeline(pipeOpts = {}) {
  return buildEnscribePipeline(pipeOpts);
}

/**
 * Read a single document to its FINISHED TREE: the first half of renderArticleFile, and the one
 * route every single-document command reads a source file by — `render` (then stringify) and
 * `export-jats` (then enscribeToJats; #576). It reads the document through the engine's one reading of a
 * document (readPage; website.md, "One reading of a page"), with a reader of this computer's files: the
 * document is put together if it names parts (#424, the gate structural, #426), its strict mode is settled
 * as it is read (#460), and it runs once. `file.messages` carries the run's diagnostics for the reporting seam.
 * Names are read in `assetsDir`, else the source file's own folder; a name from `/` in `projectDir`, else there.
 * @param {string|object} source - .emd source text (or a vfile-like `{ value, path, data }`,
 *   for #133 URL srcs and #402 filename provenance).
 * @param {object} [pipeOpts]    - pipeline options, passed through to buildDocumentPipeline.
 * @returns {{ tree: import('mdast').Root, file: import('vfile').VFile, proc: import('unified').Processor }}
 */
export function runArticleFile(source, pipeOpts = {}) {
  const path = typeof source === 'object' && source.path ? source.path : undefined;
  const folder = pipeOpts.assetsDir ?? (path ? dirname(path) : '.');
  const top = pipeOpts.projectDir ?? folder;
  return readPage(typeof source === 'string' ? source : String(source.value ?? ''), {
    name: path ? basename(path) : '',
    here: fromTheProjectTop(top, folder),   // the include chain compares paths from the top (#1060)
    path,
    reader: diskReader(folder, top),
    pipelineFor: () => buildDocumentPipeline(pipeOpts),
    data: typeof source === 'object' ? source.data : undefined,
    strictMode: pipeOpts.strictMode,
  });
}

/**
 * A reader of this computer's files for a document read in `folder` (readPage's reader): a name is read as a web
 * address reads, in `folder`; one from `/`, in the project's folder `top` (interpreter/lib/file-at.js; #625). What a run
 * misses is told to the command's loop by the command itself (cli.js, readFetching), so this reader is told nothing.
 */
const diskReader = (folder, top) => ({ readFile: (rel) => readFileAt(folder, rel, top), ran: () => {} });

/**
 * A folder or a file of this computer as a path from the project's top, in the one spelling ('' for the project's own
 * folder): for a main file's folder, the `here` from which assembly compares the names a document writes (#1060;
 * master-document.md §Recursion and cycles); for a website page's file, what the live build tells the live page.
 * @param {string} projectDir - the project's folder: an article's or a book's own, or a website's.
 * @param {string} path - the folder or the file.
 * @returns {string}
 */
export function fromTheProjectTop(projectDir, path) {
  return relative(projectDir, path).split(sep).join('/');
}

/**
 * Render a single ARTICLE document and return the processed VFile — the rendered HTML is
 * `String(file)`, and `file.messages` carries the run's diagnostics for the reporting seam
 * (#402; before this, the file was stringified here and its messages discarded — the
 * write-only channel the audit named at exactly this spot). runArticleFile, then stringify.
 * @param {string|object} source - .emd source text (or a vfile-like `{ value, path, data }`).
 * @param {object} [pipeOpts]    - pipeline options, passed through to buildDocumentPipeline.
 * @returns {import('vfile').VFile}
 */
export function renderArticleFile(source, pipeOpts = {}) {
  const { tree, file, proc } = runArticleFile(source, pipeOpts);
  file.value = String(proc.stringify(tree, file));
  return file;
}

/**
 * Render a single ARTICLE document: source → a full standalone HTML string.
 * @param {string|object} source - .emd source text (or a `{ value, data }` vfile-like, for #133 URL srcs).
 * @param {object} [pipeOpts]    - pipeline options, passed through to buildDocumentPipeline.
 */
export function renderArticleDocument(source, pipeOpts = {}) {
  return String(renderArticleFile(source, pipeOpts));
}

/**
 * Render a PRE-PARSED article tree (mdast root) and return the processed VFile — the source-less
 * counterpart of renderArticleFile, for an inline website `<item | Title>` page whose content is
 * authored body nodes, not a child file (#417: the zero-length-splice case of §Transclusion).
 * Skips the parse step (the nodes are already parsed) and runs the same runSync → stringify the
 * source path runs, so an inline page renders byte-identically to the same body written as its own
 * article — AND, like renderArticleFile, carries its run's diagnostics in `file.messages` so an
 * inline page reaches the reporting seam like every other page (#402/#415). `data` seeds the VFile
 * BEFORE the run (the site read-through registry), exactly as the `{ value, data }` source form does.
 * @param {object} tree     - an mdast root `{ type: 'root', children: [...] }`.
 * @param {object} [pipeOpts] - pipeline options (assetsDir, …), verbatim.
 * @param {object} [data]    - VFile data seeded before runSync (e.g. the site registry read-through).
 * @param {string} [path]    - the source file the tree was read from, when it has one (a website page assembled from
 *   its file and the files it names): the run's file takes it, as renderArticleFile's does, so each message names its
 *   file (#619). An inline page has none.
 * @returns {import('vfile').VFile}
 */
export function renderArticleTreeFile(tree, pipeOpts = {}, data = {}, path) {
  const proc = buildDocumentPipeline(pipeOpts);
  const file = new VFile(path ? { data, path } : { data });
  const ran = proc.runSync(tree, file);              // transforms push diagnostics onto `file`
  file.value = String(proc.stringify(ran, file));    // compile → the vfile's value is the HTML
  return file;                                       // String(file) === HTML; file.messages === diagnostics
}

/**
 * Read a document and run the transforms once — the shared front half of a BOOK build, and of `build` for any document
 * written in Enscribe — through the engine's one reading of a document (readPage), with a reader of this computer's
 * files. Returns `{ numbered, file, proc }` so the caller can detect the doc-type off `file.data`, publish per-chapter
 * pages (`publishBookPages({ numbered, file, proc, defaultCss })`), or stringify the single-page form
 * (`proc.stringify(numbered, file)`).
 *
 * @param {object}   o
 * @param {string}   o.source     - the master .emd source.
 * @param {string}   o.sourcePath - the master's path (→ the VFile path; reachable for the registry harvest).
 * @param {string}   o.masterDir  - directory the children's `src` paths resolve against.
 * @param {Function} [o.warn]     - (message) => void, for assembler diagnostics. Default (#402): `file.message` —
 *   assembler diagnostics join the document's message stream, so the reporting seam surfaces them with the master's
 *   filename.
 * @param {object}   [o.pipeOpts] - pipeline options, passed through to buildDocumentPipeline.
 * @param {object}   [o.fileData] - seed values for the VFile's `data` BEFORE the run (the files the command fetched).
 */
export function assembleAndNumber({ source, sourcePath, masterDir, warn, pipeOpts = {}, fileData }) {
  const top = pipeOpts.projectDir ?? masterDir;
  const { tree, file, proc } = readPage(source, {
    name: sourcePath ? basename(sourcePath) : '',   // #424: the include chain begins with the master's own name
    here: fromTheProjectTop(top, masterDir),   // the include chain compares paths from the top (#1060)
    path: sourcePath,
    reader: diskReader(masterDir, top),
    pipelineFor: () => buildDocumentPipeline(pipeOpts),
    data: fileData,
    ...(warn ? { warn: (m) => warn(m) } : {}),
    strictMode: pipeOpts.strictMode,
  });
  return { numbered: tree, file, proc };
}

/**
 * Read a document written in HTML and run the rendering stage on its tree: the counterpart, for an `.html` file, of
 * assembleAndNumber (notes/specs/ehtml-spelling.md, "Reading a document written in HTML"). The reader of elements
 * reads the file, with each element's line, into the shorthand's tree; the rendering stage then runs alone, so no step
 * reads the file's text by its line and column. Each message names a line of the HTML file. The title is read from the
 * tree before the run, which takes the title into the page's head.
 *
 * @param {object} o
 * @param {string} o.source     - the HTML file's text
 * @param {string} o.sourcePath - its path (the messages name it)
 * @param {object} [o.pipeOpts] - pipeline options, passed through to buildRenderingPipeline
 * @returns {{ numbered: import('mdast').Root, file: import('vfile').VFile, proc: import('unified').Processor, title: string,
 *   hast: import('hast').Root, nodes: object[] }} also the file as HTML and its numbered nodes, which its built file is
 *   written from (writeBuiltFile)
 */
export function readAndNumberHtml({ source, sourcePath, pipeOpts = {}, fileData }) {
  const proc = buildRenderingPipeline(pipeOpts);
  const file = new VFile({ path: sourcePath, value: source, ...(fileData ? { data: fileData } : {}) });
  const { tree, hast, nodes } = readHtmlDocument(source, { file });
  const title = extractTitleFromTree(tree);
  return { numbered: proc.runSync(tree, file), file, proc, title, hast, nodes };
}
