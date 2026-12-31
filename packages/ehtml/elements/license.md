---
semantic_role: license
html_name: emd-license
category: metadata
source_position: named
semantic_family: declarations-and-metadata
html_output:
  element: license
  is_html_native: false
  default_attributes: {}
enscribe_attributes:
  id:
    maps_to: id
  classes:
    maps_to: class
  kwargs:
    href:
      summary: "The address of the license's terms; the page makes the license's name a link to it."
      file: linked
      maps_to: href
      notes: |
        Optional URL of the license terms (e.g. https://creativecommons.org/licenses/by/4.0/).
content:
  shape:
    contains: [inline]
  becomes: children
  notes: |
    The license name or short identifier (e.g. "CC BY 4.0",
    "MIT License", "All rights reserved"). The optional href kwarg
    carries the canonical URL of the license terms.
jats_counterpart:
  element: 'license'
  attributes:
    xlink:href: from href
  notes: |
    JATS uses <license xlink:href="..."> inside <permissions> inside
    <article-meta>. The license content can be free-form text or a
    structured <license-p>. Enscribe's <license> maps to JATS's
    <license> directly; the href kwarg maps to xlink:href.
shorthand_examples:
  - source: |
      <meta>
        <license href="https://creativecommons.org/licenses/by/4.0/" | CC BY 4.0>
      </meta>
    ehtml: |
      <article>
        <article-front><title-block></title-block></article-front>
        <article-back>
          <license href="https://creativecommons.org/licenses/by/4.0/"><a rel="license" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a></license>
        </article-back>
      </article>
    notes: |
      License name with canonical URL. On the page the licence ends the
      back matter, under "Reuse", its name a link marked rel="license";
      the title block does not show it.
  - source: '<meta license="MIT License" />'
    ehtml: |
      <article>
        <article-front><title-block></title-block></article-front>
        <article-back>
          <license>MIT License</license>
        </article-back>
      </article>
    notes: |
      Kwarg-form authoring (license name only) lifts to the child-tag
      form at the normalize-to-canonical gate. With no href, the page
      shows the name alone, at the end of the back matter.
interpreter_strategy: handler
handler_module: ./handlers/license.js
---

# `<license>`

The document's license. Records the terms under which the work may be used and redistributed.

## Semantic intent

`<license>` records the license — typically a Creative Commons license, a standard open-source license, or a publisher's all-rights-reserved statement. The element carries the license name (and optionally the canonical URL of the license terms).

Licensing is a routine part of scholarly metadata; journals and preprint servers require it, and downstream tooling (indexers, archives, reading platforms) surfaces it to readers.

## Authoring

Two equivalent forms:

```
<meta>
  <license href="https://creativecommons.org/licenses/by/4.0/" | CC BY 4.0>
</meta>
```

or:

```
<meta license="CC BY 4.0" />
```

The kwarg form is more compact but cannot carry the href; for licenses with canonical URLs (which is most of them), the child-tag form with the `href` kwarg is preferred.

## Conventional license names

- `CC BY 4.0`, `CC BY-SA 4.0`, `CC0 1.0`, etc. — Creative Commons.
- `MIT License`, `Apache 2.0`, `GPLv3`, etc. — open-source software licenses (sometimes used for accompanying code or documentation).
- `All rights reserved` — for traditionally-copyrighted works.

The license name passes through as text content; downstream tooling matches against known identifiers when present.

## JATS mapping

| enscribe | JATS |
|-----------|------|
| `<license href="...">CC BY 4.0</license>` | `<license xlink:href="..."><license-p>CC BY 4.0</license-p></license>` (inside `<permissions>`) |

The exporter wraps the license text in `<license-p>` and places the result inside `<permissions>` inside `<article-meta>`.

## On the page

The page shows the licence at the end of the document, as Quarto's page does: after the list of notes and the list of references, under the word "Reuse", which the stylesheet writes (`render-quality.md`, §4, "The licence"; #921). The title block does not show it. Its name is a link to its `href`, marked `rel="license"`: `<license href="https://creativecommons.org/licenses/by/4.0/"><a rel="license" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a></license>`. The link is made when the page is rendered, as an email's is; the document itself holds the name and the address. A licence with no `href` shows its name alone. The page places the licence; the document keeps it in its `<meta>`, so the JATS export writes it in the article's metadata. A book's licence stands at the end of the book's back matter; a book cut into pages shows no back matter on its pages yet, so it shows no licence. A book part's own licence stays in its title block.

## See also

- [`<meta>`](meta.md) — the metadata wrapper that holds the license.
- [`<doi>`](doi.md), [`<lang>`](lang.md), [`<version>`](version.md) — sibling document-metadata fields.
