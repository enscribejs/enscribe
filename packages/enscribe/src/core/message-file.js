// The file a message is about (#619; delivery-modes.md, "A message names its own file").
//
// A book or an article may be written over several files. Assembly writes each file's one name into every place of
// what it read from that file (master-document.md, "The files assembly reads"; recursive-content-spec.md, "A place
// says its file"), and a message made with a node keeps the node's place. This is the one place that reads the name a
// place gives (`placeName`): the page's record and the browser's console name the file by it, and so does a step that
// keeps a count for each file. The terminal and its summary ask the command's one reader of a name which file it
// addresses (packages/cli/src/diagnostics.js, #1064), and name the file as `placeFile` does when it addresses none.
//
// POSIX-style, no `node:path`: this module runs in the browser too.

import { composeRel, fromTheTop, joinPath } from './paths.js';

/**
 * The file a place stands in, as the command was given its file: the place's one name joined to the folder of
 * `given`, or `given` itself when the place says no file (the master's own text) or there is no place. A name from `/`
 * is from the project's top (#1061; master-document.md, "A name from `/`"): joined to `top`, the project's folder
 * spelled as the run's own file is. The terminal names the file the command read (#1064) and names it so only when
 * the name addresses no file on the computer. With no `top` it is named as the document writes it: so does a browser,
 * which has no folder of the computer (its address from the live folder's top). Another place a message's words name
 * is named by each channel's own namer (messageWords, below; #1074).
 *
 * @param {object|null|undefined} place - a position `{ start, end }` or a point
 * @param {string} [given] - the path of the file the run was given, as the command spelled it
 * @param {string} [top] - the project's folder, spelled as `given` is: the folder of the main file the command was
 *   given, or a website's folder by its path on the computer, as its build names its pages
 * @returns {string|undefined}
 */
export function placeFile(place, given, top) {
  const name = placeName(place);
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
  return placeFile(message?.place, runFile(message), top);
}

/**
 * The one name of the file a place stands in, as assembly wrote it (#619): none for a place in the run's own file, or
 * for no place.
 * @param {object|null|undefined} place - a position `{ start, end }` or a point
 * @returns {string|undefined}
 */
export function placeName(place) {
  const point = pointOf(place);
  return point?.file ? String(point.file) : undefined;
}

/**
 * The parts' own files whose settings hold at a place, nearest first (master-document.md, §`<config>`): what assembly
 * wrote beside the place's file (`partFiles`), or none where the settings are the main file's.
 * @param {object|null|undefined} place - a position `{ start, end }` or a point
 * @returns {string[]}
 */
export function placeParts(place) {
  const parts = pointOf(place)?.partFiles;
  return Array.isArray(parts) ? parts : [];
}

/** The point a place starts at: a position's `start`, or the point itself. */
const pointOf = (place) => (place && typeof place === 'object' && 'start' in place ? place.start : place);

/**
 * The file the run was given, as a message holds it: VFile sets a message's `file` to the run's own path.
 * @param {object} message - a vfile message (or a plain object with `file` or `path`)
 * @returns {string|undefined}
 */
export function runFile(message) {
  const given = message?.file || message?.path;
  return given ? String(given) : undefined;
}

/**
 * A message's words, with another place they name written by a channel's namer (#1074; delivery-modes.md, "A message
 * names its own file"). A message that names another place, as a duplicate id's "first declared at", keeps it beside its
 * words: `words` is `{ before, place, after }`. The place is written between them as its file, then its line and column;
 * its file is what `nameOf` gives, the namer the channel names a message's own file with, asked of a message about that
 * place. With no file, the line and column alone. A message with no other place is its words as made.
 *
 * @param {object|string} message - a vfile message (or a plain object with `reason`, `file` and `words`)
 * @param {(message: object) => string|undefined} nameOf - the channel's namer of the file a message is about
 * @returns {string}
 */
export function messageWords(message, nameOf) {
  const words = message?.words;
  if (!words?.place) return String(message?.reason ?? message?.message ?? message ?? '');
  const start = words.place.start ?? words.place;
  const name = nameOf({ place: words.place, file: message.file, path: message.path });
  return `${words.before}${name ? `${name}:` : ''}${start.line}:${start.column}${words.after}`;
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
  const name = placeName(message?.place);
  if (name) return name;
  const given = runFile(message);
  return given ? given.split(/[\\/]/).pop() : undefined;
}
