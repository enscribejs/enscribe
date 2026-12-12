# The lift/lower round-trip specification

Defines the correctness model for enscribe's `lift` and `lower` transforms: what survives a round trip between authoring registers, in which register, and what is allowed to change.

## Registers and direction

A `.emd` document is written in a mix of three registers, all of which parse to one AST:

- **canonical** — every construct as an explicit named tag
- **shorthand (sigil)** — sigil-based forms
- **markdown** — markdown idioms

The two transforms move between them:

- **lift** = de-sugar → the **canonical** register (every construct as an explicit named tag).
- **lower** = re-sugar → a **shorter** register, *under a style policy*: a deterministic, lossless rule for choosing among equivalent idioms (see "Idiom precedence" below for the policies the CLI offers). The laws below hold for any deterministic, lossless policy; further selectable policies are future work.

## The invariant

The AST is the single source of truth. The registers are surface syntaxes over it. **A round trip must preserve the AST, not the bytes.** Surface choices — which equivalent idiom an author used, whitespace, attribute order — are *normalized*, not preserved. Losing them is correct behavior, not a defect.

## The functions

- `parse : Text → AST` — accepts any mix of registers; many-to-one.
- `lift  : AST → Text` — serializes every node in canonical named-tag form.
- `lower : AST → Text` — serializes every node in its preferred lossless idiom under the active style policy.

## The laws

1. **Faithful serialization (both directions).** `parse(lift(a)) ≡ a` and `parse(lower(a)) ≡ a` for every AST `a`. Neither serializer may change meaning. This is the core contract; lossiness bugs are violations of it. (The specific losses #6 named — merged-cell table IDs, dense-math delimiters — are fixed; the live law-1 violation is #141, where re-parsing dense serialized output blows up exponentially.)

2. **Lift is a normal form (byte-idempotent).** `lift(parse(lift(a))) == lift(a)`, byte-for-byte. Canonical output is canonical input's fixed point.

3. **Lower is byte-idempotent.** `lower(parse(lower(a))) == lower(a)`. Under a fixed policy, lower makes the same idiom choice every time, so its output is its own fixed point.

4. **Round trip survives at the AST level (the real guarantee).** For any input text `t`: `parse(lift(parse(t))) ≡ parse(t)` and `parse(lower(parse(t))) ≡ parse(t)`. Re-serialize in either register, re-parse, and the same AST comes back.

5. **Byte-identity of author input is *not* guaranteed.** `lift(parse(t)) ≠ t` and `lower(parse(t)) ≠ t` in general. This is by design: laws 2–3 make the output a normal form, and arbitrary input need not already be one. Expecting the exact original source back is mis-modeling the contract.

6. **The losslessness rule.** `lower` may emit an idiom for a node *only if that idiom round-trips the node's full AST* — every attribute, child, ID, and reference. If any feature has no idiomatic representation, `lower` falls back to canonical *for that node*. Therefore lower is never lossy; a lower that drops an attribute is a law-6 violation, not an accepted limitation.

## Semantic equality

Define `a ≡ b` iff `lift(a) == lift(b)` byte-for-byte. `lift` is the canonicalization function, and equality is decidable by comparing lifted forms. This is what `≡` means in laws 1 and 4. A round-trip test compares lifted forms, never raw source bytes — and, for the reason given next, never lifted forms alone.

**The test oracle is rendered eHTML.** The definition above compares two outputs of the canonical serializer with each other. That cannot detect a loss made by the serializer itself: a `lift` that drops an attribute drops it from both sides, and the two lifted forms still agree. A test that only compares lifted forms certifies that `lift` is stable, not that it is faithful. So the guard for these laws (`packages/cli/test/register-roundtrip.test.js`) uses an oracle the serializer does not control. For a source text `t` and each transform `T`, `render(t)` and `render(T(parse(t)))` must be the same eHTML, byte for byte. Rendered eHTML is the project's notation of record, so that is where "the same document" is decided.

## What is preserved vs what may change

- **Never lost:** semantic content, element identity / IDs, cross-references, meaning-bearing attribute values, content order.
- **May be normalized:** whitespace (per the policy below), choice among equivalent idioms, attribute ordering, omitted or defaulted attributes.
- **Verbatim-exempt (byte-preserved):** any node whose textual content is literal and significant — its exact characters must survive unchanged. Instances: code blocks, `pre`, math source, the rows of a Markdown table (see below), echoed raw / unknown-tag source, and diagnostic display (e.g. parse-error spans). Defined by this property, not a fixed list, so new literal-text node kinds are covered without amending the spec. Excluded from whitespace normalization *and* from any display transform (e.g. smart typography).

**A Markdown table's rows are its source text.** The canonical node of a pipe table, bare or `<table md>…</table>`, holds its rows as its content, as a math node holds its TeX, so `lift` and `lower` write `<table md>` with the rows as typed and do not rewrite the cells into another register. (Rewriting the cells needs a writer the Markdown reader reads back; that is the Markdown writer of #479.)

## How text is written

A text node is written so that it reads back as the same text where it stands (law 1). The escapes, and where the knowledge of each comes from, are listed in `escape-rules-spec.md` under "Writing text back". The serializer keeps no list of characters of its own. The Markdown half is the Markdown writer's own escape function, configured from the reader's processor. Enscribe's half is read from the parser's construct table and from the escape rules.

The escapes are computed from the text node's value, which is what the reader produced, never from source. So re-reading the output gives the same value, and writing that value again gives the same bytes (laws 2 and 3): no pass adds an escape to the one before.

## Pipe content or the long form

A tag's content is written either as pipe content (`<tag | …>`) or in the long form, with the opener and the closer on lines of their own and each child of the content on its own lines. The choice is read from the content and from where the tag stands; the serializer keeps no list of tag names:

- **Inside a paragraph**, content is always pipe content. The paragraph is held while a tag in it is open, across blank lines (`shorthand-syntax.md`, §"A tag holds its paragraph open"), and the multi-line long form is read at block position only, so pipe content is the one form that reads back there, whether it holds blocks or not.
- **At block position**, one paragraph, or nothing, is pipe content.
- Content that **holds a block** needs the long form, the one form that holds blocks at block position.
- Content that **holds phrasing** is pipe content. A tag that sits in a line of text — its vocabulary entry declares `source_position: inline` (`shape-tokens.md`) — is phrasing where the parent unwraps its one paragraph. So `<dt>` holding two `<kbd>` tags is written `<dt | <kbd | Ctrl><kbd | V>>`: written one per line, the two would read back as paragraphs inside the `<dt>`, because a line that holds only such a tag is paragraph text (`shorthand-syntax.md`, §"A tag that sits in a line of text"). Where the parent keeps its one paragraph (its content model is flow, as an `<aside>`'s is), such a tag standing bare is not phrasing: it is the block of the next rule.
- **What is left** holds only tags that are blocks, raw HTML and tag errors. Each child goes on its own lines, where a lone block tag reads back as itself.

**A tag that sits in a line of text and stands bare at block position** — a direct child of the document or of a block's content, with no paragraph round it — is written in the multi-line long form: its opener on a line of its own, its content, its closer on a line of its own (`<b>`, `Warning.`, `</b>`). That is the tree the multi-line long form makes, since it is a block form (`shorthand-syntax.md`, §"A tag that sits in a line of text"; #596 decides how it reads), and it is the one form that reads back as that tree: on a line of its own, in any one-line form or as a Markdown idiom, the tag would be paragraph text. Its content is written as its blocks, or as one paragraph when it holds phrasing; empty content leaves nothing between the two lines. A tag whose content is raw text (inline code, inline math) keeps its sigil: its multi-line long form does not read its text back (#490). Should #596 change how the multi-line long form reads, this rule follows it, since it writes the tree back in the form that made it; `aBareTagThatSitsInALineReadsBack` in `packages/cli/test/serialize-canonical.test.js` holds it.

The serializer reads two sets from `@enscribejs/enscribe`, each derived from the vocabulary and each the one the reader is handed: the tags that sit in a line of text (`INLINE_TAGNAMES`, the parser's) and the tags whose content keeps its one paragraph (`FLOW_TAGNAMES`, recursive content's). It keeps no list of tag names of its own.

## Idiom precedence (the lower policies)

When more than one lossless idiom maps to a node, lower takes one by a fixed preference order. The default, `enscribe lower`, uses **sigil > canonical** and writes no markdown; with `--markdown` it uses **markdown > sigil > canonical**. Each is a fixed order, not a byte-count minimizer — fixed so that lower stays deterministic (law 3) and produces a predictable house style. A node with no lossless idiom stays canonical (law 6).

**A Markdown idiom is used only where it forms.** With `--markdown`, a `<b>`, `<i>` or `<s>` with no attributes is written `**x**`, `*x*` or `~~x~~`, and a section with no attributes as its heading marker (`## x`). Each is written that way only when the idiom reads back as that node (law 6):

- **The reader keeps its content's errors.** An error is read where it stands. `\z` is an error only in tag content, so inside `**…**` it would be two characters. An unclosed `^{` is an error in prose too, and it runs to the end of its line. So the reader is asked whether it reads the written idiom or heading with the same error nodes as its content, as the serializer asks the grammar about an attribute value. A tag nested inside the idiom keeps its own content, so its errors are its own.
- **For the emphasis idioms, the run forms.** The content's first and last characters must be neither whitespace nor punctuation, as the reader's own character classifier (`micromark-util-classify-character`) classes them. Between such characters CommonMark opens and closes a `*` or `~` run whatever stands outside it. Otherwise it may not: `a**(x)**c` prints its asterisks. A run of the same character beside it or around it joins it, so an emphasis idiom is written neither next to nor inside one of the same character (`*a**b*` is one run).

Otherwise the node keeps its tag, and a section keeps its sigil.

**This default is provisional.** The preferred long-term direction is the reverse — lean toward the canonical form and sugar only where the author opts in, rather than auto-minimizing — expressed as an author-controlled style policy. The laws above hold for either direction (any deterministic, lossless policy), so this is a choice of *default*, not a change to the contract. To be settled together with strict mode (#36), since both turn on what counts as a document's intended normal form.

## Whitespace policy

In prose, runs of spaces, tabs, and newlines collapse to a single space, and block separation is normalized to one consistent form; the amount of whitespace authored is not preserved, only the content and its order. Inside the verbatim-exempt nodes (code blocks, `pre`, math), all whitespace is preserved byte-for-byte. In short: prose whitespace is insignificant and normalized; verbatim whitespace is significant and preserved.

## Relationship to strict mode (#36)

The laws hold regardless of strict mode. Strict mode adds a stronger requirement on top: that a document already be in a chosen register's normal form — `== lift(parse(it))` or `== lower(parse(it))` — and reject non-normalized input rather than silently normalizing it. This spec does not define strict mode, only how it composes with the round trip.

## Imported trees: the read-back law

`enscribe import` and `enscribe import-jats` each have two paths. With `--emd`, the importer's tree goes through the gate (the steps `lift` runs after recursive content: the document class, normalize-to-canonical, list structuring), and the gate's canonical tree is written as Enscribe source by the serializer; that source is later read by the parser. Without `--emd`, the same importer's tree is rendered straight to HTML, through the whole pipeline, whose gate runs the same steps. (One difference: that gate reads a tagged Markdown table's rows with indented code off, and `lift` and `--emd` read them with it on. No importer writes such a table.) The two paths must give the same document. An importer therefore builds the shapes the parser builds, before the gate: the render pipeline takes those as its input, and runs the gate itself.

**The read-back law.** For an imported tree `t`:

```
render(t)  ===  render(parse(serialize(gate(t))))
```

byte for byte. It is the register round-trip law above, applied to a tree an importer built instead of one the parser built.

- `t` is the tree the importer returns, before any transform runs on it.
- `gate` is the gate's steps, and `serialize` the canonical serializer: `serialize(gate(t))` is what `--emd` writes (`writeImported` in the CLI, the one place both import commands write an imported tree, and the place the guard calls).
- `render(t)` is the import's HTML path: the interpreter run over `t`. `render(parse(…))` is what `enscribe render` does with the written `.emd`. The two get the same options, and each gives the eHTML fragment. As above, the oracle is rendered eHTML, compared with no normalization.

Three checks go with it: the register laws' two, and one of its own:

- **Fixed point.** `serialize(parse(w)) == w`, for `w` the source written, `serialize(gate(t))`. The `.emd` an import writes is canonical source, so `lift` leaves it as it is (law 2).
- **No new error node.** Reading the `.emd` adds no parse error or tag error that `t` did not already hold.
- **The vocabulary.** `render(t)` reports no tag the vocabulary does not hold, and no attribute the gate drops: what an importer builds is Enscribe's own.

**What it promises.** Writing an import as `.emd` and rendering it gives the document the direct import gives.

**What it does not promise.**

- That the import is right. A loss inside the importer happens before `t` exists, so it is in both outputs, and this law cannot see it. Such losses need checks of their own.
- The page around the eHTML (its title, its stylesheet, embedded resources). That is packaging, as for the render-parity claim.
- The author's source text back (law 5).
- That another version of Pandoc reads a source the same way. The guard pins the tree Pandoc printed for each source, so it tests Enscribe's code, not Pandoc's.

The guard is `packages/cli/test/import-readback.test.js`. It shares the comparison and the registry rules with the register guard.

## Scope

This covers the `.emd` authoring registers, including the source an importer writes in them (the read-back law above). The JATS axis (`import-jats` / `export-jats`) is a separate round trip with its own, lossier contract and is out of scope here. That round trip compares a document with its JATS; the read-back law compares an importer's two outputs with each other, and applies to `import-jats` as it does to `import`. (#141 is the live law-1 lossiness bug — re-parsing dense serialized output blows up; #6's named modes, merged-cell table IDs and dense math, are fixed; #66 is the pipeline-spec re-sync; none is this document.)
