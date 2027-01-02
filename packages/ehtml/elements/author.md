---
semantic_role: author
html_name: emd-author
category: structured-data-containers
source_position: named
semantic_family: declarations-and-metadata
carries: []
body: text
from: [written]
shown: in-place
html_output:
  element: author
  is_html_native: false
  default_attributes: {}
enscribe_attributes:
  id:
    maps_to: id
  classes:
    maps_to: class
  booleans:
    corresponding:
      summary: "Whether this author is the corresponding author."
      maps_to: corresponding
      default: false
      notes: |
        Marks this author as the corresponding author (JATS
        contrib corresp="yes"). A flag, kept with the tag's flags and
        written `corresponding` on the canonical eHTML <author>; never
        lifted to a child tag. Written +corresponding (or
        corresponding=true); a bare corresponding sets nothing, and is
        said (shorthand-syntax.md, "Boolean argument naming").
  kwargs:
    name:
      summary: "The author's name, the same as a `<name>` inside the `<author>`."
      lifts_to_child: name
      notes: |
        The author's name. Authored as a kwarg, lifted at the
        normalize-to-canonical gate to a <name> child tag. Equivalent
        to authoring <name | ...> inside the <author>'s child-tag form.
    affiliation:
      summary: "The institution the author belongs to, the same as an `<affiliation>` inside the `<author>`."
      lifts_to_child: affiliation
      notes: |
        Author's institutional affiliation. Lifts to <affiliation>.
    orcid:
      summary: "The author's ORCID identifier, the same as an `<orcid>` inside the `<author>`."
      lifts_to_child: orcid
      notes: |
        Author's ORCID identifier (e.g., 0000-0000-0000-0000). Lifts
        to <orcid>.
    email:
      summary: "The author's email address, the same as an `<email>` inside the `<author>`."
      lifts_to_child: email
      notes: |
        Author's contact email address. Lifts to <email>.
content:
  shape:
    - element: name
      required: false
      contains: [inline]
    - element: affiliation
      required: false
      multiple: true
    - element: orcid
      required: false
    - element: email
      required: false
      multiple: true
  notes: |
    <author> is a structured-data-container tag (parallel to <meta>;
    see DESIGN.md §"Structured-data-container tags"). It accepts two
    equivalent authoring forms: kwargs (scalar fields) and child tags
    (structured fields). The normalize-to-canonical gate lifts the
    kwarg form to the canonical child-tag form per this element's lift
    spec (the shared mechanism: DESIGN.md §"Structured-data-container
    tags"). The eHTML canonical shape carries child tags plus the
    corresponding flag.

    An author's own words are its name: everything it holds that is not
    one of its fields (pipe content, `<author | Jane Goodall>`, or a
    paragraph of words in the long form). The gate puts them into a
    <name> child, as it does with name=, so every author's name is a
    <name>, whichever way it was written (#976, reply 71 to session
    39). The name stands first. An author that holds a <name> already
    keeps any other words where they stand.

    An unrecognized child tag inside <author> produces an informative
    diagnostic (warn, not error — the always-renders pattern).
jats_counterpart:
  element: 'contrib contrib-type="author"'
  notes: |
    JATS uses <contrib contrib-type="author"> for authors. The structural
    JATS form uses <name><given-names>...</given-names><surname>...</surname></name>
    inside <contrib>. Enscribe's <name> is a single unparsed string
    matching JATS's <string-name>; the exporter elects to emit
    <string-name> verbatim or decompose it into <surname>/<given-names>
    per the target schema's requirements. <affiliation>, <orcid>,
    <email> map to JATS <aff>, <contrib-id contrib-id-type="orcid">,
    and <email> respectively. +corresponding becomes corresp="yes" on
    the <contrib> element.
shorthand_examples:
  - source: '<author | Jane Goodall>'
    ehtml: |
      <author><name>Jane Goodall</name></author>
    notes: |
      The casual form. The pipe content is the author's name: the gate
      puts it into a <name> child, as it does with name=, so this form
      gives the same <author> as the child-tag form below. `enscribe
      lower` writes an author that holds only its name back in this
      form.
  - source: '<author name="Jane Goodall" orcid="0000-0001-2345-6789" affiliation="Cambridge University" +corresponding />'
    ehtml: '<author corresponding><name>Jane Goodall</name><orcid>0000-0001-2345-6789</orcid><affiliation>Cambridge University</affiliation></author>'
    notes: |
      Kwarg form. Each lifted kwarg becomes a child tag at the gate;
      +corresponding stays a flag on the canonical eHTML <author>.
  - source: |
      <author +corresponding>
        <name | Jane Goodall>
        <affiliation | Cambridge University>
        <orcid | 0000-0001-2345-6789>
        <email | jane@example.com>
      </author>
    ehtml: '<author corresponding><name>Jane Goodall</name><affiliation>Cambridge University</affiliation><orcid>0000-0001-2345-6789</orcid><email><a href="mailto:jane@example.com">jane@example.com</a></email></author>'
    notes: |
      Child-tag form. The canonical eHTML shape. Both this form and
      the equivalent kwarg form above produce the same eHTML output.
  - source: |
      <meta>
        <author | Jane Goodall>
        <author | David Attenborough>
        <author +corresponding | Charles Darwin>
      </meta>
    ehtml: '<title-block><author><name>Jane Goodall</name></author><author><name>David Attenborough</name></author><author corresponding><name>Charles Darwin</name></author></title-block>'
    notes: |
      Multiple authors are sibling <author> elements inside <meta>.
      The third is the corresponding author. JATS export groups them
      as <contrib-group>.
interpreter_strategy: schema
---

# `<author>`

A document author. `<author>` is a structured-data-container tag — it accepts both a kwarg form and a child-tag form, both reducing to the same eHTML child-tag shape.

## Semantic intent

`<author>` represents one author of a document. Multiple authors are sibling elements; their order reflects authorship order (first author first, etc.).

The element is the canonical home for structured author metadata: the author's name, institutional affiliation, ORCID identifier, contact email, and the corresponding-author marker. Both casual and rigorous authoring are supported:

- **Casual:** a single pipe content (`<author | Jane Goodall>`) is the author's name. The gate puts it into a `<name>` child.
- **Rigorous:** explicit child tags (`<name>`, `<affiliation>`, `<orcid>`, `<email>`) for scholarly-publishing metadata.
- **Kwarg shorthand:** the same structured fields authored as kwargs (`<author name="…" orcid="…">`) — the gate lifts these to child tags.

## Why structured

`<author>` was previously documented as a flat element (the author's name as the only content, with scholarly metadata deferred to the JATS export boundary). That stance was superseded — structured author data is an eHTML obligation the alpha release ships, not a JATS-export concession. The shared structured-element infrastructure (see `DESIGN.md` §"Structured-data-container tags") gives `<author>` the same kwarg/child-tag duality `<meta>` has.

## Authoring patterns

**Simplest form (backward-compatible).**

```
<author | Jane Goodall>
```

The pipe content is the author's name. The gate puts it into a `<name>` child, first, as it does with `name=`, so this form and the child-tag form below give the same `<author>`. (`name=` holds plain text: its words are not read for markup.) Markup and a note in the name stay in the name: `<author | <i>Tarun</i> Banerjee<note | Now at the University of York.>>` is a `<name>` that holds the italics and the note. A name written beside an attribute is the same name: `<author affiliation="University of Leeds" | Imogen Farrow>` gives `<name>Imogen Farrow</name>`, then `<affiliation>`. `enscribe lower` writes an author that holds only its name back in this form (`lift-lower-round-trip.md`, "Captions, titles and names").

**Kwarg form (self-closing).**

```
<author name="Jane Goodall" orcid="0000-0001-2345-6789" affiliation="Cambridge University" +corresponding />
```

Each lifted kwarg becomes a child tag at the gate. `+corresponding` is a flag, and stays a flag on the canonical eHTML `<author>` (it is not lifted to a child tag).

**The self-closing `/>` is required for the kwarg form.** `<author>` is long-form-eligible (so the child-tag form below parses), which means the parser otherwise treats `<author …>` (no pipe, no `/`) as a long-form opener and scans forward for `</author>`. `/>` disambiguates — same constraint `<table />` follows for the same reason. Authors who prefer to be explicit can use `<author kwargs></author>` (long-form with empty body) as an alternative.

**Child-tag form (the canonical eHTML shape).**

```
<author +corresponding>
  <name | Jane Goodall>
  <affiliation | Cambridge University>
  <orcid | 0000-0001-2345-6789>
  <email | jane@example.com>
</author>
```

The most explicit form. Useful when:

- A name is non-Western (the structured child carries the unparsed name string regardless of conventions).
- An author has multiple affiliations (`<affiliation>` accepts multiple siblings).
- An author has multiple email addresses (same).
- The structured form is preferred for downstream tooling (JATS export benefits from explicit structure).

## Multiple authors

Multiple authors are sibling `<author>` elements inside `<meta>`. No explicit grouping required:

```
<meta>
  <author | Jane Goodall>
  <author | David Attenborough>
  <author +corresponding | Charles Darwin>
</meta>
```

The JATS exporter wraps siblings in `<contrib-group>` automatically.

## Corresponding author

Mark the corresponding author with the `+corresponding` flag:

```
<author +corresponding | Jane Goodall>
```

Or, equivalently in any other form (kwarg form, child-tag form). JATS export uses `corresp="yes"` on the contrib element. Tooling that needs to identify the corresponding author finds this attribute.

## The kwarg → child-tag lift

The normalize-to-canonical gate lifts the kwarg form to the child-tag form; this section is the per-tag lift spec (the shared mechanism is specified in `DESIGN.md` §"Structured-data-container tags"). The lift fires whenever an `<author>` has a kwarg whose key is in the lifted set (`name`, `affiliation`, `orcid`, `email`). The kwarg value becomes the lifted child tag's text content.

**The author's own words are its name.** Everything an `<author>` holds that is not one of its fields, the pipe content or a paragraph of words in the long form, is its name: words, markup, a note, a formula, a line break, any tag. The gate puts these words into a `<name>` child, as it does with `name=` (#976; reply 71 to session 39). So every author's name is a `<name>`, whichever way it was written, and the page sets every name in the same place (`render-quality.md`, `RQ-META-S1`). The words go in the order they were written, and one paragraph of words gives its words. White space and comments at either end of the words stay where they stand. What is only white space, comments and error marks makes no name: an author that holds nothing else is left as it is. Words of more than one paragraph go into the name as they are, and the page marks what a name may not hold, as it marks it in any tag (`shape-tokens.md`, "What a tag may hold is checked"). An author that holds a `<name>` already (written as a child, or as `name=`) keeps any other words where they stand: it has its name.

**The name stands first.** The gate moves an author's `<name>` to the head of its children, whichever way the name was written and wherever it stood: `<author affiliation="University of Leeds">` holding `<name | Ada Okafor>` gives `<name>`, then `<affiliation>`. The page sets the first child of each author in the first column (`RQ-META-S1`).

A document written in HTML is read the same way (`ehtml-spelling.md`, "Reading a document written in HTML"): `<emd-author>Jane Goodall</emd-author>` holds the words "Jane Goodall", so it is an author whose name is "Jane Goodall", as `<author | Jane Goodall>` is. The author's tag stays as written in the file; the page Enscribe makes from it holds a `<name>`.

`+corresponding` is a flag: it stays among the tag's flags on the canonical node, never as a child tag.

An unrecognized `<author>` kwarg produces an informative diagnostic and is dropped.

## Unknown children

`<author>` validates its children against the allowlist (`name`, `affiliation`, `orcid`, `email`). An unrecognized child tag produces an informative diagnostic (warn, not error — the always-renders pattern). The unrecognized child still renders, the author sees the diagnostic in the build output.

## Child elements

The accepted children of `<author>`:

- [`<name>`](name.md) — the author's name (typically a single string).
- [`<affiliation>`](affiliation.md) — institutional affiliation.
- [`<orcid>`](orcid.md) — ORCID identifier.
- [`<email>`](email.md) — contact email address.

## JATS mapping

| enscribe | JATS |
|---|---|
| `<author>` | `<contrib contrib-type="author">` |
| `<name>` child | `<string-name>` (or decomposed `<name><given-names>…</given-names><surname>…</surname></name>` per target schema) |
| `<affiliation>` child | `<aff>` |
| `<orcid>` child | `<contrib-id contrib-id-type="orcid">` |
| `<email>` child | `<email>` |
| `+corresponding` flag | `corresp="yes"` attribute on `<contrib>` |

## On the page

The page keeps `<author>` and its children as they are in eHTML. Under the title, each author is a row: its `<name>` in the first column, each other field in the second, one to a line (`render-quality.md`, §4, `RQ-META-S1`).

## See also

- [`<editor>`](editor.md) — for book editors (different role).
- [`<meta>`](meta.md) — the metadata wrapper that holds authors.
- [`<name>`](name.md), [`<affiliation>`](affiliation.md), [`<orcid>`](orcid.md), [`<email>`](email.md) — `<author>`'s child elements.
- `DESIGN.md` §"Structured-data-container tags" — the design baseline.
