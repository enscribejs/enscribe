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

## Idiom precedence (the lower policies)

When more than one lossless idiom maps to a node, lower takes one by a fixed preference order. The default, `enscribe lower`, uses **sigil > canonical** and writes no markdown; with `--markdown` it uses **markdown > sigil > canonical**. Each is a fixed order, not a byte-count minimizer — fixed so that lower stays deterministic (law 3) and produces a predictable house style. A node with no lossless idiom stays canonical (law 6).

**This default is provisional.** The preferred long-term direction is the reverse — lean toward the canonical form and sugar only where the author opts in, rather than auto-minimizing — expressed as an author-controlled style policy. The laws above hold for either direction (any deterministic, lossless policy), so this is a choice of *default*, not a change to the contract. To be settled together with strict mode (#36), since both turn on what counts as a document's intended normal form.

## Whitespace policy

In prose, runs of spaces, tabs, and newlines collapse to a single space, and block separation is normalized to one consistent form; the amount of whitespace authored is not preserved, only the content and its order. Inside the verbatim-exempt nodes (code blocks, `pre`, math), all whitespace is preserved byte-for-byte. In short: prose whitespace is insignificant and normalized; verbatim whitespace is significant and preserved.

## Relationship to strict mode (#36)

The laws hold regardless of strict mode. Strict mode adds a stronger requirement on top: that a document already be in a chosen register's normal form — `== lift(parse(it))` or `== lower(parse(it))` — and reject non-normalized input rather than silently normalizing it. This spec does not define strict mode, only how it composes with the round trip.

## Scope

This covers the `.emd` authoring registers only. The JATS axis (`import-jats` / `export-jats`) is a separate round trip with its own, lossier contract and is out of scope here. (#141 is the live law-1 lossiness bug — re-parsing dense serialized output blows up; #6's named modes, merged-cell table IDs and dense math, are fixed; #66 is the pipeline-spec re-sync; none is this document.)
