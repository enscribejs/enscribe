---
semantic_role: navigation-item
html_name: emd-item
category: navigation
source_position: named
semantic_family: structural-scaffolding
carries: []
body: text
from: [written, file]
shown: moved
html_output:
  element: item
  is_html_native: false
  default_attributes: {}
enscribe_attributes:
  id:
    maps_to: id
  classes:
    maps_to: class
  kwargs:
    src:
      summary: "The `.emd` file that holds this page; without it, the page is written after the item in the website's main file."
      file: part
      maps_to: data-src
      notes: |
        For an EXTERNAL page: the child `.emd` file that supplies the page's INITIAL
        body per the transclusion model (notes/specs/master-document.md
        §"Transclusion — substitution before structure") — the splice does not
        close the entry, so interstitial master content up to the next entry also
        belongs to this page. The pipe gives the menu label and overrides the
        child's own title, exactly as `<section src | Title>` does in an article.
        Omitted for an INLINE page, whose body is authored in the master after the
        `<item | Title>` marker (peer-closed by the next entry — the
        zero-length-splice case of the same rule). The website render (S2) loads
        the child; S1 records the `src` as a reference only. Implemented
        (#404/#417): interstitial content after an external item joins that
        item's page on both website surfaces, and inline items render (the
        earlier builder crash is fixed).
  booleans:
    homepage:
      summary: "Whether this item's page is the website's home page, the one shown at the site's own address."
      maps_to: data-homepage
      default: false
      notes: |
        This item's page is the website's home page: a visitor at the site's
        own address sees it, and the built site writes it at its top
        (index.html). The menu keeps its order. With no item marked, the
        menu's first page is the home page. Written +homepage (or
        homepage=true); -homepage, homepage=false or its absence marks
        nothing. A bare homepage sets nothing, and is said (shorthand-syntax.md,
        "Boolean argument naming"). With two items marked, the first is the
        home page, and the build says so (website.md, "The home page"; #833).
content:
  shape:
    - element: body
      required: false
      contains: [inline, block]
interpreter_strategy: schema
related_plugins:
  - name: enscribeWebsiteStructuring
    runs_before: enscribeInterpreter
    purpose: 'Records this page (external src or inline body) in the nav model with a ?page= slug (#246).'
---

# `<item>`

A page in a website `<nav>` (#246). A nav entry *is* a page — there is no separate `<page>` element. An `<item>` is either:

- **External** — `<item src="about.emd" | About>`. `src` names the page's child `.emd`; the pipe is the menu label.
- **Inline** — `<item | Welcome>` followed by body content authored in the master, peer-closed by the next entry (the `<section | Title>` model). So a website, like an article, mixes inline and referenced content freely.

Both forms are short-form (pipe/`src`) leaves; the body of an inline page is the following sibling blocks, not nested content. The `enscribeWebsiteStructuring` plugin records each page in the nav model with a `?page=` slug (sourced from the menu title, falling back to the `src` filename stem). The website render (S2) turns each entry into a routed page; S1 does not load external pages.

The item marked `+homepage` is the website's home page, wherever it stands in the menu: `<item +homepage src="welcome.emd" | Welcome>`. With no item marked, the menu's first page is the home page.

## See also

- [`<nav>`](nav.md) — the navigation tree.
- [`<nav-group>`](nav-group.md) — a grouping of items.
