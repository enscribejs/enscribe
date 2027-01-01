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
      summary: "Not used yet: a citation style for this list alone."
      status: reserved
      maps_to: data-bibliography-style
      values: [author-year, numbered, footnote, custom]
      notes: |
        Future — not yet implemented: the interpreter does not read this kwarg
        or emit data-bibliography-style. Planned: how the bibliography is
        rendered; typically inherits from the document-level citation-style,
        with this kwarg overriding for the bibliography rendering specifically.
    sort:
      summary: "Not used yet: the order of the list's works."
      status: reserved
      maps_to: data-bibliography-sort
      values: [alpha, citation-order, year, none]
      default: alpha
      notes: |
        Future — not yet implemented: the interpreter does not read this kwarg
        or emit data-bibliography-sort. Planned: how bibliography entries are
        sorted. "alpha" is alphabetical by author surname (default for
        author-year styles); "citation-order" is the order in which entries are
        first cited (default for numbered styles).
    references-from:
      summary: "Which works the list shows: every work the document cites, those cited in one labelled chapter or section, or every work of the libraries."
      maps_to: data-references-from
      default: anywhere
      notes: |
        Where the list's works come from (interpreter.md §3.12, "What a list
        holds"; design-list-scope-1.md, reply 39-100). "anywhere", the default:
        every work the document cites, wherever the list stands. "@label", a
        label written on a section, a chapter, a part or a titled list: the
        works cited inside it, numbered from 1 in that list. "@label" naming a
        library (<library #label>): every work of that library. "library":
        every work of every library, cited or not, the cited ones first; the
        list carries data-bibliography-type="full". A label that names nothing,
        or something else, is said, and the list shows no work. The page
        writes the value as written, where it is not the default.
    type:
      summary: "The older spelling of `references-from`: `full` lists every work of the libraries."
      maps_to: data-bibliography-type
      values: [cited-only, full]
      default: cited-only
      notes: |
        The older spelling of references-from. "full" is
        references-from=library, and "cited-only" the default, anywhere; the
        gate writes it as references-from.
  booleans:
    numbered:
      summary: "Whether a titled list's heading is numbered like a section's; a list with no title has no heading."
      maps_to: numbered
      default: false
      notes: |
        Whether a titled list's title takes a number, as a section's does. Off
        by default: a list's title has no number unless its author writes
        +numbered (design-list-title-2.md, point 5; reply 39-88). With
        +numbered and number-sections on, the title takes the next number of
        its depth, and what the list holds after its works is numbered under
        it. A bare list has no title, so the flag does nothing there.
    listed:
      summary: "Whether a titled list's heading appears in the contents; `-listed` keeps it out."
      maps_to: listed
      default: true
      notes: |
        Whether a titled list's title appears in the generated table of
        contents, as a section's does. On by default; -listed keeps it out
        (#218). A bare list has no title and is never listed.
content:
  shape:
    - element: bibliography-title
      required: false
      contains: [inline]
      notes: |
        Only in a titled list (`<bibliography | Cited Works>`): its title,
        made from the list's own content by the title rule sections share.
        A bare list has none.
    - element: bib-entry
      required: false
      multiple: true
      notes: |
        When the list is rendered, its entries appear as children. Authors
        don't write these: the bibliography assembly plugin fills the
        element where the author writes it.
    - element: body
      required: false
      contains: [block, section]
      notes: |
        Only in a titled list, which is a section of its own: what follows the
        list, up to the next heading of its depth or above.
title_extraction: true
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

The list of references. It holds the formatted entries of the works the document cites, or of every work of its libraries, or of a place's works, as its `references-from` names. The author writes it where the list stands, and the bibliography assembly plugin fills it.

## Semantic intent

`<bibliography>` represents the list of references in the document: the entries of the works cited, shown where the author writes it. The bibliography assembly plugin fills it from the citation registry. A list has a heading only when its author writes one, as its own title: `<bibliography | Cited Works>` (reply 39-85; design-list-title-2.md).

As with `<note-list>`, a plugin fills the container: authors don't write its children.

`<bibliography>` has **one role: it marks where the formatted reference list
renders.** The author writes `<bibliography>` where the list stands, empty, or holding its title.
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

**A list with a title.**

```
<section | Body>
Cited reference <cite goodall2024>.

<bibliography | Cited Works>

<data>
  <library src="refs.bib" />
</data>
```

The list's own content is its title, `<bibliography-title>`, by the rule a
section's title follows. A titled list is a section of its own: it stands beside
the section before it, and holds what follows it up to the next heading of its
depth or above. Its title has no number unless the author writes `+numbered`,
and the contents list it unless the author writes `-listed`. At a book's own
level, a titled list is a part of its own, of the type `bibliography`, on a page
of its own.

A list written with no title (`<bibliography />`) has no heading. It stands
exactly where it is written, as a figure does: a section written after it belongs
to the section the list is in. In an article, a list written after an appendix
stays at the end, in the back matter (#521).

**Every work, cited or not.**

```
<bibliography references-from=library />

<data>
  <library src="reading-list.bib" />
</data>
```

A list holds every work the document cites. `references-from=library` asks for every work of the document's libraries
instead, as LaTeX's `\nocite{*}` does: for a reading list, or a list of one's own publications. Such a list needs no
citation in the text. `type=full` is its older spelling.

**The works of one place.**

```
<chapter #ch:field | Field work>

Otters fish at night <cite @otter2020>.

<bibliography references-from=@ch:field />
```

`references-from=@ch:field` names the place by the label its author wrote: the list holds the works cited inside it,
its sections included, numbered from 1 in that list, wherever the list stands. A library is named the same way,
`references-from=@special-list` for `<library #special-list>`: every work of that library.

A document may hold several `<bibliography>`: each shows a list where it is written, holding what its `references-from`
names, and the same work in two lists has an id in each (#989). *Where reference data comes from* is the job of
`<library>` (inline or `src`), never `<bibliography>`.

## No list written

A document that cites works and writes no `<bibliography>` shows no list (reply 39-87). The run warns once and says
where to write one (`bibliography:no-list`). With a style whose citations are numbers or labels, such as `vancouver`,
the warning adds that a citation then names nothing. A list written only in a box, such as an aside, is shown as an
example, empty, and the run says so (`bibliography:in-a-box`). A list written in a table's cell is not shown: a cell
holds no block, and the run says so (`bibliography:in-a-cell`, #1090). The JATS export writes the works cited in a `<ref-list>`
in `<back>` all the same, since JATS links each citation to its entry (interpreter.md, section 3.12).

A book is no different: a chapter that cites works and writes no list gets none. Each list stands where it is written
(a list with no title the main file writes after a chapter file stands at the end of that chapter), and a titled list at
the book's own level is a part of its own (interpreter.md, section 3.12).

> **Status — `style` and `sort` are not yet implemented.** The interpreter reads
> `references-from` (and `type`, its older spelling) and no other of these settings; a list
> renders in the document's citation style and that style's order. What the sections below
> say of `style` and `sort` is the *planned* behavior. Implementation is tracked separately.

## Sorting and filtering

`sort` controls how entries are ordered:

- `alpha` — alphabetical by author surname (default for author-year styles).
- `citation-order` — order in which entries are first cited (default for numbered styles).
- `year` — by publication year (chronological).
- `none` — preserve registration order.

`references-from` controls which entries appear:

- `anywhere` (default) — every work the document cites, wherever the list stands.
- `@label` — the works cited in the section, chapter or part with that label; or every work of the library with it.
- `library` — every work of the document's libraries, cited or not (`type=full`, its older spelling).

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
| `references-from=library` | the `<ref-list>` holds a `<ref>` for every work; JATS has no word for the request itself |
| `references-from=@label` | a list of a place's works is the page's alone: JATS writes its one document-wide `<ref-list>` |
| `sort`, `style` kwargs | (future — not yet read or emitted) |

The mapping is direct.

## Render-mode lowering

The page writes `<bibliography>` where the list stands. A bare list holds no heading (reply 39-85); a titled list
holds `<bibliography-title>`, with the heading of its level inside it, as a section's title does, then the works, then
what follows it. It holds the list citeproc
formats, `<div class="csl-bib-body">`, one `<div class="csl-entry">` for each work, in the document's citation style.

## See also

- [`<cite>`](cite.md) — citations that resolve against bibliography entries.
- [`<library>`](library.md) — opaque-format bibliography blocks.
- [`<bib-entry>`](bib-entry.md) — structured bibliography entries.
- [`<config>`](config.md) — where source-bibliography declarations belong.
- [`<data>`](data.md) — where inline library blocks and bib-entries belong.
