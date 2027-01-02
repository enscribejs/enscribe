# Exhibits

A small, named set of eHTML elements share one capability: they sit
**out of the text flow as a self-contained block**, and may carry an
optional **title** (top), an optional **caption** (bottom), and an
optional **border**. This is the semantic role HTML gives `<figure>` —
generalized across several distinct elements. We call each such element an
**exhibit**.

This spec is the buildable definition of that capability: its members,
its shared surface, the per-member defaults, and the JATS mapping. The
*rationale* — why the exhibits share a capability rather than an
umbrella `<figure>` element, and what it supersedes — lives in
`DESIGN.md` §"Frameable elements: a shared capability" and is not
repeated here. Parts of this capability ship today; the redesign deltas
this spec introduces (notably promoting `<aside>` into the class and
folding callouts/admonitions into it) are tracked in
[GitHub issue #31](https://github.com/enscribejs/enscribe/issues/31).
Whether any given part is built is a STATUS / Issues question.

## The capability

Being an exhibit is a capability **shared by several distinct elements**, not an
umbrella element that wraps them. A figure is a `<figure>`; a table is a
`<table>`; a callout is an `<aside>`. Each is a first-class element that
*also* is an exhibit — the same attribute surface
and the same rendering behavior — because the capability is shared.
Authoring an exhibit does not nest an inner content element
inside an outer wrapper; the exhibit *is* the construct.

The figure member's canonical eHTML element is the HTML-native
`<figure>` (figures are HTML-shaped, #147). The name `<fig>` still
appears below in two roles: the **JATS export target** (the JATS-mapping
table) and the interpreter's **tagname-keyed mechanisms** (the shared
`figure` counter membership and handler routing), where the internal
dispatch name remains `fig`; `<fig>` is also an accepted authoring alias
for `<figure>`.

Numbering ("Fig. 3", "Table 2") is **folded into the caption/title
rendering** — it is not a separate authored field. A numbered exhibit
gets its label prepended to the caption ("Figure 1. …"); one that is not
numbered does not.

## The shared surface

Every exhibit carries the identical attribute set:

- **`id`** — cross-reference target. Optional; always carried through.
  An `<xref @id>` elsewhere resolves to the element's number (or, for a
  target that is not numbered, its title where it has one, else a blank link:
  xref.md, "Labeled element that is not numbered"; #843, #1123).
- **`title`** — optional title rendered at the top of the element.
- **`caption`** — optional caption rendered at the foot of the element, and above the rows of a
  table (HTML's `<caption>`, first in the table; `default.css`), with the number-and-label prefix
  folded in when numbered.
  (`title` is **phrasing** content (a single-line heading, stays bare inline); `caption` and the
  exhibit's *body* — `<fig>` / `<frame>` — are **flow**, so a single-paragraph caption or body wraps
  in `<p>`, identically across the `<caption>` child / pipe-content / `caption=` kwarg authoring forms
  (#326). The words after the bar and a `<caption>` tag both stay (Ariel, 31 December: "Both."; reply 36-9;
  `principles.md`, principle 10). The third spelling, the `caption=` setting, goes (Ariel, 31 December, evening: "I think it's ok to have two ways to create a caption. At least for now."; reply 36-12). *Not yet:* it is still accepted. See the content-model states in `notes/specs/shape-tokens.md` §"Content model and
  single-paragraph wrapping". That is the tree. On the page, a caption of one paragraph stands on its
  label's line, its words with no `<p>` of their own ("Rendering and the build", below).)
- **`border`** — optional outline box. `+border` / `-border` (or
  `border=true|false`) toggle it; the render convention is the
  `frameable-border` class, which theme stylesheets draw.
  `border=<name>` additionally selects a **named look** (and implies the border
  on): the look is emitted as a `frameable-border-<name>` modifier class
  alongside the base class — the document names the look, the theme defines how
  it renders (#58). The default theme ships a starter menu — `accent`, `thick`,
  `dashed`, `subtle` — and the mechanism is open: any token name passes through
  as a class a theme can target (the same way `type` values pass through to
  `data-*`). A non-token value (e.g. an attempted raw-CSS string,
  `border="2px dashed red"`) is ignored — the raw-CSS escape hatch is out of
  scope. (See per-member defaults below for which way `border` defaults; on the
  float members a named look applies to the framed form, as `+border` does.)
- **`numbered`** — `+numbered` / `-numbered` (or `numbered=true|false`). Whether a
  member is numbered is the one rule of every counted kind (`interpreter.md` §3.7):
  its own switch, then the document's setting for its kind, then whether it has an id. No member
  has a default of its own, and a caption plays no part.

### Caption and title are content, not strings

A caption may contain rich content — a citation, math, emphasis — so it
is **content, not an attribute value** (per `DESIGN.md`'s "content gets
parsed; arguments don't" direction). An author writes it as a child tag:
`<caption | adapted from <cite Mantzalas2022>>`.

The setting `caption="…"`, the way earlier versions wrote a caption, is a
retired spelling on every exhibit (reply 40-128; the field `retired_spellings`
of each entry). Until Enscribe 0.7.0 it is still **read as content**, where
every attribute that is content is read (`recursive-content-spec.md`,
"Attributes that are content"): `caption="Cost in $\alpha$ units"` sets α, as
`<caption | Cost in $\alpha$ units>` does (#515). The run says, once, to
write the `<caption>` tag. A box (`<aside>`) is an exhibit too (reply
40-137): its `caption=` is retired the same way. A member whose body is kept
as written takes the setting the same way, carried beside its body.

`title` keeps both forms, `title="…"` and `<title>`, on every member but the
box, whose `title=` is retired with its `caption=` (reply 40-137: "Those would
have to be put in tags"). A `<title>` that opens a member's text is its title,
as a `<caption>` there is its caption (below). The theorem family's
name is retired the same way as the caption (`name=`, now `<name>`;
`packages/ehtml/elements/theorem.md`).

### What a frameable holds beside its caption

Whatever an exhibit holds beside its caption and its title is its
**body**, and the body stands **before the caption**, the same for every
member and whichever form gave the caption: `<frame | <caption | C> Words.>`,
`<aside | <caption | C> Words.>` and `<fig | <caption | C> Words.>` each show
`Words.` and then the caption, and a figure's picture (`src=`) comes first
(#653). One layout places them for every member (`renderFrameable`,
`interpreter/lib/frameable.js`); no member drops what it holds.

A figure has one form more. With **no caption given apart** (no `<caption>`
child, no `caption=`), what the figure holds *is* its caption: the
figure-as-pipe-caption form. `<fig src=e.png | Words.>` is a picture
captioned `Words.`, and `<fig | <table …>…</table> A line.>` has a caption
holding the table and the line. To make a table a figure's body and a line
its caption, give the caption apart: `<fig | <caption | A line.> <table …>…</table>>`.

A member whose body is **kept as written** takes its caption from a
`<caption>` written first in its body, a whole tag, whatever follows it on its
line, read as content (or from `caption=`, its retired spelling, until Enscribe
0.7.0): a table
(its rows, written in HTML, as data or in Markdown), a drawing (`<svg>`, its
SVG), a diagram (`<diagram>`, `<mermaid>`, `<abc>`, its source) and a minipage
(its own small document). A table took it first (#515, and its data and
Markdown on 2026-12-22); the others take it the same way, by the same step
(ruled 2026-12-22, #676: "Why would we have different machinery for captions
under different exhibits?"). These members are not listed again here: they
are the exhibits whose body the parser keeps as written
(`core/frameable-elements.js`, and the content handlers of
`core/dsl-registry.js`). A member whose body is content, a figure, a frame or
a box, takes a `<title>` and a `<caption>` that open its text the same way, in
either order, in the short form too (rule A, reply 40-132; `recursive-content-
spec.md`, "A child that opens the text"): `<fig src=cup.png | <caption | A
cup.> Taken at noon.>` is the picture, the body "Taken at noon." and the
caption "A cup.". A box is an exhibit (Ariel, 1 January, 16:49: "asides can
have titles and captions and labels"; reply 40-137), none of them there
unless its author writes it: the text after its bar is its content, and
`<aside | <title | Why> <caption | A note.> The text.>` is a box titled "Why",
the caption "A note." under its text.

The reading takes the caption out of the body (`recursive-content-spec.md`,
"A body kept as written"). What is left is the body: the rows, the SVG, the
diagram's source, the minipage's document. The caption stands beside the body,
as a caption given as `caption=` does, and the two forms give the same page,
the same `lift` and the same exports. A minipage's caption is therefore not a
part of its small document: a note, a reference or a citation in it belongs to
the document around the minipage, as one in `caption=` does.

**One caption.** A member has one caption. With `caption=` written too, the
attribute's is its caption. The `<caption>` that opens the body is taken out
of the body all the same, so the body stays what it is, and it is set aside:
it is not shown. The gate's exhibit step, where every exhibit's caption is
settled (`settleFrameable`), gives it both warnings, as a Markdown table
does content beside its rows: a run warning, and a page warning where the
caption shows, which the shared caption step (`extractFrameableChildren`)
places after the attribute's caption. Both say "the <caption> in its body is
not shown: caption= already gives its caption" (`frameable:two-captions`).
`lift` and `lower` keep it, first in the body, as its author wrote it.

**A caption below the first thing in the body** is not the caption. Nothing
reads it as one; it is what the body makes of it:

- in a table, a row of data, or what the format makes of it
  (`packages/ehtml/elements/table.md`, "Captions");
- in a drawing, a part of the SVG, kept as written and given to the browser
  with the rest;
- in a diagram, a line of its source, given to its engine with the rest;
- in a minipage, a tag of its document, which is what a `<caption>` is
  anywhere in a document.

### A caption's plain words

Some places need a caption, a title or a name as plain words: an image's
description, when its figure has no `alt=`; a heading's address, and a
reference to a heading that is not numbered; the browser's tab, from the
document's title. One function makes them (`plainWords`,
`interpreter/lib/plain-words.js`), and each of these places asks it. They are
the words of the content, each run of white space one space (a line break is a
space, and two paragraphs are two runs of words, a space between them), a note left out, a reference as the words it prints (its own words, when the
author gave it any, else none where it is asked before references are
resolved, as a heading's address is), what a link
or emphasis holds, and mathematics as its TeX, as typed (ruled 2026-12-18,
#569: a published heading address must not change, and the TeX claims nothing;
an author who wants other words for a screen reader writes `alt=`).

### Words that stay plain

The rule is for words that have a child of their own name. These have none,
and stay plain words: an image's `alt=` (what a screen reader says), a link's
and an abbreviation's `title=` (a tooltip, which HTML holds as text), a site
menu's `<nav-group title=…>`, an author's or an editor's `name=` (a field of a
person's record), and the setting that names a heading, `toc-title`: a setting
is a flat attribute of `<config>`, which has no child form (#123), and its word
is a label of the document's apparatus, set once.

## Members

The class has two natures.

**Content floats** — a captioned, numbered object set apart from the main
argument (the traditional "figure", "table", "listing"):

| Element | Body content | JATS counterpart |
|---|---|---|
| `<fig>` | image (from `src`) or arbitrary captioned content | `<fig>` |
| `<table>` | tabular data (csv/tsv/json/yaml/md) | `<table-wrap>` |
| `<code>` / `<code-block>` (future member — see note below) | code source | `<monospace>` (inline) / `<preformat><code>` (block) |
| `<svg>` | inline SVG | `<graphic>` |
| `<mermaid>`, `<abc>`, and other DSL-registry block elements | DSL source | `<fig>` / `<graphic>` |
| `<csv>`, `<tsv>` (standalone) | delimited data → table | `<table-wrap>` |

**`<code>` / `<code-block>` is a future exhibit, not a built one.**
Today it renders as a plain code element — `<code>` (inline) or `<pre><code>`
(block), carrying only `id`, language, and classes — via `codeHandler` /
`codeBlockHandler`, which do **not** call `renderFrameable` and accept no
`title` / `caption` / `border`. A `caption=` or a `title=` written on a code
block is kept in the source but not shown, and the run says so, and how to
write one (rule id `code-block:caption-not-shown`; #857): a listing with a
caption is a figure that holds its code, `<fig caption="…" | <code-block …>>`
(#820). An exhibit's full surface for code (a title, a
caption, a border) *and* its numbered "Listing N." (a `listing` counter,
cross-referenceable) are **future work** — the runnable-/numbered-listing design
that also resolves #158's numbering question. The code handler registers code
`numbered: false`, so `<xref @code:...>` resolves by its id, not a number;
`interpreter.md` §3.7 records the exact change that would turn numbering on. Code
is listed here because it is the exhibits' natural next member, not
because the surface ships today.

**Boxed prose** — set-apart block content that is *not* a numbered float
by nature (the "callout", "sidebar", "methodology box"):

| Element | Body content | JATS counterpart |
|---|---|---|
| `<aside>` | prose; tangential content (notes, sidebars, callouts, warnings, tips) | `<boxed-text content-type="…">` |
| `<frame>` | **anything** — prose, a list, a wrapped element; the author decides | `<boxed-text>` |

`<aside>` carries a semantic claim ("this content is tangential to the
main argument" — it is HTML-native and matches HTML5's `<aside>`).
`<frame>` carries **no** semantic claim — it is the generic "draw a box
around this" container, and its content is deliberately unrestricted (a
framed list, a framed pair of paragraphs, a framed anything). When an
element that is not an exhibit needs a box or a caption, wrap it in a `<frame>`
(see "What is not frameable" below).

## Per-member defaults

`border` defaults by nature, and is always overridable. `numbered` has no per-member
default: every member is numbered by the one rule of the counted kinds
(`interpreter.md` §3.7, ruled 2026-12-17 on #836), its own switch, then the document's
setting for its kind, then whether it has an id.

| Nature | Members | `border` default |
|---|---|---|
| Content float | `<fig>`, `<svg>`, `<mermaid>`, `<abc>`, DSL blocks | **off** |
| Content float | `<table>`, `<csv>`, `<tsv>` | off |
| Future member (surface unbuilt) | `<code>` / `<code-block>` | — *(neither an exhibit's surface nor numbering today; both are future work)* |
| Boxed float | `<frame>`, `<minipage>` | **on** |
| Boxed prose | `<aside>` | **on** |

Floats start unframed and switch a border *on* when wanted; a box, a frame and a minipage
are framed by default. (Before the one rule, #272 made "numbered by default" universal across the
exhibits but `<aside>`; that per-member default is gone.)

Numbered exhibits share the **`figure`** counter by default
(`<fig>`/`<svg>`/`<mermaid>`/`<abc>`/`<frame>`), except `<table>`/`<csv>`/`<tsv>`
(the `table` counter) and `<minipage>` (its own `minipage` counter, so a sealed
sub-document never consumes document figure numbers — see `minipage.md`).

`<code>` / `<code-block>` is **not numbered today** (registered
`numbered: false`), so it has no counter — the `listing` counter that would
number code alongside figures and tables is anticipated but unbuilt.
`interpreter.md` §3.7 records the exact change that would turn it on (add `code`
to `NUMBERED_TAGNAMES`, flip `numbered: false`, add a config key). Until then,
`<code>` renders as a plain code element with **none** of an exhibit's surface — the
title / caption / border surface is future work too, not only the number.

## What is not an exhibit (and the escape hatch)

These block elements are deliberately **outside** the exhibits:

- **`<blockquote>`** — quoted content. It is semantically distinct
  (attributed speech, not a set-apart object), and maps to JATS
  `<disp-quote>`, not `<boxed-text>`. It is not an exhibit.
- **Numbered math** — `<display-math>`, whatever its environment word
  (authored as `<$$ … $$>`, `<math>`, or a shorthand such as `<align>`).
  These are their own numbered family (`equation` counter,
  `<disp-formula>`); their "caption" is the equation number rendered
  beside the formula, which is not an exhibit's title/caption surface.
- **The theorem family** — `<theorem>`, `<lemma>`, `<definition>`,
  `<proof>`, and siblings. These are their own numbered family
  (`<statement>`); the whole element *is* its label ("Theorem 3.2
  (Pythagoras)"), a different convention from a title-plus-caption float.

**The escape hatch:** any of these can be *placed inside a `<frame>`*
when an author wants a border, a title, or a caption around it. The
frame supplies an exhibit's surface; the inner element keeps its own
semantics and numbering. This is exactly what the generic `<frame>` is
for, and it keeps the family of exhibits small and principled instead of
absorbing every block element that might occasionally want a box.

## Callouts and admonitions

There is **no separate callout or admonition element**. A callout is an
`<aside>` with a `type`:

```
<aside type=warning | Don't run this on production data.>
<aside type=tip | Use a fixed random seed for reproducibility.>
```

The `type` taxonomy (`note`, `sidebar`, `callout`, `warning`, `tip`,
`info`, `caution`) drives both the visual treatment (theme stylesheets
target `aside[data-aside-type="warning"]`) and the JATS
`content-type`. Making `<aside>` an exhibit is what
gives these callouts an optional title and border; the admonition
"vocabulary" is therefore styling and the `type` enumeration, not a new
element. (This subsumes [issue #30](https://github.com/enscribejs/enscribe/issues/30).)

The styling carries one accessibility contract that is *what*, not *how*:
a callout type is signalled by **three independent cues — an accent
color, a type icon, and the title text — so color is never the only
distinguisher** (the variants stay legible for color-blind readers and
in monochrome print). The type icon is delivered through CSS
(`::before`), not markup, so the rendered HTML stays a clean semantic
tree and the icon does not enter the accessibility tree or the JATS
export. *Which* colors and glyphs a theme uses is the theme's business;
the default theme defines them as `--enscribe-callout-*` custom
properties an alternate theme can override.

`<frame type=…>` exists alongside as the *non-semantic* frame — same
visual outcome, but making no claim that the content is tangential.

## JATS mapping

| enscribe | JATS |
|---|---|
| `<fig>` | `<fig>` (with `<graphic>` when `src` is present) |
| `<table>` / `<csv>` / `<tsv>` | `<table-wrap>` |
| `<code>` / `<code-block>` | `<monospace>` (inline) / `<preformat><code>` (block) |
| `<svg>`, `<mermaid>`, `<abc>` | `<fig>` / `<graphic>` |
| `<aside type=X>` | `<boxed-text content-type="X">` (default `content-type="aside"`) |
| `<frame>` | `<boxed-text>` (numbered `<frame>` wraps in `<fig>` at export) |
| an exhibit's `caption` | `<caption>`, its content as content |
| a statement's name (`name=`, `<name>`) | the `<statement>`'s `<title>` |

`<boxed-text>` is the round-trip counterpart for the boxed-prose
members: JATS import maps `<boxed-text>` back to `<aside>` (carrying
`content-type` onto the `type` kwarg).

## Authoring examples

**Figure (float; numbered since it has an id, unframed by default).**

```
<fig #fig:elephant src=elephant.jpg | An adult African elephant.>
```

**Callout (boxed prose; framed by default, not numbered: it has no id).**

```
<aside type=warning | Calibrate before every run.>
```

**Titled methodology frame.**

```
<frame type=methodology title="Procedure" |
1. Collect data.
2. Clean.
3. Fit the model.
>
```

**Framing something that is not itself an exhibit** (a blockquote here):

```
<frame title="Epigraph" |
<blockquote | "All models are wrong, but some are useful." — Box>
>
```

**Numbered, cross-referenced frame** (numbered since it has an id, sharing the figure
counter):

```
<frame #fig:setup | <caption | Experimental setup.>>
… see <xref @fig:setup> …
```

## Rendering and the build

All *built* exhibits render through the shared `renderFrameable` helper
with the surface, caption-and-title-as-content, and per-member defaults above —
`<code>` / `<code-block>` excepted, since their surface as an exhibit is future (per
the members note above); today they render as plain code elements. `<aside>` is
a built exhibit: it carries `title` / `caption` / `border` (default on) /
`numbered` (by the one rule, the `box` series) alongside its `type` taxonomy and
`<boxed-text>` export. Callouts/admonitions are `<aside type=…>` (no separate
element), per "Callouts and admonitions" above.

The helper emits each member through **its own wrapper element** — the wrapper is
the construct, never an inner element nested in an outer one:

- **Figure-wrapped members** (`<fig>`, `<svg>`, `<frame>`, `<diagram>` and
  `<minipage>`) use `<figure>`, with the title as `<p class="title">` (top) and the
  caption as the figure's one `<figcaption>` (bottom, with the number-label folded
  in). HTML allows a figure one `<figcaption>`, and the title is not the caption:
  it is written as an aside's title is, so a title is written one way in a figure,
  a frame, a drawing, a diagram, a minipage and an aside, and the page looks as
  it did when the title was a second `<figcaption>` (#992, option B, ruled
  2026-12-25, reply 47); a link's preview shows a figure's title as it shows a
  box's. A title keeps its space below where it is the last element of what holds
  it: an exhibit that holds only its title, and a title's part of a document
  written in HTML, which stands alone in its compartment (`default.css`, `.title`). A figure with a title and no number or caption has no
  `<figcaption>`. The title stays where the exhibit's other parts are made from:
  the JATS export writes it as the `<title>` of the figure's `<caption>`, and
  `lift` keeps it as the exhibit's title, a `<title>` or a `title=`. Table-family members
  (`<table>` / `<csv>` / `<tsv>`) use `<table>` with its one `<caption>`. A `<table>` cannot
  hold a `<p>`, but its `<caption>` can: so a table's title is a `<p class="title">` too, the
  first part of the caption, and the label and the caption's words follow it there in a
  `<div>` of their own (#1004, the figure's form, reply 48). Each of the two is an element of
  its own, as an aside's title and caption are, so each carries its link to what the author
  wrote (`core/emd-from.js`) and a document written in HTML shows each once; the `<div>`
  takes the `<caption>`'s look unchanged. A table with no title keeps its caption as the
  `<caption>` itself, and one with a title and no number or caption has a `<caption>`
  holding the title alone. HTML allows a table one `<caption>`; before, the title was a
  second, `<caption class="title">`. A diagram's
  `<pre>`, which its library draws into, keeps the id and the source alone, as a
  drawing's `<svg>` keeps the id. Enscribe puts a drawing or a diagram that has a
  caption, a title or a number inside a `<figure>`; one with none of them is its
  `<pre>` or `<svg>` alone (#894). A diagram's "See source" disclosure (#19) comes
  after the diagram, and after its figure when it has one, so that the caption is
  the figure's last child. A
  caption of one paragraph stands on its label's line, "Figure 3. Compilation flow",
  "Table 1. Its caption", for a figure, a table, a drawing, a diagram and a minipage alike, and whichever
  spelling gave it (`caption=`, a `<caption>` child, a figure's words after `|`):
  its words follow the label, with no `<p>` of their own. A caption of several
  paragraphs keeps them (#859; ruled for every exhibit on 2026-12-18, reply 55).
  One rule does it, where the caption is built (`buildCaptionEl`). An unnumbered
  exhibit's caption of one paragraph is its words alone, by the same rule.
- **`<aside>`** keeps the semantic `<aside>` element. Its title is
  `<p class="title">` (top), as a figure's is, and its caption is
  `<p class="caption">` (bottom), because `<figcaption>` is invalid outside
  `<figure>`; the `.caption` class gives it the look a figure's `<figcaption>`
  has. The `frameable-border` class (default on for boxed prose) draws the box.

**Every exhibit's label has one look.** "Figure 1.", "Table 1.", "Box 1." and
"Minipage 1." are bold, with a small space after them, whichever exhibit holds
them (ruled 2026-12-21, reply 56). The label element is named after the
exhibit's word in the label (`formatLabel`: "Figure" gives `<figure-label>`), and
a stylesheet cannot pick elements by the end of their name. So the one rule in
`default.css` is made from the words the exhibits' code labels with
(`EXHIBIT_LABELS`, from `KIND_META`), by `scripts/gen-label-rule.mjs`, and the
gate checks it (`check:labels`): an exhibit with a new word gets the look with no
name added by hand. The same list tells the page formatter that these elements
sit in a line of text. A statement's label (`<theorem-label>`, …) has a look of
its own: bold, with no space after, because its head carries the space. The same
script makes that second rule's list from the vocabulary's category of
statements (`theorem-family`), through the words the statement handler labels
with (`STATEMENT_LABELS`; ruled 2026-12-21, reply 57), and the page formatter
takes those names from the same source. The hover preview shows a figure or a
table without its label: the script that runs in the reader's browser cannot
import `EXHIBIT_LABELS`, so the names are filled into it where it is read
(`hover-preview-assets.js`), for the page and for the browser bundle alike.

## Resolved sub-questions

These were the genuinely-undecided points; the #31 build resolved them:

- **Title is content**, not a plain attribute. Like the caption, the title is
  rich, two-form content: a `<title>` child tag, or a `title=` kwarg lifted to
  that child at the normalize-to-canonical gate. Same treatment the caption gets.
- **A numbered `<aside>` gets its OWN counter** — the **`box`** series
  ("Box N"), with config key `number-boxes` and xref-prefix `box`. It does *not*
  share the `figure` counter. It counts as every counted kind does: in a book
  numbered by chapter, within its chapter ("Box 2.1"; `interpreter.md`, "The
  chapter's number is the one its heading shows", #560). An `<aside>` is numbered by the one rule
  (`interpreter.md` §3.7): an id, `+numbered`, or `number-boxes`. (Per-type callout numbering —
  "Note 1" / "Tip 1" — is deferred; a numbered aside counts in the single `box`
  series regardless of `type`.)
- **`<aside>` is handler-strategy.** Gaining an exhibit's surface moved
  `<aside>` from `schema` to `handler`: `asideHandler` (mirroring
  `frameHandler`) calls the shared `renderFrameable` helper. The wrapper stays
  the semantic `<aside>` element (not `<figure>`); its title and caption render
  as `<p class="title">` (top) and `<p class="caption">` (bottom), since
  `<figcaption>` is invalid outside `<figure>` (a figure's title is a
  `<p class="title">` too, #992).
- **`<svg>`-as-exhibit owns framed inline SVG; `<fig svg>` is retired.**
  `<svg>` is a figure-wrapped content-float member (above): a captioned or
  numbered `<svg>` wraps in `<figure>` with its `<figcaption>`; a bare
  `<svg -numbered>` with no caption is a lone inline `<svg>` (`<svg>` is numbered
  by default). The earlier `<fig svg | …>` sketch — inline SVG as a format word
  on the `fig` host — was a redundant *second* route to the same framed inline
  SVG, so it was retired (#81): no `<svg>` gate shorthand exists, and svg's
  registry binding names svg as its own host, not `fig`. See `format-words.md`
  §"svg: a passthrough display language".

## Related references

- `DESIGN.md` §"Frameable elements: a shared capability" — the rationale
  and what the shared-capability model supersedes (the umbrella `<figure>`).
- `packages/ehtml/elements/` — `fig.md`, `frame.md`,
  `aside.md`, `table.md`, `code.md`, `svg.md` (the member vocab entries).
- `notes/specs/recursive-content-spec.md` — how caption/`<frame>` content
  is recursively parsed.
- GitHub issues [#31](https://github.com/enscribejs/enscribe/issues/31)
  (the exhibits' redesign — the tracking item),
  [#30](https://github.com/enscribejs/enscribe/issues/30) (callouts —
  folded in), [#9](https://github.com/enscribejs/enscribe/issues/9)
  (downstream: Authoring-Guide blockquotes → asides/callouts).
