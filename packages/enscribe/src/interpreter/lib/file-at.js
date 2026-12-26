// The file a name a document writes addresses on this computer: the first of the four places a name meets a folder
// (#625; master-document.md §Path resolution, "A name from `/`"; delivery-modes.md, "A name is a web address").
//
// A name a document writes is a web address (Ariel on #625, 12 December 2026: "Use resources that can be accessed via
// properly specified URLs"). A browser fetches it relative to the page. The command line reads the file the same
// address names in the folder the name is written in, as a browser reads a page opened from that folder: `my%20plot.png`
// is the file `my plot.png`, and a `?…` or `#…` tail is no part of the file's name. A name that starts with `/` names a
// file from the project's top folder (Ariel, 25 December 2026: "Take them as relative to the project root"): the rest
// of the name is read in the project's folder, which every reader gives here. A `%` that starts no escape is a `%`, as
// written. Every read and every copy of a file a document names asks here, so the command line and the live page read
// one name alike. Node only: in a browser the page fetches the name itself (fetchSourceText).

import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { fromTheTop } from '../../core/paths.js';

// A `%` not followed by two hex digits starts no escape: it is the letter `%`, which an address writes `%25`.
const STRAY_PERCENT = /%(?![0-9a-f]{2})/gi;

/**
 * The path of the file a name addresses: the name read as a web address in `folder`, or, for a name from `/`, the rest
 * of it read in `project`.
 * @param {string} folder - the folder the name is written in, a path on this computer.
 * @param {string} name - the name as written.
 * @param {string} project - the project's folder, a path on this computer: the folder of an article, of a book's main
 *   file or of a website's main file.
 * @returns {string|null} the file's path; null for an address that names no file on this computer (`https:`, an
 *   escaped `/` in a folder's name, an escaped NUL).
 */
export function fileAt(folder, name, project) {
  const written = String(name);
  const top = fromTheTop(written);
  const base = pathToFileURL(top ? project : folder);
  if (!base.pathname.endsWith('/')) base.pathname += '/';
  let url;
  try { url = new URL((top ? written.slice(1) : written).replace(STRAY_PERCENT, '%25'), base); } catch { return null; }
  if (url.protocol !== 'file:') return null;
  let path;
  try { path = fileURLToPath(url); } catch { return null; }
  return path.includes('\0') ? null : path;   // `%00` names no file: a disk path holds no NUL
}

/**
 * The path of the file a name addresses in `folder`, for a reader that throws when it cannot read: a name that addresses
 * no file on this computer is not found, as a file that is not there is (`ENOENT`, which read-failure.js says
 * `file not found`).
 * @param {string} folder
 * @param {string} name
 * @param {string} project
 * @returns {string}
 */
export function requireFileAt(folder, name, project) {
  const at = fileAt(folder, name, project);
  if (at === null) throw Object.assign(new Error(`ENOENT: no such file or directory, open '${name}'`), { code: 'ENOENT', syscall: 'open' });
  return at;
}

/**
 * Read, as text, the file a name addresses in `folder` (`requireFileAt`).
 * @param {string} folder
 * @param {string} name
 * @param {string} project
 * @returns {string}
 */
export function readFileAt(folder, name, project) {
  return readFileSync(requireFileAt(folder, name, project), 'utf8');
}

/**
 * The reader assembly is given on this computer: it reads a name in `folder`, one from `/` in `project` (readFileAt),
 * and says which file a name addresses (fileAt), so that two names of one file are one file in the include chain
 * (#1060; master-document.md §Recursion and cycles). A name that addresses no file on this computer is a file of its own.
 * @param {string} folder - the folder names are read in, a path on this computer.
 * @param {string} project - the project's folder, where a name from `/` is read.
 * @returns {{ readFile: (name: string) => string, fileOf: (name: string) => string }}
 */
export function readerAt(folder, project) {
  return {
    readFile: (name) => readFileAt(folder, name, project),
    fileOf: (name) => fileAt(folder, name, project) ?? name,
  };
}
