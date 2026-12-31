// The page's parts — browser (bundle) variant. package.json's "browser" field maps ./page-parts.js to this file when
// tsup builds the bundle, so the bundle never reaches the Node variant's file reading. Node never loads this file.
//
// __ENSCRIBE_PAGE_PARTS__ is not a variable: it is an esbuild `define`, which tsup.config.js fills with a
// { name: text } map of every file in page-parts/, read through the Node variant (`define`, not an import, for the
// reason tsup.config.js's header gives for the themes and the hover preview's files).

/* global __ENSCRIBE_PAGE_PARTS__ */

const PARTS = __ENSCRIBE_PAGE_PARTS__;

export function pagePartNames() {
  return Object.keys(PARTS).sort();
}

export function pagePart(name) {
  if (!Object.prototype.hasOwnProperty.call(PARTS, name)) throw new Error(`page-parts: no part named "${name}"`);
  return PARTS[name];
}
