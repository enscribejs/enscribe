// Where a file lands in a folder a build writes, and whether it lands outside it, read the one way every build places a
// file: the third of the four places a name meets a folder (#910, #625; master-document.md §Path resolution, "A name
// from `/`"; delivery-modes.md, "The files a static page shows travel beside it" and "A name is a web address").
//
// A file a document names is a web address. Its place in a folder a build writes (a live folder, the folder a page is
// built into, the built site) is the name read in that folder as the command line reads every such name
// (`fileAt`, interpreter/lib/file-at.js): `my%20a.png` lands as `my a.png`, a `?…` or `#…` tail is no part of it, and
// `./../a.png` and `img/../../a.png` climb out as `../a.png` does. A name that starts with `/` names a file from the
// project's top,
// so it lands from the folder's top, whatever folder of it a page stands in: `/img/a.png` lands at `img/a.png`. A build
// writes only into its own output, so a name with no place inside is not written.
//
// The names of a website's pages, in its main file, follow a rule of their own (a folder or a `.emd` file,
// `resolvePageSource`): they are joined to the folder as written (`landsOutside`), and so is a path the build made.

import { join, relative, resolve, isAbsolute, sep } from 'node:path';
import { fileAt } from '@enscribejs/enscribe/interpreter/lib/file-at';

const FOLDER = resolve(sep, 'folder');
const climbsOut = (to) => to === '..' || to.startsWith(`..${sep}`) || isAbsolute(to);

/**
 * The place of a file a document names in a folder a build writes: the name read as a web address in `dir`, a folder
 * within it ('' for its top, joined as written), or, for a name from `/`, from the folder's top; as a path from the
 * folder's top with `/` between its folders: '' for the folder's top itself (`./`, `/`). Null when the name has no
 * place inside the folder: it climbs out of it, or addresses no file on this computer.
 * @param {string} name - the name as the document writes it.
 * @param {string} [dir] - the folder, within the folder written, that the name is read in.
 * @returns {string|null}
 */
export function placeOf(name, dir = '') {
  const at = fileAt(join(FOLDER, dir), name, FOLDER);
  if (at === null) return null;
  const to = relative(FOLDER, at);
  return climbsOut(to) ? null : to.split(sep).join('/');
}

/** Whether a website's page name, or a path the build made, joined to a folder as written, lands outside it. */
export function landsOutside(name) {
  return climbsOut(relative(FOLDER, join(FOLDER, String(name))));
}
