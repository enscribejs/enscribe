# Book navigation

How a book's navigation chrome is configured — the chapter rail, prev/next links, cover, and the unit
the book paginates into. This is the sibling of `toc-and-numbering.md`: that one governs the contents
listing and numbering of any document; this one governs the cross-chapter chrome of a book.

All settings are `<config>` kwargs, and they apply only to a book (`<meta type=book>`). An article
ignores them.

## Default: a book is navigable

Unlike the table of contents — which is opt-in (off by default) — book navigation chrome is **on by
default for books**. Declaring `<meta type=book>` *is* the opt-in: a multi-chapter book is only usable
with a way to move between chapters, so the chapter rail, prev/next links, and cover appear
automatically. The settings below let an author turn pieces off or tune them; they do not need to be
switched on. (This also matches Quarto and bookdown, where a book's sidebar and page navigation are on
by default, and it preserves the existing book view, which already renders this chrome.)

## Settings

| kwarg | type | default | meaning | lineage |
|---|---|---|---|---|
| `chapter-nav` | switch | on | The persistent chapter rail (the list of chapters, always visible). Its header is the return-to-cover / book-home link. A part's chapters stand under the part's entry (#684). Off leaves its margin empty: the text keeps its width and its place ("The columns" below). | Quarto book `sidebar`, bookdown gitbook sidebar |
| `chapter-nav-depth` | integer | `1` | Rail depth: `1` = chapters only; `2` = chapters plus their sections. It counts from the chapter: a part stands above it, with its chapters under it, at every depth (`toc-and-numbering.md`, "A book's parts"). | Quarto sidebar `collapse-level` |
| `chapter-nav-side` | `left` \| `right` | `left` | Which margin the chapter rail stands in ("The columns" below). Moving it moves the rail and nothing else. Inert when `chapter-nav` is off. | gitbook / Quarto sidebar side |
| `page-navigation` | switch | on | Prev/next chapter navigation: the links with the chapters' names at the foot of each chapter **and** persistent `‹` / `›` chapter arrows (#293) — the Bookdown-style always-reachable affordance so a reader moves between chapters without scrolling. Both read one prev/next source (`prevNextParts`) so they cannot disagree. They follow the book's order of pages, which begins with the **cover** where the book has one (`cover` on): the cover carries the same "next" link and arrow as every chapter page, to the book's first part, and the first part's "previous" leads back to the cover (#960, ruled 2026-12-24; Quarto's and mdBook's first page is the first page of their reading order). One order, built once (`readingOrder`, `interpreter/lib/toc.js`), is what the separate pages, the live book and a website's book page read; it does not depend on the chapter list. The arrows are ONE control with two responsive renderings: on the **desktop** reading layout, chevrons in the gaps between the text and its two margins, at the window's middle while the reader scrolls ("The columns" below), placed from the text's place, which no list changes: so in every book they stand clear of the text and of whatever stands in a margin, a list or margin notes, beside a website's sidebar too (#951, #957, #952, #970; one fault is open: beside a note marked in a quotation, #971), alongside the foot links; on the **narrow / mobile** layout (no gutter), in-flow at the **foot** of the chapter as tappable buttons showing the chevron + destination chapter title (the FPP3 pattern), with the redundant text foot links hidden there — one coherent foot affordance, no overlap. | Quarto `page-navigation`, bookdown page arrows |
| `cover` | switch | on | Show the cover / title page as the book's landing view. Off = land on the book's first part: its front matter (a preface) if it has any, else its first chapter, else its back matter (an appendix); a book with no part of any kind yet lands on its cover all the same (#931). The cover's line "Select a chapter to begin reading." stands only when the cover shows a list of chapters: the chapter list (`chapter-nav`), or the cover's contents (`toc`) (#960). | Enscribe cover route |
| `back-to-top` | switch | off | An optional scroll-to-top control within a chapter (distinct from the rail's return-to-cover link). | Quarto `back-to-top-navigation` |
| `on-this-page` | switch | on | The per-chapter "on this page" rail — the current chapter's section list, in the right margin of the reading interface unless `on-this-page-side` moves it. Off leaves its margin empty: the text keeps its width and its place ("The columns" below). Gated identically in all three shapes (single-scroll, separate-pages, live). | Quarto right-margin TOC |
| `on-this-page-side` | `left` \| `right` | `right` | Which margin the on-this-page rail stands in ("The columns" below). Moving it moves the rail and nothing else. Inert when `on-this-page` is off. | Quarto right-margin TOC side |
| `combined-nav` | switch | off | The **scrollable expanding combined nav** — ONE panel that absorbs the chapter rail *and* the on-this-page rail, the current chapter expanded to its sections (see "The combined expanding nav" below). Off = the two separate navs. | bookdown / Quarto gitbook sidebar |
| `split-by` | `chapter` \| `section` \| `none` | `chapter` | The pagination unit — how the book breaks into navigable pages/routes (see below). | bookdown `split_by` |
| `one-chapter-at-a-time` | switch | on | A book built as one file shows one part at a time: a chapter, a preface, an appendix, with the chapter list, its foot links, the `‹` / `›` arrows and "Show whole book" ("A book built as one file" below). Off shows the whole book as one scroll. A book built as pages shows one part on each page whatever it says. | bookdown and Quarto (one chapter per page); EPUB `rendition:flow` (`scrolled-doc`, `scrolled-continuous`) |

**A part's page** (#684). A part has a page of its own in a book cut into pages, in the live book and on a website,
in the book's order of pages: the "previous" and "next" links lead through it, from the chapter before it to its
first chapter. The page shows the part's heading ("Part I Foundations") and its own text, the words between its tag
and its first chapter, as LaTeX's part page shows its heading alone; its chapters are not on it. The chapter list
beside it shows them, under the part's entry.

**A book with no title** (Ariel, 31 December 2026: `title.md`, "Names where they are needed"; replies 93 and 97). Its
cover shows no title, built and live (rule 1). Where a name is needed for the book (rule 2), it is its main file's name
(`bookNameOf`, given the file by name on the live book): the link back to the cover above a chapter's list
(`book-home-title`), the cover's entry in the book's order of pages (the first chapter's "previous" link and arrow), the
cover's tab and a cover-off book's opening page. On the cover itself that link would lead to the page it stands on,
and needs no name: an untitled book's cover has none. A chapter's page's tab names the chapter, then the book's title
when it has one.

**One maker of a book's pages, built and live** (design-one-site-maker-1.md, step 4). What a book's page shows around
its text is made by one function each, for the built pages and the live book alike; the two differ only in how they
write a chapter's or a section's address (`chapter.html#id` built, `?chapter=chapter#id` live):
- **its rails** (`bookRails`, `toc.js`): the chapter rail, or the combined nav, and the chapter's on-this-page rail.
  The cover has no on-this-page rail; a book with no part draws no rail. With `combined-nav`, `chapter-nav=false`
  shows no nav at all, as "The combined expanding nav" says. Before, four copies of this made the rails: a built
  chapter's page and cover, a live chapter and cover;
- **the cover** (`frontPage`, `render-chapter.js`, as `chapterPage` is a chapter's; "What a chapter's page carries"),
  written from the book's own front part, its `<meta>` with it, by the one compile of it
  (`design-page-from-its-own-tree-1.md`, step 6), in the order the book built as one page shows its front, its body and
  its back: the book's front as the compiler writes it (`<book-front>`: the book's title block, with its title, subtitle,
  authors, date and abstract, then the words before the first chapter and their notes, with the links in them written
  by each surface), then the cover's own lines (its line "Select a chapter to begin reading." and its contents), then
  what the compiler writes of the `<meta>` in the book's back (`<book-back>`: its licence). The two regions are drawn as
  on the book built as one page, each with its rule. A book with neither a `<meta>` nor words before its first part has
  no front region. Before, the cover wrote the book's title alone from a reading of its own, before its line and the
  words, and showed no subtitle, author or licence; no page of a book built as pages showed them. Quarto's book shows the
  subtitle and the authors on its first page and no licence; a single Quarto document shows its licence at its end,
  under "Reuse";
- **its tab** (`bookPageTab`, `publish-pages.js`): a chapter's page names the chapter by the one label rule, then the
  book's title when it has one ("1 · First — A book"); the cover names the book (its title, else its main file's name).
  The live book sets the browser's tab so as the reader moves from view to view, as each built page has its own: before,
  the live book's tab stayed as the live folder's page set it. On a website, the site frames it as it frames every
  page's tab (`website.md`, "Page head metadata").

## Pagination (`split-by`)

`split-by` sets the granularity at which the book becomes navigable units:

- `chapter` (default) — each chapter is its own page/route; the rail and prev/next move between
  chapters. This is what the live render and the static separate-pages build do today. It stays the
  default until Enscribe makes paged output (Ariel, 31 December, Q10: "Yes, until we implement paged
  output."; reply 36-8; `principles.md`, principle 5). The chapter is an
  **addressable page**: static a per-chapter file (`<book-dir>/<stem>.html`), live a query route
  (`?chapter=<stem>`, or `?page=<slug>&chapter=<stem>` inside a website) — analogous forms of the same
  unit. A section WITHIN a chapter is the URL **hash** (`…#<id>`), so a section is independently
  deep-linkable; the chapter (the page) and the section (the hash) never compete for one slot.
  A titled list of references the main file writes outside every chapter (after a chapter file, between two chapter
  files, or before the first chapter, a page before it: interpreter.md, "Book placement"), and a list in a part written
  with the type `bibliography`, stand in a part of
  its own, of the type `bibliography` (#994), so it is a page of its own at its place in the reading order (#764; reply
  29-109, Q3), as every part is. The part's title is the list's title, and its page is named from it. A list with no
  title stands where it is written, on the page of the chapter or the cover that holds it. The words the
  main file writes after a titled list, up to the next part, are in that part, so they are on its page, after the list,
  with their notes, and a link to a place among them goes to that page. A part of the type `bibliography` is named after
  every chapter, so it never takes a chapter's address (a chapter titled "References" keeps `references.html`; the
  list's page is `references-2.html`). The rail and the cover's contents list it as they list a chapter
  (status-reference-lists-question-3.md; reply 29-111). Its entries are its page's places, so a link to one goes to
  that page (spec-internal-links.md). A book
  with no chapter still lands on its cover; where its words cite a work, its list is a page after the cover
  (principles.md, "Structure never fails the build").
- `section` — split one level deeper, so each top-level section is its own unit.
- `none` — the whole book is one file, with the rail acting as in-page jump links; it shows one chapter at a time by
  default (`one-chapter-at-a-time`), one scroll with the setting off.

`chapter` is the implemented paginated unit (the live render and the static separate-pages build).
`none` — the whole book in one file — is realized by the static `build --single-page` (its reading
interface honors the same book-nav config; see "A book built as one file" below), so it is **not**
deferred. Only `section` remains deferred.

## What a chapter's page carries

A chapter's page, built as a file of its own, shown in the live book or on a website, carries what the chapter's words
need, as the book built as one page does (`design-page-from-its-own-tree-1.md`, step 2):
- the theme the build is given (`--theme=name`), else the book's own (`<config theme>`), and its text width;
- strict mode's style, in a book that sets `strict-mode`;
- the hover preview, where the chapter holds a note, a cross-reference or a citation;
- what draws its diagrams, where it holds one;
- the entries of the lists of references for the works it cites that the page does not list itself, hidden after the
  chapter, so a citation's preview shows the work, as Quarto's chapter page carries them (`display: none`). Each is the
  entry the citation names (`data-refs`), as its list shows it, with its id; a citation in a box or a table's cell
  counts, as the list step counts it; the chapter's own words are unchanged (`render-parity.md`; step 3).

The compile of the chapter names each file it puts on its page (`pipeline.md`, "Each file is named"). The page carries
the ones named for the document, and chooses none of them itself: their styles before the chapter, so it is drawn with
them, and their scripts at its end, after the frame's, so its words and its lists wait for none of them (#717). A
website's pages are compiled with no diagram's program (`dslMode` `skip`): there the website's shell brings each page's,
from the diagrams the page holds (`render-quality.md`, the static website's diagrams). A live view the router draws for an address the book does not hold
carries the files of a page that shows nothing, so it has the book's look. The files are written with nothing between
them, as a live view writes its own, so the live book's editor, which puts a view's files in their places at each draw,
draws the view a reader reads. A chapter with no note and no
diagram brings no preview and no drawing program. The cover carries the files of its own compile, of the words written
before the first chapter, or of none, so the theme reaches it too, and the entries those words cite.

The page's layout and its lists are its frame's: the masthead, the chapter rail, the on-this-page list, the prev/next
links and arrows, the control back to the top. Their styles and scripts come from the book's settings, in one list
(`bookFrameStyles` and `bookFrameScripts`, `book-nav-asset.js`), which the built pages and the live book both ask; a
website's head holds the styles of every book's frame. The fonts and the math styles every page shares are the frame's
links (`HEAD_ASSET_LINKS`), as on a website's pages.

## A book built as one file (`render`, `build --single-page`)

A book built as one file, with `render` or `build --single-page`, shows its lists by its settings, as its pages do, and
asks for nothing on the command line (Ariel, 1 January 2027, "C1: Agree yes"; reply 39-120). The compiler writes a
book's reading interface whenever it writes a whole book, by the one shared reader of the book's navigation
(`resolveBookNavConfig`). A page of a book built as pages is written by the same compiler with one part, and its frame
holds the lists: the page builder (`render-chapter.js`, `pageTree`, the one way every page of a book is written, built,
on a website or live) marks that run (`ENSCRIBE_BOOK_PAGE`), and the compiler writes no list there. Per key on this
surface:

- `chapter-nav`, `chapter-nav-depth`, `page-navigation`, `on-this-page` — **honored**, identically to
  the other two shapes: the persistent chapter rail (in-page jump links), its depth, the prev/next foot
  bar and arrows (in-page anchors), and the on-this-page rail. One file has no cover page, so its order of
  parts begins with the first part, which has no "previous"; on the separate pages it leads to the cover (#960).
- `cover` — **N/A**: `cover` selects the landing view among a book's addressable pages/routes, which do
  not exist in one file (its title page is the top of the file).
- `back-to-top` — **N/A**: the scroll-to-top control is separate-pages/live chrome, not part of the
  compiler's one-file reading interface. (Bringing it here is a nav-parity enhancement, tracked
  separately.)
- `split-by` — the surface **is** `split-by=none`, so a `split-by` value is moot here and fires no
  "not built" warning (the pagination-deferred warning applies only where the book actually paginates).
- A `<config toc …>` in the book gives its contents listing in place of the reading interface, as it did before
  (`toc-and-numbering.md`).

**One chapter at a time (`one-chapter-at-a-time`, on by default).** Ariel, 1 January 2027: "The default view of a book
should be one chapter at a time like bookdown, quarto, epub. I think if someone wants a long scroll instead of arrows,
then that can be a setting." (replies 39-122 and 39-123). So a book built as one file opens on one part at a time: a
chapter, a preface, an appendix (the paging script, `page-parts/chapter-nav.js`). `<config -one-chapter-at-a-time />`,
or `--one-chapter-at-a-time=false` on the command line, gives the whole book as one scroll.
- **What the reader sees.** The file opens on its first part, or on the part an address names (`#ch:rain`), with the
  chapter list and, beside it, "Show whole book", which shows every part and becomes "Read by chapter". The part shown
  keeps its own foot links, the ones `page-navigation` places, and its `‹` / `›` arrows, drawn by the code that draws
  them on a book's pages (`chapterNavArrows`, `lib/toc.js`). So the links name each chapter as every list does ("1
  Wells", never "1Wells"; a note in its title is no word of it: `toc-and-numbering.md`, "Scope and links"). A link to
  another part, a cross-reference included, shows that part. The ←/→ keys lead on too. The script takes a plain click on
  such a link only; a click with Ctrl, Cmd, Shift or Alt held is the browser's (`website.md`, "URL schemes and the
  parity contract", the live surface; #1110).
- **No words are lost**, where the browser can search a hidden part's words. There a part the script hides is
  `hidden="until-found"`: the browser's find-in-page searches its words, and when it finds one there, the script shows
  that part (`beforematch`). In a browser that cannot, the part is hidden by a class, and find-in-page finds the shown
  part's words only; the lists, the links, the arrows and the keys reach every part. A part that holds the shown chapter
  hides its own words (its heading, its own text) by the class in either browser (its title block has no box to hide
  until found), so find-in-page does not find them while one of its chapters is shown (#1145; the page Known rough
  edges lists it). Printing prints the whole book:
  the hiding is for the screen only. With scripts off, the file is the whole book as one scroll, with its foot links.
- **The arrows** stand beside the part shown while one part at a time is shown (the page is marked
  `enscribe-one-chapter`). A book set to one scroll (`-one-chapter-at-a-time`) has none written: a page holds nothing its
  settings say it does not show (reply 39-127). A paged book's reader who presses "Show whole book" has them hidden
  there, since that is the reader's choice on the page; each part's would stand under the one before, and the foot links
  lead on.
- With `page-navigation` off there are no foot links or arrows; the chapter rail, the ←/→ keys and "Show whole book"
  still lead on. A page with neither the rail nor the foot links (`chapter-nav=false` and `page-navigation=false`)
  offers no way to a hidden part, so the script does not page it: the book stays one scroll.
- A book built as pages shows one part on each page, whatever the setting says.

**A book in another page** (reply 39-127, the project manager's call on question B2; Ariel may overrule it). A program
can write a document into a page of its own: the library's `render`, `renderAsync` and `renderMasterAsync`, and the
functions that write into an element (`renderInto`, `renderIntoAsync`, `renderMasterIntoAsync`), and the command's
`--fragment`. A book written so is one scroll, with its lists. Its paging script listens to the keys, the clicks and the
address of the whole page, which is the other program's, so it is not written there, and neither are the arrows. Ariel,
24 December 2026: "Whatever the author asks for unless it would cause an error." Each of those callers gives the
pipeline the option `intoAnotherPage`, and the step that reads the run's settings (`enscribeRunSettings`) makes the
run's `one-chapter-at-a-time` false, over what the book says. A run that asked for paging itself, on the command line
or in the program's `settings`, is told that it is not used. The pages the library writes as its own, a live page and
the editor's, keep the book's setting.

**A book written in HTML, in the browser** (reply 39-128, Ariel's answer to question B1). The library of HTML documents
(`enscribe.defineElements()`, `elements/library.js`) writes each tag's own parts into the author's page, and a link's
target beside its tag (`ehtml-spelling.md`, "Where Enscribe's added parts go"). A book's lists, its foot links, its
arrows and its paging belong to no tag: they are the frame of a page, and the author's page is the frame here. So the
library reads a book as a page of a book built as pages is read (`ENSCRIBE_BOOK_PAGE`): the compiler writes no chapter
list, no foot links and no arrows, and the book is one scroll. Before, the library showed a book's foot links and its
arrows, and none of its lists. A book written in HTML read with a frame, which would give it its lists in full, is a
design note for after 0.6. Built with `enscribe build`, the same book shows its lists by its settings, as a book in the
shorthand does.

## The columns (#952)

A book has two navigation elements: the **whole-book chapter rail** (the ToC) and the **in-page
section nav** (the "on this page" rail). How many of them a book shows, where they stand, and how wide
its text is are **separate settings, and none of them changes another**. Every page of a book is laid
out by the rule of every page, `page-columns.md`. For a book it means:

- **The text column has one width and one place** on the cover, on a chapter with sections and on one
  without. No list changes its width or its place.
- **A list stands in the margin of the side the author chose** (`chapter-nav-side`,
  `on-this-page-side`), in that side's box; two lists on one side stand one above the other, the chapter
  rail first.
- **A book keeps both margins**, one for each of its lists: a list that is off, or that a page has
  nothing for, leaves its margin empty, at its width. The on-this-page rail on the cover, or on a chapter
  with no sections, is such a list: its side still has a box on every page, an empty one there. So
  turning a list off or moving it changes that list and nothing else. Margin notes widen the right margin
  to their own width. With `<config +wide />` the text takes, on every page, a margin that no list and no
  note uses (`page-columns.md`, "The text's width").
- **The chapter arrows stand in the gaps between the text and the margins** (`page-navigation`). They are
  placed from the text's place, never from a list or the window: their box stands at the end of the text,
  as wide as the text, and while the page has its three columns it stays at the window's middle as the
  reader scrolls (sticky, with no height), and each arrow stands in the middle of its gap, half a gap and
  half an arrow outside the text. Each arrow is two thirds of the gap wide, and at most 2rem, so it keeps
  clear of the text and the margin in every theme: 2rem in the default theme's 3rem gap, about 1.17rem in
  `compact`'s 1.75rem, and 2rem still where an author widens the gap (#1051). So they stand beside the
  text wherever the text stands, beside a website's sidebar too (#970). They stand no lower than the
  chapter's end: on a page that ends above the window's middle, such as a book's cover or a short chapter,
  they stand at its end, beside the links at its foot, and on a longer one they go up with its end once
  that rises past the middle. A margin that `wide` gives to the text has no gap, so no chevron stands on
  that side; the links at the chapter's foot lead on. Whatever its size, an arrow takes a click anywhere in
  a square 24 px across around its middle, as WCAG 2.2 asks of a target (2.5.8, Target Size (Minimum): a
  square of 24 by 24 CSS pixels fits inside it), and never wider than its gap less a pixel on each side, so
  that rounding never puts it over the text or into the margin; where the gap is narrower than 26 px (a small
  text size in the browser, or a gap an author narrows), the square is the gap's width less those two
  pixels. The square draws nothing and moves
  nothing. `compact`'s arrow, about 18.7 px across, takes a click up to 12 px either side of its middle,
  and the default theme's round 2rem arrow takes one in the square's corners too, where its circle does
  not reach (#1051). At rest an arrow's chevron is drawn in the muted text colour
  (`--enscribe-text-muted`) and nothing dims it, so it stands at 3:1 or more against the page, as WCAG 2.2
  asks of what shows a control (1.4.11, Non-text Contrast); the dark check holds that token to 3:1 in every
  theme. Pointed at or focused, it takes the link colour. An opacity would dim the chevron where the
  contrast check cannot see it, so no rule dims an arrow so (#1106). (Open fault: a note marked in a
  quotation stands off its margin, #971.)

Below 61.5em (984 pixels at the browser's default text size) the chapter arrows stand at the chapter's foot.
This holds on **every** book surface — single-scroll (`--single-page`), separate-pages, live, and website book pages: all four read the sides
from one placement reader (`resolveBookPlacement`) and write the same layout (`page-columns.md`, "Where
it is built").

The **scrollable expanding combined nav** (bookdown/Quarto style, where the current chapter's rail
entry expands to its sections) is #459 **part 2** — see "The combined expanding nav" below.

## The stacking rule (margin notes + a list in the same margin) — required behavior, NOT a bug

When a book uses margin notes (`note-position=margin`, see `notes/specs/settings.md` and the notes
family) **and** a list in the right margin (the on-this-page rail by default), the two share that margin
by an explicit layering model that a future session **must not mistake for a defect**:

- **Notes are tied to the page text and scroll with it.** A margin note floats into the right margin
  beside its marker; as the reader scrolls, the note moves with its paragraph.
- **A margin's lists stay in place and stand _above_ the notes.** The box that holds a side's lists
  stays in place while the text scrolls, with a higher stacking order (an opaque, page-coloured panel).
- **Therefore a list in the right margin makes the notes pass _behind_ it while scrolling.** This is the author's chosen composition — Enscribe does **not** block or "fix"
  it. The nav's opaque panel cleanly occludes the notes as they pass under it; nothing is lost (the
  note is still in the gutter, just momentarily behind the nav). Placing the lists and the notes on
  **opposite** sides (e.g. both lists left, notes right) leaves the notes fully unobstructed.
- **Recommended pairing for margin-note authors:** the expanding combined nav (`combined-nav`, below),
  which puts a single nav on one side (the left by default) and leaves the other margin free for notes.

*Delivery note (margin projection on every surface — #459 part 1 layering + #467 projection):* the
margin-note **layering** above is authored once and applies wherever book margin notes are rendered.
Margin notes now **project on all four surfaces**. The single-scroll (`--single-page`) book projects
them in the whole-document compile; the separate-pages / live / website book surfaces render each
chapter in isolation (`renderChapter`), and #467 makes the note bodies reach that per-chapter render:

- A **chapter-scope** note (the default in a book — including every note when the document sets
  `note-position=margin`) collects into its own `<book-part>`, so `renderChapter` projects its side
  note with no extra work and has its list.
- A note that the book lists **outside the chapter** (a per-note `<note position=margin>`, and with
  `note-scope=document` or `section` the others) is added to the page: `withItsNotes` gives a chapter's page,
  and the cover, the entries of the notes it marks — **display-only, so the archival eHTML/JATS `<book-back>`
  list is untouched**. So a page lists every note it marks (`sidenotes.md`, "No note is hidden").

The book+margin layering CSS and the `.enscribe-layout--margin` wrapper class ride each chapter's frame (the
book's frame styles, `bookFrameStyles`, on the built pages and in the live book; a website's `universalHeadStyle`),
since a chapter's page takes its layout from its frame ("What a chapter's page carries"). A **note-less** chapter in a margin book still reproduces
the whole-document margin layout wrapper so it nests identically to the full render (byte-parity holds
per chapter, its list of notes aside — see `test/margin-book-parity.test.js`).

## The combined expanding nav (#459 part 2)

`combined-nav` turns the book's two navs into **one** scrollable panel — the bookdown/Quarto gitbook
sidebar. Instead of a whole-book chapter rail on one side and an in-page section rail on the other,
a single panel lists **every** chapter and **expands the current chapter to its sections**; the other
chapters are collapsed. It **absorbs** the on-this-page rail (the current chapter's sections appear
inline under its entry), so only one nav occupies the margin — and it takes **one** side, leaving the
other margin free. That is why it is the recommended pairing for margin-note authors.

**Static-correct, no JS required.** Each rendered page knows its own chapter, so the current chapter is
expanded in the **static markup** (its rail entry carries `--open`, and CSS shows its section list) with
no script. Click-to-expand of *other* chapters is a **progressive enhancement**: where scripts run, a
caret on each chapter (hidden until then, so a no-JS reader sees no dead control) toggles that chapter's
sections open/closed. The enhancement script is idempotent and re-runs after every live content swap
(`executeAssets`), so the expansion survives live chapter navigation.

**It stands in its side's margin, like any list** ("The columns" above): the single panel is a
scrollable box in the margin of `chapter-nav-side`, and the other margin stays empty, at its width. So it
works identically on all four surfaces — single-scroll (`--single-page`), separate-pages, live, and
website book pages — from the one placement reader, the same layout, and one stylesheet.

**What the other keys mean while combined** (they keep their names; the combined mode reinterprets a
few, stated here so nothing is silently dead):

- `chapter-nav` — the combined panel **is** the chapter nav. `chapter-nav=false` therefore shows **no
  nav at all** (there is nothing to combine).
- `on-this-page` — toggles whether the current chapter **expands to its sections**. On (default): the
  current chapter is expanded (`--open`) and every chapter carries its collapsible section list. Off:
  the panel lists **chapters only**, no expansion (and no carets).
- `chapter-nav-side` — chooses the **single panel's side** (default `left`, which leaves the right
  margin — the default note gutter — clear).
- `on-this-page-side` — **inert**: there is no separate on-this-page rail to place.
- `chapter-nav-depth` — the depth of the expanded chapter's section list (`1` = its top-level sections;
  `≥2` nests deeper), reusing the same rail-depth machinery.
- `page-navigation`, `cover`, `back-to-top` — **unchanged** (they are separate chrome, not part of the
  nav panel).

**In a book built as one file, as one scroll** there is no per-page "current" chapter, so the panel expands
the **first** chapter (the top of the scroll, where the reader lands); click-to-expand opens the rest.
As with all book-nav config on that surface, the reading interface (hence the combined panel) follows the book's
settings — see "A book built as one file" above.

**Default byte-stability.** `combined-nav` off is byte-identical to before #459 part 2: the combined
markup, CSS, and script ship only when the mode is on, so an unconfigured book renders the exact
separate-nav layout it always did.

## eHTML form

Like the contents/numbering settings, these are `<config>` kwargs that map one-to-one onto canonical
HTML attributes on the `<config>` element — `<config chapter-nav page-navigation split-by="chapter">` —
with no structural expansion.

And the same Rule 2 discipline applies: eHTML stays **declarative**. The chapter rail, the prev/next
links, and the cover are all *computable* from the book's structure plus this config, so they are not
materialized in the source — the render generates the chrome. eHTML carries the book's `<book-part>`
structure and the `<config>` directives; the navigation is a render product, never a source node.

## Scope

Book-only, gated on `<meta type=book>`. Settings live in the book master's `<config>` and apply
book-wide. A `<config>` in a chapter's own file holds no setting: it is shown as typed, with a run warning
(`master-document.md`, §`<config>`). (Per-page override layering is deferred, as in the contents/numbering spec: a chapter's own settings
are "not now", Ariel, 31 December, evening; reply 36-12.)

## Deferred (named, not in this spec)

- `split-by: section` (only `chapter` — paginated — and `none` — the `--single-page` single scroll —
  are built).
- Per-page override layering of book-wide settings.
- Search, downloads, and other sidebar tools (bookdown/Quarto offer these; out of scope here).

---

*Spec note for whoever wires this:* fit the headings to the `notes/specs/` house style and attach
predicate IDs where behavior is gate-tested (the on-by-default-for-books behavior and the
`chapter-nav` / `page-navigation` / `cover` toggles are the candidates). The user-facing docs (authoring
guide + eHTML reference) describe these by role and link back here for the authoritative list rather
than duplicating the table (Rule 2).
