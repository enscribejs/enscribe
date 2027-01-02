/**
 * Remark plugin for the enscribe shorthand syntax.
 *
 * Wires the micromark boundary finder (syntax.js) and the fromMarkdown
 * delegator (from-markdown.js) into the remark processor.
 *
 * Usage: through `enscribeParser()` below, which combines it after remark-math and GFM, the
 * order Enscribe reads in:
 *   unified().use(remarkParse).use(enscribeParser()).parse(source)
 * Alone (`enscribeParser({ markdown: false })`) it reads Enscribe's syntax without the Markdown
 * extensions, as the strict modes do. With the interpreter, it is not registered at all: the
 * interpreter registers it.
 *
 * Options: `{ sigils = true, inlineTags }`. Forwarded to `enscribeSyntax`. `inlineTags` is the
 * set of tags that sit in a line of text (#483): the interpreter hands it in through
 * `languageParser()` (interpreter/lib/content-model.js); without it, no tag does. With `sigils:
 * false` the SIGIL register is dropped from the finder (the `<# #>` / `<$ $>` /
 * `` <` `> `` sigil tags and the `<->` / `<*>` item markers pass through as
 * literal text; canonical named tags, `<li>`, long-form, and `^{}`/`_{}`
 * shortcuts are unaffected). This is how the #36 `canonical` strict-mode rung
 * builds its sigil-less re-parse. The default is the full finder, byte-identical.
 *
 * (`<tag>…</tag>` long-form parses for every named tag — the DSL/long-form parser
 * bug fix removed the registry gate. The historical `dslRegistry` option was
 * removed in that fix; no caller passed it.)
 *
 * @param {{ sigils?: boolean, inlineTags?: ReadonlySet<string> }} [options]
 */

import remarkMath from 'remark-math'
import { gfmAutolinkLiteral } from 'micromark-extension-gfm-autolink-literal'
import { gfmFootnote } from 'micromark-extension-gfm-footnote'
import { gfmStrikethrough } from 'micromark-extension-gfm-strikethrough'
import { gfmTable } from 'micromark-extension-gfm-table'
import { gfmFromMarkdown, gfmToMarkdown } from 'mdast-util-gfm'
import { enscribeSyntax } from './syntax.js'
import { enscribeFromMarkdown } from './from-markdown.js'

/** No tag sits in a line of text: the parser's reading without the vocabulary (#483). */
const NO_TAGS = new Set()

/**
 * Markdown's link syntax, which Enscribe does not read in any register (shorthand-syntax.md, "Markdown
 * links and images are not read"): a bracket link or image (`[`, `![`, and the `](…)` or `][…]` that
 * closes one) and a definition line `[label]: url`. Switched off, their characters are ordinary text,
 * read as any text is, and a bracket never changes how the text around it is read: GFM's address
 * reading refuses an address after a `[` that may yet open a link's words, and with no link syntax
 * there is no such `[`. (GFM footnotes, `[^1]` and `[^1]: body`, are their own constructs and are read.)
 */
export const MARKDOWN_LINK_CONSTRUCTS = Object.freeze(['labelStartLink', 'labelStartImage', 'labelEnd', 'definition'])

/**
 * remark-math's display block (`mathFlow`), which Enscribe does not read (#1011). Markdown's display, `$$ … $$`, is the
 * sign `<$$ … $$>` written Markdown's way, found by Enscribe's own construct (syntax.js, `displayDollars`): a display
 * wherever it stands, its paragraph held open to its closer (shorthand-syntax.md, "A tag that sits in a line of text").
 * The display block ended the paragraph around its `$$` lines and dropped the words after its opening `$$`.
 */
export const MARKDOWN_DISPLAY_CONSTRUCTS = Object.freeze(['mathFlow'])

/**
 * GFM (pipe tables, strikethrough, footnotes, addresses), registered as remark-gfm registers it,
 * from the same parts, with three changes. An address is read once, as the text is read
 * (notes/specs/idioms.md, "An address in text is a link"). A task list's box is not read: GFM's
 * task-list part is left out, so `- [ ] alpha` is an item whose words are `[ ] alpha`, printed as
 * typed (ruled 2026-12-08, #481; notes/specs/lists.md). And a table keeps its cells' words and does
 * not read them (tableKeepingWords, below).
 *
 * remark-gfm reads an address twice, as GitHub does: once as the text is read, where a backslash
 * escape is seen and stops it, and again in a pass over the text already read, after the escape is
 * gone. That second pass, the address extension's tree transform, is not registered here. Without
 * it `https\://x` is words, an importer's words written back as source read back as words, and
 * text the gate or an importer made is never made a link after it was read.
 *
 * @this {import('unified').Processor}
 * @returns {undefined}
 */
export function remarkGfmReadOnce() {
  const data = this.data()
  ;(data.micromarkExtensions ??= []).push(gfmAutolinkLiteral(), gfmFootnote(), gfmStrikethrough(), tableKeepingWords())
  ;(data.fromMarkdownExtensions ??= []).push(gfmFromMarkdown().map(readOnce))
  ;(data.toMarkdownExtensions ??= []).push(gfmToMarkdown())
}

/**
 * GFM's table, which keeps each cell's words and does not read them (interpreter.md §3.1.5, "The library does not
 * read a cell's words in place"; design-table-form-1.md). The table still finds its rows and cuts them into cells. Where
 * its resolve step marks a cell's words as text to read, they are marked as words kept as typed, the kind a link's
 * address is (micromark's `string`). The one cell reader reads them, once (interpreter/lib/markdown-cells.js).
 */
function tableKeepingWords() {
  const table = gfmTable().flow.null
  return { flow: { null: { ...table, resolveAll: (events, context) => wordsKept(table.resolveAll(events, context)) } } }
}

/** Each cell's words (inside a `tableContent`), which GFM's table marks as text to read, marked as words kept. */
function wordsKept(events) {
  let inCell = 0
  for (const [kind, token] of events) {
    if (token.type === 'tableContent') inCell += kind === 'enter' ? 1 : -1
    else if (inCell && kind === 'enter' && token.type === 'chunkText' && token.contentType === 'text') {
      token.type = 'chunkString'
      token.contentType = 'string'
    }
  }
  return events
}

/** The address extension (the one that builds a link from GFM's `literalAutolink` token), without its pass over text already read. */
const readOnce = (extension) => (extension.enter?.literalAutolink ? { ...extension, transforms: [] } : extension)

/**
 * The parser's registers, in the one order every parser Enscribe assembles uses (#562).
 *
 * micromark tries the constructs of an extension combined later before those of one combined
 * earlier: `combineExtensions` puts each extension's constructs ahead of the ones already there,
 * unless a construct says `add: 'after'`. Enscribe's syntax is therefore combined last, after the
 * Markdown extensions (remark-math, GFM), so that wherever Enscribe and a Markdown
 * extension register a construct for the same character, Enscribe's is tried first. That is how
 * the tokenizer claims `<tag …>` constructs before any other parser sees them
 * (notes/specs/idioms.md; notes/specs/shorthand-syntax.md, "Parser architecture"), and how the
 * held paragraph reads a paragraph's first line before GFM's table does (held-paragraph.js).
 *
 * A unified preset, so the order is one list: `unified().use(remarkParse).use(enscribeParser())`.
 * The interpreter registers it on the outer processor; the inner, recovery, lift, table-cell and
 * strict-mode processors use it too (test/parser-assembly.test.js holds each of them to it).
 *
 * @param {{ markdown?: boolean, sigils?: boolean, inlineTags?: ReadonlySet<string>, places?: object|null }} [options]
 *   markdown: the Markdown register's extensions (remark-math, GFM read once) and Enscribe's reading of
 *     Markdown's display, `$$ … $$` (remarkEnscribe's `displayDollars`, #1011). The strict modes'
 *     processors leave them out (lib/strict-mode.js).
 *   sigils: forwarded to remarkEnscribe.
 *   inlineTags: the tags that sit in a line of text (#483), forwarded to remarkEnscribe. The
 *     interpreter passes the vocabulary's set through `languageParser()`; without it, none.
 *   places: the vocabulary's facts the reader's states read (reader-states.js, `ReaderPlaces`), forwarded to
 *     remarkEnscribe. The interpreter passes them through `languageParser()`; without them, every tag is recognized
 *     everywhere.
 * @returns {import('unified').Preset}
 */
export function enscribeParser({ markdown = true, sigils = true, inlineTags = NO_TAGS, places = null } = {}) {
  return {
    plugins: [
      ...(markdown ? [remarkMath, remarkGfmReadOnce] : []),
      [remarkEnscribe, { sigils, inlineTags, displayDollars: markdown, places }],
    ],
  }
}

/**
 * @this {import('unified').Processor}
 * @param {{ sigils?: boolean, inlineTags?: ReadonlySet<string>, displayDollars?: boolean }} [options]
 *   displayDollars: read Markdown's display, `$$ … $$`, as the sign (syntax.js); enscribeParser turns it on with
 *     the Markdown register.
 * @returns {undefined}
 */
export default function remarkEnscribe(options = {}) {
  const data = this.data()

  if (!data.micromarkExtensions) data.micromarkExtensions = []
  if (!data.fromMarkdownExtensions) data.fromMarkdownExtensions = []

  // The words being read, when they are a tag's (recursive-content reads each tag's words again until its children are
  // kept; design-reader-states-1.md, step 3): the tags around them, outermost first, which the reader's states start from.
  // One object for this processor, which the step that reads a tag's words sets around each reading.
  const reading = (data.enscribeReading ??= { holders: [] })
  data.micromarkExtensions.push(enscribeSyntax({ sigils: options.sigils !== false, inlineTags: options.inlineTags, displayDollars: options.displayDollars === true, places: options.places ?? null, reading }))
  data.micromarkExtensions.push({ disable: { null: [...MARKDOWN_LINK_CONSTRUCTS, ...MARKDOWN_DISPLAY_CONSTRUCTS] } })
  data.fromMarkdownExtensions.push(enscribeFromMarkdown({ places: options.places ?? null }))
}
