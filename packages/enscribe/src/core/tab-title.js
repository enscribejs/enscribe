// The words of the browser's tab (title.md, "Semantic intent"; Ariel, 31 December 2026: "I see the browser page title as
// recapitulating the document title, not the other way around." and "File name makes the most sense. In case there isn't
// one, "Enscribe Document" is actually useful."). The one place that says them: a page rendered alone, a built website,
// a live folder and a one-file copy ask it. The page itself shows a title only when the author wrote one.

import { fileStem } from './paths.js';

/** The tab of a document with no title and no file behind it, such as the editor in the browser. */
export const NO_FILE_TAB = 'Enscribe Document';

/**
 * The browser's tab: the title the page shows; with none, the file's name without its ending; with no file,
 * `Enscribe Document`.
 * @param {string|null|undefined} title - the title the page shows, in plain words ('' when it shows none)
 * @param {string|null|undefined} file - the document's file, a name or a path
 * @returns {string}
 */
export function tabTitle(title, file) {
  return title || (file ? fileStem(file) : '') || NO_FILE_TAB;
}
