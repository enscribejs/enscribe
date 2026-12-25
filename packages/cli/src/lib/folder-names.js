// Whether a name a document gives lands outside a folder, read the one way every build places a file (#910, #625;
// delivery-modes.md, "The files a static page shows travel beside it" and "What travels with a document").
//
// A build places a file by joining its name to a folder (`join(out, name)`), and a build writes only into its own
// output. So a name lands outside when, joined to the folder, it climbs out of it: `../a.png`, and as well `./../a.png`,
// `img/../../a.png`, or a website place that starts with `/` and climbs (`/heron/../../a.png`, which `join` reads with
// its `/` as a separator). The name is read as the writer reads it, never as it is spelled.

import { join, relative, resolve, isAbsolute, sep } from 'node:path';

const FOLDER = resolve(sep, 'folder');

/** Whether `name`, joined to a folder as a build joins it, lands outside that folder. */
export function landsOutside(name) {
  const to = relative(FOLDER, join(FOLDER, String(name)));
  return to === '..' || to.startsWith(`..${sep}`) || isAbsolute(to);
}

/**
 * Whether a name a document gives leaves the document's folder: one from the computer's root (`/a.png`, read from the
 * root, delivery-modes.md, "What travels with a document"), or one that lands outside the folder.
 */
export function leavesFolder(name) {
  return String(name).startsWith('/') || landsOutside(name);
}
