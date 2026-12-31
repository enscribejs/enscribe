// A quoted value in a tag's settings: one reading, for every construct that reads a tag's settings (the finder's
// named tag, long form and heading sign in syntax.js; a box's opener in long-form-container.js).

import { markdownLineEnding } from 'micromark-util-character'

const BACKSLASH = 92

/**
 * A quoted value in a tag's settings, after its opening quote mark: read on one line to the same quote
 * mark. A backslash before that mark or before another backslash is one unit with it, as the grammar's
 * `QuotedStringValue` reads it (escape-rules-spec.md, "Escapes in attributes"; #573). A line ending or the
 * end of the input inside it is `nok`: the construct is no tag. One reading for a named tag's settings, a
 * long form's opener, a heading sign's settings and a box's opener.
 * @param {Effects} effects
 * @param {number} quoteChar
 * @param {State} after — entered after the closing quote mark
 * @param {State} nok
 * @returns {State}
 */
export function quotedValue(effects, quoteChar, after, nok) {
  return scanQuoted

  /** @param {Code} code */
  function scanQuoted(code) {
    if (code === null || markdownLineEnding(code)) return nok(code)
    if (code === quoteChar) {
      effects.consume(code)
      return after
    }
    if (code === BACKSLASH) {
      effects.consume(code)
      return afterQuotedBackslash
    }
    effects.consume(code)
    return scanQuoted
  }

  /** @param {Code} code */
  function afterQuotedBackslash(code) {
    if (code === quoteChar || code === BACKSLASH) {
      effects.consume(code)
      return scanQuoted
    }
    return scanQuoted(code)
  }
}
