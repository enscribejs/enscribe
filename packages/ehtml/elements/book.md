---
semantic_role: book
html_name: emd-book
category: document-containers
source_position: none
written_as: "<meta book>"
semantic_family: structural-scaffolding
carries: []
body: text
from: [written]
shown: in-place
html_output:
  element: book
  is_html_native: false
  default_attributes: {}
enscribe_attributes:
  id:
    maps_to: id
  classes:
    maps_to: class
  kwargs:
    numbering-style:
      summary: "Not used yet: the page's numbers do not change with it."
      status: reserved
      maps_to: data-numbering-style
      values: [arabic, roman, alpha]
      default: arabic
    note-position:
      summary: "Not read on this tag: `<config note-position=margin />` puts the notes in the margin."
      status: reserved
      maps_to: data-note-position
      values: [bottom, margin]
      default: bottom
      notes: |
        Document-level note render mode (#33): "bottom" (default) / "margin"
        (Tufte sidenotes). Where notes COLLECT — including per-chapter — is the
        per-note `placement` kwarg plus `note-scope` (a book defaults to
        `note-scope=chapter`), not this attribute. See <note>.
content:
  shape:
    - element: book-front
      required: false
    - element: book-body
      required: false
    - element: book-back
      required: false
title_extraction: false
jats_counterpart:
  element: book
  notes: |
    JATS <book> wraps <book-front>, <book-body>, and <book-back>. Enscribe's
    structural elements map directly. JATS uses <book-part> recursively for
    all major divisions discriminated by the book-part-type attribute.
    JATS's book-type attribute (with values like monograph, edited-volume,
    textbook, etc.) is not currently set by enscribe — sub-classification
    within the book category is deferred until a JATS-export slice needs it.
shorthand_examples:
  - source: |
      <meta type=book>
        <title | A Natural History of Elephants>
        <author | Jane Goodall>
      </meta>

      <chapter | Origins>
      <section | Early ancestors>
      Content here.

      <chapter | Modern populations>
      <section | African elephants>
      Content here.
    ehtml: |
      <book>
        <book-front>
          <title-block data-document-type="book">
            <book-title><h1>A Natural History of Elephants</h1></book-title>
            <author><name>Jane Goodall</name></author>
          </title-block>
        </book-front>
        <book-body>
          <book-part book-part-type="chapter">
            <title-block>
              <book-part-title><h2>Origins</h2></book-part-title>
            </title-block>
            <section>
              <section-title><h3>Early ancestors</h3></section-title>
              <p>Content here.</p>
            </section>
          </book-part>
          <book-part book-part-type="chapter">
            <title-block>
              <book-part-title><h2>Modern populations</h2></book-part-title>
            </title-block>
            <section>
              <section-title><h3>African elephants</h3></section-title>
              <p>Content here.</p>
            </section>
          </book-part>
        </book-body>
      </book>
    notes: |
      Typical authoring path: <meta type=book> at the top with no <book>
      wrapper. The structural plugin generates <book> + the three region
      wrappers. Each book-part contains its own <meta> with the promoted
      <book-part-title>; no <book-part-meta> wrapper.
  - source: |
      <meta type=book>
        <title | The Comprehensive Guide>
        <author | Author Name>
      </meta>

      <part | Foundations>
      <chapter | First Principles>
      Content.

      <chapter | Background>
      Content.

      <part | Applications>
      <chapter | Practical Examples>
      Content.
    ehtml: '<book><book-front><title-block data-document-type="book"><book-title><h1>The Comprehensive Guide</h1></book-title><author><name>Author Name</name></author></title-block></book-front><book-body><book-part book-part-type="part"><title-block><book-part-title><h2>Foundations</h2></book-part-title></title-block><book-part book-part-type="chapter"><title-block><book-part-title><h3>First Principles</h3></book-part-title></title-block><p>Content.</p></book-part><book-part book-part-type="chapter"><title-block><book-part-title><h3>Background</h3></book-part-title></title-block><p>Content.</p></book-part></book-part><book-part book-part-type="part"><title-block><book-part-title><h2>Applications</h2></book-part-title></title-block><book-part book-part-type="chapter"><title-block><book-part-title><h3>Practical Examples</h3></book-part-title></title-block><p>Content.</p></book-part></book-part></book-body></book>'
interpreter_strategy: schema
related_plugins:
  - name: enscribeBookStructuring
    runs_before: enscribeInterpreter
    purpose: |
      Reads <meta type=book> and generates the <book> wrapper plus
      <book-front>/<book-body>/<book-back> regions. Promotes
      <title>/<subtitle> in <meta> to <book-title>/<book-subtitle>.
      Expands book-part shorthands (<chapter>, <part>, <appendix>, etc.)
      to <book-part book-part-type="...">. A <book> the author writes is
      shown as typed by the reader (source_position: none). See
      notes/specs/pipeline.md for the full pipeline.
---

# `<book>`

A book represents a multi-part work meant to be read as a single bound deliverable. Monographs, textbooks, edited volumes, conference proceedings, reference works.

## Semantic intent

Use `<book>` for any multi-part work where the parts are conceptually pieces of one whole. The book is the unit that gets a single ISBN, a single title page, often a single bibliography. Compare:

- `<article>` — single self-contained document; no major divisions.
- `<book>` — multi-part work; this element.
- `<book-part>` — a structural division within a book (chapter, part, appendix, etc.).

Use `<book>` even for short multi-part works. The structural division is the determining factor, not page count.

## How `<book>` is produced

`<book>` is a real eHTML element that appears in output, but it's typically *generated by the structural plugin* rather than authored as a wrapper. The typical authoring path is:

```
<meta type=book>
  <title | A Natural History of Elephants>
  <author | ...>
</meta>

<chapter | Origins>
...

<chapter | Modern populations>
...
```

`enscribeBookStructuring` reads `<meta type=book>` and generates:

- The outer `<book>` element.
- `<book-front>` wrapping the original `<meta>`.
- `<book-body>` wrapping the book-parts.
- `<book-back>` wrapping back-matter (bibliography, note-list, etc.), if any.

Unlike `<article>`, which has a default-on inference (no `<meta>` → still assume article-shaped), `<book>` requires `<meta type=book>` to be declared. Without it the document defaults to article-shaped.

## A `<book>` the author writes

The structuring makes the `<book>` around a document whose `<meta>` says `book`, and an author does not write one.
No place reads a `<book>` (`source_position: none`): the reader shows every one an author writes as typed where it
stands, and the run says `book — not read; shown as typed. Write <meta book> instead.` (kind `enscribe:not-read`), as
for an `<article>` (`article.md`, "An `<article>` the author writes"): `<book #b>` alone, `<book | A Natural History>`,
or `<book>` around words, whose words are read where they stand, a chapter there being the book's chapter. Its id and its settings are not read, and its words
give no title: a title is written in its `<meta>` and only there (`title.md`, "A title is written in one place"). Write
`<meta book>` or `<meta type=book>`. Before, a `<book>` with words became its title, and a bare `<book>` in an article
kept the article from being structured.

## Required structure

A book has three structural regions, mirroring JATS/BITS:

- `<book-front>` — front matter: `<meta>` (which holds the book's descriptive metadata; may also hold dedication, foreword, preface, table-of-contents in future expansions).
- `<book-body>` — the main content: book-parts.
- `<book-back>` — back matter: bibliography, glossary, index, appendices, colophon, note-list.

All three are generated by the structural plugin from the author's input.

## Book content model

Following JATS, all major book divisions — chapters, named parts, appendices, prefaces, forewords — are represented at eHTML by the same element: `<book-part>`. They are discriminated by the `book-part-type` attribute. The element nests recursively.

The eHTML vocabulary is uniform; the shorthand layer provides familiar names. See `<book-part>` for the full list of shorthand variants and their type mappings.

## Attributes

As for `<article>`, an author writes no settings on a `<book>`, and the two this entry lists are not read on it. The notes' render mode, `bottom` or `margin`, is set with `<config note-position=…>` (`config.md`). Collecting notes per chapter is `note-scope=chapter` (a book's default) with per-note `placement`, not a `note-position` value.

Sub-classification within the book category (monograph, edited-volume, textbook, etc.) is not currently exposed as an attribute. JATS export will need this distinction eventually; the kwarg will be added back at that point.

## JATS mapping

| enscribe eHTML | JATS |
|-------------------|------|
| `<book>` | `<book>` |
| `<book-front>` | `<book-front>` |
| `<book-body>` | `<book-body>` |
| `<book-back>` | `<book-back>` |
| `<book-part>` | `<book-part>` |
| `<book-title>` | `<book-title>` (inside `<book-meta>`) |

## Authoring patterns

**Simple book (meta-driven).**

```
<meta type=book>
  <title | The Book>
  <author | The Author>
</meta>

<chapter | First Chapter>
Content.

<chapter | Second Chapter>
Content.
```

**Book with named parts.**

```
<meta type=book>
  <title | The Comprehensive Volume>
  <author | The Author>
</meta>

<part | Foundations>
<chapter | First Chapter>
Content.

<part | Applications>
<chapter | Second Chapter>
Content.
```

Each part holds the chapters after it, and Enscribe numbers it: with `<config +number-sections />` the headings read
"Part I Foundations", "1 First Chapter", "Part II Applications", "2 Second Chapter" (`book-part.md`, "Recursive
nesting").

**Edited volume with multiple authors.**

```
<meta type=book>
  <title | Selected Topics in Field>
  <editor | Editor Name>
</meta>

<chapter | Topic A>
<author | Chapter A Author>
Chapter A content.

<chapter | Topic B>
<author | Chapter B Author>
Chapter B content.
```

A book's kind is written in its `<meta>`, `<meta book>`. A `<book>` the author writes is shown as typed ("A `<book>` the author writes"), and a setting of the whole book goes in `<config>`.

**Book with appendices.**

```
<meta type=book>
  <title | The Book>
  <author | The Author>
</meta>

<chapter | First Chapter>
Content.

<data>
<library src="refs.bib" />
</data>

<appendix | Glossary of Terms>
Glossary content.
```

The appendix goes into `<book-back>` (its `book-part-type="appendix"` is a back-matter type). The book shows a list of references only where its author writes `<bibliography />`.

## Multi-file authoring (deferred)

For books too long to comfortably author in a single file, the planned future feature is book-part import:

```
<meta type=book>
  <title | The Book>
  <author | The Author>
</meta>

<chapter src="chapters/01-introduction.amd">
<chapter src="chapters/02-background.amd">
```

The build system would inline the referenced content before rendering.

## Render-mode lowering

Render-mode lowering of the book structure to plain HTML (`<book>` → `<article>`, `<book-front>` → `<header>`, `<book-part>` → `<section>`, etc.) is a future, unbuilt feature ([#40](https://github.com/enscribejs/enscribe/issues/40)) specified in [`notes/specs/render-mode.md`](../../../../notes/specs/render-mode.md).

## See also

- [`<article>`](article.md) — single self-contained document.
- [`<book-part>`](book-part.md) — divisions within a book.
- [`<meta>`](meta.md) — document metadata.
