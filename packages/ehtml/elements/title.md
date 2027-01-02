---
semantic_role: title
html_name: emd-title
category: metadata
source_position: named
occurs: once
semantic_family: declarations-and-metadata
carries: []
body: text
from: [written]
shown: in-place
html_output:
  element: title
  is_html_native: false
  default_attributes: {}
  notes: |
    Enscribe's <title> inside <meta> is a custom element distinct from
    HTML's <title> (which goes in <head> and represents the browser tab title).
    The render-mode plugin maps enscribe's metadata <title> to HTML's
    <title> in the rendered <head>. The structural plugin promotes
    enscribe's metadata <title> to <article-title> or <book-title> at
    eHTML based on the surrounding container.
enscribe_attributes:
  id:
    maps_to: id
  classes:
    maps_to: class
    notes: |
      Placed on the title element. `visually-hidden` hides the title from the eye
      only: a screen reader, the page's outline and the browser's tab still have
      it. For a page whose title shows as a picture (render-quality RQ-DOC-S9,
      #829).
content:
  shape:
    contains: [inline]
  becomes: children
  notes: |
    The title text. Inline elements work normally: <em>, <strong>,
    <i> for foreign words, <math> for mathematical content in titles.
jats_counterpart:
  element: 'article-title or book-title (inside title-group inside article-meta or book-meta)'
  notes: |
    JATS represents document titles via <article-title> inside <title-group>
    inside <article-meta>, or via <book-title> inside <book-meta>. Enscribe's
    metadata <title> gets promoted to the appropriate JATS structure at
    export time based on the surrounding container.
shorthand_examples:
  - source: |
      <meta>
        <title | The Effect of Elephants on Climate>
      </meta>
    ehtml: '<article><article-front><title-block><article-title><h1>The Effect of Elephants on Climate</h1></article-title></title-block></article-front></article>'
    notes: |
      Inside <article>, <title> in <meta> becomes <article-title>.
  - source: |
      <meta type=book>
        <title | A Comprehensive Guide>
      </meta>
    ehtml: '<book><book-front><title-block data-document-type="book"><book-title><h1>A Comprehensive Guide</h1></book-title></title-block></book-front></book>'
    notes: |
      Inside <book>, <title> in <meta> becomes <book-title>.
  - source: |
      <meta>
        <title | The role of <i type=taxonomic | Loxodonta africana> in ecosystem dynamics>
      </meta>
    ehtml: '<article><article-front><title-block><article-title><h1>The role of <i data-italic-type="taxonomic">Loxodonta africana</i> in ecosystem dynamics</h1></article-title></title-block></article-front></article>'
    notes: |
      Titles can contain inline elements. The recursive content parsing
      handles nested constructs.
interpreter_strategy: schema
---

# `<title>` (in metadata context)

The document title, when authored inside `<meta>`. Promoted to `<article-title>` or `<book-title>` at eHTML based on the surrounding container.

## Semantic intent

`<title>` inside `<meta>` is the structured form for specifying a document's title. It mirrors HTML's `<title>` (in `<head>`) and the YAML `title:` field in RMarkdown/Quarto frontmatter. The element is part of enscribe's structured metadata vocabulary.

A file's own title is the `<title>` of its title block: the first `<meta>` at the top of the file, not one inside
another tag (`titleBlockOf`, `packages/enscribe/src/interpreter/lib/classify-doc-type.js`, the rule that also reads the
document's `type`). It is written there as `<title | …>`. The `<meta>`'s `title="…"` goes (Ariel, 31 December: "Yes";
*not yet:* the reading still writes it as that `<title>`, `notes/specs/recursive-content-spec.md`, "Attributes that
are content"). A part's own
`<book-part-title>` there names it too. The `<meta>`'s lines are read tag by tag: a `<title>` on a line with other
tags, `<title | Origins> <date | 2024>`, is its title, as on a line of its own.

If the author writes a `<title>`, the page shows a title (Ariel, 31 December 2026: "If the author writes a title tag,
then the rendering program must display a title. Period."). Where a title is written was ruled that evening (Ariel,
31 December, 18:44 to 18:47):

- A file's title is the `<title>` tag in its title block, and a part's title is its heading's words ("H1: Yes").
- A title needs a `<meta>` block ("I'm leaning "no". Require a meta block."): a `<title>` outside it is printed as
  typed, with a warning.
- The kind of a document is the first word of its `<meta>`, `<meta book>`, and `<meta type=book>` means the same.
  There are no `<article>` or `<book>` blocks, so `<article | …>` goes ("If document type is set in meta, then there
  is no need for an `<article>` tag.").
- Where two places give a title, the second is printed as plain text, with a warning ("The second title would appear
  as plain text and there would be a warning."). "I think what we are converging on is giving the author a choice
  between where to specify the title, but they can only choose one. So, when they choose both, they immediately see
  it, so can choose." (`notes/specs/principles.md`, principle 1).
- A `#` heading on the first line of a chapter's own file is not its title ("Agree. Don't do what quarto done.").

**A title is written in one place, its title block**, as the reading does it (`plugins/title-block.js`,
`master-document/assemble.js`):
- A `<title>` written at the top level of a file, outside its `<meta>` and before its first part (a chapter, an
  appendix), with a `<meta>` or with none, is not the file's title. It is shown as typed where it stands, and the run
  says that a title goes in `<meta>` (kind `meta:title-outside`). The author still sees the words (Ariel, 31 December
  2026: "If the author writes a title tag, then the rendering program must display a title. Period."), as plain text.
  So it is in a file that a part is kept in: a chapter's own file titles it in its `<meta>`, never with a `<title>` at
  its top.
- A part kept in its own file and titled by the main file's entry (`<chapter src=one.emd | One>`) has the entry's title.
  A title its own file's `<meta>` gives too is shown as typed at the top of the part, and the run says so (kind
  `assembly:second-title`, at the file's `<meta>`; Ariel: "The second title would appear as plain text and there would be
  a warning."). A part
  whose entry gives no title takes its file's `<meta>` title (`notes/specs/master-document.md`, "Title precedence").
- Every `<article>` and `<book>` an author writes is shown as typed, and the run says that the kind is the `<meta>`'s
  (`article.md`; the project manager's call from that ruling, reply 42-106). Written with words, after its bar
  (`<article | Tea>`) or around them, it gives no title: its words stay, shown with the tag.

What the run says, at the tag:
- a `<title>` outside `<meta>`: `a <title> outside <meta> is no title, so it is shown as typed. Write the title inside
  <meta>.` (kind `meta:title-outside`);
- an `<article>` or a `<book>`, however it is written (`<article | Tea>`, `<article>…</article>`, `<book #b>` alone):
  `<article> is no tag to write: a document's kind is its <meta>'s, as <meta article>, so the tag is shown as typed.`
  (kind `meta:kind-outside`); before, words after its bar or inside it were taken as the title, and lost where the
  `<meta>` gave one. One anywhere but at the top of a file (in a tag's words, a quotation, a list item, a line of text)
  is not read there: the reader shows it as typed and says so, in its own words (`enscribe:not-read`;
  `shorthand-syntax.md`, "What each place reads"). One in a box is shown as typed and not said: a box's words are read
  in a run of their own, whose warnings are lost (#958);
- a part titled in two places, at its file's `<meta>`: `this part's title is "One", from its entry, so the title its own
  file gives is shown as typed. Write the title in one of the two places.` (kind `assembly:second-title`).

A title block holds one title. A second `<title>` in one `<meta>` is shown as typed, and the run says so: `title — a
second <title> inside <meta>; shown as typed. A <meta> holds one <title>.` (kind `enscribe:allowed-once`; the entry's
`occurs: once`, which the reader reads; Ariel, 31 December 2026: "The second title would appear as plain text and there
would be a warning.").

*Not yet*, what the reading does today:
- A `<title>` and a `<book-part-title>` in one `<meta>` are two titles, which `occurs: once` does not count as one: the
  second is shown under the first, as a second heading, and the run says so (`meta:second-title`).
A `<title>` anywhere else belongs to the tag it stands in: a figure's, a box's or a part's title is never the file's
(#1117). The page's tab, a website page's name, a website's name and the assembler of a part's file ask this one title
(`titleOfMeta`, `packages/enscribe/src/interpreter/lib/section-kinds.js`).

### Names where they are needed

A thing with no title has two rules (Ariel, 31 December 2026: "I agree with your rules for missing titles"; on the tab,
"I see the browser page title as recapitulating the document title, not the other way around"):

1. **On the page, nothing is invented.** A thing with no title shows no title: no heading, no cover's title, no words
   in a website's bar.
2. **Where a name is needed for something to work, one order is used everywhere.** A browser's tab, a menu entry, a
   link's words, a "previous" or "next" link and an entry in a list of chapters or contents cannot be blank. Each takes
   the first of these that exists:
   1. the words the author wrote for that exact place (a menu label in the menu, a link's own words);
   2. the thing's own title;
   3. another name the author gave it: its menu label, or its number;
   4. its file's name, without its ending (`field-notes.emd` gives `field-notes`);
   5. one fixed word, only when none of the above exists: `Enscribe Document` for a tab with no file behind it, as in
      the editor in the browser; "Untitled" for an entry in a list that has no number, no title and no file of its own;
      `page` for a website's page that has none of them.

   Every step but the last is something the author wrote ("That would be using something the author actually wrote").

One function gives these names (`nameWhereNeeded`, `packages/enscribe/src/core/name-where-needed.js`; `tabTitle` is
the tab's form of it), and every place that needs one asks it: a page's tab rendered alone, built or live, and a
one-file copy's; a website's page tabs, its menu entries and its pages' names (a page's name is made from the first of
these, its `<meta slug>` being the author's words for that place; `website.md`, "Page identity"); a book's lists of
chapters and contents, its "previous" and "next" links, the link back to its cover and the cover's tab; the words of a
link to a website's page by its name, with none of its own (`settlePageNames`); the live site's tab, which follows the
page and the chapter the reader is on, as each built page's own does (`siteTab`, `bookPageTab`). A name from it goes only where something cannot work
without one; it never becomes a heading, a cover's title or the bar's words. A reference is the one place with an order
of its own (`xref.md`, "Labeled element that is not numbered"): its own words, then its target's number with the
kind's word ("figure 3"), then what the target is called, then nothing, a blank link. The number comes first because a
reference in running text reads so, in LaTeX (`\ref`) and in Quarto (`@fig-cup`) alike; and a target with no name is
not named by its file or a fixed word, because, as Ariel ruled on 25 December 2026, "the object doesn't have a name,
but can have a link". An export whose format requires a title
keeps its format's own word (BITS's `<article-title>` says "Untitled"): that is the format's, not a name where needed.
A tab names the page's title as the run
that shows the page read it (`file.data.enscribeTitle`), so a title an include brings in, or one after a tag left open,
is the tab's as it is the page's.

This element is distinct from HTML's `<title>`, despite sharing a name. HTML's `<title>` sits in `<head>` and represents the browser tab text. Enscribe's `<title>` is a metadata field; the render-mode plugin maps it to HTML's `<title>` for browser rendering.

## Authoring

```
<meta>
  <title | The Document Title>
</meta>
```

The pipe content is the title text, parsed as prose. Inline elements work normally.

## One path to a title

A document's title is written in its `<meta>`, and only there (Ariel, 31 December 2026). `<article | The Document
Title>` was a second path; it is gone, and such a tag is shown as typed (`article.md`).

## Promotion to eHTML

The `enscribeArticleStructuring` and `enscribeBookStructuring` plugins promote `<title>` from `<meta>` to the appropriate eHTML element:

| Surrounding container | Promotion target |
|----------------------|------------------|
| `<article>` | `<article-title>` |
| `<book>` | `<book-title>` |
| `<book-part>` (chapter, etc.) | `<book-part-title>` (rare; chapters typically get titles via shorthand) |

This promotion is mechanical. The metadata authoring vocabulary stays uniform (`<title>` always); the eHTML vocabulary diverges to match each container's expected structure.

## Content

`<title>` content is prose. Inline elements work normally — emphasis, italics for foreign words or taxa, math for mathematical content in titles, citations, and so on.

## Attributes

`id` and `class` are supported for cross-referencing or styling, though title cross-references are unusual in practice.

## JATS mapping

| eHTML (after promotion) | JATS |
|---------------------------|------|
| `<article-title>` | `<article-title>` (inside `<title-group>` inside `<article-meta>`) |
| `<book-title>` | `<book-title>` (inside `<book-title-group>` inside `<book-meta>`) |

The JATS exporter handles the structural wrapping (`<title-group>`, `<book-title-group>`).

## Render-mode lowering

In render mode, the title appears in two places:

- HTML `<head>` `<title>` for the browser tab.
- Visually displayed in the article header or title page (rendered from `<article-title>` in `<article-front>`).

Both come from the same eHTML source.

## See also

- [`<meta>`](meta.md) — the metadata wrapper that holds `<title>`.
- [`<subtitle>`](subtitle.md) — companion element for subtitles.
- [`<article-title>`](article-title.md), [`<book-title>`](book-title.md) — eHTML elements (rarely authored directly).
- [`<article>`](article.md), [`<book>`](book.md) — containers whose shorthand can also supply a title.
