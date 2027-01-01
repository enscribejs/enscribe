// A note's place, in one form (cause 6 of review 4: below the gate a setting has one form).
//
// A note stands at the end, at the foot or in the margin (notes/specs/sidenotes.md, "Margin notes"). Its setting is
// `position`, as `<config note-position=…>` names the document's, and its words are `end`, `foot` and `margin`.
// `placement` is another name for the setting, and `side` another word for the margin. The gate
// (normalize-to-canonical.js), and the reader of a document written in HTML, which stands above it
// (elements/read-elements.js), write each in the one form, so every step after them reads `position` alone
// (plugins/notes.js, `notePlacement`).

/** The places a note can stand, by their one word. */
export const NOTE_PLACES = Object.freeze(['end', 'foot', 'margin']);

/**
 * Write a note's place in its one form: `position`, with `margin` for `side`. The author's other spelling is read as it.
 *
 * - Both names given, naming two places: the author asked for two places, and a note stands in one. `placement` is
 *   followed, as it always was, and the run says which, and that the other is not used.
 * - A word that names no place is said by the name the author wrote, and kept, so `lower` writes it back; it sets
 *   nothing, and the note goes where the document's notes go (#401; reply 39-121), which the warning says.
 *
 * @param {object} node - a `note` tag, or a tag's settings (`kwargs`)
 * @param {(words: string, node: object, origin: string) => void} say - where a message goes: the run's file
 */
export function notePlaceInOneForm(node, say) {
  const kwargs = node.kwargs;
  if (!kwargs || (kwargs.placement === undefined && kwargs.position === undefined)) return;
  const word = (written) => (written === 'side' ? 'margin' : written);
  const { placement, position } = kwargs;
  if (placement !== undefined && position !== undefined && word(placement) !== word(position)) {
    say(`\`<note placement=${placement} position=${position}>\`: two places are given; the note is placed by `
      + `\`placement=${placement}\`, and \`position=${position}\` is not used.`, node, 'note:two-places');
  }
  const [name, written] = placement !== undefined ? ['placement', placement] : ['position', position];
  if (!NOTE_PLACES.includes(word(written))) {
    say(`\`<note ${name}=${written}>\`: \`${written}\` is not a place of a note (${NOTE_PLACES.join(', ')}), so it sets `
      + `nothing: the note goes where the document's notes go.`, node, 'note:invalid-placement');
  }
  delete kwargs.placement;
  kwargs.position = word(written);
}
