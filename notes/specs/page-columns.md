# The page's columns

How every page Enscribe writes is laid out across the window: an article, and a book's page (its cover, a chapter,
the whole book on one page), on its own, on a website and in a live folder. One rule lays out all of them. The
book's lists are `book-navigation.md`'s; an article's contents list is `toc-and-numbering.md`'s; margin notes are
`sidenotes.md`'s. This spec says where each of them stands, and how wide the text and the margins are.

How many lists a page shows, where they stand, and how wide its text is are **separate settings, and none of them
changes another** (Ariel, #952: "How many lists, where they are, and main text width should all be individual
settings. No assumptions"). An article follows the same rule as a book (Ariel, 2026-12-24; #975).

## The rule

Above the breakpoint (900 pixels), a page is a grid of three columns, named for their place: `left-margin`, `text`,
`right-margin`. Each part takes its column by its name, never by its place in the page's HTML.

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
and the margins keep their width. Below the breakpoint there are no margins: the left box stands above the text and
the right box below it, and margin notes go to the page's list of notes.

**A book's chapter arrows** stand in the gaps between the text and the margins (`book-navigation.md`,
`page-navigation`).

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
