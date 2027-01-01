# The page's columns

How every page Enscribe writes is laid out across the room it has: an article, and a book's page (its cover, a chapter,
the whole book on one page), on its own, on a website and in a live folder. One rule lays out all of them. The
book's lists are `book-navigation.md`'s; an article's contents list is `toc-and-numbering.md`'s; margin notes are
`sidenotes.md`'s. This spec says where each of them stands, and how wide the text and the margins are.

How many lists a page shows, where they stand, and how wide its text is are **separate settings, and none of them
changes another** (Ariel, #952: "How many lists, where they are, and main text width should all be individual
settings. No assumptions"). An article follows the same rule as a book (Ariel, 2026-12-24; #975). The text's width
has two settings of its own, `text-width` and `wide` ("The text's width", below).

## The rule

Where a page has room for its margins and its text's smallest width ("When a page becomes one column", below), a
page is a grid of three columns, named for their place: `left-margin`, `text`, `right-margin`. Each part takes its
column by its name, never by its place in the page's HTML.

- **The text column has the text width** (`--enscribe-content-width`, which a theme, the document's `text-width` or
  the reader's own control sets). The layout's padding comes out of it, as on every page, so the text is as wide as a
  plain article's. With `wide`, the text column also takes each margin nothing stands in ("The text's width").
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
  keeps a margin only for what it shows: an article, and a book built on one page without its lists. A book with
  `wide` keeps a margin only for what it shows too. That is the one difference between pages, and it is what a margin
  is kept for, not a second layout.
- **Lists on one side stand in one box** (`enscribe-margin-box`), one above the other, the chapter rail first. The
  box stays in place while the text scrolls, and on a website it stays below the top bar.
- **A book's page has a box on each side where the book's settings put a list**, also where the page has nothing for
  it: the cover has no on-this-page list, and nor has a chapter with no sections. That box is empty. So every page of
  a book shows the same margins, and its text keeps one width and one place with `wide` too. The settings decide it,
  not the pages: the chapter rail's side when the rail is on (`chapter-nav`; with `combined-nav` the one list stands
  there, and with the rail off there is none), and the on-this-page list's side when that list is on and not
  combined.
- **Margin notes pass behind a box in their margin.** The box is an opaque panel of the page's colour, above the
  notes (`book-navigation.md`, "The stacking rule"). So an article's contents list on the right stands in the right
  margin, over its notes, as a book's list does.
- **A page with nothing beside its text** is the same layout with both margins at no width: one column at the text
  width, in the middle of its room.

The stylesheet works each margin's width out from what the page holds, in one place and in one order: the boxes the
page holds, its notes, the margins a book keeps, and with `wide` the margins nothing stands in (`default.css`, "The
page's columns"). `page-parts/margin.css` only floats the notes into the right margin.

**When the page's room is narrower than the three columns**, the space outside them goes first; then the text narrows,
and the margins keep their width, down to the text's smallest width. Narrower than that, the page is one column: the
left box stands above the text and the right box below it, and margin notes go to the page's list of notes.

## When a page becomes one column

**The page's room is the width of the box it stands in.** On a page of its own and in a live folder, that box is the
page's root: as wide as the window, less a classic scrollbar. On a website it is the box that holds the page
(`.content`): as wide as the window, or, beside a sidebar, what the sidebar's column and the gap beside it leave of
the site's frame (`master-document.md`). The stylesheet names each of these boxes the room
(`container: enscribe-room / inline-size`), and the nearest one around a page is the one whose width decides where the page becomes one column (#987).
Naming a box the room changes nothing else: the button back to the top still stands in the window, and the chapter
arrows stand beside the text (`book-navigation.md`, "The columns"). The editor's frame around a page is not a room: in
View it draws no box of its own, so the page stands in the room around it, and Side by side lays the page out in one
column by rules of its own (`delivery-modes.md`, "One control: View, Edit, Side by side").

A width in pixels in this spec is the width at the browser's default text size, 16 pixels. A reader who sets a larger
text size in the browser's settings gets every width written in `rem`, the widths where a page becomes one column among them, larger in step with the text
(`settings.md`, "The browser's own text size is the base"; #855).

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
not, as a book keeps both. So the width where a page becomes one column is right for every combination of lists and notes, and moves with a margin's
width.

The stylesheet holds, for each mix of kept margins, the width where a page becomes one column, made by `scripts/gen-columns-switch.mjs`
from the stylesheet itself: the widths, the rules that keep a margin, and the values of three columns
(`--enscribe-three-*`), which a page takes from that width up in place of the one-column values. The script writes the
block between its `BEGIN generated` and `END` lines, as queries on the page's room (`@container enscribe-room`), in
`rem`: the width where a page becomes one column is the sum of the widths as the stylesheet writes them (46.75rem: 748 pixels at the default size,
and 1122 at 24 pixels). A `rem` is the page's root's text size in a query too, so the sum holds in any room, whatever
text size the room's own box has: a website's `.content` has the body's. Its `--check` catches a block that no longer
follows. A book's chapter arrows stand beside the text only while the page has its three columns (and from 61.5em up,
the arrows' own width, 984 pixels at the default size); in one column the chapter's foot leads on.

What the width where a page becomes one column does not yet follow:

- **A theme's own widths.** These widths are made from `default.css`; a theme that narrows the gap (`compact`) keeps
  narrower margins, so its pages become one column a little before their text needs to.
- **The text size set in the page's gear.** The browser's own size moves the smallest width and every width where a page becomes one column with the
  text, so the smallest width holds its 66 characters at any size the browser's settings give. The gear's size
  changes the text alone (`--enscribe-text-base`), not the widths, so with a larger size there the smallest width
  holds fewer characters.
- **A text width written in pixels.** The default theme, `compact` and `modern` write the text width in `px`
  (`--enscribe-content-width`; `tufte` writes it in `rem`), so it does not grow with the browser's text size, while
  the smallest width does. With a large enough text size, the text width less the page's padding is narrower than
  the smallest width, and a page with three columns has a text narrower than it: in `compact`, with the browser's
  text at 24 pixels, a text of 568 pixels against 642. One column would give the text the same width, so the
  reader loses nothing. Whether a text width should grow with the text is not decided.
- **A browser without `:has()`** reads only a book's widths where a page becomes one column; an article keeps one column there.
- **A browser without queries on a box's size** (Chrome before 106, Firefox before 110, Safari before 16) reads no
  width where a page becomes one column: every page is one column there.

## The text's width: `text-width` and `wide`

Two settings in `<config>` let an author set the text's width without knowing the stylesheet (Ariel, 2026-12-24:
"It needs to be easy." "This is for authors, not web designers."). Each keeps one meaning whether the other is there
or not.

**`text-width` is the width of a line of text,** as a length: `46rem`, `740px`, `40em` or `70ch`.

- The text is exactly that wide wherever its room holds it, on a phone too. The setting adds the page's
  padding on both sides and sets the value a theme sets, `--enscribe-content-width`; every layout reads that value,
  and puts its own padding in the place of the page's (a phone's is smaller).
- With no setting, the theme decides, as before.
- The reader's own "Text width" control still wins on the reader's screen. It sets the same value on the page's root
  element, and no stylesheet overrides that.
- A value that is not such a length is no setting: a number with no unit, another unit (a share such as `80%` is a
  share of a window, not a line's width), or zero. Config discovery warns at the setting, and the theme's width
  applies (`lib/text-width.js` says what a text width is, for the check and for the stylesheet).
- It reaches a page wherever the document's theme reaches it, written in the same `<style>` after the theme
  (`lib/document-tokens.js`): an article's own page; every page of a book, set once in its main file; every page of a
  website, set in its main file, where a page can set its own, built or live; a one-file copy of a website's page. A
  book on a website keeps its own, set in its main file, as an article keeps its own, and takes the site's where it
  sets none; its theme does the same (reply 77: "the author's own setting holds, for all three").
- A width a document sets weighs more than a theme's, wherever each is written. So a website's `text-width` holds on
  a page that sets only a theme of its own, and a page's own `text-width` holds over the website's.

**`wide` lets the text take the margins nothing stands in.** It is on or off (`<config +wide />`, `-wide`), and
off by default.

- Off, the page is laid out as "The rule" says: a margin a book keeps for nothing stays empty, and any other page
  gives the text its width in the middle.
- On, the text column also takes each margin of a book's page in which nothing stands: a list's width with its gap
  beside the text (`14rem` and `3rem`). A margin in use keeps its width: a list's, or the notes'.
- What stands in a book's margins is decided for the whole book, by its settings (the boxes above, written on every
  page). So a list that a page has nothing for still keeps its margin, and the text keeps one width and one place on
  every page.
- In the default theme, at 1600 pixels, the text is:

  | page | off | on |
  |---|---|---|
  | a book with both its lists | 712 | 712: both margins are the lists' |
  | a book with one list | 712 | 984: the text takes the other margin |
  | a book with no list | 712 | 1256: the text takes both margins |
  | a book with margin notes and the chapter rail | 712 | 712 |
  | a book with margin notes and no list | 712 | 984: the notes keep the right margin |
  | an article on its own | 712 | 1256 |
  | an article with a contents list, or with margin notes | 712 | 984 |
  | an article with a contents list on the left and margin notes | 712 | 712 |
  | an article with a contents list on the right and margin notes | 712 | 984: both stand in the right margin |

- With both settings, the text is `text-width` wide and takes the free margins as well: `<config +wide
  text-width=40rem />` in a book with no list gives a text of 640 and 544 pixels, 1184 in all.
- In a narrower room the text narrows and the margins in use keep their width. A margin `wide` frees is not a
  margin the page keeps, so the page becomes one column where the margins in use and the text's smallest width say
  ("When a page becomes one column"). A book with one list and `wide` becomes one column at 748 pixels, as an article
  with a contents list does. A page with `wide` and nothing beside its text is one column at every width, up to its
  full width.
- **A book's chapter arrows stand in the gap between the text and a margin** (`book-navigation.md`, "The columns").
  A margin `wide` frees has no gap, so no chevron stands on that side; the links at the chapter's foot lead on, as
  they do in a narrower window. A chevron beside a margin in use stands as before.
- **A website's main file sets `wide` for every page of the site,** as it sets the theme and `text-width` (reply
  76: "One rule for the three: what a website's main file says about the look holds for every page, and a page's own
  `<config>` can say otherwise."). A page's own `wide` or `wide=false` holds on that page: an article's in its own
  file, a book's in the book's main file, which is the `<config>` of each of its pages. It reaches the pages of the
  built site, the page the editor on a built page draws, a one-file copy of a page, and the pages of the live copy of
  the website.

Other tools offer the same choice as one word: Quarto's `page-layout: full`, which "automatically expands the content
area to use the sidebar and margin region if no content is placed within those regions", and the Jekyll theme
Minimal Mistakes' `classes: wide`. Enscribe decides the free margins for the whole book, not for each page, so the
text keeps its place, and it keeps the exact width a separate setting.

## Where it is built

One function writes a page's layout: the wrapper, a box for each margin a list stands in (for a book, each side its
settings put a list on, empty on a page that has nothing for it), and the text
(`packages/enscribe/src/interpreter/lib/page-layout.js`). The compiler calls it for every document it renders (the
one-page book, an article with or without a contents list, a document with margin notes, a plain document), and a
book's page composer (`composeBookBody`, for separate pages, the live folder and a website) writes the same markup.
Every such wrapper carries `enscribe-layout--columns`. It also carries classes that say what the page is:
`enscribe-layout--book` and `enscribe-layout--margin`, which the stylesheet reads for the margins a book keeps and for
the notes' margin; `enscribe-layout--wide`, for a document with `wide`; and `enscribe-layout--toc`, `--toc-left` and
`--toc-right`, markers that no layout rule reads. The compiler adds `--wide` to the page's layout where it makes sure
one is there, after the lists and the notes; a book's page composer adds it from the book's settings
(`resolveBookNavConfig`), as it adds `--margin`. Both read the setting with one function, `readWide` in
`lib/page-layout.js`: the document's own `wide`, else the look of the website it is a page of, which a website's build
gives each page's run (`ENSCRIBE_SITE_LOOK`; the editor on a built page and a one-file copy of a page carry the same
look, and the live website reads it from its main file; each, the built site too, gives it to the run through `siteLinks` in `master-document/cross-page-links.js`).
One function reads the look a page's run is given from a website's main file, `siteLook` in `lib/document-tokens.js`,
for the built site and the live one; the theme and the width in the head are `documentTokensCss` of the same
settings. **One function decides the look of a page of a website,** `pageLook` in the same file: the document's own
theme, `text-width` and `wide` (an article's in its own file, a book's in its main file), else the site's, with the
site's light or dark; `theme=default` is a page's own choice too. `readWide` asks it, and every surface writes it in
the page's head (`lookTokensCss`), so a page with a theme of its own shows that theme alone, not laid over the site's:
the built site for each page (`static-website.js`), and the live site, the editor on a built page and a one-file copy
at each draw, from the run that drew the page (`showRunLook`, `browser.js`), so a theme the author changes shows at
once. An article's own theme also stands in its content, where the compiler writes it for any article. Which sides of a book get a box comes from one function,
`bookListSides` in `assets/book-nav-asset.js`, which both composers call. Nothing places the chapter arrows from the
page's width or the window's: they stand in a box at the end of the text (`book-navigation.md`, "The columns"; #970).

The page's text is its one `<main>`. Whatever holds the page around it (a website's content region) is a plain block,
on the static site and in the live one.
