---
semantic_role: navigation-group
html_name: emd-nav-group
category: navigation
source_position: named
semantic_family: structural-scaffolding
carries: []
body: text
from: [written]
shown: moved
html_output:
  element: nav-group
  is_html_native: false
  default_attributes: {}
enscribe_attributes:
  id:
    maps_to: id
  classes:
    maps_to: class
  kwargs:
    title:
      summary: "The group's label: the heading of its list in the top bar and of its entry in the sidebar."
      maps_to: data-title
      notes: |
        The group's display label — its name in the top bar (a dropdown's name at the top
        of the menu; inside another group, a heading in that group's list) and in the
        sidebar (an expandable node). Supplied as a kwarg, NOT a pipe: a `<nav-group>`
        is a long-form container (neither `|` nor `/`), so the label cannot ride the
        pipe slot the way a page's title does.
content:
  becomes: pages
  shape:
    - element: item
      required: false
      contains: [item, nav-group]
interpreter_strategy: schema
related_plugins:
  - name: enscribeWebsiteStructuring
    runs_before: enscribeInterpreter
    purpose: 'Recurses this group into the nav model (#246).'
---

# `<nav-group>`

A grouping within a website `<nav>` (#246): a dropdown in the top bar (inside another group, a heading in that group's list) and an expandable node in the sidebar. It contains `<item>` pages and other `<nav-group>`s, and has **no `src` and no body of its own** — it purely groups.

```
<nav-group title="Resources">
<item src="tutorials.emd" | Tutorials>
<item src="documentation.emd" | Documentation>
</nav-group>
```

`<nav-group>` is a **long-form container** — written with neither `|` nor `/`, it pairs with `</nav-group>` and nests its children by the ordinary close-tag grammar (verified: a no-pipe tag is a long-form opener; a pipe-form tag is a self-delimiting leaf). Its label is the `title` kwarg, not a pipe — keeping `<item>` unambiguously a page and `<nav-group>` unambiguously a grouping. A group may hold groups, at any depth: the sidebar nests each under its name, and the top bar's list shows each as a heading over its own entries (`master-document.md`, "A group inside a group").

## See also

- [`<nav>`](nav.md) — the navigation tree.
- [`<item>`](item.md) — a page entry.
