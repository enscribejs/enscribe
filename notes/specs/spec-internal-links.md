# Internal page links and page slugs — design

## The problem
Authors link between site pages by hardcoding output paths — `<a href="design.html">` —
which bakes in the dir-per-page layout and the page's current location. When the output
structure or a page's nav position changes, every such link breaks; and a link to a page that
doesn't exist (`demos.html`) passes silently. Authors should reference a page by a stable
identity and let the builder produce the correct URL.

## The model: identity vs position
A page has two independent properties:
- **Identity** — a stable *slug*, living with the page (in its `<meta>`). Invariant under
  reorganization.
- **Position** — where the page sits in the master's `<nav>` tree. Owned by `<nav>`, freely
  reorganized.

Authors reference identity (`<a {slug} | {label}>`); the builder reads position (the nav) and
emits the URL. Reorganizing the menu moves only the emitted URL; every authored link
re-resolves untouched. This is why the slug must **not** come from the nav — if position
supplied identity, a menu move would change the slug and break every link.

> Change from today: **both** builds have made this move — each sources the slug from the
> page's own `<meta>` (explicit `<meta slug=…>`, else the slugified `<meta>` title — full
> order below). Both read every page once and name it from its run, through one function,
> `settlePageNames` (`website.md`, "Page identity"), rather than keeping the nav-menu-title slug the
> structuring pass first assigns. The nav `<item>` keeps `src` (which page) and the menu entry's words (display
> text), which names a page only when the page gives no name of its own.

## Slug — the page's identity
Taken from the **first of these that exists**:
1. **Explicit** — `<meta slug=…>` in the page's title block (its `<meta>` at the top of its file), if present. A
   deliberate, permanent handle, independent of title and position — the pinned identity.
2. **Derived from the page title** — else slugify the title of the page's title block (`website.md`, "Page identity").
3. **Derived from the nav title** — else, last resort, slugify the title in the page's nav item
   (`<item src | Title>`).

Every page should carry a `<meta>` title, so tier 3 is a rare fallback, not a normal path.

Slugs are **unique site-wide**, but a collision **never blocks the build** — the always-render rule
governs here (the decision in `notes/decisions.md`, "Always renders — never block the build on an
error"; the mechanics in `notes/specs/principles.md`), exactly as it governs tag-errors and unresolved
cross-references and citations:
- Two slugs **derived** from a title (tier 2 or 3) that collide are **uniquified** — a suffix is
  appended so both pages still get working URLs — with a **warning**.
- A **hard duplicate** the engine can't cleanly resolve — two pages **pinned** to the same explicit
  `<meta slug>` — is **not** a build error. The engine does not silently rename a pinned identity;
  instead whatever **depends** on that slug (an `<a {slug}>` link, a cross-reference, a menu item) **warns and
  does not resolve** (a page warning in the `??…??` style, like an unresolved `<xref>` / `<cite>`), while the
  **page itself still renders and the build completes**.

All run warnings are logged to the console / CLI but never halt rendering. (Recorded here is the rule and
the policy — not an algorithm: the uniquification suffix and any pinned-collision tiebreak are the #300
implementation's to reconcile.)

When an `<a {slug}>` resolves to a page whose slug was *derived* (not declared), the build also warns: a
derived slug is title-coupled, so a title rename would silently break the link, and the warning is the
cue to pin it with `<meta slug=…>`.

## Authoring form
- `<a {slug} | {label}>` — a link to the page with that slug; the pipe is the visible text. A target is a slug when
  it is written as one (`pagePlaceOf`, `lib/places.js`): letters (with their accents and vowel signs) and digits of
  any script in lower case, and `-`, not beginning with `-` (`website.md`, "What a slug keeps"; #588). An accent typed
  as a mark of its own reads as the same letter, and what shows nothing (a zero-width joiner, a soft hyphen) is left
  out, as the rule leaves it out of the page's name. A target with a capital letter, a `:`, a `/` or a `.` is an ordinary
  address. So `<a αρχή | …>` is a link to a page, as `<a data | …>` is.
- `<a {slug}>` — no pipe; the visible text defaults to the target page's title. (Any other link with no words shows its address: `packages/ehtml/elements/a.md`.)
- External links keep the explicit-href form `<a href="https://…" | label>`, unchanged.
- `<a {slug}#{place} | {label}>` — a link to a place on the page with that slug (below, "A link to a place"). Until 2026-12-23 it had no form: the whole target was not a slug, so it was written out as an ordinary address, unresolved, and nothing warned (this file said, wrongly, that it got a page warning as a broken link).

## A link to a place

A link can land on a **place**: an element that has an id (a section, a figure, a table's row that starts with an empty
link `<a #id />`, any tag with `#id`) or a heading's address (`toc-and-numbering.md`, "A heading's address"). Design:
`design-link-to-place-1.md`, accepted in reply 16 to session 41 (2026-12-23). Ariel, 22 December: "no fragile or local
rules. It should be something global and consistent." So there is one rule for every link to a place, on this page or
on another.

- **`<a page#place | words>`** (a website): the part before `#` is a page's slug, resolved as `<a page>` is; the part
  after it is kept. `<a page#>` is `<a page>`: `#` alone is the page's top. The static build writes the page's address and the place (`about.html#place`, `guide/#place`; "Output URLs"); the live surface writes its route and
  the place.
- **`<a href=#place | words>`**: a place on this page. On a website, a place that another page holds: the link goes to
  that page, as a cross-reference to it already does. In a book cut into pages, a place in another chapter: the link
  goes to that chapter's page. In a book built as one page, every chapter is on the page.
- **Where the places come from.** The build learns them where it already numbers each page: the website's Phase 1
  (`website.md`) and a book's harvest (`master-document.md`). Each page's places are the ids and the heading addresses
  of its numbered tree, a table row's anchor (`<a #id />` in a cell) and the id a placed asset gives its figure
  (`<fig src="@fig:map">`) included; a book's are kept by chapter. The walk that makes the heading addresses learns
  them (`heading-addresses.js`), after the assets are placed, so no page is read a second time, and no walk is added.
  The entries of a list of references are places too (#764): the pass that makes the lists (`bibliography.js`) learns
  each entry's id (`ref-KEY`, `ref-KEY-2`: `interpreter.md`, "Placement") as it makes it, a place of the part that
  holds the list, of the kind a heading's address is (Enscribe made it; no author wrote it). In a book, a list outside
  every chapter stands in a part of its own, of the type `bibliography` (`interpreter.md`, "Book placement"), so in a
  book cut into pages a link to one of its entries goes to that part's page; the list's own id, where its author wrote
  one, is that page's place too.
  The page being rendered knows its own places from its own run; the other pages', from the website's Phase 1. Every
  surface routes by the page's own run, an edit's too: the live site's draws and editors, a built page's editor and a
  one-file copy read each page through the one reading, which keeps its run (#920). `#` and `#top` are a place on
  every page: a browser goes to the page's top for them.
- **What is not a place.** What the render makes after the places are learned: a note's link and its way back
  (`#note-1`, `#noteref-1`). A note's link stays on its page, which lists every note it marks (`sidenotes.md`, "No
  note is hidden"). Its way back leads to its marker: on its page, or, in a book cut into pages or read live, on the
  page that holds the marker, when a page lists a note it does not mark (a book's Notes chapter, with
  `note-scope=document` or `section`; #793). That page is the chapter that marks the note, or the cover for a note
  marked before the first chapter. The book learns where each marker stands from its numbered tree, as a page learns
  which notes it marks, in one walk: the cross-reference registry's (`harvestXrefRegistry`), which goes into what a
  node carries, a table's cells and the parts read from its attributes, as every walk that must see them does. From
  the chapter that holds each marker come the way back and the chapter of the note's own entry in the registry, so a
  note's number and a reference to the note (`<xref @note:dawn>`) lead to the page that holds the note: the chapter
  that marks it. That holds also when the book lists the note before its marker (an `<endnotes />` on the cover) and
  when the marker stands in a table's cell (#999). (A list's entries are made before the render, and their pass
  learns them: above.) A heading inside an exhibit (a figure, an aside) has no address
  (`toc-and-numbering.md`). What stands in a minipage is a document of its own, read in its own run, whose ids the minipage
  renames for the page (`minipage.md`, "DOM id namespace"): they are not the page's places. A link inside the minipage to
  one of them is renamed with it, as a cross-reference inside the minipage is, and lands in the minipage unchecked; a link inside the
  minipage to a place of the page stays as written and is checked as any link is.
- **Where it lands.** On a website, every link `#place`, a cross-reference's too, lands in one order:
  1. an id this page's author wrote: here, even where a later page's author wrote the same id (the duplicate the site
     registry warns of);
  2. an id another page's author wrote: that page (a later page, when several do, as for a cross-reference, #403);
  3. an address this page made from a heading's words: here;
  4. an address another page made: that page.

  An address made from a heading's words is no id (`toc-and-numbering.md`, "A heading's address"), so an id an
  author wrote outranks it: on a website, "a link the author wrote to an id on another page goes there, also when a
  heading of its own page has the same address from its words". The places keep each one's kind for this. In a book
  cut into pages, a link lands on the chapter that holds the place, the first in the book's order, as a browser lands
  on the first element with the id on the book's one page; in one book an address is never an id an author wrote.
  A book on a website is one page of it, its chapters together: a link to a place the book holds only as an address
  goes to another page whose author wrote that id, from every chapter of the book alike, and otherwise to the
  chapter that holds it.
- **A place that is not there.** The link still goes to its page (or stays in its page), and the build says so, once
  for each link, as it says a cross-reference to a missing target: "the link to `#place` (on the page `page`) finds no
  such place" (`link:place-missing`). The same warning for both forms: a place missing on another page and a place
  missing on this one. The render says it, where it renders the link, so it stands among the page's own messages.
- **With the heading signs off** (`<config heading-links=false />`), a heading keeps its address where a list of
  contents or a link names it: a link on the same page, in another chapter of a book cut into pages, or on another page
  of a website (toc-and-numbering.md, "The sign that shows it"; #915).
- **A lone document** (not a website, not a book cut into pages) has only its own places: a link to a place it does not
  hold warns. A link to a page by its name, `<a page>` or `<a page#place>`, gets no address off a website: a page has
  a name only on a website. Its words stay as they are, a link that goes nowhere, and the render says so, once for each
  link, where it renders the link, as for a place that is not there: "the link to the page `page` goes nowhere: a page
  has a name only on a website" (`link:page-off-website`; reply 18 to session 41, #917). A run renders a website's
  page when its builder gives it the page resolver (`enscribePageLinkResolver`): the static build, in both its phases,
  and the live website do. For `<a page#place>` off a website the render says this, and not that the place is
  missing: there is no page to look in. A page link with no words, which on a website shows its page's title, shows
  its address as written off a website (`install`, `install#sec:windows`), as any link with no words does: no title
  is known there, and a link never shows nothing.
- **A cross-reference** (`<xref @id>`) keeps its own job and its own warnings (`xref:target-not-found`); this rule is for
  `<a>`.
- **In a book**, a chapter is not a page with a slug: `<a page#place>` is a website's form. A book's author writes
  `<a href=#place>`, which lands both when the book is one page and when it is cut into pages.
- **Inside a picture's own source** (an `<svg>` the author writes, a diagram drawn when the page is built), a link is
  the author's markup, which Enscribe does not read: it stays as written, and leads to a place on the page it stands
  on only. A link to a place on another page is written on the page's tree, where Enscribe made the link
  (website.md, "One link layer, every surface"); before, a pass over the written page's text also changed such a link.

## Output URLs — a page stands where its file stands
Ariel, 29 December 2026 (reply 79): "I think any rule that makes website layout more consistent and less fragile is
the right move." **A built page's address is its file's place in the site's folder, as Quarto places a page; the
menu decides what the navigation shows, not where a page lives** (#939; `design-website-builds-files-2.md`). One
function gives every page its place, `pageAddress` (`packages/cli/src/static-website.js`), and every writer of an
address asks it:

- a page's file `guide/intro.emd` is built at `guide/intro.html`, and its address is `guide/intro.html`;
- a folder's page, `guide/index.emd`, is built at `guide/index.html`, and its address is `guide/` (the server serves
  `index.html`);
- a page written in the site's main file stands beside the main file, at `<slug>.html`;
- the home page, the page the menu marks `+homepage`, else its first page (`website.md`, "The home page"), is built at the
  site's top, `index.html`, wherever its file stands (the one exception, below). A home page whose file stands in a
  folder of its own (`home/index.emd`) keeps its files in that folder in the built site, as in the site's folder, and
  it writes each name it shows or links to from the site's top to that folder (`home/pic.png`), as the footer, shown
  on every page, does;
- a book's chapter pages stand in the book's folder: `guide/first.html` beside `guide/index.html`, and beside
  `book.html` for a book written in `book.emd`;
- a page whose file is not there is built where its name points: `<name>.html` for a name ending in `.emd`, else the
  folder `<name>/`; so it meets no other page, and keeps its address when its file comes;
- a page that is not read for another reason stands at `<slug>.html` beside the main file: one named by a web address
  (#1050), and one whose file stands outside the site's folder, which has no place in the built site (a build writes
  only into its own output, #910; the live copy does not hold it either). Each shows the failed page, and the build
  says why.

**The one exception: the home page.** The home page is the one page whose address is not its file's place. Every
site needs something at `/`, the home page is the page the menu marks `+homepage` or else its first page (`website.md`,
"The home page"; #833), and almost every site keeps that page in a folder of its own (reply 82 to session 42).

A page's address is its place written as a web address: each name in it encoded, its slashes kept (`addressOfPath`,
`core/paths.js`), so a file `field notes.emd` is linked as `field%20notes.html`. A chapter's page keeps the name its
book gives it.

So a name a page writes means the same file in the source and in the built site: each file the page names stands at
its own path, and a name written without `/` is written as the author wrote it, but on a home page kept in a folder
(above) (`delivery-modes.md`, "The files a static page shows travel beside it"). Moving a page in the menu keeps its address; moving or renaming its file changes
it (#938: forwarding an old address). A slug stays a page's name, for `<a {slug}>` and the live copy's `?page=slug`
route; it makes no address.

**One file at one place.** Two pages, chapter pages, one-file copies or files published for a page's editor that the
build would write at one place stop the build before it writes anything, naming both and what the author can do (as
reply 75 rules for two files at one place, #1092). Such places meet where a page's name is made from a title: a page
written in the menu named `about` and a page's file `about.emd` (rename the file, or the page in the menu); two books
written in files beside each other whose chapters share a title (give one chapter another title, or keep the book in a
folder of its own); or where two names give one place (`intro.emd` and `intro.html`, a page written in HTML). A file a
page names that would stand where the build writes a page stops it too (`website.md`, "Two files at one place stop the
build"). A book's chapter takes no name of its cover's (`index`, or `thesis` for a book written in `thesis.emd`): it moves to
the next free name, as `render-quality.md`, `RQ-BOOK-M8`, says for `index`. The cover's name is the name the page's own
file is built at (`pageFileStem`, `master-document/live-website.js`): the home page's is `index`, another page's its
main file's name. Both phases of a site and both sites name a book's chapters with it, so a chapter "Thesis" of
`thesis.emd` is `thesis-2.html` on the built site and `?page=thesis&chapter=thesis-2` live, and a cross-reference from
another page into it leads to it (before, the site's first phase named it `thesis.html`, the cover's file; #1125).

**A file is one page.** A menu that names one file twice makes one page of it, at its file's address, and both of
its items lead there: an author may list one page under two groups (reply 82 to session 42; Ariel's rule for such a
case is to warn and go on). The first item that names the file makes the page: the page takes its name (its slug),
and it is read once, with the menu's text written after that item. A later item that names the file again keeps its
own words in the menu, and its link leads to the page. The menu's text written after a later item is not shown: the
build says so, naming the file and the item, and goes on (`pagesNamedAgain`, `master-document/live-website.js`, which
both builds and the live page ask, and which holds the words). Nothing is said when no text is lost. Two items name one file when they lead to
one file of the site's folder (`guide` and `guide/index.emd`), and also when they write one name for a file that is
not there, or that stands outside the site's folder: that page is shown failed once, at its one place. The live
website does the same: both items lead to the page (`?page=<slug>`), and its console says what the build says.

## Resolution — no router
The builder, which already loads each page to render it:
1. **Harvests** each nav page's slug (explicit `<meta slug>`, else the page title, else — last
   resort — the nav title) → a slug → page map; on a collision it applies the always-render policy
   (uniquify a derived collision with a warning; a pinned duplicate leaves the dependent links
   unresolved with a warning), never a build failure.
2. **Places** each page where its file stands (`pageAddress`, above).
3. **Resolves** every `<a {slug}>` to the target's path, made relative to the current page's
   depth (`../…`), and every link to a place on another page to that page's path and the place.
4. **Writes** each page at its place.

Because every URL is a real file at its path, a plain static host serves it directly — **no
router**. This resolution now runs on **both** surfaces (#318): each harvests the `<meta>` slug
map and resolves every `<a {slug}>` in-tree at render time (`resolvePageSlugLinksInTree`), and
every link to a place on another page beside it (`writePlaceLinksInTree`; `website.md`, "One link
layer, every surface"), the live router keying on the same `<meta>` slug as the static build. Static and live share the
authoring form and the slug map, differing only in how the URL is produced — the static
dir-per-page path vs the live `?page=slug` route.

## Errors and warnings
Per **Always renders** (`notes/decisions.md`), every item below surfaces visibly — inline at its
location *and* in the console / CLI log — and **none halts the build**:
- Duplicate slug → **never a build error**. The resolver still wants a unique slug → page map, so a
  *derived* collision is **uniquified** with a **warning**; a *pinned* duplicate (the same explicit
  `<meta slug>` on two pages) leaves the dependent link / cross-reference / menu-item **unresolved with a warning**,
  the pages themselves still rendering.
- `<a {slug}>` with no matching page → the link **degrades, text-preserving**: the link's words stay
  (so the sentence still reads as prose), the live `href` is dropped, and the link carries the
  unresolved-link styling — the `xref-error` class, shared with an unresolved `<xref>` — so it is
  given a page warning. A **run warning** names the broken slug, said by the page's run at the link (`link:no-page`;
  `website.md`, "What a link by name says"); the **build completes**.
  (The static builder previously hard-`throw`ed on a broken `<a {slug}>`; the always-render decision says
  it must not — a broken authored link is surfaced and degraded, never a failed build.)
- `<a {slug}>` resolving to a *derived* (not declared) slug → **warning** (pin it before a rename bites), said the same
  way (`link:derived-name`).

## Scope note
This rides on the static website emitter (#246 / #278). It is engine + builder work: the engine
parses `<a {slug} | label>` and the `<meta slug=…>` kwarg; the builder owns slug harvest,
the page's address from its file (`pageAddress`), link resolution, and the path-style output. A folder's page has a
trailing-slash URL (`/guide/`, not `/guide/index.html`); a page's file keeps its name (`/guide/intro.html`).

## See also
`notes/specs/website.md` — the website composition model that **consumes** this slug identity and
`<a {slug}>` link layer: how a website page resolves authored links against the merged site registry,
the static (dir-per-page `.html`) vs live (`?page=`) URL schemes the slug realizes into, and the
always-render handling of a broken link. This spec owns slug identity + the page warning of a degraded link;
`website.md` owns how the website build applies them.
