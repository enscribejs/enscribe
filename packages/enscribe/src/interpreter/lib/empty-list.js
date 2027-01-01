// What a list the author placed shows when it holds nothing: the list of references (`<bibliography />`) and the list
// of notes (`<endnotes />`), the two lists an author writes and Enscribe fills (packages/ehtml/SPEC.md, "Where a list
// tag's list stands"). Ariel, 31 December 2026 (review 5, Q5): "Yes, and yes to placeholder": the list shows a
// placeholder where the author wrote its tag, and the run says so once, at the tag's place (principles.md, "A
// placement element that produces nothing"). Both lists ask this module; neither writes a placeholder of its own.

/** Each list's words, for the page and for the run, by the list's tag. */
const EMPTY = {
  bibliography: { shows: 'No citations resolved.', holds: 'resolved no citations' },
  endnotes: { shows: 'No notes.', holds: 'holds no notes' },
};

/**
 * What an empty list holds on the page, as the list's element's children: one paragraph, its words in italics.
 *
 * @param {'bibliography'|'endnotes'} list - the list's tag
 * @returns {import('hast').Element[]}
 */
export function emptyListChildren(list) {
  const text = { type: 'text', value: EMPTY[list].shows };
  return [{ type: 'element', tagName: 'p', properties: {}, children: [{ type: 'element', tagName: 'em', properties: {}, children: [text] }] }];
}

/**
 * Say once, in the run, that a list the author placed holds nothing, at its tag's place.
 *
 * @param {import('vfile').VFile|undefined} file - the run's file
 * @param {'bibliography'|'endnotes'} list - the list's tag
 * @param {object|undefined} tag - the tag the author wrote, for its place
 * @param {string} [which] - which list it is, in words ('an authored', or 'a list of a place')
 */
export function sayEmptyList(file, list, tag, which = 'an authored') {
  file?.message?.(`${list}: ${which} <${list}> ${EMPTY[list].holds} — it shows a placeholder where it stands`, tag?.position, `${list}:empty`);
}
