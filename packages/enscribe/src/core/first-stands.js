// Where only one is allowed, the first one stands: a later one is not used, and the author is told (Ariel, 31
// December 2026, 16:35: "Yes. That's the new rule."; reply 40-117; principles.md, "The same thing defined twice").
// "First" is first in reading order.
//
// Every case that allows only one asks this module: a citation key in the libraries, one library file given twice,
// a library's label, an id in the data store, an id on the page, a field of <meta> that names one thing. Each keeps
// its own book (the things of one kind), and each says a later one in the same words, so the rule is decided and
// worded in one place.

import { messageFileName, messageWords } from './message-file.js';
import { fileOf } from './content-places.js';

/**
 * A book of the first one of each key. `firstOf(key, node)` gives the first node given that key, or null when this
 * one is the first, which the book then keeps.
 *
 * @returns {{ firstOf: (key: string, node?: object) => object|null }}
 */
export function firstOnes() {
  const firsts = new Map();
  return {
    firstOf(key, node = null) {
      if (firsts.has(key)) return firsts.get(key) ?? {};
      firsts.set(key, node);
      return null;
    },
  };
}

/**
 * Say, once, at the later one, that it is not used because the first one stands:
 * `duplicate id "#fig:cup" — first declared at 5:1; the first stands, and this one is shown without it`. The words name
 * where the first one is: its line and column in the same file, or its file's name and place in another (#619, #1074:
 * each channel names that file as it names the message's own, and the message's own words hold no folder of the
 * computer). The message carries what was given again as data, `notUsed: { what, key }`, for a reader that needs it
 * (the comparison page's check reads the addresses "What Works Today" gives twice), so none takes it from the words.
 *
 * @param {object} file - the run's file
 * @param {object} said
 * @param {string} said.what  - what is given again, in words: 'citation key', 'id', 'library file'
 * @param {string} said.key   - the key, as the author wrote it
 * @param {object} [said.node]  - the later one, whose place the message takes
 * @param {object} [said.first] - the first one, whose place the words name
 * @param {string} [said.where] - more words after the key, such as ' within "refs.bib"'
 * @param {string} [said.then]  - what happens to the later one; default 'is not used'
 * @param {string} said.rule  - the message's kind, `source:rule`
 */
export function sayNotUsed(file, { what, key, node = null, first = null, where = '', then = 'is not used', rule }) {
  const before = `duplicate ${what} "${key}"${where} — first declared at `;
  const after = `; the first stands, and this one ${then}`;
  const start = first?.position?.start;
  // The first one's place is named with its file where the two stand in two files: a cell of a data table says its file
  // with no place (fileOf; #1087).
  const words = start && fileOf(first) !== fileOf(node) ? { before, place: first.position, after } : null;
  const reason = words ? messageWords({ words, file: file?.path }, messageFileName)
    : start ? `${before}${start.line}:${start.column}${after}`
      : `duplicate ${what} "${key}"${where} — the first stands, and this one ${then}`;
  const message = file?.message?.(reason, node ?? undefined, rule);
  if (message) {
    if (words) message.words = words;
    message.notUsed = { what, key };   // what was given again, as data, so no reader takes it from the words
  }
  return reason;
}
