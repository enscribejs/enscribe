// Content-model classification — the #326 single-paragraph wrapping gate's
// data source.
//
// Per `notes/specs/shape-tokens.md` §"Content model and single-paragraph
// wrapping", an element's `content.shape.contains` array IS its content model
// (read as "what it holds"):
//   - phrasing  — `[inline]` (inline only): a <p> is INVALID inside, so a
//     single-paragraph pipe body must UNWRAP to inline children (correctness).
//   - flow      — includes `block`, not `inline` (e.g. `[block]`): a <p> is
//     valid, so a single-paragraph pipe body WRAPS in <p> for consistency with
//     the multi-paragraph case (the #326 decision).
//   - tight/loose — `[inline, block]` (both, e.g. `<item>`): single stays bare.
//
// FLOW_TAGNAMES is the set of tagnames whose content model is flow. It is the
// single signal the parse-time central unwrap (`parser/recursive-content.js`
// `extractFromRoot`) consults: a flow tagname KEEPS its single paragraph;
// everything else unwraps (the prior unconditional behavior). The set is
// DERIVED from the vocabulary — there is no second, hand-maintained list — so
// adding `content.shape.contains` to an element is the only edit needed to
// change its wrapping. The parser stays vocab-agnostic: this set is computed
// here (interpreter band, where VOCABULARY is available) and passed into
// remarkRecursiveContent as an option.
//
// Note on the source-position vs content-model overload (shape-tokens.md):
// `<note>` SITS inline (a marker) but HOLDS block — its `contains: [block]`
// is the "holds" reading, which is the one the wrapping decision needs, so
// `note` is correctly flow here and wraps.

import { VOCABULARY } from '@enscribejs/ehtml';
import { NAV_ITEM_TAGNAMES } from './section-kinds.js';

/**
 * Tagnames whose content model is flow (a <p> is valid inside, a bare inline
 * phrase is not) — derived from `content.shape.contains`. Shorthand aliases
 * share their target's spec object, so they classify identically.
 *
 * @type {Set<string>}
 */
export const FLOW_TAGNAMES = new Set(
  Object.entries(VOCABULARY)
    .filter(([, spec]) => {
      const contains = spec?.content?.shape?.contains;
      return (
        Array.isArray(contains) &&
        contains.includes('block') &&
        !contains.includes('inline')
      );
    })
    .map(([tagname]) => tagname),
);

// ─── The content-model check (#571, #590) ────────────────────────────────────────────────────
//
// notes/specs/shape-tokens.md §"What a tag may hold is checked". Two facts read here, both from
// the vocabulary: what a tag may HOLD (its own `content.shape.contains`, when that is a list of the
// three kinds), and what kind a tag IS — which the vocabulary does not record yet beyond the
// outline ladder.

const KINDS = new Set(['inline', 'block', 'section']);

/**
 * The kinds a tag may hold, from its own entry's `content.shape.contains`, or null when that is
 * not a list of the three kinds (a list of child elements, `opaque`, or nothing): such a tag is
 * not checked (#598). A tag that may hold blocks may also hold inline content standing alone —
 * that is its paragraph.
 *
 * @param {string} tagname
 * @returns {Set<string>|null}
 */
export function allowedKinds(tagname) {
  const contains = VOCABULARY[tagname]?.content?.shape?.contains;
  if (!Array.isArray(contains) || contains.length === 0 || !contains.every((t) => KINDS.has(t))) return null;
  const allowed = new Set(contains);
  if (allowed.has('block')) allowed.add('inline');
  return allowed;
}

/** Every tagname whose content the check reads (its entry declares a list of the three kinds). */
export const CHECKED_TAGNAMES = Object.freeze(Object.keys(VOCABULARY).filter((t) => allowedKinds(t) !== null));

const OUTLINE_LADDER = new Set(NAV_ITEM_TAGNAMES);

/**
 * What kind a TAG is, or null when the vocabulary does not say. The one place the check asks.
 * Today it knows only the outline ladder (the section depths and `<book-part>`): every other tag
 * has no kind here, so a box, a figure or a display equation written inside a bold is not yet
 * flagged (#597). The field that records each tag's kind is #483's; it lands in this function and
 * nowhere else.
 *
 * @param {string} tagname
 * @returns {'inline'|'block'|'section'|null}
 */
export function tagKind(tagname) {
  return OUTLINE_LADDER.has(tagname) ? 'section' : null;
}
