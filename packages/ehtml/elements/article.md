---
semantic_role: article
html_name: emd-article
category: document-containers
source_position: none
written_as: "<meta article>"
semantic_family: structural-scaffolding
carries: []
body: text
from: [written]
shown: in-place
html_output:
  element: article
  is_html_native: true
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
        Document-level note render mode (#33): "bottom" (default) keeps numbered
        notes at the foot of the document; "margin" projects each note into a
        margin column beside its marker (Tufte sidenotes). Where notes COLLECT
        (per-note end/foot/side; per-section or per-chapter) is the per-note
        `placement` kwarg plus `note-scope`, not this attribute — see <note>.
content:
  shape:
    - element: article-front
      required: false
    - element: article-body
      required: false
    - element: article-back
      required: false
title_extraction: false
jats_counterpart:
  element: article
  notes: |
    JATS <article> wraps <front>, <body>, and <back>. Enscribe uses
    <article-front>, <article-body>, <article-back> as parallel custom
    elements. The mapping is direct. JATS's article-type attribute (with
    values like research-article, review-article, editorial, etc.) is
    not currently set by enscribe — sub-classification within the
    article category is deferred until a JATS-export slice needs it.
shorthand_examples:
  - source: |
      <meta type=article>
        <title | The Effect of Elephants on Climate>
        <author | Jane Goodall>
        <date | 2024-03-15>
      </meta>

      <section | Introduction>
      The paper begins here.

      <section | Conclusion>
      The paper concludes here.
    ehtml: |
      <article>
        <article-front>
          <title-block data-document-type="article">
            <article-title><h1>The Effect of Elephants on Climate</h1></article-title>
            <author><name>Jane Goodall</name></author>
            <date>2024-03-15</date>
          </title-block>
        </article-front>
        <article-body>
          <section>
            <section-title><h2>Introduction</h2></section-title>
            <p>The paper begins here.</p>
          </section>
          <section>
            <section-title><h2>Conclusion</h2></section-title>
            <p>The paper concludes here.</p>
          </section>
        </article-body>
      </article>
    notes: |
      Typical authoring path: <meta type=article> at the top with no
      <article> wrapper. The structural plugin generates the <article>
      container and the three region wrappers. <title> in <meta> is
      promoted to <article-title>; <meta> itself survives inside
      <article-front>.
  - source: |
      <section | Introduction>
      The introduction.

      <section | Conclusion>
      The conclusion.
    ehtml: |
      <article>
        <article-body>
          <section>
            <section-title><h2>Introduction</h2></section-title>
            <p>The introduction.</p>
          </section>
          <section>
            <section-title><h2>Conclusion</h2></section-title>
            <p>The conclusion.</p>
          </section>
        </article-body>
      </article>
    notes: |
      No <meta> and no <article> declared. The structural plugin assumes
      article-shaped (the default) and wraps the sections in an implicit
      article. <article-front> is omitted because there's no metadata.
interpreter_strategy: schema
related_plugins:
  - name: enscribeArticleStructuring
    runs_before: enscribeInterpreter
    purpose: |
      Reads <meta type=article> (or <meta> with no type, defaulting to
      article) and generates the <article> wrapper plus
      <article-front>/<article-body>/<article-back> regions. Promotes
      <title>/<subtitle> in <meta> to <article-title>/<article-subtitle>.
      An <article> the author writes is shown as typed by the reader
      (source_position: none). See notes/specs/pipeline.md for the full pipeline.

---

# `<article>`

An article represents a single self-contained piece of writing intended to be read as one document. Research papers, journal articles, blog posts, reports, memos. The most common top-level container in enscribe.

## Semantic intent

`<article>` is the canonical container for a single-document deliverable. Use it for any piece of writing that stands on its own and isn't part of a larger work. Compare:

- `<article>` — a single self-contained document.
- `<book>` — a multi-part work containing book-parts.
- `<book-part>` — a chapter, named part, or appendix within a book.

When in doubt, it is an article: the default for most academic and editorial writing, and the kind of a document whose `<meta>` names none.

## How `<article>` is produced

`<article>` is a real eHTML element that appears in output, but it's typically *generated by the structural plugin* rather than authored as a wrapper. The typical authoring path is:

```
<meta type=article>
  <title | The Title>
  <author | ...>
</meta>

(section content, figures, paragraphs)
```

`enscribeArticleStructuring` reads `<meta type=article>` (or `<meta>` with no type — the default is `article`) and generates:

- The outer `<article>` element.
- `<article-front>` wrapping the original `<meta>`.
- `<article-body>` wrapping the section content.
- `<article-back>` wrapping back-matter (bibliography, note-list, etc.), if any.

Authors don't typically write `<article>` directly. The meta-driven path is preferred because changing document type is a single kwarg edit.

## An `<article>` the author writes

The structuring makes the `<article>` around a document from its `<meta>`, and an author does not write one: there are
no `<article>` or `<book>` blocks (Ariel, 31 December 2026, 18:47: "If document type is set in meta, then there is no
need for an `<article>` tag."). No place reads an `<article>` (`source_position: none`; `shape-tokens.md`, "Where an
element sits"): the reader shows every one an author writes as typed where it stands, at the top of a file and in any
tag's words, a quotation, a list item, a line of text or a box, and the run says it in one sentence, at the tag (but
in a box, below):
`article — not read; shown as typed. Write <meta article> instead.` (kind `enscribe:not-read`; the entry's `written_as`;
reply 106 to session 42, and design-typed-in-the-reader-1, accepted in reply 111). So it is however the tag is written:

- `<article #my-paper numbering-style=roman>` on a line of its own, with no closing tag: its characters are shown, and
  its id and settings are not read. Before, the run said only that the tag had no closing tag.
- `<article | The Title>`: shown as typed, its words with it. Before, the words became the document's `<article-title>`,
  and its tab showed the file's name (#1136).
- `<article>` written around words, `<article>…</article>`: the tag and its closer are shown as typed, and the words
  between them are read where they stand, as if the two tags were not there: a section there is the document's
  section, and a chapter inside a `<book>` … `</book>` is the book's chapter. The closer says nothing of its own. Before,
  the words were read inside the shown tag, so such a chapter was none of the book's; and before that, they were taken
  as the title, and lost where the `<meta>` gave one.
- `<article>` anywhere else (in a tag's words, a quotation, a list item, a line of text): the same sentence. Before,
  one at the top of a file was said in another sentence than one elsewhere (`meta:kind-outside` at the top, "An
  `<article>` stands at the top of a file" elsewhere).
- `<article>` in a box (`<minipage>`): shown as typed, but the run does not say it, because a box's words are read in a
  run of their own, whose warnings are lost, as every sentence the reader says there is (#958).

An `<article>` gives the document no title: a title is written in its `<meta>` and only there (`title.md`, "A title is
written in one place"). Its kind is `<meta>`'s first word or its `type=`: `<meta article>`, `<meta type=article>`, or
no `<meta>` at all, which is an article. In a document written in HTML, the root tag `<emd-article>` says the kind
(`ehtml-spelling.md`, "A document"): it is the document, and no tag inside it.

## Required structure

`<article>` contains three structural regions, mirroring JATS:

- `<article-front>` — front matter: `<meta>` (which holds the article's descriptive metadata).
- `<article-body>` — the main content: sections, paragraphs, figures.
- `<article-back>` — back matter: bibliography, notes, data, config.

All three are generated by the structural plugin from the author's input. Authors can also place `<data>` or `<config>` blocks explicitly in front matter if they prefer.

## Attributes

An author writes no settings on an `<article>`, because an author does not write the tag ("An `<article>` the author writes"). The two settings this entry lists are not read on it. `numbering-style` is not used yet. The notes' **render mode**, `bottom` (the default: notes at the foot of the document) or `margin` (Tufte sidenotes, #33), is set with `<config note-position=margin />` (`config.md`). Where notes *collect* (per-note `end`/`foot`/`side`, and per section or per chapter) is the per-note `placement` kwarg and `note-scope`: see [`<note>`](note.md).

Sub-classification within the article category (research-article, review-article, editorial, letter, etc.) is not currently exposed as an attribute. JATS export will need this distinction eventually; the kwarg will be added back at that point.

## JATS mapping

| enscribe | JATS |
|-----------|------|
| `<article>` | `<article>` |
| `<article-front>` | `<front>` (specifically `<article-meta>` inside) |
| `<article-body>` | `<body>` |
| `<article-back>` | `<back>` |
| `<article-title>` | `<article-title>` (inside `<title-group>` in `<article-meta>`) |

JATS's `article-type` attribute (research-article, review-article, etc.) is not currently populated; sub-classification is deferred.

The `numbering-style` and `note-position` kwargs are enscribe-specific (they describe rendering preferences, not JATS-standard metadata). They're preserved as `data-*` attributes for downstream processors but not exported to JATS.

## Authoring patterns

**Minimal article (sections only).**

```
<section | Introduction>
The introduction.

<section | Conclusion>
The conclusion.
```

No `<meta>` and no `<article>`. The structural plugin assumes article-shaped (the default) and wraps the sections in an implicit article.

**Typical article with metadata (meta-driven).**

```
<meta type=article>
  <title | The Effect of Elephants on Climate>
  <author | Jane Goodall>
  <date | 2024-03-15>
</meta>

<section | Introduction>
The introduction.
```

The preferred authoring path. `<meta type=article>` declares the document type; the structural plugin generates `<article>`/`<article-front>`/`<article-body>`/`<article-back>` around the content. `<title>` is promoted to `<article-title>`.

(Two explicit forms stood here, `<article #my-paper numbering-style=roman>` and a fully explicit
`<article>` with its front, body and back written out. Neither did what it said: the structuring never read the
written tag's id or settings. Both are now shown as typed. See "An `<article>` the author writes".)

## Render-mode lowering

In semantic mode (the default), `<article>` and its children remain as eHTML elements with explicit semantics. Render-mode lowering of the article structure to plain HTML (`<article-front>` → `<header>`, `<article-title>` → `<h1>`, etc.) is a future, unbuilt feature ([#40](https://github.com/enscribejs/enscribe/issues/40)) specified in [`notes/specs/render-mode.md`](../../../../notes/specs/render-mode.md).

## See also

- [`<book>`](book.md) — for multi-part works.
- [`<book-part>`](book-part.md) — for chapters, parts, appendices within books.
- [`<meta>`](meta.md) — for document metadata.
- [`<section>`](section.md) — for content divisions within an article body.
