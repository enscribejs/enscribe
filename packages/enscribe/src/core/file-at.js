// The file a name a document writes addresses on this computer (#625; delivery-modes.md, "A name is a web address").
//
// A name a document writes is a web address (Ariel on #625, 12 December 2026: "Use resources that can be accessed via
// properly specified URLs"). A browser fetches it relative to the page. The command line reads the file the same
// address names in the folder the name is written in, as a browser reads a page opened from that folder: `my%20plot.png`
// is the file `my plot.png`, and a `?…` or `#…` tail is no part of the file's name. A `%` that starts no escape is a `%`,
// as written. A name the document writes from `/` comes here already spelled from the project's root (core/paths.js,
// #625); this function is given folders and names, and a name that still starts with `/` is read as a URL reads it, from
// the computer's root, which no document name reaches. Every read and every copy of a file a document names asks here,
// so the command line and the live page read one name alike. Node only: in a browser the page fetches the name itself.

import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

// A `%` not followed by two hex digits starts no escape: it is the letter `%`, which an address writes `%25`.
const STRAY_PERCENT = /%(?![0-9a-f]{2})/gi;

/**
 * The path of the file a name addresses, the name read as a web address in `folder`.
 * @param {string} folder - the folder the name is written in, a path on this computer.
 * @param {string} name - the name as written.
 * @returns {string|null} the file's path; null for an address that names no file on this computer (`https:`, an
 *   escaped `/` in a folder's name, an escaped NUL).
 */
export function fileAt(folder, name) {
  const base = pathToFileURL(folder);
  if (!base.pathname.endsWith('/')) base.pathname += '/';
  let url;
  try { url = new URL(String(name).replace(STRAY_PERCENT, '%25'), base); } catch { return null; }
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
 * @returns {string}
 */
export function requireFileAt(folder, name) {
  const at = fileAt(folder, name);
  if (at === null) throw Object.assign(new Error(`ENOENT: no such file or directory, open '${name}'`), { code: 'ENOENT', syscall: 'open' });
  return at;
}

/**
 * Read, as text, the file a name addresses in `folder` (`requireFileAt`).
 * @param {string} folder
 * @param {string} name
 * @returns {string}
 */
export function readFileAt(folder, name) {
  return readFileSync(requireFileAt(folder, name), 'utf8');
}
