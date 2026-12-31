// What each place reads (shorthand-syntax.md, "What each place reads"; design-reader-states-1.md, accepted in replies
// 86 and 88 to session 41). The reader reads a file once, and at every place it knows what it stands in: the top of the
// file, a tag's words, a Markdown quotation or list item. Each such state recognizes some tags and reads every other tag
// as words, shown as typed. Which tags it recognizes comes from facts the interpreter derives from the vocabulary and
// hands to the parser (`languageParser`, interpreter/lib/content-model.js), as it hands it the tags that sit in a line:
// the parser knows no tag by name.

/**
 * @typedef {object} ReaderPlaces
 * @property {(name: string) => string|null} entry - the entry a name spells (its own name, an alias's, a shorthand's), or null
 * @property {(tag: string) => 'inline'|'block'|'section'|'top'|'named'|null} place - where a tag may stand, by its kind;
 *   null where the vocabulary records none (#597)
 * @property {(holder: string) => Set<string>} names - the tags a holder names (its parts)
 * @property {(holder: string) => Set<string>|null} holds - the kinds a holder holds, or null when its entry lists none
 * @property {(holder: string) => Set<string>} excludes - the tags a holder may never hold, however deep
 * @property {(tag: string) => string[]} heldBy - the tags that name a tag placed `named` (where it stands)
 * @property {(holder: string) => boolean} ownDocument - whether a holder's words are a document of their own
 * @property {Set<string>} namedAtTop - the parts a document's regions name, which the top of a file recognizes
 * @property {(holder: string) => boolean} holdsWordsOnly - whether a holder holds words and nothing else
 * @property {(tag: string) => boolean} takesLabel - whether a tag takes a label, so a cross-reference can name it
 */

/**
 * Why the place `holders` does not recognize a tag `name`, or null when it does. `holders` are outermost first: tag
 * names, and `blockquote` / `li` for Markdown's quotation and list item, which read as those tags' words do.
 *
 * @param {ReaderPlaces|null} places - the vocabulary's facts; with none, every tag is recognized
 * @param {string} name - the tag's name, as written
 * @param {string[]} holders
 * @returns {null | { holder: string|null, reason: 'top'|'named'|'kind'|'excluded', tag: string }}
 */
export function declined(places, name, holders) {
  if (!places) return null
  const tag = places.entry(name)
  // A name the vocabulary does not hold is read as a tag, as before: the run says later that it is unknown.
  if (!tag) return null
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
  for (const name of chain) {
    const holder = entryOf(name)
    if (holder && places.excludes(holder).has(tag)) return { holder: name, reason: 'excluded', tag }
  }
  const place = places.place(tag)
  if (chain.length === 0) {
    const named = places.namedAtTop.has(tag) || (document !== null && places.names(document).has(tag))
    return place === 'named' && !named ? { holder: null, reason: 'named', tag } : null
  }
  const holderName = chain[chain.length - 1]
  const holder = entryOf(holderName)
  // A holder the vocabulary does not hold places nothing.
  if (!holder || places.names(holder).has(tag)) return null
  if (place === 'top' || place === 'named') return { holder: holderName, reason: place, tag }
  const kinds = places.holds(holder)
  // A tag whose kind the vocabulary does not record (place null) is refused by no kind.
  if (kinds && place !== null && !kinds.has(place)) return { holder: holderName, reason: 'kind', tag }
  return null
}

/** How a place is named in a warning: a tag by its name, Markdown's quotation and list item in words. */
function placeName(holder, places) {
  if (holder === null) return 'at the top of the file'
  if (holder === MARKDOWN_QUOTATION) return 'inside a quotation'
  if (holder === MARKDOWN_ITEM) return 'inside a list item'
  return `inside <${holder}>${places?.holdsWordsOnly(places.entry(readsAs(holder)) ?? holder) ? ', which holds only words' : ''}`
}

/** Markdown's quotation and list item, as a place: they read as a `<blockquote>`'s and an `<li>`'s words do. */
export const MARKDOWN_QUOTATION = '\u0000quotation'
export const MARKDOWN_ITEM = '\u0000item'

/** The tag a Markdown container reads as. */
export function readsAs(holder) {
  if (holder === MARKDOWN_QUOTATION) return 'blockquote'
  if (holder === MARKDOWN_ITEM) return 'li'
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
  const where = placeName(why.holder, why.reason === 'kind' ? places : null)
  if (why.reason === 'excluded') {
    // A tag barred from its own kind that takes a label is referred to by one (reply 89 to session 41: a note that
    // refers to another note writes a cross-reference to it).
    const refers = places?.entry(readsAs(why.holder)) === why.tag && places.takesLabel(why.tag)
      ? ` To refer to another ${why.tag}, give that ${why.tag} a label and write <xref @label>.`
      : ''
    return `${name} — not read ${where}, which may not hold it; shown as typed.${refers}`
  }
  if (why.reason === 'top') return `${name} — not read ${where}; shown as typed. A <${name}> stands at the top of a file.`
  if (why.reason === 'named') {
    // Where it stands, when one tag names it (a library in a store): the place to move it to.
    const by = places?.heldBy?.(why.tag) ?? []
    return `${name} — not read ${where}; shown as typed. A <${name}> stands only in ${by.length === 1 ? `a <${by[0]}>` : 'a tag that holds it'}.`
  }
  return `${name} — not read ${where}; shown as typed.`
}

/** The warning for a closing tag that pairs with no opener. */
export const noOpenerWords = (name) => `${name} — closing tag with no opening tag; shown as typed.`

/**
 * Each tag its place did not recognize, and each closing tag that paired with no opener (parser/long-form-container.js),
 * said through the run's record at its place, with its kind: `not-read`, `no-opening-tag`. The reader marks them on the
 * text it shows as typed; it has no file to say them to.
 */
export function sayNotRead(tree, file) {
  if (!file?.message) return
  ;(function walk(node) {
    const why = node.type === 'text' ? node.data?.enscribeNotRead : null
    if (why) {
      file.message(why.words, node.position, why.closer ? 'enscribe:no-opening-tag' : 'enscribe:not-read')
      delete node.data.enscribeNotRead
    }
    // A tag's words stand in its content, what it carries read from its attributes in its parts.
    for (const kid of node.children ?? []) walk(kid)
    if (Array.isArray(node.content)) for (const kid of node.content) walk(kid)
    for (const kid of node.parts ?? []) walk(kid)
  })(tree)
}
