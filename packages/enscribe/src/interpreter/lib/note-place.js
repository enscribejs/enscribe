// A note's place: its one word, checked (cause 6 of review 4: below the gate a setting has one form).
//
// A note stands at the end, at the foot or in the margin (notes/specs/sidenotes.md, "Margin notes"). Its setting is
// `position`, as `<config note-position=…>` names the document's, and its words are `end`, `foot` and `margin`. Its older
// spellings, `placement` and `side`, are retired: the gate reads them as `position` and `margin` before this check
// (lib/retired-spellings.js), so every step after it reads `position` alone (plugins/notes.js, `notePlacement`).

/** The places a note can stand, by their one word. */
export const NOTE_PLACES = Object.freeze(['end', 'foot', 'margin']);

/**
 * Check a note's place. A word that names no place is said, and kept, so `lower` writes it back; the note stands at the
 * end (#401).
 *
 * @param {object} node - a `note` tag
 * @param {(words: string, node: object, origin: string) => void} say - where a message goes: the run's file
 */
export function checkNotePlace(node, say) {
  const written = node.kwargs?.position;
  if (written === undefined || NOTE_PLACES.includes(String(written))) return;
  say(`<note position="${written}">: unknown note placement — expected one of: ${NOTE_PLACES.join(', ')}. Placing at end.`,
    node, 'note:invalid-placement');
}
