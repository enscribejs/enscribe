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
import { enscribeParser } from '../../parser/index.js';
import { NAV_ITEM_TAGNAMES, BODY_ENCLOSING_BOOK_PARTS } from './section-kinds.js';
import { DIRECTIVES, isDirective } from '../../core/directives.js';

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

/** Every name an entry is written with: its own, and each of its shorthands' (`<align>` is `<math align>`). */
const namesOf = ([tagname, spec]) => [tagname, ...(spec?.shorthand_expansions ?? []).map((entry) => entry.shorthand)];

/**
 * Tagnames whose content model is tight/loose: `content.shape.contains` holds both `inline` and `block` (a list's
 * item, `li`). Derived like FLOW_TAGNAMES, never listed; showsParagraphBare reads it.
 *
 * @type {Set<string>}
 */
export const TIGHT_LOOSE_TAGNAMES = new Set(
  Object.entries(VOCABULARY)
    .filter(([, spec]) => {
      const contains = spec?.content?.shape?.contains;
      return Array.isArray(contains) && contains.includes('block') && contains.includes('inline');
    })
    .map(([tagname]) => tagname),
);

/**
 * Tagnames that sit in a line of text — every entry that declares `source_position: inline`
 * (notes/specs/shape-tokens.md, "Where an element sits"). The one reading of that field (#483):
 * the parser is handed this set and never makes such a tag a whole-line block, so a line that
 * holds only one is a paragraph (shorthand-syntax.md, "A tag that sits in a line of text"); the
 * serializer counts such a tag as phrasing when it chooses pipe content or the long form
 * (lift-lower-round-trip.md, "Pipe content or the long form"). Derived, never listed: a tag joins
 * it by declaring the field. Shorthand aliases share their target's spec object, and an entry's shorthands
 * (`shorthand_expansions`) are its spellings: `<align>` sits in a line as `<math align>` does (#482).
 *
 * @type {ReadonlySet<string>}
 */
export const INLINE_TAGNAMES = new Set(
  Object.entries(VOCABULARY)
    .filter(([, spec]) => spec?.source_position === 'inline')
    .flatMap(namesOf),
);

/**
 * Tagnames that show as a block wherever they stand — every entry that declares `shows_as: block`
 * (notes/specs/shape-tokens.md, "How an element shows"): a display sits in a line of text and shows as a
 * block. Derived, never listed: a tag joins it by declaring the field, and an entry's shorthands with it. Two rules
 * read it, and neither names a tag: tagsShownBare (asked by the page, the writer of lift and lower, and the exports)
 * and the stylesheet's rule for a document written in HTML (scripts/gen-compartment-rules.mjs).
 *
 * @type {ReadonlySet<string>}
 */
export const BLOCK_SHOWING_TAGNAMES = new Set(
  Object.entries(VOCABULARY)
    .filter(([, spec]) => spec?.shows_as === 'block')
    .flatMap(namesOf),
);


/**
 * The attributes that are content, by tagname: `[attribute, child]` pairs, each an attribute whose entry declares
 * `role: content` and the child it is (`lifts_to_child`): a caption, a title, a name (notes/specs/recursive-content-spec.md,
 * "Attributes that are content"; #515, #850). Derived, never listed: an element joins by declaring it. Shorthand aliases
 * share their target's spec object; a tag the gate rewrites to its host (`<csv>` → `<table>`) is resolved by the gate's
 * own table (normalize-to-canonical.js, contentAttributesOf).
 *
 * @type {ReadonlyMap<string, ReadonlyArray<[string, string]>>}
 */
export const CONTENT_ATTRIBUTES = new Map(
  Object.entries(VOCABULARY)
    .map(([tagname, spec]) => [tagname, Object.entries(spec?.enscribe_attributes?.kwargs ?? {})
      .filter(([, def]) => def?.role === 'content' && typeof def.lifts_to_child === 'string')
      .map(([attribute, def]) => [attribute, def.lifts_to_child])])
    .filter(([, pairs]) => pairs.length > 0),
);

/**
 * The parser's registers (`enscribeParser`, parser/index.js), handed the language's facts: the one
 * function every parser the interpreter assembles goes through (#483) — the outer processor, the
 * recovery and lift processors (interpreter/index.js), the inner (recursive-content) processor
 * (lib/tag-words.js), the cell's own top-level reader (lib/parse-inline.js) and the strict modes'
 * processor (lib/strict-mode.js).
 * test/parser-assembly.test.js holds each site to it. The fact handed in is INLINE_TAGNAMES, so a
 * line that holds only a tag which sits in a line of text is a paragraph in every processor alike.
 * Exported from the package root, so a caller who parses without rendering reads as the
 * interpreter reads.
 *
 * @param {{ markdown?: boolean, sigils?: boolean }} [options] forwarded to enscribeParser.
 * @returns {import('unified').Preset}
 */
export function languageParser(options = {}) {
  return enscribeParser({ ...options, inlineTags: INLINE_TAGNAMES, places: READER_PLACES });
}

// ─── What each place reads (the reader's states) ─────────────────────────────────────────────
//
// shorthand-syntax.md, "What each place reads"; shape-tokens.md, "Where an element sits", "What a holder names", "Words
// that are not read", "Tags a tag may never hold". The parser is handed these facts, as it is handed the tags that sit in
// a line, and the rule that reads them is the parser's (parser/reader-states.js). Each is derived from the entries; none
// is a list kept here.

const SHAPE_KINDS = new Set(['inline', 'block', 'section', 'opaque']);

/** Each name the vocabulary holds, with the entry it spells: its own, an alias's, each of its shorthands'. */
const ENTRY_OF = (() => {
  const byName = new Map();
  for (const [name, spec] of Object.entries(VOCABULARY)) {
    const own = spec._sourceFile.replace(/\.md$/, '');
    byName.set(name, own);
    for (const { shorthand } of spec.shorthand_expansions ?? []) if (!byName.has(shorthand)) byName.set(shorthand, own);
  }
  return byName;
})();

/**
 * The tags an entry names: its child elements, the names its `contains` gives beside the kinds, its attributes' children;
 * and, for a book's part, what each of its kinds that holds its body as an element of its own names
 * (BODY_ENCLOSING_BOOK_PARTS: a `<book-part type=glossary>`, as `lift` writes a book's glossary, holds a glossary's
 * entries). Another tag's `type` names no element it is (a `<table type=data>` is no `<data>`).
 */
function partsNamedBy(spec) {
  const out = ownPartsNamedBy(spec);
  for (const kind of spec?.enscribe_attributes?.kwargs?.type?.values ?? []) {
    if (BODY_ENCLOSING_BOOK_PARTS.has(kind)) for (const part of ownPartsNamedBy(VOCABULARY[kind])) out.add(part);
  }
  return out;
}

/** The tags an entry names itself: its child elements, its `contains` names, its attributes' children. */
function ownPartsNamedBy(spec) {
  const out = new Set();
  const shape = spec?.content?.shape;
  for (const part of Array.isArray(shape) ? shape : [shape ?? {}]) {
    if (part?.element) out.add(part.element);
    for (const c of part?.contains ?? []) if (!SHAPE_KINDS.has(c)) out.add(c);
  }
  for (const def of Object.values(spec?.enscribe_attributes?.kwargs ?? {})) if (def?.lifts_to_child) out.add(def.lifts_to_child);
  return out;
}

/** The sections of every depth and a book's part: the outline's ladder. */
const OUTLINE_LADDER = new Set(NAV_ITEM_TAGNAMES);

/**
 * Where a tag may stand, by what its entry records: its own `source_position` (and `shows_as`; `none`, in no place, for a
 * tag Enscribe makes), else a section on the outline ladder; else null. The vocabulary records no kind yet for a tag with neither (a box, a figure, `<code>`, a
 * list, #597; `<code>` also renders a listing from `src=`, so it is not placed in a line, #483): no state refuses it by
 * its kind, and it is read in any tag's words, as `tagKind` gives the content-model check no kind for it.
 */
function placeOf(tag) {
  const spec = VOCABULARY[tag];
  if (spec?.source_position === 'top' || spec?.source_position === 'named' || spec?.source_position === 'none') return spec.source_position;
  if (spec?.source_position === 'inline') return spec.shows_as === 'block' ? 'block' : 'inline';
  return OUTLINE_LADDER.has(tag) ? 'section' : null;
}

/**
 * The regions a document is built of, the markers of its outline (a section, a book's part, and each kind of a book's
 * part that is an element of its own, a glossary: their words follow the marker at the top of the file) and its stores,
 * whose parts the top of a file recognizes (a `<meta>`'s fields, an `<author>` written after a chapter's tag, a glossary's
 * entries, a `<data>`'s library; not a part a marker names once, NAMED_AT_TOP).
 */
/** Each kind of a book's part that is an element of its own (a glossary). */
const BOOK_PART_ELEMENTS = (VOCABULARY['book-part']?.enscribe_attributes?.kwargs?.type?.values ?? []).filter((kind) => VOCABULARY[kind]?._sourceFile === `${kind}.md`);
const REGIONS = [
  ...Object.entries(VOCABULARY).filter(([name, spec]) => spec._sourceFile === `${name}.md` && ['structural-regions', 'document-containers', 'sections', 'storage-hosts'].includes(spec.category)).map(([name]) => name),
  ...BOOK_PART_ELEMENTS,
];

/** Whether a part is allowed once in its place, as the tag its entry counts it as (`counts_as`: a <book-part-title> is a
 *  <title>). */
const namedOnce = (part) => {
  const entry = ENTRY_OF.get(part) ?? part;
  return VOCABULARY[VOCABULARY[entry]?.counts_as ?? entry]?.occurs === 'once';
};

/** Whether a tag is a part of a document's outline, whose words follow it at the top of a file: a section, a book's part,
 *  a glossary. */
const dividesTheOutline = (tag) => placeOf(tag) === 'section' || BOOK_PART_ELEMENTS.includes(tag);

/** What a tag's words become, where they become a document of their own: a minipage's sealed sub-document, a website's
 *  menu's pages (`shape-tokens.md`, "Words that are a document of their own"). */
const WORDS_A_DOCUMENT = new Set(['sealed-subdocument', 'pages']);

/** For each tag placed `named`, the entries that name it (what a holder names). */
const HELD_BY = (() => {
  const by = new Map();
  for (const [name, spec] of Object.entries(VOCABULARY)) {
    if (spec._sourceFile !== `${name}.md`) continue;
    for (const part of partsNamedBy(spec)) {
      const own = ENTRY_OF.get(part);
      if (own && own !== name) by.set(own, [...new Set([...(by.get(own) ?? []), name])]);
    }
  }
  return by;
})();

/**
 * The parts the top of a file reads (shorthand-syntax.md, "What each place reads"): the regions of a document, the markers
 * of its outline and its stores, and what each names, but a part allowed once that a marker names, as itself or as the
 * tag it counts as (a `<title>`, a `<subtitle>`, a `<book-part-title>`): that is the marker's title block's, written in
 * its own `<meta>` (title.md, "A title is written in one place"; reply 107 to session 42, question 3), so after the
 * marker's tag at the top it is not read. In a marker's own
 * words, written closed around them, the marker names it, and it is read there (#621).
 */
const NAMED_AT_TOP = new Set([...REGIONS, ...REGIONS.flatMap((region) => [...partsNamedBy(VOCABULARY[region])]
  .filter((part) => !(dividesTheOutline(region) && namedOnce(part))))]);

/** The vocabulary's facts the reader's states read (parser/reader-states.js, ReaderPlaces), and each authoring
 *  directive's place from its table (core/directives.js; shorthand-syntax.md, "Authoring directives"): a directive is
 *  no vocabulary entry, and holds nothing, names nothing and excludes nothing. */
export const READER_PLACES = Object.freeze({
  entry: (name) => ENTRY_OF.get(name) ?? (isDirective(name) ? name : null),
  place: (tag) => (isDirective(tag) ? DIRECTIVES[tag].place : placeOf(tag)),
  names: (holder) => partsNamedBy(VOCABULARY[holder]),
  holds: (holder) => allowedKinds(holder),
  excludes: (holder) => new Set(VOCABULARY[holder]?.content?.excludes ?? []),
  heldBy: (tag) => HELD_BY.get(tag) ?? [],
  ownDocument: (holder) => WORDS_A_DOCUMENT.has(VOCABULARY[holder]?.content?.becomes),
  namedAtTop: NAMED_AT_TOP,
  holdsWordsOnly: (holder) => { const kinds = allowedKinds(holder); return kinds !== null && !kinds.has('block'); },
  takesLabel: (tag) => Boolean(VOCABULARY[tag]?.id_prefix),
  once: (tag) => VOCABULARY[tag]?.occurs === 'once',
  countsAs: (tag) => VOCABULARY[tag]?.counts_as ?? tag,
  writtenAs: (tag) => VOCABULARY[tag]?.written_as ?? null,
  divides: (tag) => dividesTheOutline(tag),
  holdsPages: (holder) => VOCABULARY[holder]?.content?.becomes === 'pages',
  takesOnly: (holder) => takesOnly(holder),
});

/**
 * The tags a tag takes from its text, for a tag that is not shown and whose text no format's reader reads (`shown:
 * not-shown`, a `body` that is not `embedded`): a `<config>` takes none, a `<data>` the stores its entry names. The
 * reader keeps the rest of such a tag's text as typed, and the page shows it where the tag stands (principles.md, "Text
 * a tag does not read is shown as typed"; #1135). Null for every other tag: its text is its content.
 * @param {string} holder - an entry's name
 * @returns {Set<string>|null}
 */
function takesOnly(holder) {
  const spec = VOCABULARY[holder];
  if (spec?.shown !== 'not-shown' || spec.body === 'embedded') return null;
  return partsNamedBy(spec);
}

// ─── The content-model check (#571, #590) ────────────────────────────────────────────────────
//
// notes/specs/shape-tokens.md §"What a tag may hold is checked". Two facts read here, both from
// the vocabulary: what a tag may HOLD (its own `content.shape.contains`, when that is a list of the
// three kinds), and what kind a tag IS — which the vocabulary does not record yet beyond the
// outline ladder.

const KINDS = new Set(['inline', 'block', 'section']);

/**
 * The kinds a tag may hold: the kinds its own entry's `content.shape.contains` lists, or null when it lists none (a list
 * of child elements, `opaque`, or nothing): such a tag is not checked (#598). The elements a list names beside the kinds
 * are the holder's own parts (`<list>`'s `[block, li]`; shape-tokens.md, "What a holder names"), not kinds. A tag that may
 * hold blocks may also hold inline content standing alone — that is its paragraph.
 *
 * @param {string} tagname
 * @returns {Set<string>|null}
 */
export function allowedKinds(tagname) {
  const contains = VOCABULARY[tagname]?.content?.shape?.contains;
  const kinds = Array.isArray(contains) ? contains.filter((t) => KINDS.has(t)) : [];
  if (kinds.length === 0) return null;
  const allowed = new Set(kinds);
  if (allowed.has('block')) allowed.add('inline');
  return allowed;
}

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
  if (OUTLINE_LADDER.has(tagname)) return 'section';
  // LIFESPAN: a list was Markdown's list until the gate made every list the `<list>` tag (#484), and the check counted
  // it a block, by Markdown's own answer; it still does. When each tag's kind comes from its entry (#597, #483), this
  // line goes.
  if (tagname === 'list') return 'block';
  return null;
}

// ─── When a paragraph is shown without its <p> ─────────────────────────────────────────────────
//
// Two rules, side by side, each the one statement of its case, and each asked wherever a paragraph is shown or
// written: a list's item shows its one paragraph of words bare (showsParagraphBare, asked of the item; #484), and a
// paragraph that holds nothing but tags that show as a block is shown as those tags (tagsShownBare, asked of the
// paragraph; #482). The second is a paragraph of no words, so the first does not count it.

/**
 * Whether a tag shows its one paragraph bare: its content model is tight/loose (TIGHT_LOOSE_TAGNAMES, a list's item)
 * and it holds exactly one paragraph of words, beside any other block it holds (notes/specs/shape-tokens.md, "The
 * tight/loose state, for a list's item"; #484). A paragraph shown as its tags (a display alone, tagsShownBare) holds no
 * words, and is not counted: it shows as a block (#482). The tree keeps the paragraph, as the author wrote it; the page (handlers/list.js)
 * and the Pandoc export ask this one function, and nothing reads blank lines or Markdown's `spread`.
 *
 * @param {object} node - a tag
 * @returns {boolean}
 */
export function showsParagraphBare(node) {
  if (!TIGHT_LOOSE_TAGNAMES.has(node?.tagname)) return false;
  return (Array.isArray(node.content) ? node.content : []).filter((child) => child?.type === 'paragraph' && !tagsShownBare(child)).length === 1;
}

/** Space between the tags of a paragraph: blank words, or a line break. */
const isSpaceBetween = (node) => (node?.type === 'text' && node.value.trim() === '') || node?.type === 'break';

/**
 * The tags a paragraph is shown as, when it is shown without its `<p>`: it holds nothing but tags that show as a block
 * (one or more, with spaces or line breaks between), so a display between two blank lines shows as a display, and two
 * displays on lines one under the other as two displays (shape-tokens.md, "How an element shows"). Otherwise null. A
 * paragraph shown as another element (a heading of depth 4 to 6, `data.hName`) is never shown bare. The one statement
 * of the rule: the page, the writer of lift and lower, and the exports ask it.
 *
 * @param {object} node - an mdast node
 * @returns {object[]|null}
 */
export function tagsShownBare(node) {
  if (node?.type !== 'paragraph' || node.data?.hName) return null;
  const held = (node.children ?? []).filter((child) => !isSpaceBetween(child));
  return held.length > 0 && held.every((child) => child?.type === 'enscribeTag' && BLOCK_SHOWING_TAGNAMES.has(child.tagname))
    ? held : null;
}

/** Whether a paragraph is shown without its `<p>` (tagsShownBare). */
export const paragraphShowsBare = (node) => tagsShownBare(node) !== null;
