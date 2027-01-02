---
# The answers every vocabulary entry gives (SPEC.md, "What a tag carries, what its body is, where its body comes
# from"; design-traits-1.md, accepted in reply 39-138). Each value an entry's `carries`, `body`, `reader`, `from`,
# `shown` or `series` may take is defined here, once. The values state what the code does today (1 January 2027).
carries:
  title:
    content: title
    summary: "A title of its own, shown with it: an exhibit's title, a section's heading, a statement's name, a glossary entry's term."
  caption:
    content: caption
    summary: "A caption, shown with it."
  label:
    content: "#id"
    summary: "A label: a reference can name it by its id."
body:
  text:
    summary: "Ordinary Enscribe writing, part of the page."
  embedded:
    summary: "A named format, handed whole to that format's reader (readers, below)."
  none:
    summary: "Nothing the author writes: a tag of settings, a list Enscribe fills, a reference Enscribe words."
from:
  written:
    summary: "Written in the tag."
  file:
    summary: "Read from a file the tag names (`src=`)."
  data:
    summary: "Read from the data block (`src=@name`)."
  computed:
    summary: "Made by running code. Held for later: no entry takes it, and nothing reads it (Ariel, 1 January 2027: Enscribe is a static document format)."
    reserved: true
shown:
  in-place:
    summary: "Shown where it is written."
  moved:
    summary: "Shown elsewhere: a note at the foot, the end or the margin; the license at the end; a menu's tags in the site's menu."
  not-shown:
    summary: "Not shown: a store other tags read, the document's settings."
readers:
  picture:
    summary: "A picture the browser draws from its file."
    formats: [png, jpg, jpeg, svg, gif, webp]
  rows:
    summary: "A table's rows."
    formats: [csv, tsv, json, yaml, md]
  svg:
    summary: "SVG written in the document."
  diagram:
    summary: "A diagram's source, drawn by its engine."
    formats: [mermaid, abc]
  tex:
    summary: "LaTeX mathematics, typeset by KaTeX."
  code:
    summary: "Code in a programming language, shown as written."
  enscribe:
    summary: "Enscribe itself, read as a small document of its own: a minipage."
  bibliography:
    summary: "A list of works, read into the library."
    formats: [bibtex, csl-json, ris, endnote-xml]
  dataset:
    summary: "Data kept for other tags to read."
    formats: [csv, tsv, json]
# Each numbered series: the word its label shows (none: the label is the number alone), the word a reference shows,
# the counter that counts it (series may share one), the document setting that numbers it, and its id prefix.
series:
  figure:    { label: Figure,      reference: figure,      counter: figure,     setting: number-figures,     prefix: fig }
  table:     { label: Table,       reference: table,       counter: table,      setting: number-tables,      prefix: tab }
  equation:  { label: null,        reference: equation,    counter: equation,   setting: number-equations,   prefix: eqn }
  theorem:   { label: Theorem,     reference: theorem,     counter: theorem,    setting: number-theorems,    prefix: thm }
  lemma:     { label: Lemma,       reference: lemma,       counter: theorem,    setting: number-theorems,    prefix: lem }
  corollary: { label: Corollary,   reference: corollary,   counter: theorem,    setting: number-theorems,    prefix: cor }
  proposition: { label: Proposition, reference: proposition, counter: theorem,  setting: number-theorems,    prefix: prop }
  definition: { label: Definition, reference: definition,  counter: definition, setting: number-definitions, prefix: def }
  example:   { label: Example,     reference: example,     counter: example,    setting: number-examples,    prefix: ex }
  remark:    { label: Remark,      reference: remark,      counter: remark,     setting: null,               prefix: rem }
  proof:     { label: Proof,       reference: proof,       counter: proof,      setting: null,               prefix: prf }
  box:       { label: Box,         reference: box,         counter: box,        setting: number-boxes,       prefix: box }
  minipage:  { label: Minipage,    reference: minipage,    counter: minipage,   setting: number-minipages,   prefix: mp }
  note:      { label: null,        reference: note,        counter: note,       setting: null,               prefix: note }
  listing:   { label: null,        reference: listing,     counter: null,       setting: null,               prefix: code }
  section:   { label: null,        reference: section,     counter: null,       setting: number-sections,    prefix: sec }
---

# The answers every tag gives

Every vocabulary entry says what it carries, what its body is and where its body comes from, and, where they apply,
how its body is read, where it is shown and which numbered series it belongs to (`SPEC.md`, "What a tag carries, what
its body is, where its body comes from"). This file defines every value those fields may take, once.

The values state what the code does today. Where today's code answers a question differently for two tags of one
kind, the entries say what the code does, and the test `packages/enscribe/test/tag-fields.test.js` names the
difference. The design that would make the code read these fields is `design-traits-1.md` (steps 2 to 8).

**Three values with nothing behind them yet.**
- `from: computed`: held for later; no entry takes it.
- The series `listing`: a code block takes a label and is not numbered today, so its counter is `null`.
- The series `section`: a section is numbered by its place among the others (1.2.3) when `number-sections` is on, not
  by a counter.

**A label word of `null`** means the label shows the number alone: an equation's "(1)", a note's "1".

**A setting of `null`** means no document setting numbers the series: a note is always numbered; a remark and a proof
are counted and no setting turns them off or on.
