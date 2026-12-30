// The kind of a list (notes/specs/lists.md; the vocabulary's list.md, its positional `type`): ordered or unordered, the
// one statement of it, which every reader of a list asks.
//
// The kind is a named value, `type`, and `ordered` is its positional spelling, as `csv` is for `<table csv>`
// (shorthand-syntax.md, "A positional word's named spelling"; Ariel, reply 141 to session 29). The gate keeps it as the
// list's word: `<list ordered>` and `<list type=ordered>` are one node, and `unordered`, the default, is not kept.

/**
 * Whether a list is ordered: its word says so.
 * @param {object} node - a `<list>` enscribeTag, after the gate
 * @returns {boolean}
 */
export function isOrderedList(node) {
  return Array.isArray(node?.positional) && node.positional.includes('ordered');
}

/** The list's word for a kind: `['ordered']` for an ordered list, none for an unordered one. */
export function listKindWords(ordered) {
  return ordered ? ['ordered'] : [];
}
