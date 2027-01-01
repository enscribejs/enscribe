// Master-document assembler (#190; design of record: notes/specs/master-document.md).
//
// Parse a master document, resolve its `src` child references — `<section src>`
// (article) and any book-part src entry `<chapter src>` / `<preface src>` /
// `<appendix src>` / … (book) — by loading + parsing each child file, and stitch
// the children into the structure in document order, producing ONE flat mdast tree
// the existing interpreter pipeline structures and renders.
//
// Document-class-agnostic: the assembler imposes NO wrapper. It passes the
// master's `<meta>` through and emits a flat list of markers + child bodies; the
// pipeline's enscribeDocTypeResolve reads `<meta type>` and the structuring plugins
// build the wrapper (`<article>` for an article, `<book>` + front/body/back for a
// book). So a `<meta type="book">` master assembles into the SAME tree a single-file
// book produces — verified tree/HTML/BITS byte-identical (Slice B Phase-0, #190).
//
// Cross-file numbering + cross-references need NO assembler change: because the
// assembler emits ONE tree, the existing tree-based numbering and xref-resolution
// plugins — run by the pipeline over the assembled tree — number figures/sections
// (per-chapter in a book) and resolve <xref> to targets wherever they live (an
// unresolved cross-reference renders a visible marker).
//
// Cross-file citation registry merge IS done here (#190): a child's <data><library>
// survives assembly (hoisted, not stripped), its src kept as written and read from the
// child's folder (master-document.md §Path resolution, "A name is read where it stands"),
// so every library — the master's and any per-chapter ones — joins the ONE project-wide
// registry buildCitationIndex builds over the assembled tree (master-document.md §Citations).
//
// The placement markers <endnotes> and <bibliography> pass through assembly where they stand,
// and are placed after the chapters are formed (#190, #998). Deferred (NOT done here): the
// <toc> placement marker, which leaves a placeholder (DEFERRED_MARKERS, below).

import { isEnscribeTag } from '../core/tag.js';
import { DIRECTIVES } from '../core/directives.js';
import { composeRel, lookedForFromTheTop, partNotRead, pathFromTheTop } from '../core/paths.js';
import { placesInFile } from '../core/content-places.js';
import { walkNormalize } from '../core/walkers/walk-normalize.js';
import { readFailureReason, FILE_NOT_FOUND } from '../core/read-failure.js';
import { BOOK_PART_SHORTHANDS } from '../interpreter/plugins/normalize-to-canonical.js';
import { endsABookPart } from '../interpreter/lib/back-matter.js';
import {
  SECTION_TAGNAMES, titleOfMeta, titlesOutsideMeta, TITLE_OUTSIDE, TITLE_OUTSIDE_RULE, secondTitleOfAPart, SECOND_TITLE_OF_A_PART_RULE,
} from '../interpreter/lib/section-kinds.js';
import { markAsTyped, typedParagraphNode } from '../core/as-typed.js';
import { typedWords, wordsNotReadSentence, WORDS_NOT_READ_RULE } from '../core/words-not-read.js';
import { titleBlockOf } from '../interpreter/lib/classify-doc-type.js';
import { plainWords } from '../interpreter/lib/plain-words.js';

// The tagnames that, carrying a `src`, name a file (master-document.md §Structure entries): exactly the
// structural elements — the sections at every depth (SECTION_TAGNAMES, the vocab's `sections`
// category) and every book part, in its short spelling (BOOK_PART_SHORTHANDS, the gate's own authority
// for "what expands to a book-part") and in its full one (`book-part`, what each shorthand expands to).
// Built from those two lists, so a section depth or a book-part shorthand added once moves the
// assembler with it (#620: a sub-section and a full-spelling book part used to lose their file).
export const MASTER_SRC_TAGS = new Set([...SECTION_TAGNAMES, ...BOOK_PART_SHORTHANDS, 'book-part']);

/**
 * True iff `node` is a master structure entry that pulls its content from a child
 * file — a MASTER_SRC_TAGS tag carrying a `src`. The single recognition rule the
 * assembler, the browser live-loader, and the fixture/parity discovery all share.
 */
export function isMasterSrcEntry(node) {
  return isEnscribeTag(node) && MASTER_SRC_TAGS.has(node.tagname) && node.kwargs?.src != null;
}

/**
 * The directive assembly reads as an include (#424), by its row in the table of directives (core/directives.js;
 * shorthand-syntax.md, "Authoring directives"): it puts the named file's text in its place, before the vocabulary is
 * asked, so the vocabulary has no entry for it (#873).
 */
const INCLUDE_TAGNAME = 'include';
const INCLUDE = DIRECTIVES[INCLUDE_TAGNAME];

/**
 * True iff `node` is an `<include src=…>` — the transclusion primitive (#424;
 * master-document.md §Transclusion point 3): a block-level splice of the named
 * file's content at the call site, opening nothing and closing nothing. The
 * structural `src=` forms are sugar over it.
 */
export function isIncludeEntry(node) {
  return isEnscribeTag(node, INCLUDE_TAGNAME) && node.kwargs?.[INCLUDE.file] != null;
}

function isSourceEntry(node) {
  return isMasterSrcEntry(node) || isIncludeEntry(node);
}

/**
 * The blocks at the top of a file: the one place where assembly follows an include, or a structural entry that names a
 * file (master-document.md §Transclusion, "Where an include is followed"). An include on a line of its own, outside any
 * tag, quotation or list item, is one of them; a chapter's or a section's heading divides the file and holds nothing,
 * so an include under it is one too. This answers "at the top" for every step that asks: the gate, the test of the
 * project's files, both loops of assembly, and the step that marks every other include (markIncludesNotFollowed).
 *
 * @param {{ children?: object[] }} tree - a file's tree, as it was read
 * @returns {object[]}
 */
export function blocksAtTheTop(tree) {
  return tree?.children ?? [];
}

/**
 * The assembly gate (#426): does this PARSED document carry an actual src-bearing entry —
 * a structural `<section/chapter/… src>` or an `<include src>` — at the level the assembler
 * resolves them (blocksAtTheTop)? This is the ONE detection authority, and it is deliberately
 * STRUCTURAL, never textual: a src-form inside a code fence, an inline-code span, or any
 * verbatim context parses as literal text, never as an enscribeTag, so documentation
 * examples can NEVER trigger assembly — by construction, not by pattern-dodging.
 *
 * (Replaces the raw-source HAS_MASTER_SRC regex, which matched src-forms inside the Design
 * page's own fenced teaching examples and routed the whole page through assembly — the #424
 * regression: a path-less re-render, example tags gone live, spurious library-error boxes on
 * the deployed page. The regex is REMOVED, not refined: a smarter pattern would still be
 * text-reading, and the next author documenting any src form would re-trip it. Spec:
 * master-document.md §Transclusion — assembly triggers on parsed structure; verbatim content
 * never triggers it. Detection matches the assembler's own walk exactly: the same two
 * predicates over the same blocks, blocksAtTheTop.)
 *
 * Cost note (measured, 2026-07-13): a parse is ~50% of a full render on real docs pages
 * (Design: 33ms of 60ms), so callers do NOT parse an extra time for detection — every call
 * site parses once and REUSES the tree (runSync on the no-src path; a memoized `parse` into
 * assembleMasterDocument on the src path).
 */
export function hasMasterSrcEntries(tree) {
  return blocksAtTheTop(tree).some(isSourceEntry);
}

/**
 * Whether a master names another file of the project: a source entry whose `src` partNotRead lets through, not a web
 * address and not a name that names no file. Such a part is refused and holds nothing (#1050, #1072; §Path
 * resolution, "A part is a file of the project", "A part's name names a file"), so a master whose entries are all such
 * is still one file: a one-file page of it is editable (delivery-modes.md §Mode: Single-file).
 * Assembly still runs for it (hasMasterSrcEntries), to show each refused part's box.
 */
export function namesFilesOfTheProject(tree) {
  return blocksAtTheTop(tree).some((node) => isSourceEntry(node) && partNotRead(node.kwargs.src) === null);
}

/**
 * Mark every include, and every structural entry that names a file, that does not stand among the blocks at the top of
 * its file (blocksAtTheTop): assembly follows only those (master-document.md §Transclusion, "Where an include is
 * followed"). Each other one is shown where it stands as the include's box, with one sentence, the same wherever it
 * stands, and the run is told that sentence once for it. A structural entry keeps its element, its heading as written,
 * as when its file cannot be read (spliceSource). The file is not read. Run on the tree the reading made, before the
 * structuring moves the blocks at the top into the document's parts.
 *
 * A box's words (a minipage's) are read in a run of their own, whose tree is no file: there nothing is at the top.
 *
 * @param {object} tree - the run's tree: a file's, or the files assembly put together
 * @param {(sentence: string, node: object) => void} say - tells the run, at the entry
 * @param {{ aFile?: boolean }} [o] - false for a box's words
 */
export function markIncludesNotFollowed(tree, say, { aFile = true } = {}) {
  const blocks = blocksAtTheTop(tree);
  const atTheTop = new Set(aFile ? blocks : []);
  walkNormalize(blocks, (node) => isSourceEntry(node) && !atTheTop.has(node), (entry) => {
    const sentence = notFollowedSentence(entry);
    say(sentence, entry);
    // The box stands at the entry's place, as the entry did: a reader of the page's tree beside the source's finds it.
    const box = { ...entryBox(entry, sentence), position: entry.position };
    if (!isMasterSrcEntry(entry)) return [box];
    // The file the entry names, from the file it stands in (#619: its place says that file), as spliceSource composes it.
    // The run has read every tag's words already, so a title it gives is a node, where assembly's is text read later. One
    // that gives none has no title, as when its file gives none (#587): no words.
    return [entryElement(entry, [], composeRel(entry.position?.start?.file ?? '', entry.kwargs.src)), box];
  });
}

// What happened, and what to do, said the same wherever the entry stands.
function notFollowedSentence(node) {
  return `<${node.tagname} src=${asWritten(node.kwargs.src)}> stands inside a tag, a quotation, a list item or a line ` +
    'of text, so its file is not brought in: move it out to a line of its own.';
}

// The one spelling of a path (master-document.md §Path resolution, "One spelling"): composed in
// core/paths.js, re-exported here for the package's existing public export.
export { composeRel };

/**
 * The files a master pulls in are exactly the files assembly reads for it (#633; master-document.md
 * §"The files assembly reads"). Assemble `source` with `readFile` — which reads a file by its one name,
 * master-relative, and may throw — and return, with the assembled tree, the names assembly asked
 * for: `read`, every one, each once, in the order asked; `named`, those the master names itself — its
 * structural entries first, then its includes — the book editor's files, which it matches to its
 * chapters by position. A name is recorded before its read, so a file that cannot be read is listed
 * too; a file that would close a cycle is not read, so it is not listed.
 * No caller parses a file only to find the files it names.
 *
 * @param {object} opts
 * @param {string} opts.source - the master's source.
 * @param {(name: string) => string} opts.readFile - read a file by its one name.
 * @param {(source: string) => object} opts.parse
 * @param {(msg: string) => void} [opts.warn]
 * @param {string} [opts.selfSrc] - the master's own name (heads the include chain, #630).
 * @param {string|null} [opts.here] - the master's folder from the project's top (#1060; assembleMasterDocument).
 * @returns {{ tree: object, read: string[], named: string[] }}
 */
export function assembleRecordingReads({ source, readFile, parse, warn, selfSrc = '', here = null }) {
  const read = [];
  const ownStructural = [];
  const ownIncluded = [];
  const tree = assembleMasterDocument({
    source, readFile, parse, warn, selfSrc, here,
    resolve: (name) => name,
    onRead: (name, includedBy, structural) => {
      if (!read.includes(name)) read.push(name);
      if (includedBy === '') (structural ? ownStructural : ownIncluded).push(name);
    },
  });
  return { tree, read, named: [...new Set([...ownStructural, ...ownIncluded])] };
}

// Placement markers the spec defines but no slice assembles yet: <toc>.
// #190: <bibliography> is no longer deferred — a <bibliography> survives assembly and stands where
// it is written, the master's and a child's alike; what it holds is named on it (references-from).
// Nor is <endnotes> (#998): placing it needs nothing of
// assembly, so one in the main file passes through where it stands, a one-file book's and a
// master's own alike, and is placed after the chapters are formed, as `enscribe render` places
// it (note-placement.js; master-document.md, "Notes and endnotes").
const DEFERRED_MARKERS = new Set(['toc']);
// A child's <meta> is the master's to declare (its <meta type> picks the document class), so it is taken out of a
// child, which gives only its title. A child's <config> is shown as typed in a part's own file (loadFileBody), and is
// the main file's in a file an <include> of the main file brings in. A child's <data> is NOT stripped — it is HOISTED
// so its <library> sources join the project-wide citation registry (#190).
const CHILD_STRIP_APPARATUS = new Set(['meta']);

// Why an <include>'s words are not read (core/words-not-read.js): what it reads instead.
const INCLUDE_TAKES_NO_WORDS = 'An <include> takes no words: it brings its file in where it stands.';

// What the run says of a <config> in a part's own file (master-document.md, §<config>): a run warning at its line.
const CONFIG_IN_A_PART = "A part's own file holds no settings: a document's settings go in its main file. This <config> is not used, and the page shows it as typed.";

/**
 * Assemble a master document into a single flat mdast tree (the document-class
 * wrapper is imposed downstream by the structuring plugins, not here).
 *
 * @param {object}   opts
 * @param {string}   opts.source    - the master document's .emd source
 * @param {(path: string) => string} opts.readFile - read a child file's source by resolved path
 * @param {(rel: string) => string}  opts.resolve  - resolve a child `src` (relative to the master file) to a path for readFile
 * @param {(source: string) => object} opts.parse  - parse .emd source -> mdast root (the same parser the renderer uses)
 * @param {(msg: string, place?: object, origin?: string) => void} [opts.warn] - diagnostic sink (always-renders: notes,
 *   never silent loss); a warning about a node gives its place and its origin
 * @param {(name: string, includedBy: string, structural: boolean) => void} [opts.onRead] - told, before
 *   each read, the file's one name, the one name of the file that names it ('' for the master's own
 *   entries), and whether the entry is structural (not an `<include>`) — the recording reader of #633
 *   (assembleRecordingReads); a file that would close a cycle is not read
 * @param {string|null} [opts.here] - the master's folder from the project's top: '' for a master at the top, a website
 *   page's own folder for that page (#1060; master-document.md §Recursion and cycles). The include chain compares the
 *   path each name gives from the project's top (pathFromTheTop), so a loop back through another name of a file
 *   (`/main.emd`, `main.emd?v=2` in `main.emd`) is caught at its first return. Without it, each name is a file of its own.
 * @returns {{ type: 'root', children: object[] }} a flat tree ready for the interpreter pipeline
 */
export function assembleMasterDocument({ source, readFile, resolve, parse, warn = () => {}, selfSrc = '', onRead = null, here = null }) {
  const master = parse(source);
  const ctx = { readFile, resolve, parse, warn, onRead, here };
  // #424: the include chain is seeded with the master's OWN (master-relative) name when the
  // caller knows it, so a chain that leads back to the master (a → b → a where a is the
  // master) flags at the FIRST re-entry. Without it the cycle still terminates — the repeat
  // is caught one traversal later, when a non-master file re-enters the chain — but the
  // marker then names the sub-cycle rather than the full chain. Callers that know their
  // own file name should pass it.
  // #630: the master's own name in the one spelling, like every name in the chain.
  const rootChain = selfSrc ? [chainLink(composeRel('', selfSrc), ctx)] : [];
  const out = [];

  for (const node of blocksAtTheTop(master)) {
    if (isSourceEntry(node)) {
      out.push(...spliceSource(node, '', rootChain, ctx, false));
      continue;
    }

    // A deferred placement marker (#413 S3): the assembler does not yet assemble a master-scope
    // <toc>. Always-renders — instead of silently dropping it, leave a
    // visible PLACEHOLDER where it stood (BOTH channels: the warn() below → the stream, and the
    // placeholder → the document), so the author sees the construct was recognized but not built here.
    if (isEnscribeTag(node) && DEFERRED_MARKERS.has(node.tagname)) {
      warn(`master: <${node.tagname}> placement marker is deferred to a later slice; not assembled`);
      out.push(placementPlaceholderNode(`<${node.tagname}> placement in a multi-file (master) build is deferred — not assembled here`));
      continue;
    }

    // Everything else — the <meta> (its `type` selects the document class
    // downstream), inline `<section | Title>` markers and their following inline
    // body, <data>, <config> — passes through in document order.
    out.push(node);
  }

  return { type: 'root', children: out };
}

/**
 * Load a file and prepare its top-level body for splicing (#190 structural children,
 * #424 includes — one loader, so the sugar and the primitive cannot diverge):
 * take out the file's own <meta> (the master's to declare; its title is kept), keep its <config>, whose settings are
 * the file's (master-document.md, §<config>), hoist its <data>, and resolve its own source entries
 * recursively (paths composed file-relative — §Path resolution). Every place of
 * what was read says the file's one name (#619; §The files assembly reads), so a
 * message about any of it names the file, and a reader of a name it writes reads it
 * from the file's folder (§Path resolution, "A name is read where it stands").
 *
 * @param {string}   src   - the file's master-relative path
 * @param {{name: string, file: string}[]} chain - the include chain that led here (for cycle detection)
 * @param {object}   ctx   - { readFile, resolve, parse, warn }
 * @returns {{ body: object[], metaTitle: string, typedTitle: (() => object)|null }} the file's body; its title, '' when
 *   it gives none; and what makes its title as the page shows it typed, for a part whose entry titles it too
 *   (spliceSource)
 */
function loadFileBody(src, chain, ctx, structural, inPart) {
  const text = ctx.readFile(ctx.resolve(src));
  const tree = ctx.parse(text);
  // Whether this file is a part's own, or stands in one (a file an <include> of a part's file brings in, as if typed
  // there): a document's settings are its main file's (master-document.md, §<config>), so a <config> here means nothing.
  const inAPart = structural || inPart;
  // #619: each place says the file it stands in, written once, as the file is read.
  const kids = placesInFile(blocksAtTheTop(tree), src);
  const meta = titleBlockOf({ children: kids });
  const own = fileTitle(meta, ctx);

  const body = [];
  for (const c of kids) {
    // A <config> in a part's own file (Ariel, 31 December 2026): a book is one document, whose settings are its main
    // file's. It has no meaning here, so it is shown as typed where it stands, and the run says so at its line; none of
    // its settings is read (master-document.md, §<config>).
    if (isEnscribeTag(c, 'config') && inAPart) {
      ctx.warn(CONFIG_IN_A_PART, c.position, 'assembly:config-in-a-part');
      body.push(shownAsTypedNode(c, text));
      continue;
    }
    // #460: a child's own <config strict-mode> cannot override the master's DOCUMENT-WIDE setting.
    // Doctrine, not silent strip: a visible flag where the declaration stood + a paired warn on the
    // CLI/console, so both channels say the master governs. It does not set the register (the register was
    // applied at assembly, in readPage), so it leaves the child's <config>. Such a child is a file an <include> of the
    // main file brings in (a part's own file's <config> is shown as typed, above): its other settings are the main
    // file's, as if typed there (master-document.md, §<config>), and stay.
    if (isEnscribeTag(c, 'config') && c.kwargs && c.kwargs['strict-mode'] != null) {
      const childMode = String(c.kwargs['strict-mode']);
      ctx.warn(`strict-mode is document-wide: child "${src}" declares strict-mode="${childMode}", which is ignored — the master's <config strict-mode> governs (a child cannot override)`);
      body.push(strictChildOverrideNode(src, childMode));
      const { 'strict-mode': _mode, ...others } = c.kwargs;
      if (Object.keys(others).length || Object.keys(c.booleans ?? {}).length) body.push({ ...c, kwargs: others });
      continue;
    }
    if (isEnscribeTag(c) && CHILD_STRIP_APPARATUS.has(c.tagname)) continue;
    if (isSourceEntry(c)) {
      body.push(...spliceSource(c, src, chain, ctx, inAPart));
      continue;
    }
    let node = c;
    // #408: a name the file writes (a picture's, a table's data, a library's, in its <data> too) is kept as written:
    // each place of the file says its file (placesInFile, above), and each reader of a name reads it from that file's
    // folder (master-document.md §Path resolution, "A name is read where it stands"; core/content-places.js
    // `nameAsRead`).
    if (isBookPartEntry(node)) node = { ...node, _srcFile: src };
    body.push(node);
  }
  // A part's file titles it in its <meta> and only there (title.md, "A title is written in one place"; master-document.md,
  // "Title precedence"): a <title> at its top level, outside the <meta>, one an include of it brings there among them
  // (an include is read as if typed where it stands), is shown as typed where it stands, and the run says so. A file
  // that is no part's (an include's) is its including file's: the titles it brings are found there.
  if (structural) {
    for (const title of titlesOutsideMeta(body, isBookPartEntry)) {
      markAsTyped(title);
      ctx.warn(TITLE_OUTSIDE, title.position, TITLE_OUTSIDE_RULE);
    }
  }
  return { body, metaTitle: own?.words ?? '', typedTitle: own ? () => own.typed(text) : null };
}

/**
 * A file's title (master-document.md, "Title precedence"): its `<meta>`'s, in either spelling, as an attribute and its
 * child are read alike (recursive-content-spec.md, "Attributes that are content"): `title="…"`, else a `<title>` written
 * inside it, as `enscribe lift` writes it. The attribute first, as where both are written. The `<meta>` is the file's
 * title block (titleBlockOf, classify-doc-type.js), and its title is the one reader's (titleOfMeta, section-kinds.js: a
 * `<title>` or a `<book-part-title>`, each line of the `<meta>` read tag by tag), as for a file's tab. `title=` is read
 * here itself, before the reader asks titleOfMeta, since the `<meta>` is still as written: the reading makes it a
 * `<title>` later. The words as written (ASCII spacing at
 * the ends of a title tag's aside, as a pipe title's, titleWords), which the part's own content then reads as a pipe's
 * words are; words holding a flagged escape are a list, text and the flag, as a pipe's are, and are given as they are.
 * The `<meta>`'s content is still its text here: the pipeline reads it later, and the assembler takes the `<meta>` out of
 * the file (§"Transclusion"), so it reads the title itself. Beside the words, what makes the title as the page shows it
 * typed (`typed(text)`, the file's text), for a part its entry titles too (spliceSource).
 * @param {object|null} meta - the file's title block, its `<meta>` as parsed
 * @param {{ parse: (text: string, holders?: string[]) => object }} ctx
 * @returns {{ words: string|Array, typed: (text: string) => object }|null} null when the file gives no title
 */
function fileTitle(meta, ctx) {
  // `title="…"`: the <meta> that holds it, as typed, is the title as the page shows it typed.
  if (meta?.kwargs.title != null) return { words: meta.kwargs.title, typed: (text) => shownAsTypedNode(meta, text) };
  if (typeof meta?.content !== 'string') return null;
  // The words are the <meta>'s, read as its words are: it names the tags written there (a <date> beside the title).
  const title = titleOfMeta({ content: ctx.parse(meta.content, ['meta']).children });
  if (!title) return null;
  // A <title> in the <meta>: the tag itself, marked to be shown as typed (its words are still as typed here), at the
  // <meta>'s place in the file, on a line of its own.
  return { words: wordsOfTitle(title.content), typed: () => ({ type: 'paragraph', children: [markAsTyped({ ...title, position: meta.position })], position: meta.position }) };
}

// A title tag's words, as the pipe's are read: text with its ASCII ends trimmed (titleWords), or the list of text and the
// flag of an escape it does not know, as it is.
const wordsOfTitle = (words) => (typeof words === 'string' ? titleWords(words) : words ?? '');

// A title's words as written, the ASCII spacing at their ends aside, never a no-break or ideographic space (#506).
const titleWords = (text) => text.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, '');

// A chapter, or another part of a book, says which file it is written in (`_srcFile`, the file's one name): an
// editor shows a chapter that file (#718). One written in the master has none.
const isBookPartEntry = (node) => isEnscribeTag(node) && (BOOK_PART_SHORTHANDS.has(node.tagname) || node.tagname === 'book-part');

// A link of the include chain: the name as the document writes it, for the marker, and the file it addresses, for the
// comparison: its path from the project's top, or the name itself where the reader gave no `here` (#1060).
const chainLink = (name, ctx) => ({ name, file: ctx.here == null ? name : pathFromTheTop(name, ctx.here) });

// A source entry: an `<include>` is a splice of its file; a structural entry is its element's marker
// followed by the same splice (`<section src=f | T>` is `<section | T>` + `<include src=f>`). Both
// kinds occur in any loaded file and share one ancestor chain. Only the splice can fail: on a cycle or
// an unreadable file it becomes the flagged box, and a structural entry's element still opens with
// its title and number (master-document.md §Recursion and cycles).
function spliceSource(node, baseSrc, chain, ctx, inPart) {
  const composed = composeRel(baseSrc, node.kwargs.src);
  const structural = isMasterSrcEntry(node);

  let body;
  let metaTitle = '';
  let typedTitle = null;
  // Two names are one file when they give one path from the project's top (#1060): `/main.emd` in `main.emd`
  // re-enters it. The marker names each file as the document writes it.
  const link = chainLink(composed, ctx);
  const at = chain.findIndex((c) => c.file === link.file);
  const notRead = partNotRead(node.kwargs.src);
  if (notRead !== null) {
    // Every file the assembler splices is a part, and a part is a file of the project (#1050, #1072; §Path resolution,
    // "A part is a file of the project", "A part's name names a file"): one named by a web address, or by a name that
    // names no file, is not read, from the disk or from the web, here or in a browser, whose loader fetches only what
    // this reader asks for. The box and the run say why.
    const sentence = `could not load <${node.tagname} src=${asWritten(node.kwargs.src)}>: ${notRead}`;
    ctx.warn(`include: ${sentence}`);
    body = [entryBox(node, sentence)];
  } else if (at >= 0) {
    // Cycle detection (§Recursion and cycles): the chain of including files is
    // tracked; re-entering a file already being spliced is the one prohibited
    // topology. The offending splice renders a visible marker naming the cycle,
    // is skipped, and assembly continues. (The same file included at two
    // DIFFERENT sites is not a cycle — the chain only holds ancestors.)
    const cycle = [...chain.slice(at).map((c) => c.name), composed];
    const display = cycle.join(' → ');
    ctx.warn(`include: cycle detected — the splice is skipped: ${display}`);
    body = [includeErrorNode(node.kwargs.src, `include cycle: ${display}`)];
  } else {
    if (ctx.onRead) ctx.onRead(composed, baseSrc, structural);
    try {
      ({ body, metaTitle, typedTitle } = loadFileBody(composed, [...chain, link], ctx, structural, inPart));
    } catch (err) {
      // One wording for both kinds of entry, the same on the page and in the message (#620): the tag
      // and path as the author wrote them, the path they resolved to inside the document when that
      // differs, then the reason — never a path from the author's computer (#574). A name from `/` that is not
      // there says where it was looked for, and what the author can do (#625; §Path resolution, "A name from `/`").
      // A structural entry's marker (its number and title, #413 S1) is still emitted below.
      const written = node.kwargs.src;
      const resolved = composed !== written ? ` (resolved "${composed}")` : '';
      const reason = readFailureReason(err);
      const sentence = `could not load <${node.tagname} src=${asWritten(written)}>${resolved}: ${reason}${reason === FILE_NOT_FOUND ? lookedForFromTheTop(composed) : ''}`;
      ctx.warn(`include: ${sentence}`);
      body = [entryBox(node, sentence)];
    }
  }
  // Words after an <include>'s bar (#695): an <include> brings its file in where it stands and takes no words, so the
  // words are not read. They are shown as typed after what it brought, and the run says so (principles.md, "Words a tag
  // does not read are shown as typed"). Here they are still the string the file has (recursive-content reads a tag's
  // words after assembly).
  const words = structural ? '' : typedWords(node.content);
  if (words) {
    ctx.warn(wordsNotReadSentence(node.tagname, INCLUDE_TAKES_NO_WORDS), node.position, `assembly:${WORDS_NOT_READ_RULE}`);
    body = [...body, typedParagraphNode(words, node.position)];
  }
  if (!structural) return body;

  // Title precedence (spec): inline pipe override > the file's own title (fileTitle). With neither, the part has no title,
  // as one written in the main file with no title (#587; Ariel: "Treat like any other"): no word stands in for it. A title
  // is written in one place (title.md, "A title is written in one place"; Ariel: "The second title would appear as plain
  // text and there would be a warning."): where the entry titles the part and its file's <meta> titles it too, the
  // entry's stands, and the file's is shown as typed at the top of the part, where its <meta> stood, and said there.
  const element = entryElement(node, metaTitle, composed);
  const entryWords = entryTitleWords(node);
  if (entryWords && typedTitle) {
    const typed = typedTitle();
    body = [typed, ...body];
    ctx.warn(secondTitleOfAPart(entryWords), typed.position, SECOND_TITLE_OF_A_PART_RULE);
  }
  if (!isBookPartEntry(node)) return [element, ...body];
  // A part says the file it is written in (`_srcFile`, entryElement), and so does each list of references its file
  // writes, by any route (an <include> in it too): such a list stands in its part's own text, so a titled one is a section
  // of the part and opens no part of its own (back-matter.js, endsABookPart). A list an <include> of the main file pulls
  // in says none: it is the main file's, as if typed there (master-document.md §Citations).
  const own = body.map((n) => (isEnscribeTag(n, 'bibliography') ? { ...n, _srcFile: composed } : n));
  return [element, ...own];
}

// The element a structural entry opens where it stands, its `src` taken off, whether its file is brought in or not
// (§Transclusion, point 2; §Recursion and cycles): its title is the one the entry writes, else `untitled`, its file's
// (none when its file gives none or is not read: the part has no title, #587); a book part says the file it names
// (`_srcFile`, the file it is written in, as a part written inside that file says it too). Every entry says the file it
// names as its own (`_ownFile`): a part or a section kept in a file of its own, which a list names it by where a name is
// needed and it has no number and no title (title.md, "Names where they are needed"). Assembly sees the title the entry
// writes as its text; a run, which has read it, as its nodes. Shared by the splice and by the marking of an entry not
// followed (markIncludesNotFollowed), so the two cannot differ.
/** The title an entry writes after its bar, as written (#506: its ASCII spacing at the ends aside, never a no-break or
 *  ideographic space, titleWords), and whether it writes one. */
function writtenTitleOf(node) {
  const written = typeof node.content === 'string' ? titleWords(node.content) : node.content;
  return { written, hasTitle: Array.isArray(written) ? written.length > 0 : Boolean(written) };
}

/** The words of the title an entry writes after its bar, on one line, or '' when it writes none. */
function entryTitleWords(node) {
  const { written, hasTitle } = writtenTitleOf(node);
  if (!hasTitle) return '';
  return Array.isArray(written) ? plainWords(written) : written;
}

function entryElement(node, untitled, composed) {
  const { written, hasTitle } = writtenTitleOf(node);
  const element = { ...node, kwargs: stripSrc(node.kwargs), content: hasTitle ? written : untitled, _ownFile: composed };
  return isBookPartEntry(node) ? { ...element, _srcFile: composed } : element;
}

// The box that says why a source entry's file is not brought in, of the entry's kind: a structural entry's own (#413 S1),
// an include's own. The same for every reason: its name names no file of the project, it cannot be read, or the entry
// does not stand at the top of its file. (A loop is the include chain's own box, spliceSource.)
function entryBox(node, sentence) {
  return isMasterSrcEntry(node) ? masterSrcErrorNode(node.kwargs.src, sentence) : includeErrorNode(node.kwargs.src, sentence);
}

// A `src` value spelled as an author writes it in a tag: bare when it can be (`src=ch/one.emd`), quoted
// only when it must be (a space, a `>` or a `|` would end a bare value).
function asWritten(src) {
  if (src !== '' && !/[\s"'>|]/.test(src)) return src;
  return src.includes('"') ? `'${src}'` : `"${src}"`;
}


// A visible `__include-error` marker node (rendered by includeErrorHandler as a
// role=alert block, the asset/library error family's shape). Emitted from the
// assembler straight into the pre-pipeline tree — the interpreter dispatches
// internal-marker tagnames wherever they appear.
function includeErrorNode(src, message) {
  return { type: 'enscribeTag', tagname: '__include-error', kwargs: { src: src ?? '', message }, content: null };
}

// #413 S1: a visible `__master-src-error` marker for a structural child (`<chapter/section/…
// src>`) whose file could not be loaded. Its own tagname (not __include-error) because it is a
// distinct authoring case — a missing STRUCTURAL child, not a failed inline <include> splice — so a
// maintainer grepping the class learns which construct failed; it renders in the SAME role=alert
// family (masterSrcErrorHandler → the name-agnostic family CSS at default.css:469, no new CSS).
// The chapter/section marker itself is still emitted below (keeping its number + title), so this is
// the flagged PLACEHOLDER body in an otherwise-numbered chapter — the always-renders doctrine.
function masterSrcErrorNode(src, message) {
  return { type: 'enscribeTag', tagname: '__master-src-error', kwargs: { src: src ?? '', message }, content: null };
}

// #413 S3: a visible placeholder for a placement marker the assembler recognizes but does not build in
// a multi-file master (a master-scope <toc>). Rendered by placementPlaceholderHandler in the
// error family's diagnostic-box voice — so the deferred construct leaves a visible trace, never a
// silent drop. Paired with the assembler's warn() so both channels fire.
function placementPlaceholderNode(message) {
  return { type: 'enscribeTag', tagname: '__placement-placeholder', kwargs: { message }, content: null };
}

// #460: strict-mode is DOCUMENT-WIDE — only the master's <config strict-mode> governs. A child that
// declares its own strict-mode gets the doctrine treatment, never a silent strip: a visible flag node
// (rendered by strictChildOverrideHandler in the error family's voice — no new CSS) left where the
// declaration stood, paired with the assembler's warn() so both the page and the CLI/console say the
// same thing. The master's setting still governs; the child's declaration has no effect on the register.
// A tag that has no meaning where it stands, shown as its characters (Ariel, 31 December 2026: "Tags are printed in plain
// text possibly with a warning."): the text of the file it was read from, from its first character to its last, and its
// place. The page shows it as a paragraph, as typed (shownAsTypedHandler); an export writes its words.
function shownAsTypedNode(node, text) {
  return typedParagraphNode(text.slice(node.position?.start?.offset ?? 0, node.position?.end?.offset ?? 0), node.position);
}

function strictChildOverrideNode(src, mode) {
  const message = `child "${src}" declares strict-mode="${mode}", but strict-mode is document-wide — the master's <config strict-mode> governs (a child cannot override)`;
  return { type: 'enscribeTag', tagname: '__strict-child-override', kwargs: { src: src ?? '', mode: mode ?? '', message }, content: null };
}

function stripSrc(kwargs) {
  if (!kwargs) return {};
  const { src, ...rest } = kwargs;
  return rest;
}

/**
 * Splice a book page's TRAILING interstitial content — a website `<item src>`'s marker-7 body, i.e. master
 * content authored after a book item and before the next nav entry — into an assembled (pre-runSync) book
 * tree's children, so it lands in the LAST book-part: the deepest-open-container, "as if typed at the end of
 * that chapter" (#433, the decided rule; the book mirror of the article marker-7 splice). A figure in the
 * interstitial therefore numbers in that chapter's scope and its ids are owned by that chapter's page — the
 * numbering/ownership fall out of the existing structural passes, no provenance threading needed.
 *
 * Insertion goes BEFORE any trailing run of what ends a part at the book's level (a list of notes, a titled list of
 * references the master writes: back-matter.js, endsABookPart, the test book-structuring's grouping asks), which ends
 * the last chapter: inserting after it would put the interstitial in the part a titled list opens (#994), or leave it
 * outside every part after a list of notes. A list with no title is no boundary: it stands where it is written.
 *
 * The body is DEEP-CLONED per call (#428): a website book is assembled + `runSync`'d TWICE (Phase 1 harvest,
 * Phase 2 render), and `runSync` mutates nodes in place and is not idempotent — so each phase must splice a
 * fresh copy of the shared `page.body`, exactly as compose-site clones the article tree seam.
 *
 * @param {Array} children       - the assembled book tree's children (pre-runSync).
 * @param {Array} [trailingBody] - the interstitial mdast nodes; empty/absent → `children` is returned as-is.
 * @returns {Array} a new children list with the interstitial inserted at the deepest-open-container.
 */
export function spliceBookInterstitial(children, trailingBody) {
  if (!Array.isArray(trailingBody) || trailingBody.length === 0) return children;
  const body = structuredClone(trailingBody);
  let i = children.length;
  while (i > 0 && endsABookPart(children[i - 1])) i--;
  return [...children.slice(0, i), ...body, ...children.slice(i)];
}
