// Notes plugin — register note nodes for deferred placement.
//
// Runs after enscribeSectionNesting. By this point the tree has the structure:
//   root → article → [article-front, article-body, article-back]
// and all note content has been recursively parsed into mdast arrays by
// remarkRecursiveContent.
//
// === Placement modes ===
//   'end'  (default) — collect in <note-list class="endnotes"> in article-back
//   'foot'           — collect in a per-top-level-section
//                      <note-list class="footnotes"> at the end of each
//                      containing section. Foot-notes outside any top-level
//                      section fall through to article-back (mixed with
//                      end / side notes there). Implemented by Phase 2
//                      slice (formerly PG-1, 2026-05-27); see
//                      note-placement.js for the per-section collection.
//   'margin'         — a margin note (#333). Numbered and collected like any
//                      note into <note-list class="notes"> in article-back, with
//                      <li class="sidenote-fallback"> as the below-breakpoint
//                      fallback; its content is ALSO projected into the margin
//                      column beside its marker (applySidenotes), per-note and
//                      independent of the document note-position default. The
//                      former <marginnote> element is now just
//                      <note position=margin>. (The gate writes a note's place in
//                      its one form, `position`, before this step: lib/note-place.js.)
//
// All placements produce an inline marker and a collected list item. Numbering is
// independent of position: every note is numbered here regardless of placement.
//
// This plugin (enscribeNotes) is register-only:
//   - Uses discover() to walk the tree and register each <note> via registry.assign()
//   - Stores { node, entry } in file.data.enscribeNotesPending
//   - <note> nodes stay in the tree at their authored positions through
//     xref-resolution and cite-resolution
//
// enscribeNotePlacement (in note-placement.js) is the placement step:
//   - Runs after cite-resolution
//   - Walks the tree and splices __note-marker nodes in place of <note> nodes
//   - Builds the __note-list-item nodes from the live (now-resolved) note content
//   - Injects the __note-list into article-back
//
// enscribeNotePlacement must be called after registry.numberRegistry() has run.

import { ensureRegistry } from '../../core/registry.js';
import { discover } from '../../core/walkers/discover.js';
import { ENSCRIBE_NOTES_PENDING } from '../../core/file-data-keys.js';

/**
 * Where a note stands: its `position`, which the gate (and the reader of a document written in HTML) wrote in its one
 * form (lib/note-place.js). #333: one note type, three positions — foot, end, margin. A word that names no place, which
 * the gate has said, is read as no word: the note goes where the document's notes go.
 *
 * Exported so enscribeNotePlacement (note-placement.js) can use it too.
 *
 * @param {object} node - enscribeTag with tagname 'note'
 * @returns {'end'|'foot'|'margin'}
 */
export function notePlacement(node) {
  const place = node.kwargs?.position;
  return place === 'foot' || place === 'margin' ? place : 'end';
}

/**
 * Unified plugin. Register note nodes via a discover() walk and store
 * { node, entry } pairs for enscribeNotePlacement. <note> nodes stay in the
 * tree at their authored positions through cross-reference and cite resolution.
 *
 * Does NOT splice markers, assign display numbers, or inject the note-list.
 * Those happen in enscribeNotePlacement (note-placement.js) after
 * registry.numberRegistry() and cross-reference/cite resolution have run.
 *
 * @returns {(tree: import('mdast').Root, file: import('vfile').VFile) => void}
 */
export function enscribeNotes() {
  return (tree, file) => {
    const { visitors, commit } = buildNoteRegistration(file);
    discover(tree, visitors);
    commit();
  };
}

/**
 * Wave-1 walk merge: the note-registration visitors + their commit, exposed so the
 * numbering plugin can ride ONE discover walk for both registrations (disjoint tagname
 * keys — 'note' vs the numbered/section/book-part/code-block set). enscribeNotes above
 * stays a working standalone plugin (public API; unit tests) composing this same
 * builder, so there is one construction of the visitor either way. `commit()` writes
 * the pending array to file.data AFTER the walk, exactly as the standalone shape did.
 *
 * @param {import('vfile').VFile} file
 * @returns {{ visitors: Map<string, (node: object) => void>, commit: () => void }}
 */
export function buildNoteRegistration(file) {
  const registry = ensureRegistry(file);
  const pending = []; // { node, entry } — node stays in tree

  const visitors = new Map([
      ['note', (node) => {
        // B1 (#401): a place word that names no place is said by the gate, which still knows the name the author
        // wrote (lib/note-place.js); the note goes where the document's notes go, as with no word.
        const placement = notePlacement(node);
        const entry = registry.assign('note', node.id || null, { numbered: true, data: { placement }, node });
        pending.push({ node, entry });
      }],
  ]);

  const commit = () => {
    if (file?.data) {
      file.data[ENSCRIBE_NOTES_PENDING] = pending;
    }
  };
  return { visitors, commit };
}
