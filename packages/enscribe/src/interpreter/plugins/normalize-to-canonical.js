// The normalize-to-canonical gate.
//
// This module is the single early pipeline stage that coerces every
// authored form to its canonical eHTML shape. By design a later stage meets
// only canonical nodes; a Markdown form that still reaches one as its own node
// is a gap here, closed here (notes/specs/idioms.md names the open ones).
//
// A NEW AUTHORED FORM IS A NEW RULE HERE — never a new sniff in a
// downstream plugin. See DESIGN.md §"Lift and lower" and §"The single
// gate" for the three-level / two-mechanism / single-gate architecture.
//
// One rule parses: the tagged Markdown table's (`<table md>`), which reads the tag's rows with
// the document's inner parser, handed to the gate as its `processor` option. Every other rule
// rewrites nodes the two parsers already produced.
//
// Pipeline position: between remarkRecursiveContent (step 1) and
// enscribeConfigDiscovery (step 2). Earliest position where both parsers
// (the enscribe Peggy parser AND the remark markdown lexer, including
// remark-math and remark-gfm) have produced nodes, and earliest position
// before any structural plugin runs.
//
// The rules below are organized into ordered groups, applied as a single
// dispatch by node type / tagname:
//
//   Existing — Delegated-parser nodes (the original "normalize-markdown"
//     job): inlineMath / math (remark-math) and table (remark-gfm).
//
//   Group A — Sigil tagname rewrite (the tagname↔sigil cipher, lift
//     direction): an enscribeTag whose tagname is a sigil token
//     ('#'/'##'/'###'/'$'/'$$'/'`'/'```') has its tagname rewritten to the
//     canonical eHTML vocabulary name (section/sub-section/.../inline-math/
//     display-math/inline-code/code-block). Uniformly across section sigils
//     and math/code sigils. After group A, no downstream node carries a
//     sigil tagname.
//
//   Group B — Bare markdown heading → section. mdast `heading` of depth
//     1/2/3 becomes a canonical section / sub-section / sub-sub-section
//     enscribeTag. Depths 4/5/6 pass through as literal HTML <hN> elements
//     (a named, narrow exception to eHTML's otherwise-closed vocabulary;
//     see DESIGN.md §"The <h4>–<h6> exception") with an informative
//     diagnostic.
//
//   Group C — Recursive inline lift of the mdast inline forms. The table
//     above the Group C rules ("Group C helper: inline lift table") says, once,
//     which are lifted to a canonical eHTML element, which are spliced back as
//     their own literal text, and which pass through.
//
// Dispatch is first-match. The TERMINAL rules are mutually exclusive by node
// type and tagname, but the cipher/alias rules (sigil rewrite, figure→fig,
// shorthand expansion) only SUBSTITUTE the tagname and the node is re-dispatched
// (#448), so an alias rule must precede any terminal rule it feeds — e.g. the
// figure→fig and shorthand rules sit ahead of the frameable caption lift so a
// `<figure caption=…>` / `<csv caption=…>` aliases first, then lifts. The order
// above is otherwise the deliberate reading order: delegated-parser nodes first
// (the historical job), then the lift-direction cipher (group A), then mdast
// lift rules (groups B/C).

import { kindWritten } from '../lib/classify-doc-type.js';
import { pictureWidth } from '../lib/picture-width.js';
import { getContentHandler } from '../../core/dsl-registry.js';
import { makeTag, makeOpaqueTag, isEnscribeTag } from '../../core/tag.js';
import { ENSCRIBE_DOC_TYPE } from '../../core/file-data-keys.js';
import { walkNormalize } from '../../core/walkers/walk-normalize.js';
import { discover } from '../../core/walkers/discover.js';
import { SIGIL_TO_TAGNAME, TAGNAME_TO_SIGIL, isSigilTagname } from '../../core/tagname-sigil-map.js';
import { textOfLines } from '../../core/code-block-text.js';
import {
  STRUCTURED_ELEMENTS,
  isStructuredElement,
  getStructuredSpec,
} from '../../core/structured-elements.js';
import {
  isFrameable,
} from '../../core/frameable-elements.js';
import {
  CONFIG_KWARGS, GONE_CONFIG_KEYS, isConfigKwarg, isBooleanConfigKwarg, isReservedConfigKwarg,
} from '../lib/apparatus-allowlists.js';
import { createShorthandRegistry } from '../lib/shorthand-expansions.js';
import { CONTENT_ATTRIBUTES } from '../lib/content-model.js';
import { isComment } from '../lib/back-matter.js';
import { hostAcceptsLanguage, HOST_ACCEPT_SETS } from '../lib/host-accept-sets.js';
import { DEFAULT_MATH_ENVIRONMENT, MATH_ENVIRONMENT_TAGS, starredMathEnvironment } from '../../core/math-environments.js';
import { isMarkdownTableFormat, MARKDOWN_TABLE_FORMAT, MARKDOWN_TABLE_SRC } from '../handlers/table.js';
import { readMarkdownCells } from '../lib/markdown-cells.js';
import { readBoolKwarg } from '../lib/bool-kwarg.js';
import { tipText, sayTipOnce } from '../../core/markdown-forms.js';
import { sayMarkdownTips } from '../lib/markdown-finder.js';
import { sayWarnings } from './recover-unclosed-tags.js';
import { wholeWithoutCloser } from '../../core/opener-shows.js';
import { NO_CLOSING_TAG } from '../../parser/from-markdown.js';
import { typedWords, wordsNotReadSentence, WORDS_NOT_READ_RULE } from '../../core/words-not-read.js';
import { defaultEnscribeTagAttrs } from '../lib/default-tag-attrs.js';
import { SECTION_TAGNAMES, TITLE_TAGNAME_MAP, ownContentIsTitle, ownContentParts, isMetadataLine, enclosesItsBody } from '../lib/section-kinds.js';
import { tagnamesInCategory } from '../lib/vocab-categories.js';
import { rowLengthFlags } from '../lib/table-rows.js';
import { VOCABULARY } from '@enscribejs/ehtml';
import { listKindWords, isListKindWord } from '../../core/list-kind.js';
import { placeIn } from '../../core/content-places.js';
import { aOrAn } from '../../core/a-or-an.js';
import { checkNotePlace } from '../lib/note-place.js';
import { retiredSpellingsInOneForm, hasRetiredName, childrenReadFromSettings } from '../lib/retired-spellings.js';

// F1/F14: "is this node a <config>?" derives from the vocab `category`, not a hand-coded
// tagname check — the one place category is read is lib/vocab-categories.js. Parity today:
// the `configuration` category is exactly {config}, so this is byte-identical to the former
// `tagname === 'config'` side-checks (the audit's "finding zero").
const CONFIGURATION_TAGS = tagnamesInCategory('configuration');

// Phase 4 slice 4a (2026-05-29): book-part shorthand tagnames that
// expand at the gate to `<book-part book-part-type="...">`. The set is
// read from `book-part.md`'s `shorthand_expansions` block, the one list of a
// book part's kinds and their names (ehtml-spelling.md, "A book's parts"; the
// vocabulary's test holds it to the kinds). The build-time vocab generator
// skips these (each expansion gives a setting, `kwargs: { type: … }`, which an
// alias cannot carry) so the expansion has to happen at the gate.
//
// Exported (Slice B / #190): the multi-file assembler resolves a `src` on any
// of these tags (a book master's `<chapter src>`, `<preface src>`, …) exactly as
// it resolves `<section src>`, so it keys off THIS list — one authority, no drift.
export const BOOK_PART_SHORTHANDS = new Set(
  (VOCABULARY['book-part']?.shorthand_expansions ?? [])
    .filter(({ shorthand, expands_to: to }) => to.tagname === 'book-part' && to.kwargs?.type === shorthand)
    .map((entry) => entry.shorthand),
);

// Book context is a book's: a part kept in its own file says no kind (meta.md; Ariel, 1 January 2027, X9), so it is
// read in its book's context, where it is placed. The document class is resolved once upstream (enscribeDocTypeResolve
// → file.data[ENSCRIBE_DOC_TYPE]), so this no longer re-reads <meta type> from the tree.
export function isBookDocType(docType) {
  return docType === 'book';
}

// ─── Shared shorthand-expansion registry (#22 slices 2–3) ───────────────────
//
// The gate's tagname rewrites lift into one shared map (the comment on the
// figure→fig group foresaw this when "a second alias family lands").
//
// Reserved names (#22 slice 3): a shorthand may not shadow a host name or a
// core-vocabulary name — host and core-vocabulary names stay first-class. The
// reservation is enforced only for UNCONDITIONAL shorthands; conditional ones
// are exempt (their condition is the deliberate disambiguation — the book-part
// `<glossary>` case). HOST_NAMES are the extra names reserved against shorthand
// shadowing beyond the vocab keys — the format-word hosts (diagram/table/library/data)
// plus core names (fig/math/code) a shorthand must not shadow; the rest of the
// reserved set is the generated vocabulary.
// Exported for the test of the vocabulary's tag fields (test/tag-fields.test.js), which holds it to them.
export const HOST_NAMES = new Set(['diagram', 'table', 'library', 'data', 'fig', 'display-math', 'code']);
const RESERVED_NAMES = new Set([...Object.keys(VOCABULARY), ...HOST_NAMES]);

// Authoring-alias tagname rewrites, applied at the gate (Group A1.5 below) with #448
// re-dispatch: an authored alias flips to its canonical eHTML name BEFORE any tagname-keyed
// lookup (NUMBERED_TAGNAMES, handler dispatch, JATS export, lift) runs, so the whole pipeline
// sees ONE name. Each alias also has a vocab-level `shorthand_expansions` entry (defensive, for a
// gate bypass). `math → display-math` (#466): the canonical element CANNOT be named `math` — that
// is the reserved MathML tag, so any HTML parser flips into MathML foreign-content mode at it and
// ejects the KaTeX HTML inside, and eHTML is HTML-parseable by design (so the archival name moves
// too, not just the render wrapper). `figure → fig` is the frameable alias (DESIGN.md §Frameable
// elements). Explicit table, not a generic mechanism — a third family adds one row.
const TAGNAME_ALIASES = new Map([
  ['figure', 'fig'],
  ['math', 'display-math'],
]);
// The gate's shorthands are Enscribe's own, registered below as this module loads, before any document is read, so there
// is no run to say a clobber or a reserved name to: either is a fault in this table, and it stops the load, as the other
// checks of the code's own tables at load do (apparatus-allowlists.js, frameable.js, classify-doc-type.js). The
// registry's later-wins+warn policy (format-words.md) is for a shorthand registered with a run's record to say it to.
const shorthandRegistry = createShorthandRegistry({
  reservedNames: RESERVED_NAMES,
  warn: (words) => { throw new Error(`normalize-to-canonical: a built-in shorthand is registered wrongly, so the gate does not load: ${words}`); },
});

// Book-part family (slice 2): each book-part shorthand rewrites to
// `<book-part type="<name>">`, gated on book context so `<glossary>`
// keeps its standalone vocab meaning in articles (conditional → exempt from the
// reservation policy).
//
// #100 exception: `appendix` is valid in BOTH book and article context. It has
// no standalone vocab meaning (no `appendix` element), so it is never ambiguous
// and expands unconditionally. The placement diverges downstream — book-
// structuring routes it to <book-back>, article-structuring to <article-back> —
// and the JATS exporter projects it to <book-part> (book) or <app> (article).
// `appendix` is not a reserved name, so unconditional registration is permitted.
/**
 * The name the gate gives a tag as its author wrote it: a sign's, an alias's or a shorthand's canonical name, else its
 * own (#815). The vocabulary is asked about that name, before the gate runs, where a tag is known or not
 * (source-constructs.md, "an unknown tag"); after it, the handler's lookup asks the same name.
 *
 * @param {string} tagname
 * @returns {string}
 */
export function canonicalTagname(tagname) {
  if (isSigilTagname(tagname)) return SIGIL_TO_TAGNAME[tagname];
  if (TAGNAME_ALIASES.has(tagname)) return TAGNAME_ALIASES.get(tagname);
  return shorthandRegistry.map.get(tagname)?.tagname ?? tagname;
}

/**
 * Whether a shorthand name expands in a document of this kind (`ctx.isBook`): a book part's kind expands only in a
 * book, except `appendix` (#100). The reader of a document written in HTML asks the same of a book part's short HTML
 * name (`<emd-chapter>`), so the two forms agree (ehtml-spelling.md, "A document").
 *
 * @param {string} shorthand - a shorthand name, such as `chapter`
 * @param {{ isBook: boolean }} [ctx] - the kind of document; with none, an article's
 * @returns {boolean}
 */
export function shorthandExpandsIn(shorthand, ctx) {
  // The gate's own rule (its shorthand group's predicate, below), asked of the name alone.
  return shorthandRegistry.matches({ tagname: shorthand }, ctx);
}

/**
 * The name the gate gives a tag as written, in a document of this kind (`ctx.isBook`): canonicalTagname's, except that
 * a shorthand that does not expand here (shorthandExpandsIn: a book part's kind outside a book) keeps its own name, as
 * the gate leaves it (#875). The editor's colours ask it, to say whether a tag is known (lib/known-tags.js).
 *
 * @param {string} tagname - as written
 * @param {{ isBook: boolean }} [ctx] - the kind of document; with none, an article's
 * @returns {string}
 */
export function canonicalTagnameIn(tagname, ctx) {
  if (shorthandRegistry.map.has(tagname) && !shorthandExpandsIn(tagname, ctx)) return tagname;
  return canonicalTagname(tagname);
}

shorthandRegistry.register('appendix', {
  tagname: 'book-part',
  kwargs: { type: 'appendix' },
});
for (const shorthand of BOOK_PART_SHORTHANDS) {
  if (shorthand === 'appendix') continue; // registered above (article-valid, #100)
  shorthandRegistry.register(shorthand, {
    tagname: 'book-part',
    kwargs: { type: shorthand },
    condition: (ctx) => ctx.isBook === true,
  });
}

// DSL diagram family (slice 3): the retired `<mermaid>` / `<abc>` tags are
// loadable shorthands of the `<diagram>` host — positional-injecting,
// unconditional expansions (`<mermaid>` → `<diagram mermaid>`). Their vocab
// entries were removed, so the shorthand names are no longer core-vocabulary
// names and the reservation policy admits them. Adding a diagram engine here is
// a one-line shorthand, not a vocabulary entry.
shorthandRegistry.register('mermaid', { tagname: 'diagram', positional: ['mermaid'] });
shorthandRegistry.register('abc', { tagname: 'diagram', positional: ['abc'] });

// DSL table family (slice 3): the retired `<csv>` / `<tsv>` tags are loadable
// shorthands of the `<table>` host (`<csv>` → `<table csv>`). The table host
// already accepts the csv/tsv formats (slice 2 accept-set) and both ride the one
// RFC-4180 parse path (#44). Their vocab entries were removed, so the names are
// no longer core-vocabulary names and the reservation policy admits them.
shorthandRegistry.register('csv', { tagname: 'table', positional: ['csv'] });
shorthandRegistry.register('tsv', { tagname: 'table', positional: ['tsv'] });

/**
 * Every tag name the gate reads as another tag, with what it reads it as: its aliases (`<figure>`, `<math>`) and its
 * shorthands (`<chapter>`, `<csv>`, `<align>`, …). The list of spellings (packages/ehtml/spellings.yaml) is checked
 * against it, so a short name added here without a row there fails that check (test/spellings.test.js).
 *
 * @returns {{ written: string, tagname: string, positional?: string[], kwargs?: object }[]}
 */
export function tagSpellings() {
  return [
    ...[...TAGNAME_ALIASES].map(([written, tagname]) => ({ written, tagname })),
    ...[...shorthandRegistry.map].map(([written, { tagname, positional, kwargs }]) => ({ written, tagname, positional, kwargs })),
  ];
}

/**
 * The attributes that are content for a tag, as `[attribute, child]` pairs (CONTENT_ATTRIBUTES, from the vocabulary): a
 * tag written under a name this gate later rewrites (`<csv>`, `<mermaid>`, `<figure>`) is read by its host's entry, since
 * the attributes are read before the gate runs (parser/recursive-content.js, "Attributes that are content").
 *
 * @param {string} tagname
 * @returns {ReadonlyArray<[string, string]>}
 */
export function contentAttributesOf(tagname) {
  return CONTENT_ATTRIBUTES.get(tagname)
    ?? CONTENT_ATTRIBUTES.get(TAGNAME_ALIASES.get(tagname))
    ?? CONTENT_ATTRIBUTES.get(shorthandRegistry.map.get(tagname)?.tagname)
    ?? [];
}

/**
 * The children a tag's text may open with, each read as the tag's content of that name: an exhibit's `<title>` and its
 * `<caption>`, in either order, and a statement's `<name>`, whatever the body, kept as written or content, in the short
 * form as in the long form (rule A, reply 40-132; Ariel: "Why would we have different machinery for captions under
 * different exhibits?"). An exhibit is a frameable element (core/frameable-elements.js): a figure, a table, a drawing, a
 * diagram, a frame, a box (`<aside>`, reply 40-137: "asides can have titles and captions and labels") and a minipage. A
 * statement is an entry of the category `theorem-family`. Asked by the tag's name as written, the gate's name for it
 * (canonicalTagname), since the reading runs before the gate: `<csv>` is a table, `<figure>` a `<fig>`. Handed to the
 * reading beside contentAttributesOf (parser/recursive-content.js names no tag), and asked by the writer, which writes
 * such a child back there where its setting is a retired spelling.
 *
 * @param {object} node
 * @returns {ReadonlyArray<string>} the children's names; none for any other tag
 */
export function leadingChildrenOf(node) {
  const name = canonicalTagname(node?.tagname);
  if (isFrameable(name)) return EXHIBIT_OPENING;
  if (VOCABULARY[name]?.category === 'theorem-family') return STATEMENT_OPENING;
  return NO_OPENING;
}
const EXHIBIT_OPENING = Object.freeze(['title', 'caption']);
const STATEMENT_OPENING = Object.freeze(['name']);
const NO_OPENING = Object.freeze([]);

// Math-environment family (#543): `<align>`, `<cases>`, `<matrix>`, `<eqnarray>` are loadable
// shorthands of display math, injecting the environment word (`<align>` → `<display-math align>`).
// DERIVED from the table of environment words (core/math-environments.js), which keeps these four
// and adds no other tag. Their vocab entries were removed, so the reservation policy admits them.
// The element page lists them as `shorthand_expansions`; that mirror is bound to the table here.
for (const tag of MATH_ENVIRONMENT_TAGS) {
  shorthandRegistry.register(tag, { tagname: 'display-math', positional: [tag] });
}
{
  const declared = (VOCABULARY['display-math']?.shorthand_expansions ?? [])
    .filter((e) => e.expands_to.positional)
    .map((e) => `${e.shorthand} → ${e.expands_to.tagname} ${e.expands_to.positional.join(' ')}`);
  const table = MATH_ENVIRONMENT_TAGS.map((tag) => `${tag} → display-math ${tag}`);
  if (declared.join('; ') !== table.join('; ')) {
    throw new Error(
      `normalize-to-canonical: display-math.md lists the shorthands [${declared.join('; ')}]; ` +
      `core/math-environments.js keeps [${table.join('; ')}]. Change both together.`,
    );
  }
}

// ─── Drift guards at module load ──────────────────────────────────────────────
// Confirm contentHandler values. These are authoritative in dsl-registry.js;
// if they change, these assertions catch the drift.
const _mathHandler = getContentHandler('$');
const _tableHandler = getContentHandler('table');
if (_mathHandler !== 'math') {
  throw new Error(
    `normalize-to-canonical: expected getContentHandler('$') === 'math', got '${_mathHandler}'`,
  );
}
if (_tableHandler !== 'table') {
  throw new Error(
    `normalize-to-canonical: expected getContentHandler('table') === 'table', got '${_tableHandler}'`,
  );
}

// ─── Markdown fence → the canonical code block (#480) ─────────────────────────
//
// A code block is ONE node in three spellings: a Markdown fence (``` or ~~~), the sign <``` … ```> and the
// long form <code-block>…</code-block>. All three leave the gate as the `code-block` node, as the bare and the
// tagged pipe table leave it as one table (below). A fence arrives with its text, read by the Markdown
// library, and is given the rest by the reader of the sign's opener:
//   text         the lines between the fences, each ending with a line break (textOfLines, core/code-block-text.js):
//                what the sign and the long form hold, their code beginning on the line after the opener.
//   attributes   its first line, read as the sign's opener is: the gate hands the document's inner parser the
//                sign spelled with that line (as it hands a tagged table's rows to the same parser) and takes
//                the fields the sign is read with (defaultEnscribeTagAttrs), its @ words among them. So an id,
//                classes and attributes on a fence mean what they mean on the sign, and words the page does not
//                show are kept.
// A first line that reader cannot read loses nothing: its first word alone is asked of the same reader, and
// gives the language where it is read; the code shows, and the run names the words not read. Every attribute
// the block holds is one the sign's reader gave, so the sign the writer writes reads back as the same block. Indented code is the same node to the
// Markdown library, so it is this code block too, with no first line (turning it off is #480's).
// (interpreter.md, "Fenced code: one node in three spellings".)

/**
 * A Markdown `code` node as the canonical code block: its text, and the attributes its first line is read with.
 * @param {object} node - the Markdown library's `code` node (`lang`: the first word of the first line, `meta`: the rest)
 * @param {object} file - unified VFile (may be a plain object with .message)
 * @param {object} [run] - the gate run, which holds the document's inner parser
 * @returns {object} - a `code-block` enscribeTag
 */
function fencedCodeToCodeBlockTag(node, file, run) {
  const tag = makeOpaqueTag('code-block', textOfLines(node.value ?? ''), { contentHandler: getContentHandler('code-block') });
  const made = standingWhere(node, Object.assign(tag, fenceOpener(node, file, run)));
  // Its first line is read as the sign's opener, so its settings and words are written in their one form as the sign's
  // are (a retired language word, `emd`; settingsInOneForm), where the fence stands.
  settingsInOneForm(made, file);
  // The gate runs one rule a node: a fence's caption or title is said here, as a code block's is (flagCodeBlockCaption).
  return flagCodeBlockCaption(made, file);
}

/** The attributes a fence's first line is read with, by the reader of the sign's opener. */
function fenceOpener(node, file, run) {
  if (node.lang == null) return {};
  if (!run?.processor) {
    throw new Error(
      'normalize-to-canonical: a fence reached the gate with a first line, and the gate was given no parser ' +
      'to read it with. Pass the document\'s inner parser: .use(enscribeNormalizeToCanonical, { processor }).',
    );
  }
  const { attributes, unread } = readFenceLine(node, run.processor);
  sayFenceBraces(node, attributes, file);
  if (!unread) return attributes;
  const line = node.meta ? `${node.lang} ${node.meta}` : node.lang;
  const language = unread === 'meta' ? attributes : null;
  file?.message?.(language
    ? `the words after this fence's language are not read, and are not kept: ${node.meta}. ` +
      'A fence\'s first line is read as the opener of the code sign <``` … |>.'
    : `this fence's first line is not read, so the code has no language: ${line}. ` +
      'A fence\'s first line is read as the opener of the code sign <``` … |>.',
    node, 'code-block:fence-words');
  return attributes;
}

/**
 * #817 (idioms.md, "What the run says where a form is not read"): a fence opened the Quarto way, with Pandoc's
 * braces (```` ```{r} ````, ```` ```{.python #b} ````), whose first word begins with `{`. Enscribe reads the line as
 * the code sign's opener, so the braces become part of the language and the id; the tip says what each became, and
 * what to write, keeping the author's own id.
 */
function sayFenceBraces(node, attributes, file) {
  // Pandoc's raw block (```` ```{=html} ````) is no language: it gets no tip.
  if (typeof file?.message !== 'function' || !String(node.lang ?? '').startsWith('{') || String(node.lang).startsWith('{=')) return;
  const bare = (word) => String(word).replace(/^\{?\.?/, '').replace(/\}$/, '');
  const language = languageOf({ tagname: 'code-block', positional: [], kwargs: {}, ...attributes }) ?? node.lang;
  const typed = '```' + (node.meta ? `${node.lang} ${node.meta}` : node.lang);
  const id = attributes.id ? String(attributes.id) : null;
  const write = '```' + bare(language).replace(/,$/, '') + (id ? ` #${bare(id)}` : '');
  const words = id ? tipText('braces-id', { typed, language, id, write }, { plain: false }) : tipText('braces', { typed, language, write }, { plain: false });
  sayTipOnce(file, 'braces', words, { node, origin: 'code-block:fence-braces', seen: [node, 'braces'] });
}

/**
 * What a fence's first line is read as: the whole line as the opener of the code sign; else its first word alone, and
 * the rest is not read (`unread: 'meta'`); else nothing (`unread: 'line'`).
 *
 * @param {object} node - a Markdown `code` node with a first line (`lang`)
 * @param {import('unified').Processor} processor - the document's inner parser
 * @returns {{ attributes: object, unread?: 'meta'|'line' }}
 */
function readFenceLine(node, processor) {
  const run = { processor };
  const read = signOpener(node.meta ? `${node.lang} ${node.meta}` : node.lang, run);
  if (read) return { attributes: read };
  const language = node.meta ? signOpener(node.lang, run) : null;
  return language ? { attributes: language, unread: 'meta' } : { attributes: {}, unread: 'line' };
}

/**
 * A fence's language, as the gate reads it (#17): its first line read as the opener of the code sign, then the
 * argument the vocabulary marks `role: language` (languageOf). The walk of the source's parts asks it, so the editor
 * reads a fence's language as the page does. Null for a fence with no first line.
 *
 * @param {object} node - a Markdown `code` node
 * @param {import('unified').Processor} processor - the document's inner parser
 * @returns {string|null}
 */
export function fenceLanguage(node, processor) {
  if (node.lang == null) return null;
  return languageOf({ tagname: 'code-block', positional: [], kwargs: {}, ...readFenceLine(node, processor).attributes });
}

/**
 * What the reader of the sign's opener reads `line` as: the attribute fields of the sign spelled with it and an
 * empty text, or null where it is not read as an opener (the sign then holds more than that empty text).
 */
function signOpener(line, run) {
  const sign = TAGNAME_TO_SIGIL['code-block'];
  const [read, ...rest] = run.processor.parse(`<${sign} ${line} |\n${sign}>`).children ?? [];
  if (read?.type !== 'enscribeTag' || read.content !== '' || rest.length > 0) return null;
  return Object.fromEntries(Object.keys(defaultEnscribeTagAttrs()).map((field) => [field, read[field]]));
}

// ─── Markdown pipe table → the canonical <table md> node (#280, #478) ─────────
//
// A Markdown pipe table is ONE node in two spellings: bare, or inside <table md>…</table>
// (which adds an id, a caption, a class). Both leave the gate as the canonical <table md>
// node, which holds the table twice:
//   content       the pipe rows as the author typed them ('\n' + rows + '\n', what the long
//                 form <table md>…</table> holds). The serializer behind `enscribe lift` /
//                 `lower` writes it back; nothing after the gate parses it again.
//   _parsedCells  the cells as remark-gfm read them (the same carrier the data-format opt-in
//                 uses). The shared walkers, the HTML handler and the JATS emitter read it.
// The cells are carried, not serialized back to a pipe-string and re-parsed (#280: that
// flattened inline markup). The rows are the table's own source text, which the Enscribe
// from-markdown extension keeps on the mdast node as `source` (parser/from-markdown.js), the
// way remark-math keeps `value`. Without them the node had nothing for the serializer to
// write, and `lift` erased every bare table (#478).
//
// Each spelling arrives with one half and is given the other, by the one reader of pipe rows,
// the Markdown library (remark-gfm):
//   bare    has its cells (remark-gfm read them at parse) and is given its rows
//           (gfmTableToParsedCellsTag);
//   tagged  has its rows (its content) and is given its cells: the gate hands the rows to the
//           same library (readMarkdownRows) and reads the cells off the result with the same
//           function the bare table uses (markdownTableCells).
// So what a row means does not depend on the spelling. In particular every `|` in a row is a
// column boundary unless escaped, a tag's own pipe included (interpreter.md §3.1.5).
//
// A column's alignment (`node.align`, which the library reads from the alignment row) is each
// of its cells' `align` (#514; interpreter.md, "A column's alignment is each of its cells'"): the
// field a cell of a table written in HTML carries, so the writers of a table read one field. The
// alignment row itself is in `content`, so `lift` keeps it as typed.

/**
 * The text of a table cell that holds only text, or `null` for a cell that holds markup.
 *
 * This is the one test that decides how a cell is carried. A cell of plain text is carried
 * as `{ text }` (rendered as a text node with no position: byte-identical in the hast
 * snapshots to a data table's string cell). Any other cell (emphasis, code, math, a link, an
 * image, a tag) is carried as `{ inline }`, its nodes kept.
 *
 * @param {object[]} children - a tableCell's inline mdast children
 * @returns {string|null}
 */
function plainCellText(children) {
  let text = '';
  for (const child of children) {
    if (child.type !== 'text') return null;
    text += child.value ?? '';
  }
  return text;
}

/**
 * The cells of a Markdown table, read off the `table` node remark-gfm produced — the ONE
 * place a pipe table's rows become `_parsedCells`, for both spellings.
 *
 * Every cell is read the same way, in the header row as in a body row (`plainCellText`
 * decides):
 *   - plain   → `{ text }`     (the cell's text)
 *   - markup  → `{ inline }`   (the cell's inline children, normalized in place to canonical
 *                               inline mdast by the in-module gate — so cross-references/cites/math then
 *                               resolve in the mdast phase via the `_parsedCells`-descending walkers)
 * So a header cell holds whatever a body cell can. A cell of an aligned column carries its
 * column's alignment as `align` (`left`, `center` or `right`), the header cell too; a cell of a
 * column with no colon, or past the last column, carries none (#514).
 *
 * @param {object} table - remark-gfm table node
 * @param {object} file - unified VFile (may be a plain object with .message)
 * @param {object} run - the gate run (its parser), threaded to the cell sub-walk
 * @param {object} [options]
 * @param {boolean} [options.hasHeaders=true] - false (`-headers`, a tagged-only attribute):
 *   the first row is a body row like the others, and there is no header row
 * @returns {{ headers: Array<{text: string, align?: string}|{inline: object[], align?: string}>|null, rows: Array<Array<{text: string, align?: string}|{inline: object[], align?: string}>>, flags?: string[] }}
 *   `flags` (present only when there is one) are the table's in-document diagnostics: the
 *   handler renders each as a flag row. See rowCellCountFlags.
 */
function markdownTableCells(table, file, run, { hasHeaders = true } = {}) {
  const tableRows = table.children ?? [];
  if (tableRows.length === 0) return { headers: null, rows: [] };
  // A row's warning is located at the row: read from a tag's content too, its rows stand in the
  // document (#524).
  const flags = rowCellCountFlags(tableRows, file, { hasHeaders });

  // A plain cell stays `{ text }`; a cell that holds markup normalizes its inline children
  // in place and carries them as `{ inline }`. Either takes its column's alignment, if it has one.
  const aligned = (cell, column) => (table.align?.[column] ? { ...cell, align: table.align[column] } : cell);
  const readCell = (cell, column) => {
    const children = cell.children ?? [];
    const text = plainCellText(children);
    if (text !== null) return aligned({ text }, column);
    // Same merged pair as the main walk (wave-1): pre-merge, the standalone promotion
    // walk reached these cell interiors through the raw mdast table's children BEFORE
    // this lift ran; with promotion riding the rule walk, the sub-walk must carry it.
    walkNormalize(children, (n) => needsGateVisit(n, run), (n) => promoteThenNormalize(n, file, run));
    return aligned({ inline: children }, column);
  };
  // Rows in the order of the document: the header row (always the first row of a GFM
  // table), then the body rows.
  const cells = tableRows.map((row) => (row.children ?? []).map(readCell));
  // `-headers`: the table has no header row, so its first row is a body row.
  const carried = hasHeaders
    ? { headers: cells[0], rows: cells.slice(1) }
    : { headers: null, rows: cells };
  return flags.length > 0 ? { ...carried, flags } : carried;
}

/**
 * A row must not lose its place in silence (#478; the warning #283 asked for).
 *
 * The header row sets the columns. remark-gfm keeps EVERY cell of a row that has more cells
 * than that (none is dropped), and adds none to a row that has fewer. So no text is lost —
 * but the row's cells sit under the wrong columns, and the usual cause is an unescaped `|`
 * in a cell: a tag's own pipe (`<b | x>`), a pipe in a code span. This is a rule about a
 * table's rows, not a test for tags: any row whose cell count differs from the header row's
 * is flagged in the table (the returned messages; the handler renders each as a flag row)
 * and warned about on the message stream. Both channels, from the one place a pipe table's
 * rows become cells, so both spellings get it alike.
 *
 * @returns {string[]} one in-document flag per such row
 */
function rowCellCountFlags(rows, file, { hasHeaders }) {
  // The rule and the row numbers are the one function every table asks (lib/table-rows.js, #861): rows are counted
  // from 1, the header row first.
  return rowLengthFlags(rows.map((row) => (row.children ?? []).length), { hasHeaders }).map(({ index, words }) => {
    file?.message?.(
      `Markdown table: ${words}. In a table row every | is a column boundary unless it is escaped (\\|); ` +
      'in a cell, write a tag that carries a pipe as <b>x</b> or <b \\| x>.',
      rows[index],
      'table:row-cell-count',
    );
    return `${words} — an unescaped | in a cell is a column boundary`;
  });
}

/**
 * The bare spelling. Normalize a remark-gfm `table` mdast node to the canonical `<table md>`
 * enscribeTag: its source rows as `content`, and its already-parsed cells as `_parsedCells`
 * — the same carry model the data-format (`csv`/`tsv`/…) opt-in uses (table-cell-parse.js).
 * The table handler renders from `_parsedCells`, straight from the parsed mdast, with no
 * serialize-to-pipe-string + re-parse round-trip (#280); the content is there for the
 * serializer (#478).
 *
 * @param {object} node - remark-gfm table node, carrying its source rows as `node.source`
 * @param {object} file - unified VFile (may be a plain object with .message)
 * @param {object} [run] - the gate run, threaded to the cell sub-walk
 * @returns {object} - a canonical `<table md>` enscribeTag with `_parsedCells` stamped
 */
export function gfmTableToParsedCellsTag(node, file, run) {
  if (typeof node.source !== 'string') {
    // The rows are kept by the Enscribe from-markdown extension. A table without them was
    // parsed by a chain that reads pipe tables (remark-gfm) but lacks that extension
    // (remarkEnscribe). Its node would have nothing for the serializer to write — the
    // defect #478 removed — so it is refused here, loudly, and never carried as ''.
    throw new Error(
      'normalize-to-canonical: a pipe table reached the gate without its source rows. ' +
      'The parser chain must include remarkEnscribe, whose from-markdown extension keeps ' +
      'them (parser/from-markdown.js, enterPipeTableHead).',
    );
  }
  const tag = makeOpaqueTag('table', `\n${node.source}\n`, {
    contentHandler: _tableHandler,
    positional: [MARKDOWN_TABLE_FORMAT],
  });
  tag._parsedCells = markdownTableCells(node, file, run);
  return tag;
}

/**
 * Read a string of Markdown pipe rows with the Markdown library, into the blocks it finds
 * (for well-formed rows: one remark-gfm `table`, exactly as a bare table arrives at the gate).
 *
 * The parser is the document's own inner parser — the processor `remarkRecursiveContent` reads
 * a string of words with (a setting that is content) — handed to the gate as its `processor` option. No
 * parser chain is assembled here: one of the gate's own would be one more to keep in step.
 * The library keeps each cell's words, and the one cell reader the pipeline hands the gate
 * (`readCellWords`) reads them and the tags in them, as the reading does a bare table's at
 * step 1.1 (lib/markdown-cells.js). Nothing else in the rows is read: words beside the table
 * are flagged and not shown. The gate is NOT run on the result (it is not re-entrant: it keeps
 * per-run state); `markdownTableCells` normalizes the cells with the in-module sub-walk.
 *
 * Known limits of reading here and not at parse. Passes that run before the gate reach a
 * bare table's cells (they are nodes from step 1.1 on) and not these. A name in a cell is not
 * one of them: the rows stand where the file has them, so a name in a cell is read from its
 * file's folder in both spellings (#968). The parser handed in always reads the Markdown
 * register, as the rows are Markdown's; each cell's words are read by the one cell reader, in
 * the document's strict mode (#1077, #898).
 */
function readMarkdownRows(rows, run, places, file) {
  if (!run?.processor) {
    throw new Error(
      'normalize-to-canonical: a <table md> reached the gate, and the gate was given no parser ' +
      'to read its rows with. Pass the document\'s inner parser: ' +
      '.use(enscribeNormalizeToCanonical, { processor }).',
    );
  }
  if (!run.readCellWords) {
    throw new Error(
      'normalize-to-canonical: a <table md> reached the gate, and the gate was given no reader of its cells\' words. ' +
      'Pass the one: .use(enscribeNormalizeToCanonical, { processor, readCellWords: makeCellWordsReader() }).',
    );
  }
  const tree = run.processor.parse(rows);
  // Each block as typed, taken while its places are still the words' own: what stands beside the table is shown so.
  const typed = new Map((tree.children ?? []).map((block) => [block, rows.slice(block.position?.start?.offset ?? 0, block.position?.end?.offset ?? 0)]));
  // The rows stand where the tag's words stand in the file (#524), before the tags in them are read.
  if (places) placeIn(tree.children, places);
  // Each cell's words are read by the one cell reader, as the reading reads a bare table's (#1077, #898).
  readMarkdownCells(tree, run.readCellWords, file);
  // What a cell shows as typed (an HTML opener left open, a tag the cell does not read) is said here, where the gate reads
  // these rows, before it carries a cell that holds only words as its text (the document's own are said where the gate
  // starts).
  sayWarnings(tree, file);
  return { blocks: tree.children ?? [], typed };
}

// The in-document flags of a tagged table whose rows could not be read as one table. Plain
// words only: a flag is rendered as text, and smart typography would turn `---` or straight
// quotes into something the author cannot type.
const NO_MARKDOWN_TABLE =
  'no Markdown table found — a Markdown table needs a header row and, under it, a delimiter row of dashes';
// What a <table md> reads instead of the words beside its rows (core/words-not-read.js).
const TABLE_MD_READS_ONE_TABLE = 'A <table md> holds one Markdown table, and a caption comes first.';

/**
 * The tagged spelling: `<table md>…</table>` (or the one-tag form). The node already holds
 * its rows as `content`; give it its cells, read by the same library and through the same
 * function as the bare table's. `-headers` is honoured here, where the cells are read.
 *
 * A tagged Markdown table ALWAYS leaves here with `_parsedCells`. When its rows could not be
 * read (it names a `src=`; its content holds no table), the cells are empty and a flag says
 * why — so nothing after the gate has to work out that a table is a Markdown table, or guess
 * why it has no cells: the handler and the JATS emitter render what the node carries.
 *
 * A node gets one terminal rule, and every `<table>` used to get the frameable kwarg lift.
 * That lift still runs, last (for string content it changes nothing).
 */
function readMarkdownTableTag(node, file, run) {
  node._parsedCells = taggedMarkdownTableCells(node, file, run);
  return settleFrameable(node, file);
}

function taggedMarkdownTableCells(node, file, run) {
  // Both channels for a table that cannot be read: the flag (in the document) and the warning.
  const unread = (flag, ruleId) => {
    file?.message?.(`<table ${MARKDOWN_TABLE_FORMAT}>: ${flag}.`, node, ruleId);
    return { headers: null, rows: [], flags: [flag] };
  };

  // `src=` takes a data format. A Markdown table's rows are document content, written in the
  // document; they are not loaded from a file or a store.
  if (node.kwargs?.src != null) return unread(MARKDOWN_TABLE_SRC, 'table:markdown-src');

  const { blocks, typed } = typeof node.content === 'string' ? readMarkdownRows(node.content, run, node.contentPlaces, file) : { blocks: [] };
  const table = blocks.find((block) => block.type === 'table');
  if (!table) return unread(NO_MARKDOWN_TABLE, 'table:no-markdown-table');

  const hasHeaders = readBoolKwarg(node, 'headers', null, null, true);
  const cells = markdownTableCells(table, file, run, { hasHeaders });
  if (blocks.length === 1) return cells;
  // The tag holds one Markdown table. What stands beside it (a prose paragraph, a second table, a <caption> below the
  // rows) is not read as the table's: it is shown as typed after the table, and the run says so, in the one sentence of
  // words a tag does not read (principles.md, "Words a tag does not read are shown as typed"; reply 36-30).
  node._wordsNotRead = typedWords(blocks.filter((block) => block !== table).map((block) => typed.get(block)).join('\n\n'));
  file?.message?.(wordsNotReadSentence('table', TABLE_MD_READS_ONE_TABLE), node, `table:${WORDS_NOT_READ_RULE}`);
  return cells;
}

// ─── Per-construct mapping ────────────────────────────────────────────────────
//
// Each entry is { predicate, normalize }.
// predicate(node) — true if this entry handles the node.
// normalize(node, file) — returns the canonical enscribeTag replacement.
//   The `file` argument is optional; math normalizers ignore it.
//
// Future entries for headings will use `depth`-conditional logic inside
// normalize(). Neither requires structural change here.

// ─── Group B helper: heading → section ───────────────────────────────────────
//
// mdast heading shape: { type: 'heading', depth: 1-6, children: <inline[]> }.
//
// Canonical section shape (matches what a named <section | Title> produces
// post-remarkRecursiveContent): an enscribeTag with tagname 'section' /
// 'sub-section' / 'sub-sub-section', content === [ paragraph wrapping the
// title inlines ]. The downstream section-nesting.js plugin reads this shape
// via section-kinds.js titleFromOwnContent (which unwraps the paragraph).
//
// Depths 4-6 are passed through as a literal HTML <hN> element with an
// informative diagnostic (a named, narrow exception to eHTML's
// otherwise-closed vocabulary — see DESIGN.md §"The <h4>–<h6> exception").

function headingToSection(node) {
  // depth 1/2/3 → section/sub-section/sub-sub-section. The NORMALIZATIONS
  // predicate gates this to depths 1–3, so SECTION_TAGNAMES[depth − 1] (the
  // inverse of section-kinds' SECTION_DEPTH_MAP) is always in range.
  const tagname = SECTION_TAGNAMES[node.depth - 1];
  // Wrap the heading's inline children in a paragraph so the resulting
  // content matches the canonical shape (`content: [paragraph]`) the
  // title rule's builder (section-kinds.js titleFromOwnContent) reads.
  const paragraph = {
    type: 'paragraph',
    children: node.children ?? [],
  };
  return makeTag(tagname, [paragraph]);
}

// The depths a Markdown heading passes through as a literal <hN> (DESIGN.md, "The <h4>–<h6>
// exception"), stated once: the rule below, headingToPassThroughHN and isPassThroughHeading read it.
// LIFESPAN: until #481 applies RUL-1 (a heading of depth 4 to 6 is not an idiom; `####` prints as
// typed). Then this set, headingToPassThroughHN, isPassThroughHeading and its one use, in the
// content-model check (plugins/content-model.js, which counts such a heading as a section), go.
const PASS_THROUGH_HEADING_DEPTHS = new Set([4, 5, 6]);
const passThroughHName = (depth) => `h${depth}`;

/**
 * Is this node the paragraph the gate made of a Markdown heading of depth 4 to 6 (rendered as
 * <h4>–<h6> through its `hName`)? The one place that answers "is this a deep heading", for the
 * content-model check (shape-tokens.md, "What a tag may hold is checked"). LIFESPAN: #481 (above).
 *
 * @param {object} node
 * @returns {boolean}
 */
export function isPassThroughHeading(node) {
  if (node?.type !== 'paragraph' || typeof node.data?.hName !== 'string') return false;
  for (const depth of PASS_THROUGH_HEADING_DEPTHS) if (node.data.hName === passThroughHName(depth)) return true;
  return false;
}

function headingToPassThroughHN(node, file) {
  // Build a raw mdast `html` node containing the literal <hN>…</hN> tags
  // with the inline children preserved between them. Using an `html`
  // wrapper is the established pattern for "literal HTML pass-through";
  // mdast-util-to-hast carries `html` nodes verbatim through to hast.
  //
  // A simpler alternative — emit a hast `element` directly — would not
  // work because this stage produces mdast (the unified processor runs
  // mdast transforms before mdast→hast). We must stay in mdast.
  //
  // The children array on the resulting wrapper carries the heading's
  // inline children, sandwiched between `html` open/close tags. This
  // lets emphasis / strong / inlineCode inside an <h4> still be lifted
  // by group C (the walker recurses into children).
  if (file && typeof file.message === 'function') {
    file.message(
      `heading depth ${node.depth} exceeds eHTML's three section levels; ` +
      `passed through as <h${node.depth}>`,
      node,
      'normalize-to-canonical:heading-depth-out-of-range',
    );
  }
  return {
    type: 'paragraph',  // benign wrapper; the raw html tags around its children
                        // produce the actual <hN>…</hN> in the rendered output
    data: { hName: passThroughHName(node.depth) },  // hast hint: render this mdast node as <hN>
    children: node.children ?? [],
  };
}

// ─── Group C helper: inline lift table ───────────────────────────────────────
//
// Each entry: { predicate, normalize }. The predicate identifies an mdast
// inline node type; the normalize function returns the canonical enscribeTag.
// Recursion is the walker's responsibility — these rules are 1-to-1 on a
// single node.
//
// Decided mappings (the stylistic side, not the semantic side — see
// vocabulary entries i.md / b.md):
//   emphasis → <i>          (stylistic italics; the semantic <em> exists but
//                            markdown stars are treated as stylistic)
//   strong   → <b>          (stylistic bold; same reasoning vs <strong>)
//   delete   → <s>          (GFM strikethrough)
//   inlineCode → <inline-code> with opaque content (the value is the code text)
//   link     → <a> with an href: every link the reader makes is an address in
//              text (Markdown's link syntax is not read; liftLink)
//   break    → pass through as a literal <br> (no diagnostic — line breaks
//              are common; per-occurrence notices would be noise)
//   html     → pass through with a diagnostic about round-trip non-guarantee
//
// footnoteReference / footnoteDefinition are NOT idioms, but they DO get a lift —
// to their literal source text (#407, below), so no content is lost and no dead
// marker is minted. (A bracket link, an image, a reference link and a definition
// line are never nodes: the reader does not read them, shorthand-syntax.md.)

// Each keeps the place of the Markdown it is made from (#868), as inline code does.
function liftEmphasis(node) {
  return standingWhere(node, makeTag('i', node.children ?? []));
}

function liftStrong(node) {
  return standingWhere(node, makeTag('b', node.children ?? []));
}

function liftDelete(node) {
  return standingWhere(node, makeTag('s', node.children ?? []));
}

function liftInlineCode(node) {
  // inline-code is opaque (the code text is the verbatim content); its
  // contentHandler comes from getContentHandler (dsl-registry).
  return standingWhere(node, makeOpaqueTag('inline-code', node.value ?? '', {
    contentHandler: getContentHandler('inline-code'),
  }));
}

// What the gate makes keeps the place of what it stands for: code and mathematics, so `lift` and `lower` name it
// where no form holds them (#488), and a footnote's text, so a tip names its place (#817). In a data table's cell,
// which has no place, it keeps the file the cell's words stand in (`data.file`; #1087), so a name in it is read there.
function standingWhere(node, tag) {
  if (node.position) tag.position = node.position;
  else if (node.data?.file) tag.data = { ...tag.data, file: node.data.file };
  return tag;
}

// The tags whose words are a link's words: `<a>`, and `<email>`, which shows its address as a
// mailto: link (packages/ehtml/elements/email.md). Inside them an address the reader found is
// words (idioms.md, "An address in text is a link").
const LINK_TAGNAMES = new Set(['a', 'email']);

// Replace each address the reader made a link (every link it makes, liftLink), at any depth of
// `nodes`, with its words. A note in them (`<note | …>`, and `<^ …>`, which the parser names a note) is
// left as it is: its words are shown in the notes, not in the link.
function addressesAsWords(nodes) {
  return nodes.flatMap((n) => {
    if (n?.type === 'link') return addressesAsWords(n.children ?? []);
    if (isEnscribeTag(n, 'note')) return [n];
    if (Array.isArray(n?.children)) n.children = addressesAsWords(n.children);
    if (isEnscribeTag(n) && Array.isArray(n.content) && !n.isOpaqueContent) n.content = addressesAsWords(n.content);
    return [n];
  });
}

// An address the reader found in text (GFM's autolink literal; idioms.md, "An address in text is a
// link") lifts to `<a>`, its words the address as typed and its href the reader's (`http://` added
// before `www.`, `mailto:` before an email). Every link the reader makes is one: Markdown's link
// syntax is not read (shorthand-syntax.md, "Markdown links and images are not read"), so there is no
// bracket link to tell apart from it, and no literal to rebuild from parsed parts.
function liftLink(node) {
  return makeTag('a', node.children ?? [], { kwargs: node.url ? { href: node.url } : {} });
}

// GFM footnotes are NOT an enscribe idiom (#407): the native footnote is the
// <note> tag (and its sigil <^ …>, #416). Both GFM footnote forms
// render as their LITERAL source — the honest degrade every unsupported markdown
// form gets — so no live-looking marker is minted and, crucially, no authored
// content is lost. (Before #407 a footnote reference half-processed into a dead
// `<sup><a href="#user-content-fn-1">` while its definition body vanished — the
// content-loss trap the issue names.) These normalize to *text*, not to an
// enscribe element, so they have no canonical-node row in idioms.md.

// `[^1]` → the literal characters `[^1]`. Label preserves the author's casing
// (mdast `identifier` is lowercased; `label` is as-typed).
function liftFootnoteReference(node) {
  // The text stands where the reference was typed, so what is said about it names its place (#817).
  return standingWhere(node, { type: 'text', value: `[^${node.label ?? node.identifier ?? ''}]` });
}

// `[^1]: body` → literal. A block node whose children are the body's blocks; emit
// the `[^label]: ` prefix as literal text merged into the body's FIRST paragraph
// (the common single-paragraph case → one paragraph), any further blocks
// following. The body's own inline formatting still renders. 1-to-N so a
// multi-paragraph body splices cleanly; the returned nodes never re-match the
// predicate (paragraph/text), so the walker's re-visit terminates.
function liftFootnoteDefinition(node) {
  // The prefix stands at the definition's start, up to its body where that is known (#817).
  const prefix = { type: 'text', value: `[^${node.label ?? node.identifier ?? ''}]: ` };
  const body = node.children?.[0]?.position?.start;
  if (node.position?.start) prefix.position = { start: node.position.start, end: body ?? node.position.start };
  const blocks = node.children ?? [];
  if (blocks.length > 0 && blocks[0].type === 'paragraph') {
    const [first, ...rest] = blocks;
    return [{ ...first, children: [prefix, ...(first.children ?? [])] }, ...rest];
  }
  // Empty or block-first body: the prefix stands on its own paragraph.
  return [{ type: 'paragraph', children: [prefix] }, ...blocks];
}

function liftHardBreak(_node) {
  // Pass through as a literal <br> via the mdast→hast hName hint.
  return {
    type: 'break',           // mdast type
    data: { hName: 'br' },   // hast hint
  };
}

// A whole HTML comment node — `<!-- … -->` with nothing else. Per
// shorthand-syntax.md §"Interpreter-level resolution of raw HTML", an HTML
// comment is STRIPPED from the output entirely (the interpret-plugin html
// handler drops it). It is not "passed through" and has no eHTML round-trip,
// so the passthrough warning does not apply — a comment is a sanctioned,
// inert construct, not unrecognized markup.
const isHtmlComment = (node) => typeof node.value === 'string' && /^<!--[\s\S]*-->$/.test(node.value.trim());

function liftRawHtml(node, file) {
  if (!isHtmlComment(node) && file && typeof file.message === 'function') {
    file.message(
      'raw HTML passed through; eHTML round-trip not guaranteed for this fragment',
      node,
      'normalize-to-canonical:raw-html-passthrough',
    );
  }
  return node;
}

// ─── Group D helper: structured-element kwarg → child-tag lift ───────────────
//
// Per DESIGN.md §"Structured-data-container tags", a structured-element tag
// (registered in @enscribejs/enscribe/core/structured-elements.js — today: <meta>,
// <author>) accepts two authoring forms: kwargs and child tags. Both produce
// the same eHTML child-tag canonical shape. The lift here converts the
// kwarg form to the child-tag form per the per-tag spec, so downstream
// consumers see one shape.
//
// Per-spec field meanings (see structured-elements.js for the schema):
//   acceptedKwargs    — accepted kwargs at all; rest are warned + dropped.
//   liftedKwargs      — subset that lifts from kwarg form to child-tag form.
//                       Accepted-but-not-lifted kwargs stay as kwargs (e.g.
//                       <meta>'s `type`, which controls structural routing).
//   misusePartnerTag  — if set, an unknown kwarg accepted by the partner
//                       triggers a "did you mean <partner>?" hint. Today
//                       only <meta> pairs with <config>; the <config>
//                       partner consults are done via the apparatus-allowlists
//                       isConfigKwarg predicate (since <config> is not itself
//                       a structured element).
//
// <config> remains kwarg-driven and handled by the legacy liftConfigKwargs
// below — its content is processing options, not a record of named
// document-descriptive fields, and the authoring surface today is kwargs-only.

function liftStructuredKwargs(node, file) {
  const tagname = node.tagname;
  const spec = getStructuredSpec(tagname);
  if (!spec) return node; // defensive; gate's predicate should filter

  const kwargs = node.kwargs ?? {};
  const newKwargs = {};
  const liftedChildren = [];

  // A flag (`+corresponding`) is not a setting: the flag step keeps it in node.booleans, which the attribute mapping
  // reads as it reads every tag's flags (shorthand-syntax.md, "Boolean argument naming").
  const partner = spec.misusePartnerTag;
  const partnerSpec = partner ? getStructuredSpec(partner) : null;

  for (const [key, value] of Object.entries(kwargs)) {
    if (spec.liftedKwargs.has(key)) {
      // Lift to a child tag. The child holds a single text node with the
      // kwarg's value. Downstream structural plugins consume the canonical
      // child-tag form (e.g. article-structuring promotes <title> to
      // <article-title> inside <meta>).
      liftedChildren.push(makeTag(key, [{ type: 'text', value: String(value) }]));
    } else if (spec.acceptedKwargs.has(key)) {
      // Allowlisted but not lifted. Stays as a kwarg.
      newKwargs[key] = value;
    } else if (partner === 'config' && isConfigKwarg(key)) {
      // Misuse: a <config>-shaped key on <meta>. The partner-pair message
      // is hard-coded for the <meta> ↔ <config> pairing because <config>
      // doesn't have a STRUCTURED_ELEMENTS entry to consult.
      file?.message?.(
        `<${tagname}> does not accept '${key}' — this is a <config> setting. ` +
        `<${tagname}> holds descriptive document metadata; ` +
        `<config> holds processing options. ` +
        `See DESIGN.md "<meta> is for metadata; <config> is for options".`,
        node,
        `normalize-to-canonical:config-kwarg-in-${tagname}`,
      );
      // Dropped.
    } else if (partnerSpec?.acceptedKwargs.has(key)) {
      // Generic partner-misuse for structured-element pairs (when the
      // partner is itself a structured element). Today no pair uses this
      // path (the only pair is <meta>↔<config>, handled above), but the
      // mechanism is here for future structured-element pairings.
      file?.message?.(
        `<${tagname}> does not accept '${key}' — this is a <${partner}> kwarg. ` +
        `Did you mean to author <${partner}>?`,
        node,
        `normalize-to-canonical:${partner}-kwarg-in-${tagname}`,
      );
      // Dropped.
    } else {
      // Unknown.
      sayUnknownSetting(file, node, tagname, key, [...spec.acceptedKwargs]);
      // Dropped.
    }
  }

  node.kwargs = newKwargs;
  // Prepend lifted children so they appear before any author-supplied child
  // tags (preserving the author's child-tag ordering for those they wrote
  // directly).
  if (liftedChildren.length > 0) {
    const existingContent = Array.isArray(node.content) ? node.content : [];
    // The children already read from the attributes that are content (a document's title and subtitle: the reading,
    // parser/recursive-content.js) stand first, as they head the record; the fields lifted here follow them.
    const read = new Set(contentAttributesOf(node.tagname).map(([, child]) => child));
    let lead = 0;
    while (lead < existingContent.length && isEnscribeTag(existingContent[lead]) && read.has(existingContent[lead].tagname)) lead++;
    node.content = [...existingContent.slice(0, lead), ...liftedChildren, ...existingContent.slice(lead)];
  }
  // The tag's own words are one of its fields (`spec.wordsAre`: an author's are its name; author.md, "The author's own
  // words are its name", "The name stands first"; #976).
  if (spec.wordsAre && Array.isArray(node.content)) node.content = wordsInField(node.content, spec);

  // Optional child-tag validation. Opt-in per spec.validateChildren — off for
  // <meta> (behavior-preserving with the pre-migration code, which never
  // validated children); on for <author> (new interface, fresh expectations).
  if (spec.validateChildren) {
    const content = Array.isArray(node.content) ? node.content : [];
    for (const child of content) {
      if (
        isEnscribeTag(child) &&
        typeof child.tagname === 'string' &&
        !spec.childAllowlist.has(child.tagname)
      ) {
        file?.message?.(
          `<${tagname}> does not accept <${child.tagname}> as a child tag. ` +
          `Accepted children: ${[...spec.childAllowlist].join(', ')}.`,
          child,
          `normalize-to-canonical:unknown-${tagname}-child`,
        );
        // Leave the child in place (always-renders pattern; the child still
        // renders, the author sees the diagnostic).
      }
    }
  }

  return node;
}

/**
 * A structured tag's content with its own words in its field (`spec.wordsAre`; an author's are its name: author.md, "The
 * author's own words are its name", "The name stands first"; #976), and that field first. The same nodes, in a new
 * array; the tag is not changed.
 *
 * The words are everything the tag holds that is not one of its fields, in the order written: words, markup, a note, a
 * formula, any tag, whatever its name, so the gate may ask before its walk has given the tags their names. White space
 * and comments at either end stay where they stand. Words that are only white space, comments and error marks make no
 * field. One paragraph of words (the long form's line) gives its words; more than one block goes in as it is, and the
 * page marks what the field may not hold (the content-model check). A tag that holds the field already keeps its other
 * words where they stand.
 *
 * The gate calls it on each such tag; the writer of `lower` calls it to ask whether the field's words, written as the
 * tag's own, read back as that field (lift-lower-round-trip.md, "Captions, titles and names").
 */
export function wordsInField(content, spec) {
  const field = spec.wordsAre;
  let out = content;
  if (!content.some((n) => isEnscribeTag(n, field))) {
    const isField = (n) => isEnscribeTag(n) && spec.childAllowlist.has(n.tagname);
    const blank = (n) => n?.type === 'text' && n.value.trim() === '';
    const aside = (n) => blank(n) || isComment(n);
    const others = content.filter((n) => !isField(n));
    let first = 0;
    let end = others.length;
    while (first < end && aside(others[first])) first++;
    while (end > first && aside(others[end - 1])) end--;
    const words = others.slice(first, end);
    const makesAName = words.some((n) => !aside(n) && n?.type !== 'enscribeTagError' && n?.type !== 'enscribeParseError');
    if (makesAName) {
      const inner = words.length === 1 && words[0].type === 'paragraph' ? words[0].children : words;
      out = [makeTag(field, inner), ...content.filter((n) => !words.includes(n))];
    }
  }
  const at = out.findIndex((n) => isEnscribeTag(n, field));
  return at > 0 ? [out[at], ...out.slice(0, at), ...out.slice(at + 1)] : out;
}

// ─── Group D2 helper: a frameable's caption, settled ─────────────────────────
//
// A frameable's `caption=` and `title=` are content: they were read as the children of their names where the content of
// tags is read (parser/recursive-content.js, "Attributes that are content"; #515), and the <caption> that opens a body
// kept as written was taken out of it there ("A body kept as written"), so nothing is lifted here. What is left to this
// step is the flag for a second caption, one the reading set aside.
function settleFrameable(node, file) {
  flagSecondCaption(node, file);
  return node;
}

// An exhibit has one caption (frameable.md, "What a frameable holds beside its caption"): with caption= written too,
// the <caption> that opened its body was taken out of it and set aside by the reading (recursive-content.js, "One of
// each"), so its body stays what it is. It is not shown, and it is flagged on both channels, as a Markdown table flags
// content beside its rows: the warning here, and the mark the shared caption step places after the caption
// (lib/frameable.js extractFrameableChildren). Plain words: a flag is rendered as text.
const TWO_CAPTIONS = 'the <caption> in its body is not shown: caption= already gives its caption';
const TWO_CAPTIONS_RULE = 'frameable:two-captions';
function flagSecondCaption(node, file) {
  if (!(node.setAside ?? []).some((child) => isEnscribeTag(child, 'caption'))) return;
  file?.message?.(`<${node.tagname}>: ${TWO_CAPTIONS}.`, node, TWO_CAPTIONS_RULE);
  node._captionFlag = { type: 'enscribeTagError', source: `<${node.tagname}>`, error: TWO_CAPTIONS, warnedAs: TWO_CAPTIONS_RULE };
}

// #850: a statement is named by its `<name>` (`name=` is read as one); the theorem family is the vocabulary's
// `theorem-family`. What is not its name is flagged: a warning at the statement, and a mark before its words, which stay
// in the statement. A `<title>` written inside it, in its body or in a paragraph of it (a one-paragraph body keeps its
// <p>); and a second `<name>` (`name=` and a <name> child, or two children): the first is its name.
const TITLE_INSIDE = 'a <title> written inside is not its name (write its name as a <name> first in its text)';
const TITLE_INSIDE_RULE = 'statement:title-inside';
const NAMED_TWICE = 'its name is written twice (the name attribute and a <name> child, or two children): the first is its name, and the other is not';
const NAMED_TWICE_RULE = 'statement:named-twice';
const isStatement = (tagname) => VOCABULARY[tagname]?.category === 'theorem-family';
const holdsTitle = (nodes) => (nodes ?? []).some((c) => isEnscribeTag(c, 'title'));
const namesIn = (nodes) => (nodes ?? []).filter((c) => isEnscribeTag(c, 'name')).length;
const flagsStatement = (node) => Array.isArray(node.content)
  && (holdsTitle(node.content) || node.content.some((c) => c?.type === 'paragraph' && holdsTitle(c.children)) || namesIn(node.content) > 1);
// A one-line body's name (comment 3 of #958; reply 36-24, group C): `<theorem | <name | Bound> Body.>` holds its `<name>`
// at the start of its paragraph, where the long form holds it as a child. It is the statement's name all the same, as
// the rule of one takes the first of a thing allowed once: it is taken out of the paragraph and stands as the long
// form's does, and the words after it stay the body.
const firstWordOf = (children) => (children ?? []).find((c) => !(c?.type === 'text' && c.value.trim() === ''));
const namedInItsLine = (node) => Array.isArray(node.content) && namesIn(node.content) === 0
  && node.content[0]?.type === 'paragraph' && isEnscribeTag(firstWordOf(node.content[0].children), 'name');
function nameOutOfItsLine(node) {
  const [paragraph, ...rest] = node.content;
  const at = paragraph.children.indexOf(firstWordOf(paragraph.children));
  const name = paragraph.children[at];
  const after = paragraph.children.slice(at + 1);
  if (after[0]?.type === 'text') after[0] = { ...after[0], value: after[0].value.replace(/^[ \t]+/, '') };
  const words = after.filter((c) => !(c?.type === 'text' && c.value === ''));
  node.content = [name, ...(words.length ? [{ ...paragraph, children: words }] : []), ...rest];
}
function flagStatement(node, file) {
  if (namedInItsLine(node)) nameOutOfItsLine(node);
  if (!flagsStatement(node)) return node;
  const flag = (child, error, rule, source) => {
    file?.message?.(`<${node.tagname}>: ${error}.`, node, rule);
    const mark = { type: 'enscribeTagError', source, error, warnedAs: rule };
    return [mark, { type: 'text', value: ' ' }, ...(Array.isArray(child.content) ? child.content : [])];
  };
  const inLine = (children) => children.flatMap((c) => (isEnscribeTag(c, 'title') ? flag(c, TITLE_INSIDE, TITLE_INSIDE_RULE, '<title>') : [c]));
  let named = false;
  node.content = node.content.flatMap((child) => {
    if (isEnscribeTag(child, 'title')) return [{ type: 'paragraph', children: flag(child, TITLE_INSIDE, TITLE_INSIDE_RULE, '<title>') }];
    if (isEnscribeTag(child, 'name')) {
      if (!named) { named = true; return [child]; }
      return [{ type: 'paragraph', children: flag(child, NAMED_TWICE, NAMED_TWICE_RULE, '<name>') }];
    }
    if (child?.type === 'paragraph' && holdsTitle(child.children)) return [{ ...child, children: inLine(child.children) }];
    return [child];
  });
  return node;
}

// #572, #621 (interpreter.md, "When the own content is a title, and when it is text"; Ariel, 2026-12-25: "It can be a
// warning---that the closure will be ignored. But doesn't need to break the document."): a chapter, a part or a section
// is not closed in the shorthand. Written closed around text (ownContentIsTitle: more than a phrase once its metadata is
// set aside, or a phrase beside a <title>), its closing tag is ignored, and the tag is read as the HTML reader reads one
// (read-elements.js, readOutline; ehtml-spelling.md): a <title> written between the tags is its title, as the pipe's
// words are, and everything else stands after the tag, where the structural steps gather it with what follows, up to
// the next tag of its level; metadata written several to a line stands there tag by tag. So the closed form and the
// eHTML spelling are one tree. The run says so; the page shows no mark, since it reads as the author meant. A glossary
// encloses its body (enclosesItsBody): it is not read here.
const CLOSED_IN_SHORTHAND_RULE = 'structure:closed-in-shorthand';
const isClosedStructuralTag = (node) => isEnscribeTag(node) && TITLE_TAGNAME_MAP.has(node.tagname)
  && !ownContentIsTitle(node) && !enclosesItsBody(node);
/** A structural tag's names for an author: its kind in words, its shorthand tag, and its tag in HTML (the vocabulary's). */
function structuralNames(node) {
  if (node.tagname !== 'book-part') return { kind: node.tagname, shorthand: node.tagname, html: VOCABULARY[node.tagname]?.html_name };
  const expansion = (VOCABULARY['book-part'].shorthand_expansions ?? []).find((e) => e.shorthand === node.kwargs?.type);
  return expansion
    ? { kind: expansion.shorthand, shorthand: expansion.shorthand, html: expansion.html_name ?? VOCABULARY['book-part'].html_name }
    : { kind: 'book part', shorthand: 'book-part', html: VOCABULARY['book-part'].html_name };
}
function readClosedStructuralTag(node, file) {
  const { kind, shorthand, html } = structuralNames(node);
  file?.message?.(`${aOrAn(kind) === 'an' ? 'An' : 'A'} ${kind} is not closed in the shorthand, so its closing tag is ignored: what is written between `
    + `the two tags is the ${kind}'s text, and a <title> there is its title. Write <${shorthand} | Title>, then the text. A `
    + `closed ${kind} is how a document written in HTML spells it, as <${html}>.`, node, CLOSED_IN_SHORTHAND_RULE);
  const own = node.content;
  const title = ownContentParts(node).metadata.find((child) => isEnscribeTag(child, 'title'));
  // A line of metadata stands after the tag tag by tag, as metadata written on lines of its own does.
  const after = own.flatMap((child) => {
    if (child === title) return [];
    if (isMetadataLine(child)) return child.children.filter((c) => c !== title && !(c?.type === 'text' && !/\S/.test(c.value ?? '')));
    return [child];
  });
  node.content = title && Array.isArray(title.content) ? title.content : [];
  node.form = 'short';
  delete node.paragraphUnwrapped;
  return [node, ...after];
}

// #857: a code block has no caption and no title (#820: a listing with a caption is a figure that holds its code). One
// written on it is not shown, and the run says so, and how to write one; the attribute is kept, so `lift` and `lower`
// write it back and the author's words stay in the source.
const CODE_CAPTION_RULE = 'code-block:caption-not-shown';
const CODE_CAPTION_ATTRIBUTES = ['caption', 'title'];
const holdsCodeCaption = (node) => CODE_CAPTION_ATTRIBUTES.some((a) => node.kwargs?.[a] !== undefined);
function flagCodeBlockCaption(node, file) {
  for (const attribute of CODE_CAPTION_ATTRIBUTES) {
    if (node.kwargs?.[attribute] === undefined) continue;
    file?.message?.(`<code-block>: a code block has no ${attribute}, so its ${attribute}= is not shown; a listing with a ${attribute} is a figure that holds its code: <fig ${attribute}="…" | <code-block …>>.`, node, CODE_CAPTION_RULE);
  }
  return node;
}

function liftConfigKwargs(node, file) {
  const kwargs = node.kwargs ?? {};
  const newKwargs = {};

  // <meta>'s accepted kwargs come from the structured-element spec — that's
  // where <meta>'s allowlist lives post-migration. The misuse hint fires when
  // a <meta>-shaped kwarg appears on <config>.
  const metaSpec = getStructuredSpec('meta');
  const isMetaShapedKey = (key) => metaSpec?.acceptedKwargs.has(key) ?? false;

  for (const [key, value] of Object.entries(kwargs)) {
    if (isConfigKwarg(key)) {
      newKwargs[key] = value;
      // Accepted, and read by no step yet: said, and kept (interpreter.md, "A setting not built yet").
      if (isReservedConfigKwarg(key)) sayNotBuiltYet(file, node, 'config', key, `${key}=${value}`);
    } else if (GONE_CONFIG_KEYS.has(key)) {
      // A setting that is gone says what became of it, and what to write instead (interpreter.md, "A setting that is
      // gone").
      file?.message?.(GONE_CONFIG_KEYS.get(key), node, 'normalize-to-canonical:gone-config-kwarg');
      // Dropped.
    } else if (isMetaShapedKey(key)) {
      // Misuse: a <meta>-shaped key on <config>.
      file?.message?.(
        `<config> does not accept '${key}' — this is a <meta> kwarg. ` +
        `<meta> holds descriptive document metadata (title, author, date, etc.); ` +
        `<config> holds processing options (citation-style, numbering, etc.). ` +
        `See DESIGN.md "<meta> is for metadata; <config> is for options".`,
        node,
        'normalize-to-canonical:meta-kwarg-in-config',
      );
      // Dropped.
    } else {
      sayUnknownSetting(file, node, 'config', key, [...CONFIG_KWARGS.keys()], ', or any starting with xref-prefix-');
      // Dropped.
    }
  }

  node.kwargs = newKwargs;
  return node;
}

/** Display math's environment word in canonical form (Group A1.8 below, #543). */
function canonicalEnvironmentWord(node, file) {
  const written = node.positional[0];
  const word = starredMathEnvironment(written);
  if (word !== null) {
    node.positional = [word, ...node.positional.slice(1)];
    // What the author wrote about numbering on this display, if anything (+/-numbered or
    // numbered=…): the one reader of an element boolean, with no config, and null for "not
    // written" (an `undefined` default would take readBoolKwarg's own default, true).
    const flag = readBoolKwarg(node, 'numbered', null, null, null);
    if (flag === null) {
      node.booleans = { ...node.booleans, numbered: false };
    } else if (flag === true && file && typeof file.message === 'function') {
      file.message(
        `<display-math>: "${written}" is LaTeX's ${word} unnumbered, and the display also says +numbered; ` +
        'the flag decides, so it is numbered.',
        node,
        'normalize-to-canonical:starred-environment-numbered',
      );
    }
  }
  if (node.positional.length === 1 && node.positional[0] === DEFAULT_MATH_ENVIRONMENT) node.positional = [];
  return node;
}

// ─── Per-construct mapping ────────────────────────────────────────────────────
//
// Each entry: { predicate, normalize }.
//   predicate(node) — true if this entry handles the node.
//   normalize(node, file) — returns the canonical replacement (enscribeTag or
//     a benign mdast wrapper, depending on the form).
//
// Ordering IS behaviorally significant. Dispatch is first-match (`.find()` in
// normalizeNode), and the terminal rules ARE mutually exclusive by node type /
// tagname — BUT the cipher/alias rules (sigil rewrite, figure→fig, shorthand
// expansion; marked `alias: true`) are not terminal: they substitute the tagname
// and the node is then re-dispatched, so an alias rule must precede any terminal
// rule it feeds into. Concretely, the figure→fig and shorthand rules sit ahead of
// the frameable caption lift (Group A2.5) because a `<figure caption=…>` /
// `<csv caption=…>` must alias FIRST, then lift (#448). The order otherwise
// follows the reading order in the file header.

// ─── Lists in one shape (#484, part 2) ────────────────────────────────────────
//
// Every spelling of a list is, after the gate, a `<list>` tag that holds only `<li>` tags (lists.md, "One shape"):
// Markdown's `-`, `*`, `+` and `1.`; the markers `<li>`, `<->` and `<*>`, which the parser reads as an empty `<li>` of
// the form `item-marker`, the item's blocks after it; `<li | …>`; a `-` item inside a `<list>`; an importer's tree. An
// item runs from its start to the next item's start, whatever starts it. The tree keeps each item's paragraphs as
// written; whether an item shows its one paragraph bare is decided where it is shown (showsParagraphBare,
// lib/content-model.js). An `<li>` outside a list is left as it is: the page shows it as written, and says so
// (handlers/li.js).

/** A marker the parser read (`<li>`, `<->`, `<*>`): an `<li>` with nothing in it, which the blocks after it fill. */
const isItemMarker = (node) => isEnscribeTag(node, 'li') && node.form === 'item-marker';

/** A list already in its one shape: it holds only items, none a bare marker, each holding its blocks. */
const isGrouped = (node) => (Array.isArray(node.content) ? node.content : [])
  .every((child) => isEnscribeTag(child, 'li') && !isItemMarker(child) && !child.paragraphUnwrapped);

/** Markdown's list → the `<list>` tag: `ordered` is its kind's word (core/list-kind.js), and a start other than 1 its setting. */
function markdownListToTag(node) {
  const items = (node.children ?? []).filter((item) => item.type === 'listItem').map((item) => {
    const li = makeTag('li', [...(item.children ?? [])]);
    if (item.position) li.position = item.position;
    return li;
  });
  const kwargs = node.ordered && typeof node.start === 'number' && node.start !== 1 ? { start: String(node.start) } : {};
  return standingWhere(node, makeTag('list', items, { positional: listKindWords(node.ordered), kwargs }));
}

/**
 * A `<list>`'s content, grouped into its items. A marker opens an item; `<li | …>` is an item, which keeps its
 * attributes; a Markdown list's items are items. Every other block extends the item open before it. What stands before
 * the first item is said, and stands before the list.
 */
function groupListItems(node, file) {
  const items = [];
  const before = [];
  let open = null;
  for (const child of Array.isArray(node.content) ? node.content : []) {
    if (isItemMarker(child)) {
      open = makeTag('li', []);
      if (child.position) open.position = child.position;
      items.push(open);
    } else if (isEnscribeTag(child, 'li')) {
      // Its words were read when the tag was: a pipe body of one paragraph is read bare (shape-tokens.md, the
      // single-paragraph pipe body). In a list's item the tree keeps that paragraph, as it keeps every item's.
      if (child.paragraphUnwrapped) {
        child.content = [{ type: 'paragraph', children: Array.isArray(child.content) ? child.content : [] }];
        delete child.paragraphUnwrapped;
      }
      if (!Array.isArray(child.content)) child.content = [];
      open = child;
      items.push(open);
    } else if (child?.type === 'list') {
      for (const item of child.children ?? []) {
        if (item.type !== 'listItem') continue;
        open = makeTag('li', [...(item.children ?? [])]);
        if (item.position) open.position = item.position;
        items.push(open);
      }
    } else if (open) {
      open.content.push(child);
    } else {
      before.push(child);
    }
  }
  node.content = items;
  if (!before.length) return node;
  file?.message?.('<list> holds something before its first item: it is shown before the list.', before[0], 'list:before-first-item');
  return [...before, node];
}

const NORMALIZATIONS = [
  // ─── Delegated-parser nodes (the historical "normalize-markdown" job) ───
  //
  // remark-math: inline math
  // remark-math produces: { type: 'inlineMath', value: '<LaTeX string>' }
  // Canonical target: enscribeTag with the canonical eHTML tagname
  //   'inline-math' (NOT the sigil token '$' — produce the canonical name
  //   directly so the walker does not need a separate sigil-rewrite pass).
  {
    predicate: (node) => node.type === 'inlineMath',
    normalize: (node) =>
      standingWhere(node, makeOpaqueTag('inline-math', node.value, { contentHandler: _mathHandler })),
  },

  // remark-math's display block (`math`) is not read (parser/index.js, MARKDOWN_DISPLAY_CONSTRUCTS): Markdown's
  // `$$ … $$` is read as the sign, so it reaches the gate as the sign's tag (#1011).

  // Markdown: fenced (and indented) code → the code block, its first line read as the sign's opener (#480).
  {
    predicate: (node) => node.type === 'code',
    normalize: (node, file, run) => fencedCodeToCodeBlockTag(node, file, run),
  },

  // remark-gfm: pipe table
  // remark-gfm produces: { type: 'table', align: [...], children: [tableRow...] }
  // Canonical target: enscribeTag with tagname 'table', format 'md', CARRYING its
  // already-parsed cells as `_parsedCells` (see gfmTableToParsedCellsTag).
  //
  // This supersedes the original AUD-20 "Option A" (serialize → pipe-string → re-parse),
  // which flattened inline markup in cells (#280). Carrying the parsed cells preserves
  // the markup of every cell, header cells included (#478).
  {
    predicate: (node) => node.type === 'table',
    // Where it stands, as every block the gate makes: the export asks the render about it by its place (#836).
    normalize: (node, file, run) => standingWhere(node, gfmTableToParsedCellsTag(node, file, run)),
  },

  // A list, in one shape (#484, part 2; lists.md, "One shape"): Markdown's list becomes the `<list>` tag, and a
  // `<list>` groups its items.
  {
    predicate: (node) => node.type === 'list',
    normalize: (node) => markdownListToTag(node),
  },
  {
    predicate: (node) => isEnscribeTag(node, 'list') && !isGrouped(node),
    normalize: (node, file) => groupListItems(node, file),
  },

  // ─── Group A: sigil tagname rewrite (the tagname↔sigil cipher, lift) ───
  //
  // An authored sigil-form tag (e.g. <# heading #>, <$ x $>) reaches this
  // stage as an enscribeTag whose tagname is the literal sigil token.
  // Rewrite to the canonical eHTML vocabulary name so no downstream stage
  // sees a sigil tagname. Uniform across section sigils and math/code
  // sigils.
  {
    // alias: pure tagname substitution — re-dispatch so a terminal rule keyed on
    // the canonical name (e.g. a frameable lift) still fires (#448).
    alias: true,
    predicate: (node) => isEnscribeTag(node) && isSigilTagname(node.tagname),
    normalize: (node) => {
      node.tagname = SIGIL_TO_TAGNAME[node.tagname];
      return node;
    },
  },

  // ─── Group A1.5: authoring-alias tagname rewrite ──────────────────────
  //
  // Rewrite an authored alias tagname (TAGNAME_ALIASES, defined above) to its canonical
  // eHTML name at the gate, so all downstream tagname-keyed lookups (NUMBERED_TAGNAMES, the
  // handler dispatch, xref-resolution prefixes, JATS export, lift) see the single canonical
  // name. Two families today: `figure → fig` (Phase 3 slice 3b, 2026-05-28; DESIGN.md
  // §"Frameable elements") and `math → display-math` (#466 — the canonical element cannot be
  // named `math`, the reserved MathML tag). Each also has a defensive `shorthand_expansions`
  // vocab alias (which would catch a node that somehow bypassed this gate); the gate rewrite
  // and the vocab alias coexist intentionally.
  //
  // #448: this is an alias — after the tagname flips, the node is RE-DISPATCHED (see
  // normalizeNode) so a terminal rule keyed on the canonical name still fires. Without that,
  // `<figure caption=…>` rendered differently from `<fig caption=…>` (the alias consumed the
  // one normalization slot).
  {
    alias: true,
    predicate: (node) => isEnscribeTag(node) && TAGNAME_ALIASES.has(node.tagname),
    normalize: (node) => {
      node.tagname = TAGNAME_ALIASES.get(node.tagname);
      return node;
    },
  },

  // ─── Group A1.6: a link — <a>'s positional URL → href; a link's words hold no link ───
  //
  // `<a>` takes the link target as its first positional argument:
  // `<a https://example.com | text>`. Promote that positional to the
  // canonical `href` kwarg so downstream schema dispatch maps it like any
  // other attribute (the `href=` kwarg form remains the explicit alternative
  // and wins if both are present). The positional form covers ordinary
  // absolute/relative URLs and query strings unquoted (`?a=1&b=2` parses fine).
  // It does NOT cover: fragment-only targets (`#sec` is parsed as an id, so use
  // `href="#sec"`); and URLs containing `>` or spaces (the parser has no quoted-
  // positional form — use the `href="..."` kwarg).
  //
  // A link's words hold no link (idioms.md, "An address in text is a link"): an address the
  // reader found in the words of a LINK_TAGNAMES tag is words. Both steps leave a node that has
  // had them unchanged, so the rule may meet a node twice.
  {
    predicate: (node) => isEnscribeTag(node) && LINK_TAGNAMES.has(node.tagname),
    normalize: (node) => {
      readLinkTarget(node);
      if (Array.isArray(node.content) && !node.isOpaqueContent) node.content = addressesAsWords(node.content);
      return node;
    },
  },

  // ─── Group A1.7: shorthand expansion (shared map) ─────────────────────
  //
  // Tag shorthands rewrite to their canonical (host) form through the shared
  // `shorthandRegistry` (interpreter/lib/shorthand-expansions.js). Slice 2
  // lifts the book-part family into that map (output-neutral); the DSL
  // families join in slice 3.
  //
  // First-match dispatch is preserved by keeping the condition IN the
  // predicate via `matches()`: a book-part shorthand matches only in book
  // context, exactly as the former inline predicate did. This is what keeps
  // `<glossary>` resolving to its standalone vocab meaning in articles — the
  // predicate does not match there, so `.find()` moves on to glossary's other
  // normalizations (book-part.md L68 vs glossary.md). The kind of document is the run's (`run.kind`), read once from
  // the run's file at the entry point below.
  //
  // #448: alias — a shorthand rewrites the tagname to its host (`csv`→`table`,
  // `mermaid`→`diagram`, book-part families→`book-part`), so the node is
  // RE-DISPATCHED to reach a terminal rule keyed on the host name (the frameable
  // caption lift for `<csv caption=…>`). Latent for the string-content hosts
  // (table/diagram content is opaque, so the lift no-ops either way), but the
  // re-dispatch keeps the shorthand and direct forms identical by construction.
  {
    alias: true,
    predicate: (node, run) =>
      isEnscribeTag(node) &&
      shorthandRegistry.matches(node, run.kind),
    normalize: (node) => shorthandRegistry.expand(node),
  },

  // ─── Group A1.8: display math's environment word in canonical form (#543) ───
  //
  // A display names its LaTeX environment as its leading word, on the named tag (`<math align>`; a math sign takes no
  // word, #482). What
  // each word means is stated once, in core/math-environments.js; here the word is put in
  // the one form every reader then sees (format-words.md, "The math environments"):
  //   - a starred word whose LaTeX form numbers is the word with -numbered (`align*` →
  //     `align -numbered`). With +numbered (or numbered=true) also written, a warning, and
  //     the flag decides. A mathtools star (`matrix*`) is not read: it stays a word, and the
  //     validation below warns about it;
  //   - the default, `equation`, written out, is dropped, so `<math equation>` … `</math>` and
  //     `<$$ … $$>` are one node — only when it is the one positional, so that no other
  //     word moves into its place.
  // Reached after the sigil/alias rules re-dispatch (`$$` and `math` → `display-math`).
  // Whether the word is in the set is the validation's to say (#85, after the walk).
  {
    predicate: (node) => isEnscribeTag(node, 'display-math') && typeof node.positional?.[0] === 'string',
    normalize: (node, file) => canonicalEnvironmentWord(node, file),
  },

  // ─── Group A2: structured-element + <config> kwarg lift ───────────────
  //
  // For any structured-element tag (today: <meta>, <author>, <editor>; registered in
  // @enscribejs/enscribe/core/structured-elements.js): allowlisted kwargs lift to
  // child tags per the per-tag spec, with the lift-time misuse-feedback
  // hints. eHTML carries the child-tag form.
  // For <config>: allowlisted kwargs stay as kwargs (the existing
  // config-discovery shape), with the misuse-feedback hint when a
  // <meta>-shaped kwarg appears on <config>. <config> is not a structured
  // element — its content is processing options, not a record of named
  // document-descriptive fields.
  //
  // Per DESIGN.md §"Structured-data-container tags" + §"Apparatus-tag
  // positioning" + the single-gate principle: each lift is one rule here,
  // not a sniff in a downstream plugin.
  {
    predicate: (node) => isEnscribeTag(node) && isStructuredElement(node.tagname),
    normalize: (node, file) => liftStructuredKwargs(node, file),
  },
  {
    predicate: (node) => isEnscribeTag(node) && CONFIGURATION_TAGS.has(node.tagname),
    normalize: (node, file) => liftConfigKwargs(node, file),
  },
  // ─── Group A2.5: frameable element kwarg → child-tag lift ─────────────
  //
  // Phase 3 slice 3c (2026-05-28). Implements caption-as-content
  // (DD-1 / DD-2; formerly AUD-14). For each frameable element with
  // a lift spec, `caption=` and `title=` kwargs lift to <caption> /
  // <title> child tags. The rest of the kwargs pass through unchanged.
  //
  // The figure handler is upstream of this for one specific case:
  // figure's "pipe content IS the caption" legacy convention. The
  // gate-lift runs AFTER the parser produces the AST, so a
  // `<fig caption="text" | other body>` would now get BOTH a lifted
  // <caption>text</caption> child AND the pipe content. Per the slice
  // 3c design, frameable handlers consume the child-tag <caption> as
  // canonical; the pipe-as-caption fallback applies only when no
  // <caption> child exists. See lib/frameable.js for the precedence.
  //
  // The tagged spelling of a Markdown table, `<table md>…</table>` (#478): the same node as
  // the bare pipe table above, reached from the other side — it has its rows and is given its
  // cells (readMarkdownTableTag). Keyed on the table host's format word, through the host's
  // own format map. It sits AHEAD of the frameable entry because a node gets one terminal
  // rule; it ends by running that lift itself.
  {
    predicate: (node) => isEnscribeTag(node, 'table') && isMarkdownTableFormat(hostFormatWord(node)),
    normalize: (node, file, run) => readMarkdownTableTag(node, file, run),
  },
  {
    predicate: (node) => isEnscribeTag(node) && isFrameable(node.tagname),
    normalize: (node, file) => settleFrameable(node, file),
  },
  // A statement's name is its `<name>` (#850): a `<title>` written inside one, or a second name, is not its name.
  // Flagged on both channels, as a second caption is (`frameable:two-captions`), and its words stay in the statement.
  {
    predicate: (node) => isEnscribeTag(node) && isStatement(node.tagname) && (flagsStatement(node) || namedInItsLine(node)),
    normalize: (node, file) => flagStatement(node, file),
  },
  // A chapter, a part or a section written closed around its text: its closing tag is ignored (#572, #621). One node
  // becomes the tag and its text after it; the tag returned no longer matches (its form is the pipe's).
  {
    predicate: isClosedStructuralTag,
    normalize: (node, file) => readClosedStructuralTag(node, file),
  },
  // A code block's caption or title is not shown, and the run says so (#857); a fence's is said where it is read.
  {
    predicate: (node) => isEnscribeTag(node, 'code-block') && holdsCodeCaption(node),
    normalize: (node, file) => flagCodeBlockCaption(node, file),
  },

  // ─── Group B: bare markdown heading → section ─────────────────────────
  //
  // Depths 1-3 lift to canonical section / sub-section / sub-sub-section.
  // Depths 4-6 pass through as literal <hN> (the named exception).
  {
    predicate: (node) => node.type === 'heading' && node.depth >= 1 && node.depth <= 3,
    normalize: (node) => headingToSection(node),
  },
  {
    predicate: (node) => node.type === 'heading' && PASS_THROUGH_HEADING_DEPTHS.has(node.depth),
    normalize: (node, file) => headingToPassThroughHN(node, file),
  },

  // ─── Group C: recursive inline lift ───────────────────────────────────
  //
  // mdast inline forms → canonical eHTML inline elements. The walker
  // recurses into mdast children so these fire wherever the inline appears
  // (inside a heading, inside an aside's content, inside a paragraph).
  { predicate: (node) => node.type === 'emphasis',    normalize: liftEmphasis    },
  { predicate: (node) => node.type === 'strong',      normalize: liftStrong      },
  { predicate: (node) => node.type === 'delete',      normalize: liftDelete      },
  { predicate: (node) => node.type === 'inlineCode',  normalize: liftInlineCode  },
  { predicate: (node) => node.type === 'link',        normalize: liftLink        },
  { predicate: (node) => node.type === 'break',       normalize: liftHardBreak   },
  { predicate: (node) => node.type === 'html',        normalize: (n, f) => liftRawHtml(n, f) },
  // #407: GFM footnotes / reference-link definitions are not idioms — render literal.
  { predicate: (node) => node.type === 'footnoteReference',  normalize: liftFootnoteReference  },
  { predicate: (node) => node.type === 'footnoteDefinition', normalize: liftFootnoteDefinition },
];

// Combined predicate: true if any entry handles this node.
function isNormalizable(node, run) {
  return NORMALIZATIONS.some((entry) => entry.predicate(node, run));
}

// A cipher/alias rule only SUBSTITUTES the tagname (sigil→canonical, figure→fig,
// shorthand→host); it doesn't finish the node. After such a substitution the node
// must be RE-DISPATCHED so a terminal normalization keyed on the new canonical
// name still fires — otherwise `<figure caption=…>` / `<csv caption=…>` never
// reach the frameable caption lift, because the alias consumed the node's one
// normalization slot (#448). Bounded as a defensive guard against a pathological
// alias cycle: today each alias rewrites to a non-alias name in one step, so the
// loop runs at most one alias hop + one terminal rule.
const MAX_ALIAS_HOPS = 8;

// Dispatch to the matching entry's normalize function.
// `file` is threaded through from the plugin transformer for warning emission, and `run`
// (what this plugin instance was given: the parser a tagged Markdown table is read with).
function normalizeNode(node, file, run) {
  // #412: engine-internal nodes (tagname '__…') are plugin PRODUCTS, not authored tags. They
  // pass through untouched: no authored kwarg allowlist applies to them, and the INTERNAL_REGISTRY
  // renders them. (An importer's loss mark is the vocabulary's <lost>, an ordinary tag, #187.)
  if (isEnscribeTag(node) && node.tagname.startsWith('__')) return node;
  let current = node;
  for (let hop = 0; hop < MAX_ALIAS_HOPS; hop++) {
    const entry = NORMALIZATIONS.find((e) => e.predicate(current, run));
    if (!entry) return current;        // no rule applies → already canonical (e.g. a plain <section>)
    current = entry.normalize(current, file, run);
    if (!entry.alias) return current;  // terminal normalization → done (runs exactly once)
    // else: a tagname substitution — loop to re-dispatch on the new canonical name
  }
  return current;
}

// ─── A setting a tag does not know ─────────────────────────────────────────
//
// Every tag says a setting it does not know, as <config> does (principles.md, "A bad setting is warned about only";
// reply 40-117): one warning at the tag, naming the setting and the ones the tag takes, in the same words on every tag.
// <config> and the structured tags (<meta>, <author>, <editor>) say it where their settings are read (liftConfigKwargs,
// liftStructuredKwargs), and drop it; any other tag says it after the walk, from its vocabulary entry, and the setting
// stays where it is.

/** The one wording of a setting a tag does not know, and its kind. */
function sayUnknownSetting(file, node, tagname, key, accepted, more = '') {
  file?.message?.(
    `<${tagname}> received unknown kwarg '${key}'. Accepted <${tagname}> kwargs: ${accepted.join(', ')}${more}.`,
    node,
    `normalize-to-canonical:unknown-${tagname}-kwarg`,
  );
}

/** The one wording of a setting a tag takes and no step reads yet: its entry's `status: reserved`, or <config>'s
 *  `valued('reserved')` (interpreter.md, "A setting not built yet"; reply 39-121). `written` is the setting as written. */
function sayNotBuiltYet(file, node, tagname, key, written) {
  file?.message?.(`\`<${tagname} ${written}>\`: \`${key}\` is accepted, and not built yet: it changes nothing.`, node,
    'normalize-to-canonical:not-built-yet');
}

/**
 * The settings a tag takes, by its vocabulary entry: its settings (`kwargs`), its switches (`booleans`) and the names
 * of its words (`positional[].name`, a word's named spelling). Null for a tag with no entry, and for <config> and the
 * structured tags, which say an unknown setting where they read theirs.
 */
const settingsOf = (tagname) => {
  if (CONFIGURATION_TAGS.has(tagname) || isStructuredElement(tagname)) return null;
  const attributes = VOCABULARY[tagname]?.enscribe_attributes;
  if (!attributes) return null;
  return new Set([
    ...Object.keys(attributes.kwargs ?? {}),
    ...Object.keys(attributes.booleans ?? {}),
    ...(Array.isArray(attributes.positional) ? attributes.positional.map((word) => word?.name).filter(Boolean) : []),
  ]);
};
const SETTINGS = new Map(Object.keys(VOCABULARY).map((tagname) => [tagname, settingsOf(tagname)]).filter(([, set]) => set));

/** The settings and switches of a tag that its entry marks `status: reserved`: taken, and read by no step yet. */
const NOT_BUILT = new Map([...SETTINGS.keys()].map((tagname) => {
  const attributes = VOCABULARY[tagname].enscribe_attributes;
  const entries = [...Object.entries(attributes.kwargs ?? {}), ...Object.entries(attributes.booleans ?? {})];
  return [tagname, new Set(entries.filter(([, entry]) => entry?.status === 'reserved').map(([key]) => key))];
}));

/** The tags whose words are a sealed document of their own (a minipage): they take a document's settings on their tag,
 *  which the box's step reads, and says where a setting holds for the whole document (config-helpers.js,
 *  readBoxSettings; minipage.md, "What a minipage takes on its tag"). */
const TAKES_DOCUMENT_SETTINGS = new Set([...SETTINGS.keys()].filter((tagname) => VOCABULARY[tagname].content?.becomes === 'sealed-subdocument'));

/** Say each setting and each switch of a tag that its entry does not list, and each one it lists as not built yet
 *  (after the walk, so the tag is canonical). */
function validateSettings(node, file) {
  const known = SETTINGS.get(node.tagname);
  if (!known) return;
  const kwargs = node.kwargs ?? {};
  const booleans = node.booleans ?? {};
  for (const key of [...Object.keys(kwargs), ...Object.keys(booleans)]) {
    if (!known.has(key) && TAKES_DOCUMENT_SETTINGS.has(node.tagname) && isConfigKwarg(key)) continue;
    if (!known.has(key)) sayUnknownSetting(file, node, node.tagname, key, [...known]);
    else if (NOT_BUILT.get(node.tagname).has(key)) {
      sayNotBuiltYet(file, node, node.tagname, key, Object.hasOwn(kwargs, key) ? `${key}=${kwargs[key]}` : `${booleans[key] ? '+' : '-'}${key}`);
    }
  }
}

// ─── Host accept-set validation (issue #85) ─────────────────────────────────
//
// After canonicalization, every host element carries its format word as the
// leading positional (`<table csv>`, `<diagram mermaid>`, `<library bibtex>`).
// `HOST_ACCEPT_SETS` (interpreter/lib/host-accept-sets.js) is the authority for
// which format words each host admits. This pass promotes that map from inert
// data to a validation gate: a host carrying a format word outside its
// accept-set gets a located, non-fatal diagnostic (via `file.message`, which
// carries the node's source position) — and the document STILL RENDERS. The
// host handler's own fallback produces visible output (e.g. `<diagram bogus>`
// renders an `enscribe-error` span). Validation never aborts and never mutates
// the tree; it is purely observational.
//
// `data` is deliberately NOT validated here. It carries no format word of its
// own — it is a storage container for `<library>` blocks. Its accept-set (still
// declared in `host-accept-sets.js`, mirroring `library`) governs the payload
// languages of the libraries it holds, and those are validated when each inner
// `<library>` node is visited. The hosts checked here are exactly the ones
// whose leading positional IS a format word.
// Exported for the test of the vocabulary's tag fields (test/tag-fields.test.js), which holds it to them.
export const FORMAT_WORD_HOSTS = ['table', 'diagram', 'library', 'display-math'];

// Read a host's format word the SAME way its handler reads it, so validation
// can never disagree with dispatch:
//   - table   (handlers/table.js):   node.positional[0]
//   - diagram (handlers/diagram.js): node.positional[0]
//   - library (plugins/library-load.js): node.positional[0]
//   - display-math (handlers/math.js): node.positional[0], the environment word (#543)
// A word's named spelling (`<library format=bibtex>`) is the word by then (readPositionalNames).
// Returns null when no format word is present (the host uses its default —
// e.g. a `<table>` with no format word, the raw-HTML escape hatch). If a handler's format
// accessor ever changes, update this in lockstep.
export function hostFormatWord(node) {
  const positional = node.positional?.[0];
  return positional != null && positional !== '' ? positional : null;
}

// A list's word is its kind (list.md, `type`): `ordered`, or none for a bulleted list. Any other word names no kind, and
// the run says so (design-flags-one-way-4.md, section 3). A letter or numeral HTML's `type` gives an `<ol>` is the
// marker's style in Enscribe, `marker=` (lists.md), and the message names it.
const HTML_LIST_TYPES = { a: 'lower-alpha', A: 'upper-alpha', i: 'lower-roman', I: 'upper-roman', 1: 'decimal' };
function validateListKind(node, file) {
  if (typeof file?.message !== 'function') return;
  for (const word of node.positional ?? []) {
    if (typeof word !== 'string' || isListKindWord(word)) continue;
    const marker = Object.hasOwn(HTML_LIST_TYPES, word) ? `; for the marker's style, write \`marker=${HTML_LIST_TYPES[word]}\`` : '';
    file.message(`\`<list>\`: \`${word}\` is not a kind of list (\`type\`): a list is \`ordered\`, or bulleted with no word${marker}.`,
      node, 'normalize-to-canonical:list-kind');
  }
}

// #817 (idioms.md, "What the run says where a form is not read"): a `\label{…}` in a formula's words is LaTeX's, and
// Enscribe does not read it: in Enscribe a label goes on the tag. The formula is drawn as before; the tip names the
// label and the form to write, with the formula's own tag (a math sign takes no label), once in a file with the
// count of the others.
function sayLabelInMath(node, file) {
  if (typeof file?.message !== 'function' || typeof node.content !== 'string') return;
  for (const [, label] of node.content.matchAll(/\\label\{([^}\n]*)\}/g)) {
    sayTipOnce(file, 'math-label', tipText('math-label', { label, tag: node.tagname }, { plain: false }),
      { node, origin: 'math:label-inside', seen: [node, `math-label:${label}`] });
  }
}

/**
 * #832 (render-quality RQ-FRM-M11): what a figure's `width` and `align` cannot do is said once, here; the figure's
 * handler writes only a width that is one (pictureWidth, the one statement). A figure has a picture when it has a
 * `src`, as the handler reads it. With none, a width or an align is said first, whatever it says; with one, a width
 * that is not a width, and a width beside align=full-width (the column's width), which is not used. No-op without a
 * `file`, as the format-word check below.
 */
function validatePicturePlace(node, file) {
  if (!file || typeof file.message !== 'function') return;
  const { width, align, src } = node.kwargs ?? {};
  if (!src) {
    if (width != null) file.message(`<fig>: the width "${width}" sizes a picture, and this figure has none.`, node, 'fig:width-without-picture');
    if (align != null) file.message(`<fig>: the align "${align}" places a picture, and this figure has none.`, node, 'fig:align-without-picture');
  } else if (width != null && pictureWidth(width) == null) {
    file.message(
      `<fig>: the width "${width}" is not a width (a share of the column such as 50%, or a length such as 5cm or ` +
      '300px), so the picture keeps its own size.',
      node,
      'fig:not-a-width',
    );
  } else if (width != null && align === 'full-width') {
    file.message(`<fig>: align=full-width makes the picture as wide as the column, so the width "${width}" is not used.`, node, 'fig:width-beside-full-width');
  }
}

// Validate one host node's format word against its accept-set. Emits a located,
// non-fatal diagnostic on a miss; renders regardless. No-op without a `file`
// (the gate is sometimes run file-less in unit tests).
function validateHostAcceptSet(node, file) {
  const format = hostFormatWord(node);
  if (format == null) return;                            // no format word → nothing to check
  if (hostAcceptsLanguage(node.tagname, format)) return; // in the accept-set → valid
  if (file && typeof file.message === 'function') {
    const accepted = [...(HOST_ACCEPT_SETS.get(node.tagname) ?? [])].join(', ');
    file.message(
      `<${node.tagname}>: "${format}" is not an accepted ${node.tagname} format ` +
      `(accepted: ${accepted}). Rendering anyway.`,
      node,
      // C2 (#437): name the located host-accept-set warning (was anonymous). The diagram
      // unknown-engine case rides this — the visible marker is the handler's [role=alert] block.
      'host:unaccepted-format',
    );
  }
}

/**
 * Unified mdast-transform plugin — the normalize-to-canonical gate.
 *
 * Runs once over the tree, coercing every authored form to its canonical
 * eHTML shape. After this stage no downstream stage handles a non-
 * canonical form.
 *
 * Exported under two names: `enscribeNormalizeToCanonical` is the new
 * canonical name; `enscribeNormalizeMarkdown` is retained as a backward-
 * compat alias for any external consumer that imported the previous name.
 *
 * @returns {(tree: object, file: object) => void}
 */
// ─── On/off settings (#219, #977, #985; shorthand-syntax.md, "Boolean argument naming") ───────
//
// The parser parses a bare attribute name (no `=value`, no `+`/`-` sign) as a POSITIONAL: `<config toc>` →
// positional ['toc']. A bare word is never an on/off setting (Ariel, 29 December 2026: "toc by itself is ambiguous"):
// one that names a flag of the tag sets nothing and is said, and any other stays a positional word. The sign and
// `name=true|false` are the flag, kept in `node.booleans` on every tag. Runs per node before the rule walk's
// dispatch (and so before config discovery, structuring and numbering): a parse-level fact, so static and live agree.

// Where a tag's on/off settings are declared, the one place the config-vs-element decision is made (#235/F2), by the
// category-derived CONFIGURATION_TAGS identity (R5/F1): a `<config>`'s are its `boolean()` settings (CONFIG_KWARGS), an
// element's its vocabulary entry's `booleans:`. Every flag of every tag is kept in one place, `node.booleans`
// (promoteNodeBareBooleans; shorthand-syntax.md, "Boolean argument naming").
function booleanHome(tagname) {
  return CONFIGURATION_TAGS.has(tagname) ? 'config' : 'element';
}

/**
 * The name the vocabulary is asked about for a tag as written, when its words are read before the gate runs: a sign's
 * element (`##` is `sub-section`), as an alias is a key of its own target's entry (#554); every other name as written.
 * A shorthand is not looked through (rule 1 of the walk below: it injects words of its own).
 */
const elementAsWritten = (tagname) => (isSigilTagname(tagname) ? SIGIL_TO_TAGNAME[tagname] : tagname);

/**
 * The vocabulary entry's attributes of a tag as written (elementAsWritten), the lookup the gate's reading of a tag's
 * words asks: a shorthand (`<csv>`, `<appendix>`) has none, so its words stay its own.
 */
const attributesAsWritten = (tagname) => VOCABULARY?.[elementAsWritten(tagname)]?.enscribe_attributes;

/** A document read as an article: the kind a reader of a tag gives when it knows no other. */
const IN_AN_ARTICLE = Object.freeze({ isBook: false });
/** A document read as a book, or a book's part: the kind the gate's run gives its rules there. */
const IN_A_BOOK = Object.freeze({ isBook: true });

/**
 * Is `name` one of `tagname`'s on/off settings? The one answer, which the gate, the walk of the source's parts, the
 * settings panel's rewrite and the reader of a document written in HTML ask: a `<config>`'s flags are its `boolean()`
 * settings (CONFIG_KWARGS), an element's its vocabulary entry's `booleans:` (shorthand-syntax.md, "Boolean argument
 * naming"). A tag's flags are those of the tag the gate makes of it in a document of this kind (canonicalTagnameIn, the
 * gate's own registry of shorthands; reply 144 to session 29): a sign's element, an alias's, a shorthand's host where it
 * expands. A shorthand that does not expand here (`<chapter>` in an article) has no entry, and no flags.
 * @param {string} tagname - as written
 * @param {string} name
 * @param {{ isBook: boolean }} [ctx] - the kind of document; with none, an article's
 */
export function isKnownBoolean(tagname, name, ctx = IN_AN_ARTICLE) {
  const element = canonicalTagnameIn(tagname, ctx);
  if (booleanHome(element) === 'config') return isBooleanConfigKwarg(name);
  return Boolean(VOCABULARY?.[element]?.enscribe_attributes?.booleans?.[name]);
}

/**
 * Where a link leads, when its first word says it: an `<a>` with no `href=` leads to its first positional (Group A1.6),
 * a URL or a page's name. The one statement of that rule, which the flags' promotion and the link's own step both ask.
 * @returns {string|undefined}
 */
function linkTarget(node) {
  return node.tagname === 'a' && node.kwargs?.href == null && (node.positional?.length ?? 0) > 0 ? node.positional[0] : undefined;
}

/**
 * A link read as where it leads: its first word, where `linkTarget` says it is the link's target, becomes its `href`,
 * placed after the attributes written beside it. The gate's link step calls it, and so does the writer, which asks
 * whether a link written with its address first reads back as itself (lift-lower-round-trip.md, "A link's address as
 * its first word"). Changes the node it is given, and returns it.
 */
export function readLinkTarget(node) {
  const target = linkTarget(node);
  if (target !== undefined) {
    node.kwargs = { ...node.kwargs, href: target };
    node.positional = node.positional.slice(1);
  }
  return node;
}

/**
 * Whether the bare word `word`, one of `node`'s positionals, names one of its flags (#219): the tag the gate makes of it
 * lists it as a flag (isKnownBoolean, in a document of this kind: `<csv numbered>`'s is `<table>`'s). A link's first word
 * is where it leads (linkTarget), never a flag: `<a download>` is a link to the page named download, and the flag is
 * written `+download` (#824). The gate's promotion asks it; so does the walk of the source's parts
 * (lib/source-constructs.js), which reads a tag before the gate does.
 *
 * @param {object} node - an enscribeTag as written
 * @param {unknown} word
 * @param {{ isBook: boolean }} [ctx] - the kind of document; with none, an article's
 * @returns {boolean}
 */
export function isBareFlag(node, word, ctx = IN_AN_ARTICLE) {
  return typeof word === 'string' && word !== linkTarget(node) && isKnownBoolean(node.tagname, word, ctx);
}

/**
 * A tag's language, as the gate reads it: the argument its vocabulary entry marks `role: language` (a code box's first
 * word after its flags, a `<code>`'s `language` setting), on a tag as written or as the gate leaves it. The code renders
 * and the walk of the source's parts ask it (source-constructs.md, "Enscribe's source on a page"); it names no tag.
 *
 * @param {object} node - an enscribeTag
 * @returns {string|null}
 */
export function languageOf(node) {
  const entry = VOCABULARY[canonicalTagname(node.tagname)]?.enscribe_attributes;
  if (!entry) return null;
  const at = (entry.positional ?? []).findIndex((p) => p?.role === 'language');
  if (at >= 0) {
    const word = (node.positional ?? []).filter((w) => !isBareFlag(node, w))[at];
    if (typeof word === 'string') return word;
  }
  for (const [name, def] of Object.entries(entry.kwargs ?? {})) {
    if (def?.role === 'language' && typeof node.kwargs?.[name] === 'string') return node.kwargs[name];
  }
  return null;
}

/**
 * The kind of a document written as its `<meta>`'s first word (meta.md, "Where `<meta>` appears"; Ariel, 31 December
 * 2026): `<meta book>` is `<meta type=book>`, the word winning as a word written does (classifyDocType, which reads the
 * kind before the gate, reads it so). The gate writes it as `type=`, so each step after it reads `type=`, and `enscribe
 * lift` writes it.
 * LIFESPAN: if `lift` is to write the word, as it writes `<table csv>` (a question for Ariel, reply 42-105's hand-over),
 * meta.md takes a `positional` item named `type`, readPositionalNames writes `type=` as the word, and this goes.
 * @param {object} node - an enscribeTag as written
 */
function kindWordAsType(node) {
  if (node.tagname !== 'meta' || !Array.isArray(node.positional)) return;
  const kind = kindWritten(node);   // the one reading of the kind a <meta> writes (classify-doc-type.js)
  const at = node.positional.indexOf(kind);
  if (at < 0) return;
  node.kwargs = { ...(node.kwargs ?? {}), type: kind };
  node.positional = node.positional.filter((_, i) => i !== at);
}

/**
 * The format word of a tag as written, as the gate reads it: after the bare names of its flags are set aside and its
 * words' named spellings read as words (promoteNodeBareBooleans, readPositionalNames), the first of its words that is
 * left (hostFormatWord). For a reader of the tag before the gate (the walk of the source's parts): `<table numbered md>`'s
 * format word is `md`, and so is `<table format=md>`'s.
 *
 * @param {object} node - an enscribeTag as written
 * @returns {string|null}
 */
export function writtenFormatWord(node) {
  const read = { ...node, kwargs: { ...node.kwargs }, positional: (node.positional ?? []).filter((word) => !isBareFlag(node, word)) };
  readPositionalNames(read);
  return hostFormatWord(read);
}

/**
 * The positional item of a tag (its vocabulary entry's `positional`) that lists `word` among its `values`, as the tag is
 * written; undefined for none.
 */
function positionalItemListing(tagname, word) {
  const items = attributesAsWritten(tagname)?.positional ?? [];
  return items.find((item) => Array.isArray(item?.values) && item.values.includes(word));
}

/**
 * A positional word's named spelling is the word (shorthand-syntax.md, "A positional word's named spelling"), by one rule
 * for every item of a tag's vocabulary entry that names a word (its `kind`): `<table format=csv>` is `<table csv>`, `<list
 * type=ordered>` is `<list ordered>`, and `<code-block language=python>` is `<code-block python>`, an item with no list
 * of values (#1143). A link's first word is an address, not a word, and its one form is `href=`, which the link's own
 * step makes (`linkTarget`).
 * The word goes at the item's place among the tag's words. Where a word of the item is written already (one of its
 * values; for an item with no list, the word at its place), the two are one setting given twice: the one written first
 * stands, and the run says the other is not used; one value written both ways is said by nothing. A value the item does
 * not list goes too, so that the check of the word says so (`<table format=xml>` is `<table xml>`). The item's `default`
 * is not kept: `<list unordered>` is `<list>`. A shorthand has no entry (attributesAsWritten): its words are its own
 * (`<csv format=tsv>` is no `<table csv tsv>`).
 *
 * @param {object} node - an enscribeTag as written
 * @param {object} [file] - the run's file, whose message a word given twice is
 */
function readPositionalNames(node, file) {
  const items = attributesAsWritten(node.tagname)?.positional ?? [];
  items.forEach((item, at) => {
    if (!item?.name || item.kind !== 'word') return;
    const value = node.kwargs?.[item.name];
    if (typeof value === 'string' && value !== '') {
      delete node.kwargs[item.name];
      const words = [...(node.positional ?? [])];
      const written = Array.isArray(item.values) ? words.findIndex((word) => item.values.includes(word)) : (at < words.length ? at : -1);
      if (written < 0) words.splice(Math.min(at, words.length), 0, value);
      else if (words[written] !== value) {
        const settingFirst = writtenBeforeWord(node, item.name, written);
        const [kept, unused] = settingFirst ? [`${item.name}=${value}`, words[written]] : [words[written], `${item.name}=${value}`];
        if (settingFirst) words[written] = value;
        file?.message?.(`\`<${node.tagname}>\` gives \`${item.name}=\` twice; the first, \`${kept}\`, stands, and \`${unused}\` is not used.`,
          node, 'normalize-to-canonical:given-twice');
      }
      node.positional = words;
    }
    if (item.default != null && Array.isArray(node.positional)) node.positional = node.positional.filter((word) => word !== item.default);
  });
}

/**
 * Whether a tag's setting `name=` is written before its word number `n`, by the parser's record of the opener's parts
 * (`constructs`: a word is `positional` with its `n`, a setting's value `setting-value` with its `name`). A tag with no
 * record (one an importer or the reader of a document written in HTML makes) has its word first.
 */
function writtenBeforeWord(node, name, n) {
  const parts = Array.isArray(node.constructs) ? node.constructs : [];
  const setting = parts.findIndex((part) => part?.kind === 'setting-value' && part.name === name);
  const word = parts.findIndex((part) => part?.kind === 'positional' && part.n === n);
  return setting >= 0 && word >= 0 && setting < word;
}

/**
 * Put a node's on/off settings in their one place, `node.booleans`, `true` or `false`, on every tag, a `<config>`'s
 * included (shorthand-syntax.md, "Boolean argument naming"; Ariel, 29 December 2026). A flag is a name the tag lists as
 * one (isKnownBoolean), by the tag the gate makes of it in this kind of document (`kind`, the run's): a shorthand's
 * host's (`<appendix numbered=false>`). `name=true` and `name=false` are the flag, and a sign written beside them wins. A bare word that
 * names one of the tag's flags is never the flag: it sets nothing, and one warning names the tag, its line and the
 * spelling to write. A signed name that is a value of one of the tag's positional words (`<list +ordered>`) is not a
 * flag either: it sets nothing, and is said. Any other signed name is kept as it was written.
 *
 * @param {object} node - an enscribeTag as written
 * @param {object} [file] - the run's file, whose messages these are
 */
function promoteNodeBareBooleans(node, file, kind) {
  for (const [name, value] of Object.entries(node.kwargs ?? {})) {
    if (value !== 'true' && value !== 'false' && typeof value !== 'boolean') continue;
    if (!isKnownBoolean(node.tagname, name, kind)) continue;
    node.booleans = node.booleans ?? {};
    if (!Object.hasOwn(node.booleans, name)) node.booleans[name] = value === true || value === 'true';
    delete node.kwargs[name];
  }
  // A value of one of the tag's words written as a flag, signed or with `=true|false` (`<list +ordered>`, `<list
  // ordered=true>`), is not one.
  const asFlags = [
    ...Object.entries(node.booleans ?? {}).map(([name, on]) => ({ name, on, home: 'booleans', written: `${on ? '+' : '-'}${name}` })),
    ...Object.entries(node.kwargs ?? {}).filter(([, value]) => value === 'true' || value === 'false')
      .map(([name, value]) => ({ name, on: value === 'true', home: 'kwargs', written: `${name}=${value}` })),
  ];
  for (const { name, on, home, written } of asFlags) {
    if (isKnownBoolean(node.tagname, name, kind)) continue;
    const item = positionalItemListing(node.tagname, name);
    if (!item) continue;
    const tag = node.tagname;
    const instead = on ? `\`<${tag} ${name}>\` or \`<${tag} ${item.name}=${name}>\``
      : item.default != null ? `\`<${tag}>\` or \`<${tag} ${item.name}=${item.default}>\``
        : `\`${item.name}=\` with another of its values`;
    file?.message?.(`\`<${tag} ${written}>\`: \`${name}\` is a value of \`${item.name}\`, not an on/off setting; write ${instead}.`,
      node, 'normalize-to-canonical:value-as-flag');
    delete node[home][name];
  }
  readPositionalNames(node, file);
  kindWordAsType(node);
  const positional = node.positional;
  if (!Array.isArray(positional) || positional.length === 0) return;
  const remaining = [];
  for (const p of positional) {
    if (isBareFlag(node, p, kind)) {
      file?.message?.(`\`<${node.tagname} ${p}>\`: a bare \`${p}\` sets nothing; write \`+${p}\`, or \`${p}=true\`.`, node, 'normalize-to-canonical:bare-flag');
    } else {
      remaining.push(p);
    }
  }
  node.positional = remaining;
}

// ─── Wave-1 walk merge: promotion (#219, was its own full pre-walk) rides the rule walk ──
//
// The former promoteBareBooleans full walk and the walkNormalize rule walk visited the
// same nodes back to back; their 1→2 dependence is strictly PER-NODE (promotion mutates
// only the node's own positional/kwargs/booleans; every NORMALIZATIONS rule reads only
// the dispatched node), so one walk with an ordered promote-then-dispatch per-node hook
// is byte-identical. Two order rules the pair encodes, both load-bearing:
//   1. Promote BEFORE dispatch, per node, on the tag as written — isKnownBoolean reads its flags
//      by the tag the gate will make of it (canonicalTagnameIn: a sign's element, an alias's, a
//      shorthand's host, so `<csv numbered>` is read as `<table numbered>`; reply 144 to session
//      29), while its words are its own. Promoting after a shorthand's expansion would read the
//      format word it injects (`<table csv …>`) among the author's words.
//   2. Replacement nodes are never re-processed (walkNormalize's 1-to-1 path advances
//      past them), so injected format positionals are never promotion candidates —
//      unchanged from the two-walk shape, where walk 1 had already finished.

// ─── A line break in a value (escape-rules-spec.md, "Escapes in attributes"; #573) ──────
//
// A quoted value is read on one line, so a line break in one has no spelling; Pandoc and Quarto
// read one in a value as a space. The gate reads it as a space wherever a tree meets it, an
// imported tree's included, so the page an import shows and the file it writes agree, and says so
// once for each value (a setting's, or an item of a list), naming the tag and the setting. An
// engine-internal tag (`__…`) is a plugin's product, not a value anyone wrote: its message may
// run to several lines, and it is left as it is, as the dispatch leaves it (normalizeNode).

const LINE_BREAK = /\r\n|\r|\n/g;
const holdsLineBreak = (v) => typeof v === 'string' && /[\r\n]/.test(v);
const isAuthoredTag = (node) => isEnscribeTag(node) && !node.tagname.startsWith('__');

function hasLineBreakInValue(node) {
  return Object.values(node.kwargs ?? {}).some(holdsLineBreak)
    || (node.positional ?? []).some((p) => Array.isArray(p) && p.some(holdsLineBreak));
}

function valuesOnOneLine(node, file) {
  const say = (where) => file?.message?.(
    `The line break in ${where} of \`<${node.tagname}>\` becomes a space.`,
    node, 'normalize-to-canonical:line-break-in-value');
  for (const [key, v] of Object.entries(node.kwargs ?? {})) {
    if (!holdsLineBreak(v)) continue;
    node.kwargs[key] = v.replace(LINE_BREAK, ' ');
    say(`the setting \`${key}\``);
  }
  for (const list of node.positional ?? []) {
    if (!Array.isArray(list)) continue;
    list.forEach((v, i) => {
      if (!holdsLineBreak(v)) return;
      list[i] = v.replace(LINE_BREAK, ' ');
      say('an item of a list');
    });
  }
}

/** Merged predicate: any node the gate must visit — an opener left without its closer (leftWithoutCloser), a tag whose
 *  flags and words it reads (an enscribeTag carrying words, flags or settings: promoteNodeBareBooleans), a value
 *  holding a line break, and/or a normalization rule. */
function needsGateVisit(node, run) {
  return leftWithoutCloser(node)
    || (isEnscribeTag(node) && ((node.positional?.length ?? 0) > 0 || Object.keys(node.booleans ?? {}).length > 0
      || Object.keys(node.kwargs ?? {}).length > 0 || node.writtenTwice !== undefined))
    || (isAuthoredTag(node) && hasLineBreakInValue(node))
    || (isEnscribeTag(node) && hasRetiredName(canonicalTagname(node.tagname)))
    || (isEnscribeTag(node) && childrenReadFromSettings(node).length > 0)
    || isNormalizable(node, run);
}

/**
 * An opener with no closer whose tag holds words and that gives it nothing else to show (#1096; shorthand-syntax.md,
 * "An opener with no closer"): the grammar read it as a whole tag with no words (`<b>`), but its words never came. One
 * written with its bar or its slash (`<b | >`, `<b/>`) is whole as written. Asked of the tag's canonical name.
 */
function leftWithoutCloser(node) {
  if (!isEnscribeTag(node) || node.form !== 'short' || node.content != null || node.selfClosing) return false;
  return !wholeWithoutCloser(canonicalTagname(node.tagname), node);
}

/** Such an opener as every opener left open is: its flag, with the one warning its handler says. */
function asLeftOpen(node) {
  return { ...node, type: 'enscribeTagError', form: 'long', content: '', error: NO_CLOSING_TAG, opener: `<${node.tagname}${node.rawArgs ?? ''}>` };
}

/**
 * The settings a tag reads in more than one form, written in their one form, so a step after the gate reads one (cause 6
 * of review 4): every retired spelling, by the vocabulary's one field (lib/retired-spellings.js), then a note's place,
 * whose word is checked (lib/note-place.js). By the name the gate gives the tag.
 */
function settingsInOneForm(node, file) {
  const say = (words, at, origin) => file?.message?.(words, at, origin);
  const tag = canonicalTagname(node.tagname);
  retiredSpellingsInOneForm(node, tag, say);
  if (tag === 'note') checkNotePlace(node, say);
}

/**
 * A setting written twice in one opener, and an id given twice (shorthand-syntax.md, "Attribute forms"): the grammar kept
 * the first and recorded each later one (`writtenTwice`); the run is told each, once, where the tag stands. By the name
 * the tag is written with, as the author wrote it.
 */
function sayWrittenTwice(node, file) {
  for (const again of node.writtenTwice ?? []) {
    const what = again.kind === 'id' ? 'an id is' : `\`${again.name}\` is`;
    file?.message?.(`${node.tagname} — ${what} written twice in this tag; the first, \`${again.standing}\`, stands, and this one is not used.`,
      node, 'setting:written-twice');
  }
  delete node.writtenTwice;
}

/** Merged per-node process: values on one line, promote (pre-alias, rule 1 above), the settings in their one form, then
 *  dispatch. A node with no rule returns itself — walkNormalize's identity-splice path,
 *  whose descent is identical to the non-match branch. */
function promoteThenNormalize(node, file, run) {
  if (leftWithoutCloser(node)) return asLeftOpen(node);
  if (isAuthoredTag(node)) valuesOnOneLine(node, file);
  if (isEnscribeTag(node)) {
    sayWrittenTwice(node, file);
    promoteNodeBareBooleans(node, file, run.kind);
    settingsInOneForm(node, file);
  }
  return isNormalizable(node, run) ? normalizeNode(node, file, run) : node;
}

/**
 * @param {object} [options]
 * @param {import('unified').Processor} [options.processor] The document's inner parser: the
 *   processor `remarkRecursiveContent` reads a string of words with (with the Markdown register
 *   on). The gate reads a tagged Markdown table's rows with it (#478). Every assembly of the
 *   pipeline passes it; a gate built without it throws when it meets a `<table md>`.
 */
export function enscribeNormalizeToCanonical(options = {}) {
  const processor = options.processor ?? null;
  // What the rules are handed besides the node and the file.
  const run = {
    processor,
    // The reader of a Markdown table's cell's words (lib/parse-inline.js, makeCellWordsReader), for a `<table md>`'s
    // rows, which the gate reads (#1077, #898; interpreter.md §3.1.5). The pipeline hands it; the gate builds none.
    readCellWords: options.readCellWords ?? null,
  };
  return function normalizeToCanonical(tree, file) {
    // What the rules are handed for this file: the plugin's own (`run`), and the kind of document, read once from the
    // run's file, which enscribeDocTypeResolve set (cause 11 of review 4; design-kind-in-the-run-1.md). A book-part
    // shorthand becomes a part only in a book (Group A1.7), and a tag's flags are those of the tag the gate makes of it
    // in this kind of document. It is this run's alone: a run of the gate inside it (a reader it asks) reads its own.
    const here = { ...run, kind: isBookDocType(file?.data?.[ENSCRIBE_DOC_TYPE] ?? 'article') ? IN_A_BOOK : IN_AN_ARTICLE };
    // What is shown as typed, said from its words, before the rules carry a cell that holds only words as its text: an
    // HTML opener left open (#1063; shorthand-syntax.md, "An HTML opener left open"), a tag its place does not read
    // ("What each place reads").
    sayWarnings(tree, file);
    // #219 + the rule walk, ONE traversal (see the merge header above).
    walkNormalize(tree.children ?? [], (node) => needsGateVisit(node, here), (node) => promoteThenNormalize(node, file, here));
    // #85: validate host format words against their accept-sets. Runs AFTER
    // canonicalization so gate shorthands (e.g. `<csv>` → `<table csv>`) have
    // already injected their format positional. Observe-only — `discover`
    // never mutates the tree, and host content is opaque so the walk does not
    // descend into payloads.
    const hostValidators = new Map([
      ...FORMAT_WORD_HOSTS.map((host) => [host, (node) => validateHostAcceptSet(node, file)]),
      // #832: a figure's width and align, checked in the same walk (a figure has no format word).
      ['fig', (node) => validatePicturePlace(node, file)],
      // A list's word is its kind; any other word is said.
      ['list', (node) => validateListKind(node, file)],
    ]);
    // A setting a tag does not know, on every tag, in the same walk.
    for (const tagname of SETTINGS.keys()) {
      const before = hostValidators.get(tagname);
      hostValidators.set(tagname, (node) => { before?.(node); validateSettings(node, file); });
    }
    // #817: a label typed inside the mathematics is not a label; the tip says so, in the same walk.
    for (const math of ['display-math', 'inline-math']) {
      const before = hostValidators.get(math);
      hostValidators.set(math, (node) => { before?.(node); sayLabelInMath(node, file); });
    }
    discover(tree, hostValidators);
    // #817: the tips for the Markdown forms no register reads, from the author's words as the gate leaves them.
    sayMarkdownTips(tree, file);
  };
}

// Backward-compat alias for the previous export name.
export const enscribeNormalizeMarkdown = enscribeNormalizeToCanonical;
