# Escape rules

Enscribe uses `\` as the escape character for syntactically-significant characters. The user-facing rule is uniform: in prose content, `\X` produces literal `X` if `X` is a syntactically-significant character. The implementation cooperates with downstream parsers (remark, etc.) so authors do not have to think about which layer owns which character.

## The user-facing rule

In prose content, write `\X` to produce a literal `X` for any character `X` that has syntactic meaning. Significant characters include:

- **Enscribe constructs in content positions:** `<`, `|`, `\`, `^`, `_`, `{`, `}`
- **Markdown idioms enscribe accepts:** `*`, `_` (emphasis), `` ` `` (code spans), `#` (heading at start of line), `$` (math when bounded by `$...$`)

The escape character itself is escaped as `\\`. The four additional content-position characters `^`, `_`, `{`, `}` are enscribe-consumed so that `\^` and `\_` suppress the inline TeX shortcut interpretation (`^{...}` for superscript and `_{...}` for subscript — see `notes/specs/shorthand-syntax.md` §"Inline TeX shortcuts") even before a `{`, and `\{` and `\}` produce literal braces inside content.

**Sigil characters (`#`, `$`, `` ` ``, `^`) are syntactically meaningful only at sigil-tag opening positions (`<#`, `<$`, `` <` ``, `<^` — #416), not in prose content.** In prose, `\#`, `\$`, `` \` `` are markdown pass-through sequences, not enscribe escapes — they pass through to remark, which processes them as CommonMark escapes. (`\^` differs: the `^` character's prose meaning is the inline TeX sup shortcut, so its escape is enscribe-consumed — see the content-position characters above — not markdown pass-through.)

**`>` is not escapable inside named-tag content.** The micromark boundary finder closes named-tag content at any unbalanced `>`, before escape processing can apply. Use `&gt;` for a literal `>` inside named-tag content. `\>` works in prose (where remark handles it via CommonMark), but is not reliable inside named-tag content.

The principle: any character that has syntactic meaning in some position can be escaped to produce its literal value. Authors who know enscribe's syntactic surface automatically know what to escape. There are no per-character special rules.

## Where escape rules apply

Enscribe content is one of two types:

- **Prose** is parsed as enscribe source with markdown idioms. Escape rules apply.
- **Opaque** is preserved verbatim with no parser interpretation; embedded languages handle their own conventions. Escape rules do not apply.

The construct determines which type applies:

| Region | Type | Escape behavior |
|--------|------|-----------------|
| Prose outside any construct | Prose | Escape rules apply (via remark/CommonMark) |
| Named-tag content (after `\|`) | Prose | Escape rules apply |
| Hash sigil-tag content (`<#...#>`) | Prose | Escape rules apply |
| Footnote sigil content (`<^ ...>`) | Prose | Escape rules apply (desugars to `<note \| …>` pipe content, #416) |
| Math sigil content (`<$...$>`, `<$$...$$>`) | Opaque | No escape processing |
| Code sigil content (`` <`...`> ``, `` <```...```> ``) | Opaque | No escape processing |
| DSL-tag content (`<csv>...</csv>`, `<math>...</math>`, etc.) | Opaque | No escape processing |
| Attribute section of named tag (before `\|`) | Prose-like | Escape rules apply (see "Escapes in attributes" below) |

**The pipe form of a DSL tag is named-tag content.** The "DSL-tag content" row above is the long form (`<csv>…</csv>`, `<table md>…</table>`): that content reaches the embedded language exactly as typed. The one-tag form of the same tag (`<csv | …>`, `<table md | …>`) is the "named-tag content (after `|`)" row: the grammar applies this document's escape rules to it *before* the embedded language sees it, and the tag ends at the first `>`. So in `<table md | …>` a row's `\|` is consumed by the tag (the table then sees a bare `|`, a column boundary); a literal pipe in a cell is `\\|` there. Write the long form when the content should reach the embedded language as typed (`shorthand-syntax.md`, "Opaque content with a bare `>` must use the long form").

The rule is: if a region is parsed as prose by enscribe, escape rules apply. If a region is preserved verbatim for an embedded language, escape rules do not apply — the embedded language has its own conventions.

**Prose outside named-tag constructs** is handled entirely by remark (CommonMark). Enscribe adds no special escape processing there — remark already handles `\<`, `\>`, `\|`, `\*`, `\\`, and all other CommonMark escapes. The escape rules described in this document apply to regions that the Peggy grammar processes: named-tag content and hash sigil-tag content.

## Opaque inline spans within prose content

Within **named-tag content** — prose that the Peggy grammar processes — two inline span forms are themselves opaque, even though the text around them is prose:

- **Inline and display math:** `$…$`, `$$…$$`
- **Inline code spans:** `` `…` ``, `` ``…`` ``

These spans embed notation that carries its own backslash conventions: LaTeX commands (`\in`, `\mathbb{R}`, `\sqrt`) and filesystem paths (`C:\new\folder`). Their interior is preserved verbatim — escape rules do not apply inside them — and the intact string is handed to remark-math / CommonMark downstream, which own the final rendering. This mirrors the always-opaque sigil forms (`<$…$>`, `` <`…`> ``) and the block form, so the same expression authored as a sigil tag, as a block tag, or inside pipe-form content renders identically. It is also why the code-span path example in "Unknown escape (in named-tag content)" below works: a bare `C:\new\folder` is an unknown-escape error, but `` `C:\new\folder` `` is opaque and its backslashes survive.

The opening delimiter must be balanced by a closing delimiter before the content's terminating `>`. An unbalanced delimiter is treated as a literal character — a lone `$` used as currency stays literal, and `$5 … $10` round-trips unchanged. To force a literal delimiter where a span would otherwise open, escape it: `\$` and `` \` `` pass through to remark as markdown literals and no span opens.

Two scopes are deliberately excluded:

- **Superscript and subscript interiors** (`^{…}`, `_{…}`): the brace closer `}` is ambiguous with math braces such as `\mathbb{Y}`, so spans inside these shortcuts are not recognised. Author math there with an explicit math sigil.
- **Hash sigil-tag content** (`<#…#>` headings): headings share the same latent gap but need a different boundary rule (`>` is legal content inside a heading body, unlike named-tag content), so opaque-span recognition there is deferred. A math or code span containing a backslash inside a heading is still escape-processed until that work lands.

### How opaque-span recognition works

Recognition is a scan inside the named-tag content rule, not a separate pass. The order and the rules:

- **Backslash escapes are tried first.** The escape alternatives sit ahead of opaque-span recognition in the content rule, so `\$` and `` \` `` are consumed as markdown pass-through *before* any span can open — a literal currency `$` or backtick is always authorable.
- **Longest delimiter first:** `$$…$$` is tried before `$…$`, and `` ``…`` `` before `` `…` ``.
- **The interior matches any character except `>`**, up to the matching closing delimiter. So `{`, `}`, and line endings are allowed inside (needed for `\mathbb{Y}` and multi-line math), but a span can never swallow the named-tag closer `>`.
- **The matched span is emitted verbatim** — the exact source text, so escape processing never runs inside it and backslash sequences survive.
- **An unbalanced delimiter fails the rule.** If no closing delimiter appears before the content's terminating `>`, the opening character falls through to the regular-character rule and stays literal — which is why `$5 … $10` round-trips and a lone currency `$` is fine.

A span with no backslash emits a string byte-identical to what plain prose characters would produce; the only behavioral effect is that backslash-bearing spans are preserved rather than escape-processed.

## Strict mode

`\X` where `X` is not a recognized special character is an error. The parser produces an `enscribeParseError` node (subtype `unknown-escape-sequence`; the node shape is defined canonically in `notes/specs/recursive-content-spec.md` §"The `enscribeParseError` node shape") and continues. The error renders as visible warning text in the output document, making the mistake unmissable.

This is deliberate. Silent dropping of `\` would mask author mistakes; permissive interpretation (`\x` → `x`) would forgive errors but also confuse users who expect their escapes to mean something. Strict mode catches both intentional escapes (correct usage) and accidents (visible feedback).

A trailing `\` at the end of content (before `>`) is the same error: `unknown escape sequence: \`.

The precise rule: `\X` is processed as follows, in order:
1. If `X` is an enscribe-significant character in content positions (`<`, `|`, `\`, `^`, `_`, `{`, `}`), enscribe consumes the escape and emits literal `X`.
2. If `X` is any other ASCII punctuation character (CommonMark's escapable set), enscribe passes `\X` through unchanged for remark to consume.
3. Otherwise, enscribe emits an `enscribeParseError` node.

"ASCII punctuation" here is the CommonMark definition: characters in the ranges `!`–`/`, `:`–`@`, `[`–`` ` ``, `{`–`~`.

### Significance is region-dependent

Which characters are escape-significant — and what an escape produces — is decided by the grammar rule that processes the region, not by one global table:

- **Named-tag content:** the rule just above. `<`, `|`, `\`, `^`, `_`, `{`, `}` are consumed to literals; other ASCII punctuation (except `>`) passes through to remark; anything else is an `enscribeParseError`. `>` is never escapable — the finder closes the tag at it.
- **Super/subscript interiors** (`^{…}` / `_{…}`): the same escape structure, but the interior stops at `}` (the brace closer) as well as `>`, and opaque-span recognition is **not** applied there (the `}` closer is ambiguous with math braces such as `\mathbb{Y}`).
- **Bracketed list items:** exactly one grammar-level escape, `\,`, producing a literal comma that does not split items.
- **Quoted attribute values** and **opaque bodies** (math / code sigils, DSL-tag content): stored verbatim — no escape processing, the escape rules do not apply.

Sigil characters (`#`, `$`, `` ` ``) are significant only at sigil-*opening* positions (`<#`, `<$`, `` <` ``); in prose they are markdown pass-through, handled by remark.

## How enscribe and remark cooperate

The user-facing rule says "escape any syntactically-significant character." The implementation respects the layer boundary between enscribe and remark.

**In prose outside any construct:** Remark (CommonMark) handles all escapes. Any `\X` where `X` is ASCII punctuation produces literal `X`. Enscribe adds no processing here.

**Inside named-tag content and hash sigil-tag content** (the regions the Peggy grammar processes), when the parser encounters `\X`:

- If `X` is an enscribe-significant character in content positions (`<`, `|`, `\`, `^`, `_`, `{`, `}`), enscribe consumes the escape and emits literal `X` in the AST.
- If `X` is any other ASCII punctuation, enscribe passes the escape sequence `\X` through unchanged. Remark consumes the escape when recursive content parsing is implemented.
- If `X` is neither, enscribe emits an `enscribeParseError` node.

The user does not need to know which layer owns which character. They escape; the right layer consumes the escape; the right thing happens.

Markdown pass-through escapes (`\*`, `\_`, etc.) inside named-tag content and hash sigil-tag content are stored verbatim by enscribe and consumed by remark during the recursive-content pass. After that pass runs, `\*` in the source produces a literal `*` in the rendered output via remark's standard CommonMark escape handling, the same as `\*` in prose outside any construct.

## Escapes in attributes

**Quoted attribute values** are stored verbatim by enscribe. Escape processing is deferred to the recursive-content stage. The grammar rule for quoted values is `[^"\n]*` (or `[^'\n]*` for single-quoted), so the value closes at the first matching quote character regardless of any preceding backslash. A `\"` inside a double-quoted value closes the value prematurely and causes the tag to fail to parse. Authors who need a literal double-quote inside a double-quoted value must switch quote types:

```
<figure caption='An adult "elephant"'>
```

**Bracketed list items** support one grammar-level escape: `\,` produces a literal `,` that does not act as a list item separator. This allows a single list item to contain a comma:

```
<cite [@smith2024\, jones2024]>
```

Produces one citation key `@smith2024, jones2024` (a single item with a comma in the middle). With `@` stripped by the cite resolver, the effective key is `smith2024, jones2024`.

**The `@` prefix in attribute positions** is a grammar-level sigil (F1: `@key` is an AtRef attribute). To write a literal `@` in an attribute value (e.g., a Twitter handle), use a quoted value:

```
<a href=https://twitter.com/user caption="@user">
```

A bare `@user` in attribute position is always parsed as an AtRef, not a positional argument.

All other characters in attribute values are stored as-is. The interpreter and downstream processors see the stored strings.

## Examples

### Literal angle brackets in prose

```
The condition a \< b implies a \> 0.
```

Produces prose: `The condition a < b implies a > 0.`

### Literal pipe in named-tag content

```
<aside | The pipe character \| is the content separator.>
```

Produces an `<aside>` with content: `The pipe character | is the content separator.`

### Literal backslash

```
The escape character is \\.
```

Produces: `The escape character is \.`

### Markdown emphasis preservation (prose)

```
She wrote \*emphasis\* literally, not as italics.
```

In prose, remark (CommonMark) handles `\*` and produces literal `*` in the output.

Result: `She wrote *emphasis* literally, not as italics.`

### Markdown emphasis preservation (in named-tag content)

```
<aside | She wrote \*emphasis\* literally, not as italics.>
```

Enscribe passes `\*` through unchanged in the stored content string. Until recursive content parsing is implemented, the content contains the literal `\*`. After recursive parsing, remark will process `\*` → `*`.

### Mixing enscribe and markdown escapes (prose)

```
The tag \<aside\> contains \*emphasized\* text.
```

In prose, remark handles all of these. `\<`, `\>`, and `\*` all produce their literal characters via CommonMark escape processing.

Result: `The tag <aside> contains *emphasized* text.`

### Mixing enscribe and markdown escapes (in named-tag content)

```
<aside | The tag \<aside\> text.>
```

Wait — `\>` inside named-tag content is not supported. The micromark boundary finder closes at `>` before escape processing can apply. This construct would close at the `\>` (finder sees an unbalanced `>` at depth 0). Authors must use `&gt;` for a literal `>` inside named-tag content:

```
<aside | The tag \<aside&gt; text.>
```

Here enscribe converts `\<` → `<`; the `&gt;` is passed through to the HTML renderer as `>`. Result: the aside contains `The tag <aside> text.`

### Unknown escape (in named-tag content)

```
<aside | The path is C:\new\folder.>
```

`\n` and `\f` are not recognized special characters (neither enscribe-significant nor ASCII punctuation). The parser emits two `enscribeParseError` nodes for `\n` and `\f`. The output renders the errors visibly.

**Unknown escapes only produce error nodes inside named-tag content and hash sigil-tag content** — the regions the Peggy grammar processes. In prose outside constructs, remark applies CommonMark rules: `\n` → `\n` (backslash preserved, `n` literal), no error node.

For paths inside named-tag content, use a code span (opaque — no escape processing):

```
<aside | The path is `C:\new\folder`.>
```

### Opaque content unaffected

```
<math>
\frac{x}{y} = \alpha
</math>
```

Inside `<math>...</math>`, the content is opaque. `\frac` and `\alpha` are LaTeX commands, not enscribe escapes. The parser preserves them verbatim for KaTeX to process.

```
<csv>
name,price
"item with \"quotes\"",10
</csv>
```

Same here. Inside `<csv>`, the content is CSV source. The CSV parser handles its own quote-escaping conventions; enscribe does not interpret `\"`.

## Implementation note

The escape rules are implemented in the grammar (Peggy) by extending the relevant content rules to recognize `\X` sequences. The grammar consumes `\X` and emits `X` for enscribe-significant `X` in content positions (`<`, `|`, `\`, `^`, `_`, `{`, `}`), passes `\X` through unchanged for other ASCII punctuation, and emits `enscribeParseError` for unrecognized `X`.

**The micromark finder is unaffected.** The finder does not know about backslash escaping. For `\<tagname>` in named-tag content, the finder sees `\` as a regular char, then `<tagname>` increments depth — so the depth tracking works correctly even with an escaped `<`. The grammar then processes `\<` as an escape unit (the escape alternative is tried before the nested-construct alternative), consuming `\<` as literal `<` and leaving `tagname>` as regular text.

**`\>` is not a grammar-level escape in named-tag content.** The finder closes on any `>` at depth 0, before the grammar runs. Authors should use `&gt;` for literal `>` inside named-tag content.

**Content model change.** Named-tag content and hash sigil-tag content have changed from a single opaque string to a `(string | enscribeParseError)[]` array. When there are no escape errors, `processContentItems()` collapses the array to a plain string (backward-compatible with existing code). When errors exist, the content is a mixed array with error nodes interleaved at the positions where the unknown escapes occurred.

The `isOpaqueContent` field describes the node's **relationship to its content**, not a pipeline stage. It is set at parse time to `contentHandler !== 'default'`: `true` for intentionally-opaque content (math / code sigils, DSL-tag bodies — content stays a verbatim string), `false` for prose-bearing content (which begins as a string or a `(string | enscribeParseError)[]` array and becomes a structured `Node[]` after the recursive-content pass). The canonical definition is in `notes/specs/recursive-content-spec.md` §"The `isOpaqueContent` flag".

Escape rules apply to:
- Named-tag content rules in `enscribe.peggy`: `ContentItem` (replaces `$ContentChar*`)
- Hash sigil-tag body rules: `HashSigilBodyItem1/2/3` (replaces `$SigilBody1/2/3`)
- Bracketed list items: `EscapedListItem` (replaces `Identifier` inside `ListItem`)

Escape rules do not apply to:
- Dollar sigil bodies (`SigilBodyDollar1/2`): opaque, unchanged
- Backtick sigil bodies (`SigilBodyBt1/3`): opaque, unchanged
- DSL tag content: opaque, unchanged
- `QuotedStringValue`: attribute values are stored verbatim; escape processing deferred

## Writing text back

The rules above say how a written escape is read. `enscribe lift`, `enscribe lower` and `enscribe import --emd` go the other way: they write a text node so that every reader at its position reads it back as the same text. Prose is read by remark, with its CommonMark, GFM and math constructs and Enscribe's micromark extension. Tag content is read first by the grammar and then by remark (see "How enscribe and remark cooperate").

What is escaped, and where the knowledge comes from:

| What is escaped | Where the knowledge comes from |
|---|---|
| A character that would form a Markdown construct at that position: emphasis, code, math, strikethrough, a character reference; at the start of a line, a heading, list, quote, rule or fence marker; at the end of a heading, a closing `#` | The escape function of the Markdown writer (`mdast-util-to-markdown`, the engine of `remark-stringify`). It is configured with the writer extensions that the reader's own processor carries (remark-math's and remark-gfm's), and it is told which characters stand on either side of the text and whether the text starts a block. Tag content, an `<li>` line and a table cell each start a block, because each is parsed as a document. |
| A character that starts an Enscribe construct in text: `<`, `^`, `_` | The keys of the parser's construct table (`enscribeSyntax()` in `packages/enscribe/src/parser/syntax.js`), handed to the writer as characters to escape. |
| `\` | This document: the escape character is escaped as `\\`, in every region. |
| In tag content (pipe content, a title, the same-line long form `<b>…</b>`), `<` and `>` | Written `&lt;` and `&gt;`. `>` ends tag content (above), and the tag finder does not honour `\<` there (#482, F3). |
| In a sigil's title (`<## … ##>`), `\|` | The sigil form: the first `\|` of a sigil separates its attributes from its content (`shorthand-syntax.md`). |

The Markdown writer escapes conservatively in the middle of a line. It escapes every `*`, `_`, `` ` ``, `[`, `$` and `~`, whether or not that character would form anything there, so the source carries escapes a reader of it does not need (`snake\_case`; quieter escapes are #555). Every `$` is escaped, and `\$` is the spelling of money (ruled 2026-12-08). One rule holds in every strict mode. An escape a mode does not need still reads as the character, because character escapes are never switched off.

Tag content is written with the same escapes as prose, the spelling this document gives authors (`\_`, `\^`, `\\`). That requires the grammar to read an escape in tag content once, as remark reads it in prose (#553).
