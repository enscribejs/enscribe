---
semantic_role: display-math
category: math
semantic_family: notation
html_output:
  element: display-math
  is_html_native: false
  default_attributes: {}
enscribe_attributes:
  id:
    maps_to: id
  classes:
    maps_to: class
  booleans:
    numbered:
      handled_by: handler
      default: true
      notes: |
        Whether this equation participates in the document-wide numbered
        sequence. Use +numbered (default) to number, -numbered to suppress.
        Can also be written as numbered=true / numbered=false.
        When suppressed, the equation renders without a number and is not
        added to the numbered counter. The flag on the equation wins over the
        document's number-equations setting (true, false or labeled); see
        "Equation numbering" below.
content:
  notes: |
    The pipe content is LaTeX math source. It is passed directly to KaTeX
    as a string; it is not parsed as prose. The author is responsible for
    valid LaTeX math syntax.
shorthand_expansions:
  - shorthand: math
    expands_to: display-math
    notes: |
      `<math>` is the long-form authoring alias for the canonical
      `<display-math>` — the counterpart of `<$$ … $$>`. It is an ALIAS,
      not its own element, because the canonical eHTML element cannot be
      named `math`: `<math>` is the reserved MathML element, so any HTML
      parser flips into MathML foreign-content mode at that tag and ejects
      the KaTeX HTML inside it (#466). The normalize-to-canonical gate
      rewrites `<math>`-authored node tagnames to `display-math` before
      downstream plugins run, so the whole pipeline — handler routing,
      NUMBERED_TAGNAMES, JATS export, lift — sees the single canonical name
      and no HTML-parsed artifact (rendered or archival) ever carries a
      literal `<math>` tag. Same alias/gate pairing as `figure → fig`.
      (`<mathml>` is reserved for future real-MathML passthrough — see
      `notes/specs/ehtml-naming.md` — which alone would emit a valid `<math>`.)
shorthand_examples:
  - source: '<$$ \sum_{i=1}^{n} x_i = X $$>'
    ehtml: '<display-math><span class="katex-display">…</span><equation-number>(1)</equation-number></display-math>'
    notes: |
      The `$$` sigil. Display-mode LaTeX rendered by KaTeX on its own line;
      numbered by default (the equation number is appended after the KaTeX
      output).
  - source: |
      <math>
      E = mc^2
      </math>
    ehtml: '<display-math><span class="katex-display">…</span><equation-number>(1)</equation-number></display-math>'
    notes: |
      The long-form `<math>` alias — semantically identical to the `<$$ … $$>`
      sigil, rewritten to canonical `<display-math>` at the gate. Use the long
      form for multi-line source or explicit tag bounds; the sigil for brevity.
interpreter_strategy: handler
handler_module: ./handlers/math.js
jats_counterpart:
  element: disp-formula
  notes: |
    JATS <disp-formula> wraps a displayed equation. The JATS exporter
    generates <tex-math> with the raw LaTeX source plus optionally
    <mml:math>. The id attribute (for cross-references) maps to JATS
    id. Equation numbering maps to JATS <label>.
---

# `<display-math>`

Block-level mathematical notation, centered on its own line. The content
is LaTeX math source rendered by KaTeX in display mode.

## Authoring syntax

```
<$$ \sum_{i=1}^{n} x_i = X $$>
```

The `$$` sigil is the short form. The long form is `<math>` … `</math>`, an
alias that the gate rewrites to `<display-math>` (see `shorthand_expansions`
above).

## Rendered output

The element wraps KaTeX's display-mode HTML in a `<display-math>` container:

```html
<display-math><span class="katex-display">...</span></display-math>
```

## Id and cross-references

A `<display-math>` element may carry an id, written `#…`:

```
<$$ #eqn:pythagorean | a^2 + b^2 = c^2 $$>
```

`<ref @eqn:pythagorean>` then refers to it and reads "equation 1". If the
equation is unnumbered, the reference reads the label's tail ("pythagorean").

## Equation numbering

Display equations are numbered in document order. The document's
`number-equations` setting says which equations get a number:

| `<config number-equations=…>` | Which display equations are numbered |
|---|---|
| `true`, the bare flag, or no setting (the default) | every one |
| `false` | none |
| `labeled` | only an equation that carries an id |

The flag on the equation itself wins over the setting, in both directions:
`+numbered` numbers it and `-numbered` leaves it unnumbered, whatever the
document says. So under `labeled`, `<$$ +numbered | … $$>` is numbered although
it has no id, and `<$$ #eqn:x -numbered | … $$>` is not although it has one.

The setting covers display math however it is written (`<$$ … $$>`, `<math>`)
and the math environments that share the equation counter (`align`, `cases`,
`matrix`, `eqnarray`). The settings of the other numbered kinds
(`number-figures`, `number-tables`, …) take the same three values. The full
rule is in `notes/specs/interpreter.md` §3.7.

The numbering plugin sets `node.computedNumber` on
each display-math node before the hast conversion step. The math handler then
appends `<equation-number>(N)</equation-number>` after the KaTeX children.

## Error handling

Same as `<inline-math>`: KaTeX errors render visibly rather than throwing.

## Notes

- Display math renders with `displayMode: true` (KaTeX option).
- Inline math uses `<inline-math>`.
