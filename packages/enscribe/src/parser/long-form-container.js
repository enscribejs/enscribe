// A long form over lines is a container of lines (shorthand-syntax.md, "A long form whose closer starts a later line";
// design-reader-states-1.md, step 1, accepted in replies 86 and 88 to session 41), and what each place reads
// ("What each place reads"). Three constructs and the reading of a place:
//
// - the container: a long form's opener, at block position, starts it; micromark's document reader keeps it open while
//   it reads the lines, in the one reading of the file, as it keeps a quotation open. At a line that begins with its
//   closing tag the container declines the line: it ends, and everything still open inside it ends with it. The closing
//   tag is then read where the line is read, outside the box (the closing line, below), so words after it on its line are
//   the box's next sibling (#811). Tags pair in order: a closing line is the innermost open long form's of its name.
// - the closing line: at block position, a line that begins with the closing tag of a box that ended on that line.
// - the tags a place does not recognize, and closing tags that pair with no opener: shown as typed, each with a warning.
//
// micromark's internals this reads, each named where it is read: the document reader's `events`, the child flow's
// `currentConstruct` (as `blockStillOpen` in syntax.js reads it), the container's `containerState`, the parser's `lazy`
// lines.

import { markdownLineEnding, markdownSpace } from 'micromark-util-character'
import { HOLDS_NOTHING } from '../core/tag-forms.js'
import { keepsWordsAsWritten, getContentHandler } from '../core/dsl-registry.js'
import { declined, onceIn, readsAs, MARKDOWN_QUOTATION, MARKDOWN_ITEM, LINE_OF_TEXT, notReadWords, noOpenerWords } from './reader-states.js'
import { quotedValue } from './quoted-value.js'
import { FOOTNOTE_SIGIL_TAGNAME } from './from-markdown.js'
import { longestSign } from '../core/tagname-sigil-map.js'

const LT = 60
const GT = 62
const SLASH = 47
const PIPE = 124
const HASH = 35
const DQUOTE = 34
const SQUOTE = 39
const DOLLAR = 36
const GRAVE = 96
const CARET = 94

const isAsciiAlpha = (code) => (code >= 65 && code <= 90) || (code >= 97 && code <= 122)
const isNameChar = (code) => code !== null && (isAsciiAlpha(code) || (code >= 48 && code <= 57) || code === 45 || code === 95 || code === 58 || code === 46)

/** The Enscribe long forms read as containers in this reading, in the order they opened (one list per parse). */
function containersOf(parser) {
  return (parser._enscribeContainers ??= [])
}

/**
 * The tags whose words this reading reads as a document (words-as-content.js), each `{ at, end, name }`: the offsets where
 * its words begin and where its closer begins, and its name. A tag holds the places of its words, as a box holds its
 * lines, and its words are a tag's words, where indented code is off (one list per parse, in the order the finder read
 * the tags).
 */
function tagWordsOf(parser) {
  return (parser._enscribeWords ??= [])
}

/**
 * Record a tag whose words this reading reads as a document (words-as-content.js, when it marks them), once: the held
 * paragraph's reading of a paragraph's lines (held-paragraph.js) meets the same tag before the paragraph's own reading.
 */
export function recordWords(parser, span) {
  const words = tagWordsOf(parser)
  if (!words.some((known) => known.at === span.at && known.end === span.end)) words.push(span)
}

/**
 * Whether Markdown's indented code is read at the line being read (shorthand-syntax.md, "A long form whose closer starts
 * a later line": it is on at the top of a file, and off in a tag's words). A tag's words are off whether they are read
 * again from a string, by a reader that leaves indented code out, or read once, as a box's lines (design-one-reading-1.md,
 * (A)): a line that a box holds is a tag's words, unless a run of their own reads the box's words (a minipage's).
 * @param {import('micromark-util-types').TokenizeContext} self
 */
export function indentedCodeOn(self) {
  if (readerLeavesOut(self.parser)) return false
  return !boxHoldsWords(self.parser, self.now())
}

/** Whether the reader leaves indented code out everywhere (the reading of a tag's words from a string). */
const readerLeavesOut = (parser) => (parser._enscribeLeftOut ?? parser.constructs.disable.null).includes('codeIndented')

/**
 * Whether the innermost box that holds the place `at` holds a tag's words: a box whose words a run of their own reads
 * (a minipage's) is read as a file is.
 */
function boxHoldsWords(parser, at) {
  let inner = null
  for (const box of containersOf(parser)) if (box.at < at.offset && !box.endedBefore(at.line) && (box.line === at.line || box.lines.has(at.line)) && (!inner || box.at > inner.at)) inner = box
  // A tag's words read as a document (words-as-content.js) are a tag's words too.
  for (const words of tagWordsOf(parser)) if (words.at <= at.offset && at.offset < words.end && (!inner || words.at > inner.at)) inner = words
  return inner !== null && !inner.ownRun
}

/**
 * The parser's own answer to "is indented code off?", made to follow the place: off in a box's words, as in any tag's words
 * (indentedCodeOn). micromark asks it before it tries its indented code at all, and its constructs and its extensions' ask
 * it to measure a line's indentation (`parser.constructs.disable.null.includes('codeIndented')`: a paragraph's next line,
 * a GFM table's delimiter row, a fence's closing line, a block quote's or a list item's marker). They ask it while the flow
 * reads a line, or while the document reads the containers of the line the flow waits for: the place is the flow's (the
 * flow the document last handed a chunk, micromark's `chunkFlow`, as flowOpen reads it). The one change to micromark's
 * state; `test/one-reading.test.js` holds it against the installed micromark.
 */
function answerByPlace(parser) {
  const left = parser.constructs.disable.null
  if (parser._enscribeLeftOut || left.includes('codeIndented')) return
  parser._enscribeLeftOut = [...left]
  const byPlace = [...left]
  byPlace.includes = function includes(name, from) {
    if (name === 'codeIndented') {
      const document = documentOf(parser)
      const flow = document && lastFlow(document)
      return Boolean(flow && boxHoldsWords(parser, flow.now()))
    }
    return Array.prototype.includes.call(this, name, from)
  }
  parser.constructs.disable.null = byPlace
}

/**
 * The flow the document last handed a chunk of a line, or null before a line reaches a flow. The read relies on micromark's
 * document events holding a `chunkFlow` token per line and on that token's `_tokenizer`, the child flow (measured on
 * micromark 4.0.2); a chunk with no tokenizer throws `failed` rather than guesses. It serves the place of indented code
 * (answerByPlace) and whether a block in a list item is still open (syntax.js, blockStillOpen); `test/item-container.test.js`
 * and `test/one-reading.test.js` hold it against the installed micromark.
 * @param {import('micromark-util-types').TokenizeContext} document
 * @param {string} [failed]
 */
export function lastFlow(document, failed = READ_FAILED) {
  for (let index = document.events.length - 1; index >= 0; index--) {
    const token = document.events[index][1]
    if (token.type !== 'chunkFlow') continue
    if (!token._tokenizer) throw new Error(failed)
    return token._tokenizer
  }
  return null
}

const READ_FAILED =
  "enscribe: cannot tell where the flow reads. The read relies on micromark's document events holding a `chunkFlow` token " +
  "per line and that token's `_tokenizer` (measured on micromark 4.0.2); one of them has changed (parser/long-form-container.js, " +
  'lastFlow; test/one-reading.test.js).'

/**
 * Does a box end at this line, at its closing line? Its continuation said so when the document read the line's containers,
 * before the flow reads the line: a paragraph held open by a tag (held-paragraph.js, `endsHere`) ends there, as it ends
 * where a quotation or a list item ends (shorthand-syntax.md, "A container ends first").
 * @param {any} parser
 * @param {number} line
 */
export function boxEndsAt(parser, line) {
  return containersOf(parser).some((box) => box.closedAt !== null && box.closedAt.line === line)
}

/**
 * The list items written with a marker (`<li>`, `<->`, `<*>`; syntax.js, makeItemContainer) open in this reading, in the
 * order they opened: each `{ at, end }`, `end` set when it ends. An item's words are an `<li>`'s.
 */
export function itemsOf(parser) {
  return (parser._enscribeItems ??= [])
}

/**
 * The document reader reading now, which a construct of the document records (`recordDocument`, below): the file's, or,
 * once the file is read, one that reads a tag's words (words-as-content.js), which micromark writes whole, one after
 * another.
 */
const documentOf = (parser) => parser._enscribeDocument

/** Every document reader of this parse: the file's first, then those of tags' words, in the order they began. */
const documentsOf = (parser) => parser._enscribeDocuments ?? []

/**
 * What stands open in the box's flow, read now: whether it is inside code, and the names of the tags open in it that
 * the finder reads (shorthand-syntax.md, "A long form whose closer starts a later line"). Code is a fence or an HTML
 * block it has begun (#984), or a tag whose words are kept as written, past its opener (a long form, a sign, Markdown's
 * `$$`, a tag over lines at the start of a block: `_enscribeKept`, syntax.js): nothing inside them is a tag, so the
 * line is theirs. A code span or a kept tag in a paragraph is read with the paragraph's words, later: the box's closing
 * line ends the paragraph first (held-paragraph.js, `endsHere`). A tag the finder reads, past its opener (a tag opened after a closing tag on its line, #811),
 * takes a closing line of its own name, as an inner box does: the innermost open long form of a name takes its closing
 * line. Read from the child flow's events. A flow that asks whether a line ends its paragraph tries an HTML block or a
 * table on that line and waits for the next line to decide; what it tries stands after the open paragraph, and is a
 * look ahead: neither code nor a tag. So is an opener still being read over lines. (micromark's internals: the
 * document's `chunkFlow` tokens, each with its `_tokenizer`, the child flow, and that flow's `events`.)
 */
function flowOpen(document) {
  for (let index = document.events.length - 1; index >= 0; index--) {
    const token = document.events[index][1]
    if (token.type !== 'chunkFlow') continue
    const open = []
    // Every token open in the flow, of any kind: none open means the line begins a block, where Markdown's indented
    // code may begin; a paragraph, or a construct the flow still waits on, goes on with an indented line.
    let depth = 0
    for (const [kind, flowToken] of token._tokenizer?.events ?? []) {
      depth += kind === 'enter' ? 1 : -1
      if (flowToken.type === 'enscribeLongFormOpen') {
        if (kind === 'exit' && open.length && open[open.length - 1].token.type === 'enscribeLongFormTag') open[open.length - 1].opened = true
        continue
      }
      if (!WATCHED.has(flowToken.type)) continue
      if (kind === 'enter') open.push({ token: flowToken, opened: false })
      else {
        const at = open.findLastIndex((entry) => entry.token.type === flowToken.type)
        if (at !== -1) open.splice(at, 1)
      }
    }
    const paragraph = open.findIndex((entry) => entry.token.type === 'content')
    const before = paragraph === -1 ? open : open.slice(0, paragraph)
    const code = before.some(({ token: t, opened }) => t.type === 'codeFenced' || t.type === 'htmlFlow' || (t.type === 'enscribeLongFormTag' && opened && t._enscribeKept) || (t.type === 'enscribeTag' && t._enscribeKept && t._enscribeContent))
    const names = before.filter(({ token: t, opened }) => t.type === 'enscribeLongFormTag' && opened && !t._enscribeKept).map(({ token: t }) => t._enscribeName)
    // Markdown's indented code goes on only at a line indented four columns: the line's indentation decides.
    const indentedCode = before.some(({ token: t }) => t.type === 'codeIndented')
    return { code, indentedCode, names, atBlock: depth === 0 }
  }
  return { code: false, indentedCode: false, names: [], atBlock: true }
}
const WATCHED = new Set(['codeFenced', 'codeIndented', 'htmlFlow', 'content', 'enscribeLongFormTag', 'enscribeTag'])

// ── The place being read ──────────────────────────────────────────────────────────────────────

/**
 * The holders of the line being read, outermost first, at its position `before`: the tags whose words are being read
 * (the second reading of a tag's words), then the long forms and Markdown containers that go on at this line. A Markdown
 * container goes on at a line where its mark (`>`, an item's indent) stands on it; micromark ends it only after reading
 * the line that does not go on in it, so the marks of the line say it, not its end.
 */
function holdersOnLine(self, reading, before, document = documentOf(self.parser)) {
  return heldOnLine(self, reading, before, document).map((held) => held.name)
}

/**
 * The holders of the line being read, as holdersOnLine gives them, each with where it begins (`at`: a long form's
 * opener, an item's marker, a Markdown container's mark on this line; null for the holders of this reading itself).
 */
function heldOnLine(self, reading, before, document = documentOf(self.parser)) {
  const line = self.now().line
  const found = []
  for (const box of containersOf(self.parser)) {
    if (box.at < before && !box.endedBefore(line) && (box.line === line || box.lines.has(line))) found.push({ order: box.lineAt.get(line) ?? box.at, at: box.at, name: box.name })
  }
  for (const item of itemsOf(self.parser)) if (item.at < before && item.end === null) found.push({ order: item.at, at: item.at, name: 'li' })
  for (const words of tagWordsOf(self.parser)) if (words.at <= before && before < words.end) found.push({ order: words.at, at: words.at, name: words.name })
  if (document) {
    for (let index = document.events.length - 1; index >= 0; index--) {
      const [kind, token] = document.events[index]
      if (token.start.line < line) break
      if (kind !== 'enter' || token.start.offset >= before) continue
      if (token.type === 'blockQuotePrefix') found.push({ order: token.start.offset, at: token.start.offset, name: MARKDOWN_QUOTATION })
      else if (token.type === 'listItemPrefix' || token.type === 'listItemIndent') found.push({ order: token.start.offset, at: token.start.offset, name: MARKDOWN_ITEM })
    }
  }
  found.sort((a, b) => a.order - b.order)
  return [...reading.holders.map((name) => ({ name, at: null })), ...found.map(({ name, at }) => ({ name, at }))]
}

/** The spans of this parse's containers, each with the one around it, sorted by where they start (built once, at need). */
function spansOf(parser) {
  // Built again when this reading has found more: a box, a tag's words or a document that reads them (words-as-content.js).
  const documents = documentsOf(parser)
  const key = `${containersOf(parser).length}/${tagWordsOf(parser).length}/${documents.length}/${documents.reduce((n, d) => n + d.events.length, 0)}`
  if (parser._enscribeSpans && parser._enscribeSpansKey === key) return parser._enscribeSpans
  const spans = []
  for (const box of containersOf(parser)) spans.push({ start: box.at, end: box.end ?? Infinity, name: box.name })
  for (const words of tagWordsOf(parser)) spans.push({ start: words.at, end: words.end, name: words.name })
  for (const [kind, token] of documentsOf(parser).flatMap((document) => document.events)) {
    if (kind !== 'enter') continue
    if (token.type === 'blockQuote') spans.push({ start: token.start.offset, end: token.end?.offset ?? Infinity, name: MARKDOWN_QUOTATION })
    else if (token.type === 'listOrdered' || token.type === 'listUnordered') spans.push({ start: token.start.offset, end: token.end?.offset ?? Infinity, name: MARKDOWN_ITEM })
    else if (token.type === 'enscribeItem') spans.push({ start: token.start.offset, end: token.end?.offset ?? Infinity, name: 'li' })
  }
  spans.sort((a, b) => a.start - b.start || b.end - a.end)
  const open = []
  for (const span of spans) {
    while (open.length && open[open.length - 1].end <= span.start) open.pop()
    span.parent = open[open.length - 1] ?? null
    open.push(span)
  }
  parser._enscribeSpans = spans
  parser._enscribeSpansKey = key
  return spans
}

/** The holders of a place in a line's words, read once the whole file is read: the spans that hold it, outermost first. */
function holdersAt(self, reading, offset) {
  return heldAt(self, reading, offset).map((held) => held.name)
}

/** The holders of a place in a line's words, as holdersAt gives them, each with where it begins (as heldOnLine). */
function heldAt(self, reading, offset) {
  const spans = spansOf(self.parser)
  let low = 0
  let high = spans.length - 1
  let found = -1
  while (low <= high) {
    const middle = (low + high) >> 1
    if (spans[middle].start < offset) { found = middle; low = middle + 1 } else high = middle - 1
  }
  const chain = []
  for (let span = found >= 0 ? spans[found] : null; span; span = span.parent) if (span.end > offset) chain.unshift({ name: span.name, at: span.start })
  return [...reading.holders.map((name) => ({ name, at: null })), ...chain]
}

// ── A tag allowed once ────────────────────────────────────────────────────────────────────────

/** Where the first of each tag allowed once stands, by its place (one map per parse): place and tag → its offset. */
const firstsOf = (parser) => (parser._enscribeFirsts ??= new Map())
/** The tags the flow did not read at block position and made a line of words (one map per parse): offset → why: one its
 *  place does not read, or one allowed once found again. The reading of that line's words says the flow's reason and
 *  place (`at the top of the file`, `inside <aside>`), not the line's. */
const flowWhyOf = (parser) => (parser._enscribeFlowWhy ??= new Map())
/** Where each part of a document begins, at its top (one map per parse): the document's place → `{ at, entry }`, in order:
 *  each page of a holder whose words are pages, else each part of the outline (noteRegion). */
const partsOf = (parser) => (parser._enscribeParts ??= new Map())

/**
 * Why a tag allowed once is not read where it stands, or null (shorthand-syntax.md, "What each place reads", "A tag
 * allowed once"): its place has read another of its name first, at another offset. The first is recorded when it is
 * asked of, by its offset, so a construct tried twice at one place (micromark checks a construct, then attempts it)
 * gets one answer. Asked only of a tag its place reads (`declined` says no).
 */
function secondInPlace(self, places, tag, at, held) {
  const written = places?.entry(tag)
  if (!written) return null
  // A tag is counted as the one its entry counts it as (`counts_as`: a <book-part-title> is a <title> in a <meta>).
  const entry = places.countsAs?.(written) ?? written
  if (!places.once(entry)) return null
  const place = onceIn(places, held)
  const part = place.top ? partAt(self.parser, places, place, entry, at) : null
  const key = `${place.key}${part ? ` from ${part.at}` : ''}\u0000${entry}`
  const firsts = firstsOf(self.parser)
  const first = firsts.get(key)
  if (first === undefined) { firsts.set(key, at); return null }
  if (first === at) return null
  // In a page of a menu the page is named; in a part of the outline, the part (`in this <chapter>`).
  return { reason: 'second', holder: part && !place.pages ? part.name : place.holder, pages: place.pages, part: Boolean(part && !place.pages), tag: written, ...(entry !== written ? { countedAs: entry } : {}) }
}

/**
 * The part of a document that a tag allowed once at `at` stands in (`{ at, entry, name }`), or null for the document itself: the last
 * page before it, where the document's words are pages; else the last part of the outline before it that names the tag
 * (a chapter's own `<meta>` is the chapter's; a second `<config>`, which no part names, is the file's).
 */
function partAt(parser, places, place, entry, at) {
  let begins = null
  for (const part of partsOf(parser).get(place.key) ?? []) if (part.at < at && (place.pages || places.names(part.entry).has(entry))) begins = part
  return begins
}

/**
 * A tag its place reads, at the top of a document: where the document's words are pages (website.md, "One reading of a
 * page"), a part the holder names (an item, a group) begins a page there; elsewhere a part of the outline (a section, a
 * book's part, a glossary; a heading is a section) begins a part of the document (shape-tokens.md, "How many a place
 * holds").
 */
function noteRegion(self, places, tag, at, held) {
  // With no facts of the vocabulary, every tag is recognized and none is allowed once (declined, secondInPlace).
  if (!places) return
  const place = onceIn(places, held)
  const entry = places.entry(tag)
  if (!place.top || !entry) return
  if (!(place.pages ? places.names(places.entry(readsAs(place.holder))).has(entry) : places.divides(entry))) return
  const parts = partsOf(self.parser).get(place.key) ?? []
  if (!parts.some((part) => part.at === at)) { parts.push({ at, entry, name: tag }); parts.sort((a, b) => a.at - b.at); partsOf(self.parser).set(place.key, parts) }
}

// ── The container ─────────────────────────────────────────────────────────────────────────────

/**
 * The container of a long form over lines. Its opener stands at block position: a tag that does not sit in a line of
 * text, whose words are read, that is not void, and that its place recognizes. The opener's `>` is followed by a line
 * ending, or by words with no closer of its name later on the line (that is the same-line form, which the flow's
 * finder reads). A tag whose settings run over lines is read by the flow's finder, as before.
 */
export function makeLongFormContainer({ inlineTags, places, reading }) {
  return {
    name: 'enscribeLongFormContainer',
    tokenize: tokenizeStart,
    continuation: { tokenize: tokenizeContinuation },
    exit: exitContainer,
  }

  /** @type {import('micromark-util-types').Tokenizer} */
  function tokenizeStart(effects, ok, nok) {
    const self = this
    const name = []
    let slash = false
    let at = 0
    let wordsFrom = null
    let rest = []
    // The opener's indentation, in columns, which the box takes off each of its lines.
    let indentation = 0
    return start
    function start(code) {
      if (code !== LT) return nok(code)
      indentation = indentationBefore(self)
      at = self.now().offset
      effects.enter('enscribeLongFormTag', { _container: true })
      effects.enter('enscribeLongFormOpen')
      effects.consume(code)
      return firstChar
    }
    function firstChar(code) {
      if (!isAsciiAlpha(code)) return nok(code)
      name.push(code)
      effects.consume(code)
      return nameChar
    }
    function nameChar(code) {
      if (isNameChar(code)) { name.push(code); effects.consume(code); return nameChar }
      const written = String.fromCharCode(...name)
      const tagName = written.toLowerCase()
      if (HOLDS_NOTHING.has(tagName) || inlineTags.has(written) || keepsWordsAsWritten(written)) return nok(code)
      // The start is read by the document reader itself, which may not be recorded yet on the file's first line.
      const held = heldOnLine(self, reading, at, self)
      if (declined(places, written, held.map((h) => h.name)) || secondInPlace(self, places, written, at, held)) return nok(code)
      noteRegion(self, places, written, at, held)
      return settings(code)
    }
    function settings(code) {
      if (code === null) return nok(code)
      if (markdownLineEnding(code)) return overLines(code)
      if (code === DQUOTE || code === SQUOTE) { slash = false; effects.consume(code); return quotedValue(effects, code, settings, nok) }
      if (code === PIPE) return nok(code)
      if (code === GT) {
        if (slash) return nok(code)
        effects.consume(code)
        effects.exit('enscribeLongFormOpen')
        wordsFrom = { ...self.now() }
        return afterGt
      }
      if (code === SLASH) slash = true
      else if (!markdownSpace(code)) slash = false
      effects.consume(code)
      return settings
    }
    // Settings that run over lines: the box opens here if the opener ends on a later line as an opener does on its
    // own, which a look ahead over the file's lines says. The lines are read as the file holds them, so only where no
    // Markdown quotation or list item holds this line (their marks would stand in the lines read); there the finder
    // reads the tag, as before. The box then reads its opener's later lines (the continuation, below).
    function overLines(code) {
      if (markdownHoldsLine(self, at)) return nok(code)
      return effects.check({ tokenize: tokenizeOpenerGoesOn(String.fromCharCode(...name), slash), partial: true }, openerGoesOn, nok)(code)
    }
    function openerGoesOn(code) {
      const token = effects.exit('enscribeLongFormOpen')
      token._enscribeGoesOn = true
      return opened(code, { opening: { slash } })
    }
    // Words after the opener on its line are the box's first line, unless the line also holds its closer: then it is
    // the same-line form. This looks ahead on the line only, without consuming it.
    function afterGt(code) {
      if (code === null) return nok(code)
      if (markdownLineEnding(code)) return opened(code)
      return effects.check({ tokenize: tokenizeCloserLater(String.fromCharCode(...name)), partial: true }, nok, opened)(code)
    }
    function opened(code, { opening = null } = {}) {
      const state = self.containerState
      const box = {
        name: String.fromCharCode(...name),
        at,
        // The line its words begin on, and where (`wordsFrom`): known when its opener ends.
        line: opening ? null : self.now().line,
        lines: new Set(),
        lineAt: new Map(),
        pieces: [],
        wordsFrom,
        // While its opener goes on over lines: the opener's state at the end of the line read last.
        opening,
        // Its opener's indentation, which it takes off each of its lines, as a list item does: what is inside it is read
        // from its own margin.
        indentation,
        // Whether its words are read in a run of their own (a minipage's, its handler not the default one): that run reads
        // them as a file, where indented code is read; every other box's words are a tag's words (indentedCodeOn).
        ownRun: getContentHandler(String.fromCharCode(...name)) !== 'default',
        end: null,
        closedAt: null,
        endedBefore(line) { return this.closedAt !== null && this.closedAt.line <= line },
      }
      // micromark tries a container once to look ahead and once to read it, each with a state of its own: one box per place.
      const boxes = containersOf(self.parser)
      const same = boxes.findIndex((b) => b.at === at)
      if (same >= 0) boxes.splice(same, 1, box)
      else boxes.push(box)
      state.enscribeBox = box
      self.parser._enscribeSpans = undefined
      return ok(code)
    }
  }

  /** @type {import('micromark-util-types').Tokenizer} */
  function tokenizeContinuation(effects, ok, nok) {
    const self = this
    const box = self.containerState.enscribeBox
    let open = null
    let margin = 0
    return start
    function start(code) {
      if (!box || box.closedAt) return nok(code)
      if (markdownSpace(code) && margin < box.indentation) {
        if (margin === 0) effects.enter('enscribeBoxIndent')
        margin++
        effects.consume(code)
        return start
      }
      if (margin > 0) effects.exit('enscribeBoxIndent')
      return afterMargin(code)
    }
    function afterMargin(code) {
      if (box.opening) return openerLine(code)
      const document = documentOf(self.parser) ?? self
      open = flowOpen(document)
      // Inside code nothing is a tag (#984): the closing line is the code's.
      if (open.code) return goesOn(code)
      // Any indentation before the closing tag, but where the line is Markdown's indented code: four columns where the
      // reading has indented code on and the line would begin indented code (nothing is open in the flow that it would go
      // on) or go on in it (#276).
      const indentedCode = indentedCodeOn(self) && (open.atBlock || open.indentedCode)
      return effects.check({ tokenize: tokenizeCloserLine(box.name, indentedCode ? 3 : Infinity), partial: true }, atCloser, goesOn)(code)
    }
    function atCloser(code) {
      // The innermost open long form of its name takes the closing line (pairing in order): a box inside this one, or a
      // tag the finder reads in its lines.
      const inner = containersOf(self.parser).some((b) => b !== box && b.name === box.name && b.at > box.at && b.end === null && !b.closedAt)
      if (inner || open.names.includes(box.name)) return goesOn(code)
      box.closedAt = { ...self.now() }
      return nok(code)
    }
    function goesOn(code) {
      const here = self.now()
      box.lines.add(here.line)
      box.lineAt.set(here.line, here.offset)
      box.pieces.push({ ...here })
      return ok(code)
    }
    // A later line of an opener whose settings run over lines (the start's look ahead said where it ends): its words up
    // to the opener's `>`, or the whole line. The words after the `>` are the box's first.
    function openerLine(code) {
      effects.enter('enscribeLongFormOpen')
      return openerChar(code)
    }
    function openerChar(code) {
      const state = box.opening
      if (code === null || markdownLineEnding(code)) {
        effects.exit('enscribeLongFormOpen')._enscribeGoesOn = true
        return ok(code)
      }
      // A quoted value stands on one line (the look ahead that opened the box read it so).
      if (code === DQUOTE || code === SQUOTE) { state.slash = false; effects.consume(code); return quotedValue(effects, code, openerChar, nok) }
      if (code === GT) {
        effects.consume(code)
        effects.exit('enscribeLongFormOpen')
        const here = self.now()
        box.opening = null
        box.wordsFrom = { ...here }
        box.line = here.line
        return ok(code)
      }
      if (code === SLASH) state.slash = true
      else if (!markdownSpace(code)) state.slash = false
      effects.consume(code)
      return openerChar
    }
  }

  function exitContainer(effects) {
    const box = this.containerState.enscribeBox
    if (box) {
      box.end = (box.closedAt ?? this.now()).offset
      this.parser._enscribeSpans = undefined
    }
    const token = effects.exit('enscribeLongFormTag')
    if (box) {
      const document = this
      const lines = linesOf(document, box)
      token._enscribeBox = box
      // Cut when the tree is built: micromark moves a container's end back to the last line it read only after the line
      // that ended it (its exit is written where the next line begins, then put back). The lines are taken now, while
      // the file's lines are still events; the steps after the document's reading replace them by what they hold.
      token._enscribeWords = () => wordsOf(document, box, lines, box.closedAt?.offset ?? token.end.offset)
      token._enscribeClosed = box.closedAt !== null
    }
  }
}

/**
 * A look ahead from the line ending in an opener's settings, over the file's lines: the opener ends on a later line as
 * an opener ends on its own (the start's `settings`), with no blank line, `<` or `|` before its `>`, and no `/` just
 * before it; after the `>`, a line ending, or words with no closer of its name later on the line.
 */
function tokenizeOpenerGoesOn(name, slashBefore) {
  return function tokenize(effects, ok, nok) {
    let slash = slashBefore
    let blank = true
    return lineEnding
    function lineEnding(code) {
      effects.consume(code)
      blank = true
      return inOpener
    }
    function inOpener(code) {
      if (code === null) return nok(code)
      if (markdownLineEnding(code)) return blank ? nok(code) : lineEnding(code)
      if (markdownSpace(code)) { effects.consume(code); return inOpener }
      blank = false
      if (code === DQUOTE || code === SQUOTE) { slash = false; effects.consume(code); return quotedValue(effects, code, inOpener, nok) }
      if (code === PIPE || code === LT) return nok(code)
      if (code === GT) {
        if (slash) return nok(code)
        effects.consume(code)
        return afterGt
      }
      slash = code === SLASH
      effects.consume(code)
      return inOpener
    }
    function afterGt(code) {
      if (code === null) return nok(code)
      if (markdownLineEnding(code)) return ok(code)
      return effects.check({ tokenize: tokenizeCloserLater(name), partial: true }, nok, ok)(code)
    }
  }
}

/**
 * Whether a Markdown quotation or list item holds the line the document reader (`self`) reads: its mark stands on the
 * line before `before`.
 */
function markdownHoldsLine(self, before) {
  const line = self.now().line
  for (let index = self.events.length - 1; index >= 0; index--) {
    const [kind, token] = self.events[index]
    if (token.start.line < line) break
    if (kind === 'enter' && token.start.offset < before && MARKDOWN_MARKS.has(token.type)) return true
  }
  return false
}
const MARKDOWN_MARKS = new Set(['blockQuotePrefix', 'listItemPrefix', 'listItemIndent'])

/** A lookahead: the closer of `name` stands later on this line. */
function tokenizeCloserLater(name) {
  const codes = [...name].map((c) => c.charCodeAt(0))
  return function tokenize(effects, ok, nok) {
    let index = -1
    return any
    function any(code) {
      if (code === null || markdownLineEnding(code)) return nok(code)
      effects.consume(code)
      if (code === LT) { index = 0; return slash }
      return any
    }
    function slash(code) {
      if (code !== SLASH) return any(code)
      effects.consume(code)
      return letters
    }
    function letters(code) {
      if (index < codes.length) {
        if (code !== codes[index]) return any(code)
        index++
        effects.consume(code)
        return letters
      }
      return code === GT ? ok(code) : any(code)
    }
  }
}

/**
 * An Enscribe tag's line may be indented any amount (#276), but where the line is Markdown's indented code. micromark
 * tries a container after three columns of indentation at most; at a line indented more, this takes the rest of the
 * indentation and tries what is tried at a `<` (a list's item, a box), in their order. It does not where the reading has
 * indented code on and the line begins indented code (nothing is open in the flow that the line would go on) or goes on
 * in code: there the line is the code's.
 */
export const indentedContainer = { name: 'enscribeIndentedContainer', tokenize: tokenizeIndented }

function tokenizeIndented(effects, ok, nok) {
  const self = this
  return start
  function start(code) {
    if (!markdownSpace(code)) return nok(code)
    if (indentedCodeOn(self) && lineIsCode(self)) return nok(code)
    effects.enter('enscribeOpenIndent')
    return run(code)
  }
  function run(code) {
    if (markdownSpace(code)) { effects.consume(code); return run }
    effects.exit('enscribeOpenIndent')
    if (code !== LT) return nok(code)
    return effects.attempt(self.parser.constructs.document, ok, nok)(code)
  }
}

/**
 * Whether the line the document reader (`self`) reads is code where it is indented four columns: nothing is open in the
 * flow before it, or code is. Asked once for each place: micromark tries a new container once to look ahead and once
 * to read it, and closes the flow between the two.
 */
function lineIsCode(self) {
  const asked = (self.parser._enscribeLineIsCode ??= new Map())
  const offset = self.now().offset
  if (!asked.has(offset)) {
    const open = flowOpen(documentOf(self.parser) ?? self)
    asked.set(offset, open.atBlock || open.code || open.indentedCode)
  }
  return asked.get(offset)
}

/** The indentation, in columns, that the document reader took on this line before the place it reads now. */
function indentationBefore(self) {
  let columns = 0
  let at = self.now()
  for (let index = self.events.length - 1; index >= 0; index--) {
    const [kind, token] = self.events[index]
    if (kind !== 'exit' || token.end.offset !== at.offset || token.end._bufferIndex !== at._bufferIndex) break
    if (token.type !== 'linePrefix' && token.type !== 'enscribeOpenIndent') break
    columns += self.sliceSerialize(token, true).length
    at = token.start
  }
  return columns
}

/** A lookahead: up to `most` spaces or tabs of indentation, then `</name>`. */
function tokenizeCloserLine(name, most) {
  const codes = [...name].map((c) => c.charCodeAt(0))
  return function tokenize(effects, ok, nok) {
    let spaces = 0
    let index = 0
    return indent
    function indent(code) {
      if (markdownSpace(code) && spaces < most) { spaces++; effects.enter('enscribeCloseIndent'); effects.consume(code); effects.exit('enscribeCloseIndent'); return indent }
      if (code !== LT) return nok(code)
      effects.enter('enscribeCloseLookahead')
      effects.consume(code)
      return slash
    }
    function slash(code) {
      if (code !== SLASH) return nok(code)
      effects.consume(code)
      return letters
    }
    function letters(code) {
      if (index < codes.length) {
        if (code !== codes[index]) return nok(code)
        index++
        effects.consume(code)
        return letters
      }
      if (code !== GT) return nok(code)
      effects.consume(code)
      effects.exit('enscribeCloseLookahead')
      return ok(code)
    }
  }
}

/**
 * The box's words as the file holds them: each of its lines from where the box's own reading of it began, past the marks
 * of the containers around it, to the end of the line's chunk, which holds the line's ending. The opener's line from its
 * `>`; the closing line not at all.
 */
/** The document's lines (its `chunkFlow` tokens) that end after the box's words begin. */
function linesOf(document, box) {
  const lines = []
  for (const [kind, token] of document.events) {
    if (kind === 'exit' && token.type === 'chunkFlow' && token.end.offset > box.wordsFrom.offset) lines.push(token)
  }
  return lines
}

/**
 * The box's words, line by line, up to `end`: where it closed or, left open, where it ended. `end` is an offset: the end
 * micromark puts back is a point of the reading inside the box, whose place among the file's pieces is not the
 * document's, so a line is cut by how far past `end` it runs.
 */
function wordsOf(document, box, lines, end) {
  const pieces = []
  for (const token of lines) {
    if (token.start.offset >= end) continue
    // Where the box's reading of the line began: its own position where it went on; the opener's line after its `>`; a
    // lazy line, which went on in a paragraph of the box with no mark of any container, where its words begin.
    const line = token.start.line
    const from = line === box.wordsFrom.line ? box.wordsFrom : box.pieces.find((p) => p.line === line) ?? token.start
    if (Math.min(token.end.offset, end) <= from.offset) continue
    const whole = document.sliceSerialize({ start: from, end: token.end })
    const text = whole.slice(0, whole.length - Math.max(0, token.end.offset - end))
    if (text) pieces.push({ text, start: { line: from.line, column: from.column, offset: from.offset } })
  }
  return pieces
}

// ── The closing line ──────────────────────────────────────────────────────────────────────────

/**
 * At block position, the closing tag of a box that ended on this line: read here, outside the box, so the words after it
 * are the box's next sibling (#811). With no such box the line is not this construct's: a closing tag that pairs with no
 * opener is shown as typed (below).
 */
export const closingLine = { name: 'enscribeClosingLine', tokenize: tokenizeClosingLine }

function tokenizeClosingLine(effects, ok, nok) {
  const self = this
  const name = []
  let box = null
  return start
  function start(code) {
    if (code !== LT) return nok(code)
    effects.enter('enscribeClosingLine')
    effects.consume(code)
    return slash
  }
  function slash(code) {
    if (code !== SLASH) return nok(code)
    effects.consume(code)
    return letters
  }
  function letters(code) {
    if (isNameChar(code)) { name.push(code); effects.consume(code); return letters }
    if (code !== GT) return nok(code)
    const written = String.fromCharCode(...name)
    const line = self.now().line
    box = containersOf(self.parser).find((b) => b.name === written && b.closedAt && b.closedAt.line === line) ?? null
    if (!box) return nok(code)
    effects.consume(code)
    return trailing
  }
  function trailing(code) {
    if (markdownSpace(code)) { effects.consume(code); return trailing }
    const token = effects.exit('enscribeClosingLine')
    token._enscribeBoxAt = box.at
    // Asked whether the line ends the paragraph above it, the closing tag answers: the words after it are read when the
    // line is.
    if (code === null || markdownLineEnding(code) || self.interrupt) return ok(code)
    // Words after the closing tag are read as if they began the next line (#811), by the flow's constructs, as the
    // finder reads them after a closer (syntax.js, afterClose): micromark's flow takes the character after a construct
    // for a line ending.
    return effects.attempt(self.parser.constructs.flow, ok, ok)(code)
  }
}

// ── Tags shown as typed ───────────────────────────────────────────────────────────────────────

/** The openers this parse showed as typed, each waiting for its closer (one map per parse): tag → their offsets; and each
 *  closing tag's opener, once found: the closer's offset → the opener's, or null (shorthand-syntax.md, "What each place
 *  reads", "A closing tag that pairs with no opener"). Kept by offset, so a construct tried again gives the same answer. */
const typedOpenersOf = (parser) => (parser._enscribeTypedOpeners ??= new Map())
const typedPairsOf = (parser) => (parser._enscribeTypedPairs ??= new Map())

/** Record an opener shown as typed: a tag written with no bar and not closed by its own `/>`, whose closer may come later. */
function keepTypedOpener(parser, tag, at) {
  const openers = typedOpenersOf(parser)
  if (!openers.has(tag)) openers.set(tag, new Set())
  openers.get(tag).add(at)
}

/** The opener shown as typed that a closing tag at `at` pairs with: the nearest one of its name before it that no other
 *  closer has taken; null when there is none. */
function typedOpenerOf(parser, tag, at) {
  const pairs = typedPairsOf(parser)
  if (pairs.has(at)) return pairs.get(at)
  const taken = new Set([...pairs.entries()].filter(([closer, opener]) => closer !== at && opener !== null).map(([, opener]) => opener))
  const before = [...(typedOpenersOf(parser).get(tag) ?? [])].filter((offset) => offset < at && !taken.has(offset))
  const opener = before.length ? Math.max(...before) : null
  pairs.set(at, opener)
  return opener
}

/** The holders of a place in a line's words: they end with the line, once (a table cell's words are read as a line). */
const inALine = (holders) => (holders[holders.length - 1] === LINE_OF_TEXT ? holders : [...holders, LINE_OF_TEXT])

/** Why a tag at a place in a line's words is shown as typed, or null: a closer always (it paired with nothing), an opener its place declines. */
function whyTyped(self, reading, places, written, closer, offset, onLine, inLine = false) {
  if (!places?.entry(written)) return null
  if (closer) return { closer: true }
  // A tag the flow did not read at block position is words for the flow's reason (typed flow, below).
  const flowWhy = flowWhyOf(self.parser).get(offset)
  if (flowWhy) return { ...flowWhy, closer: false }
  const held = onLine ? heldOnLine(self, reading, offset) : heldAt(self, reading, offset)
  const holders = held.map((h) => h.name)
  // A tag read in a line's words stands in a line of text (reader-states.js, LINE_OF_TEXT).
  const why = declined(places, written, inLine ? inALine(holders) : holders) ?? secondInPlace(self, places, written, offset, held)
  return why ? { ...why, closer: false } : null
}

/**
 * In a line's words: a tag of the vocabulary that its place does not recognize, or a closing tag that pairs with nothing,
 * is words. The construct takes its `<` and its name, which then read as typed, and marks them for the warning; Markdown's
 * HTML, tried after it, does not read them as HTML.
 */
export function makeTypedTagText({ places, reading, sigils = true }) {
  return { name: 'enscribeTypedTagText', tokenize }
  function tokenize(effects, ok, nok) {
    const self = this
    const name = []
    let closer = false
    let at = 0
    let sign = 0
    let depth = 0
    let found = null
    // Whether the tag has a bar, ends with its own `/>`, and ends on its line: only an opener with none of the first two,
    // ended by its `>`, waits for a closer (keepTypedOpener).
    let bar = false
    let slash = false
    let ended = false
    // A sign (a heading's, a formula's or code's, a note's) is no opener, whatever it ends with.
    let signed = false
    // A formula or code sign: its character, the run read, the sign's length, and the closing run read.
    let signChar = 0
    let run = 0
    let signLength = 0
    let closing = 0
    // The pieces of a sign shown as typed over lines: each line's part is a token of its own, the line ending between.
    const pieces = []
    return start
    function start(code) {
      if (code !== LT || !places) return nok(code)
      at = self.now().offset
      effects.enter('enscribeTypedTag')
      effects.consume(code)
      return afterLt
    }
    function afterLt(code) {
      if (code === SLASH && !closer) { closer = true; effects.consume(code); return afterLt }
      // A heading sign, where the signs are read (in a strict mode that turns them off, `<#` is words by the mode).
      if (code === HASH && !closer && sigils) { sign++; effects.consume(code); return hashes }
      // A formula or code sign, and a note's sign, are asked of the place as their tags are (shorthand-syntax.md,
      // "A sign"; reply 91 to session 41, (A)).
      if ((code === DOLLAR || code === GRAVE) && !closer && sigils) { signChar = code; return signRun(code) }
      if (code === CARET && !closer && sigils) { effects.consume(code); return noteSign }
      if (!isAsciiAlpha(code)) return nok(code)
      name.push(code)
      effects.consume(code)
      return letters
    }
    function hashes(code) {
      if (code === HASH) { sign++; effects.consume(code); return hashes }
      // A heading sign: a section, as a heading is, in a line of text.
      const why = declined(places, 'section', inALine(holdersAt(self, reading, at)))
      if (!why) return nok(code)
      found = { ...why, closer: false, heading: true }
      return rest(code)
    }
    function signRun(code) {
      if (code === signChar) { run++; effects.consume(code); return signRun }
      const sign = longestSign(signChar, run)
      if (!sign) return nok(code)
      const why = declined(places, sign.tagname, inALine(holdersAt(self, reading, at)))
      if (!why) return nok(code)
      found = { ...why, closer: false, name: sign.tagname }
      signLength = sign.length
      return signBody(code)
    }
    // To the sign's own closer on its line, the run of its length and a `>`, as the sign reads: its words are kept.
    function signBody(code) {
      if (code === null) return nok(code)
      if (markdownLineEnding(code)) return typedLineEnding(effects, pieces, code, signBody, nok)
      if (code === signChar) { closing = 0; return closingRun(code) }
      effects.consume(code)
      return signBody
    }
    function closingRun(code) {
      if (code === signChar) { closing++; effects.consume(code); return closingRun }
      if (code === GT && closing >= signLength) { effects.consume(code); return done }
      return signBody(code)
    }
    function noteSign(code) {
      signed = true
      const why = declined(places, FOOTNOTE_SIGIL_TAGNAME, inALine(holdersAt(self, reading, at)))
      if (!why) return nok(code)
      found = { ...why, closer: false, name: FOOTNOTE_SIGIL_TAGNAME }
      return rest(code)
    }
    function letters(code) {
      if (isNameChar(code)) { name.push(code); effects.consume(code); return letters }
      const written = String.fromCharCode(...name)
      const why = whyTyped(self, reading, places, written, closer, at, false, true)
      if (!why) return nok(code)
      found = { ...why, name: written }
      return rest(code)
    }
    // The rest of the tag, as typed, to its own `>` on its line: its settings, and its bar and words when it has them
    // (a `<` and a letter inside open a tag the `>` count pays back), so nothing in it is read as Markdown.
    function rest(code) {
      if (code === null || markdownLineEnding(code)) return done(code)
      if (code === LT) { depth++; slash = false; effects.consume(code); return rest }
      if (code === GT) {
        effects.consume(code)
        if (depth === 0) { ended = true; return done }
        depth--
        slash = false
        return rest
      }
      if (depth === 0 && code === PIPE) bar = true
      slash = depth === 0 && code === SLASH
      effects.consume(code)
      return rest
    }
    function done(code) {
      const token = effects.exit('enscribeTypedTag')
      const name = found.heading ? 'heading' : found.name
      const tag = found.heading || signLength || signed ? null : places.entry(found.name)
      // A closing tag whose opener this reading showed as typed pairs with it, and says nothing of its own: the opener's
      // warning covers both. An opener shown as typed waits for its closer.
      const paired = found.closer && tag && typedOpenerOf(self.parser, tag, at) !== null
      if (!found.closer && tag && ended && !bar && !slash) keepTypedOpener(self.parser, tag, at)
      markPieces([...pieces, token], { ...found, name, words: found.closer ? noOpenerWords(found.name) : notReadWords(found, name, places), ...(paired ? { silent: true } : {}) })
      return ok(code)
    }
  }
}

/**
 * A line ending inside words shown as typed over a paragraph's lines: the line's piece ends, the line ending is a token of
 * its own (as micromark asks of every one in a line's words), and the next line's piece begins at its first character.
 * A line with nothing on it is a blank line, which ends the paragraph: there the words have no closer, `nok`.
 */
function typedLineEnding(effects, pieces, code, next, nok) {
  pieces.push(effects.exit('enscribeTypedTag'))
  effects.enter('lineEnding')
  effects.consume(code)
  effects.exit('lineEnding')
  return function pieceStart(c) {
    if (c === null || markdownLineEnding(c)) return nok(c)
    effects.enter('enscribeTypedTag')
    return next(c)
  }
}

/** The pieces of words shown as typed: the first carries its run warning, the later ones are the same words, silent. */
function markPieces(tokens, why) {
  tokens.forEach((token, index) => { token._enscribeNotRead = index === 0 ? why : { ...why, silent: true } })
}

/**
 * In a line's words: Markdown's `$$ … $$`, the sign `<$$` written Markdown's way, where the place declines
 * the tag it stands for, as it declines the sign (shorthand-syntax.md, "A sign"): read as typed, to its closing `$$`,
 * marked for the warning. Tried before the reader of `$$` (syntax.js, tokenizeDisplayDollars), which is left to read it
 * everywhere else. It may run over its paragraph's lines, in pieces; a `$$` with no closing `$$` in its paragraph is left to
 * that reader.
 */
export function makeTypedDollarsText({ places, reading }) {
  return { name: 'enscribeTypedDollarsText', tokenize }
  function tokenize(effects, ok, nok) {
    const self = this
    const at = self.now().offset
    let run = 0
    let closing = 0
    let found = null
    let tagname = ''
    const pieces = []
    return start
    function start(code) {
      if (code !== DOLLAR || !places || self.previous === DOLLAR) return nok(code)
      effects.enter('enscribeTypedTag')
      return opening(code)
    }
    function opening(code) {
      if (code === DOLLAR) { run++; effects.consume(code); return opening }
      // Exactly two: one `$` and three or more are remark-math's, as the reader of `$$` leaves them.
      const sign = run === 2 ? longestSign(DOLLAR, 2) : null
      if (!sign) return nok(code)
      tagname = sign.tagname
      found = declined(places, tagname, inALine(holdersAt(self, reading, at)))
      if (!found) return nok(code)
      return body(code)
    }
    function body(code) {
      if (code === null) return nok(code)
      if (markdownLineEnding(code)) return typedLineEnding(effects, pieces, code, body, nok)
      if (code === DOLLAR) { closing = 0; return closingRun(code) }
      effects.consume(code)
      return body
    }
    function closingRun(code) {
      if (code === DOLLAR) { closing++; effects.consume(code); return closingRun }
      if (closing === 2) return done(code)
      return body(code)
    }
    function done(code) {
      const token = effects.exit('enscribeTypedTag')
      markPieces([...pieces, token], { ...found, closer: false, name: tagname, words: notReadWords(found, tagname, places) })
      return ok(code)
    }
  }
}

/**
 * In a line's words: the hashes of a Markdown heading, at the start of a line of a paragraph that a place made of a
 * line that would be a heading (its place holds no sections, below). They read as typed, marked for the warning. It
 * starts only at the start of a line (`atLineStart`), which the writer of `lift` and `lower` reads: a `#` in the
 * middle of a line starts nothing.
 */
export function makeTypedHeadingText({ places, reading }) {
  return { name: 'enscribeTypedHeadingText', tokenize, atLineStart: true }
  function tokenize(effects, ok, nok) {
    const self = this
    let size = 0
    const at = self.now().offset
    return start
    function start(code) {
      if (code !== HASH || !places || !(self.previous === null || markdownLineEnding(self.previous))) return nok(code)
      effects.enter('enscribeTypedTag')
      return hashes(code)
    }
    function hashes(code) {
      if (code === HASH && size < 6) { size++; effects.consume(code); return hashes }
      if (!(code === null || markdownSpace(code) || markdownLineEnding(code))) return nok(code)
      const why = declined(places, 'section', holdersAt(self, reading, at))
      if (!why) return nok(code)
      const token = effects.exit('enscribeTypedTag')
      token._enscribeNotRead = { ...why, name: 'heading', words: notReadWords(why, 'heading', places) }
      return ok(code)
    }
  }
}

/**
 * At block position: a line that begins with a tag its place does not recognize, a closing tag that pairs with no opener,
 * or a heading where its place holds no sections, is a paragraph's line, read as words (its tag marked in the line's
 * words, above). Tried before Markdown's HTML block and heading, which would otherwise take it.
 */
export function makeTypedTagFlow({ places, reading, paragraph }) {
  return { name: 'enscribeTypedTagFlow', tokenize }
  function tokenize(effects, ok, nok) {
    const self = this
    // The paragraph the typed line begins: the reader's own, as every other paragraph is (held-paragraph.js, `anywhere`;
    // given, since that file imports this one). It asks its place at each later line (indentedCodeOn).
    const name = []
    let closer = false
    let sign = false
    const at = self.now().offset
    return start
    function start(code) {
      if (!places) return nok(code)
      if (code === HASH) return effects.check({ tokenize: tokenizeHeadingAhead, partial: true }, heading, nok)(code)
      if (code !== LT) return nok(code)
      return effects.check({ tokenize: tokenizeTagAhead, partial: true }, typed, nok)(code)
    }
    function heading(code) {
      const held = heldOnLine(self, reading, at)
      if (!declined(places, 'section', held.map((h) => h.name))) {
        // A heading is a section: at the top of a document it begins a part of it (noteRegion).
        noteRegion(self, places, 'section', at, held)
        return nok(code)
      }
      return effects.attempt(paragraph, ok, nok)(code)
    }
    function typed(code) {
      if (sign) return heading(code)
      const written = String.fromCharCode(...name)
      if (!places.entry(written)) return nok(code)
      if (!closer) {
        const held = heldOnLine(self, reading, at)
        const why = declined(places, written, held.map((h) => h.name))
        if (why) flowWhyOf(self.parser).set(at, why)
        else {
          const second = secondInPlace(self, places, written, at, held)
          if (!second) {
            noteRegion(self, places, written, at, held)
            return nok(code)
          }
          flowWhyOf(self.parser).set(at, second)
        }
      }
      // A line that would go on in a paragraph stays words of it, unless Markdown's HTML block would end the paragraph
      // there (an HTML block's name, as `</aside>`): then the typed tag begins a paragraph of its own instead.
      if (self.interrupt) {
        const html = (self.parser.constructs.flow[LT] ?? []).find((construct) => construct.name === 'htmlFlow')
        return html ? effects.check(html, () => effects.attempt(paragraph, ok, nok)(code), nok)(code) : nok(code)
      }
      return effects.attempt(paragraph, ok, nok)(code)
    }
    function tokenizeTagAhead(look, yes, no) {
      return lt
      function lt(code) { look.enter('enscribeLookahead'); look.consume(code); return after }
      function after(code) {
        if (code === SLASH && !closer) { closer = true; look.consume(code); return after }
        if (code === HASH) return heading(code)
        if (!isAsciiAlpha(code)) return no(code)
        name.push(code)
        look.consume(code)
        return letters
      }
      function heading(code) {
        // A heading sign: decided as a heading is.
        sign = true
        look.exit('enscribeLookahead')
        return yes(code)
      }
      function letters(code) {
        if (isNameChar(code)) { name.push(code); look.consume(code); return letters }
        look.exit('enscribeLookahead')
        return yes(code)
      }
    }
    function tokenizeHeadingAhead(look, yes, no) {
      let size = 0
      return hashes
      function hashes(code) {
        if (code === HASH && size < 6) { size++; look.enter('enscribeLookahead'); look.consume(code); look.exit('enscribeLookahead'); return hashes }
        return size > 0 && (code === null || markdownSpace(code) || markdownLineEnding(code)) ? yes(code) : no(code)
      }
    }
  }
}

/** A construct of the document that records the document reader of this parse, which the places read; it reads nothing. */
export const recordDocument = {
  name: 'enscribeRecordDocument',
  tokenize(effects, ok, nok) {
    if (this.parser._enscribeDocument !== this) {
      this.parser._enscribeDocument = this
      if (!documentsOf(this.parser).includes(this)) (this.parser._enscribeDocuments ??= []).push(this)
    }
    answerByPlace(this.parser)
    return nok
  },
}

/**
 * A line ending inside a construct of Enscribe's that runs over lines, which the next line goes on in only if that line
 * is not lazy: a line that a container does not go on to (a quotation's line with no `>`) ends the construct, as it ends
 * Markdown's fenced code (micromark's `nonLazyContinuation`). So a tag left open in a box ends with the box.
 */
export const nonLazyLine = { tokenize: tokenizeNonLazyLine, partial: true }

function tokenizeNonLazyLine(effects, ok, nok) {
  const self = this
  return start
  function start(code) {
    if (code === null) return nok(code)
    effects.enter('lineEnding')
    effects.consume(code)
    effects.exit('lineEnding')
    return lineStart
  }
  function lineStart(code) {
    return self.parser.lazy[self.now().line] ? nok(code) : ok(code)
  }
}

