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
// address read in the run's folder, as every read of a file a document names is (core/file-at.js, #625):
// `my%20refs.bib` is the file `my refs.bib`, and a `?…` or `#…` tail is no part of it. A name that starts with `/`
// is read from the project's root, as the run says where that stands (core/paths.js, #625): a master's own
// `<library src=/refs.bib>` reaches this reader as written, so it is spelled here, as assembly spells the names it
// reads. A name a website's page wrote from `/` at its place in the built site is read from the project's root too
// (ENSCRIBE_NAMES_FROM_THE_TOP). Every other name is read as it comes.

import { readFileAt } from '../../core/file-at.js';
import { ENSCRIBE_LOADED_SOURCES, ENSCRIBE_FILES_READ, ENSCRIBE_PROJECT_ROOT, ENSCRIBE_NAMES_FROM_THE_TOP } from '../../core/file-data-keys.js';
import { readFailureReason, FILE_NOT_FOUND } from '../../core/read-failure.js';
import { joinPath, fromTheTop, lookedForFromTheTop } from '../../core/paths.js';

/** A name that is a web address: it carries a scheme (`https://`). */
export const URL_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;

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
 * The name a run reads for a name a document wrote: one from `/` from the project's root, one a page wrote from `/` at
 * its place in the built site from the project's root too, any other as it comes (#625). Also, whether it was written
 * from `/`, for the words of a file that is not there.
 * @returns {{ name: string, top: boolean }}
 */
function nameRead(src, file) {
  const written = file?.data?.[ENSCRIBE_NAMES_FROM_THE_TOP];
  const root = file?.data?.[ENSCRIBE_PROJECT_ROOT] ?? '';
  if (written instanceof Map && written.has(src)) return { name: joinPath('', `/${written.get(src)}`, root), top: true };
  return fromTheTop(src) ? { name: joinPath('', src, root), top: true } : { name: src, top: false };
}

/**
 * Read a file a document's data names, by its one name.
 *
 * @param {string} src - the file's one name (a URL is a name too).
 * @param {object} [opts]
 * @param {object} [opts.file] - the run's file: its given files and its record.
 * @param {object} [opts.loaded] - the given files, when no run file carries them.
 * @param {string|null} [opts.assetsDir] - the folder the names resolve in (Node only).
 * @returns {{ content: string } | { error: string, from: 'given'|'disk' } | { missing: true, url: boolean }}
 *   `error`: why it could not be read, in plain words, with no error code and no path (core/read-failure.js):
 *   `file not found` for a file that is not there, on the disk or on the web (#919).
 *   `missing`: nobody could read it here — not given, and no disk to read it from (a browser, before
 *   its fetch; a URL, before the command line fetches it).
 */
export function readNamedFile(written, { file = null, loaded = file?.data?.[ENSCRIBE_LOADED_SOURCES] ?? null, assetsDir = null } = {}) {
  const { name: src, top } = nameRead(written, file);
  const record = filesReadRecord(file);
  if (record?.has(src)) return record.get(src);
  let result;
  if (loaded && Object.prototype.hasOwnProperty.call(loaded, src)) {
    const entry = loaded[src];
    result = entry?.error != null
      ? { error: String(entry.error), from: 'given' }   // already plain: lib/preload-library-sources.js
      : { content: typeof entry?.content === 'string' ? entry.content : '' };
  } else if (assetsDir && !URL_SCHEME.test(src)) {
    try { result = { content: readFileAt(assetsDir, src) }; }
    catch (err) {
      // A name written from `/` that is not there: where it was looked for, and what the author can do (#625).
      const reason = readFailureReason(err);
      result = { error: top && reason === FILE_NOT_FOUND ? `${reason}${lookedForFromTheTop('/')}` : reason, from: 'disk' };
    }
  } else {
    result = { missing: true, url: URL_SCHEME.test(src) };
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
