---
semantic_role: bibliography
html_name: emd-bibliography
list_element: bibliography
category: citations-and-references
semantic_family: quotation-and-sourcing
authoring: generated
html_output:
  element: bibliography
  is_html_native: false
  default_attributes: {}
  notes: |
    Enscribe's <bibliography> is the rendered bibliography container.
    Distinct from JATS's <ref-list>; the elements correspond but the names differ.
enscribe_attributes:
  id:
    maps_to: id
  classes:
    maps_to: class
  kwargs:
    style:
      maps_to: data-bibliography-style
      values: [author-year, numbered, footnote, custom]
      notes: |
        Future — not yet implemented: the interpreter does not read this kwarg
        or emit data-bibliography-style. Planned: how the bibliography is
        rendered; typically inherits from the document-level citation-style,
        with this kwarg overriding for the bibliography rendering specifically.
    sort:
      maps_to: data-bibliography-sort
      values: [alpha, citation-order, year, none]
      default: alpha
      notes: |
        Future — not yet implemented: the interpreter does not read this kwarg
        or emit data-bibliography-sort. Planned: how bibliography entries are
        sorted. "alpha" is alphabetical by author surname (default for
        author-year styles); "citation-order" is the order in which entries are
        first cited (default for numbered styles).
    type:
      maps_to: data-bibliography-type
      values: [cited-only, full, hybrid]
      default: cited-only
      notes: |
        Which works the list holds. "cited-only", the default, holds the works
        cited where the list stands: in the document, or in the chapter a
        chapter's list stands in. "full" holds every work of the document's
        libraries, cited or not, and the list carries
        data-bibliography-type="full". "hybrid" is future — not yet implemented:
        planned as the cited works and a separate "Further Reading" section.
        Until then a list that asks for it, or for a type there is none of,
        shows the cited works, and the run says so.
content:
  shape:
    - element: bib-entry
      required: false
      multiple: true
      notes: |
        When the list is rendered, its entries appear as children. Authors
        don't write these: the bibliography assembly plugin fills the
        element where the author writes it.
jats_counterpart:
  element: ref-list
  notes: |
    JATS uses <ref-list> as the bibliography container, with <ref>
    children for each entry. Direct mapping.
interpreter_strategy: schema
generated_by:
  - plugin: enscribeBibliographyAssembly
    when: |
      The author writes <bibliography />. The plugin collects the works
      cited where the list stands from the citation registry and renders
      them as children of <bibliography>, where it is written. A document
      that writes no list gets none (interpreter.md, section 3.12).
related_plugins:
  - name: enscribeBibliographyAssembly
    runs_after: enscribeCitationResolution
    purpose: 'Assembles cited entries into <bibliography> per the configured style. See notes/specs/pipeline.md for the full pipeline.'

---

# `<bibliography>`

The list of references. It holds the formatted entries of the works the document cites, or of every work it names when asked (`type=full`). The author writes it where the list stands, and the bibliography assembly plugin fills it.

## Semantic intent

`<bibliography>` represents the list of references in the document: the entries of the works cited, shown where the author writes it. The bibliography assembly plugin fills it from the citation registry. A list has no heading of its own: an author who wants one writes a heading above it (reply 39-85).

As with `<note-list>`, a plugin fills the container: authors don't write its children.

`<bibliography>` has **one role: it marks where the formatted reference list
renders.** The author writes an empty `<bibliography>` where the list stands.
Enscribe adds no list where none is written (reply 39-87). The list draws from the
citation registry, which `<library>` fills: inline entries or an external
`<library src="…">` (#133).
`<bibliography>` does **not** take a `source` kwarg; the old
`<bibliography source="…" />` form is retired and replaced by `<library src>`.

## Authoring patterns

**A list at the end, from an external source.**

```
<section | Body>
Cited reference <cite goodall2024>.

<bibliography />

<data>
  <library src="refs.bib" />
</data>
```

The reference data comes from `<library src>`; the cited entries render where
`<bibliography />` stands. A document that cites works and writes no list shows
none (below, "No list written").

**Inline library.**

```
<data>
  <library format=bibtex>
    @article{goodall2024, ... }
  </library>
</data>
```

Same, with inline entries instead of an external source.

**A list with a heading.**

```
<section | Body>
Cited reference <cite goodall2024>.

<section -numbered | References>

<bibliography />

<data>
  <library src="refs.bib" />
</data>
```

A list has no heading of its own. To head it, write a heading above it, as for
any section: the contents list it, and `-numbered` gives it no number. A list
stands exactly where it is written, as a figure does: a section written after it
belongs to the section the list is in. In an article, a list written after an
appendix stays at the end, in the back matter (#521).

**Every work, cited or not.**

```
<bibliography type=full />

<data>
  <library src="reading-list.bib" />
</data>
```

A list holds the works the document cites. `type=full` asks for every work of the
document's libraries instead, as LaTeX's `\nocite{*}` does: for a reading list, or a
list of one's own publications. Such a list needs no citation in the text.

A document may hold several `<bibliography>`: each shows a list where it is written, holding the works cited in the
part it stands in (a chapter, or the whole document), and the same work in two lists has an id in each (#989). *Where
reference data comes from* is the job of `<library>` (inline or `src`), never `<bibliography>`.

## No list written

A document that cites works and writes no `<bibliography>` shows no list (reply 39-87). The run warns once and says
where to write one (`bibliography:no-list`). With a style whose citations are numbers or labels, such as `vancouver`,
the warning adds that a citation then names nothing. A list written only in a box, such as an aside, is shown as an
example, empty, and the run says so (`bibliography:in-a-box`). The JATS export writes the works cited in a `<ref-list>`
in `<back>` all the same, since JATS links each citation to its entry (interpreter.md, section 3.12).

In a book whose chapters hold lists of their own, as in LaTeX with `refsection`, Enscribe still adds a list to each
other chapter that cites, and the run says so, until the book's part of the design is built (interpreter.md, section
3.12). The book's own list is the author's to write: in the master, after the last chapter file (reply 29-112).

In a book of one file, a list after which the book shows nothing more but its appendices is the book's list, holding
every work, when no chapter holds another list (reply 29-112).

> **Status — `style`, `sort`, and `type=hybrid` are not yet implemented.** The
> interpreter reads `type=full` and no other of these settings; a list renders in the
> document's citation style and that style's order. What the sections below say of
> `style`, `sort` and `hybrid` is the *planned* behavior. Implementation is tracked
> separately.

## Sorting and filtering

`sort` controls how entries are ordered:

- `alpha` — alphabetical by author surname (default for author-year styles).
- `citation-order` — order in which entries are first cited (default for numbered styles).
- `year` — by publication year (chronological).
- `none` — preserve registration order.

`type` controls which entries appear:

- `cited-only` (default) — the works cited where the list stands: in the document, or, for a chapter's list, in that chapter.
- `full` — every work of the document's libraries, cited or not.
- `hybrid` — planned: the cited works plus a separate "Further Reading" sub-section.

## Style and rendering

The bibliography's rendering style typically inherits from the document-level citation style:

- an author-date style, such as `apa` or `harvard1` → the list in alphabetical order, each work by its authors and year;
- a numbered style, such as `vancouver` → the list in the order the works are first cited, each with its number.

The document's style is a CSL style that citation-js has (`cite.md`, "Citation styles").

The `style` kwarg on `<bibliography>` overrides for the bibliography rendering specifically. Useful when the citation style and bibliography style should differ.

## JATS mapping

| enscribe | JATS |
|-----------|------|
| `<bibliography>` | `<ref-list>` |
| `<bib-entry>` (children of `<bibliography>`) | `<ref>` (children of `<ref-list>`) |
| `type=full` | the `<ref-list>` holds a `<ref>` for every work; JATS has no word for the request itself |
| `sort`, `style` kwargs | (future — not yet read or emitted) |

The mapping is direct.

## Render-mode lowering

The page writes `<bibliography>` where the list stands, with no heading (reply 39-85). It holds the list citeproc
formats, `<div class="csl-bib-body">`, one `<div class="csl-entry">` for each work, in the document's citation style.

## See also

- [`<cite>`](cite.md) — citations that resolve against bibliography entries.
- [`<library>`](library.md) — opaque-format bibliography blocks.
- [`<bib-entry>`](bib-entry.md) — structured bibliography entries.
- [`<config>`](config.md) — where source-bibliography declarations belong.
- [`<data>`](data.md) — where inline library blocks and bib-entries belong.
