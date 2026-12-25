# The page's columns

How every page Enscribe writes is laid out across the window: an article, and a book's page (its cover, a chapter,
the whole book on one page), on its own, on a website and in a live folder. One rule lays out all of them. The
book's lists are `book-navigation.md`'s; an article's contents list is `toc-and-numbering.md`'s; margin notes are
`sidenotes.md`'s. This spec says where each of them stands, and how wide the text and the margins are.

How many lists a page shows, where they stand, and how wide its text is are **separate settings, and none of them
changes another** (Ariel, #952: "How many lists, where they are, and main text width should all be individual
settings. No assumptions"). An article follows the same rule as a book (Ariel, 2026-12-24; #975).

## The rule

In a window wide enough for its margins and its text's smallest width ("When a page becomes one column", below), a
page is a grid of three columns, named for their place: `left-margin`, `text`, `right-margin`. Each part takes its
column by its name, never by its place in the page's HTML.

- **The text column has the text width** (`--enscribe-content-width`, which a theme or the reader's own control
  sets). The layout's padding comes out of it, as on every page, so the text is as wide as a plain article's.
- **Each margin is as wide as what stands in it, with the gap between it and the text.** A box of lists makes it a
  list's width (`14rem`); margin notes make the right margin the notes' width (`18rem`). A margin with nothing in it
  has no width and no gap.
- **What stands in a margin:**
  - an article's contents list, in the margin of its `toc-location` (`toc-and-numbering.md`);
  - a book's lists, in the margins their `-side` settings name (`book-navigation.md`);
  - margin notes, in the right margin (`sidenotes.md`).
- **What a document keeps a margin for.** A book's page with its lists (its reading interface: separate pages, the
  live folder, a website, one page built with `--toc`) keeps both margins, one for each of its lists: also for a list
  the author turned off, and on a page that has nothing for it (#952; the "three-column layout size"). Any other page
  keeps a margin only for what it shows: an article, and a book built on one page without its lists. That is the
  one difference between pages, and it is what a margin is kept for, not a second layout.
- **Lists on one side stand in one box** (`enscribe-margin-box`), one above the other, the chapter rail first. The
  box stays in place while the text scrolls, and on a website it stays below the top bar.
- **Margin notes pass behind a box in their margin.** The box is an opaque panel of the page's colour, above the
  notes (`book-navigation.md`, "The stacking rule"). So an article's contents list on the right stands in the right
  margin, over its notes, as a book's list does.
- **A page with nothing beside its text** is the same layout with both margins at no width: one column at the text
  width, in the middle of the window.

The stylesheet works each margin's width out from what the page holds, in one place and in one order: the boxes the
page holds, its notes, and the margins a book keeps (`default.css`, "The page's columns"). `margin-css.js` only floats
the notes into the right margin.

**When the window is narrower than the three columns**, the space outside them goes first; then the text narrows,
and the margins keep their width, down to the text's smallest width. Narrower than that, the page is one column: the
left box stands above the text and the right box below it, and margin notes go to the page's list of notes.

## When a page becomes one column

**The text's smallest width is 26.75rem, 428 pixels** (`--enscribe-text-min-width`). That holds 66 characters of the
default text as Chrome draws it on the machine where it was measured: 6.48 pixels a character, in Tinos, which has
Times New Roman's widths and stands in for Georgia where Georgia is not installed. Georgia's characters are wider, so
in Georgia itself it holds fewer; that was not measured. Robert Bringhurst, *The Elements of Typographic Style*
(2.1.2), calls 45 to 75 characters a satisfactory line and 66 the ideal one. Taking the ideal line as the floor is a
choice, not something his range forces: his lower bound, 45 characters (291 pixels), is narrower than the 308 pixels
Ariel ruled too narrow on 2026-12-24.

**A page becomes one column where its text would be narrower than that**, so the width at which it does follows from
the margins it keeps: the two margins it keeps ("The rule", above), the text's smallest width and the page's padding.
A page that keeps no margin is one column at every width. A margin a page keeps counts whether a list stands in it or
not, as a book keeps both. So the switch is right for every combination of lists and notes, and moves with a margin's
width.

The stylesheet holds one switch for each width a mix of kept margins gives, made by `scripts/gen-columns-switch.mjs`
from the stylesheet itself: the widths, the rules that keep a margin, and the values of three columns
(`--enscribe-three-*`), which a page takes from its switch up in place of the one-column values. The script writes the
block between its `BEGIN generated` and `END` lines, in pixels, as a media query's rem is the browser's default size
and not the page's 16 pixels; its `--check` catches a block that no longer follows. A book's chapter arrows stand
beside the text only while the page has its three columns (and from 984 pixels up, the arrows' own width); in one
column the chapter's foot leads on.

What the switch does not yet follow:

- **The room a page has, not the window.** A website with a sidebar (`<config sidebar>`) takes 16rem of the window
  beside the page, and a classic scrollbar about 15 pixels; the switch is set on the window's width, so there the
  text can be narrower than the smallest width (#987).
- **A theme's own widths.** The switches are made from `default.css`; a theme that narrows the gap (`compact`) keeps
  narrower margins, so its pages become one column a little before their text needs to.
- **The reader's text size.** The smallest width is a width, not a count of characters; with a larger text it holds
  fewer of them.
- **A browser without `:has()`** reads only the switches of a book; an article keeps one column there.

## Where it is built

One function writes a page's layout: the wrapper, a box for each margin that has a list in it, and the text
(`packages/enscribe/src/interpreter/lib/page-layout.js`). The compiler calls it for every document it renders (the
one-page book, an article with or without a contents list, a document with margin notes, a plain document), and a
book's page composer (`composeBookBody`, for separate pages, the live folder and a website) writes the same markup.
Every such wrapper carries `enscribe-layout--columns`. It also carries classes that say what the page is:
`enscribe-layout--book` and `enscribe-layout--margin`, which the stylesheet reads for the margins a book keeps and for
the notes' margin, and `enscribe-layout--toc`, `--toc-left` and `--toc-right`, markers that no layout rule reads.

The page's text is its one `<main>`. Whatever holds the page around it (a website's content region) is a plain block,
on the static site and in the live one.
