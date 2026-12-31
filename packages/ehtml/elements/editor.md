---
semantic_role: editor
html_name: emd-editor
category: structured-data-containers
source_position: named
semantic_family: declarations-and-metadata
html_output:
  element: editor
  is_html_native: false
  default_attributes: {}
enscribe_attributes:
  id:
    maps_to: id
  classes:
    maps_to: class
  kwargs:
    name:
      summary: "The editor's name, the same as a `<name>` inside the `<editor>`."
      lifts_to_child: name
      notes: |
        The editor's name. Authored as a kwarg, lifted at the
        normalize-to-canonical gate to a <name> child tag. Equivalent
        to authoring <name | ...> inside the <editor>'s child-tag form.
    affiliation:
      summary: "The institution the editor belongs to, the same as an `<affiliation>` inside the `<editor>`."
      lifts_to_child: affiliation
      notes: |
        Editor's institutional affiliation. Lifts to <affiliation>.
    orcid:
      summary: "The editor's ORCID identifier, the same as an `<orcid>` inside the `<editor>`."
      lifts_to_child: orcid
      notes: |
        Editor's ORCID identifier. Lifts to <orcid>.
    email:
      summary: "The editor's email address, the same as an `<email>` inside the `<editor>`."
      lifts_to_child: email
      notes: |
        Editor's contact email address. Lifts to <email>.
    role:
      summary: "The editor's role, such as series editor: the one field that sets an editor apart from an author."
      maps_to: data-role
      values: [editor, co-editor, series-editor, volume-editor, guest-editor, other]
      default: editor
      notes: |
        The editorial role — the one field that distinguishes an
        <editor> from an <author>. Both are the same structured
        contributor type (see notes/decisions.md "Contributor model",
        #338); the role is the differentiating label. A scalar: it
        stays a kwarg/attribute on the canonical eHTML <editor> and is
        NOT lifted to a child tag. Maps to data-role in HTML; JATS
        export uses it as the <contrib contrib-type="..."> value.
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
    <editor> is a structured-data-container tag, unified to <author>'s
    shape (#338): one structured contributor type, differentiated only by
    the role label. It accepts two equivalent authoring forms — kwargs
    (scalar fields) and child tags (structured fields). The
    normalize-to-canonical gate lifts the kwarg form (name / affiliation /
    orcid / email) to the canonical child-tag form; role stays a scalar
    attribute. The name is a single <name> child — no given/family split
    (a separate, later question, per the decision).

    An editor's own words are its name, as an author's are (author.md,
    "The author's own words are its name"): everything it holds that is
    not one of its fields goes into a <name> child, and the name stands
    first (#976; reply 71 to session 39).
jats_counterpart:
  element: 'contrib contrib-type="editor"'
  notes: |
    JATS uses <contrib contrib-type="editor"> for editors, mirroring
    <author>'s <contrib contrib-type="author">. The role kwarg becomes
    the contrib-type value (role=series-editor -> contrib-type="series-editor").
    Enscribe's <name> is a single unparsed string; the exporter emits it
    as <string-name> (mirroring author's name-only contributor export).
    <affiliation>, <orcid>, <email> children have the same JATS
    counterparts as author's (<aff>, <contrib-id contrib-id-type="orcid">,
    <email>).
shorthand_examples:
  - source: '<editor | The Editor>'
    ehtml: '<editor><name>The Editor</name></editor>'
    notes: |
      Casual form — the pipe content is the editor's name: the gate puts
      it into a <name> child, as it does an author's. On the page the
      editor's row says "Editor" after its name, a word the stylesheet
      writes, so that no reader takes the editor for an author.
  - source: '<editor role=series-editor name="Jane Goodall" affiliation="Cambridge University" />'
    ehtml: '<editor data-role="series-editor"><name>Jane Goodall</name><affiliation>Cambridge University</affiliation></editor>'
    notes: |
      Kwarg form. name / affiliation / orcid / email lift to child tags at
      the gate (unified to <author>'s shape, #338); role stays a scalar
      attribute (data-role) — the one field that differs from <author>.
      On the page the row ends with the role's words, "Series editor",
      under the affiliation; a role not in the list says "Editor".
interpreter_strategy: schema
---

# `<editor>`

A document editor. Used in edited volumes (anthologies, conference proceedings, multi-author books) where the editor compiles content from multiple authors but isn't the primary author.

## Semantic intent

`<editor>` represents an editorial role distinct from authorship. Common in:

- **Edited volumes**: a book containing chapters by different authors, organized by an editor.
- **Conference proceedings**: papers compiled by program committee chairs.
- **Reference works**: encyclopedias, handbooks, dictionaries with editorial oversight.
- **Series-edited volumes**: works in a publisher's series where the series has its own editor distinct from individual volume editors.

The element follows the same structure as `<author>` — simple form for casual authoring, structured form for rigorous metadata.

**Contributor model (#338, unified).** `<author>` and `<editor>` are one structured contributor type, differentiated only by role. The canonical shape is `<author>`'s child-tag form: `name` / `affiliation` / `orcid` / `email` lift to child elements at the normalize-to-canonical gate, and `role` stays a scalar attribute (`data-role`) — the one field that distinguishes an editor from an author. Editor's earlier flat `data-*` mapping (`data-affiliation`, `data-orcid`, `data-editor-role`, …) was the drift; it is retired. The name stays a single `<name>` (no `given`/`family` split — a separate, later question). See `notes/decisions.md` § "Contributor model".

## Authoring

```
<meta>
  <title | Selected Topics in Conservation Biology>
  <editor | Jane Goodall>
  <editor | David Attenborough>
</meta>
```

Multiple editors are sibling elements, like authors.

## Editor roles

The `role` kwarg distinguishes between editorial roles:

- `editor` — primary editor (default).
- `co-editor` — joint editor sharing primary responsibility.
- `series-editor` — editor of a publication series.
- `volume-editor` — editor of a specific volume in a series.
- `guest-editor` — guest editor for a special issue or volume.
- `other` — any other editorial role.

In edited volumes, the metadata typically includes the editor(s) at the book level, while individual chapters have their own authors:

```
<book document-type=edited-volume>
  <meta>
    <title | Selected Topics>
    <editor | The Editor>
  </meta>

  <chapter | First Topic>
  <author | First Topic Author>
  Content.

  <chapter | Second Topic>
  <author | Second Topic Author>
  Content.
</book>
```

## Attributes

Same structured fields as `<author>`: `name`, `affiliation`, `orcid`, `email` — authored as kwargs or child tags, lifted to child tags at the gate. Plus `role` (the editor's editorial role), the one scalar that distinguishes an editor from an author; it stays a `data-role` attribute, never a child.

## JATS mapping

| enscribe | JATS |
|-----------|------|
| `<editor>` | `<contrib contrib-type="editor">` |
| `role=series-editor` (etc.) | `contrib-type="series-editor"` (the role becomes the contrib-type) |
| `<name>` child / pipe name | `<string-name>` |
| `<affiliation>` child | `<aff>` |
| `<orcid>` child | `<contrib-id contrib-id-type="orcid">` |
| `<email>` child | `<email>` |

Identical to `<author>`'s mapping (see [`<author>`](author.md)), except the contrib-type carries the editorial role.

## On the page

The page sets an editor as it sets an author (reply 71 to session 39: "`<editor>` taking the author's rules"): a row under the title, its `<name>` in the first column, each other field in the second, one to a line, the second column the same for every author and editor (`render-quality.md`, §4, `RQ-META-S1`). In a document written in HTML each sets its parts in two columns of its own, as an author does there. A title block that holds only editors is the same grid.

The page says that an editor is an editor (reply 73 to session 39): a reader who took an editor for a co-author would be told something false. The stylesheet writes the word for the editor's role last in its second column, after its other fields, as it writes "Keywords:" before the keywords (`render-quality.md`, §4, `RQ-META-S4`):

| `role` | The word on the page |
|---|---|
| none, `editor`, `other` | Editor |
| `co-editor` | Co-editor |
| `series-editor` | Series editor |
| `volume-editor` | Volume editor |
| `guest-editor` | Guest editor |

`other` names a role the list does not, so the page says "Editor". The role stays the attribute `data-role`: the page's HTML holds no word for it, and no export writes one. A role added to the list needs its word in the stylesheet; the check of `RQ-META-S4` fails until it has one.

## See also

- [`<author>`](author.md) — for primary authorship (different role).
- [`<meta>`](meta.md) — the metadata wrapper.
