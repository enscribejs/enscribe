// What an opener gives its tag to show (#1096; shorthand-syntax.md, "An opener with no closer"). Enscribe's grammar reads
// an opener with no closer after it as a whole tag with no words. That is right where the tag holds no words, or where
// the opener gives it something else to show; where the tag holds words and the opener gives it nothing else, the words
// never came, and the opener is left open. Both are asked of the vocabulary's own statements, never of a list of tag
// names: a tag's content shape and content handler, its category, a positional's `kind: address` and a setting's
// `file:` mark (read through `positionalKind` and `fileRole`, core/web-address.js). Browser-safe.

import { VOCABULARY } from '@enscribejs/ehtml';
import { fileRole, positionalKind } from './web-address.js';
import { getContentHandler } from './dsl-registry.js';

/**
 * Whether a tag holds words: its vocabulary entry gives its content a shape, and its content is read as words (not a
 * language of its own, as a formula's, code's or a table's data are).
 * @param {string} tagname - the tag's canonical name
 * @returns {boolean}
 */
function holdsWords(tagname) {
  return Boolean(VOCABULARY[tagname]?.content?.shape) && getContentHandler(tagname) === 'default';
}

/**
 * Whether an opener gives its tag something to show besides words: what it refers to, for a tag whose words are made
 * from a reference (the vocabulary's category `citations-and-references`: a cross-reference, a citation, a list of
 * references; with no reference, its own handler says what is missing); an address (a positional the vocabulary marks
 * `kind: address`); or a file (a setting it marks `file:`). A reference written on another tag shows nothing.
 * @param {string} tagname - the tag's canonical name
 * @param {{ positional?: string[], kwargs?: object }} opener - what the opener says
 * @returns {boolean}
 */
function showsWithoutWords(tagname, { positional = [], kwargs = {} } = {}) {
  if (VOCABULARY[tagname]?.category === 'citations-and-references') return true;
  if (positional.some((_, n) => positionalKind(tagname, n) === 'address')) return true;
  return Object.keys(kwargs).some((name) => fileRole(tagname, name) !== null);
}

/**
 * Whether an opener with no closer after it is a whole tag (shorthand-syntax.md, "An opener with no closer"): its tag
 * holds no words, or the opener gives it something else to show. Otherwise its words never came, and it is left open.
 * @param {string} tagname - the tag's canonical name
 * @param {{ positional?: string[], kwargs?: object }} opener - what the opener says
 * @returns {boolean}
 */
export function wholeWithoutCloser(tagname, opener) {
  return !holdsWords(tagname) || showsWithoutWords(tagname, opener);
}
