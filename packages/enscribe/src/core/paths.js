// The one spelling of a path a document writes (master-document.md §Path resolution, "One
// spelling"; #620, #630).
//
// A path is composed once, where it is written: the including file's folder joined to the written
// path, with `.` and empty segments dropped and each `..` resolved against the segment before it.
// A path that starts with `/` starts at the project's root instead (#625; Ariel, 25 December 2026:
// "Take them as relative to the project root"): the folder of an article, of a book's main file or of
// a website's main file. The run says where that root stands from the master's folder (`root`): ''
// for an article or a book, the way up from a website page's folder to the site's. The result is the
// file's one name, relative to the master's folder, and every surface uses that name and no other —
// to read the file, to fetch it, to copy it into a live folder, and to recognize an include cycle.
// Kept as written: a `..` with nothing before it and a URL (`//host/…` among them); a document may
// name any file it can address (#625). The name is a web address: a browser fetches it as it is, and
// the command line reads the file it addresses (core/file-at.js).
//
// POSIX-style, no `node:path` — this module runs in the browser too.

const KEPT_AS_WRITTEN = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;

/** Whether a name as written starts at the project's root: one `/`, not a URL's `//`. */
export const fromTheTop = (src) => typeof src === 'string' && src.startsWith('/') && !src.startsWith('//');

/**
 * Join a folder (master-relative, '' for the master's own folder) and a path written there, in the
 * one spelling. A URL passes through unchanged; '' stays ''. A path from `/` is joined to `root`, the
 * project's root as seen from the master's folder, in place of `dir`. A path that ends with `/` keeps
 * it (a folder's address), and the project's root itself is `./`.
 * @param {string} dir - the folder the path is written in.
 * @param {string} src - the path as written.
 * @param {string} [root] - where the project's root stands from the master's folder ('' at the master's own).
 * @returns {string}
 */
export function joinPath(dir, src, root = '') {
  if (!src || KEPT_AS_WRITTEN.test(src)) return src;
  // Beneath a folder that is no master-relative name, the plain join, not respelled: a file named by a URL
  // (`https://` keeps its `//`), or a path of this computer, which no name in the one spelling is (a name from `/`
  // starts at the project's root) — the folder of the file a command was given (core/message-file.js).
  if (KEPT_AS_WRITTEN.test(dir) || dir.startsWith('/')) return `${dir}/${src}`;
  const from = fromTheTop(src) ? root : dir;
  const parts = [];
  for (const part of (from ? `${from}/${src}` : src).split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..' && parts.length > 0 && parts[parts.length - 1] !== '..') parts.pop();
    else parts.push(part);
  }
  const name = parts.join('/');
  if (!src.endsWith('/')) return name;
  return name ? `${name}/` : './';
}

/**
 * The folder of a master-relative file path ('' for a file in the master's own folder).
 * @param {string} file
 * @returns {string}
 */
export function dirOf(file) {
  const slash = file.lastIndexOf('/');
  return slash >= 0 ? file.slice(0, slash) : '';
}

/**
 * A path written in the file at `baseSrc` (master-relative; '' for the master itself), in the one
 * spelling — the including-file rule, applied at every depth.
 * @param {string} baseSrc - the including file's own one-spelling name.
 * @param {string} src - the path as written there.
 * @param {string} [root] - where the project's root stands from the master's folder.
 * @returns {string}
 */
export function composeRel(baseSrc, src, root = '') {
  return joinPath(dirOf(baseSrc), src, root);
}

/**
 * What a run adds to `file not found` for a name written from `/`: where it looked, and what the
 * author can do (master-document.md, "One spelling"). Nothing for any other name.
 * @param {string} written - the name as the author wrote it.
 * @returns {string}
 */
export function lookedForFromTheTop(written) {
  return fromTheTop(written)
    ? ' (a name that starts with / is looked for in the project\'s folder: copy the file into the project, or name it by climbing out of the folder with ../)'
    : '';
}
