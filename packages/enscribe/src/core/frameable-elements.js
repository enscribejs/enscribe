// The frameable elements (notes/specs/frameable.md): the members of the class, by tagname.
//
// Frameable elements (`<fig>`, `<table>`, `<csv>`, `<tsv>`, `<mermaid>`, `<abc>`, `<diagram>`, `<svg>`, `<frame>`,
// `<aside>`, `<minipage>`) are body-content tags that may carry a title and a caption. Their `caption=` and `title=`
// are content, read as the children of their names where the content of tags is read (parser/recursive-content.js,
// "Attributes that are content"; the vocabulary says which attributes are, #515): this module says only which elements
// are members. Each is an exhibit, a box (`<aside>`) too (reply 40-137): it takes a <title> and a <caption> that open its
// text as its title and caption, whatever its body, in the short form as in the long form (leadingChildrenOf,
// plugins/normalize-to-canonical.js, which asks this list; #676, rule A of reply 40-132), the gate's frameable step
// flags a second caption, and a heading in a member's box has no address (heading-addresses.js).

import { VOCABULARY } from '@enscribejs/ehtml';

/** The exhibits, by the vocabulary's fields: every entry that carries a title and a caption (`carries`; packages/ehtml/traits.md). */
const EXHIBITS = Object.entries(VOCABULARY)
  .filter(([key, spec]) => spec._sourceFile === `${key}.md` && spec.carries?.includes('title') && spec.carries.includes('caption'))
  .map(([key]) => key);

/**
 * The members of the frameable class, by tagname, read from the vocabulary (design-traits-1.md, step 2): each exhibit,
 * and each short name of an exhibit that writes its format word (`<csv>` is `<table csv>`, `<mermaid>` is
 * `<diagram mermaid>`; the entries' `shorthand_expansions`), since the parser asks before the gate renames them. An
 * alias that writes no word (`<figure>`) is not a member, as it was not in the list this replaces.
 */
export const FRAMEABLE_ELEMENTS = new Set([
  ...EXHIBITS,
  ...EXHIBITS.flatMap((key) => (VOCABULARY[key].shorthand_expansions ?? []).filter(({ expands_to: to }) => to?.positional).map(({ shorthand }) => shorthand)),
]);

/**
 * Is the given tagname a frameable element?
 *
 * @param {string} tagname
 * @returns {boolean}
 */
export function isFrameable(tagname) {
  return FRAMEABLE_ELEMENTS.has(tagname);
}
