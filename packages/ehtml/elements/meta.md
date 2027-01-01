---
semantic_role: meta
html_name: emd-meta
category: structured-data-containers
source_position: top
occurs: once
semantic_family: declarations-and-metadata
html_output:
  element: title-block
  is_html_native: false
  default_attributes: {}
  notes: |
    The page writes <meta> as <title-block>, the document's or the book
    part's title block (#878). HTML's own <meta> is a void element, used for
    character encoding and the like: a browser ends it at once and moves the
    title out of it. <meta> is a structured container for descriptive
    metadata — information about what the document is. Operational and
    configuration content lives in <data> and <config>, respectively.
enscribe_attributes:
  id:
    maps_to: id
  classes:
    maps_to: class
    notes: |
      On a website's <meta>, the classes go on the top bar's brand, which shows
      the <meta>'s title and icon: `<meta type=website icon=assets/mark.svg .logo>`
      marks the icon as a one-colour mark, drawn light on a dark page, the same
      marking as a picture on a page (render-quality RQ-FRM-S8, #829).
  kwargs:
    title:
      summary: "The document's title; like the text, it can hold mathematics, links and citations."
      role: content
      lifts_to_child: title
      notes: |
        The document's title; like the words of the text, it can hold mathematics, emphasis, code, a link, a citation or a reference (#515). `title="On the $L^2$ norm"` is read
        as the same words in a <title> child are (notes/specs/recursive-content-spec.md, "Attributes that are content"), and the structuring makes the
        child the document's own title (<article-title>, <book-title>). Its plain
        words name the browser's tab. It is retired (Ariel, 31 December 2026:
        "Yes" to writing a title always as a <title> tag; retired_spellings,
        below): read as the <title> tag with a run warning until 0.7.0.
    subtitle:
      summary: "The document's subtitle; like the text, it can hold mathematics, links and citations."
      role: content
      lifts_to_child: subtitle
      notes: |
        The document's subtitle; like the words of the text, it can hold mathematics, emphasis, code, a link, a citation or a reference, as the title can.
    type:
      summary: "The kind of document, which decides its structure; an unknown kind is said, and the document is read as an article."
      maps_to: data-document-type
      values: [article, book, book-part, website]
      default: article
      notes: |
        Declares the document class. Resolved ONCE before structuring by
        enscribeDocTypeResolve: the value is validated against this set, stored on
        file.data, and an explicitly-set unknown type (a typo, an unbuilt class) is
        reported with a non-fatal diagnostic and falls back to "article"
        (always-renders). The structural plugins (enscribeArticleStructuring /
        enscribeBookStructuring) read the resolved class to decide which eHTML
        wrapper to generate around the document:
        type=article → <article> with <article-front>/<article-body>/<article-back>;
        type=book → <book> with <book-front>/<book-body>/<book-back>;
        type=book-part → <book-part> containing <meta> and body content directly
        (no nested front/body/back wrappers).
        type=website → no eHTML wrapper; enscribeWebsiteStructuring builds a nav
        model on file.data from the master's <nav> (#246). HTML render only — no
        JATS/BITS (a site is not a scholarly document).
        Default is "article" — the most common case. An absent type kwarg is the
        normal article case: silent default, no diagnostic.
        The kind may be written as the first word of <meta>, as <table csv> is
        written (Ariel, 31 December 2026): <meta book> is <meta type=book>, and
        <meta article>, <meta book-part> and <meta website> are the others. Both
        stand. A first word that is no kind is said as an unknown type=
        is. The gate reads the word as type=, so every step after it reads
        type=, and `enscribe lift` writes type=.
    book-part-type:
      summary: "The kind of book part a file written with `type=book-part` is, such as a preface or an appendix; other documents leave it out."
      maps_to: book-part-type
      values: [chapter, part, introduction, conclusion, other, preface, foreword, dedication, appendix, glossary, colophon, afterword]
      default: chapter
      notes: |
        For a single-file book-part (type=book-part) only: sets the
        book-part-type on the generated <book-part> wrapper (#176). This is how
        a standalone book-part file declares whether it is an appendix, preface,
        etc. — a single-file appendix needs book-part-type=appendix (#100), so it
        is not always "chapter". Read by enscribeBookStructuring; allowlisted but
        not lifted (a structural kwarg, like type — it configures the wrapper, it
        is not a descriptive <meta> field). Default "chapter" when unset. An
        unknown value is reported with a non-fatal diagnostic and the document
        still renders (always-renders). Ignored on type=article / type=book
        documents, which route their book-parts by the <chapter> / <appendix> /
        … shorthand instead.
    icon:
      summary: "The path or web address of the icon in a website's top bar; articles and books leave it out."
      file: shown
      maps_to: data-icon
      notes: |
        Optional brand icon for a website's top bar (#246): the path or URL of the
        site icon, read by the website chrome (S2). Descriptive metadata, like the
        title; ignored by article/book documents. The brand NAME is <meta>'s title —
        there is no in-header <icon>/<title> tag.
    slug:
      summary: "The page's lasting name on a website, which makes its address and which links name; with none, it is made from the title."
      maps_to: data-slug
      notes: |
        The page's stable public SLUG (#289) — its identity, independent of title
        and of where it sits in a website's <nav>. A website builder uses it to form
        the page's URL and to resolve <a {slug}> internal links; reorganizing the
        menu moves only the URL, while authored links re-resolve untouched. Optional:
        when absent the slug is derived from the <meta> title (slugifyPage). The value
        is normalized by the same rule (website.md, "What a slug keeps"): lower case,
        the letters and digits of every script kept, what shows nothing left out,
        a run of anything else one `-`,
        so `slug=Foo_Bar` becomes `foo-bar` and `slug=Ελληνικά` becomes `ελληνικά`
        — author the matching <a foo-bar> link in that normalized form. Slugs are
        unique site-wide. Under the #404 routing invariant a cross-page reference's
        URL is a pure function of its target's owning page and this slug (computed
        before any page is written), so `slug` is the load-bearing
        pinned page identity — the tier-1 slug the builder reads first, ahead of the
        title-derived fallback. Descriptive metadata, like icon; ignored by
        article/book documents read on their own.
retired_spellings:
  - written: title=
    now: '<title>'
    until: 0.7.0
  - written: author=
    now: '<author>'
    until: 0.7.0
  - written: date=
    now: '<date>'
    until: 0.7.0
  - written: doi=
    now: '<doi>'
    until: 0.7.0
  - written: license=
    now: '<license>'
    until: 0.7.0
  - written: lang=
    now: '<lang>'
    until: 0.7.0
  - written: version=
    now: '<version>'
    until: 0.7.0
  - written: keywords=
    now: '<keywords>'
    until: 0.7.0
content:
  shape:
    - element: title
      required: false
      contains: [inline]
    - element: subtitle
      required: false
      contains: [inline]
    - element: author
      required: false
      multiple: true
    - element: editor
      required: false
      multiple: true
    - element: date
      required: false
      multiple: true
    - element: keywords
      required: false
    - element: abstract
      required: false
      notes: |
        The fields below are those an author writes straight into a <meta>, beside the ones its settings become
        (shape-tokens.md, "What a holder names"): an abstract, a title under its document's own name, an
        author's affiliation, ORCID and email when the document has one author, and the document's identifiers.
    - element: book-title
      required: false
    - element: book-subtitle
      required: false
    - element: article-title
      required: false
    - element: article-subtitle
      required: false
    - element: book-part-title
      required: false
    - element: book-part-subtitle
      required: false
    - element: affiliation
      required: false
    - element: orcid
      required: false
    - element: email
      required: false
    - element: doi
      required: false
    - element: license
      required: false
      multiple: true
      notes: |
        A document may carry more than one licence, such as one for its words and one for its
        code; each stands at the end of the page, and JATS's <permissions> holds each (#921).
    - element: lang
      required: false
    - element: version
      required: false
    - element: publication-date
      required: false
    - element: subject
      required: false
      multiple: true
      notes: |
        A document may have several subject classifications, each its own <subject> (subject.md).
  notes: |
    The structured-child content above is how <meta> is written. The
    fields written as settings on the <meta> tag itself, <meta title="..."
    author="..." doi="...">, are retired spellings (retired_spellings,
    above; Ariel, 1 January 2027, reply 40-122): they are still read as the
    tags, with a run warning, until 0.7.0. The reading lifts title= and
    subtitle= (settings that are content); the normalize-to-canonical gate
    lifts the others. subtitle= is not retired: it has no ruling yet.
    Unknown kwargs are dropped with a diagnostic;
    <config>-shaped kwargs (e.g. citation-style) on <meta> get a
    "did you mean <config>?" misuse hint.

    NOTE on <abstract>: an <abstract> is an element of its own, with
    its own entry (abstract.md). It stands at the top of a file, or in
    the <meta>, which names it among the tags an author writes there
    (shape-tokens.md, "What a holder names"). The setting `abstract=`
    on <meta> is NOT in the allowlist and is dropped with a diagnostic:
    write the abstract as an <abstract> tag.
jats_counterpart:
  element: 'article-meta, book-meta, or book-part-meta'
  notes: |
    The JATS mapping depends on the document type (driven by <meta>'s
    type kwarg, or by the surrounding container if <meta> is nested):
      type=article (or default) → <article-meta> inside <front>
      type=book → <book-meta> inside <book-front>
      type=book-part → <book-part-meta> inside <book-part>
    At eHTML the element is always <meta>; the exporter constructs
    the type-specific JATS container and the surrounding region wrappers
    (<front>, <book-front>, <book-part>) at export time.
shorthand_examples:
  - source: |
      <meta type=article>
        <title | The Effect of Elephants on Climate>
        <author | Jane Goodall>
        <date | 2024-03-15>
      </meta>

      <section | Introduction>
      The paper begins.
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
            <p>The paper begins.</p>
          </section>
        </article-body>
      </article>
    notes: |
      Author writes <meta type=article> at the top with no <article>
      wrapper. The structural plugin reads type=article and generates:
        - the <article> container
        - <article-front> wrapping the original <meta>
        - <article-body> wrapping the section content
      <title> is promoted to <article-title> as the first child of <meta>.
      <meta> itself survives in the output, inside <article-front>; the page
      writes it as <title-block>.
  - source: |
      <meta type=book>
        <title | A Natural History of Elephants>
        <author | Jane Goodall>
      </meta>

      <chapter | Origins>
      Content.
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
            <p>Content.</p>
          </book-part>
        </book-body>
      </book>
    notes: |
      type=book generates the book-shaped wrapper instead. Changing the
      single kwarg switches the entire output structure. Each book-part
      contains its own <meta> with <book-part-title>; no <book-part-meta>
      wrapper.
interpreter_strategy: schema
related_plugins:
  - name: enscribeArticleStructuring
    purpose: |
      When <meta type=article> (or <meta> with no type, defaulting to
      article) is present, generates the <article> wrapper plus
      <article-front>/<article-body>/<article-back> regions; promotes
      <title>/<subtitle> in <meta> to <article-title>/<article-subtitle>;
      places <meta> inside <article-front>. See notes/specs/pipeline.md.
  - name: enscribeBookStructuring
    purpose: |
      When <meta type=book> or <meta type=book-part> is present (or
      via shorthand expansions like <chapter>), generates the
      <book>/<book-part> wrapper. For books: also generates
      <book-front>/<book-body>/<book-back>. For book-parts: <meta> and
      body content sit directly inside <book-part> with no nested region
      wrappers. See notes/specs/pipeline.md.

---

# `<meta>`

Document-level descriptive metadata. Holds title, author, date, abstract — content *about* the document. Tells the reader what the document is.

## Semantic intent

`<meta>` is enscribe's structured container for descriptive metadata, parallel to HTML's `<head>`, RMarkdown's YAML frontmatter (the descriptive parts), or JATS's `<article-meta>` and `<book-meta>`.

The element is for **descriptive content only**: the document's title, who wrote it, when it was published, what it's about (abstract, keywords). Anything that helps a reader orient before reading.

For other kinds of non-narrative content, enscribe uses dedicated elements:

- **`<data>`** — referenced resources (inline bibliography blocks, embedded image data, lookup tables). Tells the document where to find supporting material.
- **`<config>`** — build and render configuration (output format, citation style, stylesheets, themes). Tells the build system how to process the document.

Splitting these concerns into distinct elements keeps `<meta>` reading-friendly and prevents technical configuration from cluttering descriptive metadata.

## Where `<meta>` appears

`<meta>` is placed at the top of the document. Its `type` declares the document type, written `type=book` or as its first word, `<meta book>` (Ariel, 31 December 2026: "If document type is set in meta, then there is no need for an <article> tag"; the word as for `<table csv>`, `notes/specs/shorthand-syntax.md`, "A positional word's named spelling"); the structural plugin reads this and generates the appropriate eHTML wrapper structure around the content. The first step that reads the kind (`classifyDocType`, `lib/classify-doc-type.js`) reads the word, and the gate writes it as `type=`, so the steps after it read `type=` as before.

The typical authoring path:

```
<meta type=article>
  <title | ...>
  <author | ...>
</meta>

(body content)
```

The structural plugin produces:

```html
<article>
  <article-front>
    <title-block data-document-type="article">
      <article-title>...</article-title>
      <author>...</author>
    </title-block>
  </article-front>
  <article-body>(body content)</article-body>
</article>
```

`<meta>` survives in the output — it isn't dissolved or replaced. The structural plugin wraps it in the appropriate region (`<article-front>`, `<book-front>`) but leaves the element itself intact. The page writes it as `<title-block>`: HTML's own `<meta>` holds nothing, so a browser would move the title out of it (#878).

Inside book-parts (`<book-part>`), `<meta>` sits directly as a child of the book-part (no nested `<book-part-front>` wrapper). For chapters authored via the `<chapter | Title>` shorthand, the structural plugin creates `<meta>` to hold the promoted `<book-part-title>`.

## Type kwarg and title promotion

The `type` kwarg drives both the wrapper generation and the title-element promotion:

| `<meta type=...>` | Wrapper generated | `<title>` promotes to |
|-------------------|-------------------|-----------------------|
| `article` (default) | `<article>` + `<article-front>`/`<article-body>`/`<article-back>` | `<article-title>` |
| `book` | `<book>` + `<book-front>`/`<book-body>`/`<book-back>` | `<book-title>` |
| `book-part` | `<book-part>` (no nested regions) | `<book-part-title>` |

Same mapping for `<subtitle>` → `<article-subtitle>` / `<book-subtitle>` / `<book-part-subtitle>`.

When `type=book-part`, the **`book-part-type`** kwarg sets the kind of book-part on the generated `<book-part>` wrapper — `<meta type=book-part book-part-type=appendix>` authors a standalone appendix file, for instance. Values are the BITS set (`chapter` — the default — `part`, `introduction`, `conclusion`, `other`, `preface`, `foreword`, `dedication`, `appendix`, `glossary`, `colophon`, `afterword`); an unrecognized value is diagnosed but still renders (#176). This applies only to the single-file book-part case; inside a `<meta type=book>` document, book-parts take their type from the `<chapter>` / `<appendix>` / … shorthand instead (see `book-part.md`).

An `<article>` an author writes gives no title (`article.md`); the title is the `<meta>`'s.

## Title authoring: one path

A document's title is written as a `<title>` in its `<meta>`, and only there (Ariel, 31 December 2026; `title.md`, "A
title is written in one place"):

```
<meta type=article>
  <title | My Title>
</meta>

<section | Body>
```

A `<meta>` block is required for a title. What happens to a title written another way:

- **A `<title>` outside `<meta>`**, at the top of the file, is shown as typed where it stands, and the run says that a
  title goes in `<meta>` (`meta:title-outside`).
- **`<article | My Title>`** gives no title: like every `<article>` and `<book>` an author writes, it is shown as
  typed, and the run says that the kind is the `<meta>`'s (`meta:kind-outside`; `article.md`).
- **A part's file that titles itself in its `<meta>`, named by an entry that titles it too**
  (`<chapter src=one.emd | One>`): the entry's title stands; the file's is shown as typed at the top of the part, and the
  run says so (`assembly:second-title`).
- **Two `<title>`s in one `<meta>`:** the first is the title; each further one is shown as typed, and the run says so
  (`enscribe:allowed-once`; `title.md`). A `<title>` and a `<book-part-title>` in one `<meta>` still show the second
  under the first, said (`meta:second-title`).
- **No title:** the document is untitled. Nothing is said: an untitled draft is no mistake.

## Content

`<meta>` contains structured descriptive metadata fields. The vocabulary recognizes:

- `<title>` — document title.
- `<subtitle>` — document subtitle.
- `<author>` — author. `<author>` is itself a structured-data-container tag (parallel to `<meta>`): it accepts both a kwarg form (`<author name="…" orcid="…" +corresponding>`) and a child-tag form (`<author><name | …><affiliation | …><orcid | …><email | …></author>`); the kwarg form lifts to the child-tag form at the normalize-to-canonical gate. eHTML `<author>` bears child tags plus the `+corresponding` flag. Multiple authors are sibling `<author>` elements inside `<meta>`. See [`<author>`](author.md) and `DESIGN.md` §"Structured-data-container tags."
- `<editor>` — editor (multiple allowed; common in edited volumes).
- `<date>` — date (multiple allowed; type kwarg distinguishes publication, submission, etc.).
- `<doi>`, `<license>`, `<lang>`, `<version>`, `<keywords>` — additional document-descriptive metadata. The kwarg forms (`doi=`, `license=`, etc.) lift to these child tags at the gate; the child-tag forms are authored directly. (Vocabulary entries for the names without existing `.md` files in `packages/ehtml/elements/` are filed as findings in GitHub Issues.)

**`<abstract>`** is its own tag, with its own entry (`abstract.md`): an author writes it at the top of the file or in the `<meta>`, which names it; a setting `abstract=` is not read. **Not in `<meta>`:** operational content (configuration, references) does not go in `<meta>`; it goes in `<config>` or `<data>` respectively. A `<config>` or a `<data>` written inside a `<meta>` is not read: it is shown as typed, and the run says so at its line. **One `<meta>` in a file:** a second `<meta>` at the top of the file is shown as typed, and the run says so; the first one stands.

## What does NOT go in `<meta>`

The following belong elsewhere:

| Content | Goes in |
|---------|---------|
| Inline bibliography blocks (`<library>`) | `<data>` |
| Embedded image data | `<data>` |
| Lookup tables for cross-references | `<data>` |
| Output format specification | `<config>` |
| Citation style | `<config>` |
| Stylesheet references | `<config>` |
| Theme settings | `<config>` |
| Build-time settings | `<config>` |

Putting these in `<meta>` would clutter the descriptive metadata and confuse the structural responsibilities. The split is intentional.

## JATS mapping

`<meta>` maps to one of three JATS containers depending on the document type (driven by the `type` kwarg or by the surrounding wrapper). The JATS exporter constructs the type-specific JATS container and the surrounding region wrappers at export time.

| enscribe | JATS |
|-----------|------|
| `<meta type=article>` (in `<article>`) | `<article-meta>` (inside `<front>`) |
| `<meta type=book>` (in `<book>`) | `<book-meta>` (inside `<book-front>`) |
| `<meta type=book-part>` (in `<book-part>`) | `<book-part-meta>` (inside `<book-part>`) |
| `<title>` (in meta) | `<article-title>` or `<book-title>` |
| `<subtitle>` (in meta) | `<subtitle>` (inside `<title-group>`) |
| `<author>` | `<contrib contrib-type="author">` |
| `<editor>` | `<contrib contrib-type="editor">` |
| `<date>` | `<pub-date>` or `<date>` (inside `<history>`) depending on type |
| `<abstract>` | `<abstract>` |

## Render-mode lowering

In semantic mode, `<meta>` and its children are preserved as eHTML elements.

In render mode (browser display), `<meta>` lowers to HTML `<head>` content:

| eHTML in `<meta>` | HTML `<head>` |
|--------------------|---------------|
| `<title>` | `<title>` |
| `<subtitle>` | `<meta name="subtitle" content="...">` |
| `<author>` | `<meta name="author" content="...">` |
| `<date>` | `<meta name="date" content="...">` |

The metadata appears both in HTML's `<head>` (for browser tooling, sharing, indexing) and may also be displayed as a title page or article header in the document body, depending on rendering style.

## Authoring patterns

**Minimal metadata (default article).**

```
<meta>
  <title | The Document Title>
</meta>

<section | Body>
Content.
```

`type` defaults to `article`; the structural plugin generates an `<article>` wrapper.

**Common scholarly metadata.**

```
<meta type=article>
  <title | The Effect of Elephants on Climate>
  <author | Jane Goodall>
  <author | David Attenborough>
  <date type=publication | 2024-03-15>
  <abstract |
    This paper presents evidence that elephant populations significantly
    affect regional climate patterns through their role in shaping
    vegetation and carbon storage.
  >
</meta>

<section | Introduction>
The paper begins.
```

**Edited volume (book).**

```
<meta type=book>
  <title | Selected Topics in Conservation Biology>
  <editor | The Editor>
  <date type=publication | 2024>
</meta>

<chapter | First Chapter>
<author | Chapter Author>
Chapter content.
```

Switching the volume from article to book is a single kwarg edit on `<meta>` — the structural plugin generates the book-shaped output instead.

The book has an editor; each chapter has its own author.

## Design context

This element's role is governed by two `DESIGN.md` directions
(§"Design directions (discovered through implementation)"):

- **"`<meta>` is for metadata; `<config>` is for options"** —
  `<meta>` holds metadata that appears in or shapes the rendered
  document (title, author, date, affiliations, abstract). Blurring
  with `<config>` would produce silent failure (a title placed in
  `<config>` would simply vanish).
- The kwarg-form ↔ child-tag-form equivalence (`title="X"` versus
  `<title>X</title>`) is the **"Caption-bearing elements support
  two equivalent forms"** direction generalized to structured-data
  containers. The normalize-to-canonical gate's `liftStructuredKwargs`
  is the implementation; `<meta>` is one of the two registered
  structured elements (with `<author>`).

## See also

- [`<data>`](data.md) — for resources referenced by the document but not displayed inline.
- [`<config>`](config.md) — for build and render configuration.
- [`<title>`](title.md), [`<author>`](author.md), [`<date>`](date.md), [`<abstract>`](abstract.md) — descriptive metadata children.
- [`<article>`](article.md), [`<book>`](book.md) — containers that hold metadata.
