// The one read of a file a document's data names — a library, a table's data (#626;
// delivery-modes.md §"What travels with a document").
//
// A library and a table's data are read here and nowhere else: from the files the run was given
// (file.data[ENSCRIBE_LOADED_SOURCES] — a browser's fetches, a one-file page's carried files, a URL the
// command line fetched), else — under Node only — from the run's assetsDir. Each name asked for is kept,
// with what came back, in the run's record (file.data[ENSCRIBE_FILES_READ]): the live page fetches what
// the record says it missed, and a build that moves a document copies or carries what it read. A second
// read of one name in one run is answered from the record, so a table's data read in the global pass is
// not read again when the table is compiled.
//
// The disk read is the environment-gated I/O render-parity.md names: in the browser bundle `node:fs` is
// the throwing stub, and no browser caller sets assetsDir, so it is never reached there. A name is a web
// address read in the run's folder, as every read of a file a document names is (interpreter/lib/file-at.js, #625):
// `my%20refs.bib` is the file `my refs.bib`, and a `?…` or `#…` tail is no part of it. A name that starts with `/`
// is read in the project's folder (master-document.md §Path resolution, "A name from `/`"): the run's
// projectDir, given for a website's page, the site's folder; else the main file's folder, which assetsDir is. A
// name from `/` that is not there is said with where it was looked for, and what the author can do.

import { readFileAt, nameFromTheFolder } from './file-at.js';
import { ENSCRIBE_LOADED_SOURCES, ENSCRIBE_FILES_READ, ENSCRIBE_SITE_SETTINGS, ENSCRIBE_RUN_SETTINGS } from '../../core/file-data-keys.js';
import { readFailureReason, FILE_NOT_FOUND } from '../../core/read-failure.js';
import { lookedForFromTheTop, joinPath } from '../../core/paths.js';
import { isWebAddress, webAddressAnswer } from '../../core/web-address.js';

/**
 * Why a file nobody could read in this run was not read (readNamedFile's `missing`), in the words every reader of a
 * named file says it with: a library's `src` and a citation style's file (#923).
 * @param {{ url: boolean }} got
 */
export const unreachedReason = (got) => (got.url
  // A run that fetches nothing (#761): `enscribe import` and `import-jats`, and the engine's own render().
  ? "a web address, which this run does not fetch (every enscribe command but import and import-jats fetches it, and so do a live page and the engine's renderAsync)"
  : 'not loaded: this render was given no copy of the file, and has no folder to read it from');

/** The run's record of the files it read (created on first use); null when there is no run file. */
export function filesReadRecord(file) {
  if (!file?.data) return null;
  if (!(file.data[ENSCRIBE_FILES_READ] instanceof Map)) file.data[ENSCRIBE_FILES_READ] = new Map();
  return file.data[ENSCRIBE_FILES_READ];
}

/**
 * Read a file a document's data names, by its one name.
 *
 * @param {string} written - the file's one name (a URL is a name too).
 * @param {object} [opts]
 * @param {object} [opts.file] - the run's file: its given files and its record.
 * @param {object} [opts.loaded] - the given files, when no run file carries them.
 * @param {string|null} [opts.assetsDir] - the folder the names resolve in (Node only).
 * @param {string|null} [opts.projectDir] - the project's folder, where a name from `/` is read (Node only): the main
 *   file's folder, `assetsDir`, unless the run is given another (a website's page, the site's).
 * @param {'part'|'used'|'shown'|'linked'} opts.role - what the file is to the document, as the vocabulary says of the
 *   caller's attribute (core/web-address.js `fileRole`): this reader reads the files a document uses, and a web address
 *   is fetched when the rule fetches that role (#1050). Any other role named with a web address is the caller's mistake,
 *   and throws.
 * @param {string|null} [opts.from] - for a name a setting gives, the place the setting came from (config-helpers.js,
 *   settingFrom). A name is looked for from the folder of the file it is written in (reply 39-119): a website's main
 *   file stands at the project's top, so a name its setting gives is read as a name from `/` (`house.csl` is
 *   `/house.csl`), on every page, and is recorded so. A name given to the run (the command line's, a program's) is
 *   written in the folder the command runs in, and is read from there, spelled from the project's top
 *   (nameFromTheFolder; reply 39-125). A name from any other place is read as written.
 * @returns {{ content: string } | { error: string, from: 'given'|'disk' } | { missing: true, url: boolean }}
 *   `error`: why it could not be read, in plain words, with no error code and no path (core/read-failure.js):
 *   `file not found` for a file that is not there, on the disk or on the web (#919).
 *   `missing`: nobody could read it here — not given, and no disk to read it from (a browser, before
 *   its fetch; a URL, before the command line fetches it).
 */
export function readNamedFile(written, { file = null, loaded = file?.data?.[ENSCRIBE_LOADED_SOURCES] ?? null, assetsDir = null, projectDir = assetsDir, role, from = null } = {}) {
  const src = from === ENSCRIBE_SITE_SETTINGS ? joinPath('/', written)
    : from === ENSCRIBE_RUN_SETTINGS && projectDir && typeof process !== 'undefined' ? nameFromTheFolder(process.cwd(), written, projectDir)
    : written;
  const record = filesReadRecord(file);
  if (record?.has(src)) return record.get(src);
  let result;
  if (loaded && Object.prototype.hasOwnProperty.call(loaded, src)) {
    const entry = loaded[src];
    result = entry?.error != null
      ? { error: String(entry.error), from: 'given' }   // already plain: lib/preload-library-sources.js
      : { content: typeof entry?.content === 'string' ? entry.content : '' };
  } else if (isWebAddress(src)) {
    // A file the document uses, named by a web address, is fetched (#1050; delivery-modes.md, "A file named by a web
    // address"): by the run's fetch (readFetching), which reads what this record says the run missed. A part and a file
    // the page only shows are never read here: the assembler, the website's step and the page writer have them.
    if (webAddressAnswer(role) !== 'fetched') throw new TypeError(`readNamedFile reads a file the document uses; "${src}" was given the role ${role}`);
    result = { missing: true, url: true };
  } else if (assetsDir) {
    try { result = { content: readFileAt(assetsDir, src, projectDir) }; }
    catch (err) {
      const reason = readFailureReason(err);
      result = { error: reason === FILE_NOT_FOUND ? `${reason}${lookedForFromTheTop(written)}` : reason, from: 'disk' };   // the hint is for a name the author wrote from `/`
    }
  } else {
    result = { missing: true, url: false };
  }
  if (record) record.set(src, result);
  return result;
}

/** Record a file assembly read (its text is assembly's own business; the name is the record's). */
export function recordAssemblyRead(file, name) {
  const record = filesReadRecord(file);
  if (record && !record.has(name)) record.set(name, { document: true });
}

/** The names a run asked for and could not read here: what a live page fetches next. */
export function missedReads(file) {
  const record = file?.data?.[ENSCRIBE_FILES_READ];
  return record instanceof Map ? [...record].filter(([, r]) => r.missing).map(([name]) => name) : [];
}
