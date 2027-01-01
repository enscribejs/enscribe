// Cross-reference registry harvest (lazy live book rendering, L1 — #204).
//
// A book's GLOBAL pass (proc.runSync) numbers every referenceable target and
// resolves every <xref> against the numbering registry (core/registry.js, on
// file.data.enscribeRegistry) — WITHOUT rendering. This harvests that registry, with what each target is called as
// the numbering keeps it (#1123), into a self-contained Map:
//
//   anchor (colon-id)  ->  { number, title, type }
//
// It is a READ-ONLY product of the global pass for the per-chapter render and the
// L3 cross-chapter preview: a cross-chapter <xref> whose target chapter is never
// rendered still has its number+title here. It reuses numbering's output and NEVER
// re-numbers — `number` is formatted exactly as a cross-reference renders it (via
// formatScopedNumber), so a harvested number equals the cross-reference text.

import { ENSCRIBE_REGISTRY, ENSCRIBE_XREF_REGISTRY, ENSCRIBE_NOTE_MARKS } from '../../core/file-data-keys.js';
import { descendCarried } from '../../core/walkers/cell-descent.js';
import { formatScopedNumber } from './scoped-number.js';
import { isEnscribeTag } from './ast-helpers.js';
import { addressOf } from './section-kinds.js';
import { plainWords } from './plain-words.js';

/**
 * What a registered target is called, in plain words: the words of the node that names it, which the numbering keeps on
 * its entry (numbering.js, targetNameOf), as they read now; '' for a target with none. A name may hold a reference or a
 * citation, so it is read where a reference uses it, once those are resolved (reply 99 to session 41; #1138): a
 * reference's words once the page's citations are worded (xref-resolution.js, enscribeXrefNames), what other pages
 * read after the page's run (harvestXrefRegistry, below). The one reader of a target's name.
 * @param {{ data?: { name?: object } } | null} entry - a registry entry
 * @returns {string}
 */
export const targetName = (entry) => (entry?.data?.name ? plainWords(entry.data.name) : '');


/**
 * Harvest the cross-reference registry from a numbered tree (proc.runSync output).
 *
 * Walks the tree for every colon-id anchor, looks each up in the numbering registry
 * (file.data.enscribeRegistry) for its number + scope + type, and what it is called, read from the name the numbering
 * keeps (its title, its name or its term; none for a target with no name) after the run resolved the references and
 * citations in it (targetName), so a reference on another page says what one on its own page says (#1123, #1138). The anchor set is exactly the registry's label index (every
 * referenceable target), since the registry was built from these same nodes.
 *
 * `chapter` records the id of the enclosing `<book-part>` (the chapter that OWNS the
 * anchor; a note's, wherever the book lists it, is the one that marks it), or null for
 * an anchor outside any book-part (an article, or book front/back-matter without one).
 * This is the field the separate-pages publisher (P1) and
 * the lazy live path (L2/L3) need to resolve a cross-CHAPTER reference to the page /
 * chapter that owns it: the chapter's address (addressOf).
 *
 * The same walk learns where each note's marker stands (spec-internal-links.md, "What is not a place"; #999): the
 * chapter that marks a note is its own entry's chapter, read once the walk is done, since a book may list the note
 * before its marker (an `<endnotes />` on the cover); and it is where the note's way back leads, kept on
 * file.data[ENSCRIBE_NOTE_MARKS] by the marker's id (#793). The walk goes into what a node carries, a table's cells and
 * the parts read from its attributes, as every walk that must see them does (core/walkers/cell-descent.js), so a
 * marker in a cell is met.
 *
 * @param {object} tree - the numbered mdast tree
 * @param {object} file - the VFile carrying file.data[ENSCRIBE_REGISTRY]
 * @returns {Map<string, {number: string|null, title: string, type: string, chapter: string|null}>}
 *   also stored on file.data[ENSCRIBE_XREF_REGISTRY]
 */
export function harvestXrefRegistry(tree, file) {
  const registry = file?.data?.[ENSCRIBE_REGISTRY] ?? null;
  const out = new Map();
  const noteChapter = new Map();   // a note's id → the chapter that marks it, whose page lists it (#773, #999)
  const marks = new Map();         // a marker's id (noteref-N) → that chapter: where the note's way back leads (#793)

  const visit = (node, chapter) => {
    if (node == null) return;
    // Entering a book-part sets the owning chapter for everything inside it.
    const owner = (isEnscribeTag(node, 'book-part')) ? addressOf(node) : chapter;
    if (isEnscribeTag(node, '__note-marker')) {
      noteChapter.set(node.kwargs.noteId, owner);
      marks.set(node.kwargs.refId, owner);
    }
    if (registry && isEnscribeTag(node) && typeof node.id === 'string' && node.id.includes(':') && !out.has(node.id)) {
      const entry = registry.findByLabel(node.id);
      if (entry) {
        out.set(node.id, {
          // formatScopedNumber is the single source of truth computeXrefText uses,
          // so the harvested number is exactly the cross-reference display number.
          number: formatScopedNumber(entry.number, entry.data?.scope),
          // What the target is called, read from the name its numbering keeps, after the run has resolved the references
          // and citations in it, so a reference on another page says what one on the target's own page says
          // (computeXrefText; #1123, #1138).
          title: targetName(entry),
          type: entry.type,
          chapter: owner,
        });
      }
    }
    const content = Array.isArray(node.content) ? node.content : null;
    if (content && !node.isOpaqueContent) for (const c of content) visit(c, owner);
    if (Array.isArray(node.children)) for (const c of node.children) visit(c, owner);
    descendCarried(node, (nodes) => { for (const c of nodes) visit(c, owner); });
  };
  visit(tree, null);
  // A note's entry takes the chapter that marks it, whichever the walk met first, the marker or the note's list.
  for (const [id, entry] of out) if (noteChapter.has(id)) entry.chapter = noteChapter.get(id);

  if (file?.data) {
    file.data[ENSCRIBE_XREF_REGISTRY] = out;
    file.data[ENSCRIBE_NOTE_MARKS] = marks;
  }
  return out;
}
