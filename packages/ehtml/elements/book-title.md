---
semantic_role: book-title
category: metadata
source_position: named
semantic_family: declarations-and-metadata
carries: []
body: text
from: [written]
shown: in-place
authoring: generated
html_output:
  element: book-title
  is_html_native: false
  default_attributes: {}
  notes: |
    Renders as the custom element <book-title>. In rendered projections
    its inline content is additionally wrapped in a native <h1> — the
    book's heading anchor — per the #397 heading-semantics rule (level is
    structural, never authored; render-quality.md RQ-DOC-M4). The wrap is
    derived display, not archival vocabulary, and is suppressed by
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

# `<book-title>`

The book title of a `<book>`. The structuring makes it from the `<title>` in the book's `<meta>` (`title.md`, "A title is written in one place"); an explicit-form escape hatch exists but is not the authoring path.

The element is a custom eHTML element (not HTML-native). Its content is inline prose — text plus inline elements (emphasis, citations, cross-references, math, etc.).

## See also

- [`<book>`](./book.md) — the container that holds this element.
- `notes/specs/shape-tokens.md` — definition of the `inline` content category.
- `notes/specs/pipeline.md` — Phase 2 structural transformation, where title extraction occurs.
