# Master document

## Purpose

A single enscribe-syntax file that defines an entire work — article, book, or website — and replaces a separate config file. It is the project's entry point: it declares metadata, lays out the structure (inline or by reference to child `.emd` files), holds shared data (libraries and embedded assets), and sets processing options. There is no separate project-config format. The master document *is* the project.

## Shape and block order

Every master document has the same four-part shape, in a fixed order:

```
<meta …>            # required, top — rendered identity
… structure …       # the spine of the work
<data> … </data>    # shared registry: libraries + assets
<config …>          # processing options, never rendered
```

`<meta>` carries identity that renders; `<config>` carries options that never render (the existing meta/config boundary). `<data>` and `<config>` are forced to the bottom so the structural spine stays readable at the top.

## `<meta>`

Whitespace-separated keyword arguments (no commas):

```
<meta
   type="book"
   author="Ariel Balter"
   date="2026-09-06"
/>
```

`type` is load-bearing: it selects the assembler, the allowed structural vocabulary, and the valid output targets.

## Structure

The structural vocabulary is type-specific and does **not** mix — matching LaTeX (article class = sections, no chapters; book/report = chapters + parts), Quarto, and JATS/BITS (`<article>`+`<sec>` vs `<book>`+book-parts):

| type | structural vocabulary |
|---|---|
| article | `<toc>`, `<section>` (+ subsections), `<appendix>` |
| book | `<dedication>`, `<preface>`, `<toc>`, `<chapter>`, book parts, `<appendix>`, `<endnotes>`; front/main/back matter |
| website | `<nav>` → `<item>` (page) + `<nav-group>` (group), `<footer>`; brand + icon from `<meta>` |

### Structure entries

A structural element either references a child file or is authored inline:

- `<section src="section_1.emd" />` — the child file supplies the section's **initial content** (see
  §Transclusion below: `src` splices, it does not close).
- `<section src="section_1.emd" | Title Override>` — the pipe overrides the child file's title.
- `<section | Inline Title>` + following body — authored inline; an open marker, peer-closed by the next structural element (same model as lists and sections).

**All three forms are open markers with identical closing semantics**: the element stays open after
its entry — after the spliced child content in the `src` forms, after the marker in the inline form —
and is peer-closed by the next structural element, per the normal no-explicit-close rule. `src` only
determines where the element's initial content comes from; it says nothing about where the element
ends (§Transclusion, below, is normative).

A kwarg-only entry with no pipe body self-closes — `<section src="section_1.emd" />`, and likewise `<meta … />` and `<library src="…" />` — so the parser does not read it as an unterminated long-form opener (the #190-skeleton self-close call, settled as decision (a); no parser change). The pipe forms terminate the tag, so they carry no slash. Self-closing is a **parser-level** fact (the tag token needs no explicit close and opens no long-form container); it does not contradict the open-marker **structural** semantics above — exactly as the inline pipe form is parser-terminated yet structurally open until a peer.

The same `src` / pipe-title forms apply to every structural element the document's `type` allows — in a book, `<chapter src="chapter_1.emd" />`, `<preface src="preface.emd" />`, `<appendix src="appendix.emd" | Notation>`, … assemble exactly as `<section src>` does in an article. The assembler is document-class-agnostic: it stitches the resolved children into one flat tree and the pipeline structures that tree as an `<article>` or a `<book>` (front/body/back) according to `<meta type>`. (A child file's own `<meta>` supplies only its title, when the entry has no pipe title (below); per-child author/date in that `<meta>` is not assembled — author a book-part's author as a loose `<author>` in the child body.)

The elements that can name a file are exactly the structural ones: the sections at every depth (`<section>`, `<sub-section>`, `<sub-sub-section>`) and every book part, in its short spelling (`<chapter>`, `<preface>`, `<appendix>`, …) and in its full one (`<book-part type=chapter src=…>`). The set is the union of the two lists the rest of the system already keeps, the section tags and the book-part shorthands, plus `book-part` itself; there is no third list. They name a file the same way in the master and in any file the master names, at any depth (§Transclusion).

Title precedence: an inline pipe title wins over the child file's title. The child file's title is its `<meta>`'s: a
`<title>` written inside it, as `enscribe lift` writes it, or its `title="…"` while that spelling is accepted
(`recursive-content-spec.md`, "Attributes that are content"; the attribute first, as there). The `<meta>`'s tags are read
as a part's own metadata is (`interpreter.md`, "The title rule"): on lines of their own or several to a line, and a
`<book-part-title>` there names the title as a `<title>` does. It is read as the pipe's words are, so `title="On
*Loxodonta*"` keeps its emphasis. A title is written in one place (`title.md`, "A title is written in one place"; Ariel,
31 December 2026):
- where the entry titles the part and the file's `<meta>` titles it too, the entry's stands, and the file's title is shown
  as typed at the top of the part; the run says so, at the file's `<meta>` (kind `assembly:second-title`). Before, the
  file's title went with no word;
- a `<title>` at the file's top level, outside its `<meta>`, is no title: the reader does not read it there, as in any
  file (`shorthand-syntax.md`, "What each place reads"; `title.md`, "A title is written in one place"): it is shown as
  typed where it stands, and the run says so (kind `enscribe:not-read`). Before, the assembler said it (kind
  `meta:title-outside`), and before that the file's first such `<title>` was its title when its `<meta>` gave none.

If neither the entry nor the file's `<meta>` gives a title, the part has no title: it is an
untitled section or book part, as one written in the main file with no title is (`interpreter.md`, "The title rule"). Its
number, where the document numbers it, stands alone; nothing stands in for its title, and nothing is said, since it is
not a mistake (#587; Ariel, 11 December 2026: "Treat like any other"; 30 December 2026: "Allowed. It's what the author
write."). Every structural element named with `src` takes its title this way: a section, a chapter, a part, an
appendix, a glossary.

`src` paths are relative to the **including file** — each file resolves the paths it writes against
its own directory, recursively (a child that includes further files resolves those against the
child's directory). For the common one-level case this is the familiar "relative to the master"
behavior: `src="chapter_1/chapter_1.emd"` means the directory `chapter_1/` sits beside the master
document. The including-file rule is the same one per-chapter `<library src>` (§Citations) and
asset paths already follow — one resolution rule everywhere, matching the LaTeX `\input` intuition.

### Placement markers

`<toc>`, `<endnotes>`, and `<bibliography>` are placement markers: they render their (generated) content where you put them. `<toc auto floating depth="2" />` builds the table of contents from the structure at that position — `auto` derives entries from the structure; `floating`/`depth` are display flags.

## Transclusion — substitution before structure

*(Decided 2026-07-11 — see `notes/decisions.md` §"Transclusion — substitution before structure".
This section is normative for every sourced form. The structural forms (`<chapter/part/section
src>`) realize it today — the assembler flat-splices each child at its call site, so interstitial
master content joins the preceding element, structure crosses the seam in both directions, and a
separate-pages build renders pre-first-part content on the cover instead of dropping it, the
website `<item src>` interstitial joins its page on both surfaces, and the routing invariant is
implemented and gated (#404, closed — `scripts/check-routing-invariant.mjs`). The `<include>`
primitive with recursion + cycle detection is implemented too (#424), so this section carries no
spec-ahead-of-code markers: every clause below is realized behavior.)*

### The model

1. **Substitution before structure.** Document assembly is a *textual* layer: externally sourced
   content is spliced in at its call site, as if typed there. The document's structure — element
   opening, peer-closing, nesting, numbering — is then computed over the **assembled text**, exactly
   as if the author had written one file. Assembly answers "what is the text?"; structuring answers
   "what does the text mean?"; assembly always runs first and structuring never knows the seams.

   Assembly triggers on parsed structure, never on raw text: a document enters the assembly path
   only when its parse, recovered (a tag left open gives back the entries it took; `shorthand-syntax.md`,
   "A tag that a blank line ends"), carries an actual src-bearing entry — a structural `<… src>` or an
   `<include src>` — at the top of the file (§"Where an include is followed"), so a src-form inside a
   code fence or inline-code span is verbatim content and never triggers it. This is what lets a page *document* the transclusion syntax (a fenced
   `<include src=…>` example) without the page itself being assembled.

2. **`src=` supplies an element's initial content; it does not close the element.**
   `<section src=f.emd | Title>` means: open the section with that title, splice `f.emd`'s content
   as the section's initial body, and continue reading — everything after it in the calling file
   belongs to that section until a peer opens, per the normal no-explicit-close rule. Worked
   example (the deciding one):

   ```
   <section src=section1.emd | Section 1>

   Random text

   <section src=section2.emd | Section 2>
   ```

   The effective content of *Section 1* is `section1.emd`'s text **followed by** `Random text`;
   *Section 2* peer-closes it. This applies uniformly to every sourced structural form —
   `<chapter src>`, `<part src>`, `<preface src>`, `<appendix src>` — with no per-form variation, and
   is realized in the assembler today: the child splices in as initial content, and interstitial
   master content joins the preceding element rather than becoming a loose sibling. The website
   `<item src>` follows the same rule: interstitial master content joins the item's page on both
   surfaces (#404).

3. **`<include src=…>` is the general primitive.** An `<include>` splices a file's content at its
   own position and is otherwise inert — it opens nothing, closes nothing, and adds no structure.
   The forward case it exists for: prose, include, more prose, include, more prose — each file
   splices at its spot, and everything typed between reads normally, as one continuous document.
   Every sourced structural form is sugar over it:

   > `<section src=f.emd | Title>` ≡ `<section | Title>` immediately followed by `<include src=f.emd>`

   and likewise for every element that accepts `src` content sourcing. The equivalence holds at
   every depth: a structural form written in a file that was itself named (a section file named by
   a chapter file, a chapter file named by an included file) is assembled exactly as in the master,
   by the one loader that splices an `<include>`. `<include>` is implemented
   (#424): the assembler splices it on every surface (CLI render + builds, the live paths — each
   takes the files to read, fetch or copy from assembly itself, §The files assembly reads). It is
   followed only at the top of its file (§"Where an include is followed").

   **Settings are the main file's.** A document's settings are its main file's (§`<config>`). A
   file an `<include>` brings in is read as if typed where it stands, but for its `<config>`: an
   include does not set the document's settings (Ariel, 1 January 2027: "I1. Agree no. An include should not override a master document."; reply 96 to session 41). So a `<config>`
   in a file an `<include>` brings in, in the main file or in a part's own file, has no meaning, as
   one in a part's own file has none: assembly shows it as typed where the file's words are placed,
   with a run warning at its line.

### Path resolution

`src`/`include` paths resolve **relative to the including file**, recursively — each file resolves
the paths it writes against its own directory (§Structure entries states the same rule for the
one-level case). This is the rule assets and per-chapter libraries already follow, and the LaTeX
`\input` intuition.

**One spelling.** A path is composed once, where it is written: the including file's folder
joined to the written path, with `.` and empty segments dropped and each `..` resolved against the
segment before it. A `..` with nothing before it and a URL (`//host/a.png` among them) are kept as
written: a document may name any file it can address (#625, ruled 12 December 2026). A name that
starts with `/` is kept as written too (below). The result is the file's one name, relative to the
master's folder, and every surface uses that name and no other: to read the file, to fetch it, and to
copy it into a live folder. A loop is recognized by the file a name addresses, not by the name
(§Recursion and cycles). The name is a web address: a browser fetches
it as it is, and the command line reads the file the same address names (`delivery-modes.md` §What
travels with a document), so `my%20part.emd` is the file `my part.emd`, and `part.emd#a` and
`part.emd?v=2` are the file `part.emd`. The master's own entries are spelled the same way, so
`./part.emd` written in the master and `part.emd` written beside it name one file.

**A name is read where it stands.** The same composition gives the `src` of every tag a named
file writes its one name: a picture's, a table's data, a library's, a dataset's, wherever it stands
in that file (#968). The tree keeps the name as the author wrote it, and a name's place says the
file it stands in (`recursive-content-spec.md`, "A place says its file"; #619). Each reader of a
name joins it to that file's folder when it reads it, with one function (`nameAsRead`,
`core/content-places.js`): the picture's handler, the link's handler, the readers of tables' data
and of libraries, the data store, and the JATS export. Nothing rewrites the name before then. A name written in the main
file's own folder is read there already and is kept as written. So a name in a caption, a box, a
Markdown table's rows or a cell of a table written in HTML is read from its file's folder like any
other, and a message or a tip quotes the name as written, in the file the message names (#972). A
name the data store holds is read from the file of its declaration: a `<fig src="@id" />` takes the
stored name and the place it stands in. A cell of a data table (CSV, TSV, JSON or YAML) has no
place, but what is read from it carries the file its words stand in (`recursive-content-spec.md`,
"What is not placed"; #1087), and a name in it is read from that file's folder: the table's own file
for rows written in it, the data file for rows it reads (`src=`), and the file a dataset's rows are
written in. `<fig src=cell.png />` in a row of `ch/tables/data.csv` is `ch/tables/cell.png`. A data
file read from a web address is that file: a name in its rows is read from the address's folder. A link's `href` is read so when it names a file (#1086): `<a notes.pdf | the notes>` in
`ch/one.emd` links to `ch/notes.pdf`. An `href` that names a page of a website (`<a design>`, by
`pagePlaceOf` in `interpreter/lib/places.js`), a place (`href=#x`) or a web address names no file and
is kept as written; a file from `/` is kept as written too (`joinPath`). A link may name a folder,
which a picture never does: read so, it keeps its `/` (`<a sub/>` is `ch/sub/`), and the main file's
own folder, where the page stands, is `./` (`<a href=../>` in `ch/one.emd`). One function reads a
link's `href` so (`hrefAsRead`, `interpreter/handlers/a.js`): the link's handler and the JATS export
ask it. A link with no words shows its address as the author typed it. A link to a page the build
writes (`<a two.html>`) is a name like any other, read from its file's folder; a chapter links to
another with `<xref>`. Which build carries a file a page links to is `delivery-modes.md`'s ("What
travels with a document").

**A name from `/`.** A name that starts with one `/` names a file from the project's top folder: the
folder of an article, of a book's main file, or of a website's main file (#625; Ariel, 25 December
2026: "Yes. Take them as relative to the project root."). So `/img/plot.png` names the project's
`img/plot.png` from every file of the project, at any depth. The rest of the name is read in the
top folder as if it were written there: `/` alone is the top folder, and `/../zotero.bib` is the
`zotero.bib` beside it. A full path of the computer (`/home/me/zotero.bib`) is read the same way, so
it is not found; a file outside the project is named by climbing out of a folder
(`../../zotero.bib`), and a run that does not find a name written from `/` says where it looked and
both ways.

The document's tree keeps such a name as the author wrote it, in whatever file it stands. A name
written in a file that was itself named from `/` is spelled from that file's folder and keeps its
`/`: `parts/ch2.emd` written in `/book/main.emd` is `/book/parts/ch2.emd`. Four places give a name
its meaning, the places where a name meets a folder or a page. Each is one function, and each reads
a name from `/` from the project's top:

1. **Reading a file on this computer** (`fileAt`, `interpreter/lib/file-at.js`). It is given the folder a name
   is read in and the project's folder. The command line gives both; the engine's reader of
   libraries and tables' data is given the project's folder beside the folder its names are read in
   (`projectDir` beside `assetsDir`). The project's folder is the main file's folder, but on a
   website's page, where it is the site's folder.
2. **Fetching in the browser** (`fetchSourceText`, `interpreter/browser.js`). A live page fetches a
   name from `/` from its own folder, the top of the live folder, and never from the top of the
   server it is published on.
3. **Placing a copy in a folder a build writes** (`placeOf`, `packages/cli/src/lib/folder-names.js`).
   A name from `/` is placed from the folder's top, whatever folder of it a page stands in: a live
   folder, the folder a page is built into, and the built site.
4. **Writing the page's address** (`pageAddressOf`, `core/paths.js`). As each page is written, one step
   writes every `src` and `href` of the page that names a file. It writes a name from `/` from the
   page's own place to the project's top: `img/plot.png` on a page at the top, `../img/logo.png` on
   a page a website builds at `heron/`. It writes every other name from the page's place to the
   folder the name is read in: as written, where the page stands in that folder; behind that
   folder's name on a live website, where a page is drawn at the live folder's top and its files
   stand in its own folder; and as the file's bytes, a `data:` address, for a file a one-file page
   carries and shows (a link to it keeps its name: a browser does not follow a link to a `data:`
   address). The list of the files a page shows and links to is the list of the names this step
   writes (`delivery-modes.md` §What travels with a document). An export writes a link to a file the
   same way, as a page at the project's top does.

So nothing reads, fetches, places or writes a name from `/` but these four: an included file, a
section's or a chapter's file, a library, a table's data, a picture declared in `<data>`, a link in
its short form (`<a /notes.txt | the notes>`), and a minipage's own run each reach one of them with the
name as the author wrote it. A website needs one top: a page reads a name from `/` from the site's
folder, and writes its address from its place in the built site.

**A website's page reads from its own file's folder.** The main file names each page by a folder
or a file, joined to the site's folder (`delivery-modes.md` §What travels with a document). The
page then reads every name it writes as any file does, from the folder of the file it is written
in, however the main file names it (#1068, #969; Ariel, 28 December 2026: "Go with your
recommendation on the file-name design"): `<item src="sub/page">` and `<item src="sub/page.emd">`
both name `sub/page.emd`, which reads `part.emd` as `sub/part.emd`; a folder's `index.emd` reads
from that folder. A page that wants a file at the site's top writes `/part.emd`. So one file reads
from one folder, built and live: the live build gives the live page the same folder (`pageReading`,
below). Where a build places the files a page names is not settled by this (#1089). No other file of its folder
travels with it: a page holds the files it names (`website.md`, "What a website's outputs hold"; #1088).

**What keeping the name as written leaves.** A file a document names both from `/` and from a folder
(`/ch.emd` and `ch.emd` in an article) has two names. A loop through both names is caught at its
first return, because the loop check compares the paths the names give from the project's top
(§Recursion and cycles; #1060). The rest goes by name. Assembly reads the file once for each name, as
it reads a file named at two places. The run's record holds both names, because a surface that copies
or carries a file looks it up by the name the document writes. The book editor keeps the text an author
edits under the name the book writes for that chapter. When it draws the book, it reads a file by any of
its names: two names that give one path from the project's top are one file, as the include chain
compares them, so an edit of `one.emd` shows where the book includes `/one.emd` (#1067). A reader given
no `here` finds the text by the name as written. The editor's own pane opens a chapter's text by the
chapter's name. On a live website an edit is the site's, by the same rule (#1095): the site keeps one store of
edited texts, and every page's reader reads a text from it, by any of the file's names, before the files it
fetched. So an edit of `home.emd` on its page shows on a page that includes it, and in a book whose chapter
it is. A message about a place in a file read from `/` is listed in the terminal under the file's
path from the project's top (`paper/parts/intro.emd`), and the browser's console names the file as the
document writes it (#1061; `delivery-modes.md`, "A message names its own file").

**A part is a file of the project, never a web address (#1050).** A part's `src` that is a web
address (a scheme and `//`, as `https://…`, or `//` and a host) is not read, on any surface: the
command line, a live folder, a one-file page and the editor alike. This holds for an `<include>`'s, a
section's at every depth, a book part's, a website's page (§Website structure) and the website's
`<footer src>`. Assembly does not fetch such a part,
and does not look for it on the disk. It splices the page warning of a part it could not load, with the rule's
own sentence: `could not load <include src=https://…>: a part of the document is a file of the
project, and is not read from the web: download it into the project, and name it there`. The run
says the same, once. The rule for every file a document names by a web address is in
`delivery-modes.md`, "A file named by a web address". Quarto and LaTeX both stop on an include named
by a web address (measured, `design-web-address-files-1.md`); Enscribe shows the page warning and goes on, as
for any part it cannot load.

**A part's name names a file (#1072).** A part's `src` that names no file is not read either, on any
surface. A name names no file when nothing is left of it, or only `/`, once its `#…` or `?…` tail is
taken off ("A name is a web address" in `delivery-modes.md`: such a tail is no part of a file's name)
and it is read in the one spelling, its `./` and `..` read (`joinPath`): `#x`, `?q`, `./#x`, `.`,
`a/../?q`, `/`, `/#x`, or nothing. Read as an address, such a name asks for the folder or the page
itself, which a live page would read as the part. The page warning and the run warning say: `could not load <include
src=#x>: the name names no file: write the part's file name`. A name that begins with `@` names a file
here: `@` means a stored item only where a figure, a table or a code block names one, and no part reads
one. A name with a file before its tail (`ch.emd#sec`) is read as that file, as before. One function
says why a part's name is not read (`partNotRead`, `core/paths.js`): a web address, or a name that names
no file. Assembly and the website's menu for a page ask it, and so does the website's footer, through its own
gate (`notAFooterFile`, `site-footer.js`), which the one maker of the footer asks for the built site, the live page and a
one-file copy, and the live folder's build asks too (#1052).

**An address in the author's own HTML is left as written.** A document written in HTML keeps every
tag the author wrote, with its attributes, as its built file does (`ehtml-spelling.md`, "A built
file"); a browser reads a name from `/` in one of them from the top of its server. Enscribe writes
the addresses only in what it adds to such a document: its compartments. HTML written in a `.emd`
document's text (a drawing in `<svg>`, a table written in HTML) is part of the page Enscribe
writes, and the fourth place writes its addresses as it writes the rest of the page's. Quarto does
the same with HTML written in a `.qmd`: a website's page in `birds/` that shows `/img/logo.png` in
an `<img>` written in HTML is given `../img/logo.png` (measured, Quarto 1.11.9). Quarto leaves such
a name in a drawing's `<image href>` as written; Enscribe writes it, as it writes a drawing's other
names (a live website has found a drawing's picture in its page's folder since #352).

### The files assembly reads

The files a master pulls in — its section and chapter files and its included files, at any depth —
are exactly the files assembly reads for it (#633). Assembly runs with a reader that records each
name it is asked for, in the one spelling, before the read: a file that cannot be read is listed
too, and a file that would close a cycle is not read and not listed. Every surface takes its list
from there; none keeps a list of its own, and nothing parses a file only to find the files it names.

- **The command line** reads from the master's folder, through the one reading of a document (`readPage`,
  `website.md`, "One reading of a page"), which `render`, `build`, `export` and `export-jats` call
  (`runArticleFile`, `assembleAndNumber`). A build that moves a document takes the record
  of the run that rendered it, assembly's reads among them (`delivery-modes.md` §What travels with a
  document). A live website copies each page's own files from one assembly of that page, whose chain
  begins with the page's own name and whose `here` is the page's folder, as the live page's are (#1060).
  So the copy holds every file the live page reads, and no second name of the page that leads back to
  it.
- **The browser**'s reader is the set of files fetched so far. A name not fetched yet is recorded as
  missing; the missing files are fetched and assembly runs again, until nothing is missing: one
  pass per level of depth. Only the last pass's warnings are said. (The libraries and tables' data
  are read after assembly, by the same rule: `delivery-modes.md` §What travels with a document.)
- **The editors**, an article's and a book's, read by the browser's rule, after each pause as when the
  page was loaded (#629). The files fetched so far are kept, and an edit changes the text of the file
  being edited. A file the page asks for and does not have yet, one the author has just named
  (`<include src=new.emd />`, `<section src=new.emd | New>`), is fetched with the page's own reader,
  and the page is drawn again, until nothing is missing. Then the page is shown, if that draw is still
  the latest of an editor still open. A pause that names no new file fetches nothing. A file that
  cannot be read shows the reason, as the published page would. Each file is fetched once, however
  many draws ask for it while it is on its way.
  - An editor that closes with a change it has not drawn yet (the author goes to another chapter or
    page at once) reads that change, so that the files it names are fetched too. A chapter or a page
    the reader goes to is drawn at once, from the files that have arrived.
  - The page's loading and its editors read by one function (`readFetching`, `master-document/read-page.js`),
    the loop the command line reads by too (`delivery-modes.md`, "Every command reads a file named by a web address").
  - An editor on a built page has no reader for other files: its files are the ones the build
    published with it (`delivery-modes.md` §"An editor on a built page").
- **A book's chapter knows the file it is written in.** Assembly says it on the chapter, as it says the
  folder for pictures, and the book editor opens that file (#696). A chapter written in the main file
  has no file of its own to open.
- **A book written in one file opens live** as one of several files does (#783): every chapter is
  written in the main file, so none has a file of its own to edit. A document of one file is read as
  it is, not through assembly, live and built alike (`readPage`, which every command and a live website's
  pages read through, and a live article or book; the library's `renderAsync` and `renderMasterAsync` by their own
  reading), so a placement
  marker it holds (`<endnotes />`) stands where the author put it
  and is not replaced by the placeholder assembly leaves for one in a master. Its one-file page opens
  read-only, and the run says so (`delivery-modes.md`, "Editable when the document is one file").

**Each place says its file (#619).** Assembly writes each file's one name into every place of what
it read from that file (`recursive-content-spec.md`, "Where a node stands"), as it reads the file. A
place in the master's own text carries no name: it stands in the file the run was given. So every
message made with a node of a section's, a chapter's or an included file names that file
(`delivery-modes.md`, "Diagnostics"). Assembly's own warnings (a file it cannot read, an include
cycle, a child's `strict-mode`) are made with no place: they name the file the run was given, with
no line.

A library or a table's data is not a document: assembly does not read it, and no list counts it as
one. The engine reads it, through one reader that keeps the same record (`delivery-modes.md` §What
travels with a document).

### Recursion and cycles

Includes may include, to any depth — there is **no fixed depth limit**; the only prohibited topology
is a **cycle**. A cycle is detected at assembly time (the chain of including files is tracked) and
degrades visibly per always-renders: the offending include renders as a page warning naming the
cycle (`??include cycle: a.emd → b.emd → a.emd??`), that splice is skipped, and assembly continues.
Two names in the chain are one file when they give one path from the project's top (#1060; ruled in
reply 126, "way B"). One function makes that path, `pathFromTheTop` (`core/paths.js`), and it is used
only to compare: reading, fetching, placing and writing a name stay with the four places.
- A name from `/` loses its `/`. Any other name is joined to `here`, the main file's folder from the
  project's top: nothing for an article or a book, whose main file stands at the top; a website
  page's own folder, for that page.
- It reads a name as the first place reads it (`fileAt`), and a test holds the two together over many
  names: a `?…` or `#…` tail is no part of the file, a `%XX` is the letter it stands for, a `\` is a `/`.
  A name the first place reads no file from (`a%2Fb.emd`, a bad escape, a scheme with no `//` such as
  `fig:data.emd`) gets a key no path gives. So does a name that names no file (`#x`, `./#x`, `/`): the
  answer is the part's own (`partNotRead`, "A part's name names a file"), so there is one such answer,
  and a part the assembler does not read is not compared either (#1072). A
  web address stays as written, its `?…` included, since its server may answer each differently; a
  part named by a web address is not read at all, and never reaches the chain (§Path resolution, "A
  part is a file of the project").

So in an article's `main.emd`, `<include src=/main.emd />` and `<include src="main.emd?v=2" />` each
lead back to `main.emd`, and each loop is caught at its first return, on every surface. Two different
files never give one path: `x.emd` and `../x.emd` stay two, also on a page published at a host's top,
because the folders are read below a made-up top deep enough that a `..` above the project's top stays
a `..`. A name that climbs out of the project and back in
(`../proj/x.emd` written in `proj/main.emd`) gives another path, so a loop through it is caught at its
second return. The page warning names the files as the document writes them
(`??include cycle: main.emd → /main.emd??`).

Every surface gives assembly its `here`. The command line has it from the two folders it reads in (the
main file's and the project's). A live page, a one-file page and their editors stand at their
document's top. A live website's page, a one-file copy of a website's page and an editor on a built
page have it from what the build wrote beside them, with the file the page is written in (below). A
reader that is given no `here` compares names as written.
The chain begins with the master's own name on every surface (the command line, the live page, the
editors, each page master of a website, named as the static build names it: its file name, or
`index.emd` for a page given as a folder). A live website's page has its name, and the folder its
names are read in, from the live build, which writes both in the live page for each page, as the
site's build has them (`pageReading`, from what `resolvePageSource` found): a page given as
`<item src=home>` is the file `home.emd`, not the folder `home/`, when that is what the site holds
(#1060). So a file
that leads back to the master is caught at its first return, the same way live and built.

A structural entry keeps its element whatever happens to its file: when the file closes a cycle or
cannot be read, the element still opens with its title and number, and the page warning is its
body (`<section src=f | T>` is `<section | T>` followed by the include, and only the include
fails). An `<include>` opens nothing, so its page warning stands alone.

**A file that cannot be read** gets a page warning where it stands and a run warning, in one wording for both
kinds of entry: `could not load <section src=missing.emd> (resolved "ch/missing.emd"): file not
found` — the tag and path as the author wrote them (the path bare, quoted only where a
bare value could not hold it), the path they resolved to inside
the document when it differs, then the reason. Neither the page warning nor the run
warning shows a path from the author's computer or Node's code for the failure: the reason is the
plain one every reader gives (`principles.md`, "A file that cannot be read is said in plain words").
The same file included at **two different sites** is *not* a cycle and is legal — pure substitution
means it reads exactly as if its text were typed at both places (each splice is independent; ids
duplicated by double inclusion are handled by the ordinary duplicate-id diagnostics, not by the
assembler).

### Structure crosses file boundaries — in both directions

Pure substitution implies both directions, and the spec says so out loud:

- **An element opened inside an included file remains open after the splice.** Following text in the
  calling file falls into the **deepest container still open** at the end of the spliced content —
  not automatically into the element the `src=` opened. This is the one surprising consequence;
  example:

  ```
  # chapter1.emd ends with:
  <sub-section | Fine print>
  Some fine print.

  # master continues after <chapter src=chapter1.emd | One>:
  More master text.
  ```

  `More master text` lands inside *Fine print* (the deepest open container), not at the chapter
  level. An author who wants it at chapter level closes the sub-section in the child, or opens a
  peer. This is exactly what the same text would mean typed as one file.

- **A peer tag inside an included file closes an element opened in the caller.** If the spliced
  content opens a `<section>`, that section peer-closes whatever section was open at the call site —
  the file boundary is invisible to peer-closing.

### Where an include is followed

Splices occur at **block level**: an `<include>`/`src=` entry stands as its own block, and the
spliced content begins as block content.

**An include is followed only at the top of its file** (Ariel, 2026-12-30, #627; reply 40-105): on
a line of its own, outside any tag, any quotation and any list item. The structural `src=` forms
are its shorthand, so the same rule holds for them. A chapter, a part and a section are dividers
(Ariel, 2026-12-11): a heading such as `<section | Methods>` holds nothing, so an include on a line
of its own after it is at the top, and is followed.

**Words after the bar.** An `<include>` takes no words: it brings its file in where it stands. Words written after its
bar, `<include src=part.emd | my own words>`, are not read. They are shown as typed after what it brings in, where the
tag stands, and the run says so: "words — not read inside `<include>`; shown as typed. An `<include>` takes no words: it
brings its file in where it stands." (`assembly:words-not-read`; #695; `principles.md`, "Words a tag does not read are
shown as typed"). The words are taken where the file has them, by the place the reader gives them (the tag's `words`
part), since the one reading keeps a tag's words as the children it read and no string of them (`core/words-not-read.js`,
`typedWordsOf`). So Markdown in them shows as typed: `my *own* words`.

Anywhere else, the include is not followed, and its file is not read:
- inside a tag: a box, a `<blockquote>`, an `<li>`, a note, a minipage, a `<table md>`, a
  website's menu (a page written in the menu), or a chapter or section written closed around its
  text (which the shorthand does not read as closed; `shorthand-syntax.md`, and the run says so);
- inside a Markdown quotation or list item;
- in a line of text, a table's cell included. Splicing into the middle of a sentence is out of
  scope: a deliberate restriction, not an oversight.

An include is an authoring directive, whose place is the top of a file (`shorthand-syntax.md`,
"Authoring directives"). Where the reader's place does not read it (a tag's words, a Markdown
quotation or list item, a line of text, a table's cell included; `shorthand-syntax.md`, "What each
place reads"), it is shown as typed, with the run warning every such tag gets (reply 88 to session
41):

> `4:1 include — not read inside <aside>; shown as typed. An <include> stands at the top of a file.`

Where the reader reads it and it still does not stand at the top of its file (in a minipage's words
and in a page written in a website's menu, each a document of its own to the reader), the page shows
the include's page warning (`__include-error`) where it stands, and the run says once, at the entry,
one sentence:

> `<include src=part.emd> stands inside a tag, a quotation, a list item or a line of text, so its file is not brought in: move it out to a line of its own.`

A structural entry the reader reads there keeps its element, with its heading as written. With none written, it has
no title, as when its file gives none ("Title precedence", above; #587). Its own kind of page warning
follows it (`__master-src-error`), as when its file cannot be read: the splice and the step that gives page warnings make
both with the same functions (`entryElement`, `entryBox`). The page warning
stands at the entry's place. In a line of text the page warning splits the paragraph, as every box in a
line does (`lib/split-block-paragraphs.js`).

Three places do not say the sentence yet. A minipage's own run keeps no messages (#958), so an
include in a minipage is shown and not said. A `<table md>`'s words are read by the gate, after the
step that gives page warnings: an include on a line of its own there is words beside the rows, which the table's own page warning
says; one in a cell is shown as typed, with the reader's run warning, as in any line of text. A reading that puts
no file together, the library's `render()`, which reads no file, leaves an include at the top as it
is, shown as typed with the same warning: there no sentence about its place would be true.

Why one rule, and not a list of tags on each side: a file is usually brought in with its
headings, and a heading in an exhibit, a quotation or a list item cannot divide anything (#787). A
rule with a list needs a decision for each new tag.

One function answers "at the top" (`blocksAtTheTop`, `master-document/assemble.js`): the assembly
gate (`hasMasterSrcEntries`), the test of the project's files, both loops of assembly, and the
pipeline step that gives every other entry a page warning (`enscribeIncludesNotFollowed`, `pipeline-contract.md`)
ask it. That step runs in every run, so a page whose only include stands inside a tag, which is not
put together, still shows the page warning, on every way of building.

### Projection equivalence

Single-page and multi-page renders are **projections of the same assembled structure** — a node's
position and ancestry are identical in every projection; projections differ only in how the one
tree is cut into pages. This is the sentence that kills #404's class: under point 2, interstitial
master content is *inside the preceding part*, so in a separate-pages build it renders on that
part's page — **no "loose content" exists to assign**, and no anchor can be resolved-but-unplaced.
This is realized today: an interlude between chapters renders on the preceding chapter's page (it is
inside that chapter), and content before the first part renders on the book's front region (below).
A list of references the main file writes at the book's level opens a part of its own, of the type
`bibliography`, which holds the list and the words written after it up to the next part (#994;
interpreter.md, "Book placement"). So the words after a list are inside a part too, and render on
its page.

### Content before the first part

Content that precedes the first structural part has no preceding part to join: it belongs to the
**parent element** — the article lead, or the book's front region. Book structuring routes such
content into `book-front`, and the separate-pages build renders it on the cover page (the front
region's projection) rather than dropping it.

**When the book has no cover (`<config cover=false>`), the front region has no landing surface** —
the static build emits a redirect stub in place of the cover, and the live shell never renders a cover
view. So pre-first-part loose content is instead routed as **lead content of the first chapter** (the
first body book-part), preserving projection equivalence rather than dropping it (#439). Consequently it
**numbers in that chapter's scope** — a figure becomes `figure 1.1`, not `figure 1` — exactly as trailing
interstitial content numbers within its preceding part (§"Numbering and float consequences"). Where the body opens
with a part (`<part>`, #684), that part is the first body book-part: the content opens the part's own text, on the
part's page, and numbers as that text does, with no chapter number before the first chapter. With a
cover (the default), the content stays in `book-front`, renders on the cover, and numbers flat. A book with front
or back matter but no chapter yet (a preface, say, or an appendix) has no first chapter: the content leads the first
part of its front region instead, else of its back, right after that part's title. It is numbered as that part's
own content is, on every surface and in the export (#946). For such a book that part is also the one the redirect
opens; a book that has a chapter opens on its first part too, which can be a preface, while the content leads the
chapter (#439). The order in which the regions are searched, the body's first, then the front's, then the back's, is
one list, `COVER_OFF_LEAD_REGIONS` in `book-regions.js`, which the render and the export both read. A book with no
part of any kind yet has no page to redirect to or to take that content: its cover is shown all the same, on the
static build and in the live shell, and the content stays in the front region and shows there (#931).

### Numbering and float consequences

Because interstitial content is inside the preceding part, it **numbers within that part**: a figure
in an interlude between chapters 3 and 4 is chapter 3's figure (`figure 3.N`), its notes are chapter
3's notes, and cross-references to it carry chapter 3's prefix. This is the LaTeX-consistent
behavior (`\input` between `\chapter` commands contributes to the preceding chapter) — named here
explicitly so nobody later reads it as a numbering bug.

A part (`<part>`, #684) holds the chapters after it, and takes no chapter number. So content between a part's tag
and its first chapter is the part's own text: a figure there counts on with the chapter before the part
(`figure 1.N` after chapter 1, with no chapter number before the first chapter), as in LaTeX's book class; its notes
are the part's own, listed at the end of its own text, before its first chapter, and each chapter it holds lists its
own (`book-regions.js`, "A book part as a unit"). A part
written in its own file, `<part src=part-one.emd />`, holds the chapters written in that file and those the master
names after it, until the next part or the back matter: the file is spliced first, and the structure follows from
the order of the tags (`interpreter.md`, "A part holds the chapters after it").

### Provenance

Implementations **should retain per-node origin (source file and line) through assembly**, so
diagnostics, cycle reports, and future tooling can name where content came from after the seams have
dissolved — the #412 principle ("as much provenance as possible should be kept, recorded, and
carried forward") applied to transclusion.

### Scope note: websites

For a website, substitution operates **within each nav entry**: an `<item src>`'s page content is
the spliced child followed by any interstitial master content up to the next entry, and an inline
`<item | Title>` is simply the zero-length-splice case of the same rule. Inline items build and
render today (the earlier builder crash on them is fixed — #417); the **interstitial** master
content after an `<item src>` joins the item's page on both surfaces (the website structurer
captures it as the entry's body; each surface splices it as the page's trailing content — #404).
For an **article** page the interstitial is trailing content of the one page tree; for a **book**
page it splices into the book's **last chapter** — the deepest-open-container, as if typed at the
end of that chapter (#433), so an interstitial figure numbers in that chapter's scope and its ids
are owned by that chapter's page (a cross-page `<xref>` into it resolves and routes there; the
routing invariant holds). Both surfaces — static and live — apply the identical splice. The *site*
remains a composition of native page-documents — pages are not spliced into one another, and
`notes/specs/website.md`'s composition model (number natively, merge registries, never flatten) is
unchanged by this section. Substitution defines what content a page *contains*; composition defines
how pages *relate*.

## Notes and endnotes

Notes auto-collect; the collection is generated, not authored (#129). `<endnotes>` is the author's *placement* marker for the collected block, exactly parallel to `<bibliography>` — put it where the notes should render. Absent the marker, the collection lands at its default position: in a **book**, at the end of each chapter (per-chapter); in an **article**, in back-matter. An `<endnotes>` authored **inside a chapter** renders **that chapter's** collected notes there (the notes twin of per-chapter `split_bib`); a document-level `<endnotes>` relocates the collected block to the marker. The two may coexist, and note numbering stays project-wide regardless of placement. `<endnotes>` moves only the *end* collection's rendered block — the per-note mode (`end` / `foot` / `side`) and the `note-position` config (footnote-vs-endnote and location, following Quarto's `reference-location`) are separate and unchanged. The marker is the same in every file and every command: one written in the main file of a build, the master's own or a one-file book's, passes through assembly where it stands, as one in a chapter's file does, and is placed after the chapters are formed, by the same rule as in `enscribe render`. So in a book written in one file, an `<endnotes>` after `<chapter | Notes>` is that chapter's: with `note-scope=document` it gathers the book's notes there, and with the book's default, `chapter`, the Notes chapter's own (#998). Before, assembly put a page warning saying the marker was "deferred" in its place, though placing it needs nothing of assembly.

### Website structure

A website's structure is a single navigation tree. The master declares a `<nav>` containing `<item>`
elements; that one tree is both the site's **page set** and its **menu structure** (as in Quarto, where one
declaration drives the navbar and the sidebar). There is no separate `<page>` element — a nav entry *is* a
page.

The two structural tags are `<item>` (a page) and `<nav-group>` (a grouping):

- **An external page** — `<item src="about.emd" | About>`. `src` names the page's child `.emd`; the pipe
  gives the menu label and overrides the child's own title, exactly as `<section src | Title>` does in an
  article. A page is a part of the website, so a `src` that is a web address is not read (§Path
  resolution, "A part is a file of the project"): the website's step that reads the menu
  (`website-structuring.js`) marks the page with the rule's sentence, and every build shows the
  failed-page view at its address with that sentence, as for a page whose file it could not read.
- **An inline page** — `<item | Welcome>` followed by body content, authored in the master instead of a
  child file. Same inline form as `<section | Title>` + body: an open marker, peer-closed by the next entry.
  (So a website, like an article, mixes inline and referenced content freely.)
- **A group** — `<nav-group title="Resources"> … </nav-group>` containing `<item>`s and other
  `<nav-group>`s, with no `src` or body of its own. A group is a **long-form container** — no pipe: by the
  three-form grammar (DESIGN.md §"Tag forms"), a tag with neither `|` nor `/` is a long-form opener that
  pairs with its close tag. Its `title` is the display label — the same attribute a page's title is sourced
  into when no pipe override is given. A group at the top of the menu is a dropdown in the top bar; one inside a
  group is a heading in that group's list (below); each is an expandable node in the sidebar. Keeping the group its own tag — rather than an `<item>` with children — means `<item>` is
  unambiguously a page and `<nav-group>` unambiguously a grouping.

```
<nav>
<item src="home.emd" | Home>
<item src="about.emd" | About>
<nav-group title="Resources">
<item src="resources/tutorials.emd" | Tutorials>
<item src="resources/documentation.emd" | Documentation>
</nav-group>
<item src="contact.emd" | Contact>
</nav>
```

Entries sit **flush-left** — indentation is not used for structure, and content indented four-plus spaces
parses as a markdown code block (the same constraint `<list>` has). The `<nav-group>` close tag, not
indentation, bounds the group.

The nav tree feeds **both** navigation surfaces: its top level becomes the top bar (a website's primary nav), and
the tree as a whole feeds the left **sidebar**. The sidebar is an opt-in second surface — **off by default** (the
top bar suffices for a small site); a master turns it on with `<config +sidebar>`, and the layout reflows to give the
content the freed column when it is off. In a window 56.25em wide and up the sidebar stands at the window's left
edge, a 14rem column with a 2rem gap beside it, and the page has the rest of the window as its room
(`page-columns.md`, "When a page becomes one column"): the frame that holds them has no width of its own, so a page
stands in the middle of that room, as wide as its own settings make it (reply 80; before, the frame was at most
84rem wide, and a book's text stayed at 496 pixels in any wider window). The site's footer stands in the same room,
below the page (the footer's line, below). Below 56.25em the sidebar stands above the page.

**A group inside a group** (#1108). A group may hold groups, at any depth. The sidebar and a group's list in the bar
draw one reading of the menu's tree (`navToListEntries`, `website-nav-asset.js`). In it a page is a link, with the words
a menu entry has, and a group is a label, its given title, over its entries. So the two show the same entries, in the
same order, with the same words. The sidebar nests each group's entries under its name. A group's list in the bar shows
a group inside it as a heading, with its entries under it, one step in for each level. A group with no `title=` has no
heading there, as it has no name in the sidebar. At the top of the bar a group's name is never empty, since a reader
opens its list by it: there a group with no title is "Untitled" (title.md, "Names where they are needed"). Before, the
bar kept only a group's pages, so a group inside it and its pages were missing from the bar, with no word, while the
sidebar showed them. Quarto's bar refuses a menu inside a menu: its render stops with "this menu does not support
sub-menus". It sorts a menu's items under headings instead, an item with words and no link (`dropdown-header`).
Enscribe's bar draws an inner group as such a heading.

Structuring and rendering reuse existing machinery **at the right layers** — this is **not** parser-level
list reuse. The **parser** handles the forms directly: a `<nav-group>` (no pipe) is a long-form container
whose children nest by the ordinary close-tag grammar, and a pipe-form `<item | Title>` is a peer-closed
leaf (its inline body, if any, runs to the next entry — the `<section | Title>` model). The **website
structurer** walks the nav tree and gathers each group's members (peer-close for the leaf items, the close
tag for the group), building a nav model on `file.data` — analogous to section-nesting, not list parsing.
The **renderer** reuses the document-class-agnostic #226 list builder (`buildList` / `buildContentsListing`)
to emit the sidebar and top bar from that model. The `src` / pipe-title affordance is the same one every
structural element carries (`<section src>`, `<chapter src>`).

Site chrome is minimal and mostly metadata:

- The top-bar **brand name** is `<meta>`'s `title`; the **icon** is `<meta>`'s `icon`. There are no
  in-header `<title>`/`<icon>` tags — the redundant chrome of the original sketch is dropped. The brand
  is the `<meta>` made visible, so the `<meta>`'s classes go on it, in the static build and the live
  site alike: `<meta type=website icon=assets/mark.svg .logo>` marks the icon as a one-colour mark,
  drawn light on a dark page, with the same marking as a picture on a page (`render-quality.md`,
  `RQ-FRM-S8`; #829). One way to say "this is a one-colour mark".
- `<footer src="footer.emd" />` is the **site-wide** footer, declared once in the master (like the nav, it is not
  per-page). It is an authoring directive (`shorthand-syntax.md`, "Authoring directives"), so written without its
  slash, `<footer src="footer.emd">`, it is the same footer. Every page of the built site and of the live copy shows it, below the page and in the page's room
  (#1052): beside a sidebar it stands in the room the sidebar leaves, as the page does, at most 84rem wide in its
  middle (`.enscribe-site-footer`); where the sidebar stands above the page, in a narrower window, and on a site
  with no sidebar, the room is the window. So the frame holds the footer with the content: in the sidebar's frame it
  is the content's column's second row, and the sidebar spans both rows; the first row is the page's height, so
  beside a sidebar taller than the page the footer still follows the page, with its own margin. It is the site's
  content, not a document: the blocks of the footer's file, inside `<footer class="enscribe-site-footer">`, with no
  page around them, so no layout, no `<main>` (a page has one, the one that holds its text, `page-columns.md`) and
  none of the head's assets (the page's head has them). One function makes the footer for the built site, the live
  copy and a one-file copy of a page (`makeFooter`, `master-document/site-footer.js`; `design-one-site-maker-1.md`,
  step 1): it asks whether the main file's footer is a file of the site, reads it by the one reading, renders it with
  its links written as the shell writes an address, keeps its blocks, and says what it holds of a page, each asked of
  the footer's own trees (`footerOf`; `design-page-from-its-own-tree-1.md`, step 5): the blocks are the written
  tree's article's, written, and what belongs to a page is asked of the tree its run numbered, where each part
  stands. Each shell gives it
  only what is its own: how it reads a file (the disk, a fetch, the files a copy carries), how it writes a link from
  where the footer stands, and where a message goes. One function composes the frame both shells draw, the bar, the
  sidebar, the content and the footer (`composeWebsiteShell`, `website-nav-asset.js`). The live build copies the
  footer's file into the live folder, as it copies the pages.
  - **What a footer holds:** what a page's words hold: text, links to web addresses, links to pages by their
    names (`<a about | who we are>`), links to files, pictures, cross-references, emphasis, inline code and
    math, each written from every page (#1062). On the built site the footer is rendered for each page's place,
    as the page is, once for each depth a page stands at (its HTML depends on nothing else), with what a page's
    run has of the site: a link to a page is written from that page (the page-link resolver a page has), a
    cross-reference to a place on a page leads to that page, and its warnings are said once, under the
    footer's name; the footer's other names are read
    in the footer's own folder and written from the page's place (`here`, beside `top`, in the page's place;
    `lib/page-addresses.js`), so a picture the footer shows is copied once, to its name in the footer's folder in
    the built site, and a file it links to is not copied, as a page's is not (`delivery-modes.md`, "The files a
    static page shows travel beside it"): its link leads to the file's name there, where the author puts the
    file. The footer's folder is the one its main file names (`footerFolderOf`), on both shells. In the live copy,
    where every page
    stands at the site's top, the footer is rendered once, with the site's links, and the live folder holds the
    files it reads, shows and links to, and makes a picture in PDF it shows, where the live page asks for them,
    as it holds a page's. What belongs to
    a page and not to the site is shown as the footer's file renders alone, on both shells, and the run says so
    in one line: a heading (a section, at any of its three levels), a note, or a figure, table, equation or statement with an address
    (what the numbering counts, `NUMBERED_TAGNAMES`, whatever its address: `#logo` as `#fig:logo`) keeps the
    address the footer gives it, which a page can give its own too (the footer's first note is `note-1`, as a page's
    is), and a heading enters no page's contents list; a diagram is drawn only on a page that draws one of its
    kind. Before, patterns over the footer's HTML found these, and missed a figure or a formula whose address has no
    prefix (`#logo`, `#energy`) and a heading below the first level (`##`, `###`). The footer's file is read in its own folder, as a page's files are. Its page warning shows where the file is
    not read:
    - where the main file names it by a web address: the footer is a part of the site, and a part is not read
      from the web ("A part is a file of the project"; the one answer, `webAddressAnswer('part')`, and the rule's
      own sentence, `PART_NOT_READ`);
    - where its file stands outside the site's folder (`../footer.emd`): a website reads its files from its own
      folder, its footer as its pages (Ariel, 31 December, approving `design-one-site-maker-1.md`);
    - where the file is not there, or cannot be read, or fails to render.

    Each is said in one sentence, the same on every surface, `<footer src="…">: <why> — every page shows the
    footer's marker` (`footerNotShown`), by whoever speaks of it (`delivery-modes.md`, "Diagnostics"): on the
    site's record on the built site and the live copy, on the build's own record in the live folder's build, and
    in a one-file copy on the copy's. The built site, the live copy and the live folder's build all ask the same
    answer (`notAFooterFile`). A file that renders no article (a book, say) gives an empty footer, with a
    warning.
- The **top bar** stays at the top of the window while the page scrolls in a wide window, 56.25em and up (900 px at
  the browser's default text size), where a page's lists may stand beside it too (from the page's own switch,
  `page-columns.md`); so what stands below it asks how tall it is (#782), and the page says so
  once: `--enscribe-site-nav-height` on the page's root (`:root:has(.enscribe-site)`). The bar is measured,
  whatever its name, its menu and its corner make of it, and its height is written there; before that, and where
  scripts do not run, the website's stylesheet (`page-parts/website-nav.css`) gives the height of a bar of one row, the one
  place a value is written. An article's contents sidebar and the boxes of a book's lists stick below it, and a heading opened by its address
  (from a contents list, a `#` link or another page) stands below it with a little room, because the page, the
  element that scrolls, keeps that much clear at its top (`scroll-padding-top`). The bar can grow after the page
  went to a heading's address: its corner's controls appear once the page's editor is ready, a font arrives. Then
  the element the address names, if it now stands under the bar, is brought below it again. In a wide window the bar
  takes as many rows as its name, menu and corner need; in a narrow one it folds (below). The measuring is one function, `bindBarHeight`
  in `website-nav-asset.js`, delivered as the dropdown's dismissal is: the live site calls it once its chrome
  stands, and a static page runs it as an inline script (`BAR_HEIGHT_JS`). In a narrower window, below 56.25em, the
  bar does not stay in place: it scrolls away with the page (ruled 2026-12-18, #782), so nothing covers a heading
  opened by its address, which stands at the top of the window, and the page has the whole screen; a reader
  scrolls to the top for the menu. Nothing reads the height there.
- **What a reader has opened changes no colour of the chrome (#769).** The brand, the bar's links, a menu's items
  and the sidebar keep their colours after the reader has opened their pages; a page's own colour in them is the one
  the reader is on (`aria-current`). The visited colour (`--enscribe-link-visited`) is for a link in the text. So the
  general rule for a visited link (`default.css`) is `:visited` alone: it weighs as much as a rule with one class, and
  stands before every rule that colours a link, so any link with a colour of its own keeps it once visited, in the
  chrome and in a page alike (a book's chapter arrows, a note's way back to its mark). A pointer over a visited link
  shows the hover colour, as over any link. It is not written `a:where(:visited)`, which Safari never matches.
- **The bar folds in a narrow window (#1065).** Below 56.25em the bar is one row: a menu button, the site's name and
  its corner (the gear, the repository's mark and, in the editor, its controls). The name takes the room the button
  and the corner leave, its words wrapping, so the three keep one row with a long name. The button is the usual sign
  of a menu, three lines, and stands left of the name, as Quarto's does (Ariel, 26 December: "Middle one with
  hamburger menu. People are used to that.").
  - **One bar, shown two ways.** The folded bar is the same bar: the same header, the same `<nav>` with the same
    pages and the same groups in the same order, the same corner with the same gear. The wide bar does not show the
    button, and the folded bar does not show the `<nav>` until the button is pressed. Nothing is written twice.
  - **The menu.** Pressing the button shows the bar's pages and groups in a column under the bar, across its width,
    in the page's flow, so the page moves down. Pressing it again folds them, and so does Escape, one layer at a time:
    an open group's list closes first, and the corner's settings panel or note; then the menu folds, and the focus
    goes back to the button if it was in the menu. Going to another page folds the menu: a built page that changes
    is a new page, and the live copy, where the page changes without a new page loading, folds it on every page
    change (from the menu, the site's name, the sidebar, a link in the page, Back). The button says whether the menu
    is open (`aria-expanded`), and names it ("Menu"). A printed page does not fold the bar.
  - **Where scripts do not run, the bar does not fold.** The bar's script (`bindWebsiteDropdowns`) marks the page as
    one whose bar folds, and the stylesheet folds only such a page's bar; a built page carries the mark in a script
    just after the bar, so it is drawn folded from its first paint. Without scripts, the bar wraps onto as many rows
    as its items need, as it did before, so no reader is left without the menu.
  - **What other projects do** (`question-phone-bar-1.md`): Quarto, Docusaurus and Material for MkDocs all fold
    their bar behind a three-line button on a phone. Quarto shows its items in a column under the bar, where a
    group's list opens in place; Docusaurus and Material slide a panel in from the side. Enscribe follows Quarto.
- **A group's menu.** A group (`<nav-group>`) stands in the top bar as its name, and its entries are a list
  below it: its pages, and each group inside it as a heading over its own entries ("A group inside a group").
  The list is a native disclosure (`<details>`, its name the `<summary>`). The list opens by a click or a tap on
  the name, and by Enter or Space while the name has the keyboard's focus. A click elsewhere closes it, and so does
  Escape, which gives the focus back to the name. One list is open at a time.
  - **Where the list stands.** In a window 56.25em wide and up it hangs from the group's name, as wide as its
    longest title and at least 12rem. In a narrower window the bar folds, and the list opens in place in the menu's
    column, under the group's name, across the column's width, pushing the items below it down, as in Quarto's
    folded bar (Bootstrap's `_navbar.scss`, which Quarto ships: `.navbar-nav .dropdown-menu { position: static; }`
    until the bar is wide). Its titles wrap, a word too long for a line breaking where it must, so it stays inside a
    phone's window at any text size the browser gives. Where the bar does not fold (scripts do not run), the list
    stands just under the bar, across the bar's width within its padding, over the page, its titles wrapping as
    well, wherever the group stands in the bar (#1058).
  - **On hover.** In a window 56.25em wide and up, when a mouse pointer comes onto a group, its list opens, as a
    click would open it: the `<details>` is open, so the page's own state says so and everything above holds for it.
    When the pointer leaves the menu, the list closes after a short wait (300 ms), so that a pointer that leaves for
    a moment, moving down or across to the list, finds it still there. The W3C's tutorial on fly-out menus asks for
    such a wait (its example waits a second); a short one keeps the list from lingering over the page. The list
    stands a little below the name, and a strip fills the gap, so the pointer can move down without leaving. In a
    narrower window a pointer does not open a list; a click does, as a tap does on a phone: there a group stands in
    the folded menu's column, and where the bar does not fold its list stands under the whole bar, away from the
    name, so that the way down to it would cross the bar's padding and perhaps another group's name, which would
    open that group's list in the same place without the reader seeing the change. Quarto's lists open on a click at any width: Bootstrap's dropdowns are "toggled by
    clicking, not by hovering" (its page on dropdowns, https://getbootstrap.com/docs/5.3/components/dropdowns/).
  - A click on the name of a list the hover opened keeps it open, and the pointer leaving no longer closes it.
    Escape closes it while the pointer is still on it, and the pointer opens it again only after leaving and
    coming back. Escape gives the focus back to the name only if the focus was in the list, so a reader typing
    elsewhere, with the pointer resting on a name, keeps their place. Enter or Space on the name toggles the list
    as before.
  - Only a mouse opens a list on hover: a finger or a pen does not (the pointer events' `pointerType`). A tap opens
    a list as a click does, also on a laptop with a touch screen. Tab does not open a list, so a keyboard reader
    moves past a closed group to the next item.
  - A page that stands in the bar by itself, not in a group, is a link, as before.
  - The rules are the bar's one script, `bindWebsiteDropdowns` (`website-nav-asset.js`), which a static page runs as
    an inline script and the live website calls, and the website's stylesheet (`page-parts/website-nav.css`): the groups, and
    the folded bar's menu button.
    Where scripts do not run, the list opens on a click only, as the native disclosure does.

A page's content — inline body or referenced `.emd` — is an ordinary document body, the same vocabulary an
article uses, and it **numbers as one**: each page numbers as a standalone article — top-level sections
restart at 1 per page (no chapter prefix), float counters reset per page, and the page itself carries no
number (its title is a title, not a numbered chapter). Cross-page `<xref>`s still resolve globally with the
target's per-page label — numbering is per page, but the cross-reference registry spans the whole site.

**Composition is independent of rendering.** The master *assembles* the pages (inline or external) into the
site; *how* the site is then rendered — static, the live shell, or (future) `enscribe serve` — is the
render/serve matrix, not the structure. The first build targets the existing live render (already
type-agnostic over article/book); the static per-page projection and `enscribe serve` follow later.

## `<data>` — the shared registry

`<data>` is a keyed registry of libraries and assets. Everything in it has an id; the body references by id, never by path.

```
<data>
   <library src="references.bib" />
   <fig #fig:scatter png>{base64}</fig>
</data>
```

An asset may be embedded or external — `<fig #fig:scatter png>{base64}</fig>` or `<fig #fig:scatter src="data/scatter.png" />` — and the body pulls it in the same way either way: `<fig src="@fig:scatter" />`. Embedded-vs-external is only about where the bytes live. Assets are **declared** with the `#` id sigil (as everywhere in shorthand) and **referenced** by setting `src` to that id behind the `@` sigil: a `src` whose value begins with `@` resolves from the local `<data>` store — rewritten to a `data:` URI for an embedded asset, or to the asset's external path, before the HTML projection. `@` is the one universal id-reference sigil: the same form names a source in a citation (`@key`) and a target in a cross-reference (`<xref @id>`). `<library>` is the citation half of the same idea: load sources into a registry, reference by `@key`.

## Citations and bibliographies

All `<library>` sources — the master's and any per-chapter ones — merge into a **single citation registry**, so any chapter can cite any reference and cross-references resolve project-wide.

Bibliography *display* names its works, not its place (interpreter.md §3.12, "What a list holds"; design-list-scope-1.md, accepted in reply 39-100): a `<bibliography>` holds every work the book cites wherever it is written, a chapter's own file included, and one that names a place holds the works cited there, drawn from the merged registry: `<bibliography references-from=@ch:one />` lists what the chapter with the id `ch:one` cites (bookdown's `split_bib`, by name). A chapter kept in its own file is named by the id on its tag in the main file, `<chapter #ch:one src=one.emd />`. A work that is in a library and cited nowhere is listed only by a list that asks for every work (`references-from=library`).

A reference cited in more than one chapter appears in **each** list that names one of those chapters, numbered in each from 1, as each list numbers its place's works — listed wherever it is cited, from the one registry (not duplicated as a registry entry). Where a list stands decides where it shows, never what it lists: a `<bibliography>` in any file the master names, by any route (a chapter or section tag, an `<include>`) and at any depth, stands where that file is spliced, exactly as if typed there, and a list the main file writes after a chapter file stands at the end of that chapter, as the main file's other words there do (interpreter.md, "Book placement"). So a list typed after the last chapter and the same list included there are one list. A titled list at the book's own level is a part of its own. The JATS/BITS export carries one document-wide `<ref-list>`: the first list of every work cited, or, where none is written, the works the run keeps for it (`worksInNoList`); a list narrowed to a chapter is an HTML *display* concern, not in it (per-chapter export is a later refinement).

When the same `@key` is defined in more than one merged source, the first definition stands and a run warning says so, with no page warning — the same policy as a within-file duplicate, now spanning files. The citation style is the master's: a child's `<config>` is document-wide apparatus that only the master declares, so one `citation-style` governs the whole registry. A per-chapter `<library src>` is resolved relative to the chapter file that declares it (not the master), so a chapter in a subdirectory loads its own `.bib` correctly.

## Cross-references and links

Two deliberately distinct mechanisms:

- **Cross-references are page-implicit.** `<xref @fig:elephant>` resolves to wherever the target lives across the project, with project numbering ("Figure 3.2") — matching enscribe's existing colon-id resolution and Quarto's `@`-reference behavior. The author never names the page, so references survive a page being renamed or moved. This requires ids to be unique project-wide. *(Realized by both book surfaces from one ownership model: the cross-reference registry records which chapter owns each anchor, and a cross-chapter cross-reference is written on the chapter's tree as its owner's address and the anchor — `owner-chapter-page#anchor` on a built page, the route `?chapter=<stem>#anchor` in the live book (`bookChapterOf`; design-page-from-its-own-tree-1.md, step 4). The author still names only the target, never the page. The live book's router also takes a bare `#anchor` to its owning chapter through the same registry.)*
- **A link to a place is page-implicit too** (`spec-internal-links.md`, "A link to a place"; reply 16 to session 41). In a book cut into pages, `<a href=#place>` to a place in another chapter goes to that chapter's page, as a cross-reference does: the book's harvest learns every chapter's places (ids, heading addresses, and the entries of its lists), not only the targets a cross-reference can name. Built as one page, every place is on the page. A place no chapter holds warns once.
- **Raw links are page-explicit.** The `#/page-title/anchor` form is the escape hatch for arbitrary links, parallel to Quarto's `[text](page#anchor)`. *(Not yet implemented.)*

## `<config>`

Whitespace-separated keyword arguments; never renders. Holds the document's settings, such as `theme`, `toc-location`, `number-sections` and `note-position`. Each setting, its values and its default are listed once, in the generated `<config>` options reference (`config-options-doc.js`, shown in the Authoring Guide).

**Whose settings they are** (Ariel, 31 December 2026, 16:26 to 16:35). A document's settings are its main file's:
- A book is one document, and an article is one. A `<config>` holds for the whole document, wherever it stands
  between the main file's parts (under a chapter's heading too, and at the file's end). Inside a tag (`<meta>`, an aside, a quotation, a
  `<section>` written as a tag) a `<config>` has no meaning: the vocabulary places it at the top of a file, and the
  reading shows it as typed, with a run warning, and reads none of its settings (session 41's reader states; the
  project manager's ruling of reply 39-116: "a `<config>` inside `<meta>` is not a place for settings").
- A file the main file brings in holds no settings: a part's own file (a file `<chapter src>`, `<appendix src>`,
  `<section src>` or another part names), and a file an `<include>` brings in, in the main file or in a part's own
  file (Ariel, 1 January 2027: "I1. Agree no. An include should not override a master document."; reply 96 to session 41). A `<config>` there has no meaning, and the rule for a tag with no meaning where it stands applies, in
  Ariel's words: "if this tag is nonsensical here, then we just read it as plain text", and "Tags are printed in
  plain text possibly with a warning." Assembly shows it as typed where it stands (a paragraph of its characters, a
  text marked as the reader marks a tag it shows as typed, `assemble.js`), and the run warning
  `assembly:config-in-a-part` says at its line that settings go in the main file. None of its settings is read.
- One `<config>` in a file, and the first setting stands (Ariel, 31 December 2026, 16:35: "Where only one is allowed,
  the first one stands. A later one is not used, and the author is told." — "Yes. That's the new rule."; the list of
  tags allowed once, 21:15, "YEs"). For the author, in one sentence: **a file holds one `<config>`, and a setting keeps
  the first value it is given.** So a second `<config>` in a file is shown as typed, and none of its settings is used,
  with the reader's run warning (`shorthand-syntax.md`, "What each place reads"; `shape-tokens.md`, "How many a place
  holds"); a page written in a website's menu is a place of its own, and holds its own. A setting written twice in
  one `<config>` keeps the first, and the gate says so (`shorthand-syntax.md`, "Attribute forms"). A file brought in
  holds no `<config>` (above), so in a document one `<config>` holds its settings. A page of a website can meet two:
  its own file's, and one in the menu's text after its item, which joins the page (`website.md`, "One reading of a
  page"). There a setting the second gives again is not used, and the run warning `config:set-twice` says so at its
  tag, naming the setting and the value that stands. A value that is no setting (a word the setting does not take, a retired word) sets nothing, and unsets
  nothing.
- The nearer place still wins across places: a tag's own setting over its document's (a note's `position`,
  `numbered`); a page of a website over the website's main file. The command line comes before them all.

**One order, the command line first** (reply 39-126). Ariel, 1 January 2027, 09:34, asked whether a tag's own setting
should win over the command line: "I think the opposite. I actually use that all the time with quarto. It's a quick way
to experiment with settings or do something once without changing the file. Simples example: The output type is docx,
but I run `quarto render` with `--to pdf` to generate a PDF." So a setting is looked for in this order, and the first
place that gives it decides:
1. the command line (or a program's `settings`), for that one build;
2. the tag's own setting: a note's `position`, an element's `+numbered` or `-numbered`, a table's `+parse-text` or
   `-parse-text`; then, in a minipage's contents, the minipage's own numbering settings (`minipage.md`, "What a
   minipage takes on its tag");
3. the document's `<config>`;
4. on a page of a website, the website's main file.

For the author, in one sentence: **a setting given on the command line holds for everything in that build, what a tag
says of itself included.** `--note-position=margin` puts a `<note position=foot | …>` in the margin for that build, and
`--number-figures=false` leaves a `<fig +numbered | …>`, and the figures of a `<minipage +number-figures | …>`, without a
number. A section's `-numbered` is not a value of `number-sections`: `+numbered` does not number a section in a
document that numbers none. It takes the section out of the numbers, whatever numbers the others, so the command line
does not put it back (`toc-and-numbering.md`).

**A website's settings reach its pages** (reply 39-114: "Each page of a website is its own document, and the
website's main file reaches its pages."). A page of a website has its own settings, and, for every setting it does not
set, the website's main file's. `<config +number-sections />` in the main file numbers the sections of every page
that does not say `-number-sections`. This holds for every setting, `strict-mode` and `quiet` included, in both passes
of the site's build, on the built site and the live one, in the editor on a built page and in a one-file copy of a
page. Every reading of a page is given the main file's settings (`ENSCRIBE_SITE_SETTINGS`): its runs (through
`siteLinks` in `master-document/cross-page-links.js`, and in the first pass through the page's reading), a book's
rebuild in the live editor, the editor's colours, and the list of files the live folder and a one-file copy hold
(`build-live.js` `documentFiles`).

A file that a setting names is looked for from the folder of the file the setting is written in, as every name is
(reply 39-119): `<config citation-style=house.csl />` in the website's main file names the `house.csl` beside the main
file, on every page, whatever folder the page's own file stands in. The one reader says where a value came from
(`settingFrom`, beside `settingAt`), and the one reader of a named file reads it from there (`readNamedFile`, its
`from`). A website's main file stands at the project's top, so a name it gives is read as a name from `/`
(`/house.csl`; `joinPath`), which every reader of a name from `/` follows: a page's run, the live folder's list of
files and a one-file copy. A page's own setting names a file from the page's folder. A name given on the command line
(`--citation-style=styles/house.csl`) is written at the terminal, so it is looked for from the folder the command runs
in, as a shell reads any path (reply 39-125); a program's `settings` name a file from the program's own folder so too.
The reader writes it as a name from the project's top (`nameFromTheFolder`, `lib/file-at.js`), as it writes a website's
main file's, so every later reader and the run's record see one name.

Four settings hold for the whole website and for no smaller part: `sidebar`, `repo`, `editable` and `theme-variant`
(their entries in the list of settings say so, `sitewide`). A page of a website that sets one is told, by the run
warning `config:website-setting` at its tag, that the website's main file sets it; the page's value is not used.
(Off a website, a document's own `theme-variant` holds, as before.)

**Before the ruling** (31 December 2026, 16:26 to 16:35): the question was whether a `<config>` under a chapter's
heading should hold for that chapter alone, as one in the chapter's own file might. Ariel: "Do we want/need to support
differently-configured book chapters at this time? I can see a use case--where a book is a compilation. But at this
time?" It is not needed now; the fault the design review found was the silence, which the run warning ends.

**The command line's settings** (reply 39-112, S2 and S3: "S2: Yes", "Yes to the command line options."; reply
39-119). Every document setting can be given for one build on the command line as `--name=value`, with the same name,
values and meaning as in `<config>`: `enscribe render paper.emd --number-sections=true --theme=tufte`.
- It wins over everything the files say: a tag's own setting, a page's own, a book's main file's, a website's main
  file's ("One order, the command line first", above).
- Its value is checked as a file's is; a word the setting does not take is said, and not used.
- A setting's name with no `=` (`--number-sections`) is said, and not used, as a bare name in a `<config>` is; so is
  `--theme tufte`, written with a space. The word after the name is taken with it, and not read as a file, only when it
  is a word the setting takes (`tufte` for `--theme`; `true` or `false` for a switch).
- A setting given twice (`--theme=tufte --theme=modern`): the first stands, and the second is said and not used, as in a
  `<config>`.
- A program gives the same settings as the pipeline's option `settings`, by the same names
  (`buildEnscribePipeline({ settings: { theme: 'tufte' } })`); the options `theme`, `notePosition` and `strictMode` are
  gone.
- `--toc` and `--chapter-nav` are the settings of those names (`toc`, the contents listing; `chapter-nav`, a book's
  chapter list). Before, they were options of their own: `--toc` asked for a one-file book's lists or an article's
  list beside its text, and `--chapter-nav` for one chapter at a time. A book built as one file shows its lists by
  its settings (`book-navigation.md`, "A book built as one file"), and `--toc=auto` is no value of `toc`. A bare
  `--chapter-nav`, and `--no-chapter-nav`, are said, with the setting that does what they did,
  `--one-chapter-at-a-time` (replies 39-120, 39-122).
- *Not yet:* `--quiet` shares a setting's name and means something else (the terminal hushed) until a ruling. And the command's settings do not reach a live folder, a page built as one file or a one-file copy of a
  website's page, whose pages are read again in the browser without them: the build says so. Nor do they reach the
  editor of a built page, which draws the page again from its source without them (`editBuiltPage`, `browser.js`), nor
  any command but `render` and `build` (`lift`, `lower`, `export`, `import`), which says it does not use them.

One function answers every reader of a setting: `settingAt` (`packages/enscribe/src/interpreter/lib/config-helpers.js`),
and `readSettingBool` for a switch. It asks, in the one order above, the run's settings (the command line's or a
program's, `ENSCRIBE_RUN_SETTINGS`), the tag's own, the document's own, or in a minipage's contents the box's (its tag's
own over its document's, `ENSCRIBE_BOX_SETTINGS`; `minipage.md`, "What a minipage takes on its tag"), then, on a page of
a website, the website's main file's. The reader of a tag gives the tag's own settings, by the settings' names, since
only it knows which of the tag's words is which setting: a note's `position` is its own `note-position` (`margin`, or
`bottom` for `end` and `foot`; the note step, `note-placement.js`), an element's `numbered` its own `number-<kind>`, and
a table's `parse-text` its own `parse-data-tables` (`readBoolKwarg`, `lib/bool-kwarg.js`). No reader inside a run
decides on its own where a setting comes from: a page's look (its theme and text width, in its head:
`documentTokensCss`, `lib/document-tokens.js`), its `wide` and where its notes stand are read through it too. One reader reads the parse tree itself, by necessity: `strict-mode` chooses how the source is read,
so `detectStrictMode` (`lib/strict-mode.js`) reads it before the run, by the same order: the run's mode, else the
document's own (the first mode stands), else on a page of a website the main file's (`resolveAssemblyStrict`, the
page's one reading). A minipage's words are read in its document's mode: `resolveAssemblyStrict`, given that mode, reads
them, as it reads a part of a book. The settings gear writes into the `<config>` whose setting stands (`settings.md`, "How it
applies").

## Outputs

Output targets are type-dependent:

- article, book → HTML render + JATS (article) / BITS (book) export.
- a chapter kept as its own file says no kind: built alone, it is an article (`meta.md`).
- website → HTML render only; no JATS/BITS (a site isn't a scholarly document).

Every output reads the document by one route: the export assembles a master's children exactly as
the render does (`runArticleFile`, `packages/cli/src/render-document.js`), so a multi-file book or
article exports with its children's titles and text (#576).

## The assembler

One project-wide pass resolves everything that spans files: it loads `src` children, merges libraries into the single registry, resolves citations and cross-references, computes numbering (chapters, figures, notes), places the toc/endnotes/bibliography markers, applies theme/layout, and — for websites — assembles the nav into pages. Citations, cross-references, and numbering are one problem: a single global registry resolved at assembly time. The splice semantics the loading step obeys are §Transclusion's (substitution before structure): children are spliced as text at their call sites, and every later stage operates on the assembled text with no knowledge of the seams.

The assembler is the multi-file/project system (#72) plus a build model. Its design is led by Claude Code and Claude-Chat with you in the loop on the calls, and it builds in slices, not one pass. The docs site is the worked example for the website assembler (a sidebar-style site).

## Open — to decide during the build

- Per-type assembler contracts (the bulk of the work; slice by slice).
- Website: a distinct home/landing body (a hero/feature layout beyond a plain page) and blog-style auto-listings — content beyond the nav-declared pages. (The core page model — nav items as inline/external pages — is settled.)
- Embedded-asset format coverage in `<data>` (png shown; others to follow).

### Website assembly

A website is assembled by **composition over one merged site cross-reference registry** — *not* by
flattening its pages into a single page-scope tree. Each page (an external `<item src>`, read from the nav
model) is numbered and rendered in its **own native scope** — an article as an article, a book as a book —
and every page's anchors merge into one site registry that each page renders over via a read-through, so
books keep book numbering and a cross-page `<xref>` resolves to its target's **native** number (a book figure
stays `2.1`, not a flattened `figure 1`) and links to the page that owns it, in every direction. The first
cut renders external `<item src>` pages (the docs-site dogfood is entirely external); inline-page rendering
(`<item | Title>` + body) is a fast-follow.

The full website model — the two-phase number-then-render, the merged registry and read-through, page
identity (slugs), the static/live URL schemes and the parity contract, and the always-render invariants — is
specified in **`notes/specs/website.md`**, its home; it is not duplicated here.