// Where a file lands in a folder a build writes, and whether it lands outside it, read the one way every build places a
// file (#910, #625; delivery-modes.md, "The files a static page shows travel beside it" and "A name is a web address").
//
// A file a document names is a web address. Its place in a folder a build writes (a live folder, the folder a page is
// built into, the built site) is the name read in that folder as the command line reads every such name
// (`fileAt`, core/file-at.js): `my%20a.png` lands as `my a.png`, a `?…` or `#…` tail is no part of it, and `./../a.png`
// and `img/../../a.png` climb out as `../a.png` does. A name a document writes from `/` reaches a build already spelled
// from the project's root (core/paths.js, #625); one that still starts with `/` here is an address the author's own
// HTML holds, which Enscribe leaves as written: a browser asks its server's root for it, so it has no place in the
// folder. A build writes only into its own output, so a name with no place inside is not written.
//
// The names of a website's pages, in its main file, follow a rule of their own (a folder or a `.emd` file,
// `resolvePageSource`): they are joined to the folder as written (`landsOutside`), and so is a path the build made.

import { join, relative, resolve, isAbsolute, sep } from 'node:path';
import { fileAt } from '@enscribejs/enscribe/core/file-at';

const FOLDER = resolve(sep, 'folder');
const climbsOut = (to) => to === '..' || to.startsWith(`..${sep}`) || isAbsolute(to);

/**
 * The place of a file a document names in a folder a build writes: the name read as a web address in `dir`, a folder
 * within it ('' for its top, joined as written), as a path from the folder's top with `/` between its folders: ''
 * for the folder's top itself (`./`). Null when the name has no place inside the folder: it climbs out of it, still
 * starts with `/` (an address left as written), or addresses no file on this computer.
 * @param {string} name - the name as the document writes it.
 * @param {string} [dir] - the folder, within the folder written, that the name is read in.
 * @returns {string|null}
 */
export function placeOf(name, dir = '') {
  if (String(name).startsWith('/')) return null;
  const at = fileAt(join(FOLDER, dir), name);
  if (at === null) return null;
  const to = relative(FOLDER, at);
  return climbsOut(to) ? null : to.split(sep).join('/');
}

/** Whether a website's page name, or a path the build made, joined to a folder as written, lands outside it. */
export function landsOutside(name) {
  return climbsOut(relative(FOLDER, join(FOLDER, String(name))));
}
