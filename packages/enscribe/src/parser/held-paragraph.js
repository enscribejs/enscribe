/**
 * @import {Code, Construct, Point, State, TokenizeContext, Tokenizer} from 'micromark-util-types'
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
//   - Whether a tag is open is answered by the library's own steps: a child content tokenizer of
//     the parser (which takes link definitions off the paragraph's start) and a child text
//     tokenizer written the paragraph text it leaves, each one line at a time, as micromark's
//     document tokenizer writes its child flow tokenizer and as `subtokenize` would write them. A
//     tag is open when the last Enscribe tag token the text tokenizer entered has not been exited
//     and its content has begun (`_enscribeContent`, set by the finder in syntax.js). Each line is
//     read once; each paragraph that holds a `<` is so read twice in all (reading once: #582).
//   - The question is asked of the paragraph as if it ended at that line (#1038): a code span or a formula still
//     waiting for its closer is its characters for the question, as Markdown reads one that never closes, and the
//     words after it are read by a second reading of the same kind (`lineReader`). The reading itself goes on, and a
//     closer on a later line still closes the span. So a lone backtick or `$` hides no later tag.
//
// GFM's table reads a line as a possible table head and waits for the next one, its delimiter
// row, before it answers. While it waits it is the current construct, not concrete, and the
// document decides the containers of that next line. A row is cut at its pipes before any tag in
// it is read (#478), so the table must still be asked; where the line it is asked about ends
// inside a tag, it is asked under `gate`, a concrete construct that holds the next line's block
// quotes and list items while it decides:
//   - At the start of a paragraph: `firstLineHeld` is registered under `null` ahead of the table.
//     If a tag is open at the end of the paragraph's first line, it asks the other `null`
//     constructs (the table) under the gate, and claims the paragraph unless one takes the lines;
//     otherwise it declines, and the table and the paragraph after it are tried as usual. The
//     paragraph at `<` asks the table too before it claims a line that begins with a tag: under
//     the gate if the line ends inside the tag, as Markdown would otherwise.
//   - In the question asked about the next line: when that line ends inside a tag, the constructs
//     keyed on its first character are asked as usual, and the `null` ones under the gate. A line
//     that begins with a tag is asked of Enscribe's whole-line tags and then of the table, the
//     same way.
// Both need Enscribe's syntax combined after the Markdown extensions (enscribeParser,
// parser/index.js): micromark tries a later extension's constructs first.
//
// Each concrete construct made here (`held` and the two gates) carries `heldParagraph: true`. Being
// concrete keeps Markdown's block quotes and list items from starting inside the paragraph; it does
// not keep an Enscribe list item from ending: a line that begins with an item marker ends the item,
// and a tag still open in its paragraph is unclosed there, as in a Markdown list item (syntax.js,
// `blockStillOpen`; notes/specs/lists.md, "Where an item ends").
//
// It is registered three ways (syntax.js): at `<`, after Enscribe's own whole-line flow tags and
// before Markdown's HTML block, for a line that begins with an Enscribe opener; under `null`,
// first (above); and under `null` with `add: 'after'`, as the paragraph of every other line.

import { content as markdownContent } from 'micromark-core-commonmark'
import { factorySpace } from 'micromark-factory-space'
import { markdownLineEnding, markdownSpace } from 'micromark-util-character'
import { boxEndsAt, indentedCodeOn } from './long-form-container.js'

const LT = 60
const TAB_SIZE = 4 // micromark's `constants.tabSize`: the indent of an indented code line

/**
 * @param {{
 *   opensConstruct: (code: Code) => boolean,
 *   enscribeFlow: Array<Construct>,
 *   displayDollars?: boolean,
 * }} options
 *   opensConstruct: is this the character after `<` that begins an Enscribe construct?
 *   enscribeFlow: Enscribe's own flow constructs at `<` (whole-line block tags).
 *   displayDollars: Markdown's `$$` opens a construct too (syntax.js, #1011), so a line that holds one is read.
 * @returns {{ atTag: Construct, firstLineHeld: Construct, anywhere: Construct }}
 */
export function makeHeldParagraph({ opensConstruct, enscribeFlow, displayDollars = false }) {
  /** @type {Construct} */
  const openerAhead = { tokenize: tokenizeOpenerAhead, partial: true }
  /** Asked at a paragraph's start: do the other `null` constructs take these lines? */
  const gateAtStart = { tokenize: makeGate(false), concrete: true, heldParagraph: true }
  /** Asked about the next line: does another `null` construct interrupt the paragraph there? */
  const gateInQuestion = { tokenize: makeGate(true), concrete: true, heldParagraph: true }
  /** The same questions where no tag is open: nothing is held, as in Markdown. */
  const othersAtStart = { tokenize: makeGate(false), partial: true }
  const othersInQuestion = { tokenize: makeGate(true), partial: true }

  const own = {
    atTag: { tokenize: makeTokenizer({ atTag: true, onlyIfHeld: false }), resolve: markdownContent.resolve },
    firstLineHeld: { tokenize: makeTokenizer({ atTag: false, onlyIfHeld: true }), resolve: markdownContent.resolve },
    anywhere: { tokenize: makeTokenizer({ atTag: false, onlyIfHeld: false }), resolve: markdownContent.resolve, add: 'after' },
  }
  const ownConstructs = new Set(Object.values(own))
  /** @type {WeakMap<object, Array<Construct>>} */
  const othersCache = new WeakMap()
  return own

  /**
   * The constructs under `null` other than this paragraph's own — GFM's table — as partial
   * constructs, so that asking them does not make them the current construct.
   * @param {any} flow
   * @returns {Array<Construct>}
   */
  function othersUnderNull(flow) {
    let others = othersCache.get(flow)
    if (!others) {
      const all = flow.null ? (Array.isArray(flow.null) ? flow.null : [flow.null]) : []
      others = all.filter((construct) => !ownConstructs.has(construct)).map((construct) => ({ ...construct, partial: true }))
      othersCache.set(flow, others)
    }
    return others
  }

  /**
   * A construct that consumes nothing: it asks the other `null` constructs and answers `ok` if one
   * takes the lines. As the concrete gate, being current while they look ahead, it holds the
   * containers of the line after; as a partial construct it holds nothing.
   * @param {boolean} interrupting
   * @returns {Tokenizer}
   */
  function makeGate(interrupting) {
    return function tokenizeGate(effects, ok, nok) {
      const others = othersUnderNull(this.parser.constructs.flow)
      return function start(code) {
        if (others.length === 0) return nok(code)
        return (interrupting ? effects.interrupt : effects.check)(others, ok, nok)(code)
      }
    }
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
      /** @type {false | 'tag' | 'line'} */ let heldFor = false // what is open at the end of the last line read
      let reader = makeReader(self, displayDollars)
      /** @type {Construct} */
      const held = { tokenize: tokenizeHeld, concrete: true, heldParagraph: true }
      /** @type {Construct} */
      const free = { tokenize: tokenizeFree }
      /** @type {Construct} */
      const continuation = { tokenize: tokenizeContinuation, partial: true }

      return start

      /** @type {State} */
      function start(code) {
        // A paragraph never interrupts anything.
        if (self.interrupt) return nok(code)
        // Where a Markdown table continues, the table reads the line (#478), a body row that
        // begins with a tag included; the paragraph tried after the table takes what it declines.
        if ((atTag || onlyIfHeld) && continuesTable(self)) return nok(code)
        if (atTag) {
          if (code !== LT) return nok(code)
          return effects.check(openerAhead, askFirstLine, nok)(code)
        }
        if (onlyIfHeld) return askFirstLine(code)
        return begin(code)
      }

      /**
       * Does the first line end inside a tag? Either way GFM's table is asked whether it takes the
       * lines (a head row is cut at its pipes before a tag in it is read: #478), as in Markdown; the
       * line that begins with a tag is claimed only if it does not.
       * @type {State}
       */
      function askFirstLine(code) {
        const lineStart = self.now()
        return effects.check({ tokenize: lineEndsInsideTag(lineStart), partial: true }, firstLineOpen, onlyIfHeld ? decline : firstLineFree)(code)
      }

      /** The first line ends inside a tag: claim the paragraph, unless the table takes the lines. @type {State} */
      function firstLineOpen(code) {
        return effects.attempt(gateAtStart, decline, begin)(code)
      }

      /** A line that begins with a tag and does not end inside one: the table is asked as in Markdown. @type {State} */
      function firstLineFree(code) {
        return effects.check(othersAtStart, decline, begin)(code)
      }

      /** Declined. What was read of the first line is left for the paragraph tried after. @type {State} */
      function decline(code) {
        self.parser._enscribeHeldFirstLine = { offset: self.now().offset, reader }
        return nok(code)
      }

      /** @type {State} */
      function begin(code) {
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
        if (code === null) return contentEnd(code)
        if (markdownLineEnding(code)) return lineEnd(code)
        effects.consume(code)
        return chunkInside
      }

      /** @type {State} */
      function lineEnd(code) {
        if (firstLine && !onlyIfHeld) {
          // The first-line construct tried before this one at the same place read this line.
          const left = self.parser._enscribeHeldFirstLine
          self.parser._enscribeHeldFirstLine = undefined
          if (left && left.offset === previous.start.offset) reader = left.reader
        }
        firstLine = false
        const open = reader.readLine(previous.start, code)
        heldFor = open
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
        return function start(code) {
          // A blank line is one with nothing but spaces or tabs before its line ending (an empty
          // one has nothing to slice).
          const end = self.now()
          const lineBlank = end.offset === previous.start.offset || /^[ \t]*$/.test(self.sliceSerialize({ start: previous.start, end }))
          const hold = effects.check({ tokenize: endsHere(lineBlank), partial: true }, nok, consumeEol)
          // A tag that a blank line ends (Markdown's `$$`, whose closer is its opener; #1011) holds no blank line: the
          // paragraph ends before one, and the tag is unclosed there.
          if (heldFor === 'line') return effects.check(nextLineBlank, nok, hold)(code)
          return hold(code)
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
        return function start(code) {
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
       *     an Enscribe flow construct takes the whole line as a block, or GFM's table takes it
       *     (a head row is cut at its pipes before a tag in it is read: #478); Markdown's HTML block
       *     is not asked about it;
       *   - when the line asked about ends inside a tag, the `null` constructs (GFM's table) are
       *     asked under the gate (see the head of this file).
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
          return lineBegins
        }

        /**
         * The next line's first character. Its start is taken here, not at the line ending: only
         * once the document has written the line does the point skip its container prefixes, and
         * the paragraph's chunk for the line starts there.
         * @type {State}
         */
        function lineBegins(code) {
          lineStart = context.now()
          return factorySpace(effects, prefixed, 'linePrefix')(code)
        }

        /** @type {State} */
        function prefixed(code) {
          if (code === null || markdownLineEnding(code)) return nok(code)
          const tail = context.events[context.events.length - 1]
          if (
            indentedCodeOn(context) &&
            tail &&
            tail[1].type === 'linePrefix' &&
            tail[2].sliceSerialize(tail[1], true).length >= TAB_SIZE
          ) {
            return ok(code)
          }
          if (code === LT) return effects.check(openerAhead, enscribeLine, ordinaryLine)(code)
          return ordinaryLine(code)
        }

        /** @type {State} */
        function enscribeLine(code) {
          return effects.interrupt(enscribeFlow, nok, enscribeLineTable)(code)
        }

        /** @type {State} */
        function enscribeLineTable(code) {
          return effects.check({ tokenize: lineEndsInsideTag(lineStart), partial: true }, underGate, othersQuestion)(code)
        }

        /** @type {State} */
        function othersQuestion(code) {
          return effects.attempt(othersInQuestion, nok, ok)(code)
        }

        /** @type {State} */
        function ordinaryLine(code) {
          return effects.check({ tokenize: lineEndsInsideTag(lineStart), partial: true }, heldQuestion, markdownQuestion)(code)
        }

        /** @type {State} */
        function markdownQuestion(code) {
          return effects.interrupt(context.parser.constructs.flow, nok, ok)(code)
        }

        /** @type {State} */
        function heldQuestion(code) {
          return effects.interrupt(keyed(context.parser.constructs.flow), nok, underGate)(code)
        }

        /** @type {State} */
        function underGate(code) {
          return effects.attempt(gateInQuestion, nok, ok)(code)
        }
      }

      /**
       * Does the line that begins at `lineStart` end inside a tag? Read it with the paragraph's
       * reader (the paragraph will not read it again) and ask. A line that the end of the document
       * ends is not asked: nothing follows it.
       * @param {Point} lineStart
       * @returns {Tokenizer}
       */
      function lineEndsInsideTag(lineStart) {
        return function tokenizeLineEndsInsideTag(effects, ok, nok) {
          return function start(code) {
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
   * ends: a blank line that does not continue the block quote or list item the paragraph is in,
   * or, after a blank line, a line that does not continue it (a lazy line continues only a
   * paragraph's own lines); and at a line that closes a box the paragraph is in, which is never its lazy line (the box's
   * continuation has said it ends there: `boxEndsAt`). The container's own rules decide where it ends, and the open tag is
   * cut there.
   * @param {boolean} lineBlank — the line this line ending ends is blank
   * @returns {Tokenizer}
   */
  function endsHere(lineBlank) {
    return function tokenizeEndsHere(effects, ok, nok) {
      const self = this
      let afterBlank = lineBlank
      return lineEnding

      /** @type {State} */
      function lineEnding(code) {
        effects.enter('lineEnding')
        effects.consume(code)
        effects.exit('lineEnding')
        return after
      }

      /** A line's spaces and tabs are passed over: a line of nothing else is blank. @type {State} */
      function after(code) {
        return markdownSpace(code) ? factorySpace(effects, lineRest, 'whitespace')(code) : lineRest(code)
      }

      /** @type {State} */
      function lineRest(code) {
        if (code === null) return ok(code)
        if (boxEndsAt(self.parser, self.now().line)) return ok(code)
        const lazy = self.parser.lazy[self.now().line]
        if (markdownLineEnding(code)) {
          if (lazy) return ok(code)
          afterBlank = true
          return lineEnding(code)
        }
        return afterBlank && lazy ? ok(code) : nok(code)
      }
    }
  }

  /** @type {Tokenizer} */
  function tokenizeOpenerAhead(effects, ok, nok) {
    return function start(code) {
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
 * Is the line after this line ending blank (nothing but spaces or tabs), or is there none?
 * @type {Tokenizer}
 */
/** Is the next line blank? Partial: at a line ending, it asks and consumes nothing. Shared with the finder, where a blank
 * line ends an opener's settings at the start of a block (syntax.js, `attrSection`). @type {Construct} */
export const nextLineBlank = { tokenize: tokenizeNextLineBlank, partial: true }

function tokenizeNextLineBlank(effects, ok, nok) {
  return function start(code) {
    effects.enter('lineEnding')
    effects.consume(code)
    effects.exit('lineEnding')
    return after
  }

  /** @type {State} */
  function after(code) {
    return markdownSpace(code) ? factorySpace(effects, rest, 'whitespace')(code) : rest(code)
  }

  /** @type {State} */
  function rest(code) {
    return code === null || markdownLineEnding(code) ? ok(code) : nok(code)
  }
}

/**
 * The paragraph's reader. A child content tokenizer of the parser is written the paragraph's
 * lines, one at a time; it takes link definitions off the paragraph's start, as Markdown's content
 * step does, and the text chunks it then leaves are written, as they are finished, to a child text
 * tokenizer — the inline step's own. Both are made at the first line that holds a `<` (or a `$$`,
 * where Markdown's display opens a construct: #1011), and are first written the lines before it: a
 * code span or a math span opened earlier decides what a later `<` or `$$` is.
 * @param {TokenizeContext} self — the flow tokenizer the paragraph runs in
 * @param {boolean} dollars — a `$$` opens a construct
 */
function makeReader(self, dollars) {
  /** @type {any} */ let content
  /** @type {any} */ let text
  /** @type {Array<{start: Point, stream: Array<any>}>} */ let unread = []
  let readTo = -1      // the offset of the start of the last line read
  /** @type {false | 'tag' | 'line'} */ let open = false // whether a tag is open at the end of that line, and of which kind
  let textTo = -1      // the offset of the start of the last text chunk written to `text`
  let scanned = 0      // how many of `content`'s events have been looked at
  /** @type {any} */ let lastScanned
  /** @type {Array<Point>} */ const lineStarts = [] // where each text chunk written to `text` begins, for a second reading's skips

  return { readLine }

  /**
   * Read the line that begins at `start` and ends at the current point with the line ending
   * `eol`, unless it was read already; is a tag open at its end, and of which kind (enscribeTagOpen)?
   * @param {Point} start
   * @param {Code} eol
   * @returns {false | 'tag' | 'line'}
   */
  function readLine(start, eol) {
    if (start.offset <= readTo) return open
    const end = self.now()
    // A held blank line is a chunk with nothing before its line ending.
    const stream = end.offset > start.offset ? self.sliceStream({ start, end }) : []
    stream.push(eol)
    readTo = start.offset
    if (!content) {
      unread.push({ start, stream })
      if (!stream.some((chunk) => typeof chunk === 'string' && (chunk.includes('<') || (dollars && chunk.includes('$$'))))) return (open = false)
      content = self.parser.content(unread[0].start)
      unread.forEach((line, index) => {
        if (index) content.defineSkip(line.start)
        content.write(line.stream)
      })
      unread = []
    } else {
      content.defineSkip(start)
      content.write(stream)
    }
    // The text chunks the content tokenizer has finished, in order. A definition attempt that
    // failed rewinds its events; then they are looked at again, and a chunk is written only once.
    const events = content.events
    if (scanned > events.length || (scanned > 0 && events[scanned - 1] !== lastScanned)) scanned = 0
    for (let index = scanned; index < events.length; index++) {
      const [kind, token] = events[index]
      if (kind !== 'exit' || token.type !== 'chunkText' || token.start.offset <= textTo) continue
      // The reading of this paragraph's lines, one at a time: a long form opened in a line does not
      // read past a line ending here (syntax.js), so a scan still waiting for its closer never hides a
      // later open tag from the question asked at each line's end (#596).
      if (!text) text = lineReader(token.start)
      else text.defineSkip(token.start)
      lineStarts.push(token.start)
      text.write(content.sliceStream(token))
      textTo = token.start.offset
    }
    scanned = events.length
    lastScanned = events[events.length - 1]
    return (open = text ? openAsIfEndedHere(text) : false)
  }

  /**
   * The library's inline step, as the paragraph's lines are read for the question at each line's end: one function
   * makes every such reading, so the second reading below is the first one's kind, with the same extensions and the
   * same setting (#1038).
   * @param {Point} from
   * @param {Code} [before] the character before `from`, where the reading starts after one (a second reading starts
   *   right after an opening run, and the finder asks what stands before a `<`: syntax.js, `atLineStart`)
   */
  function lineReader(from, before = null) {
    const reader = self.parser.text(from)
    reader.previous = before
    // A long form opened in a line does not read past a line ending here (syntax.js), so a scan still waiting for its
    // closer never hides a later open tag from the question (#596).
    reader._enscribeReadingLines = true
    return reader
  }

  /**
   * Is a tag open at the end of what `probe` has read, asked of the paragraph as if it ended here (#1038;
   * shorthand-syntax.md, "A code span or a formula waiting for its closer hides nothing")? A code span or a formula
   * still waiting for its closer is then its characters, as Markdown reads one that never closes, and the words after
   * it are read. The reading itself goes on: a closer on a later line still closes it.
   * @param {any} probe
   * @returns {false | 'tag' | 'line'}
   */
  function openAsIfEndedHere(probe) {
    const waiting = waitingSpan(probe)
    if (!waiting) {
      probe._enscribeSecondReading = undefined
      return enscribeTagOpen(probe)
    }
    // The second reading starts right after the waiting opener, so the opener is its characters there. It is kept, and
    // written each new line as `text` is, while that opener waits: each line is read once more for each opener waiting,
    // not once more for each line before it. A second reading may have an opener of its own waiting (a backtick after
    // a `$`), which is asked the same way; each is another kind or length of run, since a run like the first would
    // have closed it.
    const { after, before } = waiting
    let second = probe._enscribeSecondReading
    if (!second || second.at !== after.offset) {
      second = probe._enscribeSecondReading = { at: after.offset, reader: lineReader(after, before), from: after, line: after.line, skips: firstLineAfter(after.line) }
    }
    for (; second.skips < lineStarts.length; second.skips++) {
      const start = lineStarts[second.skips]
      if (start.line > second.line) second.reader.defineSkip(start)
    }
    const end = probe.now()
    second.reader.write(probe.sliceStream({ start: second.from, end }))
    second.from = end
    return openAsIfEndedHere(second.reader)
  }

  /** The index of the first line in `lineStarts` below line `line`: they are in the order of their lines. */
  function firstLineAfter(line) {
    let low = 0
    let high = lineStarts.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (lineStarts[middle].line > line) high = middle
      else low = middle + 1
    }
    return low
  }
}

/**
 * Where the opening run of a code span or a formula in the line ends (the library's `codeText` and remark-math's
 * `mathText`), if one is still waiting for its closer at the end of what `probe` has read (#1038). Read incrementally,
 * as enscribeTagOpen reads, and from the start again where the reading has rewound its events.
 * @param {any} probe
 * @returns {{ after: Point, before: Code } | undefined} where the run ends, and its last character
 */
function waitingSpan(probe) {
  const events = probe.events
  const seen = probe._enscribeSpanSeen ?? (probe._enscribeSpanSeen = { length: 0, lastEvent: undefined, span: undefined, after: undefined })
  if (seen.length > events.length || (seen.length > 0 && events[seen.length - 1] !== seen.lastEvent)) {
    seen.length = 0
    seen.span = undefined
    seen.after = undefined
  }
  for (let index = seen.length; index < events.length; index++) {
    const [kind, token] = events[index]
    if (token.type === 'codeText' || token.type === 'mathText') {
      seen.span = kind === 'enter' ? token : undefined
      seen.after = undefined
    } else if (seen.span && !seen.after && kind === 'exit' && (token.type === 'codeTextSequence' || token.type === 'mathTextSequence')) {
      seen.after = token.end
      const run = probe.sliceSerialize(token)
      seen.before = run.charCodeAt(run.length - 1)
    }
  }
  seen.length = events.length
  seen.lastEvent = events[events.length - 1]
  return seen.after ? { after: seen.after, before: seen.before } : undefined
}

/**
 * Is the last Enscribe tag the child text tokenizer entered still open? A tag is open from its `<` to its closer, in
 * its settings as in its text (#1152; reply 104 to session 41): the reading has entered its token and not ended it. And
 * if it is, does a blank line end it (`line`) or not (`tag`)? That is data, by the state the tag is in (`BLANK_LINE`).
 * Read incrementally: the events read last time are not read again, unless the child has since
 * rewound them (an attempt that failed), in which case they are read from the start.
 * @param {any} probe
 * @returns {false | 'tag' | 'line'}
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
    // A long form whose content runs past its opener's line is open too (#596; syntax.js).
    if (kind === 'enter' && (token.type === 'enscribeTag' || token.type === 'enscribeLongFormTag')) seen.tag = token
  }
  seen.length = events.length
  seen.lastEvent = events[events.length - 1]
  if (!(seen.tag && !seen.tag.end)) return false
  return BLANK_LINE[stateOf(seen.tag)]
}

/**
 * What a blank line does to a tag open at a line's end, by the state the tag is in (shorthand-syntax.md, "A tag holds its
 * paragraph open"): it ends an opener's settings (reply 104 to session 41: an author does not mean one inside them),
 * Markdown's `$$` and a formula tag opened in a line (#1011, #967); a tag's text holds it. `line`: the paragraph holds the
 * next line unless it is blank; `tag`: it holds the next line whatever it is.
 */
const BLANK_LINE = { settings: 'line', formula: 'line', text: 'tag' }

/**
 * The state of a tag the reading has entered and not ended: in its settings until its text begins (the finder marks
 * that, `_enscribeContent`, syntax.js), and its text a formula's where the finder marks it so (`_enscribeEndsAtBlankLine`:
 * Markdown's `$$`, a formula tag opened in a line).
 * @param {any} tag
 * @returns {keyof typeof BLANK_LINE}
 */
function stateOf(tag) {
  if (!tag._enscribeContent) return 'settings'
  return tag._enscribeEndsAtBlankLine ? 'formula' : 'text'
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
