---
semantic_role: book-part-title
category: metadata
source_position: named
counts_as: title
semantic_family: declarations-and-metadata
carries: []
body: text
from: [written]
shown: in-place
authoring: generated
html_output:
  element: book-part-title
  is_html_native: false
  default_attributes: {}
  notes: |
    Renders as the custom element <book-part-title>. In rendered
    projections its inline content (including a materialized
    <section-number>) is additionally wrapped in the native heading of
    its derived level — <h2> for a top-level chapter/part, one deeper
    per book-part nesting level (#397; render-quality.md RQ-DOC-M4).
    Derived display, not archival; suppressed by
    <config heading-tags=false>.
enscribe_attributes:
  id:
    maps_to: id
  classes:
    maps_to: class
content:
  shape:
    contains: [inline]
interpreter_strategy: schema
---

# `<book-part-title>`

The book part title of a `<book-part>`. Every book part has one (except a glossary with no title written for it, in any form — a glossary holds its entries and is titled only when a title is written, see `glossary.md`): the structural plugin makes it from the tag's own content (the pipe content of `<chapter | ...>`, or what the long form encloses), or takes a `<title>` written for the part (after the tag, in its `<meta>`, or inside its long form), and makes an **empty** one for a book part with no title — an empty title still holds the part's number. An explicit-form escape hatch exists but is not the authoring path.

The element is a custom eHTML element (not HTML-native). Its content is inline prose — text plus inline elements (emphasis, citations, cross-references, math, etc.).

## See also

- [`<book-part>`](./book-part.md) — the container that holds this element.
- `notes/specs/shape-tokens.md` — definition of the `inline` content category.
- `notes/specs/pipeline.md` — Phase 2 structural transformation, where title extraction occurs.
