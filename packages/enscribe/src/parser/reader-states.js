// What each place reads (shorthand-syntax.md, "What each place reads"; design-reader-states-1.md, accepted in replies
// 86 and 88 to session 41). The reader reads a file once, and at every place it knows what it stands in: the top of the
// file, a tag's words, a Markdown quotation or list item. Each such state recognizes some tags and reads every other tag
// as words, shown as typed. Which tags it recognizes comes from facts the interpreter derives from the vocabulary and
// hands to the parser (`languageParser`, interpreter/lib/content-model.js), as it hands it the tags that sit in a line:
// the parser knows no tag by name.

import { aOrAn } from '../core/a-or-an.js'
import { wordsNotReadSentence } from '../core/words-not-read.js'

/**
 * @typedef {object} ReaderPlaces
 * @property {(name: string) => string|null} entry - the entry a name spells (its own name, an alias's, a shorthand's), or null
 * @property {(tag: string) => 'inline'|'block'|'section'|'top'|'named'|'none'|null} place - where a tag may stand, by its
 *   kind; `none` for a tag no place reads (Enscribe makes it); null where the vocabulary records none (#597)
 * @property {(holder: string) => Set<string>} names - the tags a holder names (its parts)
 * @property {(holder: string) => Set<string>|null} holds - the kinds a holder holds, or null when its entry lists none
 * @property {(holder: string) => Set<string>} excludes - the tags a holder may never hold, however deep
 * @property {(tag: string) => string[]} heldBy - the tags that name a tag placed `named` (where it stands)
 * @property {(holder: string) => boolean} ownDocument - whether a holder's words are a document of their own
 * @property {Set<string>} namedAtTop - the parts a document's regions name, which the top of a file recognizes
 * @property {(holder: string) => boolean} holdsWordsOnly - whether a holder holds words and nothing else
 * @property {(tag: string) => boolean} takesLabel - whether a tag takes a label, so a cross-reference can name it
 * @property {(tag: string) => boolean} once - whether a tag stands at most once in the place that holds it (`occurs`)
 * @property {(tag: string) => string} countsAs - the tag a tag is counted as where it is allowed once (`counts_as`), else itself
 * @property {(tag: string) => string|null} writtenAs - what the author writes instead of a tag no place reads (`written_as`)
 * @property {(tag: string) => boolean} divides - whether a tag is a part of a document's outline, whose words follow it at
 *   the top of a file (a section, a book's part, a glossary)
 * @property {(holder: string) => boolean} holdsPages - whether a holder's words are pages (a website's menu)
 * @property {(holder: string) => Set<string>|null} takesOnly - for a tag that is not shown and whose text no format's
 *   reader reads (a `<config>`, a `<data>`), the tags it takes from its text; the reader keeps the rest of it as typed
 *   (from-markdown.js, keepTextAsTyped). Null for every other tag
 */

/**
 * Why the place `holders` does not recognize a tag `name`, or null when it does. `holders` are outermost first: tag
 * names, and `blockquote` / `li` for Markdown's quotation and list item, which read as those tags' words do.
 *
 * @param {ReaderPlaces|null} places - the vocabulary's facts; with none, every tag is recognized
 * @param {string} name - the tag's name, as written
 * @param {string[]} holders
 * @returns {null | { holder: string|null, reason: 'top'|'named'|'kind'|'excluded'|'none', tag: string }}
 */
export function declined(places, name, holders) {
  if (!places) return null
  const tag = places.entry(name)
  // A name the vocabulary does not hold is read as a tag, as before: the run says later that it is unknown.
  if (!tag) return null
  // A tag no place reads (`source_position: none`): Enscribe makes it, so it is words wherever it is written, the top of
  // a file included (shape-tokens.md, "Where an element sits"; design-typed-in-the-reader-1).
  if (places.place(tag) === 'none') return { holder: null, reason: 'none', tag }
  // A holder whose words are a document of their own (a minipage, a website's menu) is the top of a file again, which
  // recognizes also the tags that holder names (a menu's items and groups).
  const entryOf = (holder) => places.entry(readsAs(holder))
  let from = 0
  let document = null
  for (let i = holders.length - 1; i >= 0; i--) {
    const holder = entryOf(holders[i])
    if (holder && places.ownDocument(holder)) { from = i + 1; document = holder; break }
  }
  const chain = holders.slice(from)
  // An element's exclusions hold in its own words too, however deep: a minipage's words are a document of their own, and
  // a minipage excludes a <config> (shape-tokens.md, "Tags a tag may never hold").
  for (const name of document === null ? chain : holders.slice(from - 1)) {
    const holder = entryOf(name)
    if (holder && places.excludes(holder).has(tag)) return { holder: name, reason: 'excluded', tag }
  }
  const place = places.place(tag)
  if (chain.length === 0) {
    const named = places.namedAtTop.has(tag) || (document !== null && places.names(document).has(tag))
    return place === 'named' && !named ? { holder: null, reason: 'named', tag } : null
  }
  const holderName = chain[chain.length - 1]
  if (holderName === LINE_OF_TEXT) return lineDeclines(places, tag, place, chain, document, entryOf)
  const holder = entryOf(holderName)
  // A holder the vocabulary does not hold places nothing.
  if (!holder || places.names(holder).has(tag)) return null
  if (place === 'top' || place === 'named') return { holder: holderName, reason: place, tag }
  const kinds = places.holds(holder)
  // A tag whose kind the vocabulary does not record (place null) is refused by no kind.
  if (kinds && place !== null && !kinds.has(place)) return { holder: holderName, reason: 'kind', tag }
  return null
}

/**
 * What a line of text does not recognize (shorthand-syntax.md, "What each place reads"): a tag placed `top`, a part that
 * the tag holding the line does not name, a section; and a display where that tag holds only words (a bold, a
 * caption). A tag that sits in a line, and a tag whose kind the vocabulary does not record, it reads. At the top of a
 * file the line's holder is no tag, so it names nothing; in a document of its own (a minipage's words, a menu's) the
 * line names what that document names. The warning names the tag holding the line where it holds no sections or holds
 * only words, as before; a line itself otherwise.
 */
function lineDeclines(places, tag, place, chain, document, entryOf) {
  const ownName = chain.length > 1 ? chain[chain.length - 2] : null
  const own = ownName === null ? null : entryOf(ownName)
  // A holder the vocabulary does not hold places nothing.
  if (ownName !== null && !own) return null
  const namer = own ?? document
  if (namer && places.names(namer).has(tag)) return null
  if (place === 'top' || place === 'named') return { holder: ownName ?? LINE_OF_TEXT, reason: place, tag }
  const kinds = own ? places.holds(own) : null
  if (place === 'section') return { holder: kinds && !kinds.has('section') ? ownName : LINE_OF_TEXT, reason: 'kind', tag }
  if (place === 'block' && own && places.holdsWordsOnly(own)) return { holder: ownName, reason: 'kind', tag }
  return null
}

/**
 * The place a tag allowed once is counted in (shorthand-syntax.md, "What each place reads", "A tag allowed once"), from
 * the holders of where it stands, outermost first, each `{ name, at }`: `at` is where the holder begins, null for the
 * holders of this reading itself (a tag's words read again later, whose words are this reading's). The place is the
 * innermost holder, a line of text aside. At the top of the file, or of a holder whose words are a document of their
 * own, it is that document (`top`): there each part of the outline is a place of its own for the tags it names (a
 * chapter's own `<meta>`), and where the document's words are pages (a website's menu) each page is one, for every tag;
 * the reading gives those by where each begins.
 *
 * @param {ReaderPlaces} places
 * @param {{ name: string, at: number|null }[]} held
 * @returns {{ key: string, holder: string|null, pages: boolean, top: boolean }}
 */
export function onceIn(places, held) {
  const chain = held.filter((h) => h.name !== LINE_OF_TEXT)
  let from = 0
  let document = null
  for (let i = chain.length - 1; i >= 0; i--) {
    const entry = places.entry(readsAs(chain[i].name))
    if (entry && places.ownDocument(entry)) { from = i + 1; document = chain[i]; break }
  }
  const inner = chain.slice(from)
  if (inner.length) {
    const holder = inner[inner.length - 1]
    return { key: `in ${holder.at ?? 'reading'}`, holder: holder.name, pages: false, top: false }
  }
  if (!document) return { key: 'top', holder: null, pages: false, top: true }
  return { key: `document ${document.at ?? 'reading'}`, holder: document.name, pages: places.holdsPages(places.entry(readsAs(document.name))), top: true }
}

/** How a place is named in a warning: a tag by its name, Markdown's quotation and list item in words. */
function placeName(holder, places) {
  if (holder === null) return 'at the top of the file'
  if (holder === LINE_OF_TEXT) return 'in a line of text'
  if (holder === MARKDOWN_QUOTATION) return 'inside a quotation'
  if (holder === MARKDOWN_ITEM) return 'inside a list item'
  return `inside <${holder}>${places?.holdsWordsOnly(places.entry(readsAs(holder)) ?? holder) ? ', which holds only words' : ''}`
}

/** Markdown's quotation and list item, as a place: they read as a `<blockquote>`'s and an `<li>`'s words do. */
export const MARKDOWN_QUOTATION = '\u0000quotation'
export const MARKDOWN_ITEM = '\u0000item'
/** A line of text, the last holder of a tag read in a line's words: a paragraph's, a heading's, a table cell's. */
export const LINE_OF_TEXT = '\u0000line'

/** The tag a Markdown container reads as. */
export function readsAs(holder) {
  if (holder === MARKDOWN_QUOTATION) return 'blockquote'
  if (holder === MARKDOWN_ITEM) return 'li'
  if (holder === LINE_OF_TEXT) return 'p'
  return holder
}

/**
 * The warning for a tag a place does not recognize (shorthand-syntax.md, "What each place reads", its words).
 *
 * @param {{ holder: string|null, reason: string, tag: string }} why
 * @param {string} name - the tag's name as written, or `heading` for a heading
 * @param {ReaderPlaces|null} places
 */
export function notReadWords(why, name, places) {
  if (why.reason === 'second') {
    // A tag allowed once, found again in its place (onceIn): the place, and that it holds one; of the tag it counts as
    // (`counts_as`: a <book-part-title> after a <title> is a second <title>).
    const where = why.holder === null ? 'at the top of the file' : why.pages ? 'in a page written in the menu' : why.part ? `in this <${why.holder}>` : `inside <${why.holder}>`
    const holds = why.holder === null ? 'A file' : why.pages ? 'A page' : `${aOrAn(why.holder) === 'an' ? 'An' : 'A'} <${why.holder}>`
    const one = why.countedAs ?? name
    return `${name} — a second <${one}> ${where}; shown as typed. ${holds} holds one <${one}>.`
  }
  if (why.reason === 'none') {
    // A tag no place reads: what the author writes instead, where its entry says it, else that Enscribe makes it.
    const instead = places?.writtenAs?.(why.tag)
    return `${name} — not read; shown as typed. ${instead ? `Write ${instead} instead.` : `Enscribe makes <${why.tag}> itself.`}`
  }
  const where = placeName(why.holder, why.reason === 'kind' ? places : null)
  if (why.reason === 'excluded') {
    // A tag barred from its own kind that takes a label is referred to by one (reply 89 to session 41: a note that
    // refers to another note writes a cross-reference to it).
    const refers = places?.entry(readsAs(why.holder)) === why.tag && places.takesLabel(why.tag)
      ? ` To refer to another ${why.tag}, give that ${why.tag} an id and write <xref @id>.`
      : ''
    return `${name} — not read ${where}, which may not hold it; shown as typed.${refers}`
  }
  const subject = `${aOrAn(name) === 'an' ? 'An' : 'A'} <${name}>`
  if (why.reason === 'top') return `${name} — not read ${where}; shown as typed. ${subject} stands at the top of a file.`
  if (why.reason === 'named') {
    // Where it stands, when one tag names it (a library in a store): the place to move it to.
    const by = places?.heldBy?.(why.tag) ?? []
    return `${name} — not read ${where}; shown as typed. ${subject} stands only in ${by.length === 1 ? `${aOrAn(by[0])} <${by[0]}>` : 'a tag that holds it'}.`
  }
  return `${name} — not read ${where}; shown as typed.`
}

/**
 * The warning for text inside a tag that is not shown and takes only some tags from its text (a `<config>`, a `<data>`;
 * ReaderPlaces.takesOnly): the one sentence of text a tag does not read (core/words-not-read.js), with what the tag
 * takes instead. A tag that takes none is a tag of settings (traits.md, `body: none`).
 * @param {string} holder - the tag's entry
 * @param {Set<string>} takes - the tags it takes
 * @returns {string}
 */
export function textNotReadWords(holder, takes) {
  const subject = `${aOrAn(holder) === 'an' ? 'An' : 'A'} <${holder}>`
  const names = [...takes].map((tag) => `<${tag}>`)
  const instead = names.length === 0 ? `${subject} takes no text: its settings are written in its tag.`
    : `${subject} holds only ${names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`}.`
  return wordsNotReadSentence(holder, instead)
}

/** The warning for a closing tag that pairs with no opener. */
export const noOpenerWords = (name) => `${name} — closing tag with no opening tag; shown as typed.`
