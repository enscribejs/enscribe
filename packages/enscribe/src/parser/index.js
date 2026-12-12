/**
 * Remark plugin for the enscribe shorthand syntax.
 *
 * Wires the micromark boundary finder (syntax.js) and the fromMarkdown
 * delegator (from-markdown.js) into the remark processor.
 *
 * Usage: through `enscribeParser()` below, which combines it after remark-math and remark-gfm, the
 * order Enscribe reads in:
 *   unified().use(remarkParse).use(enscribeParser()).parse(source)
 * Alone (`enscribeParser({ markdown: false })`) it reads Enscribe's syntax without the Markdown
 * extensions, as the strict modes do. With the interpreter, it is not registered at all: the
 * interpreter registers it.
 *
 * Options: `{ sigils = true }`. Forwarded to `enscribeSyntax`. With `sigils:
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
 * @param {{ sigils?: boolean }} [options]
 */

import remarkMath from 'remark-math'
import remarkGfm from 'remark-gfm'
import { enscribeSyntax } from './syntax.js'
import { enscribeFromMarkdown } from './from-markdown.js'

/**
 * The parser's registers, in the one order every parser Enscribe assembles uses (#562).
 *
 * micromark tries the constructs of an extension combined later before those of one combined
 * earlier: `combineExtensions` puts each extension's constructs ahead of the ones already there,
 * unless a construct says `add: 'after'`. Enscribe's syntax is therefore combined last, after the
 * Markdown extensions (remark-math, remark-gfm), so that wherever Enscribe and a Markdown
 * extension register a construct for the same character, Enscribe's is tried first. That is how
 * the tokenizer claims `<tag …>` constructs before any other parser sees them
 * (notes/specs/idioms.md; notes/specs/shorthand-syntax.md, "Parser architecture"), and how the
 * held paragraph reads a paragraph's first line before GFM's table does (held-paragraph.js).
 *
 * A unified preset, so the order is one list: `unified().use(remarkParse).use(enscribeParser())`.
 * The interpreter registers it on the outer processor; the inner, recovery, lift, table-cell and
 * strict-mode processors use it too (test/parser-assembly.test.js holds each of them to it).
 *
 * @param {{ markdown?: boolean, sigils?: boolean }} [options]
 *   markdown: the Markdown register's extensions (remark-math, remark-gfm). The strict modes'
 *     processors leave them out (lib/strict-mode.js).
 *   sigils: forwarded to remarkEnscribe.
 * @returns {import('unified').Preset}
 */
export function enscribeParser({ markdown = true, sigils = true } = {}) {
  return {
    plugins: [
      ...(markdown ? [remarkMath, remarkGfm] : []),
      [remarkEnscribe, { sigils }],
    ],
  }
}

/**
 * @this {import('unified').Processor}
 * @param {{ sigils?: boolean }} [options]
 * @returns {undefined}
 */
export default function remarkEnscribe(options = {}) {
  const data = this.data()

  if (!data.micromarkExtensions) data.micromarkExtensions = []
  if (!data.fromMarkdownExtensions) data.fromMarkdownExtensions = []

  data.micromarkExtensions.push(enscribeSyntax({ sigils: options.sigils !== false }))
  data.fromMarkdownExtensions.push(enscribeFromMarkdown())
}
