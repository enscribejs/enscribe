// The file a message is about (#619; delivery-modes.md, "A message names its own file").
//
// A book or an article may be written over several files. Assembly writes each file's one name into every place of
// what it read from that file (master-document.md, "The files assembly reads"; recursive-content-spec.md, "A place
// says its file"), and a message made with a node keeps the node's place. This is the one place that reads the name:
// every channel that turns a message into words asks it (the terminal and its summary, the page's record, the
// browser's console), and so does a step that keeps a count for each file.
//
// POSIX-style, no `node:path`: this module runs in the browser too.

import { composeRel, fromTheTop, joinPath } from './paths.js';

/**
 * The file a place stands in, as the command was given its file: the place's one name joined to the folder of
 * `given`, or `given` itself when the place says no file (the master's own text) or there is no place. A name from `/`
 * is from the project's top (#1061; master-document.md, "A name from `/`"): joined to `top`, the project's folder as
 * the command spelled it, so a terminal opens it; with no `top` (a browser, which has no folder of the computer), it is
 * named as the document writes it, its address from the live folder's top.
 *
 * @param {object|null|undefined} place - a position `{ start, end }` or a point
 * @param {string} [given] - the path of the file the run was given, as the command spelled it
 * @param {string} [top] - the project's folder, as the command spelled it: the folder of the main file it was given
 * @returns {string|undefined}
 */
export function placeFile(place, given, top) {
  const point = place && typeof place === 'object' && 'start' in place ? place.start : place;
  const name = point?.file;
  if (!name) return given || undefined;
  if (fromTheTop(name)) return top !== undefined ? joinPath(top, name.slice(1)) : name;
  return given ? composeRel(String(given), name) : name;
}

/**
 * The file a message is about. VFile sets a message's `file` to the run's own path; the message's place says the
 * file it stands in when that is another file. `top`: the project's folder, which the command gives (placeFile).
 *
 * @param {object} message - a vfile message (or a plain object with `file` and `place`)
 * @param {string} [top]
 * @returns {string|undefined}
 */
export function messageFile(message, top) {
  return placeFile(message?.place, message?.file || message?.path, top);
}

/**
 * The file a message is about, by the name the document gives it (#574; delivery-modes.md, channel 3): the place's one
 * name, which assembly writes relative to the folder of the file the run was given, else the given file's own name. It
 * holds no folder of the computer the run was made on, and it needs no path functions and no current folder, so it is
 * the same on every computer. A page's record names its files so.
 *
 * @param {object} message - a vfile message (or a plain object with `file` and `place`)
 * @returns {string|undefined}
 */
export function messageFileName(message) {
  const place = message?.place;
  const point = place && typeof place === 'object' && 'start' in place ? place.start : place;
  if (point?.file) return String(point.file);
  const given = message?.file || message?.path;
  return given ? String(given).split(/[\\/]/).pop() : undefined;
}
