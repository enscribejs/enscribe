// Single source of truth for the section tagname family.
//
// eHTML has exactly three section depths. Every place that asks "is this a
// section?", "what depth is it?", or "which tagname sits at depth N?" derives
// from the one frozen array here — so adding a depth (or wiring the vocab
// `category` field per the later F14 slice) is a single edit, not a hunt across
// numbering.js, toc.js, normalize-to-canonical.js, ast-helpers.js, and
// book-scaffold.js (which each used to hand-write the list in their own shape).
//
// `book-part` is a REGION (a chapter/part), not a section depth — it joins only
// NAV_ITEM_TAGNAMES (for nav listing), never the depth machinery.
//
// F14 link to the vocab: the `sections` category is now EXACTLY these three depth tagnames.
// (The section title/subtitle children — section-title, sub-section-subtitle, … — that used to
// share the `sections` category were moved to `metadata` with every other title, #233.) So the
// set IS the category — but the ORDER (depth) is interpreter knowledge a category cannot hold,
// so the ordered array stays the source and a load-time EQUALITY assertion ties it to the vocab.

import { VOCABULARY } from '@enscribejs/ehtml';
import { makeTag, isEnscribeTag } from '../../core/tag.js';
import { isShownAsTyped } from '../../core/as-typed.js';
import { plainWords } from './plain-words.js';
import { tagnamesInCategory } from './vocab-categories.js';
import { markWithLink } from '../../core/emd-from.js';
import { isComment } from './back-matter.js';

// The three section tagnames, in canonical nesting order (outermost first).
export const SECTION_TAGNAMES = Object.freeze(['section', 'sub-section', 'sub-sub-section']);

// F14 guard (#233): SECTION_TAGNAMES is EXACTLY the vocab `sections` category — equality in both
// directions. Throws at load if a section element is de-categorized OR a non-depth element is
// added to `sections` (the regression #233 fixed). Order is enforced by SECTION_DEPTH_MAP below.
{
  const sectionsCategory = tagnamesInCategory('sections');
  const equal = sectionsCategory.size === SECTION_TAGNAMES.length
    && SECTION_TAGNAMES.every((t) => sectionsCategory.has(t));
  if (!equal) {
    throw new Error(
      `section-kinds (F14): SECTION_TAGNAMES {${SECTION_TAGNAMES.join(', ')}} != vocab 'sections' ` +
      `category {${[...sectionsCategory].sort().join(', ')}} — drift.`,
    );
  }
}

// tagname → 1-based nesting depth (section=1, sub-section=2, sub-sub-section=3),
// derived from SECTION_TAGNAMES. A Map (not a plain object) so a lookup of any
// non-section string — including 'toString' and other Object.prototype keys —
// is a clean miss. Replaces ast-helpers' sectionDepth if-ladder and the inverse
// of normalize-to-canonical's heading depth→tagname map.
export const SECTION_DEPTH_MAP = new Map(SECTION_TAGNAMES.map((t, i) => [t, i + 1]));

// Nav-listing tagnames: the three section depths PLUS `book-part`. `book-part`
// is a top-level nav entry (a chapter/part) whose nested sections become its
// children — a region, not a section depth, so it is added here and nowhere
// else. Used by toc.js for both nav-entry collection and title-search bounds.
export const NAV_ITEM_TAGNAMES = Object.freeze([...SECTION_TAGNAMES, 'book-part']);

/** Whether a tagname is one of the three section depths (not book-part). */
export function isSectionTagname(tagname) {
  return SECTION_DEPTH_MAP.has(tagname);
}

// ── The title rule (#506; notes/specs/interpreter.md §3.4) ─────────────────────
// Every section and every book part has a title element, `<tag>-title`. It is made from the tag's
// OWN content — what follows the pipe, or what the long form encloses — at the moment the body is
// gathered (section-nesting for a section, book-structuring's assembleBookPartContents for a book
// part), so title and body never mix; a section's is made even from empty content, and a book part
// with no own content takes a title tag written for it or an empty one. An empty title element is how
// an untitled section or book part is recorded: it holds the number, and every surface reads it. The
// three pieces live here: each structural tag's title tagname, the builder, and the reader.

/** tagname → its title element (`section` → `section-title`, …, `book-part` → `book-part-title`), and a list of references'
 *  (`bibliography` → `bibliography-title`), which has one only when its author writes a title (isTitledList, below). */
export const TITLE_TAGNAME_MAP = new Map([...NAV_ITEM_TAGNAMES, 'bibliography'].map((t) => [t, `${t}-title`]));

// The list's tag as the author writes it, and as the list step leaves it on the page (`__bibliography`, bibliography.js).
const LIST_TAGNAMES = new Set(['bibliography', '__bibliography']);
const NAV_ITEMS = new Set(NAV_ITEM_TAGNAMES);
const isBlank = (node) => (node?.type === 'text' && !String(node.value ?? '').trim()) || isComment(node);

/**
 * Whether a node is a list of references written with a title of its own (`<bibliography | Cited Works>`,
 * `<bibliography>Cited Works</bibliography>`; interpreter.md §3.12, "A titled list"). Its own content is its title: the
 * words before section nesting gathers its body, its title element after. A list written with no title has no content
 * but blank space and comments, and is not a heading.
 */
export function isTitledList(node) {
  return isEnscribeTag(node) && LIST_TAGNAMES.has(node.tagname) && Array.isArray(node.content)
    && node.content.some((child) => !isBlank(child));
}

/**
 * Whether a node is a headed container: a section, a book part, or a titled list (interpreter.md §3.4, the title rule).
 * The one test every step that reads headings asks: their levels, addresses, numbers and the contents.
 */
export function isHeadedContainer(node) {
  return isEnscribeTag(node) && (NAV_ITEMS.has(node.tagname) || isTitledList(node));
}

// tagname → its title element name for the three section depths only (section → section-title, …):
// the section half of TITLE_TAGNAME_MAP, so the section→title pairing has one origin (#251, #506).
// A Map so a lookup of any non-section string is a clean miss.
export const SECTION_TITLE_MAP = new Map(SECTION_TAGNAMES.map((t) => [t, TITLE_TAGNAME_MAP.get(t)]));

// Guard (#506): every title element named above exists in the vocabulary, so a renamed or removed
// title element fails at load rather than silently producing an unknown tag.
for (const title of TITLE_TAGNAME_MAP.values()) {
  if (!VOCABULARY[title]) {
    throw new Error(`section-kinds (#506): title element <${title}> is not in the vocabulary — drift.`);
  }
}

// The book-part types whose LONG FORM encloses their body, not their title (#506 D1). Ariel,
// 2026-12-11: "A glossary in a book should work the same way it does in LaTeX or quarto or JATS" —
// in all three a glossary HOLDS its entries (JATS/BITS `<glossary>` contains its `title?` and its
// `<def-list>`; LaTeX's `theglossary` environment; Pandoc's one DefinitionList block). Chapters and
// sections are LaTeX heading commands, whose text follows them; a glossary is an environment. The
// fact is the vocabulary's: a book-part type that is also an element of its own, with its own
// content model (`glossary` holds a sequence of <glossary-entry>). Derived, so a new such type joins
// by its vocabulary page alone. Its pipe content is still its title, as for every book part, and so is
// a phrase alone in its long form (ownContentIsTitle). A type whose element takes its title from its own content
// (`title_extraction`) is a heading command, not an environment, whatever it holds: the part around a book's list of
// references, of the type `bibliography`, whose element is the list (interpreter.md, "Book placement").
export const BODY_ENCLOSING_BOOK_PARTS = new Set(
  (VOCABULARY['book-part']?.enscribe_attributes?.kwargs?.type?.values ?? [])
    .filter((type) => VOCABULARY[type]?.content?.shape && VOCABULARY[type]?.title_extraction !== true),
);

// Guard (#506 D1): each such type's own element is a CONTAINER — its content model names the child
// elements it holds — so a book-part type that later gains a vocabulary page of a different kind
// (a phrasing element, say) fails at load rather than silently turning its long form into a body.
for (const type of BODY_ENCLOSING_BOOK_PARTS) {
  const shape = VOCABULARY[type].content.shape;
  if (!Array.isArray(shape) || !shape.every((s) => typeof s?.element === 'string')) {
    throw new Error(`section-kinds (#506): <${type}> is a book-part type with its own element, but its content model is not a list of child elements — decide whether its long form encloses a body.`);
  }
}

/**
 * Predicate: true iff the tag is one of the meta-bearing tags written for a section or book part that book structuring
 * moves into the part's `<meta>` (title-shaped tags + `<author>`). Exported here, where the title rule reads it, and from
 * book-structuring.js, where the Pandoc export reads it (it stops on one written for an article's appendix, #536).
 */
export function isMetaBearing(node) {
  if (!isEnscribeTag(node) || isShownAsTyped(node)) return false;   // a tag shown as typed is no metadata (core/as-typed.js)
  return node.tagname === 'title' || node.tagname === 'book-part-title' ||
         node.tagname === 'subtitle' || node.tagname === 'book-part-subtitle' ||
         node.tagname === 'author';
}

/** Metadata written in a structural tag's own content (interpreter.md §3.3.5): a meta-bearing tag, or a whole <meta>. */
export const isWrittenMetadata = (node) => isMetaBearing(node) || isEnscribeTag(node, 'meta');
const isBlankText = (node) => node?.type === 'text' && !/\S/.test(node.value ?? '');
/** A line of `isItem`: a paragraph the reader made of such nodes written several to a line, with spaces and comments
 *  between. */
const lineOf = (isItem) => (node) => node?.type === 'paragraph' && (node.children ?? []).some(isItem)
  && node.children.every((child) => isItem(child) || isComment(child) || isBlankText(child));
/** A line of metadata: a paragraph that holds only metadata, comments and spaces (`<title | T> <author | A>`). */
export const isMetadataLine = lineOf(isWrittenMetadata);
/** A line of tags: a paragraph of tags written several to a line (`<title | Origins> <date | 2024>` in a `<meta>`). */
export const isLineOfTags = lineOf((node) => isEnscribeTag(node));
/** A title tag: a `<title>`, or a part's own `<book-part-title>`; not one shown as typed (core/as-typed.js). */
export const isTitleTag = (node) => (isEnscribeTag(node, 'title') || isEnscribeTag(node, 'book-part-title')) && !isShownAsTyped(node);
/** Whether metadata names the tag's title: a <title> written for it, or one inside a whole <meta>. */
const namesTitle = (node) => isTitleTag(node)
  || (isEnscribeTag(node, 'meta') && (Array.isArray(node.content) ? node.content : []).some(namesTitle));

/**
 * A structural tag's own content, sorted (the review of #572's branch): the metadata written in it, on lines of its own or
 * several to a line, and the rest, which is neither metadata nor a comment. The one reading of a long form's metadata,
 * for the title rule (ownContentIsTitle), book structuring's title (takeOwnTitle) and the gate that reads a closed tag
 * (normalize-to-canonical.js).
 * @returns {{ metadata: object[], rest: object[] }}
 */
export function ownContentParts(node) {
  const own = Array.isArray(node?.content) ? node.content : [];
  const metadata = [];
  const rest = [];
  for (const child of own) {
    if (isWrittenMetadata(child)) metadata.push(child);
    else if (isMetadataLine(child)) metadata.push(...child.children.filter(isWrittenMetadata));
    else if (!isComment(child) && !isBlankText(child)) rest.push(child);
  }
  return { metadata, rest };
}

/**
 * The title written in a `<meta>`: its first title tag (a `<title>` or a `<book-part-title>`). A `<meta>` holds tags
 * only, so each of its lines is read tag by tag: a title on a line with other tags (`<title | Origins> <date | 2024>`)
 * is its title, as on a line of its own (title.md, "Semantic intent"). The one reader of a file's title: the step that
 * settles the title block asks it for the reading's title (title-block.js), which a website page's name then reads
 * (ENSCRIBE_TITLE), extractTitleFromTree asks it of a tree already read, and the assembler asks it of a part's file's
 * `<meta>` (assemble.js, fileTitle). Null when the `<meta>` holds none.
 * @param {{ content?: object[] }} meta - a `<meta>`, its content read
 * @returns {object|null} the title tag
 */
export function titleOfMeta(meta) {
  return childrenOf(meta).flatMap((node) => (isLineOfTags(node) ? node.children : [node])).find(isTitleTag) ?? null;
}

/**
 * The `<title>`s a file writes outside its `<meta>`: at its top level, before its first part (`isPart`), on a line of
 * their own or on a line of tags. None is the file's title: a title is written in its `<meta>` and only there (title.md,
 * "A title is written in one place"; Ariel, 31 December 2026), so each is shown as typed where it stands, and the run
 * says so. The step after the gate asks it of a document (title-block.js), the assembler of a part's file (assemble.js,
 * loadFileBody).
 * @param {object[]} blocks - the file's top-level blocks
 * @param {(node: object) => boolean} isPart - what ends the file's top level
 * @returns {object[]} the title tags, in order
 */
/** The kind of what the run says of a title written outside the title block (title.md, "A title is written in one
 *  place"). */
export const TITLE_OUTSIDE_RULE = 'meta:title-outside';
/** What the run says of a `<title>` outside `<meta>`, at the tag. */
export const TITLE_OUTSIDE = 'a <title> outside <meta> is not the document\'s title, so it is shown as typed. Write the title inside <meta>.';
/** What the run says of an `<article>` or a `<book>` with words after its bar, at the tag. */
export const barIsNoTitle = (tagname) => `the words after the bar of <${tagname}> are not the document's title, so the tag is shown as typed. `
  + 'Write the title inside <meta>.';
/** What the run says of an `<article>` or a `<book>` written around words, `<article>…</article>`, at the tag. */
export const wrapIsNoTitle = (tagname) => `the words inside <${tagname}> and </${tagname}> are not the document's title, so the tag is shown as `
  + 'typed around them. Write the title inside <meta>.';
/** The kind of what the run says of a part titled by its entry and by its own file's `<meta>`. */
export const SECOND_TITLE_OF_A_PART_RULE = 'assembly:second-title';
/** What the run says of it, at the file's `<meta>`: the entry's title stands. */
export const secondTitleOfAPart = (words) => `this part's title is "${words}", from its entry in the main file, so the title its own file gives is `
  + 'shown as typed. Write the title in one of the two places.';

export function titlesOutsideMeta(blocks, isPart) {
  const titles = [];
  for (const node of blocks) {
    if (isPart(node)) break;
    if (isTitleTag(node) && isEnscribeTag(node, 'title')) titles.push(node);
    else if (isLineOfTags(node)) titles.push(...node.children.filter((child) => isTitleTag(child) && isEnscribeTag(child, 'title')));
  }
  return titles;
}

/** The lines of a `<meta>` that hold a title tag, read as their tags (spaces aside), so the structuring finds the title
 *  among the `<meta>`'s own tags; a line with no title stays as written. */
export function titleLinesAsTags(nodes) {
  return nodes.flatMap((node) => (isLineOfTags(node) && node.children.some(isTitleTag) ? node.children.filter((child) => !isBlankText(child)) : [node]));
}

// The nodes, the spaces at their two ends aside.
function trimBlank(nodes) {
  let start = 0;
  let end = nodes.length;
  while (start < end && isBlankText(nodes[start])) start++;
  while (end > start && isBlankText(nodes[end - 1])) end--;
  return nodes.slice(start, end);
}

/**
 * Whether a structural tag's own content is its TITLE (the title rule; interpreter.md, "When the own content is a
 * title, and when it is text"). One rule for every section and book part: what follows the pipe is the title, and so is
 * what the long form encloses when it is a phrase or nothing (`<chapter>Frogs</chapter>` is `<chapter | Frogs>`), once
 * the metadata and comments written in it are set aside (ownContentParts) — unless a `<title>` is written there too: then
 * the phrase is text (#621). Anything else between the two tags (paragraphs, a figure, a heading, entries) is text, not
 * title (#572; Ariel's ruling 19-8 for a glossary, and on 2026-12-25 for every structural tag). What that text is, is
 * the tag's kind (enclosesItsBody): a glossary encloses it; any other tag is not closed in the shorthand, and the gate
 * reads it as the HTML reader reads one (normalize-to-canonical.js, readClosedStructuralTag). "A phrase" is the
 * parser's own record when the whole content is one paragraph (`paragraphUnwrapped`; recursive-content-spec.md, "One
 * paragraph, as the parser reads it" — tags written several to a line count, and so does one alone on its line that
 * sits in a line of text, #483), and otherwise one paragraph left beside the metadata, so no element is named here.
 * Reads the parser's recorded form and that record, so call it before any body is absorbed.
 */
export function ownContentIsTitle(node) {
  if (node?.form !== 'long' || node.paragraphUnwrapped === true) return true;
  const { metadata, rest } = ownContentParts(node);
  if (rest.length === 0) return true;
  return rest.length === 1 && rest[0]?.type === 'paragraph' && !metadata.some(namesTitle);
}

/**
 * Whether a structural tag's long form encloses its body: a book part of a body-enclosing type, an environment
 * (BODY_ENCLOSING_BOOK_PARTS: a glossary), as LaTeX's `theglossary` holds its entries. Every other section and book part
 * is a delimiter, a heading command: its closing tag ends nothing.
 */
export function enclosesItsBody(node) {
  return node?.tagname === 'book-part' && BODY_ENCLOSING_BOOK_PARTS.has(node.kwargs?.type);
}

/**
 * Whether a structural tag always has a title element — an empty one when no title is written,
 * which is where its number appears. True for every section and book part except one that encloses its body (a
 * glossary), in every form: a glossary is titled only when a title is written for it (its pipe content, a phrase alone
 * in its long form, or a `<title>` written for it), as JATS's `<glossary>` has `title?` and an article is titled only
 * from its `<meta>`; it is never numbered.
 */
export function alwaysHasTitleElement(node) {
  return !enclosesItsBody(node);
}

/**
 * The title element made from a section's or book part's own content (already parsed by
 * recursive-content). Paragraph wrappers are removed — a lone paragraph's children are the title's
 * content, and several paragraphs' children run together — and empty or absent content gives an
 * empty title element.
 *
 * @param {object} node - a section-family or book-part enscribeTag, before its body is gathered
 * @returns {object} the `<tag>-title` enscribeTag
 */
export function titleFromOwnContent(node) {
  const own = Array.isArray(node.content) ? node.content : [];
  const inline = own.flatMap((n) => (n?.type === 'paragraph' ? (n.children ?? []) : [n]));
  // The title's own tag, when the document was read from HTML (ehtml-spelling.md, "The link"): its link rides here.
  return markWithLink(makeTag(TITLE_TAGNAME_MAP.get(node.tagname), inline), node.data?.emdTitleFrom);
}

const childrenOf = (node) => (Array.isArray(node?.content) ? node.content : (Array.isArray(node?.children) ? node.children : []));

/**
 * The title element of a section or book part — a DIRECT `<tag>-title` child for a section, one inside
 * the synthesized `<meta>` for a book part — or null (and null for any other node). The one reader
 * every surface uses: numbering's stamp and the title a cross-reference shows for an unnumbered heading, the book scaffold (rails, page
 * stems, page titles), and the cross-reference registry.
 */
export function findTitleNode(node) {
  const titleTag = TITLE_TAGNAME_MAP.get(node?.tagname);
  if (!titleTag) return null;
  const kids = childrenOf(node);
  let title = kids.find((c) => isEnscribeTag(c, titleTag));
  if (!title) {
    const meta = kids.find((c) => isEnscribeTag(c, 'meta'));
    if (meta) title = childrenOf(meta).find((c) => isEnscribeTag(c, titleTag));
  }
  return title ?? null;
}

/** A heading's address on the page: the id its author wrote, or the one computed from its words (plugins/heading-levels.js;
 *  toc-and-numbering.md, "A heading's address"). Null for a heading in a box. */
export const addressOf = (node) => node.id ?? node.computedAddress ?? null;

/** The words of a section's or book part's title, on one line: '' when it is untitled. Its number is no part of them (it
 *  is drawn by the render), nor is the body. Read by a heading's address, the book's rails and page names, and the
 *  numbering, which keeps it as what a reference to the heading says (numbering.js, targetNameOf). */
export function titleTextOf(node) {
  return plainWords(findTitleNode(node));
}
