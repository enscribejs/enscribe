/**
 * @import {Code, Effects, State, Tokenizer} from 'micromark-util-types'
 */

import { markdownLineEnding, markdownSpace } from 'micromark-util-character'
import { factorySpace } from 'micromark-factory-space'
import { makeHeldParagraph, nextLineBlank } from './held-paragraph.js'
import { SIGIL_TO_TAGNAME, TAGNAME_TO_SIGIL, FOOTNOTE_SIGN, ITEM_SIGNS, SHORTCUT_SIGNS, SHORTCUT_BRACES, longestSign } from '../core/tagname-sigil-map.js'
import { FOOTNOTE_SIGIL_TAGNAME } from './from-markdown.js'
import { VOID_ELEMENTS, HOLDS_NOTHING } from '../core/tag-forms.js'
import { keepsWordsAsWritten, holdsMathematics } from '../core/dsl-registry.js'
import { standsInBackticks } from './in-backticks.js'
import { quotedValue } from './quoted-value.js'
import { resolveTagWords, resolveLongFormWords, resolveShortcutWords } from './words-as-content.js'
import { makeLongFormContainer, indentedContainer, indentedCodeOn, lastFlow, itemsOf, closingLine, makeTypedTagText, makeTypedTagFlow, makeTypedHeadingText, makeTypedDollarsText, recordDocument, nonLazyLine } from './long-form-container.js'

/**
 * The one close rule of every construct the finder claims: its source ends at its closer
 * (#482, U4). `exitTokens` closes the caller's own tokens; `code` is the char after the closer.
 *
 * In text position the construct simply ends. In flow (block) position the closer may be
 * followed by spaces or tabs before the line ending (PG-11): they are consumed AFTER the
 * construct's tokens are closed, in a `whitespace` token of their own, so they are never part
 * of the source the grammar reads. Anything else after the closer on that line rejects the
 * flow construct (`nok`), so the paragraph forms and the text-position tokenizer claims the
 * construct inline (the flow-vs-text rule, `shorthand-syntax.md`).
 *
 * `markdownSpace`, not a 32/9 test: micromark hands a tab over as virtual-space codes.
 *
 * @param {Effects} effects
 * @param {Code} code
 * @param {boolean} multiLine - flow position
 * @param {() => void} exitTokens
 * @param {State} ok
 * @param {State} nok
 * @returns {State | undefined}
 */
function endAtCloser(effects, code, multiLine, exitTokens, ok, nok) {
  if (!multiLine || code === null || markdownLineEnding(code)) {
    exitTokens()
    return ok(code)
  }
  if (!markdownSpace(code)) return nok(code)
  exitTokens()
  effects.enter('whitespace')
  return trailingWhitespace(code)

  /** @param {Code} c */
  function trailingWhitespace(c) {
    if (markdownSpace(c)) {
      effects.consume(c)
      return trailingWhitespace
    }
    if (c === null || markdownLineEnding(c)) {
      effects.exit('whitespace')
      return ok(c)
    }
    return nok(c)
  }
}

/** No tag sits in a line of text: the parser's reading without the vocabulary (#483). */
const NO_TAGS = new Set()

/**
 * The tag a run of `count` sigil characters spells, as the grammar reads it: the longest registered
 * sigil the run begins with (grammar/enscribe.peggy tries the sigil rules longest first), named by
 * the tagname↔sigil map, whose keys are the registered sigils. So `` <``x``> `` is the one-backtick
 * sigil holding `` `x` ``: inline code (#483).
 * @param {number} char
 * @param {number} count
 * @returns {string | undefined}
 */
function sigilTagname(char, count) {
  return longestSign(char, count)?.tagname
}

const LT = 60         // <
const HASH_CODE = 35  // #, a Markdown heading's
const SPACE = 32
const HORIZONTAL_TAB = -2  // micromark's codes for a tab and the columns it fills
const VIRTUAL_SPACE = -1
const GT = 62         // >
const PIPE = 124      // |
const SLASH = 47      // /
const SQUOTE = 39     // '
const DQUOTE = 34     // "
const BACKSLASH = 92    // \

// The signs, read from the one table of them (core/tagname-sigil-map.js), which the editor's reading of
// a source reads too (#815): the two cannot differ on what a sign is.
const charCode = (sign) => sign.charCodeAt(0)
const FOOTNOTE = charCode(FOOTNOTE_SIGN)                                   // ^ after a <: `<^ …>`
const SHORTCUT_CHARS = new Set(Object.keys(SHORTCUT_SIGNS).map(charCode))  // ^ and _ before a brace
const OPEN_BRACE = charCode(SHORTCUT_BRACES.open)                          // {
const CLOSE_BRACE = charCode(SHORTCUT_BRACES.close)                        // }

// Registered sigil characters. The finder uses this to distinguish sigil tags
// from named tags. They are the first characters of the sign map's keys (core/tagname-sigil-map.js): a new sign is
// added there.
// NOTE: `-` / `*` are deliberately NOT here. The open list-item markers
// (`<->` / `<*>`, and the named `<li>`) are recognized ONLY at flow (block)
// position by their own tokenizer below — never inline like `<# … #>` /
// `<$ … $>`. That block-scoping is what keeps prose `<-`/`->` (R `x <- y`,
// arrows) safe. See notes/specs/lists.md §"Recognition".
const SIGIL_CHARS = new Set(Object.keys(SIGIL_TO_TAGNAME).map(charCode)) // #, $, `
const HASH = charCode(TAGNAME_TO_SIGIL.section) // # — the heading sign, whose body is prose (#796)

// Void elements: the finder's table of tag forms, in core/tag-forms.js. Passed on for those who read it here.
export { VOID_ELEMENTS }

// Open list-item marker chars for the flow-only `<li>` / `<->` / `<*>` tokenizer.
const ITEM_CHARS = new Set(ITEM_SIGNS.map(charCode)) // - *
const LI_L = 108 // l
const LI_I = 105 // i

/** @param {Code} code */
function isAsciiAlphaCode(code) {
  return code !== null && ((code >= 65 && code <= 90) || (code >= 97 && code <= 122))
}

/**
 * Does `code`, the character after a `<`, begin an Enscribe construct? A letter begins a named tag;
 * with the sigil register on, `#`, `$` or `` ` `` begins a sigil tag and `^` the footnote sigil.
 * The held paragraph uses it for a line that begins with `<` (held-paragraph.js).
 * @param {Code} code
 * @param {boolean} sigils
 */
function opensConstruct(code, sigils) {
  if (isAsciiAlphaCode(code)) return true
  return sigils && code !== null && (SIGIL_CHARS.has(code) || code === FOOTNOTE)
}

/** @param {Code} code */
function isTagNameContinueCode(code) {
  return (
    code !== null &&
    (isAsciiAlphaCode(code) ||
      (code >= 48 && code <= 57) || // 0-9
      code === 95 || // _
      code === 45)   // -
  )
}

/**
 * Micromark syntax extension — boundary finder only.
 *
 * This extension does NOT parse attributes, sigil forms, or content semantics.
 * It identifies where each enscribe construct starts and ends, then emits
 * the full raw source as a single `enscribeTagRaw` token. The Peggy parser
 * (via from-markdown.js) handles all grammar semantics.
 *
 * Tokens emitted per construct:
 *   enscribeTag        (outer container)
 *   enscribeTagRaw     (full source span from `<` to closing `>`)
 *
 * For multi-line flow constructs, `enscribeTagRaw` is split into one chunk
 * per line, with `lineEnding` sibling tokens between chunks. from-markdown.js
 * concatenates the chunks (inserting `\n`) to reconstruct the full source.
 * Single-line constructs produce a single chunk; no behaviour change.
 *
 * Options: `{ sigils = true }`. When `sigils` is false, the SIGIL register is
 * removed from the finder — the `<# #>` / `<$ $>` / `` <` `> `` sigil-tag
 * tokenizers are omitted, and the item-marker container admits only the
 * canonical `<li>` (rejecting the `<->` / `<*>` sigil markers). Canonical named
 * tags, long-form, and the `^{}` / `_{}` shortcuts are unaffected. This is the
 * parser side of the #36 `canonical` strict-mode rung: only the canonical
 * named-tag register interprets; sigils pass through as literal text. The
 * default (`sigils: true`) is the full finder — byte-identical to before.
 *
 * (The historical `dslRegistry` option was removed by the DSL/long-form parser
 * bug fix. Every named tag is long-form-eligible at the parser level; the three
 * forms (pipe / slash / long) are disambiguated by local grammar, not registry.)
 *
 * Option `inlineTags` (#483): the names of the tags that sit in a line of text, which the
 * interpreter derives from the vocabulary (`source_position: inline`) and hands in. Every
 * whole-line flow construct declines such a tag once it has read the tag's name, so a line that
 * holds only one is paragraph text, read by the held paragraph and the text constructs
 * (shorthand-syntax.md, "A tag that sits in a line of text"). The parser knows none of these
 * names; without the set every tag that fills its line is a block.
 *
 * Option `displayDollars` (#1011): Markdown's display, `$$ … $$`, read as the sign `<$$ … $$>` is
 * (`tokenizeDisplayDollars`, below). It belongs to the Markdown register, so the parser's preset turns
 * it on with remark-math and the strict modes leave it out (parser/index.js, enscribeParser).
 *
 * @param {{ sigils?: boolean, inlineTags?: ReadonlySet<string>, displayDollars?: boolean }} [options]
 * @returns {import('micromark-util-types').Extension}
 */
export function enscribeSyntax({ sigils = true, inlineTags = NO_TAGS, displayDollars = false, places = null, reading = { holders: [] } } = {}) {
  // The open list-item markers `<li>` / `<->` / `<*>` are a container (`document`, below), claimed
  // at the start of a line ahead of every flow construct, as Markdown's `-` is (#484).
  const flowConstructs = [
    { tokenize: makeLongFormTokenizer({ multiLine: true, inlineTags }), resolve: resolveLongFormWords, concrete: true },
  ]
  // Sigil tags `<# #>` / `<$ $>` / `` <` `> `` and the `<^ …>` footnote sigil (#416)
  // — admitted only when the sigil register is on. Each whole-line construct is made with the set
  // of tags that sit in a line of text, which it declines (#483).
  if (sigils) flowConstructs.push({ tokenize: makeSigilTagTokenizer({ multiLine: true, inlineTags }), resolve: resolveTagWords, concrete: true })
  if (sigils) flowConstructs.push({ tokenize: makeCaretTagTokenizer({ multiLine: true, inlineTags }), resolve: resolveTagWords, concrete: true })
  flowConstructs.push({ tokenize: makeNamedTagTokenizer({ multiLine: true, inlineTags }), resolve: resolveTagWords, concrete: true })

  // The held paragraph (#562): a paragraph holds its lines while a tag in it is open. At `<` it is
  // tried after the whole-line flow tags above and before Markdown's HTML block, so a line that
  // begins with an Enscribe opener and is not a whole-line block starts a paragraph; under `null`
  // it is tried first for a paragraph whose first line ends inside a tag, and last for every other
  // paragraph (held-paragraph.js).
  const heldParagraph = makeHeldParagraph({
    opensConstruct: (code) => opensConstruct(code, sigils),
    enscribeFlow: [...flowConstructs],
    displayDollars,
  })
  flowConstructs.push(heldParagraph.atTag)

  // Same-line long-form (`<b>bold</b>`) must be tried before the named-tag
  // tokenizer, which would otherwise claim `<b>` as an empty short-form and leave
  // `bold</b>` as literal text. The text-position long-form tokenizer rejects
  // (nok) when no same-line `</tag>` follows, so the empty-short-form fallback is
  // preserved for bare `<b>`.
  const textConstructs = [
    { tokenize: makeLongFormTokenizer({ multiLine: false }), resolve: resolveLongFormWords },
  ]
  if (sigils) textConstructs.push({ tokenize: tokenizeSigilTagText, resolve: resolveTagWords })
  if (sigils) textConstructs.push({ tokenize: tokenizeCaretTagText, resolve: resolveTagWords })
  textConstructs.push({ tokenize: tokenizeNamedTagText, resolve: resolveTagWords })

  // What each place reads (shorthand-syntax.md, "What each place reads"): a tag its place does not recognize, and a
  // closing tag that pairs with no opener, are words, tried before every other construct at their character, and before
  // Markdown's HTML and heading, which the extension's constructs precede.
  const typedFlow = makeTypedTagFlow({ places, reading, paragraph: heldParagraph.anywhere })
  const box = makeLongFormContainer({ inlineTags, places, reading })
  return {
    // A long form over lines is a container of lines, read in the one reading (design-reader-states-1.md, step 1).
    // At a line indented more than the three columns micromark gives every container, what is tried at a `<` is tried
    // after the indentation, where the line is not Markdown's indented code (long-form-container.js, indentedContainer).
    document: { [LT]: [makeItemContainer({ sigils }), box], [HORIZONTAL_TAB]: [indentedContainer], [VIRTUAL_SPACE]: [indentedContainer], [SPACE]: [indentedContainer], null: [recordDocument] },
    flow: { [LT]: [closingLine, typedFlow, ...flowConstructs], [HASH_CODE]: [typedFlow], null: [heldParagraph.firstLineHeld, heldParagraph.anywhere] },
    text: {
      [LT]: [makeTypedTagText({ places, reading, sigils }), ...textConstructs],
      [HASH_CODE]: [makeTypedHeadingText({ places, reading })],
      // `^{}` / `_{}` sup/sub shortcuts stay live in EVERY mode (incl. canonical):
      // they are TeX shortcuts, not part of the sigil register (#36 design call).
      ...Object.fromEntries([...SHORTCUT_CHARS].map((char) => [char, [{ tokenize: tokenizeShortcutTag, resolve: resolveShortcutWords }]])),
      // Markdown's display `$$ … $$` (#1011): tried before remark-math's formula in the line, which keeps `$`.
      // Asked of its place first, as the sign `<$$` is (long-form-container.js, makeTypedDollarsText).
      ...(displayDollars ? { [DOLLAR]: [makeTypedDollarsText({ places, reading }), { tokenize: tokenizeDisplayDollars }] } : {}),
    },
  }
}

// ─── A tag's settings ────────────────────────────────────────────────────────────────

/**
 * A heading sign's settings: the words before its `|` (#796), read as a named tag's settings are (a quoted value
 * is one unit, and so is an escaped `|` or `\`), and settings only if no `<` or `>` stands before the bar
 * outside a quoted value, as none stands in the grammar's `Attributes`: then they are the title's, and the body
 * begins at the sign. `ok` after the `|`. (shorthand-syntax.md, "Closing rules — Short form", says where this
 * and the grammar can part: an apostrophe closed on the same line, in a sign that stands in a line of text.)
 * @type {Tokenizer}
 */
function tokenizeSignSettings(effects, ok, nok) {
  return settings

  /** @param {Code} code */
  function settings(code) {
    if (code === null || code === LT || code === GT) return nok(code)
    if (code === DQUOTE || code === SQUOTE) {
      effects.consume(code)
      return quotedValue(effects, code, settings, nok)
    }
    if (markdownLineEnding(code)) return lineEndingInRaw(effects, code, settings)
    if (code === PIPE) {
      effects.consume(code)
      return ok
    }
    if (code === BACKSLASH) {
      effects.consume(code)
      return afterBackslash
    }
    effects.consume(code)
    return settings
  }

  /** @param {Code} code — the char after a backslash: `\|` and `\\` are one unit, as in a named tag's settings */
  function afterBackslash(code) {
    if (code === PIPE || code === BACKSLASH) {
      effects.consume(code)
      return settings
    }
    return settings(code)
  }
}

const SIGN_SETTINGS = { tokenize: tokenizeSignSettings, partial: true }

// ─── A tag's content: one reading for the finder and the grammar (#482) ──────────
//
// The finder decides where a named tag's pipe content (and the `<^ …>` footnote sigil's
// content, and a heading sign's body, #796) ends; the grammar then reads the same span (`ContentItem`, `ContentChar`,
// `NestedSigil`, `OpaqueSpan` in grammar/enscribe.peggy) and must agree, or
// the tag becomes an error. Both follow one rule (shorthand-syntax.md, "Closing rules — Short
// form"):
//   - `\X` is one unit: X never opens, closes or balances anything;
//   - an opaque span — `$…$`, `$$…$$`, `` `…` ``, ``` ``…`` ``` — is read whole, never across a
//     `>`; a delimiter with no closer before the next `>` is literal. A `^{…}` / `_{…}` shortcut is no
//     construct here, and its braces are characters: both keep it as typed for the prose reading (#799);
//   - a nested math or code sigil (`<$`, `<$$`, `` <` ``, `` <``` ``) is read to its mirrored
//     closer, its content opaque;
//   - the long form of a tag that keeps its words as written (`<code>…</code>`) is read to the first closer of its
//     name, when that closer is on the opener's line (#812, longFormInWords); not where its `<` stands in
//     backticks (in-backticks.js), which make it words about the tag (`` `<code>` ``);
//   - any other `<` followed by a letter, `#`, `^` or `/` opens a nested construct, which a `>`
//     closes.
// A heading sign's body is read by the same rule with the sign's closer (`#>`, `##>`, `###>`) in
// place of the `>`: it ends at that closer at depth 0, and a `>` that closes nothing is a character.
// test/tag-boundaries.test.js holds the two readers to the same extent.

const DOLLAR = 36 // $
const GRAVE = 96  // `

/**
 * A line ending inside a construct's raw span: exit the raw chunk, emit the line ending, and give the
 * state that enters the next line's chunk at that line's first character, then reads it with `next`.
 * The chunk is entered there and not at the line ending (#524): in running text the parser steps over
 * a block quotation's `>` or a list item's indent only once the next line comes, so a chunk entered at
 * the line ending would start before those marks. from-markdown.js takes where each line of a tag's
 * words stands from these chunks (recursive-content-spec.md, "Where a node stands").
 *
 * @param {import('micromark-util-types').Effects} effects
 * @param {Code} code - the line ending
 * @param {State} next - the state that reads the next line
 * @returns {State}
 */
function lineEndingInRaw(effects, code, next) {
  effects.exit('enscribeTagRaw')
  effects.enter('lineEnding')
  effects.consume(code)
  effects.exit('lineEnding')
  return function lineStart(c) {
    effects.enter('enscribeTagRaw')
    return next(c)
  }
}

/**
 * An opaque span of `count` delimiters `marker` (`$`, `$$`, `` ` ``, ``` `` ```): the run, then
 * anything but a `>`, then the first run of the same length — the grammar's `OpaqueSpan`.
 * @param {number} marker
 * @param {number} count
 * @returns {import('micromark-util-types').Construct}
 */
function opaqueSpan(marker, count) {
  return { tokenize: tokenizeOpaqueSpan, partial: true }

  /** @type {Tokenizer} */
  function tokenizeOpaqueSpan(effects, ok, nok) {
    let opened = 0
    return open

    /** @param {Code} code */
    function open(code) {
      if (code !== marker) return nok(code)
      effects.consume(code)
      opened++
      return opened === count ? inside : open
    }

    /** @param {Code} code */
    function inside(code) {
      if (code === null || code === GT) return nok(code)
      if (markdownLineEnding(code)) return lineEndingInRaw(effects, code, inside)
      if (code === marker) return effects.attempt({ tokenize: closingRun, partial: true }, ok, insideChar)(code)
      effects.consume(code)
      return inside
    }

    /** @param {Code} code */
    function insideChar(code) {
      effects.consume(code)
      return inside
    }

    /** @type {Tokenizer} */
    function closingRun(closeEffects, closeOk, closeNok) {
      let closed = 0
      return run

      /** @param {Code} code */
      function run(code) {
        if (code !== marker) return closeNok(code)
        closeEffects.consume(code)
        closed++
        return closed === count ? closeOk : run
      }
    }
  }
}

const SPAN_DOLLAR_2 = opaqueSpan(DOLLAR, 2)
const SPAN_DOLLAR_1 = opaqueSpan(DOLLAR, 1)
const SPAN_GRAVE_2 = opaqueSpan(GRAVE, 2)
const SPAN_GRAVE_1 = opaqueSpan(GRAVE, 1)

/**
 * After a `<` in content: a nested math or code sigil of exactly `count` markers, read to its
 * mirrored closer (the same run, then `>`). The finder tries them in the grammar's `NestedSigil`
 * order — `<$$` then `<$`, ``` <``` ``` then `` <` `` — so that when the longer closer is missing
 * it falls back as the grammar does (`<$$ a $>` is a `<$` sigil whose body starts with `$`).
 * @param {number} marker
 * @param {number} count
 * @returns {import('micromark-util-types').Construct}
 */
function nestedSigil(marker, count) {
  return { tokenize: tokenizeNestedSigil, partial: true }

  /** @type {Tokenizer} */
  function tokenizeNestedSigil(effects, ok, nok) {
    let opened = 0
    return open

    /** @param {Code} code */
    function open(code) {
      if (code !== marker) return nok(code)
      effects.consume(code)
      opened++
      return opened === count ? body : open
    }

    /** @param {Code} code */
    function body(code) {
      if (code === null) return nok(code)
      if (markdownLineEnding(code)) return lineEndingInRaw(effects, code, body)
      if (code === marker) return effects.attempt({ tokenize: mirroredCloser, partial: true }, ok, bodyChar)(code)
      effects.consume(code)
      return body
    }

    /** @param {Code} code */
    function bodyChar(code) {
      effects.consume(code)
      return body
    }

    /** @type {Tokenizer} */
    function mirroredCloser(closeEffects, closeOk, closeNok) {
      let closed = 0
      return run

      /** @param {Code} code */
      function run(code) {
        if (code === marker && closed < count) {
          closeEffects.consume(code)
          closed++
          return run
        }
        if (closed === count && code === GT) {
          closeEffects.consume(code)
          return closeOk
        }
        return closeNok(code)
      }
    }
  }
}

const NESTED_DOLLAR_2 = nestedSigil(DOLLAR, 2)
const NESTED_DOLLAR_1 = nestedSigil(DOLLAR, 1)
const NESTED_GRAVE_3 = nestedSigil(GRAVE, 3)
const NESTED_GRAVE_1 = nestedSigil(GRAVE, 1)

/**
 * After a `<` in a tag's words, at a letter: the long form of a tag that keeps its words as written, read to the first
 * closer of its name as one unit, as a nested sign is (#812; shorthand-syntax.md, "Closing rules — Short form"). The
 * tags are those whose words are code, mathematics, data or another language (`keepsWordsAsWritten`, the registry's
 * statement). Not where the `<` stands in backticks: `inBackticks` says so, by `standsInBackticks` over the tag's text
 * before the `<`, which the grammar counts the same. The opener is read as a long form's opener is (`scanOpenAttrs` in
 * makeLongFormTokenizer): a quoted value is one unit, and so is `\\`; a `|` makes it no long form, escaped or not (in a
 * table's cell the grammar is given `\|` as `|`), and so does a `/` before the `>` with only spaces or tabs between.
 * The content runs to the first `</name>`, on the opener's line: a line ending, or the end of the input, before it
 * makes it no long form, so the reading never looks past its line. Anything else steps back, and the `<` opens a
 * nested construct (`nestedConstruct`). The grammar reads the same (`NestedLongForm`).
 *
 * The same reading serves a long form's words in a line (makeLongFormTokenizer, `sameLineContent`): `accepts` names the
 * tag whose opener counts there, and `opensOnly` stops after its opener (shorthand-syntax.md, "Nested same-name tags").
 *
 * @param {() => boolean} inBackticks - whether the `<` before the letter stands in backticks
 * @param {{ accepts?: (name: string) => boolean, opensOnly?: boolean }} [which] - the names read (by default the tags
 *   whose words are kept as written), and whether the construct is the opener alone
 * @returns {import('micromark-util-types').Construct}
 */
function longFormInWords(inBackticks, { accepts = keepsWordsAsWritten, opensOnly = false } = {}) {
  return { tokenize: tokenizeLongFormInWords, partial: true }

  /** @type {Tokenizer} */
  function tokenizeLongFormInWords(effects, ok, nok) {
    /** @type {number[]} */ const name = []
    let prevWasSlash = false
    return readName

    /** @param {Code} code */
    function readName(code) {
      if (code !== null && (name.length === 0 ? isAsciiAlphaCode(code) : isTagNameContinueCode(code))) {
        name.push(code)
        effects.consume(code)
        return readName
      }
      return name.length > 0 && accepts(String.fromCharCode(...name)) && !inBackticks() ? opener(code) : nok(code)
    }

    /** @param {Code} code — in the opener's settings */
    function opener(code) {
      if (code === null || markdownLineEnding(code) || code === PIPE) return nok(code)
      if (code === GT) {
        if (prevWasSlash) return nok(code)
        effects.consume(code)
        return opensOnly ? ok : content
      }
      if (code === DQUOTE || code === SQUOTE) {
        effects.consume(code)
        prevWasSlash = false
        return quotedValue(effects, code, opener, nok)
      }
      if (code === BACKSLASH) {
        effects.consume(code)
        prevWasSlash = false
        return afterBackslash
      }
      effects.consume(code)
      if (code === SLASH) prevWasSlash = true
      else if (!markdownSpace(code)) prevWasSlash = false
      return opener
    }

    /** @param {Code} code — the char after a backslash in the opener's settings: `\\` is one unit, `\|` no long form */
    function afterBackslash(code) {
      if (code === BACKSLASH) {
        effects.consume(code)
        return opener
      }
      return opener(code)
    }

    /** @param {Code} code — the tag's content, up to its closer on this line */
    function content(code) {
      if (code === null || markdownLineEnding(code)) return nok(code)
      if (code === LT) return effects.attempt({ tokenize: closer, partial: true }, ok, contentChar)(code)
      effects.consume(code)
      return content
    }

    /** @param {Code} code */
    function contentChar(code) {
      effects.consume(code)
      return content
    }

    /** @type {Tokenizer} — `</name>`, the name exactly */
    function closer(closeEffects, closeOk, closeNok) {
      let at = 0
      return lt

      /** @param {Code} code */
      function lt(code) {
        if (code !== LT) return closeNok(code)
        closeEffects.consume(code)
        return slash
      }

      /** @param {Code} code */
      function slash(code) {
        if (code !== SLASH) return closeNok(code)
        closeEffects.consume(code)
        return nameChar
      }

      /** @param {Code} code */
      function nameChar(code) {
        if (at < name.length) {
          if (code !== name[at]) return closeNok(code)
          closeEffects.consume(code)
          at++
          return nameChar
        }
        if (code !== GT) return closeNok(code)
        closeEffects.consume(code)
        return closeOk
      }
    }
  }
}

/**
 * The content state of a named tag's pipe form, of the footnote sigil, and of a heading sign's body,
 * by the one rule above. Depth counts the nested constructs open. A `^{` / `_{` shortcut is no construct here: its
 * braces are characters, as the grammar keeps the shortcut as typed for the prose reading to read (#799).
 *
 * @param {Effects} effects
 * @param {{ close: State, eof: State, closer?: { marker: number, construct: import('micromark-util-types').Construct }, context: import('micromark-util-types').TokenizeContext, start: () => import('micromark-util-types').Point }} hooks
 *   close: entered after the tag's closer has been consumed;
 *   eof: at the end of the input inside the content.
 *   context, start: the tokenizer and where its tag's `<` stands, so the tag's text before a `<` in its words can be
 *   read for the count of backticks (#812, in-backticks.js), as the grammar reads the tag's own text.
 *   closer: a heading sign's own closer (#796), tried at depth 0 at its `marker`; then a `>` at
 *   depth 0 is a character, not the closer. Without it the closer is a `>` at depth 0.
 *   ends: given where the words end, at the closer (at a sign's closer, each time it is tried).
 *   A line ending is content, in every position.
 * @returns {State}
 */
function tagContent(effects, { close, eof, closer, context, start, block, ends }) {
  let depth = 0
  /** @type {import('micromark-util-types').Point} */ let ltAt
  // The tag's text from its own `<` to the `<` just read (#812): asked only once a tag that keeps its words as written
  // has been named, so a tag's words are not read again for every tag in them.
  const LONG_FORM = longFormInWords(() => standsInBackticks(context.sliceSerialize({ start: start(), end: ltAt }).slice(0, -1)))
  return content

  /** @param {Code} code */
  function content(code) {
    if (code === null) return eof(code)
    // At block position, a line that a container around the tag does not go on to ends the tag there, as it ends
    // Markdown's fenced code: a tag left open in a box ends with the box (long-form-container.js, nonLazyLine). In a
    // line, Markdown's lazy line is a line of the paragraph the tag stands in.
    if (markdownLineEnding(code)) {
      if (!block) return lineEndingInRaw(effects, code, content)
      return effects.check(nonLazyLine, (c) => lineEndingInRaw(effects, c, content), eof)(code)
    }
    if (code === BACKSLASH) {
      effects.consume(code)
      return escaped
    }
    if (code === DOLLAR || code === GRAVE) {
      const [two, one] = code === DOLLAR ? [SPAN_DOLLAR_2, SPAN_DOLLAR_1] : [SPAN_GRAVE_2, SPAN_GRAVE_1]
      return effects.attempt(two, content, effects.attempt(one, content, literal))(code)
    }
    if (closer && depth === 0 && code === closer.marker) {
      ends?.(context.now())
      return effects.attempt(closer.construct, close, literal)(code)
    }
    if (code === GT) {
      // Where the words end, if this `>` closes the tag (words-as-content.js reads them up to there).
      if (depth === 0 && !closer) ends?.(context.now())
      effects.consume(code)
      if (depth === 0) return closer ? content : close
      depth--
      return content
    }
    if (code === LT) {
      effects.consume(code)
      return afterLt
    }
    effects.consume(code)
    return content
  }

  /** @param {Code} code */
  function literal(code) {
    effects.consume(code)
    return content
  }

  /** @param {Code} code — the char after a backslash: one unit with it */
  function escaped(code) {
    if (code === null || markdownLineEnding(code)) return content(code)
    effects.consume(code)
    return content
  }

  /** @param {Code} code — the char after a `<` in content */
  function afterLt(code) {
    if (isAsciiAlphaCode(code)) {
      ltAt = context.now()
      return effects.attempt(LONG_FORM, content, nestedConstruct)(code)
    }
    if (code === DOLLAR) return effects.attempt(NESTED_DOLLAR_2, content, effects.attempt(NESTED_DOLLAR_1, content, nestedConstruct))(code)
    if (code === GRAVE) return effects.attempt(NESTED_GRAVE_3, content, effects.attempt(NESTED_GRAVE_1, content, nestedConstruct))(code)
    if (
      isAsciiAlphaCode(code) ||
      (code !== null && SIGIL_CHARS.has(code)) ||
      code === FOOTNOTE ||   // a nested `<^ …>` footnote sigil (#416) balances like any tag
      code === SLASH
    ) {
      return nestedConstruct(code)
    }
    return content(code)
  }

  /**
   * A nested construct opens: the char after its `<` is part of its opener, as in the grammar's
   * `"<" [a-zA-Z#$`/^] ContentChar* ">"` (so a `$` or backtick here, when no mirrored closer
   * followed, is not read again as the start of a span).
   * @param {Code} code
   */
  function nestedConstruct(code) {
    effects.consume(code)
    depth++
    return content
  }
}

// ─── Marks on a tag's own token (#562) ────────────────────────────────────────
//
// A tag's content has begun once its opener is read: after `|` for a named tag, after the sigil
// run for a sigil tag, after `<^` for the footnote sigil. From there the finder is committed: the
// tag ends at its closer or at the end of its input, never by declining. Two marks on the tag's
// own token (a micromark token is an object; micromark's own `_tokenizer` and
// `_isInFirstContentOfListItem` are such fields):
//   _enscribeContent, _enscribeContentStart — the content has begun, and where. A tag is open from its `<` (its token
//     entered and not ended); before its content begins it is in its settings, which a blank line ends
//     (held-paragraph.js, `stateOf`; #1152).
//   _enscribeUnclosed — the input ended before the closer, in the content or in the settings (`settingsLeftOpen`).
//     from-markdown.js makes the error without the grammar, and keeps the content for the always-render recovery.
//   _enscribeKept — the tag's words are kept as written (code, mathematics, data: `keepsWordsAsWritten`), so nothing
//     in them is a tag: a box's closing line inside such a tag, open at the start of a block, is its words
//     (long-form-container.js, `flowOpen`; #984). Set on a sign, on Markdown's `$$`, on a tag over lines at the start of
//     a block, and on a long form.

/**
 * @param {import('micromark-util-types').TokenizeContext} context
 * @param {any} tagToken
 */
function contentBegins(context, tagToken) {
  tagToken._enscribeContent = true
  tagToken._enscribeContentStart = context.now()
}

// ─── Shared sigil-tag helpers ─────────────────────────────────────────────────

/**
 * Builds a sigil-tag tokenizer.
 *
 * @param {{ multiLine: boolean, inlineTags?: ReadonlySet<string> }} opts
 *   multiLine: true in flow position, where only spaces may follow the closer on its line
 *              (`endAtCloser`); false in text position. In both, a line ending extends the scan
 *              (in text position the paragraph holds its lines while the tag is open: #562,
 *              parser/held-paragraph.js), and a tag whose input ends before its closer is marked
 *              unclosed (`_enscribeUnclosed`).
 *   inlineTags: in flow position, the sigil is declined when the tag it spells (the
 *              tagname↔sigil map's name for it) sits in a line of text (#483).
 * @returns {Tokenizer}
 */
function makeSigilTagTokenizer({ multiLine, inlineTags = NO_TAGS }) {
  return function tokenizeSigilTag(effects, ok, nok) {
    const self = this
    let sigilChar
    let sigilCount = 0
    /** @type {any} */ let tagToken

    return start

    /** @param {Code} code */
    function start(code) {
      if (code !== LT) return nok(code)
      tagToken = effects.enter('enscribeTag')
      effects.enter('enscribeTagRaw')
      effects.consume(code)
      return afterLt
    }

    /** @param {Code} code */
    function afterLt(code) {
      if (code !== null && SIGIL_CHARS.has(code)) {
        sigilChar = code
        return countSigils(code)
      }
      return nok(code)
    }

    /** @param {Code} code */
    function countSigils(code) {
      if (code === sigilChar) {
        effects.consume(code)
        sigilCount++
        return countSigils
      }
      // A sigil whose tag sits in a line of text is never a whole-line block (#483).
      if (multiLine && inlineTags.has(sigilTagname(sigilChar, sigilCount))) return nok(code)
      contentBegins(self, tagToken)
      tagToken._enscribeKept = keepsWordsAsWritten(sigilTagname(sigilChar, sigilCount) ?? '')
      // A heading sign's body is prose, read by the named-tag content rule up to the sign's own
      // closer (#796); a math or code sign's body is opaque, read to its closer (`body`).
      if (sigilChar === HASH) {
        tagToken._enscribeName = sigilTagname(sigilChar, sigilCount)
        const title = tagContent(effects, {
          close: afterClose,
          eof: unclosed,
          closer: { marker: sigilChar, construct: { tokenize: tokenizeClose, partial: true } },
          context: self,
          block: multiLine,
          start: () => tagToken.start,
          ends: (at) => { tagToken._enscribeWordsEnd = at },
        })
        // Where its words begin (words-as-content.js): after the sign's settings, where they are, else at the sign.
        const words = (c) => {
          tagToken._enscribeWordsStart = self.now()
          return title(c)
        }
        // The body begins after the sign's settings when the words before a `|` read as settings, else at the sign.
        return effects.attempt(SIGN_SETTINGS, words, words)(code)
      }
      return body(code)
    }

    /** @param {Code} code */
    function body(code) {
      if (code === null) return unclosed(code)
      // Both positions: emit a lineEnding sibling and go on (lineEndingInRaw). Required by micromark for
      // flow constructs; also the correct pattern for text constructs (same as codeText): consuming a
      // line ending directly hangs the text tokenizer.
      if (markdownLineEnding(code)) return lineEndingInRaw(effects, code, body)
      if (code === sigilChar) {
        return effects.attempt(
          { tokenize: tokenizeClose, partial: true },
          afterClose,
          failedClose,
        )(code)
      }
      effects.consume(code)
      return body
    }

    /** @param {Code} code — EOF without closer: from-markdown.js makes the error (#562: without the grammar). */
    function unclosed(code) {
      tagToken._enscribeUnclosed = true
      effects.exit('enscribeTagRaw')
      effects.exit('enscribeTag')
      return ok(code)
    }

    /** @param {Code} code */
    function failedClose(code) {
      effects.consume(code)
      return body
    }

    /** @param {Code} code — char immediately after the closing `>` */
    function afterClose(code) {
      // The close rule (endAtCloser): in flow position, text after the closer rejects so the
      // paragraph forms and the text-position tokenizer claims the tag inline (Issue 2);
      // trailing whitespace is tolerated (PG-11) and is not part of the tag (#482, U4).
      return endAtCloser(effects, code, multiLine, exitTag, ok, nok)
    }

    function exitTag() {
      effects.exit('enscribeTagRaw')
      effects.exit('enscribeTag')
    }

    /** @type {Tokenizer} */
    function tokenizeClose(effects, ok, nok) {
      let closeCount = 0

      return startClose

      /** @param {Code} code */
      function startClose(code) {
        if (code !== sigilChar) return nok(code)
        return consumeCloseSigil(code)
      }

      /** @param {Code} code */
      function consumeCloseSigil(code) {
        if (code === sigilChar && closeCount < sigilCount) {
          effects.consume(code)
          closeCount++
          return closeCount === sigilCount ? checkGt : consumeCloseSigil
        }
        return nok(code)
      }

      /** @param {Code} code */
      function checkGt(code) {
        if (code === GT) {
          effects.consume(code)
          return ok(code)
        }
        return nok(code)
      }
    }
  }
}

/**
 * Text-position sigil-tag tokenizer: crosses soft line breaks in a paragraph.
 * @type {Tokenizer}
 */
const tokenizeSigilTagText = makeSigilTagTokenizer({ multiLine: false })

// ─── Markdown's display, `$$ … $$` (#1011) ──────────────────────────────────────────────────

/**
 * Markdown's display, `$$ … $$`: the sign `<$$ … $$>` written Markdown's way, read as the sign is
 * (shorthand-syntax.md, "A tag that sits in a line of text"; idioms.md, "When enscribe supersedes the
 * lexer"). A run of exactly two `$`, with no `$` before it, opens it; the same tokens as the sign's,
 * with its content begun at once, so the held paragraph holds its lines; its words, opaque, run to the
 * next run of exactly two `$`, a line ending crossed as in the sign; with none, it is unclosed at the
 * end of its input (from-markdown.js makes the error). Two marks on its token: `_enscribeDollars`, read
 * by from-markdown.js, and `_enscribeEndsAtBlankLine`, read by the held paragraph: its closer is its
 * opener, so a blank line ends it. A single `$` and a run of three or more are remark-math's.
 * @type {Tokenizer}
 */
function tokenizeDisplayDollars(effects, ok, nok) {
  const self = this
  /** @type {any} */ let tagToken
  let run = 0

  return start

  /** @param {Code} code */
  function start(code) {
    if (code !== DOLLAR || self.previous === DOLLAR) return nok(code)
    return effects.check({ tokenize: tokenizeTwoDollars, partial: true }, open, nok)(code)
  }

  /** @param {Code} code */
  function open(code) {
    tagToken = effects.enter('enscribeTag')
    tagToken._enscribeDollars = true
    tagToken._enscribeEndsAtBlankLine = true
    tagToken._enscribeKept = keepsWordsAsWritten(sigilTagname(DOLLAR, 2) ?? '')
    effects.enter('enscribeTagRaw')
    effects.consume(code)
    return second
  }

  /** @param {Code} code */
  function second(code) {
    effects.consume(code)
    contentBegins(self, tagToken)
    return body
  }

  /** @param {Code} code */
  function body(code) {
    if (code === null) {
      tagToken._enscribeUnclosed = true
      return close(code)
    }
    if (markdownLineEnding(code)) return lineEndingInRaw(effects, code, body)
    if (code === DOLLAR) {
      run = 0
      return dollars(code)
    }
    effects.consume(code)
    return body
  }

  /** A run of `$` in the words: two close the formula; any other run is its words. @param {Code} code */
  function dollars(code) {
    if (code === DOLLAR) {
      effects.consume(code)
      run++
      return dollars
    }
    return run === 2 ? close(code) : body(code)
  }

  /** @param {Code} code */
  function close(code) {
    effects.exit('enscribeTagRaw')
    effects.exit('enscribeTag')
    return ok(code)
  }
}

/** Exactly two `$`, not a third. @type {Tokenizer} */
function tokenizeTwoDollars(effects, ok, nok) {
  let count = 0
  return dollar

  /** @param {Code} code */
  function dollar(code) {
    if (code === DOLLAR) {
      if (count === 2) return nok(code)
      effects.consume(code)
      count++
      return dollar
    }
    return count === 2 ? ok(code) : nok(code)
  }
}

// ─── Shared named-tag helpers ─────────────────────────────────────────────────

/**
 * Builds a named-tag tokenizer.
 *
 * @param {{ multiLine: boolean, inlineTags?: ReadonlySet<string> }} opts
 *   multiLine: flow (block) position. Line endings in the attribute section and in the content
 *     are crossed in both positions; the position decides only what may follow the closer
 *     (endAtCloser).
 *   inlineTags: in flow position, a tag whose name is in it is declined once the name is read: it
 *     sits in a line of text, so a line holding only it is paragraph text (#483).
 * @returns {Tokenizer}
 */
function makeNamedTagTokenizer({ multiLine, inlineTags = NO_TAGS }) {
  return function tokenizeNamedTag(effects, ok, nok) {
    const self = this
    /** @type {any} */ let tagToken
    const content = tagContent(effects, { close: afterGt, eof: atEof, context: self, start: () => tagToken.start, block: multiLine, ends: (at) => { tagToken._enscribeWordsEnd = at } })
    /** @type {number[]} */ const nameCodes = []

    return start

    /** @param {Code} code */
    function start(code) {
      if (code !== LT) return nok(code)
      tagToken = effects.enter('enscribeTag')
      effects.enter('enscribeTagRaw')
      effects.consume(code)
      return afterLt
    }

    /** @param {Code} code */
    function afterLt(code) {
      if (isAsciiAlphaCode(code)) return consumeTagName(code)
      return nok(code)
    }

    /** @param {Code} code */
    function consumeTagName(code) {
      if (isTagNameContinueCode(code)) {
        nameCodes.push(code)
        effects.consume(code)
        return consumeTagName
      }
      const name = String.fromCharCode(...nameCodes)
      // A tag that sits in a line of text is never a whole-line block (#483). The name is compared as
      // written: the vocabulary's names are lowercase, and the interpreter knows `<B>` as no tag.
      if (multiLine && inlineTags.has(name)) return nok(code)
      if (multiLine) tagToken._enscribeKept = keepsWordsAsWritten(name)
      // Whose words these are: words-as-content.js reads a tag's words in the one reading when they are prose.
      tagToken._enscribeName = name
      return attrSection(code)
    }

    /** @param {Code} code */
    function attrSection(code) {
      // An opener's settings run on to its `>`, over lines, as its text does (#1152; reply 104 to session 41). A blank line
      // ends them: an author does not mean one inside them. In a line the paragraph ends there (held-paragraph.js), so the
      // text the finder reads ends; an opener whose settings reach that end is left open (`settingsLeftOpen`). At the
      // start of a block the finder declines at a blank line and at the end, and the paragraph's reading does the same.
      if (code === null) return multiLine ? nok(code) : settingsLeftOpen(code)
      // Both positions: emit a lineEnding sibling and go on (see makeSigilTagTokenizer's body()). At block position the
      // settings' lines are those the containers around the tag go on to, as its words' are (tagContent, nonLazyLine): a
      // box's closing line is not a line of a tag opened in it (shorthand-syntax.md, "What is read is kept").
      if (markdownLineEnding(code) && multiLine) {
        return effects.check(nonLazyLine, (c) => effects.check(nextLineBlank, nok, (d) => lineEndingInRaw(effects, d, attrSection))(c), nok)(code)
      }
      if (markdownLineEnding(code)) return lineEndingInRaw(effects, code, attrSection)
      if (code === GT) {
        effects.consume(code)
        return afterGt
      }
      if (code === PIPE) {
        effects.consume(code)
        contentBegins(self, tagToken)
        return content
      }
      if (code === BACKSLASH) {
        // An escaped pipe is one unit of an argument word, never the separator (#482, U8); the
        // grammar's `Identifier` reads it the same way.
        effects.consume(code)
        return afterAttrBackslash
      }
      if (code === DQUOTE || code === SQUOTE) {
        effects.consume(code)
        return quotedValue(effects, code, attrSection, nok)
      }
      effects.consume(code)
      return attrSection
    }

    /** @param {Code} code — the char after a backslash in the arguments region */
    function afterAttrBackslash(code) {
      // `\|` (an escaped pipe) and `\\` (an escaped backslash) are one unit, as in `Identifier`.
      if (code === PIPE || code === BACKSLASH) {
        effects.consume(code)
        return attrSection
      }
      return attrSection(code)
    }

    /** @param {Code} code — EOF without a closer: from-markdown.js makes the error (#562: without the grammar) */
    function atEof(code) {
      tagToken._enscribeUnclosed = true
      exitTag()
      return ok(code)
    }

    /**
     * The end of the text in the settings, before the opener's `>`: the paragraph ended, at a blank line or at the end of
     * what holds it. The opener is left open, and a blank line ended it, so the recovery reads the paragraph's lines
     * again from its top-level block, with the opener marked (from-markdown.js; recover-unclosed-tags.js,
     * `readAgainFromBlock`; shorthand-syntax.md, "An opener whose closer never comes").
     * @param {Code} code
     */
    function settingsLeftOpen(code) {
      tagToken._enscribeEndsAtBlankLine = true
      return atEof(code)
    }

    /** @param {Code} code — char immediately after the closing `>` */
    function afterGt(code) {
      // The close rule (endAtCloser), as for the sigil tokenizer above.
      return endAtCloser(effects, code, multiLine, exitTag, ok, nok)
    }

    function exitTag() {
      effects.exit('enscribeTagRaw')
      effects.exit('enscribeTag')
    }
  }
}

// ─── Caret (footnote) sigil-tag tokenizer ─────────────────────────────────────

/**
 * Builds the `<^ … >` footnote-sigil tokenizer (#416). The `^` sigil opens like a
 * named tag but the whole span after `<^` up to the closing `>` is content — no
 * attr section, no `|` (content-only in v1). It shares the named tag's `>`-close /
 * depth-aware content model exactly (a nested `<…>` balances; a `>` at depth 0
 * closes), which is what lets the parse-time desugar `<^ X>` → `<note | X>`
 * (from-markdown.js) parse content byte-identically to the longhand `<note>`.
 *
 * Registered ONLY when the sigil register is on (like `<# … #>`): in `canonical`
 * strict mode it rejects and `<^ …>` passes through as literal text, flagged.
 *
 * @param {{ multiLine: boolean, inlineTags?: ReadonlySet<string> }} opts — multiLine: flow (block)
 *   position. Line endings in the content are crossed in both positions (#562); the position
 *   decides only what may follow the closer (endAtCloser). inlineTags: in flow position the sigil is
 *   declined when the tag it means (FOOTNOTE_SIGIL_TAGNAME, the desugar's own statement) sits in a
 *   line of text (#483).
 * @returns {Tokenizer}
 */
function makeCaretTagTokenizer({ multiLine, inlineTags = NO_TAGS }) {
  return function tokenizeCaretTag(effects, ok, nok) {
    const self = this
    /** @type {any} */ let tagToken
    // The named tag's content rule (tagContent), the same in every position (#562): a line
    // ending is content, as it is for `<note | …>`.
    const content = tagContent(effects, { close: afterGt, eof: atEof, context: self, start: () => tagToken.start, block: multiLine, ends: (at) => { tagToken._enscribeWordsEnd = at } })

    return start

    /** @param {Code} code */
    function start(code) {
      if (code !== LT) return nok(code)
      tagToken = effects.enter('enscribeTag')
      // A note's words (words-as-content.js).
      tagToken._enscribeName = FOOTNOTE_SIGIL_TAGNAME
      effects.enter('enscribeTagRaw')
      effects.consume(code) // <
      return afterLt
    }

    /** @param {Code} code — char after `<` */
    function afterLt(code) {
      if (code !== FOOTNOTE) return nok(code)
      // The footnote sigil means a note, which may sit in a line of text: then never a whole-line
      // block (#483).
      if (multiLine && inlineTags.has(FOOTNOTE_SIGIL_TAGNAME)) return nok(code)
      effects.consume(code) // ^
      contentBegins(self, tagToken)
      return content
    }

    /** @param {Code} code — EOF without a closer: from-markdown.js makes the error (#562: without the grammar) */
    function atEof(code) {
      tagToken._enscribeUnclosed = true
      exitTag()
      return ok(code)
    }

    /** @param {Code} code — char immediately after the closing `>` */
    function afterGt(code) {
      return endAtCloser(effects, code, multiLine, exitTag, ok, nok)
    }

    function exitTag() {
      effects.exit('enscribeTagRaw')
      effects.exit('enscribeTag')
    }
  }
}

const tokenizeCaretTagText = makeCaretTagTokenizer({ multiLine: false })

// ─── List item marker: a container (#484) ────────────────────────────────────

/**
 * The open list-item markers `<li>`, `<->`, `<*>`, read as a micromark container, as Markdown's `-`
 * is (notes/specs/lists.md, "Item content"). The marker is only the marker: the container claims
 * the marker and the spaces or tabs after it, and the rest of the line goes to flow, read as that
 * line would be on its own. So the item's first paragraph is a paragraph like any other (a held
 * paragraph, #562), and a quote, a code fence or a `-` item may begin right after the marker.
 *
 * Where an item ends (lists.md, "Where an item ends"): a line that begins with a marker starts the
 * next item — a tag still open in the item's paragraph is unclosed there, as in a Markdown list
 * item — unless a block begun in the item still owns its lines (a code fence, an HTML block, a
 * nested `<list>`, a tag that begins its own line). The continuation asks `blockStillOpen`.
 *
 * Registered only under `document`, so a marker begins a line (after at most three spaces, as
 * any container) and prose `<-` / `->` is never claimed. from-markdown flattens the container
 * back to the shape the list stage reads: an empty marker node, then the item's blocks as its
 * siblings.
 *
 * `sigils` (default true): when false, only the canonical `<li>` is a marker (the #36 `canonical`
 * rung); `<->` / `<*>` are text.
 *
 * @param {{ sigils?: boolean }} opts
 * @returns {import('micromark-util-types').Construct}
 */
function makeItemContainer({ sigils = true } = {}) {
  /** The marker and the spaces or tabs after it, as the token `enscribeItemPrefix`. */
  const marker = { tokenize: tokenizeMarker, partial: true }
  return {
    name: 'enscribeItem',
    tokenize: tokenizeItemStart,
    continuation: { tokenize: tokenizeItemContinuation },
    exit: exitItem,
  }

  /** @type {Tokenizer} */
  function tokenizeItemStart(effects, ok, nok) {
    const self = this
    return start
    /** @param {Code} code */
    function start(code) {
      if (code !== LT) return nok(code)
      const at = self.now().offset
      self.containerState.enscribeItemAt = at
      effects.enter('enscribeItem', { _container: true })
      return effects.attempt(marker, opened, nok)(code)
      /** @param {Code} code */
      function opened(code) {
        // The reader's states count it as a holder while it is open (long-form-container.js, itemsOf). micromark tries a
        // container once to look ahead and once to read it: one entry per place.
        const items = itemsOf(self.parser)
        const item = { at, end: null }
        const same = items.findIndex((i) => i.at === at)
        if (same >= 0) items.splice(same, 1, item)
        else items.push(item)
        self.containerState.enscribeItem = item
        return ok(code)
      }
    }
  }

  /** @type {Tokenizer} */
  function tokenizeMarker(effects, ok, nok) {
    return start
    /** @param {Code} code */
    function start(code) {
      if (code !== LT) return nok(code)
      effects.enter('enscribeItemPrefix')
      effects.consume(code) // <
      return afterLt
    }
    /** @param {Code} code — the character after `<` */
    function afterLt(code) {
      if (sigils && ITEM_CHARS.has(code)) { effects.consume(code); return expectGt }
      if (code === LI_L) { effects.consume(code); return afterL }
      return nok(code)
    }
    /** @param {Code} code — the character after `<l` */
    function afterL(code) {
      if (code === LI_I) { effects.consume(code); return expectGt }
      return nok(code) // `<list>` and every other tag
    }
    /** @param {Code} code */
    function expectGt(code) {
      if (code !== GT) return nok(code)
      effects.consume(code)
      return afterGt
    }
    /** @param {Code} code — the spaces or tabs after the marker are the marker's */
    function afterGt(code) {
      if (markdownSpace(code)) { effects.consume(code); return afterGt }
      effects.exit('enscribeItemPrefix')
      return ok(code)
    }
  }

  /**
   * Every line continues the item, except a line that begins with a marker where no block begun in
   * the item still owns its lines: there the item ends, and the document starts the next one with
   * the same construct. The marker is asked for with the indent micromark's document allows before
   * a container (its `tokenizeContainer`), so the two agree on which lines begin with one.
   * @type {Tokenizer}
   */
  function tokenizeItemContinuation(effects, ok, nok) {
    const self = this
    const indent = indentedCodeOn(self) ? 4 : undefined
    const markerAhead = {
      tokenize: (e, onMarker, noMarker) => factorySpace(e, e.attempt(marker, onMarker, noMarker), 'linePrefix', indent),
      partial: true,
    }
    return effects.check(markerAhead, atMarker, ok)
    /** @param {Code} code */
    function atMarker(code) {
      // A long form opened in the item, read as a container, still owns its lines while it is open.
      const at = self.containerState.enscribeItemAt ?? Infinity
      if ((self.parser._enscribeContainers ?? []).some((box) => box.at > at && box.end === null && !box.closedAt)) return ok(code)
      return blockStillOpen(self) ? ok(code) : nok(code)
    }
  }

  function exitItem(effects) {
    const item = this.containerState.enscribeItem
    if (item) {
      item.end = this.now().offset
      this.parser._enscribeSpans = undefined
    }
    effects.exit('enscribeItem')
  }
}

/**
 * Does a block begun in the current item still own its lines? True when the document's child flow
 * is inside a `concrete` construct (a code fence, an HTML block, Enscribe's whole-line tags, a
 * `<list>`) that is not a paragraph held open by a tag: the item ends a paragraph, held or not, as
 * every container does (lists.md, "Where an item ends"; held-paragraph.js marks its constructs).
 *
 * A read of micromark's internal state (#484). micromark's document asks the same question
 * of the same object at the same moment, to keep a new container out of concrete content
 * (`checkNewContainers` in micromark/lib/initialize/document.js), but not when a container's
 * continuation runs, which is where an item needs the answer. The read relies on three fields:
 *   1. the document's `events` hold a `chunkFlow` token for each line it hands to its child flow;
 *   2. that token's `_tokenizer` is the child flow (declared, marked internal, in micromark's types);
 *   3. the child flow's `currentConstruct`, with its `concrete` flag (public in those types).
 * The first two are read by `lastFlow` (long-form-container.js), which the place of indented code in a box reads too.
 * Measured against micromark 4.0.2 (through remark-parse 11 and mdast-util-from-markdown 2.0.3),
 * the copy the Node parser and the browser bundle both run. If any of the three is missing it
 * throws rather than guesses. test/item-container.test.js holds the read against the installed
 * micromark, so an upgrade that changes it fails there.
 *
 * @param {import('micromark-util-types').TokenizeContext} document
 * @returns {boolean}
 */
export function blockStillOpen(document) {
  const flow = lastFlow(document, READ_FAILED)
  if (!flow) throw new Error(READ_FAILED)
  const construct = flow.currentConstruct
  return Boolean(construct && construct.concrete && !construct.heldParagraph)
}

const READ_FAILED =
  'enscribe: cannot tell whether a block in a list item is still open. The read relies on ' +
  "micromark's document events holding a `chunkFlow` token per line, that token's `_tokenizer`, " +
  "and the tokenizer's `currentConstruct.concrete` (measured on micromark 4.0.2); one of them has " +
  'changed (#484; parser/syntax.js blockStillOpen; test/item-container.test.js).'

/**
 * Text-position named-tag tokenizer: single-line only.
 * @type {Tokenizer}
 */
const tokenizeNamedTagText = makeNamedTagTokenizer({ multiLine: false })

// ─── Shortcut tag tokenizer ──────────────────────────────────────────────────

/**
 * Text-position tokenizer for inline TeX shortcuts: ^{...} → sup, _{...} → sub.
 *
 * Triggers only on ^{ or _{. Bare ^ or _ without { calls nok immediately so
 * CommonMark literal-character processing (including _ emphasis) handles them.
 * Tracks { } brace depth for nested shortcuts (x^{y_{1}}). Handles \{ and \}
 * by consuming the character after \ without using it for depth tracking, so
 * \} does not prematurely close a shortcut. Does not span lines — exits with
 * ok on line ending or EOF so from-markdown.js can produce an
 * enscribeParseError for unterminated shortcuts.
 *
 * Reuses the enscribeTag token type so the existing enterEnscribeTag stub
 * push fires. exitEnscribeTag dispatches on source[0] === '^'/'_' to skip
 * the Peggy parse and build the node directly.
 *
 * @type {Tokenizer}
 */
function tokenizeShortcutTag(effects, ok, nok) {
  const self = this
  let braceDepth = 0
  /** @type {any} */ let tag

  return start

  /** @param {Code} code */
  function start(code) {
    if (!SHORTCUT_CHARS.has(code)) return nok(code)
    tag = effects.enter('enscribeTag')
    // Whose words these are (words-as-content.js): a superscript's or a subscript's.
    tag._enscribeName = SHORTCUT_SIGNS[String.fromCharCode(code)]
    effects.consume(code)
    return afterTrigger
  }

  /** @param {Code} code */
  function afterTrigger(code) {
    // Bare ^ or _ not followed by { — not a shortcut. nok reverts all effects.
    if (code !== OPEN_BRACE) return nok(code)
    effects.consume(code)
    tag._enscribeWordsStart = self.now()
    return braceContent
  }

  /** @param {Code} code */
  function braceContent(code) {
    if (code === null) {
      // EOF — unterminated shortcut (no closing }). Emit what we have and let
      // from-markdown.js produce an enscribeParseError.
      effects.exit('enscribeTag')
      return ok(code)
    }
    if (markdownLineEnding(code)) {
      // Shortcuts are single-line only. Exit without consuming the line ending
      // so the paragraph tokenizer handles it normally.
      effects.exit('enscribeTag')
      return ok(code)
    }
    if (code === BACKSLASH) {
      // Consume the backslash; the next character is consumed unconditionally
      // in afterBackslash (so \} does not prematurely close the shortcut and
      // \{ does not spuriously open one).
      effects.consume(code)
      return afterBackslash
    }
    if (code === OPEN_BRACE) {
      braceDepth++
      effects.consume(code)
      return braceContent
    }
    if (code === CLOSE_BRACE) {
      if (braceDepth === 0) {
        // Closing brace found at depth 0 — this closes the shortcut.
        tag._enscribeWordsEnd = self.now()
        effects.consume(code)
        return afterClose
      }
      braceDepth--
      effects.consume(code)
      return braceContent
    }
    // All other characters (including < and > from nested <tag> constructs)
    // are captured verbatim. The brace content is extracted as a raw string
    // and passed to remarkRecursiveContent for later parsing. We do NOT parse
    // nested <...> here; we just capture their text.
    effects.consume(code)
    return braceContent
  }

  /** @param {Code} code */
  function afterBackslash(code) {
    if (code === null || markdownLineEnding(code)) {
      // EOF or newline after backslash — still unterminated.
      effects.exit('enscribeTag')
      return ok(code)
    }
    // Consume the escaped character unconditionally (including { and }).
    effects.consume(code)
    return braceContent
  }

  /** @param {Code} code — char immediately after the closing } */
  function afterClose(code) {
    effects.exit('enscribeTag')
    return ok(code)
  }
}

// ─── Long-form tag tokenizer ─────────────────────────────────────────────────

/**
 * Factory for the long-form tag boundary finder.
 *
 * Returns a tokenizer for: <tagname attrs>\ncontent\n</tagname>
 *
 * Every named tag is long-form-eligible — no registry consultation. The
 * three syntactic forms (`<tag attrs | content>` pipe, `<tag attrs />`
 * slash, `<tag attrs>...</tag>` long-form) are disambiguated locally by
 * `|` and `/` placement; a tag with neither is a long-form opener. See
 * the comment in `consumeOpenTagName` below for the full disambiguation
 * walk and `DESIGN.md` §"Tag forms" for the spec.
 *
 * The opener `<tagname attrs>` supports multi-line attribute sections
 * (line endings between attributes are allowed). The closing `>` must
 * appear on the same line as or immediately after the last attribute.
 *
 * Emitted token structure:
 *   enscribeLongFormTag        (outer container)
 *     enscribeLongFormOpen     (the opening `<tagname attrs>`, may span lines)
 *     enscribeLongFormContent  (verbatim content, may span multiple lines)
 *     enscribeLongFormClose    (the `</tagname>` closing tag)
 *
 * Missing closer: if no `</tagname>` is found before EOF, the tokenizer
 * calls ok and from-markdown.js converts the node to enscribeTagError.
 *
 * Same-line long-form (`<tagname attrs>content</tagname>` on one line) is
 * handled additively. When the opener's `>` is followed by non-line-ending
 * content, the tokenizer scans the remainder of the line for a matching
 * `</tagname>`; if found it emits the same Open/Content/Close token structure
 * as the multi-line form, so from-markdown.js handles both identically. If no
 * same-line close is found before the line ending or EOF, the tokenizer
 * rejects (nok) and the named-tag tokenizer claims the opener as an empty
 * short-form. The multi-line path (opener `>` immediately followed by a line
 * ending) is untouched and byte-identical.
 *
 * Same-name nesting is NOT depth-counted: in `<b>a<b>b</b>c</b>` the first
 * `</b>` closes the outer tag. Different-name nesting (`<b>x<i>i</i>y</b>`) is
 * free — the inner `<i>…</i>` is captured verbatim as content and re-parsed
 * downstream by remarkRecursiveContent. See DESIGN.md §"Tag forms".
 *
 * @param {{ multiLine: boolean, inlineTags?: ReadonlySet<string> }} opts
 *   multiLine: flow position (true) rejects a same-line tag with trailing
 *              non-whitespace content after the close, so the paragraph forms
 *              and the text-position tokenizer (false) claims it inline.
 *   inlineTags: in flow position the same-line form of a tag that sits in a line of
 *              text is declined once its content is seen to begin on the opener's
 *              line, so `<b>Warning.</b>` alone is paragraph text (#483). The
 *              multi-line form is a block form and is not declined (#596).
 * @returns {Tokenizer}
 */
function makeLongFormTokenizer({ multiLine, inlineTags = NO_TAGS }) {
  return function tokenizeLongFormTag(effects, ok, nok) {
    const self = this
    /** @type {number[]} */
    const tagNameCodes = []
    // In a line (text position): whether the opener starts its line, and its tag token, marked once its
    // content runs past the opener's line (#596), so the held paragraph sees the tag open.
    let atLineStart = false
    /** @type {any} */ let tagToken
    // Tracks whether the most recently consumed non-whitespace attr-section
    // character was a `/`. When `>` arrives with this set, the construct is
    // a self-closing tag (`<tag ... />`) and the long-form tokenizer rejects
    // so the named-tag tokenizer can claim it (which routes the Peggy grammar
    // to its SelfClosingNamedTag rule). This is the slash-form branch of the
    // three-form grammar (`<tag attrs />`); without it, every short-form-no-
    // content authoring (`<csv />`, `<hr />`, `<cite @ref />`, etc.) would
    // be greedily claimed as a long-form opener with no matching close.
    let prevWasSlash = false

    // The opener's name, for the decline of a same-line tag that sits in a line of text (#483).
    let openName = ''
    // Whether a long form opened in a line has held words: a formula tag whose opener only ends its text (spaces at most
    // after it) holds nothing, and is a tag with no content, as any long form's opener that ends its text is (#1096).
    let heldWords = false
    // A long form's words in a line are read by the short form's rule, with its closing tag for the `>`
    // (shorthand-syntax.md, "Nested same-name tags"): a backslash and the character after it are one unit; a tag in
    // backticks is words (in-backticks.js, over the tag's text before the `<`); the long form of a tag whose words are
    // kept is read whole; and a long form of its own name opened in its words pairs with its own closing tag first, so
    // its openers are counted. Not for a tag whose own words are kept: those are not read, and end at its first closer.
    let sameName = 0
    /** @type {import('micromark-util-types').Point} */ let ltAt
    // The backtick runs are counted from the tag's `<`, or from the end of the last kept long form read whole: that is one
    // unit, as a code span is, and a backtick in its words says nothing about the words after it.
    /** @type {import('micromark-util-types').Point | undefined} */ let countFrom
    const inBackticks = () => standsInBackticks(self.sliceSerialize({ start: countFrom ?? tagToken.start, end: ltAt }))
    const KEPT_IN_WORDS = longFormInWords(inBackticks)
    /** @type {import('micromark-util-types').Construct} */ let SAME_NAME_OPENER
    /** @type {import('micromark-util-types').Construct} */ let SAME_NAME_CLOSER

    /** A formula tag opened in a line is open from its opener, and a blank line ends it, as it ends a `$$` (#967). */
    function holdsItsParagraph() {
      tagToken._enscribeContent = true
      tagToken._enscribeEndsAtBlankLine = true
    }

    return start

    /** @param {Code} code */
    function start(code) {
      if (code !== LT) return nok(code)
      atLineStart = self.previous === null || markdownLineEnding(self.previous)
      tagToken = effects.enter('enscribeLongFormTag')
      effects.enter('enscribeLongFormOpen')
      effects.consume(code)
      return afterLt
    }

    /** @param {Code} code */
    function afterLt(code) {
      if (isAsciiAlphaCode(code)) {
        tagNameCodes.length = 0
        return consumeOpenTagName(code)
      }
      return nok(code)
    }

    /** @param {Code} code */
    function consumeOpenTagName(code) {
      if (isTagNameContinueCode(code)) {
        tagNameCodes.push(code)
        effects.consume(code)
        return consumeOpenTagName
      }
      // Tag name complete. Long-form is eligible for every named tag; no
      // registry is consulted. Previously this point checked
      // `registry.has(tagName)` and rejected unregistered tags, which
      // conflated long-form-authoring eligibility with handler-dispatch
      // membership — `<aside>…</aside>` had to be listed in DSL_REGISTRY for
      // the parser to admit it even though <aside> is not a DSL. That gate
      // was removed.
      //
      // The grammar disambiguates the three syntactic forms locally,
      // without lookahead or registry consultation, by the presence of
      // `|` or `/` before `>`:
      //
      //   <tag attrs | content>  — short-form with body content (pipe form;
      //                            rejected at the PIPE check in scanOpenAttrs)
      //   <tag attrs />          — short-form, no body content (slash form;
      //                            rejected at scanOpenAttrs's GT-with-
      //                            prevWasSlash check)
      //   <tag attrs>...</tag>   — long-form (opener + close)
      //
      // A tag with neither `|` nor `/` before `>` is unambiguously a
      // long-form opener. See DESIGN.md for the durable spec.
      //
      // #275, #1119: a tag that holds nothing (a VOID element, an authoring directive) has no body
      // content, so it is never a long-form opener — reject so the named-tag tokenizer claims its
      // short form (bare `<hr>`, `<include src=part.emd>`, the `/>` slash form, kwargs). Done here,
      // at name completion, BEFORE attr scanning, so a bare void tag does not greedily scan to EOF
      // for a closer that cannot exist. Tag names are ASCII; lowercase to match the canonical
      // (lowercase) vocabulary names.
      const tagName = String.fromCharCode(...tagNameCodes).toLowerCase()
      openName = String.fromCharCode(...tagNameCodes) // as written, for the decline (#483)
      // A box around it asks what is open in its lines: a tag whose words are kept as written holds every line up to its
      // own closer, as a fence does, and another tag holds a closing line of its name (long-form-container.js, flowOpen).
      tagToken._enscribeName = openName
      tagToken._enscribeKept = keepsWordsAsWritten(openName)
      if (HOLDS_NOTHING.has(tagName)) return nok(code)
      // A tag that sits in a line of text is never a whole-line block, in any long-form shape (#483,
      // #596): the paragraph takes the line, and the text step reads the tag.
      if (multiLine && inlineTags.has(openName)) return nok(code)
      // The first closer of its name at the start of a line closes it. A tag over lines whose words are read is a box,
      // which pairs its closing line in order (long-form-container.js); the finder reads what a box does not: a tag
      // whose words are kept as written, and one opened in a Markdown quotation or list item, or after a closer on its
      // line (#811), with its settings over lines.
      return scanOpenAttrs(code)
    }

    /** @param {Code} code */
    function scanOpenAttrs(code) {
      if (code === null) return nok(code)
      // The grammar's settings hold no `<` outside a quoted value: a line that begins with the name and then runs into
      // another tag is words.
      if (code === LT) return nok(code)
      // At block position the opener's lines are those the containers around it go on to (nonLazyLine).
      if (markdownLineEnding(code) && multiLine) return effects.check(nonLazyLine, openLineEnding, nok)(code)
      if (markdownLineEnding(code)) return openLineEnding(code)
      if (code === PIPE) return nok(code)
      if (code === BACKSLASH) {
        // An escaped pipe is one unit of an argument word, never the separator (#482, U8), so
        // it does not make the tag a pipe form.
        effects.consume(code)
        prevWasSlash = false
        return afterOpenAttrBackslash
      }
      if (code === GT) {
        // Self-closing form `<tag ... />`: reject so the named-tag tokenizer
        // claims this construct and the grammar's SelfClosingNamedTag rule
        // produces a node with selfClosing: true. Without this rejection,
        // DSL-registered tags lose the self-closing form entirely.
        if (prevWasSlash) return nok(code)
        effects.consume(code)
        return afterOpenGt
      }
      if (code === DQUOTE || code === SQUOTE) {
        effects.consume(code)
        prevWasSlash = false
        return quotedValue(effects, code, scanOpenAttrs, nok)
      }
      effects.consume(code)
      // Track whether the most recently consumed non-whitespace char was a
      // slash. Spaces and tabs are non-significant in the attr section, so
      // they preserve the flag; any other char clears it.
      if (code === SLASH) {
        prevWasSlash = true
      } else if (!markdownSpace(code)) {  // not a space or a tab (micromark hands a tab over as virtual-space codes)
        prevWasSlash = false
      }
      return scanOpenAttrs
    }

    /** @param {Code} code — a line ending in the opener: line endings between its settings are allowed */
    function openLineEnding(code) {
      // Emit a lineEnding token inside enscribeLongFormOpen so micromark's
      // subtokenize algorithm accounts for the boundary.
      effects.enter('lineEnding')
      effects.consume(code)
      const ending = effects.exit('lineEnding')
      prevWasSlash = false  // whitespace clears the slash tracking
      // Where the next line's own text begins is known only when its first character comes, after a quotation's
      // `>` or a list item's indent (as for a short tag's lines, lineEndingInRaw). The line ending carries it, for
      // the places of the opening's parts (from-markdown.js, openerPieces; #815).
      return function openLineStart(c) {
        ending._enscribeNextLine = self.now()
        return scanOpenAttrs(c)
      }
    }

    /** @param {Code} code — the char after a backslash in the opener's arguments */
    function afterOpenAttrBackslash(code) {
      // `\|` and `\\` are one unit, as in `Identifier`.
      if (code === PIPE || code === BACKSLASH) {
        effects.consume(code)
        return scanOpenAttrs
      }
      return scanOpenAttrs(code)
    }

    /** @param {Code} code — the char AFTER the opening `>` */
    function afterOpenGt(code) {
      if (markdownLineEnding(code)) {
        // In a line (text position), an opener that stands alone on its line holds its paragraph open up to a
        // closer at the start of a later line (#596): that of a tag that sits in a line of text. An opener that
        // ends a line it did not begin (words before it, none after) is read as one with words after it (#810):
        // its content goes on past the line ending to a closer later in its paragraph, and with none there the
        // construct is rejected, so the named-tag tokenizer claims the opener as a tag with no content
        // (`<xref @tab:x>` ending a line). The line-by-line reading of the paragraph's extent does not wait on it.
        if (!multiLine) {
          if (atLineStart) return beginLineContent(code)
          // A formula tag is open from its opener in a line too: no setting stands for its words, and the line-by-line
          // reading holds its paragraph to its closer; a blank line ends it, as it ends a `$$` (#967; shorthand-syntax.md,
          // "A long form whose closer starts a later line"). An opener that ends its text is rejected below, as any
          // long form's is (#1096).
          const formula = holdsMathematics(openName)
          if (formula) holdsItsParagraph()
          if (self._enscribeReadingLines && !formula) return nok(code)
          effects.exit('enscribeLongFormOpen')
          effects.enter('lineEnding')
          effects.consume(code)
          effects.exit('lineEnding')
          return nextLineContent
        }
        // Multi-line path: opener `>` followed by a line ending. Close detection happens at
        // each subsequent line start.
        effects.exit('enscribeLongFormOpen')
        return multiLineContent(code)
      }
      if (code === null) return nok(code)
      // Spaces or tabs after the opener's `>`, then the line ending: still the multi-line form.
      // The whitespace is not part of the construct (#482, C — the same rule as at every closer,
      // endAtCloser); without this, `<aside> ` read as an empty short form and left its body and
      // its `</aside>` outside it.
      if (markdownSpace(code) && (multiLine || atLineStart)) {
        return effects.check({ tokenize: tokenizeSpacesThenLineEnding, partial: true }, openerTrailingSpace, sameLine)(code)
      }
      return sameLine(code)
    }

    /** @param {Code} code — the opener's trailing spaces/tabs, before its line ending */
    function openerTrailingSpace(code) {
      effects.exit('enscribeLongFormOpen')
      effects.enter('whitespace')
      return openerTrailingSpaceRun(code)
    }

    /** @param {Code} code */
    function openerTrailingSpaceRun(code) {
      if (markdownSpace(code)) {
        effects.consume(code)
        return openerTrailingSpaceRun
      }
      effects.exit('whitespace')
      if (!multiLine) return lineContent(code)
      return multiLineContent(code)
    }

    /** @param {Code} code — the line ending after the opener: the multi-line content begins */
    function multiLineContent(code) {
      return effects.check(nonLazyLine, nextContentLine, leftOpen)(code)
    }


    /** @param {Code} code — the first char of same-line content */
    function sameLine(code) {
      // Same-line path: content begins on the opener's line. Scan it for a
      // matching `</tagname>` (see sameLineContent): at block position on this
      // line, then at the start of a later line; in a line, anywhere in the rest
      // of its paragraph (#596). In a line, if none is found, sameLineContent
      // rejects and the named-tag tokenizer claims `<tagname attrs>` as an empty
      // short-form.
      effects.exit('enscribeLongFormOpen')
      effects.enter('enscribeLongFormContent')
      return sameLineContent(code)
    }

    /**
     * Peek (via effects.check): spaces or tabs, then a line ending.
     * @type {Tokenizer}
     */
    function tokenizeSpacesThenLineEnding(peekEffects, peekOk, peekNok) {
      return run

      /** @param {Code} code */
      function run(code) {
        if (markdownSpace(code)) {
          peekEffects.consume(code)
          return run
        }
        return markdownLineEnding(code) ? peekOk(code) : peekNok(code)
      }
    }

    /** @param {Code} code — a char of same-line content */
    function sameLineContent(code) {
      if (code !== null && !markdownLineEnding(code) && !markdownSpace(code)) heldWords = true
      if (!tagToken._enscribeKept && code === BACKSLASH) {
        effects.consume(code)
        return sameLineEscaped
      }
      if (!tagToken._enscribeKept && code === LT) {
        ltAt = self.now()
        // A tag in backticks is words about the tag: it neither closes nor counts.
        if (inBackticks()) {
          effects.consume(code)
          return sameLineContent
        }
        // A closing tag of an inner long form of the name pays back its opener.
        if (sameName > 0) return effects.attempt(sameNameCloser(), innerClosed, wordsLt)(code)
      }
      if (code === null || markdownLineEnding(code)) {
        // No matching `</tagname>` on this line. At block position the content goes on to a closer at
        // the start of a later line, as the multi-line form's does; with none, the tag is unclosed (#596).
        if (multiLine) return content(code)
        // In a line, a line break inside the paragraph means nothing (#596, reply 35-2): the content goes
        // on past the line ending to a closer anywhere in the paragraph's words, which hold exactly the
        // paragraph. The line ending is a token of its own, as micromark asks of every one (a token that
        // holds two makes it throw), and the next line's content is entered at its first character. The
        // line-by-line reading that decides the paragraph's extent (held-paragraph.js) does not wait on
        // it: there the opener is a tag with no content, so the paragraph ends where it would without the
        // long form.
        // A formula tag holds its paragraph from here on too (#967). With no closer by the end of its text it is
        // unclosed, whether it held lines or only words on its opener's line, and the recovery flags it
        // (shorthand-syntax.md, "A tag that sits in a line of text").
        const formula = holdsMathematics(openName)
        if (formula) holdsItsParagraph()
        if (code === null && formula && heldWords) {
          effects.exit('enscribeLongFormContent')
          effects.exit('enscribeLongFormTag')
          return ok(code)
        }
        if (code !== null && (formula || !self._enscribeReadingLines)) {
          effects.exit('enscribeLongFormContent')
          effects.enter('lineEnding')
          effects.consume(code)
          effects.exit('lineEnding')
          return nextLineContent
        }
        // In a line: not a long form. Reject so the named-tag tokenizer can claim the opener as a tag
        // with no content. (nok rewinds the entered-but-unbalanced LongFormContent.)
        return nok(code)
      }
      if (code === LT) {
        // Potential close. Exit content and attempt the same-line closer; on
        // failure sameLineNotClose re-enters content and consumes the `<`.
        effects.exit('enscribeLongFormContent')
        return effects.attempt(
          { tokenize: tokenizeSameLineClose, partial: true },
          afterSameLineClose,
          sameLineNotClose,
        )(code)
      }
      effects.consume(code)
      return sameLineContent
    }

    /** @param {Code} code — the char after a backslash in the words: one unit with it */
    function sameLineEscaped(code) {
      if (code === null || markdownLineEnding(code)) return sameLineContent(code)
      effects.consume(code)
      return sameLineContent
    }

    /** @param {Code} code — after the closing tag of an inner long form of the name */
    function innerClosed(code) {
      sameName--
      return sameLineContent(code)
    }

    /** @param {Code} code — a `<` in the words that closes nothing: it may open a long form of the name, or of a tag whose words are kept */
    function wordsLt(code) {
      effects.consume(code)
      return afterWordsLt
    }

    /** @param {Code} code — the char after that `<` */
    function afterWordsLt(code) {
      if (!isAsciiAlphaCode(code)) return sameLineContent(code)
      return effects.attempt(sameNameOpener(), innerOpened, effects.attempt(KEPT_IN_WORDS, keptRead, sameLineContent))(code)
    }

    /** @param {Code} code — after a kept long form read whole */
    function keptRead(code) {
      countFrom = self.now()
      return sameLineContent(code)
    }

    /** @param {Code} code — after the opener of an inner long form of the name */
    function innerOpened(code) {
      sameName++
      return sameLineContent(code)
    }

    /** The opener of a long form of this tag's name, read as a long form's opener is, as the words' characters. */
    function sameNameOpener() {
      return (SAME_NAME_OPENER ??= longFormInWords(inBackticks, { accepts: (name) => name === openName, opensOnly: true }))
    }

    /** This tag's closing tag, `</name>`, read as the words' characters. */
    function sameNameCloser() {
      return (SAME_NAME_CLOSER ??= {
        partial: true,
        tokenize(closeEffects, closeOk, closeNok) {
          let at = 0
          return function lt(code) {
            if (code !== LT) return closeNok(code)
            closeEffects.consume(code)
            return slash
          }
          function slash(code) {
            if (code !== SLASH) return closeNok(code)
            closeEffects.consume(code)
            return letters
          }
          function letters(code) {
            if (at < tagNameCodes.length) {
              if (code !== tagNameCodes[at]) return closeNok(code)
              closeEffects.consume(code)
              at++
              return letters
            }
            if (code !== GT) return closeNok(code)
            closeEffects.consume(code)
            return closeOk
          }
        },
      })
    }

    /** @param {Code} code — the first char of a later line of same-line content */
    function nextLineContent(code) {
      effects.enter('enscribeLongFormContent')
      return sameLineContent(code)
    }

    /** @param {Code} code — the char AFTER the same-line `</tagname>` */
    function afterSameLineClose(code) {
      // The close rule (endAtCloser): in flow position `<b>bold</b> rest` rejects, so the
      // text-position tokenizer claims it as one inline run; trailing whitespace is tolerated
      // and is not part of the tag. Mirrors the named-tag tokenizer's afterGt.
      return endAtCloser(effects, code, multiLine, () => effects.exit('enscribeLongFormTag'), ok, nok)
    }

    /** @param {Code} code — the `<` that did not begin a matching close */
    function sameLineNotClose(code) {
      // The `<` did not open `</tagname>`. Resume content. Different-name nested tags (`<i>…</i>`) are part of content
      // and re-parsed downstream; a long form of the name opened here is counted (above), where the words are read.
      effects.enter('enscribeLongFormContent')
      if (!tagToken._enscribeKept) return wordsLt(code)
      effects.consume(code)
      return sameLineContent
    }

    /**
     * Same-line closer partial: like tokenizeClose but expects `<` directly
     * (no leading line ending). Matches `</tagname>` by name char-for-char.
     * @type {Tokenizer}
     */
    function tokenizeSameLineClose(closeEffects, closeOk, closeNok) {
      let nameIndex = 0

      return startClose

      /** @param {Code} code */
      function startClose(code) {
        if (code !== LT) return closeNok(code)
        closeEffects.enter('enscribeLongFormClose')
        closeEffects.consume(code)
        return expectSlash
      }

      /** @param {Code} code */
      function expectSlash(code) {
        if (code !== SLASH) return closeNok(code)
        closeEffects.consume(code)
        nameIndex = 0
        return matchName
      }

      /** @param {Code} code */
      function matchName(code) {
        if (nameIndex < tagNameCodes.length) {
          if (code !== tagNameCodes[nameIndex]) return closeNok(code)
          closeEffects.consume(code)
          nameIndex++
          return matchName
        }
        return expectCloseGt(code)
      }

      /** @param {Code} code */
      function expectCloseGt(code) {
        if (code !== GT) return closeNok(code)
        closeEffects.consume(code)
        closeEffects.exit('enscribeLongFormClose')
        return closeOk(code)
      }
    }

    /** @param {Code} code */
    function content(code) {
      if (code === null) {
        effects.exit('enscribeLongFormContent')
        effects.exit('enscribeLongFormTag')
        return ok(code)
      }
      if (markdownLineEnding(code)) {
        effects.exit('enscribeLongFormContent')
        // A line that a container around the tag does not go on to ends the tag there, left open, as it ends Markdown's
        // fenced code (nonLazyLine): a tag left open in a quotation ends with it.
        return effects.check(nonLazyLine, nextContentLine, leftOpen)(code)
      }
      effects.consume(code)
      return content
    }

    /** @param {Code} code — the line ending before a line the tag's containers go on to */
    function nextContentLine(code) {
      // The first matching `</tagname>` line closes the tag.
      return effects.attempt({ tokenize: tokenizeClose, partial: true }, afterClose, notClose)(code)
    }

    /** @param {Code} code — the line ending before a line no container around the tag goes on to */
    function leftOpen(code) {
      effects.exit('enscribeLongFormTag')
      return ok(code)
    }

    /** @param {Code} code — the char after a closer at the start of a later line */
    function afterClose(code) {
      effects.exit('enscribeLongFormTag')
      // At block position words may follow the closer on its line (#811): they are read as if they began the next
      // line, by the parser's flow constructs, as the flow reader reads a line (a heading, a table, a sign, a comment,
      // or the paragraph, the last of them), and the lines after them go on with them. A construct on lines of its own
      // ends at a line ending (Markdown's flow takes the next character for one, and lost it here), so they are read
      // here; spaces or tabs before them are part of neither. In a line, words after the closer go on in the paragraph
      // the tag stands in.
      if (!multiLine || code === null || markdownLineEnding(code)) return ok(code)
      if (markdownSpace(code)) {
        effects.enter('whitespace')
        return spaceAfterClose(code)
      }
      return effects.attempt(self.parser.constructs.flow, ok, ok)(code)
    }

    /** @param {Code} code */
    function spaceAfterClose(code) {
      if (markdownSpace(code)) {
        effects.consume(code)
        return spaceAfterClose
      }
      effects.exit('whitespace')
      if (code === null || markdownLineEnding(code)) return ok(code)
      return effects.attempt(self.parser.constructs.flow, ok, ok)(code)
    }

    // ── In a line: an opener alone on its line, its closer at the start of a later line (#596) ──
    // The content runs past the opener's line to a closer at the start of a later line; words may follow
    // the closer. The tag is open meanwhile (`_enscribeContent`), so the held paragraph holds its lines,
    // blank lines included. With no closer, the tag is unclosed, and the recovery reads it as the tag
    // with no content (plugins/recover-unclosed-tags.js).
    /** @param {Code} code — the line ending right after the opener's `>` */
    function beginLineContent(code) {
      effects.exit('enscribeLongFormOpen')
      return lineContent(code)
    }
    /** @param {Code} code — the line ending that ends the opener's line */
    function lineContent(code) {
      tagToken._enscribeContent = true
      effects.enter('enscribeLongFormContent')
      return lineContentChar(code)
    }
    /** @param {Code} code */
    function lineContentChar(code) {
      if (code === null) {
        effects.exit('enscribeLongFormContent')
        effects.exit('enscribeLongFormTag')
        return ok(code)
      }
      if (markdownLineEnding(code)) {
        effects.exit('enscribeLongFormContent')
        return effects.attempt({ tokenize: tokenizeClose, partial: true }, afterClose, lineNotClose)(code)
      }
      effects.consume(code)
      return lineContentChar
    }
    /** @param {Code} code */
    function lineNotClose(code) {
      effects.enter('lineEnding')
      effects.consume(code)
      effects.exit('lineEnding')
      effects.enter('enscribeLongFormContent')
      return lineContentChar
    }

    /** @param {Code} code */
    function notClose(code) {
      effects.enter('lineEnding')
      effects.consume(code)
      effects.exit('lineEnding')
      effects.enter('enscribeLongFormContent')
      return content
    }

    /** @type {Tokenizer} */
    function tokenizeClose(closeEffects, closeOk, closeNok) {
      let nameIndex = 0

      return startClose

      /** @param {Code} code */
      function startClose(code) {
        if (!markdownLineEnding(code)) return closeNok(code)
        closeEffects.enter('lineEnding')
        closeEffects.consume(code)
        closeEffects.exit('lineEnding')
        return beforeLt
      }

      /**
       * #276: tolerate leading indentation before the closing tag, so an indented
       * `</tag>` (e.g. inside an indented block) still closes its opener instead of being
       * mistaken for content. `markdownSpace` (not a bare 32/9 test) is required: micromark
       * preprocesses a leading tab into *virtual-space* codes filling the tab stop, and
       * markdownSpace matches space and those virtual-space codes (it does NOT match the literal
       * tab code 9) — so a TAB-indented closer is skipped, where a bare `32 || 9` test would miss
       * the virtual spaces and fail. The skipped indent is captured in its own `enscribeCloseIndent`
       * token so every consumed char stays inside a token and micromark's offsets do not
       * desync; from-markdown ignores the token (it is neither content nor the close marker).
       * If the line turns out not to be a closer, `expectLt` returns `closeNok` and the whole
       * attempt (line ending + indent) rolls back to content — as the flush-left path did.
       * @param {Code} code
       */
      function beforeLt(code) {
        if (markdownSpace(code)) {
          closeEffects.enter('enscribeCloseIndent')
          return inCloseIndent(code)
        }
        return expectLt(code)
      }

      /** @param {Code} code */
      function inCloseIndent(code) {
        if (markdownSpace(code)) {
          closeEffects.consume(code)
          return inCloseIndent
        }
        closeEffects.exit('enscribeCloseIndent')
        return expectLt(code)
      }

      /** @param {Code} code */
      function expectLt(code) {
        if (code !== LT) return closeNok(code)
        closeEffects.enter('enscribeLongFormClose')
        closeEffects.consume(code)
        return expectSlash
      }

      /** @param {Code} code */
      function expectSlash(code) {
        if (code !== SLASH) return closeNok(code)
        closeEffects.consume(code)
        nameIndex = 0
        return matchName
      }

      /** @param {Code} code */
      function matchName(code) {
        if (nameIndex < tagNameCodes.length) {
          if (code !== tagNameCodes[nameIndex]) return closeNok(code)
          closeEffects.consume(code)
          nameIndex++
          return matchName
        }
        return expectCloseGt(code)
      }

      /** @param {Code} code */
      function expectCloseGt(code) {
        if (code !== GT) return closeNok(code)
        closeEffects.consume(code)
        closeEffects.exit('enscribeLongFormClose')
        return closeOk(code)
      }
    }
  } // end returned tokenizeLongFormTag function
} // end makeLongFormTokenizer
