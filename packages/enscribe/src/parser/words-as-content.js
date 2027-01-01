// A tag's words, read in the one reading (design-one-reading-1.md, (B); design-one-reading-2.md; accepted in replies 99
// and 100 to session 41; recursive-content-spec.md, "A tag's words are read once").
//
// The finder says where a tag's words begin (`_enscribeContentStart`, at its `|`) and where they end (`_enscribeWordsEnd`,
// at its closer), as it always has: it is the one judge of where a tag ends (shorthand-syntax.md, "Closing rules —
// Short form"). This marks the words between as content of the type a file is, a document: micromark reads a token that
// names a content type in the same parse, after the words around it (its `subtokenize`), as it reads a paragraph's
// text, so the tree builder gets the words as the tag's children, each in its place in the file. micromark's README:
// "Tokens with a `contentType` will be replaced by _postprocess_ … by the tokens belonging to that content type."
//
// The words are cut into one chunk a line, each with its line ending, linked in order, as micromark cuts a paragraph's
// words: a chunk begins where the finder's piece of that line begins, after a quotation's `>` or an item's indent, so
// micromark places each line where the file has it. The words of every tag are a document, in a line too: a note in a
// line may hold two paragraphs, a list, a table (design-one-reading-2.md, point 1); the tag's place says what it keeps.
//
// Only a tag that closed, and whose words are prose: a tag left open is read again where it stands by the recovery
// (shorthand-syntax.md, "An opener whose closer never comes"), and a tag whose words are kept as written keeps them.

import { getContentHandler } from '../core/dsl-registry.js'
import { recordWords } from './long-form-container.js'

/**
 * A construct's `resolve` for a short form (a named tag's `|`, a heading sign, the footnote sign): the events of one tag
 * the finder read, with its words marked as a document. The finder cut the tag's text into one piece a line
 * (`enscribeTagRaw`) and a line ending between: the part of a piece before the words is the opener's, the part after
 * them the closer's.
 * @param {import('micromark-util-types').Event[]} events
 * @param {import('micromark-util-types').TokenizeContext} context
 * @returns {import('micromark-util-types').Event[]}
 */
export function resolveTagWords(events, context) {
  const tag = events[0]?.[1]
  if (tag?.type !== 'enscribeTag' || !readsItsWords(tag, tag._enscribeWordsStart ?? tag._enscribeContentStart, tag._enscribeWordsEnd)) return events
  const from = tag._enscribeWordsStart ?? tag._enscribeContentStart
  const to = tag._enscribeWordsEnd
  const out = []
  const words = chunks(out)
  const raw = (start, end, where) => {
    const token = { type: 'enscribeTagRaw', start, end }
    out.push(['enter', token, where], ['exit', token, where])
  }
  // The tag's own events, up to its exit; what the construct read after it (the spaces after a closer) stays as it is.
  const last = events.findIndex(([kind, token]) => kind === 'exit' && token === tag)
  for (const [kind, token, where] of events.slice(0, last + 1)) {
    if (token === tag) {
      if (kind === 'exit') words.end(where)
      out.push([kind, token, where])
      continue
    }
    if (kind !== 'exit') continue
    const { start, end } = token
    if (token.type === 'lineEnding') {
      // A line ending in the words ends its line's chunk, with itself in it; one in the settings stays as it was.
      if (start.offset >= from.offset && end.offset <= to.offset) words.lineEnding(token, where)
      else out.push(['enter', token, where], ['exit', token, where])
      continue
    }
    if (start.offset < from.offset) raw(start, end.offset <= from.offset ? end : from, where)
    const inStart = start.offset < from.offset ? from : start
    const inEnd = end.offset > to.offset ? to : end
    if (inStart.offset <= inEnd.offset) words.piece(inStart, inEnd, where)
    if (end.offset > to.offset) {
      words.end(where)
      raw(start.offset > to.offset ? start : to, end, where)
    }
  }
  out.push(...events.slice(last + 1))
  return marked(tag, from, to, context, out)
}

/**
 * A construct's `resolve` for a long form in a line (`<b>words</b>`): its words are the events between its opener and
 * its closer, pieces of them (`enscribeLongFormContent`, the spaces after an opener) and line endings.
 * @param {import('micromark-util-types').Event[]} events
 * @param {import('micromark-util-types').TokenizeContext} context
 * @returns {import('micromark-util-types').Event[]}
 */
export function resolveLongFormWords(events, context) {
  const tag = events[0]?.[1]
  if (tag?.type !== 'enscribeLongFormTag') return events
  const opened = events.findIndex(([kind, token]) => kind === 'exit' && token.type === 'enscribeLongFormOpen')
  const closing = events.findIndex(([kind, token]) => kind === 'enter' && token.type === 'enscribeLongFormClose')
  if (opened < 0 || closing < opened) return events
  const from = events[opened][1].end
  const to = events[closing][1].start
  if (from.offset >= to.offset || !readsItsWords(tag, from, to)) return events
  const out = events.slice(0, opened + 1)
  const words = chunks(out)
  for (const [kind, token, where] of events.slice(opened + 1, closing)) {
    if (kind !== 'exit') continue
    if (token.type === 'lineEnding') words.lineEnding(token, where)
    else words.piece(token.start, token.end, where)
  }
  words.end(events[closing][2])
  out.push(...events.slice(closing))
  return marked(tag, from, to, context, out)
}

/**
 * A construct's `resolve` for a shortcut (`^{…}`, `_{…}`): one line, its sign and brace, its words, its closing brace.
 * @param {import('micromark-util-types').Event[]} events
 * @param {import('micromark-util-types').TokenizeContext} context
 * @returns {import('micromark-util-types').Event[]}
 */
export function resolveShortcutWords(events, context) {
  const tag = events[0]?.[1]
  const from = tag?._enscribeWordsStart
  const to = tag?._enscribeWordsEnd
  if (tag?.type !== 'enscribeTag' || events.length !== 2 || !readsItsWords(tag, from, to) || from.offset >= to.offset) return events
  const where = events[0][2]
  const sign = { type: 'enscribeTagRaw', start: tag.start, end: from }
  const brace = { type: 'enscribeTagRaw', start: to, end: tag.end }
  const out = [events[0], ['enter', sign, where], ['exit', sign, where]]
  const words = chunks(out)
  words.piece(from, to, where)
  words.end(where)
  out.push(['enter', brace, where], ['exit', brace, where], events[1])
  return marked(tag, from, to, context, out)
}

/**
 * The words' chunks, pushed onto `out` as they are made: one a line, each with its line ending, linked in order.
 * @param {import('micromark-util-types').Event[]} out
 */
function chunks(out) {
  /** @type {any} */ let chunk = null
  /** @type {any} */ let previous = null
  const open = (start, where) => {
    chunk = { type: 'chunkDocument', contentType: 'document', start, end: start, previous }
    if (previous) previous.next = chunk
    out.push(['enter', chunk, where])
  }
  const close = (end, where) => {
    chunk.end = end
    out.push(['exit', chunk, where])
    previous = chunk
    chunk = null
  }
  return {
    /** A piece of a line of the words. An empty one opens no chunk: micromark places no empty chunk (it looks for where its
     *  words went for ever); the line ending after it opens one where it stands. */
    piece(start, end, where) {
      if (!chunk && start.offset === end.offset) return
      if (!chunk) open(start, where)
      chunk.end = end
    },
    /** A line ending in the words: it ends its line's chunk. */
    lineEnding(token, where) {
      if (!chunk) open(token.start, where)
      close(token.end, where)
    },
    /** The end of the words. */
    end(where) {
      if (chunk) close(chunk.end, where)
    },
  }
}

/** The tag's words are marked: the tag says so to the tree builder, and holds their places (long-form-container.js). */
function marked(tag, from, to, context, out) {
  tag._enscribeWordsRead = true
  tag._enscribeWordsStart = from
  tag._enscribeWordsEnd = to
  recordWords(context.parser, { at: from.offset, end: to.offset, name: tag._enscribeName })
  return out
}

/** Whether the tag's words are read as prose in the one reading: a tag that closed, whose words are prose. */
function readsItsWords(tag, from, to) {
  return Boolean(from && to && !tag._enscribeUnclosed && !tag._enscribeKept
    && typeof tag._enscribeName === 'string' && getContentHandler(tag._enscribeName) === 'default')
}
