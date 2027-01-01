# Website: the composition document class

A **website** (`<meta type=website>`) is enscribe's third document class, alongside article and book:
a multi-page site assembled from a master document, where **each page is itself natively an article
or a book**. This spec is the normative blueprint of the website-specific model — how pages compose
into a site, how cross-page references resolve, how page identity and URLs are formed, and the
always-render invariants the site build holds. It sits inside the multi-file frame
`notes/specs/master-document.md` provides (which owns *general* multi-file assembly); this spec owns
what is *website-specific*. Page-slug identity and the `<a {slug}>` link form are owned by
`notes/specs/spec-internal-links.md`; the live/static parity contract by
`notes/specs/render-parity.md`. Output is **HTML only** — a site is not a scholarly document, so
there is no JATS/BITS projection.

## What a website is

The master declares a navigation tree — a `<nav>` of `<item>` pages and `<nav-group>` groups — and
that tree is the single source of truth for site structure (the general nav shape is specified in
`master-document.md` §Website structure). A page's content is an ordinary enscribe document: an
`<item src>` resolves to a page-directory body or a flat `.emd`, and that file is itself a
`<meta type=article>` or a `<meta type=book>` master, which reads the names it writes from its own
folder (`master-document.md` §Path resolution, "A website's page reads from its own file's folder"). A website is therefore **not a second
renderer**: a page renders through the *same* single-document path that produces a standalone article
or book. The website layer is composition *around* those native renders, not a parallel pipeline.

## The composition model

The site is built by **composition over one merged site cross-reference registry**, in two phases.
Nothing is flattened: each page is numbered and rendered in its **own native scope**.

**Phase 1 — number natively, harvest, merge.** Each page is numbered in its own native scope (an
article as an article; a book as a book, with chapters) — *without rendering*. From each page's
numbered tree its cross-reference registry is harvested, and **every anchor is merged into one site
registry** keyed:

> `anchor → { native number, owner, title, type }`

where the *native number* is the string the target's own scope produces (a book figure's `2.1`, an
article figure's `1`), and the *owner* is the page — or, for a book page, the specific chapter-page —
on which the anchor renders. Phase 1 reads every page first, then names the pages from their runs (§Page identity),
then keeps each run's registry under its page's name (`composeSiteRegistry`, `master-document/compose-site.js`). A
book's chapter pages are named as Phase 2 names them, with the book's cover name (`spec-internal-links.md`, "Output
URLs"), so an owner is the chapter page the anchor renders on (#1125).

**Phase 2 — render natively over a read-through.** Each page is rendered natively (article scope or
book scope intact). Before rendering, the page's numbering registry is **seeded as a read-through over
the site registry**: a lookup the page's own scope satisfies is answered locally (its own numbering
shadows), and only a **cross-page** anchor — one the page does not own — falls through to the site
registry, which returns the target's **native** number verbatim (the read-through hands back the
harvested number with no scope re-prefixing, so a book target keeps `2.1` and an article target keeps
`1`). The rendered page's outbound cross-page reference hrefs are then realized to the owner page's URL
(see *URL schemes*). So is a link the author wrote to an id on another page (`<a href="#sec:results">`). The links of
a page's own lists and the signs beside its headings are not: they stay on their page, also when another page's author
gave a heading the same id.

**One reading of a page (`readPage`, `master-document/read-page.js`).** Each phase reads each page of the
built site through one function, and the site's footer goes through it too (design-website-builds-1.md,
accepted in reply 70 to session 42). A read:

1. parses the page's main file, and tells a book from an article by what it holds;
2. puts the page together through the page's reader: an article's included files, a book's chapter files. A
   page of one file is read as it is (#783);
3. adds the menu's text that belongs to the page (§Page identity, marker 7): at the end of an article, in a
   book's last chapter. A page written in the menu (`<item | Title>`) is that text alone. When the main file
   is read for its menu (a site's build, the live site), its run takes that text out of the menu's tree right
   after the reading, before the first step that reads its words (the gate), and the menu's step gives it to its
   page (a render of the main file as one document keeps it where it stands, #406). Taking the menu's text out is
   part of reading the main file for what is in the site (reply 77). So the menu's run reads none of it, and its
   messages are its page's, said once (#1082, #1104). The run writes the main file's name into its places,
   so a message about it names the main file at its line (#974; `master-document.md`, "Each place says its
   file");
4. runs the page once, with the data it is given before the run: in Phase 2 the
   read-through seed, the page-link resolver, the site's places and the places the site's links name
   on the page (#915), the page's place, and the files the command fetched; in both, the website's main file's
   settings (`master-document.md`, "A website's settings reach its pages");
5. tells its reader what the run asked for and did not have. A Phase 1 read, given no file the command
   fetched, tells it nothing: the page's Phase 2 read asks for the file, reads it and notes it.

It gives the run's tree, the run's file with its messages, and whether the page is a book. Each phase reads
the page anew, so the two phases never share one tree (the invariant below). Only the reader differs
between ways of building: the built site's reads from the disk. The one loop that fetches what a read
missed and reads again is `readFetching`, beside `readPage` in the engine: it wraps a read. The built
site's build wraps the whole site's read in it, so a page that names a file on the web is read again with
the site once that file is fetched (`delivery-modes.md`, "Every command reads a file named by a web
address"). The footer is read as a page with no menu text, in its own folder. Every command that makes a
page or an export from one document written in Enscribe reads it through `readPage` too, with a reader of
the disk: `render`, `build`, `export` and
`export-jats` (`master-document.md`, "The files assembly reads"). **The live page reads each page through it
too, when the page is first shown** (way B of the design, reply 70): the read is wrapped in `readFetching`
with the page's reader, which reads an edited text first (`master-document.md`, "The editors"), then the files
fetched so far, so the page's parts, libraries and tables' data are fetched then, and the page is shown
when nothing is missing (#1070). A book page is read so each time it is shown, its chapters with it; a chapter
the reader turns to while the book is shown reads nothing more. The footer is read so as the site loads (#1076). At load the live page reads every page
once with no site data (Phase 1), from the files it fetched for it, as the built site does. **A one-file
copy of a page reads through it too, when it is opened, and so do a live article or book standing alone**
(`build --live`, `build --single-file`) and a built page's editor (an article page's; a book's chapters are drawn
by the book's rebuilder), each with its own reader: the files it
carries, the live folder's files. A copy is given the site's links before the run, so a reference in a file
the page includes shows the other page's number (#1081). It reads the page with the menu's text after its
item, and shows the site's footer, read as a page with no menu text from the files it carries, as the built
page does (the design's question 2, reply 70).

> **The effect (the rebuild check).** A cross-page `<xref>` resolves to its target's **native**
> number and links to the page (or book chapter-page) that owns it, in **all four directions**:
>
> - article → article: the target renders `figure 1` (article-native); the cross-reference shows `figure 1`.
> - article → book: the target renders `figure 2.1` (the book chapter-native number, **not** a
>   flattened `figure 1`); the cross-reference shows `figure 2.1` and links to that chapter's page.
> - book → article: the book chapter's cross-reference shows the article's `figure 1` and links to its page.
> - book → book: the cross-reference shows the other book's native `figure 1.1` and links to its chapter-page.

Books keep book numbering, articles keep article numbering, and a reference reads its target's number
regardless of which page it sits on.

> **Invariant — a fresh tree per phase (number-twice + in-place mutation).** A page is numbered
> **twice** — in Phase 1 (native, to harvest its native numbers) and again in Phase 2 (over the
> read-through seed, so its *outbound* cross-page cross-references resolve) — and the engine's `runSync`
> **mutates the tree in place**. So each phase MUST assemble a **fresh** tree from the page's (cached)
> children; the two phases must never share one tree. Sharing it bakes Phase 1's results — including
> its *unresolved* cross-page cross-references (Phase 1 runs with no seed) — into Phase 2, so a cross-page `<xref>`
> renders unresolved, with a page warning, even though the seed would have resolved it. A re-implementation must
> not "optimize away" the double assembly. Both surfaces keep it by reading each page anew in each
> phase (`readPage`, above): the main file is parsed again, its files are put together again from the
> files in hand, and the menu's text is copied into each read. (Before `readPage`, a page with no source
> to read again — a page written in the menu, one with the menu's text after its item, one put together
> from its files — was numbered on a structural clone of its tree, #428; a book page was re-assembled
> from its cached chapter sources per phase, #314/#324.)

## Why composition, not flattening

The decisive design choice is **not** to assemble every page into one page-scope tree. Two reasons,
both load-bearing — a re-implementation must not reintroduce flattening:

1. **Flattening destroys native numbering.** Assembling all pages under one synthetic container forces
   a single page scope onto every page, so a book page's figures renumber to page scope (`figure 1`
   instead of the book-native `figure 2.1`) and lose their chapter prefix. Composition preserves each
   page's native scope precisely because each page is numbered on its own, before merging.
2. **A page-isolated render cannot resolve cross-page references.** The failure mode that motivates the
   merged registry: rendering each page as a wholly separate pass (no shared registry) leaves a
   cross-page `<xref>` with nothing to resolve against — it renders unresolved, with a page warning.
   The merged site registry + the read-through is what gives every page a view of every other page's
   anchors.

> **The proof-effect.** Under composition an article→book reference shows the book chapter-native
> number (`figure 2.1`). A flattening assembly *cannot* produce that number — it has already collapsed
> the book to page scope. So the `figure 2.1` effect is the observable signature of the composition
> model, and the regression test a rebuild is checked against.

## Page identity (slugs)

A page's stable identity is its **slug**, unique site-wide; the nav supplies *where* a page sits, the
page supplies *what* it is. The slug is the first of these that yields a non-empty value:

1. **pinned** — the `slug` setting of the page's title block, its `<meta slug=…>` at the top of its file (the
   permanent identity);
2. **derived** — else the title of that title block (`title.md`, "Semantic intent"), slugified;
3. **nav** — else the nav menu/group title, slugified;

with two last resorts when none of the above applies: the `src` filename stem, then the literal
`page`. This is the order of every name where a name is needed (`title.md`, "Names where they are needed"): the
`<meta slug>` is the author's words for this place, then the page's title, its label in the menu, its file's name and
one fixed word.

**A page is named from its run.** Both sites read every page once, in the first phase, before they name any page
(§The composition model). The fixed name and the title are those the run's title-block step records
(`file.data.enscribeSlug`, `file.data.enscribeTitle`; `pipeline-contract.md`, row 1.6), read by where they stand: a
`<meta slug=…>` shown in a code block or a code span is the page's words, not its name, and a figure's or a box's
title is not the page's (#1117, #1118). A run reads on past a tag left open, so a page's name follows the title the
page shows, as its tab does; a `<title>` an include brings to the page's top stands outside its `<meta>`, and is no title
(`title.md`, "A title is written in one place"). Then one function, `settlePageNames`
(`master-document/live-website.js`), names every page in the menu's order, for the built site and the live site
alike, and asks `nameWhereNeeded` for each name; the first phase then keeps what each run holds under those names. A
page written in the menu, and a page that cannot be read, is named by its label: it has no run that gives a name. No
page is read a second time for its name (before, each site lifted each page's file once more to name it).

**A page may have the name `not-found`.** No name is kept from the pages (Ariel, 31 December 2026, 20:08: "No need for
not-found"). A page titled "Not Found", or labelled so in the menu, is named `not-found`, as any page is named from its
title or its label, on both sites. The live router shows its "page not found" view for an address no page has, whatever
the name, and the built site writes no page for it. Before, the name was kept for that view, and such a page was named
`not-found-2` on both sites (#1124). The name was kept first because the built site wrote its "page not found" page at
it; it writes none now ("One link layer, every surface", below).

**What a slug keeps** (`slugifyPage`, `lib/slugs.js`; #588, ruled by Ariel on 2026-12-11: "Do what pandoc and quarto
do"): the words in lower case, the letters and digits of every script kept (a vowel sign or an accent belongs to its
letter), a run of anything else one `-`, none at the ends. What shows nothing is left out, so it splits no
word, as Pandoc leaves it out (reply 39-80): Unicode's default-ignorable and format characters, such as a zero-width
joiner or non-joiner, a soft hyphen, an emoji's variation selector or a direction mark (`می‌خواهم`, written with a
zero-width non-joiner, gives `میخواهم`; `Donau`, a soft hyphen and `dampf` give `donaudampf`; `Hello ❤️` gives
`hello`). The Turkish `İ` is `i`, its one lower-case letter, as a Turkish author types it (reply 39-80; JavaScript's
lower case adds a dot above, and Pandoc's default rule gives `i` by dropping every mark, which this rule does not). A
word-final Greek `Σ` is `ς`, as a Greek author types it, where Pandoc writes `σ`. The name is in NFC. Pandoc's rule
differs in other ways too, which stay as #643 has them for a heading (`Q&A` gives `q-a`, an underscore is a `-`, a
leading number stays, a second name takes `-2`). It is the rule of a heading's address
(`toc-and-numbering.md`, "A heading's address") without its `sec:`: `Résumé and Café` gives `résumé-and-café`,
`Αρχή του ποταμού` gives `αρχή-του-ποταμού`, and `河口` gives `河口`. An explicit `<meta slug>` goes through the
same rule, so `slug=Foo_Bar` is `foo-bar`. The same rule names a book's chapter page
(`render-quality.md`, `RQ-BOOK-M8`), a page written in the menu (`<slug>.html`), and the file Save suggests for a
page kept as one file whose address holds no file name (`delivery-modes.md`, "Mode: Single-file").

**How long a name made from a title may be** (`titleName`, `lib/slugs.js`; #1054; ruled in reply 39-81, from
`question-long-page-name-1.md`): a page's name made from its title keeps at most its first 80 characters (a letter with
its marks is one), cut back to the end of a whole word, and never more than 200 bytes, so a long title still builds
and its page keeps a name an author can read. In a script written without spaces between words (Chinese, Japanese,
Thai), every letter ends a word, so such a name, and a name with no word break in what it keeps, is cut at a whole
character: "第一章", an ideographic space and a long Chinese title keep their first 67 characters, 199 bytes. This is a
book's chapter page, a website's page named from its `<meta>` title or its menu title, and the file Save suggests for a page kept as one file whose address holds no file name (reply 127). Save says nothing of the cut:
the reader sees the name, in the save picker or on the downloaded file, and can rename it.
Two pages' names alike once cut take `-2`, `-3`, as two pages of one title do. The run says each name it cut, once, with the name it wrote (a live view, in
the browser's console), and how to choose another: a shorter title, a `<meta slug>` for a page's own file, or a
shorter label for a page written in the menu. A name the author gives, a `<meta slug>`, an id or a file's own name, is not cut:
if it is too long for a file, the run says so and stops. A heading's address stays whole, as Pandoc's and Quarto's do,
since an address is no file (`toc-and-numbering.md`, "A heading's address"). lwarp, the one tool measured that names a
page after its title, cuts at 80 characters; Pandoc's chunked HTML and tex4ht stop.

Slug **collisions are governed by always-render, never a build error**:

- two **derived** slugs that collide are **uniquified** (a suffix appended) so both pages get working
  URLs, with a warning;
- a **pinned** duplicate (two pages with the same explicit `<meta slug>`) is **not** renamed — the
  engine never silently renames a pinned identity — so it warns. Each page is still built where its file
  stands (`spec-internal-links.md`, "Output URLs"), but a link by that slug reaches only one of them. The
  build completes.

A menu item that names a page's file again is no second page, so it makes no collision: it takes that page's slug,
and its link leads there (`spec-internal-links.md`, "A file is one page"). So a collision is said once, where each
page is named (`settlePageNames`, for both sites). A page that cannot be read is named there too, from the menu's
title, in the menu's order, so no other page takes its name. The
menu's own step (`enscribeWebsiteStructuring`), which reads no page's file and cannot tell two items that name one file
from two pages, gives each item a distinct slug and says nothing (before, it said each collision too, so a site's
build said it twice).

**What the site says of a name.** Each fact has one sentence, made beside `settlePageNames`, and both sites say it
once, on the site's record: the command's record of the site on the built site, and the main file's run on the live
site, printed to the browser's console. Each names the page by its file, or a page with no file read (one written in
the menu, one that cannot be read) by its item's line in the main file, and says how to choose another name:

| The fact | The sentence | Its kind |
|---|---|---|
| a name another page has already | `the page "a.emd" has the name "same-title" already: this page is named "same-title-2". To choose another name, give it a <meta slug> or another title.` (a page named by its label: `give it another label in the menu`) | `page-name:taken` |
| a `<meta slug>` another page has already | `the page "a.emd" has the name "same" already: a <meta slug> is never changed, so a link to "same" leads to this page alone. To choose another name, change its <meta slug>.` | `page-name:taken` |
| a `<meta slug>` written another way | `its <meta slug="Foo_Bar"> gives the name "foo-bar": a name keeps lower-case letters and digits, with a hyphen between words. Link to the page as <a foo-bar>.` | `page-name:written` |
| a title too long for a name | `"<its first 40 letters>…" is too long for a name: its page is named "<the name>". To choose another name, give the page a <meta slug>.` (a page named by its label: `shorten its label in the menu`), as a book's chapter says it | `page-name:cut` |

Before, the built site and the live site each said these in their own words, the live site naming no page (#1124's
neighbours in `design-one-site-maker-1.md`, rows 2 to 4). The live folder's build names no page, as it runs none, so
it says none of them.

The full identity model and its collision rules are owned by `spec-internal-links.md`; this section
states how the website build applies them.

## The home page

Ariel, 30 December 2026 (#833): "It seems like we need to define what shows at the root URL." On the rule below:
"Yes. Mark the home page." **The home page is the page of the first menu item marked `+homepage`. With no item marked,
it is the menu's first page.** One function answers which page is home, `homePage`
(`packages/enscribe/src/master-document/live-website.js`), and every place that needs the home page asks it:

- the site's build writes the home page at the site's top, `index.html` (`spec-internal-links.md`, "The one exception:
  the home page"), and its list of pages marks it (`pageAddresses`), from which the README's words and links are made
  (`documentation.md`, "The README's words");
- the live site shows the home page at its own address, with no `?page=`;
- both link the site's name in the top bar to it, and the link on a failed page and on the live site's "page not found"
  view.

An example. A menu lists Blog, About and Welcome, and Welcome's item is `<item +homepage src=welcome.emd | Welcome>`. A
visitor at the site's own address sees Welcome. The menu still lists Blog, About and Welcome, in that order. Blog and
About are built where their files stand (`blog.html`, `about.html`).

- `homepage` is a switch of `<item>` (`packages/ehtml/elements/item.md`; `shorthand-syntax.md`, "Boolean
  argument naming"). `+homepage` and `homepage=true` mark the page. `-homepage`, `homepage=false` and nothing mark
  nothing. A bare `homepage` sets nothing, and the gate says so.
- With two items marked, the first marked is the home page. The builds say so once, naming each marked page.
- An item that names a page's file again (`spec-internal-links.md`, "A file is one page") leads to that page, so its mark
  marks that page.
- The menu's first page marked `-homepage`, with no page marked `+homepage`, is the home page all the same, and the
  builds say so. An author who writes `-homepage` there means another page, and has not marked it: the message says
  what was not done (a rare combination, which gets a warning and no more).

Both sites say these on the site's record, at the item they are about ("What a site says of itself", below).

## URL schemes and the parity contract

A page's static address is its file's place in the site's folder, not its place in the menu
(`spec-internal-links.md`, "Output URLs — a page stands where its file stands"; #939): a group of the menu makes no
folder. **The home page** (above, "The home page") is the dist root statically, the default route live. The two render
surfaces realize a page's place into a URL through **different schemes, by design**, selected by a scheme hook
injected into the one cross-page href resolver:

- **static** — each page is written where its file stands and addressed by that place, relative to the current
  page's depth: a folder's page by a trailing-slash URL (`../guide/`), a page's file by its name
  (`../guide/intro.html`); the home page is the dist root (`index.html`).
- **live** — the single-page app keeps client-side `?page=slug` routing. A book page's CHAPTER is a
  sub-route on the same query: `?page=slug&chapter=<stem>` (the chapter-as-page scheme — analogous to
  the static `<book-dir>/<stem>.html`), and the URL **hash** is purely a section anchor within a
  chapter (`?page=slug&chapter=<stem>#<id>`), so a section is deep-linkable. `&edit` is just another
  query param, so chapter + edit are order-independent.
  The router takes a plain click on a route link only: the main button, with no key held. A click with
  Ctrl, Cmd, Shift or Alt held is the browser's, as on any link: it opens the page in a new tab or window,
  or saves it (#1110). One function says what a plain click is (`isPlainClick`), and the
  paging script of a book (`book-navigation.md`) asks it too.

> **One engine, two adapters, two scheme hooks (the realized form, #324).** Both surfaces run the
> *same* composition engine — `composeSiteRegistry` (Phase 1 above) — and differ in exactly **two**
> injected ways: the **I/O reader** (static reads each page from disk; the live SPA `fetch`es it) and
> the **URL scheme** (the hook here: a `.html` path vs a `?page=` route). The static build and the live
> SPA are two callers of one engine; see *Relationships and the live deviation*.

A cross-page reference's href is realized to the **owner page's** scheme (a reference into a book page
points at the owning chapter-page's file/route — static `<book-dir>/<stem>.html#anchor`, live
`?page=slug&chapter=<stem>#anchor` — with the anchor preserved). A same-page reference into ANOTHER
chapter of the book being served is realized to that chapter's route too (static a sibling
`<stem>.html#anchor`, live `?chapter=<stem>#anchor`); only a SAME-chapter reference keeps a bare
`#anchor` (a pure in-page scroll).

> **Parity contract.** The static and live surfaces are compared on the **display number** and a
> **scheme-normalized owner** — never on raw hrefs, which differ by design (a `.html` path vs a
> `?page=` route). Two references agree when they show the same number and resolve to the same owner
> page once the scheme is normalized away.

This is the seam `render-parity.md` references for the website path; the substantive parity section
there is the follow-on (#319).

### An editor on every page of a built site

`<config +editable />` in the site's main file gives every page that has a source of its own the control View, Edit,
Side by side. What is published for it, and how such a page behaves, is `delivery-modes.md`, "An editor on a built
page".

## What a website's outputs hold

> "Quarto has a master .yml file that defines what is in the website and ignores files not mentioned.
> I believe that Enscribe websites have a similar structure that also specifies the menu nesting. It seems that got
> lost somewhere along the way." (Ariel, 29 December 2026, reply 76)

**The site's main file says what is in the website, and what it does not mention is not in it.** Every change to
what an output of a website holds is measured against this sentence.

An output of a website (the built site, its live folder, a one-file copy of one of its pages) holds three things:

- **the pages the main file names**, in its menu, each read once (§"One reading of a page");
- **the files those pages name**, as each page's reading lists them (`delivery-modes.md`, "What travels with a
  document"): the files it puts together (its parts), the files its run reads (libraries, tables' data), the files
  its page shows (pictures) and the files it links to;
- **the site's own files**: the footer and the files it names (read as a page), the icon the main file names
  (`<meta icon=…>`), and the site's `assets/` folder (below, "A site's own `assets/` folder").

Nothing else. A file in a page's folder that no page names is not published, however near the page it stands
(#1088). An author who wants a file published that no page names puts it in the site's `assets/` folder.

**One list.** One module lists these files (`packages/cli/src/lib/output-files.js`): the files of each reading
(`filesOfReading`, from the reading's own list of the files it names) and the site's own files (`fileOfTheSite`, and the
files of `assets/`). Each way of building asks it for its files. Each entry is a name as the document writes it, the page or file that names it,
the file the name addresses on this computer (`fileAt`), the file's place in the output (`placeOf`), and what the
file is to its page: a part, a file read, a picture shown, a file linked to, or one of the site's own. Each way of
building takes from the list what it needs:

| The file is | The built site | The live folder | A one-file copy |
|---|---|---|---|
| a part, or a file read | in the page: not copied | held at its place | carried |
| a picture shown | copied to its place | held at its place | carried |
| a file linked to | copied to its place | held at its place | not carried: the link leads to the published site |
| the footer, and its files | the footer in each page; its files as a page's | the footer and its files held | the footer and its files carried |
| the icon | copied to its place | held at its place | not carried |
| the `assets/` folder | copied whole | not held: only the files a page names | not carried |

What the list does not change: which file a name means, and where its copy stands (`fileAt` and `placeOf`,
`delivery-modes.md`, "A name is a web address"). A file named and not there, or one whose place would stand outside
the output, is said, as before. A name a page of a website links to that is no file of the site's folder is left as
written: it may be a page's address, which the build writes (`exhibit.html`, a book's chapter page; `paper/`, a page);
so is a link to a page by its address where that is its source's name too (a page written in HTML, `about.html`).

**A `<config>` written in the menu's text is its page's.** The menu's text after an item is its page's (§"One reading of
a page"), so a `<config>` there sets that page's settings, not the site's; the site's own settings are written above
the menu. (Before #1104's step it also set the site's.)

**Two files at one place stop the build** (#1092; Ariel, reply 75). Before anything is written, each place in the
list is compared with the places the build writes itself: each page, a book's chapter pages, the page shown for a
page that is not found, each one-file copy, the source published beside an editable page (`enscribe-source.json`, or
one named after a page built from its own file),
the engine's and the editor's files, the files of the `assets/` folder, and in a live folder its page (`index.html`)
and its files of Enscribe. Two different files at one place stop the build before it writes anything, with a message
that names both: `default.css (named by home.emd) and the live page's style sheet would both be written at
default.css: rename the file, or name it from another folder`. Two names of one file at one place are one file. A
build cannot write two files at one path, and going on would lose one of them without the author choosing which.

## Page head metadata (static surface)

Each static page's `<head>` carries, beyond the shared document-asset links (fonts + KaTeX), a block
of per-page discovery/social metadata so a shared link unfurls richly rather than as a bare page name:

- a **`<title>` suffixed with the site name** — `"<page> — <site>"`, except the home page, which is
  the **bare site name** (not `"Home — <site>"`). The site name is the master document's `<meta><title>`. `<page>` is the
  page's name where a name is needed (`title.md`, "Names where they are needed"): its title as the page's run read it
  (`file.data.enscribeTitle`), an include's title among them, else its menu label, else its own file's name. A site
  whose main file has no title has no name: its bar shows no title and no empty link, built and live (Ariel, 31
  December 2026); a page's tab is then the page's name alone, and the home page's too. Only a book's cover is its home
  page's page: the book's chapters, at the home page's place too, each have their own tab.
- **a menu entry's words** are the item's name where a name is needed (`title.md`, "Names where they are needed"): the
  label the menu writes for it, else the page's own title as the reading that names the page found it (`ownTitle`,
  beside the label in the menu's model), else its file's name. A menu entry is never an empty link, and a group's
  dropdown, opened by its words, says "Untitled" when the group has no `title=`; a group's label in the sidebar, which
  no one clicks, shows only the title it was given. The built site and the live site ask the one function
  (`nameWhereNeeded`). The reading that names a page follows no include, so a page whose title an include brings in is
  named by its file in the menu while its tab says that title, until a page is named from its run (session 29's
  `site-names-once`).
- a **`<meta name="description">`** made from the page's **first paragraph** of its own words, in reading order
  (`pageDescription`, `lib/page-description.js`), asked of the tree the compiler wrote the page from
  (`writeKeepingTree`, `lib/page-writer.js`), where each word stands, and not read back from the page's HTML
  (`design-page-from-its-own-tree-1.md`, step 5). Its words are the ones the page shows, as plain text: a note is left
  out, its number and, where the notes stand in the margin, its words beside it; a formula is as the author wrote it
  (`E = mc^2`; the formula's element keeps it, in data the page's HTML never holds); a cross-reference and a citation
  say what they say on the page (`figure 1`, `(Doe, 2020)`); spaces run together are one space, and it is cut at the
  end of a word within 155 characters, with `…` after it. The head escapes it once: `Fish & chips cost < 5 pounds` is
  written `Fish &amp; chips cost &lt; 5 pounds`. Omitted when the page has no paragraph. A paragraph inside an exhibit
  is the exhibit's, not the page's prose: a figure's title or words, a box's, a table's (the elements an exhibit stands
  in, `EXHIBIT_WRAPPERS` in `lib/frameable.js`). So a page that opens with a titled figure is described by the paragraph
  after it, not by the figure's title (#992). A list Enscribe writes (`nav`: the contents of `<config +toc>`) is not the
  page's words either, so such a page is not described by "Contents". A paragraph the author wrote in HTML counts, read
  as the page's reader sees it. A book's chapter page is described by its own words (a part's page by the words it shows, not its chapters');
  the book's cover by the first words of the book: the first paragraph of its front (its title block's abstract, else the words before the first chapter), or else the first chapter's. Before, the
  description was read from the written HTML: it kept a note's number and a formula's drawing ("The energy1 is
  E=mc2"), escaped `&` twice (`Fish &amp;#x26; chips`), a page that lists its contents was described by "Contents",
  and a book's cover took the line Enscribe writes there, "Select a chapter to begin reading." Quarto skips exhibits too: it takes the first paragraph that stands in the
  page's content or in one of its sections (`findDescription`, `src/project/types/website/util/discover-meta.ts`).
- **icon links** — for each icon file the site has: `favicon.svg` (an SVG icon), `favicon.ico` (its fallback) and
  `apple-touch-icon.png`, in the site's own `assets/` folder (beside its main file; the build copies that folder
  whole). Their hrefs are **depth-relative** to `assets/` (the same relative scheme every other intra-site URL
  uses), so the head is subpath-agnostic like the rest of the site. A site with none links none.
- **OpenGraph + Twitter-card** tags (`og:type`/`og:site_name`/`og:title`/`og:description`,
  `twitter:card`/`twitter:title`/`twitter:description`), made from the page and the site's name, and the **shared
  picture** (`og:image`, `twitter:image`) under the rule below.

**A build puts on a page only what it made or was told of** (#727; the rule of #716, which gave every page a link to
an editor that was not there). The icons are the site's own files, so a page links those the site has. The shared
picture is the **one absolute URL** in the head — a share crawler fetches it out of page context, so a depth-relative
href will not do — so a page names one only when the build was told where the site is published (`--site-url`, #824)
and the site has the picture, `assets/icon-512.png`: the address followed by `assets/icon-512.png`. There is **no
default address**: a build not told it names no shared picture, so an author's site never names Enscribe's, and it
says nothing about it, since a site that is not published needs no address. The help of `--site-url` and the
Authoring Guide ("Multi-file documents") say that the address is what gives a shared page its picture. The docs build
is told its own (the root package.json's `config.siteUrl`, which its `build:site` script passes as `--site-url`), and
the README's links to the site are made from it
(`documentation.md`, "The README's words").

The rule holds for every way of building a page. The folder for live editing (`--live`) and the one-file copy of a
page (`--one-file`) write none of these lines; a way of building that comes to write them, such as a favicon for the
live surface (below), follows the same rule: the site's own icons, or none.

The site's domain is set in the repository's Pages settings: a site that a workflow publishes takes its name from
there, and needs no CNAME file, so the deploy workflow writes none.

**A site's own `assets/` folder** (beside its main file) is read once, by the build, for what a page names, and the
command copies that same folder into the built site, a link as the file or folder it points to, so a page names only
files the built site holds. What cannot be copied is said, one line each, naming it and what it is, and nothing else is
done about it (reply 22: "Just report what actually happened"; a file the author put there and that does not arrive on
the site does not vanish without a word):

- a link that points to nothing: "assets/old-logo.png is a link that points to nothing, so it was not copied";
- a link that leads round in a loop, and a link to a folder that holds it (followed, it would never end);
- an entry that is neither a file nor a folder;
- `assets` itself when it is a link to nothing, or not a folder.

`--quiet` silences these lines, as it does the build's other warnings. A link to a folder beside it is copied, under
its own name, as the folder is under its. A file or folder the build may not read stops it, with a clean error naming
it, as any file that cannot be copied does.

The docs site's icons and shared picture live in **`docs-source/assets/`**, its own `assets/` folder, and ship with
it. They are not in any engine-package asset list, since they are a property of *this site*, not of the engine. The
committed brand masters and the freeze rule for the rasters are recorded in `brand/README.md`.

The **live surface** renders client-side and is document-type-agnostic at emit time, so a per-page
description / OpenGraph card is not meaningful there; giving its shell a favicon is a tracked follow-on, under the
rule above.

## The internal link layer

An authored internal link is `<a {slug} | label>` (recorded by the `<a>` handler as a `data-page-slug`
marker; an external/absolute/fragment href is an ordinary anchor and untouched). The website build
resolves each marker against the site's slug → page map:

- a **resolvable** slug becomes the target page's URL in the current surface's scheme; when the
  link's words are empty, its words are the target page's title;
- a link to a **derived** (un-pinned) slug also resolves, but **warns** — a derived slug is
  title-coupled, so a title rename would silently break the link;
- a **broken** slug (no page has it) **degrades, text-preserving**: the link's words stay, the
  live href is dropped, and the link gets the page warning of an unresolved link (the `xref-error`
  styling shared with an unresolved `<xref>`). A warning naming the slug is emitted; the **build
  completes** — a broken authored link never throws.

The `<a {slug}>` form, the slug-source tiers, and the page warning of a degraded link are owned by
`spec-internal-links.md`; this section describes the website path's use of them.

**One link layer, every surface** (`siteLinks`, `master-document/cross-page-links.js`; design-one-site-maker-1.md,
step 3). The link to a page by its name, and the address of a place on another page (a cross-reference, a link to a
place), are each made by one function, for the built site, the live site, a built page's editor and a one-file copy.
Each is written where it is made, on the page's tree, as its surface writes where a link leads, the one difference
between them (row 9 of that design; design-page-from-its-own-tree-1.md, step 4): the live site as its route,
`?page=<name>[&chapter=<stem>][#place]` (`siteRoute`), the built site as the address of the page's file from the page's
depth, a one-file copy and a built page's editor as the address on the published site. The site's bar and its sidebar,
and a book's lists on a built page's editor, are written by the same writer. No surface rewrites the links of a page it
has written (before, a pass over the written page found each link to a place on another page, and a pattern wrote each
route as an address: a place whose name holds `&` was written with its `&` escaped, and a route an author showed in code
was changed). A place's page is always a page of the site: the site's places are those its pages' runs hold, so a page
that cannot be read has none, and a reference into it names no target (`xref:target-not-found`); a page that fails
later keeps its address, its failed page. So the layer has no rule for a place whose page is not the site's (before,
such a place led to `?page=not-found`, which the built site then wrote, with the sentence kind `link:not-built`; no
author's input reached it, and Ariel ruled it out on 31 December).

**What a link by name says** is the page's own: its run says it at the link's line (the built site's terminal lists it
under the page's file, and the page's record holds it; the live site and a one-file copy print it to the console, a
book's when its chapter is written, once), one sentence for each fact. An editor's draws say nothing, as an edited
page's never do; a `<config quiet>` page says nothing either:

| The fact | The sentence | Its kind |
|---|---|---|
| no page of the site has the name | ``the link to the page `nowhere` goes nowhere: no page of the site has that name`` | `link:no-page` |
| the name is made from the page's title | ``the link to the page `field-notes` names it by a name made from its title: a new title would change the name, and the link would go nowhere. To keep the name, give that page `<meta slug="field-notes">`.`` | `link:derived-name` |

Before, the built site said these among the build's own warnings, and the live site and a copy on the console, each in
its own words, with no line.

**Places** (`spec-internal-links.md`, "A link to a place"; reply 16 to session 41). Phase 1, which numbers every page,
also harvests each page's places: the ids and the heading addresses of its numbered tree, which the run that numbers
the page has learned (compose-site.js reads them; a book's are each on the chapter page that holds them, the cover's
before the first chapter). The site keeps them by page, each place → the page (or chapter page) it renders on
(`sitePlacesOf`). Phase 2 gives them to every page it renders, beside the read-through registry. A link
`<a page#place>` resolves its page as above and keeps `#place`, on the chapter page of a book that holds it. A link
`<a href=#place>` to a place another page holds leads to that page: the page's run writes it on its tree, beside a link
to a page by its name (`writePlaceLinksInTree`, given the site's way by `ENSCRIBE_PLACE_LINKS`), and asks `siteOwnerOf`,
in the order `spec-internal-links.md` gives ("Where it lands"): an id this page's author wrote, an id another page's author wrote (the cross-reference registry's owner
first), an address this page made from a heading's words, an address another page made. Both surfaces ask it; the live one, and a built page's editor,
which reads the places from the site's references file (`enscribe-references.json`, its `places`). A link to a place
that its page does not hold, or that no page holds, warns once for each link, and still goes to the page (or stays).

Phase 1 also learns, from each page's address pass, the places the page's links name, `<a page#place>` and `#place`
written on it, and the page each lands on: the page the link names, or, for `#place`, the page the order of
spec-internal-links.md ("A link to a place") gives, which is the one Phase 2 writes the link's address by
(`siteOwnerOf`). Phase 2 gives each page the addresses the other pages' links name on it, as the addresses something
outside the page names (`ENSCRIBE_LISTED_ADDRESSES`), so that a page with its heading signs off keeps them
(toc-and-numbering.md, "The sign that shows it"; #915). A built page's editor and a one-file copy of a page read them from the references file too (its `linked`). A live
website learns them when it reads the site: a link an author adds while editing keeps its place on another page once
the site is read again, as a new place does.

## The routing invariant (all multi-page projections)

*(Decided 2026-07-11 with the transclusion model — `notes/specs/master-document.md` §Transclusion,
`notes/decisions.md` §"Transclusion — substitution before structure". Normative for **every**
multi-page projection: the website composition on both surfaces, the separate-pages book build, and
the live book router. Implemented and gated by `scripts/check-routing-invariant.mjs`
(`npm run check:routing`, wired into the root `test` script) — #404, closed.)*

Multi-page projections cut the one assembled tree into pages. These requirements make that cut
navigation-safe:

1. **Page ownership is a total, deterministic function of assembled tree position.** Every node in
   the assembled document — under the transclusion model, interstitial content is inside the
   preceding part, and pre-first-part content is in the parent region — belongs to **exactly one**
   emitted page, computable from its ancestry alone. There is no "unowned" content and no
   `owner: null` degrade path: a projection that cannot place a node is a broken projection, not a
   permitted silent fallback. **Implemented (#404):** an anchor outside every book-part is owned by
   the cover (where front-region content renders, both surfaces); the live router's `idToStem` is
   total over the registry; the residual (an owner the projection did not emit) warns through the
   diagnostics seam and the gate catches it.

2. **Anchor URLs are a pure function of ownership + stable slug.** The URL a cross-page reference
   emits is computed from the target's owner page (point 1) and the owner's stable identity (the
   slug tiers, `spec-internal-links.md`) — never by consulting the emitted output. Two consequences:
   URLs are computable before any page is written, and the reference layer cannot disagree with the
   page layer about where a target lives.

3. **A page a link opens starts at its top, or at the place its address names,** as a page of its own
   does in the static build: the live router scrolls there when it shows another page or chapter (an
   address whose `#` names nothing on that page opens it at its top). Back and Forward come back to where
   the reader was: the router draws the page, and the browser, which keeps each entry's place, restores it
   after. One rule for the live website's pages and the live book's chapters (#774; `goOnAddress`, `browser.js`). The
   router goes to the place when it shows another page or chapter, and for a link it followed itself (a `?page=` or
   `?chapter=` link, which the browser does not scroll for). On an address whose page and chapter stay otherwise (Back,
   Forward, a plain `#` link) it leaves the place to the browser, which scrolls to a section a link names and restores
   the place on Back and Forward (before, the router scrolled to the section again after the browser had restored the
   place; #963); for a page out of sight, the editor showing, it keeps the place, where View opens. This point is held by
   `packages/cli/test/live-chapter-top.test.js`, in a real browser, not by the routing gate.

An address no page has, which a reader can type (`?page=`, `?chapter=`), shows the live router's "page not found" view,
with a link back: to the site's home page, or, for a chapter, to its book's cover. The built site is a folder of files,
and the web server answers such an address itself.
(A third point said that a link to a page not written leads to that view. It was taken out on 31 December: no link an
author writes reaches it, "One link layer, every surface".)

> **The machine-checkable gate.** The implementation slice ships a check with this exact shape:
> *every id in the assembled document appears on exactly one emitted page; every emitted href resolves to an
> existing anchor.* Green means the invariant holds
> by construction; the check is the projection layer's analogue of the boundary and freshness
> guards.

## Always-render invariants

Every page **always renders**; no website-specific condition halts the build. In particular:

- a **nav diagnostic** raised by the structurer (a pipe-labelled group, a malformed entry) surfaces as
  a build warning, not a failure;
- a nav `<item src>` that **does not resolve** to a page body ships a visible **failed-page view at
  its own address**, with a warning (#405) — the nav link lands on a real, explicable page, never a
  dead link or a silent skip. The view and the warning give the reason in the one wording for a file
  that is not there, on the built site and the live one alike: `could not load "absent.emd": file not
  found` (`principles.md`, #919);
- a **slug collision** uniquifies-or-warns (above), never a build error;
- a **broken cross-page reference** renders the page warning of an unresolved reference inline (its target page was
  never produced), never a crash;
- a **broken `<a {slug}>`** degrades text-preserving with a warning (above);
- a page that **fails to number or render** ships that same visible failed-page view at its address,
  with a warning naming it (#405); the rest of the site still builds;
- a site-wide **`<footer src>` that is not read** (not there, not readable, named by a web address, outside the
  site's folder, or failing to render) degrades to a page warning in the footer's slot (`.enscribe-footer-error[role=alert]`,
  "⚠ footer failed to load"), with one sentence, the same on every surface (`master-document.md`, the footer's line):
  on the site's record on the built site and in the live copy, on the build's own record in the live folder's build,
  and in a one-file copy on the copy's (#405, #1052); the footer slot shows the failure rather than vanishing, and the
  rest of the shell is untouched.

All run warnings are said, in the terminal and in the browser's console, and never halt rendering. The one boundary is structural rather than content: a master that declares
`<meta type=website>` but resolves to **zero pages** is a build error — there is no site to produce.

### What a site says of itself

Each fact about the whole site has one sentence, made by the function that finds the fact (the engine's, for a fact both
sites find), and one kind (design-one-site-maker-1.md, step 5). Both sites say it on the site's record (`delivery-modes.md`, "Diagnostics"): the
command's record of the site on the built site, the main file's run on the live site. Each is said at the item of the
menu it is about, or at no place. So the built site's terminal and the live page's console show the same sentence with
the same kind. What a page's assembly says goes on the page's own run, on both sites (`delivery-modes.md`,
"Diagnostics"), and so does a file a page shows that is not there (the table's last row); what the site says of a
page's name is in "What the site says of a name", above.

| The fact | The sentence | Its kind | Made by | Said by |
|---|---|---|---|---|
| An item names a page's file again, with text after it | `the site's menu names notes.emd again ("Notes"): the item leads to its page, and the text written after it is not shown` | `menu:named-again` | `pagesNamedAgain` | both, at the item |
| Two pages are marked `+homepage` | `the site's menu marks two pages +homepage, "One" and "Two": the first, "One", is the home page` | `menu:home-page` | `homePage` | both, at the second item marked |
| The first page is marked `-homepage`, and no page `+homepage` | `the site's menu marks its first page, "One", -homepage, and no page +homepage: "One" is the home page all the same; mark the home page +homepage` | `menu:home-page` | `homePage` | both, at that item |
| A page cannot be read | `could not load "absent.emd": file not found; its page says so` | `page:not-read` | `pageNotRead` and `pageFailed` (`live-website.js`) | both, at the item; the live site, which fetches the page, says `file not found` for a file outside the site, where the built site says `its file stands outside the site's folder` |
| A page's records cannot be kept | `page "notes" failed to number for the site registry: …` | `site-registry:not-numbered` | `notNumbered` (`compose-site.js`) | both |
| Two pages hold a place of one name | `duplicate anchor "fig:cup": "two" overrides "one"; cross-references between pages now resolve to the later page` | `site-registry:duplicate-anchor` | `composeSiteRegistry` | both |
| A page fails while it is made | `page "notes" failed to render: …; its page says so` | `page:not-made` | the website's build (`pageFailed`) | the built site, at the item; the live site shows a page's fault where it draws the page |
| How many pages failed | `2 of 5 pages failed — each ships the failed-page view at its address` | `page:failed` | the website's build | the built site |
| The site's `assets` is not a folder, or a link to nothing | `assets is not a folder, so it was not copied` | `files:not-copied` | `readSiteAssets` | the built site; the live folder holds no `assets` |
| The site's icon is not there, or stands outside the site | `site.emd names the icon logo.svg: file not found; the top bar shows none` (not there); `<meta icon="../logo.svg"> would stand outside the built site: …` (outside) | `files:not-found`, `files:outside-folder` | the website's build | the built site, on the site's record; the live folder's build says the same fact with its own ending, `… file not found; the live folder does not hold it` |
| A file a page shows is not there, or stands outside the site | `home.emd names gone.png: file not found; the page shows it missing`, on the page's run, as every build says it (not there); `page "home" names ../gone.png, which would stand outside the built site: it is not copied` (outside) | `files:not-found`, `files:outside-folder` | the website's build | the built site, on the page's run, which the built page's record holds (the outside case on the site's record; a footer's, on the footer's run); the live folder's build, in its own words (`the page home.emd names …`) |

The footer not shown has its sentence in the footer's line, above, and a link by a page's name and a link to a page not
built have theirs in "The internal link layer". A fault of the code in the browser is said to the console where it
is met (`delivery-modes.md`, "Live surfaces").

## Relationships and the live deviation

- `master-document.md` owns **general multi-file assembly** (the master shape, `src` discovery, the
  one project-wide registry pass); `website.md` owns the **website-specific composition** above.
- `spec-internal-links.md` owns **page-slug identity and the `<a {slug}>` link layer**;
  `render-parity.md` owns the **live/static parity contract**.
- `notes/specs/delivery-modes.md` owns the **delivery-mode model** — how a document is *packaged* and
  reaches a reader (Static / Live / single-file; the shell, the runtime fetch, the asset seam). The
  live website is the **multi-page profile of the Live delivery mode**: `website.md` owns *composition*,
  `delivery-modes.md` owns *packaging/delivery*. Orthogonal — same engine and composition, different
  wrapper.
- **The composition fork is now CLOSED.** The live SPA composes through the *same* engine as the static
  build — `composeSiteRegistry` (the live #300, step 2 — #314/#324): it fetches each page's source (and
  a book page's chapter children), numbers every page in its **native** scope, and resolves cross-page
  `<xref>`s off the one merged registry. Nothing flattens; a book page keeps **book** numbering
  (`figure 2.1`), the composition's observable signature. Page **identity** converged too — both
  sites name every page from its run, through one function (`settlePageNames`, §Page identity). The old page-scope `buildWebsiteTree` / `isWebsiteAssembly` assembly is **gone**: the
  parity-corpus slice (**#320**) deleted the flatten (`buildWebsiteTree` / `buildLiveWebsite` /
  `renderLiveWebsitePage`) and the `numbering.js` `'page'`-scope branch, and reworked
  `website-xref.test.js` into a direct static≡live parity corpus that drives the real static build and
  the real live SPA over one corpus (replacing the old flatten mirror).
- **The `<a {slug}>` LINK layer now resolves on BOTH surfaces (#318).** The `<a>` handler still records a
  `data-page-slug` marker, but resolution moved UPSTREAM of serialization: a render-time hast tree-pass
  (`resolvePageSlugLinksInTree`) the compiler runs over the in-memory tree just before stringify, when the
  website builder injects a resolver on `file.data` (`ENSCRIBE_PAGE_LINK_RESOLVER`). So ONE mechanism serves
  static and live; each writes the address its surface gives (§The internal link
  layer, "One link layer, every surface"). This removed the HTML re-parser the old string-pass
  needed (parse5 was a browser-bundle hazard, #25) from the slug-link path entirely. Cross-page `<xref>`s, which a
  string pass over the written page resolved, are written on the tree the same way since
  design-page-from-its-own-tree-1.md, step 4 (`writePlaceLinksInTree`), in every direction.
- **The live edit surface is uniform across page types.** A page is rendered while editing as it is for reading:
  with the site's numbers, references and links, and its included files (#718). An article page is edited as one
  source, a book page per chapter. A book is one thing on both its surfaces (`liveBook`, `browser.js`): one router
  and one model, for reading and for editing, whether it stands alone or is a page of a site.

## Cross-references

- `notes/specs/master-document.md` — general multi-file assembly; its §Website summarizes this model
  and points here.
- `notes/specs/spec-internal-links.md` — page-slug identity (the source tiers) and the `<a {slug}>`
  internal-link form + the page warning of a degraded link.
- `notes/specs/render-parity.md` — the one-engine live/static invariant and the website parity seam
  (display number + scheme-normalized owner).
- `notes/specs/delivery-modes.md` — the delivery-mode model (Static / Live / single-file packaging);
  the live website is the multi-page profile of the Live mode.
- `notes/decisions.md` — "The website — the third document class" (the product-shape decision this
  blueprint serves), its "One engine, browser-pure, two adapters" note (the realized #300 architecture +
  what *browser-pure* means for the engine — the cross-cutting fact), and "Always renders — never block
  the build on an error."
- `notes/specs/toc-and-numbering.md` / `notes/specs/book-navigation.md` — the per-class contents and
  navigation chrome a website page inherits from its native article/book render.

*Implemented by the one browser-pure composition core
`packages/enscribe/src/master-document/compose-site.js` (`composeSiteRegistry`), called by **both**
`packages/cli/src/static-website.js` (the static build, fs reader) and
`packages/enscribe/src/interpreter/browser.js` `mountLiveWebsite` (the live SPA, fetch reader).
`master-document/live-website.js`'s `buildWebsiteTree` flatten was deleted by #320 (the file now holds
only the nav-model flattener + the `?page=` not-found view); `packages/cli/test/website-xref.test.js` proves
static≡live directly over the real composition path. These are non-normative pointers; the model above
is the blueprint.*
