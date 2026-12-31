// A name where a name is needed (title.md, "Names where they are needed"; Ariel, 31 December 2026: "I agree with your
// rules for missing titles"). Rule 1: on the page, nothing is invented; a thing with no title shows none. Rule 2: where
// something cannot work without a name (a browser's tab, a menu entry, a link's words, a "previous" or "next" link, an
// entry in a list of chapters or contents), one order is used everywhere, and this is its one place: the first that
// exists of the author's words for that exact place, the thing's own title, another name the author gave it (a menu
// label, a number), its file's name, and only then one fixed word.

import { fileStem } from './paths.js';

/** The fixed word of a tab with no file behind it, such as the editor in the browser. */
export const NO_FILE_TAB = 'Enscribe Document';

/** The fixed word of an entry in a list that has no number, no title and no file of its own. */
export const UNTITLED = 'Untitled';

/**
 * The name of a thing where a name is needed (rule 2). Never a heading, a cover's title or a bar's words (rule 1).
 * @param {object} o
 * @param {string|null} [o.written] - the author's words for that exact place: a menu label in the menu, a link's words
 * @param {string|null} [o.title] - the thing's own title, in plain words
 * @param {string|null} [o.other] - another name the author gave it: its menu label, or its number
 * @param {string|null} [o.file] - its file, a name or a path
 * @param {string} o.fixed - the fixed word of this kind of place (NO_FILE_TAB, UNTITLED)
 * @returns {string}
 */
export function nameWhereNeeded({ written, title, other, file, fixed }) {
  return written || title || other || (file ? fileStem(file) : '') || fixed;
}

/**
 * The browser's tab: the title the page shows, else the file's name, else `Enscribe Document` (rule 2, for a tab).
 * @param {string|null|undefined} title - the title the page shows, in plain words ('' when it shows none)
 * @param {string|null|undefined} file - the document's file, a name or a path
 * @returns {string}
 */
export function tabTitle(title, file) {
  return nameWhereNeeded({ title, file, fixed: NO_FILE_TAB });
}
