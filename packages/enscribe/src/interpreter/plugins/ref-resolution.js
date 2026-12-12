// Ref-resolution plugin — replace <ref @id> nodes with __ref-marker or
// __ref-error internal nodes before the hast conversion step.
//
// Runs last in the structural pipeline (after numbering), so all numbered
// entries are already registered when this plugin walks the tree.
//
// For each <ref> node encountered:
//   - The target id is taken from node.atRefs[0] (canonical: <ref @eqn:newton>)
//     or node.kwargs.target (legacy: <ref target=eqn:newton>).
//   - If no target id: produces __ref-error and emits a file warning.
//   - If target not found in label index: produces __ref-error + warning.
//   - If found: produces __ref-marker with targetId and pre-computed text.
//
// The resulting internal nodes are rendered by handlers/ref.js.
//
// NOTE: Only colon-ids (ids containing ':') are indexed by the registry.
// A <ref> targeting an id without ':' will always produce __ref-error.
// Authors must use labeled elements (e.g., <$$ #eqn:newton | ...>) to create
// referenceable targets.
//
// Reference text is made here and nowhere else (computeRefText): the word from
// the id prefix and the DEFAULT_PREFIXES dictionary, then the number. Example:
// #eqn:newton → "equation 1". Config key ref-prefix-{prefix} overrides the word
// (e.g., ref-prefix-eqn="Eq."). The `format` kwarg (#540) chooses what is
// printed: `number` prints the number alone ("Equation <ref @eqn:x format=number>"
// reads "Equation 1"). processRef checks the value against ref.md's declared
// values and warns on any other (ref:invalid-format, the default text).
//
// When the entry.number is null (target registered but unnumbered), the
// title (a section or book part) or the label-tail of the id is used as link
// text: #eqn:energy → "energy". `format` does not change that; format=number
// on such a target warns (ref:no-number).

import { VOCABULARY } from '@enscribejs/ehtml';
import { makeInternalMarker } from '../../core/tag.js';
import { ensureRegistry } from '../../core/registry.js';
import { walkReplace } from '../../core/walkers/walk-replace.js';
import { parseColonId } from '../../core/colon-id.js';
import { ENSCRIBE_CONFIG } from '../../core/file-data-keys.js';
import { formatScopedNumber } from '../lib/scoped-number.js';

/**
 * Built-in prefix → display-word dictionary.
 * The colon-prefix of the target id (e.g., "eqn" from "eqn:newton") selects
 * the word. Config key ref-prefix-{prefix} overrides these per-document.
 */
const DEFAULT_PREFIXES = {
  eqn:  'equation',
  fig:  'figure',
  note: 'note',
  tab:  'table',
  sec:  'section',
  code: 'listing',   // G4: code-block sigil registration (PG-6)
  thm:  'theorem',
  lem:  'lemma',
  cor:  'corollary',     // Phase 3 slice 3a (2026-05-28)
  prop: 'proposition',   // Phase 3 slice 3a (2026-05-28)
  def:  'definition',
  ex:   'example',
  rem:  'remark',        // #374: a numbered remark's xref shows "remark N", not a bare number
  prf:  'proof',         // #374: a numbered proof's xref shows "proof N", not a bare number
  box:  'box',           // #31: numbered <aside> own counter (in-text "box 1"; caption label "Box 1.")
  mp:   'minipage',      // #115: numbered <minipage> own counter (in-text "minipage 1"; caption label "Minipage 1.")
  // #57 Layer 2: book-part headings (registered + numbered when section
  // numbering is on). chapter → arabic, appendix → alphabetic ("A"); a ref to
  // either renders the word + enumerator ("chapter 1", "appendix A").
  chapter: 'chapter',
  app:     'appendix',
  part:    'part',
};

/**
 * What each `format` value prints for a numbered target, given the prefix word
 * (null when the prefix has none) and the number string. `default` is the text
 * a <ref> has always printed; `number` is its no-word branch, taken on purpose.
 * A Map, so a value such as "toString" is a clean miss.
 */
const FORMAT_TEXT = new Map([
  ['default', (word, numberStr) => (word ? `${word} ${numberStr}` : numberStr)],
  ['number',  (word, numberStr) => numberStr],
]);

// #540: the accepted values are ref.md's declared `format` values, read from the
// vocabulary and not typed again here. Load-time EQUALITY with FORMAT_TEXT (the
// section-kinds.js pattern): a value declared in ref.md and not built here, or
// built here and not declared, throws at load instead of passing silently at
// render. The reserved values (name, full, label-only, #558) are declared in
// ref.md's body, not in its values, so they take the bad-value path.
const FORMAT_KWARG = VOCABULARY.ref?.enscribe_attributes?.kwargs?.format ?? {};
const FORMAT_VALUES = Object.freeze([...(FORMAT_KWARG.values ?? [])]);
const DEFAULT_FORMAT = FORMAT_KWARG.default;
{
  const equal = FORMAT_VALUES.length === FORMAT_TEXT.size && FORMAT_VALUES.every((v) => FORMAT_TEXT.has(v));
  if (!equal || !FORMAT_TEXT.has(DEFAULT_FORMAT)) {
    throw new Error(
      `ref-resolution (#540): ref.md declares format values {${FORMAT_VALUES.join(', ')}} (default ` +
      `${DEFAULT_FORMAT}); computeRefText gives a meaning to {${[...FORMAT_TEXT.keys()].join(', ')}} — drift.`,
    );
  }
}

/**
 * Compute the display text for a resolved cross-reference.
 *
 * Cases:
 *   1. entry.number !== null, known prefix  →  "equation 3"  (or config word)
 *   2. entry.number !== null, unknown prefix → "3"            (just number)
 *   3. entry.number !== null, format=number  → "3"            (just number, whatever the prefix)
 *   4. entry.number === null                 →  "energy"      (title, else label-tail; any format)
 *
 * @param {string|null} format - an accepted `format` value (processRef has checked it), or null
 */
function computeRefText(id, entry, config, format) {
  const parsed = parseColonId(id);
  const prefix    = parsed ? parsed.prefix : null;
  const labelTail = parsed ? parsed.tail   : id;

  if (entry.number === null) {
    // Target exists but is unnumbered. A titled structural target — a section or book-part whose
    // heading numbering is off (#246/core: numbering is opt-in) — shows its TITLE ("see Methods");
    // everything else falls back to the label-tail (an author-unnumbered float labelled "energy",
    // a code block). The title is stored on the registry entry by numbering.js's section/book-part
    // visitors; floats/code carry none, so their label-tail behaviour is unchanged.
    return entry.data?.title || labelTail;
  }

  const prefixWord =
    (prefix && config?.get(`ref-prefix-${prefix}`)) ||
    (prefix && DEFAULT_PREFIXES[prefix]) ||
    null;

  // Phase 4 slice 4a (2026-05-29): chapter-prefix path rendering. When
  // the target entry's data.scope is present (set by the numbering
  // plugin's scope-tracking visitor for book documents in 'chapter' /
  // 'section' scope), prefix the number with "C." or "C.S." per the
  // resolved scope. Articles (or any document without scope data on
  // the entry) render without a prefix path — current behavior.
  //
  // Phase 4 bug-fix arc, slice B (2026-05-29): the prefix derivation
  // moved verbatim into the shared `formatScopedNumber` helper so the
  // caption / label render path can apply the *same* format (RQ-BOOK-M4).
  // entry.number is non-null here (guarded above), so the helper always
  // returns a string. This is a no-op extraction — output is unchanged.
  const numberStr = formatScopedNumber(entry.number, entry.data?.scope);

  return FORMAT_TEXT.get(format ?? DEFAULT_FORMAT)(prefixWord, numberStr);
}

function makeRefMarker(targetId, entry, config, srcNode, format) {
  return makeInternalMarker('__ref-marker', {
    kwargs: {
      targetId,
      text: computeRefText(targetId, entry, config, format),
      // Author kwargs flow through to data-attributes on the rendered anchor
      // (handled by handlers/ref.js's refMarkerHandler), for styling and
      // scripting. `type` never changes the text. `format` is the CHECKED
      // value: a value processRef did not accept is null here, so the page
      // carries no data-ref-format for it (the authored node keeps the kwarg,
      // so the serializers still write the author's source back).
      refType: srcNode?.kwargs?.type ?? null,
      refFormat: format,
      // Boolean flag controls (defaults established by the renderer).
      // `link` (default true): emit <a> anchor; -link emits a hrefless <ref> instead.
      // `preview` (default true): hover preview attaches to the rendered
      // anchor; -preview adds data-no-preview="true" so hover-preview.js
      // skips attaching tippy.
      // Both default to true when the flag is absent. We pass them through
      // as explicit booleans so the handler can distinguish "absent"
      // (default) from "explicit -flag" (suppress).
      linkFlag: srcNode?.booleans?.link ?? true,
      previewFlag: srcNode?.booleans?.preview ?? true,
    },
  });
}

function makeRefError(targetId) {
  return makeInternalMarker('__ref-error', {
    kwargs: { targetId: targetId ?? '(none)' },
  });
}

/**
 * Unified plugin. Replaces <ref> nodes with resolved markers or error nodes.
 *
 * @returns {(tree: import('mdast').Root, file: import('vfile').VFile) => void}
 */
export function enscribeRefResolution() {
  return (tree, file) => {
    const registry = ensureRegistry(file);
    const config = file?.data?.[ENSCRIBE_CONFIG];

    // #540 / #401 warned default: an accepted `format` value is returned as is; any other
    // value (a typo, a reserved name) gets one warning that names the kwarg, the value and the
    // accepted values, and null, so the default text applies — mirroring cite's style= check.
    function checkedFormat(node) {
      const raw = node.kwargs?.format;
      if (raw == null) return null;
      const value = String(raw);
      if (FORMAT_TEXT.has(value)) return value;
      file?.message?.(
        `ref-resolution: format="${value}" is not a reference format — expected ${FORMAT_VALUES.join(', ')}; the default applies`,
        node, 'ref:invalid-format');
      return null;
    }

    function processRef(node) {
      const format = checkedFormat(node);
      const targetId = node.atRefs?.[0] ?? node.kwargs?.target ?? null;

      if (!targetId) {
        // #427: name the rule (ref:no-id) so the summary buckets it by rule, not the fallback
        // `message` class — mirroring cite-resolution's cite:invalid-style / cite:narrative-group.
        file?.message?.('Reference has no id', node, 'ref:no-id');
        return [makeRefError(null)];
      }

      const entry = registry.findByLabel(targetId);
      if (!entry) {
        file?.message?.(`Reference target not found: ${targetId}`, node, 'ref:target-not-found');
        return [makeRefError(targetId)];
      }

      const marker = makeRefMarker(targetId, entry, config, node, format);
      if (format === 'number' && entry.number === null) {
        // The author asked for a number and the target has none: it prints what <ref> prints
        // without a format (its title or label tail). A working link, so no flag in the page.
        file?.message?.(
          `ref-resolution: <ref @${targetId} format=number> — ${targetId} has no number, so the reference prints "${marker.kwargs.text}"`,
          node, 'ref:no-number');
      }
      return [marker];
    }

    walkReplace(tree.children, 'ref', processRef);
  };
}

