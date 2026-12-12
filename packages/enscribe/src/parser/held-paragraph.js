/**
 * @import {Code, Construct, Effects, Point, State, TokenizeContext, Tokenizer} from 'micromark-util-types'
 */

// The held paragraph (#562, root A of #482): Markdown's paragraph, holding its lines while a tag
// in it is open.
//
// micromark decides where a paragraph ends at the block step, before the inline step reads any
// tag in it: at each line ending its paragraph (`content`, micromark-core-commonmark) asks whether
// another construct may start the next line, and the document lets a block quote or list item
// start there unless the current construct is `concrete`. So a tag still open at a line end was
// cut off by the next line whenever that line looked like a block. Enscribe decides the extent of
// a paragraph while a tag is open in it (notes/specs/shorthand-syntax.md, "A tag holds its
// paragraph open"), with the library's own means:
//
//   - The paragraph is this construct. It emits the library's paragraph tokens (`content` and
//     linked `chunkContent`) and its resolver is the library's (`content.resolve`), so the inline
//     step and the tree are as before.
//   - At every line ending it attempts one of two nested, non-partial constructs. micromark sets
//     the current construct when a non-partial construct starts, so the document sees the right
//     one at the next line start, and no code here writes it:
//       `held` (concrete) while a tag is open: no question is asked, no container starts;
//       `free` otherwise: it asks the library's own question (`tokenizeContinuation`).
//   - Whether a tag is open is answered by the inline step itself: a child text tokenizer of the
//     parser, written one line at a time, as micromark's document tokenizer writes its child flow
//     tokenizer. A tag is open when the last Enscribe tag token the child entered has not been
//     exited and its content has begun (`_enscribeContent`, set by the finder in syntax.js). Each
//     line is written once. Each paragraph that holds a `<` is so read twice in all; reading it
//     once is #582.
//
// GFM's table is the one flow construct that reads a second line before it answers: it takes a
// line as a possible table head and waits for the next one, the delimiter row. While it waits it is
// the current construct, not concrete, and the document decides the containers of that next line.
// So the held paragraph comes before it in two places:
//   - At the start of a paragraph: it is registered under `null` ahead of the table, and claims the
//     paragraph if a tag is open at the end of its first line (else it declines, the table and the
//     other constructs are tried, and it is tried again last).
//   - In the question asked about the next line: when that line ends inside a tag (a table row
//     cannot hold one: #562, as for a head row), only the constructs keyed on its first character
//     are asked, which answer from that line alone; the `null` constructs, the table among them,
//     are not.
// Both need Enscribe's syntax combined after the Markdown extensions (enscribeParser,
// parser/index.js): micromark tries a later extension's constructs first.
//
// It is registered three ways (syntax.js): at `<`, after Enscribe's own whole-line flow tags and
// before Markdown's HTML block, for a line that begins with an Enscribe opener; under `null`,
// first (above); and under `null` with `add: 'after'`, as the paragraph of every other line.

import { content as markdownContent } from 'micromark-core-commonmark'
import { factorySpace } from 'micromark-factory-space'
import { markdownLineEnding } from 'micromark-util-character'

const LT = 60
const TAB_SIZE = 4 // micromark's `constants.tabSize`: the indent of an indented code line

/**
 * @param {{
 *   opensConstruct: (code: Code) => boolean,
 *   enscribeFlow: Array<Construct>,
 * }} options
 *   opensConstruct: is this the character after `<` that begins an Enscribe construct?
 *   enscribeFlow: Enscribe's own flow constructs at `<` (whole-line block tags).
 * @returns {{ atTag: Construct, firstLineHeld: Construct, anywhere: Construct }}
 */
export function makeHeldParagraph({ opensConstruct, enscribeFlow }) {
  /** @type {Construct} */
  const endsHere = { tokenize: tokenizeEndsHere, partial: true }
  /** @type {Construct} */
  const openerAhead = { tokenize: tokenizeOpenerAhead, partial: true }

  return {
    atTag: { tokenize: makeTokenizer({ atTag: true, onlyIfHeld: false }), resolve: markdownContent.resolve },
    firstLineHeld: { tokenize: makeTokenizer({ atTag: false, onlyIfHeld: true }), resolve: markdownContent.resolve },
    anywhere: { tokenize: makeTokenizer({ atTag: false, onlyIfHeld: false }), resolve: markdownContent.resolve, add: 'after' },
  }

  /**
   * @param {{ atTag: boolean, onlyIfHeld: boolean }} mode
   *   atTag: tried at `<`; claims the line only if an Enscribe opener begins it.
   *   onlyIfHeld: claims the paragraph only if a tag is open at the end of its first line.
   * @returns {Tokenizer}
   */
  function makeTokenizer({ atTag, onlyIfHeld }) {
    return function tokenizeHeldParagraph(effects, ok, nok) {
      const self = this
      /** @type {any} */ let previous
      let firstLine = true
      const reader = makeReader(self)
      /** @type {Construct} */
      const held = { tokenize: tokenizeHeld, concrete: true }
      /** @type {Construct} */
      const free = { tokenize: tokenizeFree }
      /** @type {Construct} */
      const continuation = { tokenize: tokenizeContinuation, partial: true }

      return start

      /** @type {State} */
      function start(code) {
        // A paragraph never interrupts anything.
        if (self.interrupt) return nok(code)
        // Where a Markdown table continues, the table reads the line: a row is cut at its pipes
        // before any tag in it is read (#478).
        if (onlyIfHeld && continuesTable(self)) return nok(code)
        effects.enter('content')
        previous = effects.enter('chunkContent', { contentType: 'content' })
        if (atTag) {
          if (code !== LT) return nok(code)
          effects.consume(code)
          return afterFirstLt
        }
        return chunkInside(code)
      }

      /** @type {State} */
      function afterFirstLt(code) {
        return opensConstruct(code) ? chunkInside(code) : nok(code)
      }

      /** @type {State} */
      function chunkInside(code) {
        if (code === null) return firstLine && onlyIfHeld ? nok(code) : contentEnd(code)
        if (markdownLineEnding(code)) return lineEnd(code)
        effects.consume(code)
        return chunkInside
      }

      /** @type {State} */
      function lineEnd(code) {
        if (firstLine && !onlyIfHeld) reader.takeOver(previous.start)
        const open = reader.readLine(previous.start, code)
        if (firstLine && onlyIfHeld && !open) {
          // Declined. What was read of this line is left for the paragraph construct that will be
          // tried at this same place, so the line is read once.
          reader.leave(previous.start)
          return nok(code)
        }
        firstLine = false
        return effects.attempt(open ? held : free, nextChunk, contentEnd)(code)
      }

      /** @type {State} */
      function nextChunk(code) {
        previous.next = effects.enter('chunkContent', { contentType: 'content', previous })
        previous = previous.next
        return chunkInside(code)
      }

      /** @type {State} */
      function contentEnd(code) {
        effects.exit('chunkContent')
        effects.exit('content')
        return ok(code)
      }

      /** A line ending while a tag is open: concrete. @type {Tokenizer} */
      function tokenizeHeld(effects, ok, nok) {
        return start

        /** @type {State} */
        function start(code) {
          return effects.check(endsHere, nok, consumeEol)(code)
        }

        /** @type {State} */
        function consumeEol(code) {
          effects.consume(code)
          effects.exit('chunkContent')
          return ok
        }
      }

      /** A line ending while no tag is open: Markdown's question. @type {Tokenizer} */
      function tokenizeFree(effects, ok, nok) {
        return start

        /** @type {State} */
        function start(code) {
          return effects.check(continuation, consumeEol, nok)(code)
        }

        /** @type {State} */
        function consumeEol(code) {
          effects.consume(code)
          effects.exit('chunkContent')
          return ok
        }
      }

      /**
       * Markdown's paragraph continuation — `tokenizeContinuation` of micromark-core-commonmark's
       * content construct, restated because micromark does not export it — with two differences:
       *   - a line that begins with an Enscribe opener is Enscribe's: it ends the paragraph only if
       *     an Enscribe flow construct takes the whole line as a block; Markdown's HTML block is not
       *     asked about it;
       *   - a line that ends inside a tag is asked about only by the constructs keyed on its first
       *     character (see the head of this file).
       * test/held-paragraph.test.js holds the rest to the library's behaviour.
       * @this {TokenizeContext}
       * @type {Tokenizer}
       */
      function tokenizeContinuation(effects, ok, nok) {
        const context = this
        /** @type {Point} */ let lineStart
        return startLookahead

        /** @type {State} */
        function startLookahead(code) {
          effects.exit('chunkContent')
          effects.enter('lineEnding')
          effects.consume(code)
          effects.exit('lineEnding')
          lineStart = context.now()
          return factorySpace(effects, prefixed, 'linePrefix')
        }

        /** @type {State} */
        function prefixed(code) {
          if (code === null || markdownLineEnding(code)) return nok(code)
          const tail = context.events[context.events.length - 1]
          if (
            !context.parser.constructs.disable.null.includes('codeIndented') &&
            tail &&
            tail[1].type === 'linePrefix' &&
            tail[2].sliceSerialize(tail[1], true).length >= TAB_SIZE
          ) {
            return ok(code)
          }
          return effects.check({ tokenize: lineEndsInsideTag(lineStart), partial: true }, keyedOnly, everyConstruct)(code)
        }

        /** @type {State} */
        function keyedOnly(code) {
          return ask(code, keyed(context.parser.constructs.flow))
        }

        /** @type {State} */
        function everyConstruct(code) {
          return ask(code, context.parser.constructs.flow)
        }

        /**
         * @param {Code} code
         * @param {any} flow
         * @returns {State | undefined}
         */
        function ask(code, flow) {
          if (code === LT) {
            return effects.check(openerAhead, enscribeLine, markdownLine)(code)
          }
          return markdownLine(code)

          /** @type {State} */
          function enscribeLine(code) {
            return effects.interrupt(enscribeFlow, nok, ok)(code)
          }

          /** @type {State} */
          function markdownLine(code) {
            return effects.interrupt(flow, nok, ok)(code)
          }
        }
      }

      /**
       * Does the line about to be asked about, which begins at `lineStart`, end inside a tag? Read
       * it into the paragraph's child tokenizer (the paragraph will not read it again) and ask. A
       * last line that the end of the document ends is not asked: nothing follows it.
       * @param {Point} lineStart
       * @returns {Tokenizer}
       */
      function lineEndsInsideTag(lineStart) {
        return function tokenizeLineEndsInsideTag(effects, ok, nok) {
        return start

        /** @type {State} */
        function start(code) {
          effects.enter('enscribeLineAhead')
          return inside(code)
        }

        /** @type {State} */
        function inside(code) {
          if (code === null) {
            effects.exit('enscribeLineAhead')
            return nok(code)
          }
          if (markdownLineEnding(code)) {
            effects.exit('enscribeLineAhead')
            return reader.readLine(lineStart, code) ? ok(code) : nok(code)
          }
          effects.consume(code)
          return inside
        }
        }
      }
    }
  }

  /**
   * Does the paragraph end at this line ending although a tag is open? At the end of the document,
   * past any blank lines there (a paragraph never ends with blank lines); and where a container
   * ends: a blank line that does not continue the block quote or list item the paragraph is in. A
   * blank line is never a lazy continuation, so the container's own rule decides where it ends,
   * and the open tag is cut there.
   * @this {TokenizeContext}
   * @type {Tokenizer}
   */
  function tokenizeEndsHere(effects, ok, nok) {
    const self = this
    return lineEnding

    /** @type {State} */
    function lineEnding(code) {
      effects.enter('lineEnding')
      effects.consume(code)
      effects.exit('lineEnding')
      return after
    }

    /** @type {State} */
    function after(code) {
      if (code === null) return ok(code)
      if (markdownLineEnding(code)) return self.parser.lazy[self.now().line] ? ok(code) : lineEnding(code)
      return nok(code)
    }
  }

  /** @type {Tokenizer} */
  function tokenizeOpenerAhead(effects, ok, nok) {
    return start

    /** @type {State} */
    function start(code) {
      effects.enter('enscribeOpenerAhead')
      effects.consume(code)
      return after
    }

    /** @type {State} */
    function after(code) {
      effects.exit('enscribeOpenerAhead')
      return opensConstruct(code) ? ok(code) : nok(code)
    }
  }
}

/**
 * The paragraph's reader: a child text tokenizer of the parser, written one line at a time, and
 * what it has been given. It is made at the first line that holds a `<`, and is first written the
 * lines before it: a code span or a math span opened earlier decides what a later `<` is.
 * @param {TokenizeContext} self — the flow tokenizer the paragraph runs in
 */
function makeReader(self) {
  /** @type {any} */ let probe
  /** @type {Array<{start: Point, stream: Array<any>}>} */ let unread = []
  let readTo = -1   // the offset of the start of the last line written
  let open = false  // whether a tag is open at the end of that line

  return { readLine, leave, takeOver }

  /**
   * Write the line that begins at `start`, with its line ending `eol` (it ends at the current
   * point), unless it was written already; is a tag open at its end?
   * @param {Point} start
   * @param {Code} eol
   * @returns {boolean}
   */
  function readLine(start, eol) {
    if (start.offset <= readTo) return open
    const end = self.now()
    // A held blank line is a chunk with nothing before its line ending.
    const stream = end.offset > start.offset ? self.sliceStream({ start, end }) : []
    stream.push(eol)
    readTo = start.offset
    if (!probe) {
      unread.push({ start, stream })
      if (!stream.some((chunk) => typeof chunk === 'string' && chunk.includes('<'))) return (open = false)
      probe = self.parser.text(unread[0].start)
      unread.forEach((line, index) => {
        if (index) probe.defineSkip(line.start)
        probe.write(line.stream)
      })
      unread = []
    } else {
      probe.defineSkip(start)
      probe.write(stream)
    }
    return (open = enscribeTagOpen(probe))
  }

  /** The first-line construct declines: leave what it read for the construct tried after it. */
  function leave(start) {
    self.parser._enscribeHeldFirstLine = { offset: start.offset, probe, unread, readTo, open }
  }

  /** The paragraph construct tried after it at the same place takes what it left. */
  function takeOver(start) {
    const left = self.parser._enscribeHeldFirstLine
    self.parser._enscribeHeldFirstLine = undefined
    if (left && left.offset === start.offset) ({ probe, unread, readTo, open } = left)
  }
}

/**
 * Is the last Enscribe tag the child text tokenizer entered still open, with its content begun?
 * Read incrementally: the events read last time are not read again, unless the child has since
 * rewound them (an attempt that failed), in which case they are read from the start.
 * @param {any} probe
 * @returns {boolean}
 */
function enscribeTagOpen(probe) {
  const events = probe.events
  const seen = probe._enscribeSeen ?? (probe._enscribeSeen = { length: 0, lastEvent: undefined, tag: undefined })
  const rewound = seen.length > events.length || (seen.length > 0 && events[seen.length - 1] !== seen.lastEvent)
  if (rewound) {
    seen.length = 0
    seen.tag = undefined
  }
  for (let index = seen.length; index < events.length; index++) {
    const [kind, token] = events[index]
    if (kind === 'enter' && token.type === 'enscribeTag') seen.tag = token
  }
  seen.length = events.length
  seen.lastEvent = events[events.length - 1]
  return Boolean(seen.tag && !seen.tag.end && seen.tag._enscribeContent)
}

/** The flow constructs keyed on a character, without those every line is offered (`null`). */
const keyedCache = new WeakMap()
function keyed(flow) {
  let map = keyedCache.get(flow)
  if (!map) {
    map = { ...flow }
    delete map.null
    keyedCache.set(flow, map)
  }
  return map
}

/**
 * Does a Markdown table continue on this line? The test micromark-extension-gfm-table's own
 * tokenizer makes: the last token before the line, past line endings and prefixes, is a row.
 * @param {TokenizeContext} self
 * @returns {boolean}
 */
function continuesTable(self) {
  let index = self.events.length - 1
  while (index > -1 && (self.events[index][1].type === 'lineEnding' || self.events[index][1].type === 'linePrefix')) index--
  const tail = index > -1 ? self.events[index][1].type : null
  return tail === 'tableHead' || tail === 'tableRow'
}
