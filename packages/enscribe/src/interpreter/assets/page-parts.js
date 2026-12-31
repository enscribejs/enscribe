// The page's parts — Node (server/build) variant: the stylesheets and scripts a page carries only when it holds the part
// they serve (a margin note, a contents list, strict mode's marks, a book's rails, a website's bar), each a file in
// page-parts/, read when a page first asks for it, as the themes and the hover preview's files are.
//
// They were strings in scripts, kept there so the browser bundle needed no file reading and the whole pages the tests
// compare stayed the same (review 4, shapes 14 and 19). A string no check reads as CSS or as a program is the fault; the
// bundle gets the files' text the way it gets the themes': package.json's "browser" field swaps this module for
// ./page-parts.browser.js, whose map tsup.config.js fills from this folder when it builds the bundle, so the two hold the
// same bytes. Same function on both sides, so a caller imports one name.

import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const PARTS_DIR = join(dirname(fileURLToPath(import.meta.url)), 'page-parts');

/** The name of every part, as its file is named in page-parts/: the bundle's map is read from this list. */
export function pagePartNames() {
  return readdirSync(PARTS_DIR).filter((name) => name.endsWith('.css') || name.endsWith('.js')).sort();
}

const read = new Map();

/**
 * The text of one part, by its file's name ('margin.css', 'scroll-spy.js'). A name with no file is an error: a page that
 * asks for a part it cannot have is a fault in the code, not a page with the part missing.
 *
 * @param {string} name
 * @returns {string}
 */
export function pagePart(name) {
  if (!read.has(name)) {
    if (!pagePartNames().includes(name)) throw new Error(`page-parts: no part named "${name}"`);
    read.set(name, readFileSync(join(PARTS_DIR, name), 'utf8'));
  }
  return read.get(name);
}
