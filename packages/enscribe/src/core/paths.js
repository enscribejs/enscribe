// The one spelling of a path a document writes (master-document.md §Path resolution, "One
// spelling"; #620, #630), the path a name gives from the project's top, to compare two names (#1060), and
// the page's address of a name (#625; "A name from `/`", the fourth place).
//
// A path is composed once, where it is written: the including file's folder joined to the written
// path, with `.` and empty segments dropped and each `..` resolved against the segment before it.
// The result is the file's one name, relative to the master's folder, and every surface uses that
// name and no other — to read the file, to fetch it, and to copy it into a live folder. An include
// loop is recognized by the path a name gives from the project's top (pathFromTheTop, #1060), so two
// names of one file are one file. Kept as written: a `..` with nothing before it and a URL (`//host/…`
// among them); a document may name any file it can address (#625). A name that starts with `/` is
// kept as written too: it names a file from the project's top folder, in whatever file it stands
// (Ariel, 25 December 2026: "Take them as relative to the project root"), and four places give it
// that meaning, each one function: reading a file on this computer (interpreter/lib/file-at.js), fetching in
// the browser (fetchSourceText, interpreter/browser.js), placing a copy in a folder a build writes
// (placeOf, packages/cli/src/lib/folder-names.js), and writing the page's address (`pageAddressOf`,
// here). The name is a web address: a browser fetches it as it is, and the command line reads the
// file it addresses.
//
// POSIX-style, no `node:path` — this module runs in the browser too.

import { isWebAddress, webAddressAnswer, PART_NOT_READ } from './web-address.js';

// A URL: a scheme, or `//host/…`.
const URL_LIKE = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;

/** Whether a name as written starts at the project's top: one `/`, not a URL's `//`. */
export const fromTheTop = (src) => typeof src === 'string' && src.startsWith('/') && !src.startsWith('//');

/**
 * Join a folder (master-relative, '' for the master's own folder) and a path written there, in the
 * one spelling. A URL and a name from `/` pass through unchanged; '' stays ''. Beneath a folder
 * named from `/` (a file a document named from the top, or the file a command was given, a path of
 * this computer), the name is spelled from that folder and keeps its `/`.
 * @param {string} dir - the folder the path is written in.
 * @param {string} src - the path as written.
 * @returns {string}
 */
export function joinPath(dir, src) {
  if (!src || URL_LIKE.test(src) || fromTheTop(src)) return src;
  // A file that was itself named by a URL keeps the plain join beneath it: its folder is no
  // master-relative name, so it is not respelled (`https://` keeps its `//`).
  if (URL_LIKE.test(dir)) return `${dir}/${src}`;
  const parts = [];
  for (const part of (dir ? `${dir}/${src}` : src).split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..' && parts.length > 0 && parts[parts.length - 1] !== '..') parts.pop();
    else parts.push(part);
  }
  return `${fromTheTop(dir) ? '/' : ''}${parts.join('/')}`;
}

/**
 * The path from the project's top of the file a name addresses, to compare two names: two names that give one path are
 * one file (#1060; master-document.md §Recursion and cycles). It is used only to compare: it reads, fetches, places and
 * writes nothing, which the four places do.
 *
 * It reads a name as the first place reads it (interpreter/lib/file-at.js; an agreement test holds the two together): a
 * web address, read in the folder `here`, or, for a name from `/`, in the project's top. So a `?…` or `#…` tail is no
 * part of the file, a `%XX` is the letter it stands for, a `\` is a `/`, a tab or a line break is dropped. A name the
 * first place reads no file from (`a%2Fb.emd`, a bad escape, a scheme with no `//` such as `fig:data.emd`) gets a key no
 * path gives: a NUL, then the name. So does a name that names no file, by the part's own answer (partNotRead, below; #1072). A web address (web-address.js) stays as written, its `?…` included: a server may
 * answer each differently.
 *
 * The folders are read below a made-up top deep enough that a `..` above the project's top stays a `..`, where a page
 * published at a host's top would lose it: two different files never give one path.
 * @param {string} name - a name in the one spelling (composeRel).
 * @param {string} here - the main file's folder, from the project's top: '' for a main file at the top.
 * @returns {string}
 */
export function pathFromTheTop(name, here) {
  // A name is sorted as every reader sorts it (web-address.js; pageAddressOf): a web address first, then a file.
  if (isWebAddress(name)) return name;
  if (partNotRead(name) !== null) return `\0${name}`;   // one "names no file" answer, the part's own (#1072)
  const top = fromTheTop(name);
  const folder = top || !here ? COMPARED_TOP : `${COMPARED_TOP}${addressOfPath(here)}/`;
  let url;
  try { url = new URL((top ? name.slice(1) : name).replace(STRAY_PERCENT, '%25'), folder); } catch { return `\0${name}`; }
  if (url.protocol !== 'file:' || /%2f/i.test(url.pathname)) return `\0${name}`;   // no file, or an escaped `/`
  let path;
  try { path = decodeURIComponent(url.pathname); } catch { return `\0${name}`; }
  if (path.includes('\0')) return `\0${name}`;
  return fromTheComparedTop(path);
}

// The made-up top pathFromTheTop reads folders below: sixteen folders, each named by a control character no author
// writes in a folder's name, so a name that climbs out of the project keeps each `..` (file-at.js clamps at the disk's
// root, as a browser at a host's top does).
const COMPARED_LEVELS = 16;
const COMPARED_STEP = '%01';
const COMPARED_TOP = `file:///${`${COMPARED_STEP}/`.repeat(COMPARED_LEVELS)}`;

/** A path read below the made-up top, as a path from the project's top: a `..` for each made-up folder it climbed out of. */
function fromTheComparedTop(path) {
  const parts = path.split('/').slice(1);   // the path starts with `/`
  let depth = 0;
  while (depth < COMPARED_LEVELS && parts[depth] === '\u0001') depth++;
  return [...Array(COMPARED_LEVELS - depth).fill('..'), ...parts.slice(depth)].join('/');
}

// A `%` not followed by two hex digits starts no escape: it is the letter `%`, as interpreter/lib/file-at.js reads it.
const STRAY_PERCENT = /%(?![0-9a-f]{2})/gi;

// A value that names no file: a URL (any scheme, `data:` among them, and `//host/…`), a store `@id`, an in-page
// `#anchor`, a `?query` route.
const NAMES_NO_FILE = /^(?:[a-z][a-z0-9+.-]*:|\/\/|@|#|\?)/i;

/** Whether a `src` or an `href` names a file: a name, not a URL, an `@id`, an `#anchor` or a `?query`. */
export const namesAFile = (value) => typeof value === 'string' && value !== '' && !NAMES_NO_FILE.test(value);

/** The words for a part whose name names no file (#1072): nothing is left of it, or only `/` (partNotRead). */
export const PART_NAMES_NO_FILE = "the name names no file: write the part's file name";

/**
 * Why a part's name is not read, or null (master-document.md, "A part is a file of the project" and "A part's name
 * names a file"; #1050, #1072). A part is a file of the project: a web address is not read as one, and neither is a
 * name that names no file. The name is judged as it is read: its `#…` or `?…` tail taken off, and read in the one
 * spelling (joinPath, so `./` and `..` are read). When nothing is left, or only `/`, it asks for the folder or the page
 * itself: `#x`, `?q`, `./#x`, `.`, `a/../?q`, `/`, or nothing. A name that begins with `@` names a file here: `@` means
 * a stored item only for a figure, a table or a code block, never for a part. The assembler, the website's menu for a
 * page and the live website's footer ask it.
 * @param {string} name - the part's `src` as written
 * @returns {string|null}
 */
export function partNotRead(name) {
  if (isWebAddress(name) && webAddressAnswer('part') === 'refused') return PART_NOT_READ;
  const read = joinPath('', String(name ?? '').trim().replace(/[?#].*$/, ''));
  return read === '' || read === '/' ? PART_NAMES_NO_FILE : null;
}

/**
 * The address a page writes for a name a document writes: the fourth place (master-document.md §Path resolution, "A
 * name from `/`"). A file the page carries (a one-file page) is written as its bytes. A name from `/` is written from the
 * page's place to the project's top (`top`); any other name from the page's place to the folder its name is read in
 * (`here`), as written where the page stands in that folder. `here` and `top` are each a way from the page's place,
 * '' where the page stands, or the address of a folder (where a website is published, for a one-file copy of one of
 * its pages). A value that names no file is written as it stands.
 * @param {string} name - the name, in the one spelling.
 * @param {{ here?: string, top?: string, carried?: object|null }} [place] - the page's place; `carried`: the files a
 *   one-file page holds, by name (`{ mime, b64 }`): a file of the project by its name without its `?…`/`#…` tail, a
 *   picture the page shows by a web address by that address as written, which its tail is part of (#1050).
 * @returns {string}
 */
export function pageAddressOf(name, { here = '', top = '', carried = null } = {}) {
  const onTheWeb = isWebAddress(name);
  const file = carried?.[onTheWeb ? name : name.replace(/[?#].*$/, '')];   // a file's `?…`/`#…` tail is not its name
  if (file) return `data:${file.mime};base64,${file.b64}`;
  if (onTheWeb || !namesAFile(name)) return name;
  if (fromTheTop(name)) return from(top, name.slice(1));
  return here === '' ? name : from(here, name);
}

/**
 * A path from a folder's top (`guide/field notes.html`), written as a web address: each name in it encoded, its slashes
 * kept (`guide/field%20notes.html`). A built page's address is its file's path so written (spec-internal-links.md,
 * "Output URLs").
 * @param {string} path
 * @returns {string}
 */
export function addressOfPath(path) {
  return String(path).split('/').map(encodeURIComponent).join('/');
}

/** A name written from a folder that is a way from the page ('' where it stands, `../`) or the address of one. */
function from(folder, rest) {
  if (URL_LIKE.test(folder)) return new URL(rest, folder.endsWith('/') ? folder : `${folder}/`).href;
  const written = `${folder}${folder === '' || folder.endsWith('/') ? '' : '/'}${rest}`;
  return written === '' || /^[?#]/.test(written) ? `./${written}` : written;   // the top itself: `./`, `./#x`
}

/**
 * The folder of a master-relative file path ('' for a file in the master's own folder; `/` for a file named from the
 * project's top folder itself, `/a.emd`).
 * @param {string} file
 * @returns {string}
 */
export function dirOf(file) {
  const slash = file.lastIndexOf('/');
  return slash > 0 ? file.slice(0, slash) : slash === 0 ? '/' : '';
}

/**
 * A file's name, its folders and its ending aside: `notes/field-notes.emd` gives `field-notes`. A path from the author's
 * computer may use either slash.
 * @param {string} file
 * @returns {string}
 */
export function fileStem(file) {
  return (file.split(/[\\/]/).pop() ?? '').replace(/\.[^.]+$/, '');
}

/**
 * A path written in the file at `baseSrc` (master-relative; '' for the master itself), in the one
 * spelling — the including-file rule, applied at every depth.
 * @param {string} baseSrc - the including file's own one-spelling name.
 * @param {string} src - the path as written there.
 * @returns {string}
 */
export function composeRel(baseSrc, src) {
  return joinPath(dirOf(baseSrc), src);
}

/**
 * A name written in the file `file`, as every reader of it reads it: from the master's folder (master-document.md
 * §Path resolution, "A name is read where it stands"; #968). A name written in a file in another folder is joined to
 * that folder, in the one spelling (`joinPath`). A name written in the master's own folder is read there already, and
 * is kept as written, as is a value that names no file (an `@id`, an `#anchor`, a `?query`, a URL) and a name from `/`.
 * @param {string} file - the file the name is written in, in the one spelling; '' for the master itself.
 * @param {string} name - the name as written.
 * @returns {string}
 */
export function nameWrittenIn(file, name) {
  const folder = dirOf(file);
  return folder && namesAFile(name) ? joinPath(folder, name) : name;
}

/**
 * What a run adds to `file not found` for a name written from `/`: where it looked, and what the author can do
 * (master-document.md §Path resolution, "A name from `/`"). Nothing for any other name.
 * @param {string} written - the name as the author wrote it.
 * @returns {string}
 */
export function lookedForFromTheTop(written) {
  return fromTheTop(written)
    ? ' (a name that starts with / is looked for in the project\'s folder: copy the file into the project, or name it by climbing out of the folder with ../)'
    : '';
}
