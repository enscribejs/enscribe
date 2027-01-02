---
semantic_role: article-subtitle
category: metadata
source_position: named
semantic_family: declarations-and-metadata
carries: []
body: text
from: [written]
shown: in-place
authoring: generated
html_output:
  element: article-subtitle
  is_html_native: false
  default_attributes: {}
  notes: |
    Renders as the custom element <article-subtitle>. It renders with
    its title's heading group and carries NO heading level of its own —
    the #397 heading-semantics rule wraps outline titles in native
    headings, and the subtitle is deliberately not in that outline set
    (render-quality.md RQ-DOC-M4).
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

# `<article-subtitle>`

The article subtitle of an `<article>`. The structuring makes it from the `<subtitle>` in the document's `<meta>`; an explicit-form escape hatch exists but is not the authoring path.

The element is a custom eHTML element (not HTML-native). Its content is inline prose — text plus inline elements (emphasis, citations, cross-references, math, etc.).

## See also

- [`<article>`](./article.md) — the container that holds this element.
- `notes/specs/shape-tokens.md` — definition of the `inline` content category.
- `notes/specs/pipeline.md` — Phase 2 structural transformation, where title extraction occurs.
