---
semantic_role: bibliography-title
category: metadata
source_position: named
semantic_family: declarations-and-metadata
carries: []
body: text
from: [written]
shown: in-place
authoring: generated
html_output:
  element: bibliography-title
  is_html_native: false
  default_attributes: {}
  notes: |
    Renders as the custom element <bibliography-title>. In rendered
    projections its inline content (including a materialized
    <section-number> when the list carries +numbered) is additionally
    wrapped in the native heading of its derived level, as a section's
    title is: <h2> for a titled list at the first depth of an article,
    one deeper per enclosing outline container (#397; render-quality.md
    RQ-DOC-M4). The wrap is derived display, not archival vocabulary,
    and is suppressed by <config heading-tags=false>.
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

# `<bibliography-title>`

The title of a titled list of references, `<bibliography | Cited Works>`. Made from the list's own content by the title rule sections and book parts share (interpreter.md §3.4); an author writes the list's title, not this element. A list written with no title (`<bibliography />`) has none.

The element is a custom eHTML element (not HTML-native). Its content is inline prose, as a section's title is.

In eHTML the title is written as any title is, `<emd-title>`: `<emd-bibliography><emd-title>Cited Works</emd-title></emd-bibliography>`.

## See also

- [`<bibliography>`](./bibliography.md) — the list that holds this element.
- [`<section-title>`](./section-title.md) — a section's title, made by the same rule.
- `notes/specs/interpreter.md` §3.12, "A titled list".
