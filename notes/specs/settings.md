# Display settings: the two tiers and their precedence

This document is the contract for **who can change how a document looks, on which surface, and whose
choice wins**. It exists because that contract lived in no spec and so drifted unfixed three times
(#443): a control that writes a value no surface reads back is the failure this document rules out.

It governs the *display* settings only — the appearance knobs a person changes while reading or
authoring. The `<config>` keys themselves (what each does, its default, its scope) are catalogued in
the generated `<config>` options reference (`config-options-doc.js` → the Authoring Guide); the theme
*token* values are the contract in `docs-source/theming/index.emd`. This document rules only the
*tiers*, their *surfaces*, and their *precedence*.

Glossary (used throughout): **reader tier** — the visitor's own readability choices; **document
tier** — the author's per-document appearance pins written into the `<config>` tag; **surface** — a
way the document is produced (a static build, or a live in-browser mount); **stamp** — setting
`data-theme-variant` on the page root `<html>`, the attribute the dark CSS keys on.

---

## The two tiers

There are exactly two places a person changes display settings, and they are different in kind.

### 1. The reader tier — website-level readability, for the visitor

- **What:** text size, line spacing, text width, and the light/dark switch.
- **Where it is available:** on **every page of both the static site and the live site** — every
  surface that ships the settings gear. It is the visitor's own control, present in read mode.
- **How it opens:** the gear's panel drops below the gear, its right edge under the gear's. It is at
  least 15rem wide where the window has room (its content can widen it to 20rem), and never wider than
  the window less 1.5rem. The gear stands within 1.5rem of the window's right edge, on the website's bar
  and in the floating corner of a page with no bar, so the panel stays inside the window at every width
  and every text size the browser gives: a phone whose browser text is large sees the whole panel
  (#1056). A desktop's classic scrollbar counts in the window's width here, so in a window narrower than
  16.5rem (the panel's 15rem and the 1.5rem) the panel can reach past the window's left edge by up to
  the scrollbar's width.
- **How it is stored:** visitor-local, in `localStorage` per origin. It is *not* written into the
  document; it never changes the published source.
- **How it applies:** by CSS cascade. The three sliders write inline custom properties on the root
  (`--enscribe-text-base` / `--enscribe-line-height` / `--enscribe-content-width`), which beat every
  stylesheet `:root`; the light/dark switch stamps `data-theme-variant` on the root directly. Because
  it is an inline root override, the reader tier **wins over the document tier by construction**.
- **Where each slider starts:** at the page's own value, as the page shows it before the reader changes
  anything: the text size, line spacing and text width its theme, its document or its site gives it, not
  the default theme's. So one step down makes the text smaller on every page, in `compact` too. Reset
  takes the reader's values away and puts each slider back at the page's own. A page of a live website
  can have a look of its own, and a theme picked in the editor's tier changes the look while the panel
  stays open, so a slider the reader has not moved reads the page each time the panel opens and again as
  the reader takes hold of it, before it moves. A slider shows a value at its nearest step (#1055).
  A slider's range takes in the page's own value and the reader's. Where one lies outside the range (a
  text width under 540 px or over 1000 px, as a document's `text-width` can give), the range grows to the
  first of the slider's steps at or beyond it, counted in the slider's own steps, so its other stops stay
  where they were: a page 528 px wide gives a range from 520 px, and its slider shows 520. So the slider
  reaches the page's own value, also where the reader has set another, and a value the reader sets on
  such a page shows on every other page too. The page's own value is measured with the reader's lifted
  for that moment and put back before anything is drawn. As at the range's first ends, a slider that
  shows the stop at an end of its range moves only away from it. The range does not shrink again while
  the gear stays on the page, so a reader who steps away from a value can step back to it; on a live
  website the bar, and the gear with it, stays from page to page, so a range grown on one page stays
  grown on the next.
- **The browser's own text size is the base.** A reader who sets a larger text size once, in the
  browser's settings, gets it on every page Enscribe makes: the stylesheet sets no fixed size on the
  page's root (`html { font-size: 100% }`), so every size written in `rem` follows the browser's, and
  the gear's text size applies on top of it, in every window. A reader who keeps the browser's default
  sees what they saw before (#855). In a window 30em wide or narrower (a phone), the running text is a
  step smaller: 0.95 of the page's text size, whatever set it, the theme or the gear (#1044). The widths
  at which the window changes the layout (the website's bar, a phone) are written in `em`, which a media
  query measures in the browser's own size, and the widths at which a page switches its columns in
  `rem`, on the room the page has (`page-columns.md`); so the widths written in `rem` always fit them: a
  reader with larger text gets the narrower layout at a wider window (56.25em is 900 px at the default
  size). A text width written in `px`, as three themes write theirs, does not grow with the text
  (`page-columns.md`, "When a page becomes one column").
  Two tiers change display settings; the browser's own size is the base beneath both.

### 2. The document tier — document-level appearance, for the author

- **What:** the document-scope display options of the edited document's `<config>`. The control set
  (#445) **generates from the single source**: every `config-options-doc.js` entry carrying `gear`
  metadata renders a control, grouped into collapsible sections by the source's own families
  (Numbering, Table of contents, Citations & bibliography, Notes, Headings, Display / DSL / strict — the
  Display section, home of the original theme + variant controls, opens by default). The selection
  rule for which keys carry `gear`: a **consumed, document-scope display option representable as a
  control** (a switch or a small value set). Free-text keys (`toc-title`,
  `xref-prefix-*`), reserved keys (nothing reads them), and non-display keys (`quiet`,
  `heading-tags`, `parse-data-tables`) get no control; `strict-mode` is excluded because its
  registers-off effect cannot show in the live edit preview (the #451 guard skips the reparse on a
  valueless VFile) — a control there would be the #443 write-without-read shape. `citation-style`
  is offered as a picker over the styles citation-js has (`lib/citation-styles.js`, which reads
  citation-js's register: the same styles the pipeline's warned-default guard asks about; #492). A style a page gives
  as a CSL file is not among them (`citationStyles()` lists citation-js's own; #923).
- **Where it is available:** **only once the editor is open** on an article, standalone or on a website, live or built
  (`delivery-modes.md` §"One control: View, Edit, Side by side"); it then stays in the gear in every state. The
  document tier is an authoring affordance. A page whose editor was never opened shows the reader tier alone. The gear
  reads the source when it is opened, so it shows what the source says then.
- **How it applies:** the control **rewrites the edited document's `<config>` tag** — the change is
  visible in the source pane (see-what-you-set), and the edit preview reflects it. Picking a
  control's **Default** removes the kwarg (the document falls back to its documented default); any
  other pick writes the explicit value. Where two `<config>` tags carry the setting, the one that stands is the first
  whose value is a setting (`master-document.md`, §`<config>`), so a pick is written there, and **Default** takes the
  setting out of every `<config>` that carries it, so that no later one comes to stand. A switch may be written with its sign (`+toc`, `-toc`) as well as `toc=true`, and
  the sign wins over `=` (`shorthand-syntax.md`, "Boolean argument naming"), so the rewrite takes out every form of the
  setting the `<config>` holds, a bare `toc` included, and writes the one value, with its sign (#977).
  The rewrite finds each form where the parse found it, and keeps no pattern of its own for where a value ends
  (#1099). The parse records each part of a tag with its place in the file (`source-constructs.md`): a setting's name
  and value, a switch with its name, a bare word, and the tag's brackets. The rewrite changes the places of the setting's
  forms and nothing else. The value is written by the one writer of a setting's value (`escape-rules-spec.md`,
  "Writing a value back"): bare where the grammar reads it back bare, else quoted. A setting the `<config>` does not
  hold goes after its last argument. Where two pieces meet that did not meet before, a space sets them apart, unless
  one of them has white space at that side: a value written against a `/` or the next argument would take it in
  (`<config a=b/>` reads `a` as `b/`). Everything else, the tag's closer and the author's line breaks included, stands
  as written. A document with no `<config>` gets one after its `<meta>`, the node the parse found in either of its
  forms, else at the top; a tag the parse could not close is no `<meta>`. Read-back holds in the other direction too: each control
  initializes from the document's current `<config>`, and a pinned value the picker does not offer
  (say `toc-depth=9`) shows as a one-off option — the control never misreports a real pin as
  "Default". A value its key does not take (`toc=yes`) is no setting (#529), so it shows as
  "Default", which is what the page does. Each control carries an **info affordance** whose text (description, accepted values,
  default) comes from `config-options-doc.js` — the same source the docs-site options reference
  generates from, so the two cannot drift; no external docs link is used (the shipped chrome knows
  no docs-site URL, and the options page has no per-key anchors).
- **The unseen-master exception:** a book's live loop edits its per-chapter `<chapter src>` files, not
  the master where `<config>` lives (a `<config>` in a chapter's own file holds no setting, and is shown as typed:
  `master-document.md`, §`<config>`); a website's loop edits the current page, not the master. So the
  book document tier is not offered in the per-chapter loop, and the website document tier edits the
  *current page* (see precedence below). This is also why the **Book navigation family and the
  website-scope master options (`sidebar`, `repo`, `editable`; and, on a page of a website, `theme-variant`) have no
  gear controls**: the master
  `<config>` they live in is in no editor buffer, so a control could not rewrite it visibly. The
  master-`<config>` editing affordance — one design covering both the book master and the website
  master, per Ariel's ruling — is **#468**; until it lands, the gear guard
  (`config-options-doc.test.js`) pins gear controls to scope `all`, so widening the tier is a
  deliberate act, not a drift.

---

## Precedence — whose choice wins

Two questions: what governs **read mode**, and what the **editor preview** shows.

### Read mode

1. **The master `<config>` is the site-wide / document default.** A website's main file's settings hold for every
   page that does not set its own, every setting, the appearance among them (`master-document.md`, "A website's
   settings reach its pages"). A page that sets its own theme, `text-width` or `wide` keeps it, an article in its own
   file and a book in its main file (reply 77, "the author's own setting holds"; `page-columns.md`, "Where it is
   built"); light or dark is the master's alone, uniform across every page (a per-page variant that flipped between
   pages of one site would be jarring), as `sidebar`, `repo` and `editable` are. A standalone document's appearance is
   its own master `<config>`. This is the static behavior
   since #431; **the live site must match it** — the live-website mount stamps the master's
   `theme-variant`, and each page shows its look (its own theme, `text-width` and `wide`, else the master's), exactly as
   the static build does server-side (#993; `page-columns.md`, "The text's width").
   (This parity is the render-parity invariant — see `render-parity.md`.)
2. **The reader tier overrides on top**, locally and per visitor, by cascade. A reader who sets dark
   sees dark regardless of the document default.

A page's *own* `<config theme-variant>` does **not** override the master on a website — the master governs
site-wide. The page's value is not used, and the run warning `config:website-setting` says so at its tag (so are a
page's `sidebar`, `repo` and `editable`). (A page's own `<config theme>` holds on that page, written in the page's head
as its look, `documentTokensCss`; the variant, being a root stamp, is the master's site-wide.)

### While editing

The edit preview **must visibly reflect the edited document's `<config>` pin** (see-what-you-set) —
this is the whole point of the document tier. It does so **without leaking onto other pages and
without persisting after leaving the editor**:

- On a **standalone document**, the root IS the document, so the pin is stamped directly; a variant
  change reflects at once.
- On a **website**, a page holds no light or dark of its own (Read mode, above). So the gear's document tier on a
  page of a website has no "Default appearance" control (`gearControlSpecs`, `settings-panel.js`: the `sitewide`
  settings are left out there), and the editor leaves the root as the site stamps it. A `theme-variant` typed into
  the page's `<config>` is said in the run and not used, in the preview as on the published page. (Before
  `site-settings-reach-pages`, #443's picker wrote a page pin on a website and the preview showed it, while the
  published page showed the master's: a control that wrote what the page then did not show.)

---

## The rule that keeps it honest

**A display-setting control must not ship ahead of its read path on every surface where the control
appears.** A control is a *write*; a value written on a surface that reads it nowhere is the #443
failure. When a new display control or a new surface is added, its slice carries a per-surface
disposition — read site cited on each surface where it applies, or an explicit N/A — and a
consumption fixture asserting the built output on each applicable surface (the theme family's
fixtures are the model: `test/theme-consumption.test.js`). This is the settings analogue of the
family-inventory rule (`coding-conventions.md` §8).

---

## Composition with book navigation (the margin-note stacking rule)

One display setting composes with book navigation in a way worth pinning here so it is never mistaken
for a defect: **`note-position=margin` on a book with a floating chapter/section nav**. The two layer
by design — the margin notes are tied to the page text and scroll with it, while a floating nav is a
fixed overlay that stacks *above* them, so a right-side floating nav over right-margin notes makes the
notes pass *behind* the nav while scrolling. This is the author's chosen composition, not a bug;
Enscribe does not block it. The authoritative statement of the rule (and the recommended pairing — the
expanding nav) lives in `notes/specs/book-navigation.md` ("The stacking rule"); it is named here so a
reader of the display-settings contract knows the interaction is ruled and intentional (#459).

## Cross-references

- `book-navigation.md` — the book's navigation chrome and the margin-note × floating-nav **stacking
  rule** (the composition of the `note-position=margin` display setting with book nav placement).
- `render-parity.md` — the live≡static byte-parity invariant this contract's read-mode precedence
  rests on.
- `website.md` — the website composition class (the master-vs-page structure the precedence rules
  operate over).
- `config-options-doc.js` / the generated `<config>` reference — the per-key catalogue (what each
  setting does).
- `docs-source/theming/index.emd` — the theme *token* contract (the values `<config theme>` selects).
