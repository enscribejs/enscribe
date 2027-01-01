# Changelog

What each version of `@enscribejs/cli`, `@enscribejs/enscribe` and `@enscribejs/ehtml` changes for
someone who installs it. A change that such a person would notice adds its line under "Unreleased", in the
same branch as the change, in the part for what the author was doing (writing a book, a website, tables,
citations and references, settings, and the rest): what the author does or sees now, and what it was in the
last version. A change after which a document written for the last version gives another page, another address
or file name, or a new warning, or after which a script that calls the package must change, adds a row to the
table "What breaks" too, with the old spelling and the new one side by side. At a release, the person who
publishes reads that section, corrects it, and gives it the version and the date. The commit log is the record
of every change.

## Unreleased

The changes of 0.6.0, the first version since 0.5.1 (15 December 2026). Many of them change what a document written
for 0.5.1 shows. "What breaks for a document written for 0.5.1", first, lists each of those, with the old spelling
and the new one side by side; the page "Upgrading" on Enscribe's website shows the same table, made from this one.
The parts after it list every change, by what the author was doing.

It needs Node.js 22.12 or later, and Pandoc 3.10 or later to import and export.
- Every warning a command prints now comes from the run's list of messages, in the same format as the rest: the
  terminal shows each under its file, the summary at the end counts it, and a page's own record holds what was said
  before the page was written. This covers a picture or another file a page names that is not there, a file outside the
  document's folder, a picture in PDF, what a website's build says of the whole site, what a live folder's or a one-file
  page's build says of its files, and an article given a title both in `<meta>` and after `<article |`, which now names
  its line. Before, these lines were printed on their own, some starting with `[enscribe] warning:`, `enscribe build
  (website):` or `enscribe build (--live):`, with no line, outside the summary's count; `render` to standard output did
  not say a missing picture at all. A `<config +quiet />` document no longer prints what `render` and `build` say of its
  files. `--quiet` still prints nothing. A book built as separate pages with no `-o` folder is refused before its pages
  are made; before, the refusal came after they were made, with their warnings. A program that calls `buildSingleFile`
  or `buildLiveFolder` (`@enscribejs/cli/build-live`) reads what they say from the `record` of their result: they print
  nothing, and take no `warn`.
- A setting written two ways is read one way: a note's place is `position`, with `end`, `foot` or `margin`, and a
  cross-reference's target is its `@id`. `enscribe lift` and `lower` now write `<note placement=foot>` as `<note
  position=foot>`, `position=side` as `position=margin`, and `<xref target=sec:a>` as `<xref @sec:a>`; the page is
  the same. A note given both names with two places (`<note placement=foot position=margin>`), or a reference given
  both an `@id` and another `target=`, is placed as before, by `placement` and by the `@id`, and now gets a warning
  that says which one was followed; before, the other was dropped without a word. A program that reads the run's
  settings (`file.data.enscribeConfig`) now gets an on/off setting as `true` or `false`, not the words `'true'` and
  `'false'`.
- A `<title>` you write for the document is shown on the page. One written at the top of the file outside its `<meta>`,
  or lower down before its first chapter or appendix, now heads the page as its title; before, it was in no page and
  only the browser's tab showed it. A `<title>` on a line of the `<meta>` with a `<date>` or another tag is shown too,
  and a chapter whose file writes one so is headed by it; before, the page and the chapter had no title. A section or
  a chapter kept in its own file, with no title in its file's `<meta>`, takes the `<title>` at the top of its file as
  its title; before, that title was on no page. A second title is shown under the first, and the run says so
  (`meta:second-title`), as it now does for two written in the `<meta>`.
- A book with no title shows none: its cover has no title, built and live, and its chapter list has no link to the
  cover above its chapters. A chapter page's tab names the chapter alone, and the cover's tab the book's main file
  (on a website, its menu label, as for a page with no title). The first chapter's "previous" link to the cover says
  "Untitled", as any entry with neither number nor title does. Before, the book was called "Book" on its cover, in
  its chapter list, in that link and in every tab.
- The browser's tab repeats the title the page shows. With no title it says the file's name without its ending, in a
  live folder and a one-file copy too (`notes`, where it was `notes.emd`), and on a built website. With no file behind
  the text it says `Enscribe Document`. On a built website a page's tab says the page's own title, then the site's;
  before, it said the page's menu label. A website with no title shows no title in its bar and no empty link there,
  built and live; before, the built site said "Enscribe" there and in every tab.
  The tab's title is the one the page's own reading found, so a title an include brings in is the tab's too, rendered
  alone, built or live, and on a built website's page; a built website whose main file leaves an HTML comment or a
  tag open keeps its name in its bar and tabs; before, the tab and the site's name came from a second reading of the
  main file alone, which missed both. `discoverWebsitePages` (`@enscribejs/cli/build-live`) returns the site's pages and its title, `{ pages,
  title }`; before, it returned the list of pages.
- A file's own title is the one in its `<meta>`. A file with no title there is no longer named by the title of a
  figure, a box or a Quarto callout in it: its tab says its file's name, and a website's page takes its menu label. A
  website's page is named by the `slug=` of its own `<meta>`; one shown in a code block or a code span is the page's
  words. A `<book-part-title>` in a file's `<meta>`, which the page shows as its heading, is now its tab's title too.
  Before, the first `<title>` anywhere in the file named the tab and the page, a `<meta slug=…>` anywhere in its text
  named the page, and a quoted `slug="My Page"` was read only up to its space.
- A shorthand tag's on/off settings are those of the tag it becomes: `numbered=false` and `listed=false` on
  `<appendix>`, and in a book on `<chapter>`, `<part>` or another book part's name, now take the part out of the
  numbering or the contents list, as `-numbered` and `-listed` do. Before, they were not read there, and `lift` wrote a
  file that showed another page. A bare `listed` or `numbered` on a shorthand (`<csv numbered>`) now sets nothing and is
  said, as on the tag it becomes; before, it was said nowhere.
- A table written in JSON or YAML shows each value as you wrote it, as a CSV table does: `5.0` shows as 5.0, `010` as
  010, `1e3` as 1e3, `~` as ~, and a value with nothing written as an empty cell. Before, it showed the value as JSON or
  YAML reads it: 5, 10, 1000 and "null", and a long number lost its last digits. Write a value as it should show. A
  YAML table with a tag that asks for a type, such as `!!int`, is no longer read: it shows no rows, and says why.
- An on/off setting is written with its sign, `+toc` or `-toc`, or as `toc=true` or `toc=false`, on every tag,
  `<config>` and HTML's own tags included. A bare name no longer sets anything: `<config toc />` shows no contents list,
  `<details open>` is closed and `<section numbered>` is as if the word were not there, and each such word gets one
  warning that names its line and the spelling to write. To keep a page as it was, add `+` before the word:
  `<config +toc />`, `<details +open>`. `enscribe lift` and `lower` write the sign, and the settings panel writes
  `+toc` or `-toc` where it wrote `toc=true` or `toc=false`. A list's kind is a word: `<list ordered>`, or
  `<list type=ordered>`; `<list +ordered>` sets nothing and is said. A document written in HTML reads an attribute
  that is present as on, so `<emd-config toc>` now shows the contents list.
- A `<config>` written in a website's menu after a page's item sets that page's settings, not the site's: the menu's
  text is its page's. Write the site's settings (`editable`, `sidebar`) above the menu. Before, such a `<config>` set the
  site's settings too.
- A website's build publishes only the files its pages name, and the site's own: a file in a page's folder that no
  page shows or links to is no longer published, and the built site does not publish a file a page only reads, such as
  a table's data, whose rows are written into the page. A file to publish that no page names goes in the site's
  `assets/` folder, which the build publishes whole. Before, a page kept in a folder of its own took every file of that
  folder with it, in the built site and in the live folder: on Enscribe's own site, a picture that no page showed any
  more (`revenue-2025.png`) and a table's data (`yields.csv`) were published so.
- A website's build stops, before it writes anything, when a file a page names would be written at the place of one
  the build writes itself, and names both: a page's `index.html` that the page links to beside its own file, or, in a
  live folder, one of Enscribe's own (`default.css`). Before, one was written over the other, with no word.
- A website's page is built where its file stands in the site's folder, as in Quarto: `guide/intro.emd` at
  `guide/intro.html`, a folder's `index.emd` at the folder (`guide/`), and a page written in the menu at `<name>.html`
  beside the main file; the home page stays at the site's top. Moving a page in the menu no longer changes its address.
  Before, the address came from the page's place in the menu (`about/known-rough-edges/`), so each page in a menu group
  moves once, to its file's address, and old links to those pages are not forwarded.
- Beside a page built from its own file, the source published for its editor and its one-file copy (`--one-file`) are
  named after it: `about.enscribe-source.json` and `about.one-file.html` beside `about.html`. Beside a folder's page they
  keep their names (`enscribe-source.json`, `<slug>.html`).
- A website's build stops, before it writes anything, when two of its pages would be written at one place, and names
  both and what can be done: a page written in the menu named `about` and a page's file `about.emd`; two books written in
  files beside each other whose chapters share a title. Before, each page stood in a folder named after it.
- A file a website's menu names twice is one page, at its file's address, which both items lead to, built and live;
  the menu's text written after the second item is not shown, and the build (or, live, the browser's console) says so.
  Before, the page was built twice, once for each item, and the live site showed it twice.
- A website's home page is the page whose menu item is marked `+homepage` (or `homepage=true`), wherever it stands in
  the menu; with no item marked, it is the menu's first page, as before. The built site writes it at its top, the live
  site shows it at its own address, and the site's name links to it. With two items marked, the first is the home page,
  and the build says so. Before, `+homepage` was not read, so a site that marks a page other than its first now has
  another home page, and its first page moves to its file's address. A bare `homepage` on an item now sets nothing and is
  said. The link on a website's not-found and failed pages reads "Go to the home page", where it read "Go to the first
  page"; a failed page that stands at the site's top now shows it too, as the live site does (before, it showed none).
- Two pages of a website whose names collide are said once: by the build, in the line that names the page's file
  (`duplicate page slug "notes" — "b/notes.emd" disambiguated; …`), and in the live page's console. The menu's line
  `website: duplicate page slug "…" — disambiguated, but two pages share a ?page= id; …` is gone: it was said as well,
  and it was said too when one file stands twice in the menu, which is one page.
- A website's page that cannot be read is named by its label, in the menu's order, built and live alike: a later page
  of the same label is named `-2`, each menu item leads to its own page, and the collision is said. Before, the built
  site gave the later page the same name, so both items, and a link by that name, led to the later page; the live site
  could give the failed page another name than the built site did, and say nothing.
- When a website page named by its label in the menu (one written in the menu, or one that cannot be read) is renamed
  for a collision, the build says to give it another label in the menu. Before, it said to give it a `<meta slug>`, and
  it named a page written in the menu as "undefined".
- In a website, a page whose file is not there is shown failed where its name points (`drafts/missing.html`), and a
  page whose file stands outside the site's folder is not built: it is shown failed beside the main file, and the build
  says why. Before, both stood in folders named after their titles, and the second was read from outside the site.
- A link to a file, in a chapter or any other file kept in a folder, leads to the file in that folder, as a picture's
  name does: `<a notes.pdf | the notes>` in `ch/one.emd` links to `ch/notes.pdf`, on the page and in the JATS export.
  Before, the link was read from the book's main file's folder, and the build said "file not found". A link to a page
  of a website, to a place, to a web address or to a file from `/` is as before. A chapter's link to a page the build
  writes (`<a two.html>`) is read from the chapter's folder too, so it no longer reaches the built page: link to a
  chapter with `<xref @ch:two>`.
- `enscribe build --live --assets inlined` of a website says whether its pages draw a diagram: "(it needs no
  network)" or "(it needs no network, except to draw its diagrams)". Before, it said "(it needs no network, except to
  draw a diagram if a page has one)", as it read no page.
- A list of references holds every work the document cites, wherever you write it. Before, a list written in a chapter,
  or in a chapter's own file, held only that chapter's works. To keep a chapter's list to its own works, label the
  chapter and name it on the list: `<chapter #ch:one | Otters>` … `<bibliography references-from=@ch:one />`.
- In a book, a list of references with no title stands where you write it. A list after the last chapter's words in a
  book in one file is that chapter's, and one the main file writes after a chapter file stands at the end of that
  chapter. Before, such a list was the book's list, at the end of the book. To keep it there, give it a title in the
  main file, `<bibliography | References>`, or, in a book in one file, write `<book-part type=bibliography -numbered |
  References>` before it.
- `<bibliography type=hybrid>`, which did nothing, is gone: a list that carries it holds every work cited, and the run
  says so. Write two lists instead: `<bibliography />` and `<bibliography references-from=library />`.
- A box (`<minipage>`) with no id of its own in a cell of a table written in HTML is named by where it stands, as a
  box in a paragraph is, so the ids of its notes change (`mp-l4c9-note-1`). Before, such boxes were named by their
  order (`mp-note-1`, `mp-2-note-1`).
- A website's live folder (`enscribe build --live`) holds every file at its own path, as the site's folder holds it:
  the page `home.emd` at `home.emd`, `sub/page.emd` at `sub/page.emd`, and the files each page names beside it. Before,
  each page stood in a folder named after its menu entry (`home.emd/index.emd`), with its files inside that folder, and
  a page that included another page's file from `/` stopped the live build ("that path is a directory"). A page given
  as a folder (`guide/index.emd`) stands where it stood; the reader's addresses (`?page=home`) do not change.
- Importing a Quarto or R Markdown figure now keeps the picture's `fig-alt` text for screen readers,
  even without a caption. Before, the import dropped that text and used the caption when present.
- A website's page that the main file names in a folder without its ending (`<item src="sub/page">` for the file
  `sub/page.emd`) reads the files it names from its own folder, `sub/`, built and live, as it does when named with its
  ending. Before, it read them from the site's folder: `<include src=part.emd />` in it read the site's `part.emd`, and
  a book named so could not load its chapters. A page that wants a file at the site's top names it `/part.emd`. Such a
  page now also takes the other files of its folder into the built site, as a page named with its ending always has.
- A list of references has a heading only when you give it a title. Before, every list showed "References" over it.
  To keep it as it was, write the title on the list: `<bibliography -listed | References>` (without `-listed`, the
  contents list it). The setting `<config bibliography-heading=… />` is gone; a document that still sets it gets one
  message that says what to write instead.
- Enscribe shows a list of references only where you write `<bibliography />`. Before, a document that cited works and
  wrote no list got one at the end. To keep it, write `<bibliography />` where the list should stand. A document that
  cites works and writes no list now gets a warning that says where to write it, and, with a numbered style such as
  vancouver, that a citation's number names nothing without the list.
- A list of references stands exactly where you write it, as a figure does: in the section it is written in, and,
  written in a line of text or in a note, between the two halves of its paragraph. Before, a list written between two
  sections stood as a section of its own, and a subsection written after it stood outside every section; now it is a
  subsection of the section the list is in, numbered "1.1". A list written in a box is shown as an example, empty, and
  the run now says so. A titled list, `<bibliography | Cited Works>`, is a section of its own: what follows it, up to
  the next heading, belongs to it.
- An export to Quarto or Pandoc writes the list's block with no heading, and, for a document that cites works and
  writes no list, `suppress-bibliography: true`, so that Quarto adds no list either. The JATS file of such a document
  still holds its list in `<back>`, since JATS needs an entry for each citation, and the export says so. A `<ref-list>`
  has a `<title>` only where the list has a title. A titled list is exported as a heading over the list (Quarto,
  Pandoc), as `biblio-title` (LaTeX). An import gives the list its title from a heading whose section begins with
  the `refs` block, from `reference-section-title`, from the last heading where Pandoc places the list under it, and
  from a `<ref-list>`'s `<title>`; it writes `<bibliography />` where Pandoc places the list itself, and no longer
  writes `bibliography-heading`.
- A work that stands in two lists of references has an address in each: `ref-KEY` in the first, `ref-KEY-2` in the
  next. Before, only the first list was filled, and every entry was `ref-KEY`. Each citation names the entry it goes
  to in a new attribute, `data-refs`: the one in the list named to its chapter or section (`references-from=@…`), where
  there is one, else the one in the first list of every work cited. The preview shown
  when the reader points at a citation is that entry; before, it was the work's first entry on the page.
- `<$ … $>` and `<$$ … $$>` take no settings: everything between the two signs is the formula, a `|` included, so
  `<$ |x| $>` shows |x|. A label, a class, a flag or an environment word is written in the tag:
  `<display-math #eq:mass>` … `</display-math>`, `<math align>` … `</math>`, `<inline-math .key>` … `</inline-math>`.
  A sign written with settings now reads them as part of its formula, and nothing warns of it:
  `<$$ #eq:mass | E = mc^2 $$>` shows KaTeX's red error in its place, and a reference to its label is reported as not
  found; `<$$ -numbered | a = b $$>` and `<$ .key | x $>` show the words as part of the formula. `lift`, `lower` and
  `enscribe import` write a math tag that has settings as the named tag.
- A formula written between two `$$` lines is read as `<$$ … $$>` alone on its line is: a paragraph holding the
  formula. So `lift` and `lower` write a box, a frame, a quotation, a list item, a theorem or another tag that holds
  only such a formula the same way each time, as `<aside>`, `<$$x^2$$>` and `</aside>` on lines of their own. Before,
  they wrote `<aside | <$$x^2$$>>`, and a second run wrote the box again. The page and the exports do not change, but
  for a Markdown footnote, which Enscribe shows as typed: a formula in one now stands in the paragraph of its `[^1]:`.
  In the tree that `liftToCanonicalMdast` gives, such a formula now stands in a paragraph of its own.
- Markdown's display, `$$ … $$`, is read as `<$$ … $$>` is, wherever it stands, as Pandoc and LaTeX read it:
  - Words on the line just above or just under `$$` lines go on with the paragraph. Before, each stood in a paragraph
    of its own, with space between.
  - Words after an opening or a closing `$$` on its line are kept. Before, they were lost.
  - `$$x^2$$` in a sentence, alone on a line, in a heading, in a table's cell or in a caption is a display, centred,
    as `<$$x^2$$>` is there. Before, it was a small formula in the line. Inside a tag's words, a `>` in the formula
    still ends the tag, as in `$x$`: write `<$$ … $$>` there.
  - A row of the formula that begins with `-`, `+`, `#` or `>` stays in the formula, in a quotation or a list item
    too. Before, the row became a list or a heading, and the formula lost it.
  - A blank line ends an open `$$`, as in Pandoc and LaTeX. A `$$` with no closing `$$` before it is flagged where
    it stands, "opens a formula with no closing `$$`", and the words after it are read again. Before, a blank line
    stayed inside the formula; a `$$` never closed on a line of its own made the rest of the document its formula,
    with no mark; and one never closed in a sentence showed as two dollar signs. Money is written `\$5`, as before:
    `$$5` now opens a formula.
- A formula tag opened in the middle of a line (`<display-math>`, `<math>`, `<inline-math>`, or an environment tag
  such as `<align>`) holds its paragraph to its closing tag, as `$$` does: a row of the formula that begins with `-`,
  `+`, `#` or `>` is the formula's, and the words after the closing tag go on in the paragraph. Before, such a row
  became a list or a heading, the display was empty, and the closing tag showed as text. A blank line ends it: one whose
  words run onto a later line and meet no closing tag is flagged where it opens, and the lines it held read as they did.
  One whose words stay on its line and meet no closing tag is flagged too, with a warning that names its line, and its
  words show. Before, it showed an empty formula, with no message.
- The registry's `assign()` (`@enscribejs/enscribe/core/registry.js`) takes the tree node an entry is about,
  `{ node }`, in place of `{ position }`, and the entry keeps that node's position; `onCollision` is given `node` in
  place of `position`. A call that still gives `{ position }` gets no error, but its entry has no position, and the
  message about a duplicate id no longer says where the first one stood.
- In the tree Enscribe's parser gives (`@enscribejs/enscribe/parser`), a Markdown table's cell holds its words as one
  piece of text, with nothing in them read: `| *a* <b \| x> |` gives the text `*a* <b | x>`. Before, the cell held the
  emphasis, code and tags the parser read in it. The reading after the parse reads a cell's words, once, as it reads a
  data table's cells; a script that wants a cell's contents read runs the whole pipeline (`buildEnscribePipeline`).
- A message about a place in a chapter's file or an included file names that file, by its path from the folder of
  the file the command was given: `enscribe build book/master.emd` names `book/ch1.emd`. Before, it named the main file
  with the other file's line and column. The terminal lists each file's messages under that file's name, the summary
  counts each file on its own line, and each page's record (`data-enscribe-diagnostics`) and the browser's console give
  that file, the record by its name from the main file's folder (`ch1.emd`). The message about a duplicate id names the first one's file when it is another file (in the terminal, `first
  declared at book/ch1.emd:7:1`), and the tip for a Markdown form or an HTML tag is given once in each file, not once in the whole
  document.
- A message about a file named from `/` names it from the folder of the main file, as the command was given it:
  for `enscribe render paper/main.emd`, a warning in `/parts/intro.emd` is headed `paper/parts/intro.emd`, in the
  terminal and in its summary, so a terminal opens it. Before, it was headed `/parts/intro.emd`, which a terminal opens
  at the computer's root. A website's build names it by its path on the computer, as it names its pages. The browser's
  console names it as the document writes it.
- A message about a file whose name holds an escape or a `?…` or `#…` tail is headed with the file the command
  read: for `enscribe render paper/main.emd`, a warning in `parts/my%20intro.emd` is headed
  `paper/parts/my intro.emd`, and one in `parts/tail.emd?v=2` is headed `paper/parts/tail.emd`, in the terminal and
  in its summary. Before, the heading kept the escape or the tail, which names no file. The page's record and the
  browser's console keep the name as the document writes it.
- The message about a duplicate id whose first declaration stands in another file names that file in the terminal as
  the terminal names a file, the file the command read: for `enscribe render paper/main.emd`, `first declared at
  paper/parts/intro.emd:1:1`. A built page's record and the browser's console name it by the document's name: `first
  declared at /parts/intro.emd:1:1`, or `parts/ch1.emd:1:1` for a file named from a folder. Before, the terminal said
  `/parts/intro.emd`, which a terminal opens at the computer's root, and a built page's record held the path the
  command was given: a folder of the author's computer when the command was given a full path.
- On a website, a link or a cross-reference to an id that its own page's author wrote stays on that page, also when
  the author of a later page wrote the same id (the build warns of that id as a duplicate anchor). Before, it went to
  the later page. A link from a third page still goes to the later page.
- A cross-reference is written `<xref @fig:cup>`, and in HTML `<emd-xref>`. `<ref>`, `<emd-ref>` and the setting
  `ref-prefix-<kind>` stop working: `<ref @fig:cup>` gets the warning for a tag Enscribe does not know, and
  `ref-prefix-fig` the warning for a setting it does not know. Write `<xref @fig:cup>` and `xref-prefix-fig` instead;
  a search for `<ref` and `ref-prefix-` finds every place. On the page, a cross-reference is a link of the class
  `xref` (`xref-error` for a missing target), its attributes are `data-xref-type` and `data-xref-format`, a missing
  target prints `??xref: fig:none??`, and the kinds of message are `xref:target-not-found` and its kin.
- A figure, table, equation, theorem, box or minipage is numbered when it has a label (`#fig:cup`), when numbering is
  on for its kind (`<config number-figures />`), or when it carries `+numbered`. `-numbered` always wins. Before,
  figures, tables, equations and theorems were numbered with nothing asked, even with no label, and a table with no
  caption showed a bare "Table 1.". `<config number-equations number-figures number-tables number-theorems
  number-definitions number-examples number-minipages />` numbers those again.
- A box, a remark or a proof with a label is numbered, and a reference to it prints its number ("remark 1"). Before,
  it had no number, and a reference printed the end of its label ("one"). `-numbered` on it gives the old look. A
  theorem or other statement with no number prints its word: "Theorem." or "Theorem (Pythagoras).". Before, it printed
  no word. The exports follow the same rule: an unnumbered statement goes to LaTeX as `theorem*`, and to JATS with no
  `<label>`.
- The list of references holds only the works the document cites. Before, it listed every work in the bibliography
  file. `<bibliography references-from=library />` lists them all; `<bibliography type=full>`, which did nothing
  before, now does the same, and `lift` and `lower` write it as `references-from=library`.
- With a list of every work (`<bibliography references-from=library />`), a citation tells works apart as the list does: "(Smith,
  2020a)" where the list holds "Smith, J. (2020a)" and "(2020b)", and "(J. Smith, 2019)" where it holds two authors
  named Smith. Before, the citation read "(Smith, 2020)" and "(Smith, 2019)", since only the list saw the works no one
  cites.
- Some headings have a new address. A title with accents or in another script keeps its letters (`#sec:résumé`, before
  `#sec:r-sum`); a character that shows nothing, such as a zero-width joiner or a soft hyphen, is left out and splits
  no word, and a Turkish `İ` gives `i`. A numbered page with its contents list at the side drops the number
  (`#sec:results`, before `#sec:1results`). Where two headings have the same words, the `-2` goes to the later one. A
  title with mathematics has one address in a book on one page and in a book cut into pages. An id you write yourself
  never changes. A link from elsewhere to such a heading needs its address changed.
- Some pages have a new name. A book's chapter page, a website's page and a website's folder keep the letters of a
  title with accents or in another script, as a heading's address does. A chapter titled "Résumé and Café" is
  `résumé-and-café.html`, before `r-sum-and-caf.html`, and one titled "Αρχή του ποταμού" is `αρχή-του-ποταμού.html`,
  before `section.html`; a website's page is the folder `résumé-and-café/`. A chapter whose title has no letter and no
  digit, such as `—`, is named from its id, else its type, as an untitled chapter is; before, it was `section.html`. A
  page's own `<meta slug>` keeps them too. A name made only of the letters a to z and digits does not change. A link
  from elsewhere to such a page needs its address changed. A name made from a title keeps at most its first 80
  characters and 200 bytes, cut at the end of a word, and the run says each name it cut; a heading's address, a
  `<meta slug>` and an id stay whole. Before, a title of about 250 letters stopped the build with "could not write".
- A chapter, a section or another part kept in its own file, with no title on its tag or in its file, has no title, as
  one written in the main file with no title has none: where the document numbers it, its number stands alone ("1"), and
  with no number the contents lists name it "Untitled". Its page in a built book is named from its id, else its type
  (`chapter.html`). Nothing is said, since it is not a mistake. Before, it was headed "Title Missing", and its page was
  `title-missing.html`. A part's file whose `<meta>` holds a `<title>`, as `enscribe lift` writes it, now gives the part
  that title; before, it was headed "Title Missing" too.
- A link whose address is one word in lower case in any script, such as `<a αρχή | …>`, is a link to the website's
  page of that name, as a word of the letters a to z already was. Before, it was an ordinary address. Off a website
  such a link goes nowhere and the run warns of it, as for an English word.
- The ids inside a minipage whose id has accents or is in another script keep that id's letters: the first note of
  `<minipage #mp:начало>` has the id `mp-начало-note-1`, before `mp-note-1`. Before, two such boxes gave their notes
  and labels the same ids, and a link in the second box led into the first. A box whose id has no accent and no
  letter or digit of another script keeps its ids.
- Some headings have a new address. A title with accents or in another script keeps its letters (`#sec:résumé`,
  before `#sec:r-sum`), and a numbered page with its contents list at the side drops the number (`#sec:results`,
  before `#sec:1results`). Where two headings have the same words, the `-2` goes to the later one. A title with
  mathematics has one address in a book on one page and in a book cut into pages. An id you write yourself never
  changes. A link from elsewhere to such a heading needs its address changed.
- A tag written where its place does not hold it is shown as you typed it, with a warning that names the place and
  says where the tag stands: a `<config>`, `<meta>`, `<data>` or `<library>` in a box or a quotation ("A `<library>`
  stands only in a `<data>`"), a heading or a section in a note, a quotation, a list item, a bold or a theorem, a
  display equation written as a tag in a bold, a link or a reference inside a link or a reference, a note inside a note (its warning says to
  give that note a label and write `<xref @label>`), a `<summary>` outside a `<details>`, a `<dt>` outside a `<dl>`,
  and an `<email>` outside an author's block. Before, such a tag was read as a tag and then marked, moved or dropped.
  A closing tag that pairs with no opening tag is shown as typed, with a warning; before, it went through as HTML and
  the page showed nothing. A tag written over lines now pairs with its own closing tag, in order, whatever its name: a
  box holds a box of its name, a `<dd>` holds a `<dl>`, an `<aside>` an `<aside>`, and a closing tag indented as its
  opening tag is its own; before, the first closing tag of the name closed the outer one. A box shows its own closing
  tag in a fenced code block, and a box left open in a quotation or a list item ends with it.
- In a line of text, a tag written with its opening and closing tags pairs with its own closing tag too:
  `<b>a <b>b</b> c</b>` is a bold inside a bold, and `` <b>see `</b>` here</b> `` is bold around a piece of code, since a
  closing tag written in backticks is words. Before, the first closing tag of the name closed the outer tag. A line of
  text, the words of a paragraph, a heading or a table cell, reads only what a line holds: a `<title>`, `<config>` or
  `<meta>` in a sentence or a table cell, and a section tag or a heading sign in a sentence, are shown as typed, with a
  warning. Before, a `<title>` in a sentence showed on no page, and a `<config>` in a sentence was used.
- A tag whose opening ends a line in the middle of a sentence ends at its closing tag in the same paragraph, as
  `<em>` and then `important</em>` on the next line do. So `<cite @smith2020>` at the end of a line, with a `</cite>`
  later in its paragraph, holds the words between them. Before, such a tag ended with its line, and `<em>` came out
  empty.
- A backslash in `<code | …>` and the other tags that keep their words as typed is a plain backslash. Before, most
  backslashes emptied the tag, and `\\`, `\|` and `\<` lost their backslash. If you doubled a backslash there, it now
  shows twice.
- `<config playground=… />` is gone, and a site that has it gets the warning for a setting Enscribe does not know.
  Before, it drew an "Open in playground" link on each page. `<config editable />` gives every page its own editor
  (see New).
- A `<config>` setting given a word it does not take keeps its default, as its warning says. Before, a yes-or-no
  setting such as `toc=yes` acted as on, `toc-location=Left` was read as `left`, and a wrong word for `strict-mode`
  kept an earlier mode.
- A `<config>` flag written with its sign is the setting: `<config +toc />` turns the contents list on, as
  `<config toc />` does, and `<config -toc />` is `toc=false`; `enscribe lift` writes them `toc=true` and `toc=false`.
  A flag in any form now wins over the same setting written with `=`, as it does on every other tag, so
  `<config toc toc=false />` has its contents list; and the settings panel's Default takes a flag out in any form.
  Before, a signed flag in `<config>` did nothing and said nothing, `lift` kept it as written, `toc=false` won over a
  bare `toc`, and Default left a bare or signed flag in place.
- A live document kept in several files follows the strict mode its main file sets. Before, only the built page did,
  so a live page could show what the built page refused.
- A page of a built website keeps the strict mode it sets when the menu has text after its item. Before, that text
  turned the page's strict mode off, so `*words*` on that page became emphasis.
- `enscribe lift` and `enscribe lower` write some things another way. A code block is `` <``` python | `` with its code
  on the lines after it; before, it was a Markdown fence. A value such as `@fig:x`, `-neg` or `+pos` is written
  without quotes. A tag's `|` is written only where it is needed; before, it was written whenever the words held one.
  Code or mathematics that a sign cannot hold is written in its long form (`<inline-code>…</inline-code>`).
  `enscribe lower` writes a link with its address first (`<a https://example.org | words>`); before, it wrote
  `href=`. Both commands now print the warnings a render prints. A script that reads their output may need changing.
- In the HTML Enscribe writes, a theorem's name is a `<theorem-name>` element inside its label, and `<theorem>` no
  longer has `data-name`. A caption of one paragraph has no `<p>` inside its `<figcaption>` or `<caption>`. A note in
  the list of notes is one `<p>` holding its number, its words and its arrow back. A stylesheet or a script that
  relies on the old shapes needs changing.
- In the HTML Enscribe writes, the title of a figure, a frame, a drawing, a diagram or a minipage is a
  `<p class="title">`, as a box's is, so the figure holds one `<figcaption>`, its caption, as HTML allows. Before, the
  title was a second `<figcaption class="title">`, and a screen reader could take the title for the figure's caption.
  The page looks the same, in a document written in HTML too. In a link's preview, the figure's title now looks as a
  box's title does there, bold and at the size of the page's words; before, it was small and grey, like the caption. A
  box that holds only its title now has the space below its title that every title has. A stylesheet that names
  `figcaption.title` needs `figure > .title` instead.
- In the HTML Enscribe writes, the title of a table is a `<p class="title">` inside the table's one `<caption>`, and
  the label and caption follow it there in a `<div>`. Before, the title was a second `<caption class="title">`, which
  HTML does not allow either. The page looks the same; in a link's preview the title now looks as a figure's does. A
  stylesheet that names `caption.title` needs `caption > .title` instead.
- In the HTML Enscribe writes, the title block of a document or a book part is `<title-block>`. Before, it was
  `<meta>`, which a browser ends at once, so the title stood outside it. A stylesheet that names
  `meta[data-document-type]` needs `title-block` instead.
- In the HTML Enscribe writes, every author's and editor's name is a `<name>` element, its first child, also when it is
  written `<author | Jane Goodall>` or `<editor | Jane Goodall>`: `<author><name>Jane Goodall</name></author>`. Before,
  a name written that way was bare text in `<author>`, after any affiliation or email written as an attribute. A
  document written in HTML is read the same way: `<emd-author>Jane Goodall</emd-author>` has a name. `enscribe lift`,
  `enscribe import --emd` and `enscribe import-jats --emd` write such a name as `<name | Jane Goodall>` inside the
  author, and `enscribe lower` writes an author that holds only its name as `<author | Jane Goodall>`, also one written
  `<author name="Jane Goodall" />`. A name in italics, `<author | <i>Tarun</i> Banerjee>`, no longer gets the warning
  that `<author>` does not accept `<i>`, nor an editor's that `<editor>` does not.
- A document's licence, `<license href="https://creativecommons.org/licenses/by/4.0/" | CC BY 4.0>` in its `<meta>`,
  stands at the end of the page, after its notes and its references, under the word "Reuse", its name a link to its
  address, as Quarto shows it. Before, it stood in the title block as bare words, run on after the date, with no link.
  In the HTML, `<license>` is now the last child of `<article-back>` (or `<book-back>`), not a child of `<title-block>`,
  and holds `<a rel="license" href="…">`.
- For code that uses the library:
  - `renderLiveArticleEditView`, `renderLiveChapterEditView` and `renderLiveChapterPreviewBody` are gone from
    `@enscribejs/enscribe`;
  - `extractBookPart` is gone: `renderChapter` writes a chapter from its place in the tree the compiler wrote, and no
    code cuts a chapter out of a page's HTML;
  - the path `…/interpreter/plugins/ref-resolution` is now `…/xref-resolution`, `enscribeRefResolution` is
    `enscribeXrefResolution`, `…/core/ref-prefixes` is `…/core/xref-prefixes`, `harvestCrossRefRegistry` is
    `harvestXrefRegistry`, and `ENSCRIBE_CROSSREF_REGISTRY` is `ENSCRIBE_XREF_REGISTRY`;
  - `readTableData`, `parseTableData` and `buildTableBodyHast` are gone from `…/interpreter/handlers/table`;
    `FRAMEABLE_LIFTABLE`, `getFrameableLiftSpec` and `isFrameableLiftable` from `…/core/frameable-elements`;
    `booleanValuesOf` and `configValueSpellings` from `…/interpreter/lib/config-options-doc`;
    `ENSCRIBE_SOURCE_HANDLERS`, and the shell writers' `headExtra` option;
  - `WEBSITE_NAV_CSS` and `SHELL_ACTIONS_CSS` are the functions `websiteNavCss()` and `shellActionsCss()`, and
    `WEBSITE_SHELL_CSS` is gone: the styles and scripts a page carries for one of its parts are files in the package,
    in `src/interpreter/assets/page-parts/`, where they were strings in its scripts. `src/shell/enscribe-shell.css` no
    longer holds the style of a book's title above its chapter list: the live book adds that style to the page itself;
  - `siteFooter` is gone: `makeFooter` makes a website's footer for every surface, given how the surface reads a file,
    writes a link and says a message, and `footerNotShown` gives the sentence for a footer that is not shown.
- In `@enscribejs/ehtml`, the vocabulary's entry `ref` is `xref`, and fewer kinds are numbered by default.
- In `@enscribejs/ehtml`, a shorthand's expansion (`shorthand_expansions[].expands_to`) is the tag and the words and
  settings it gives, `{ tagname: 'book-part', kwargs: { type: 'chapter' } }`, where it was a string to take apart,
  `book-part type="chapter"`. Every setting's entry has a `summary`, one sentence for an author, which the docs'
  tables of settings show; and `<config>`'s entry has no `kwargs`, where it held a block of words named `notes`, which
  the docs showed as a setting. The words are in its `enscribe_attributes.notes`.
- A citation style is one that citation-js has: `apa` (the default), `vancouver` and `harvard1`. A name it does not
  have, such as `ieee`, `chicago-author-date` or `author-year`, now gets a warning that names these three, where it was
  accepted in silence; the page shows APA, as it did. The default's name is `apa` where it was `chicago-author-date`,
  and the settings gear offers the three. The LaTeX export writes the style the page shows: biblatex's `apa` for a
  document with no style, or with a name citation-js does not have, where it wrote `authoryear`, `ieee` or `numeric`.
- Enscribe needs Node.js 22.12 or later. Before, it asked for Node.js 22. On an older Node 22, npm warns at install that
  the packages ask for a newer one, and a page whose music is drawn at build time stops with an error.
- A `<library>` whose text is a DOI or a Wikidata id is no longer read from the web: the run says it could not be
  read. Before, the entry was fetched while the page was made.
- `@enscribejs/enscribe` no longer exports `enscribeListStructuring`. The gate makes every list the `<list>` tag
  holding `<li>` tags, and no step lowers it to Markdown's list any more. A script that imported it gets an error.
- `enscribe lift` and `lower` write a list's flag `reversed` with its sign, after its settings:
  `<list ordered start=3 +reversed>`. Before, the flag was written as a bare word first,
  `<list ordered reversed start=3>`.
- `--pandoc-time`, on `enscribe import` and `enscribe export`, takes a whole number of seconds from 1 to 86400, one
  day, and its message says so. Before, it took any whole number above zero: one of 16 digits or more could be read as
  another number, and one of 21 digits or more could stop the run with the line for a fault inside Enscribe.
- In a book whose figures are numbered by chapter, every numbered element counts within its chapter and carries the
  chapter's number: a figure, a table, an equation, a statement, a box and a minipage alike. One in an appendix carries
  the appendix's letter: "Figure A.1". One in a chapter left out of the numbering (`-numbered`) counts on with the
  chapter before it, and the chapters after it keep their own numbers. Before, an appendix's elements counted on with
  the last chapter's number ("Figure 2.3"); every chapter after a `-numbered` one carried the next chapter's number
  ("Figure 3.1" in the chapter headed 2); and a box, a remark, a proof and a minipage counted through the whole book
  behind their chapter's number ("Box 2.2" for the first box of chapter 2). `<config counter-reset-scope=none />`
  gives one count through the book, for every kind alike. Cross-references, the JATS export and the LaTeX export's
  counters (`\newtheorem{remark}{Remark}[chapter]`) carry the new numbers.
- A file name that starts with `/` is read from the project's folder: the folder of an article, of a book's main file
  or of a website's main file, from whichever file names it. So `/img/plot.png` is the project's `img/plot.png` in a
  chapter's file in a folder of its own, and on a website's page three folders down. This holds for an `<include>`, a
  section's or a chapter's file, a library, a table's data, a picture and a link, on every page Enscribe makes, and a
  page published in a folder of its server, not at its top, still finds the file. Before, the command line read an
  included, section's or chapter's file named so from the folder of the document's main file (for a website's page,
  the page's own folder), and a library from the computer's root; a live page asked its server's top for each of them,
  and every page did so for a picture or a link. A full path of the computer, such as `/home/me/zotero.bib`, is no
  longer read, and the run says where it looked: copy the file into the project, or name it from the document's folder
  by climbing out of it, as in `../../zotero.bib`.
- A part of a document named by a web address (`https://…`, or `//` and a host) is not read from the web, on any page
  Enscribe makes: an `<include src=…>`, a section's or a chapter's `src`, and a website's page or footer. The page
  shows a box in its place (a website's page shows the page that could not be loaded), and the run says that a part
  of the document is a file of the project: download it into the project, and name it there. Before, a live folder, a
  one-file page and the editor fetched such a part and showed it, while the command line said "file not found", and a
  live copy of a website skipped such a page with the same words. A library, a citation style and a table's data named
  by a web address are fetched, as before.
- A part whose name names no file, with nothing before its fragment or query (`<include src="#x">`, `src="?q"`,
  `src="./#x"`, `src="/"`, and a website's `<footer src="#x">`), is not read, on any page: the box and the run say that the name names no file, and to write the part's file name. Before,
  the command line said "illegal operation on a directory", and a live page read the page itself as the part.
- A website's footer whose file stands outside the site's folder (`<footer src="../footer.emd">`) is not read: every
  page shows the footer's marker, and the build says that its file stands outside the site's folder, as it says of a
  page. Before, the built site and a page's one-file copy showed it, and the live site showed the marker. A footer that
  is not shown is said in one sentence on the built site, in the live folder's build, on the live site and in a
  one-file copy: `<footer src="…">: <why> — every page shows the footer's marker`. Before, each said it in its own
  words, and the live site's named no file.
- In a book, a part (`<part>`) holds the chapters after it, as LaTeX's `\part` does: its heading reads "Part I", its
  chapters are numbered straight through the book, and the contents and the chapter list show them under it. A part's
  page shows its heading and its own text, and a figure there counts on with the chapter before it. Before, a part took
  a chapter's number ("2 The First Part"), every chapter after it a number one higher, and its chapters stood beside it
  on the page, in the lists and in the HTML. A reference to a part reads "part I"; in the LaTeX export, a reference to
  a part or a chapter of such a book is LaTeX's own `\ref`, and Quarto and Pandoc write the part as an unnumbered
  chapter.
- A chapter, a part or a section written closed around its text (`<chapter>`, its text, `</chapter>`) holds that text,
  and what follows the closing tag up to the next tag of its level, as `<chapter | Title>` would. A `<title>` written between
  the tags is its title; with none it has no title. The run warns that the tag is not closed in an `.emd` file and
  that its closing tag is ignored, and shows how to write it. Before, the text ran together into the heading, a
  figure stood inside it, and a `<title>` written there gave a second heading, with no warning. One paragraph between
  the tags, or a `<title>` alone, is still the title, with no warning, and a glossary still holds its entries. `enscribe lift` and `lower`
  write such a tag with a bar.

### What breaks for a document written for 0.5.1

Each row is a change after which a document written for 0.5.1 gives another page, another address or file name, or
a new warning, or after which a script that calls the package must change.

| In 0.5.1 you wrote, or saw | In 0.6 | What to do |
|---|---|---|
| **Settings** | | |
| `<config toc />`, `<config editable />`, `<config number-figures />`, `<details open>`, `<section numbered>`, `<list ordered reversed>`: a bare name turned the setting on | `<config +toc />`, `<config +editable />`, `<config +number-figures />`, `<details +open>`, `<section +numbered>`, `<list ordered +reversed>`. A bare name sets nothing, and the run warns at its line. | Add `+` before the name, or write `toc=true`. `-toc` turns it off. A word that is a value, such as `ordered` in `<list ordered>` or `csv` in `<table csv>`, takes no sign. |
| `<config +toc />`: a signed setting inside `<config>` did nothing | It turns the setting on. | Take out a signed setting you do not want. |
| `<config toc=yes />` turned the list on; `toc-location=Left` was read as `left`; a wrong `strict-mode` word kept an earlier mode | A setting given a value it does not take keeps its default (`toc=yes` gives no list), and the run warns. | Write a value the setting takes: `toc=true`, `toc-location=left`. |
| `<appendix numbered=false \| Extra>`, and in a book `<chapter listed=false \| …>`: the setting was ignored | The setting works as `-numbered` and `-listed` do: the part leaves the numbering or the contents. | Remove the setting where the part should be numbered or listed. |
| **Writing a book** | | |
| `<part \| The First Part>` took a chapter's number ("2 The First Part"), and every chapter after it was one higher | A part holds the chapters after it, as in LaTeX. In a book that numbers its headings, its heading reads "Part I", and the chapters are numbered straight through the book. | Check text that names a chapter by its number. A reference to a part reads "part I". |
| In a book numbered by chapter, an appendix's figure read "Figure 2.3", and the first box of chapter 2 read "Box 2.2" | Every numbered kind counts within its chapter: "Figure A.1" in an appendix, "Box 2.1". A chapter after a `-numbered` chapter keeps its own number. | Nothing. `<config counter-reset-scope=none />` gives one count through the book. |
| A file name that starts with `/`, such as `/img/plot.png`: the command line read it from the main file's folder (on a website, from the page's own folder), and a page asked the server's top | Every page reads it from the project's folder: the folder of the article, of the book's main file or of the website's main file. | On a website's page in a folder, write the name from the site's folder (`/guide/img/plot.png`), or without the `/`. |
| `<include src=https://example.org/part.emd />`, or a chapter's `src` given as a web address: a live folder, a one-file page and the editor showed the part | No page reads a part named by a web address. A box stands in its place, and the run says to download the file. | Download the file into the project, and name it there. |
| `<a notes.pdf \| the notes>` in `ch/one.emd` pointed to `notes.pdf` beside the book's main file | It leads to `ch/notes.pdf`, as a picture's name does. | Keep the file beside the chapter, or name it from the project's folder: `/notes.pdf`. |
| `<a two.html \| next>` in a chapter led to the built chapter page `two.html` | The name is read from the chapter's folder, so the link misses the built page. | Link to the chapter by its label: `<xref @ch:two>`. |
| A picture in a table's cell, a table's caption or a box in `ch/one.emd`, named from the main file's folder: `ch/mug.png` | A picture a chapter names is looked for in the chapter's folder there too. | Write the name from the chapter's folder: `mug.png`. |
| `<include src=part.emd />` inside a box, a quotation or a list item showed as typed, with "unknown tag" | An include is followed only on a line of its own, outside any tag. Elsewhere a box says it is not followed, and the run says so once, with its line. | Put the include on a line of its own, or move the box with its text into the included file. |
| A chapter in its own file with no title was headed "Title Missing", and its page was `title-missing.html` | It has no title: where chapters are numbered, its number stands alone, and its page is named from its id, or `chapter.html`. Where they are not, a list of chapters names it by its file's name. | Give it a title: `<chapter src=one.emd \| Origins>`, or `<title \| Origins>` in the file's `<meta>`. |
| A book with no title was called "Book" on its cover, in its chapter list and in every tab | It shows no title. A chapter page's tab names the chapter alone, and the cover's tab the main file's name. | Give the book a title in its `<meta>`. |
| **A website** | | |
| A page's address came from its place in the menu: `about/known-rough-edges/` | A page is built where its file stands: `guide/intro.emd` at `guide/intro.html`, a folder's `index.emd` at `guide/`. Old addresses are not forwarded. | Change links from other sites. To keep a folder's address, keep the page as `index.emd` in that folder. |
| The menu's first page was the home page; `+homepage` was not read | The page whose menu item carries `+homepage` is the home page. With no item marked, the first page is. | Mark the home page's item `+homepage`, or remove a mark you do not mean. |
| A page titled "Résumé and Café" was `r-sum-and-caf.html`; a title in Greek gave `section.html` | The page's name keeps its title's letters: `résumé-and-café.html`. | Change links from elsewhere to such a page. |
| A `<title>` written indented in a website's `<meta>` was not read, and the site was named "Enscribe" | The site shows that title in its bar and its tab. | Nothing, unless a script read the name "Enscribe". |
| A website with no title said "Enscribe" in its bar and in every tab | Its bar shows no title, and a page's tab says the page's own title. | Give the site a title in its main file's `<meta>`. |
| A page with no title in its `<meta>` was named by the first title in its file, a figure's or a box's; a `<meta slug=…>` anywhere in its text named it | It takes its menu label, in its name and its tab, and with no label its file's name; only the `slug=` of its own `<meta>` names it. | Give the page a title in its `<meta>`. |
| A page kept in a folder took every file of that folder into the built site | The build publishes only the files the pages show or link to, and the whole `assets/` folder. A table's data file, whose rows are written into the page, is not published. | Put a file that no page names, but that should be published, in `assets/`. |
| Two pages, or a page and a file the build writes, landing at one place: one was written over the other, with no warning | The build stops before it writes anything, and names both. | Rename one of the two. |
| A `<config>` after a page's item in the menu also set the site's settings | It sets that page's settings only. | Write the site's settings (`+editable`, `+sidebar`) above the menu. |
| A file the menu named twice was built twice | It is one page, and both items lead to it. Text written after the second item is not shown, and the build says so. | Move that text after the first item. |
| A menu item naming a file outside the site's folder (`../notes/page.emd`) was built | It is not built. The page shows that it failed, and the build says why. | Move the file into the site's folder. |
| A page named without its ending, `<item src="sub/page">`, read the files it names from the site's folder | It reads them from its own folder, `sub/`. | Name a file at the site's top from `/`: `/part.emd`. |
| `enscribe build --live` put each page in a folder named after its menu item (`home.emd/index.emd`) | The live folder holds each file at its own path, as the site's folder does: `home.emd`, `sub/page.emd`. Reader addresses such as `?page=home` stay the same. | Change a script that reads the live folder. |
| `<footer src="footer.emd">` in the main file: the built site showed no footer, and the live copy said "footer failed to load" | The footer shows on every page. A heading, a note or a numbered figure in it gets a warning. | Write the footer `<footer src="footer.emd" />`, and take such parts out of its file. |
| The live copy kept the default theme; a page's own theme was laid over the site's | The live copy takes the main file's theme. A page that sets its own theme, `theme=default` included, shows that theme alone. | Take `theme=` off a page that should follow the site. |
| A link to an id on its own page went to a later page that wrote the same id | It stays on its own page. | Nothing. The build warns of the id written twice. |
| `<config playground=https://… />` drew an "Open in playground" link | The setting is gone, and the run warns of a setting it does not know. | Remove it. `<config +editable />` in the main file gives every page its own editor. |
| `<a αρχή \| …>`, one lower-case word in another script, was an ordinary address | It links to the website's page of that name. Off a website it goes nowhere, with a warning. | For an ordinary link, write the file's name with its ending: `αρχή.html`. |
| `<a install \| the install page>` in a document that is not a website: no warning; with no words, it showed nothing | The run says the link goes nowhere. A link with no words shows `install`. | Write the file's name with its ending, or a full address. |
| A page titled "Not Found" was `not-found` on the live site and `not-found-2` on the built site; `<a not-found>` led to it live and nowhere when built | It is `not-found-2` on both sites. The live site's `?page=not-found` shows the site's "page not found" page, as the built site's `not-found/` does. | Link to it as `<a not-found-2>`, or give it a `<meta slug>`. |
| A book kept in its own file, `thesis.emd`, with a chapter "Thesis": the live site showed the chapter at `?chapter=thesis`, and on the built site a reference from another page led to the cover | The chapter is `thesis-2` on both sites, `thesis-2.html` and `?chapter=thesis-2`, and a reference leads to it. | Change a link to the chapter's live address. |
| A page whose title an included file wrote was named by its menu label | It is named by the title it shows. | Give it a `<meta slug>` to keep the old name. |
| A `<meta slug="Foo_Bar">`: the live site said nothing of the name it gave | Both sites say it, naming the page's file: `its <meta slug="Foo_Bar"> gives the name "foo-bar"`. | Write the name as it is kept: `slug=foo-bar`. |
| **Tables** | | |
| A JSON or YAML table showed `5.0` as 5, `010` as 10, `1e3` as 1000, and an empty value as "null"; a long number lost its last digits | It shows each value as you wrote it, as a CSV table does. | Write each value as it should show. |
| A YAML table with a type tag such as `!!int` | It shows no rows, and says why. | Remove the type tags. |
| A JSON or YAML table put a column named like a year (`2023`) first | Its columns keep the order you wrote. | Nothing; check the table. |
| A JSON or YAML cell holding a list or a map showed its items joined by commas, or "[object Object]" | The cell is empty, and the table names its row and column. | Write one value in each cell. |
| In a strict document, `**bold**` in a cell of a data table, an HTML table or a `<table md>` was bold | A cell reads as the rest of the document: no Markdown. | Write the tag: `<b \| bold>`. |
| `+parse-text` or `parse-columns` on a table loaded from a file did nothing; a data table's header row showed as typed | They read a file's rows too, and `+parse-text` reads the header row: `*Crop*` shows in italics. | Remove `+parse-text` where the cells should show as typed. |
| A row with more or fewer values than the header row; words after the bar of a table with `src=`: nothing was said | The run warns, and for the words says how to write a caption. | Even out the row. Write the caption as the run says. |
| `<table src=fig:data.csv />` read the file | A name with a `:` before its first `/` is a web address, and is not found. | Write the `:` as `%3A`: `fig%3Adata.csv`. |
| A stylesheet that names `caption.title` | A table's title is a `<p class="title">` inside its one `<caption>`. | Write `caption > .title`. |
| A dataset or a picture given one id in two `<data>` blocks: a page warning at the top said so | Only a run warning says it. The later one wins, as before. | Nothing; to keep one, remove the other. |
| **Citations and references** | | |
| `<ref @fig:cup>` | `<xref @fig:cup>`. `<ref>` gets the warning for a tag Enscribe does not know. | Search for `<ref` and write `<xref`. |
| `<config ref-prefix-fig="Fig." />` | `<config xref-prefix-fig="Fig." />`. The old name gets the warning for a setting Enscribe does not know. | Search for `ref-prefix-` and rename it. |
| `<ref @fig:off>` to a figure with no number showed "off", the end of its label | `<xref @fig:off>` shows the figure's title, where it has one (`title=`), and a short blank with a line under it where it has none. | Give the link its words: `<xref @fig:off \| the cup>`, or the figure a title. |
| The list of references held every work in the bibliography file | It holds only the works the document cites. | To list every work, write `<bibliography references-from=library />`. |
| A document that cited works and wrote no list got one at its end | It shows no list, and the run warns and says where to write one. | Write `<bibliography />` where the list should stand. |
| Every list had the heading "References"; `<config bibliography-heading=… />` set it | A list has a heading only when you give it a title. `bibliography-heading` is gone, and the run says what to write. | Write `<bibliography -listed \| References>` (without `-listed`, the contents list it). |
| `<bibliography />` written between two sections was moved after the last section | It stands where you write it, in the section above it. | To keep it at the end, write it after the last section's words. |
| In a book, a list with no title, written in a chapter or by the main file after a chapter's file, went to the end of the book | It stands where you write it, in that chapter. | Give it a title in the main file, `<bibliography \| References>`. In a book in one file, write `<book-part type=bibliography -numbered \| References>` before it. |
| A list written in a chapter, or in a chapter's file, held only that chapter's works | It holds every work the document cites. | Label the chapter and name it on the list: `<chapter #ch:one \| Otters>` … `<bibliography references-from=@ch:one />`. |
| `<bibliography type=hybrid>` did nothing | The list holds every work cited, and the run says the setting is gone. | Write two lists: `<bibliography />` and `<bibliography references-from=library />`. |
| A second `<bibliography />` showed nothing; every entry's address was `ref-KEY` | Every list is filled. A work's entry in a later list has the address `ref-KEY-2`. | Check links to `#ref-KEY` that mean a later list. |
| `<config citation-style=ieee />` or `chicago-author-date` was taken with no warning, and the page showed APA | The page still shows APA, and the run warns, naming `apa`, `vancouver` and `harvard1`. | Write one of those, or the path of a CSL file: `citation-style=styles/ieee.csl`. |
| A `<library>` holding a DOI or a Wikidata id was fetched from the web | It is not read, and the run says so. | Write the work's entry in BibTeX. |
| `<library src=/home/me/zotero.bib />`: a full path of your computer was read | The name is read from the project's folder, so the file is not found, and the run says where it looked. | Copy the file into the project, or name it by climbing out of the folder: `../../zotero.bib`. |
| A heading "Résumé" had the address `#sec:r-sum`; on a numbered page with its contents at the side, `#sec:1results` | `#sec:résumé` and `#sec:results`. Of two headings with the same words, the later one gets `-2`. | Change links from elsewhere. An id you write yourself never changes. |
| `<a href=#sec:nowhere>`: nothing was said | The run warns of a link to a place that no page holds. | Correct the address. |
| A citation key defined twice in the libraries: a page warning at the top said so | Only a run warning says it. The later definition wins, as before. | Nothing; to keep one, remove the other. |
| **Figures, notes, mathematics and boxes** | | |
| `<fig src=cup.png \| A cup>` read "Figure 1."; tables, equations, theorems, definitions, examples and minipages were numbered with no label; a table with no caption read "Table 1." | An item is numbered only with a label (`#fig:cup`), with numbering on for its kind, or with `+numbered`. A theorem with no number reads "Theorem." | Add a label, or write `<config +number-figures +number-tables +number-equations +number-theorems +number-definitions +number-examples +number-minipages />`. |
| A box, a remark or a proof with a label had no number, and a reference to it printed the end of its label ("one") | It is numbered, and a reference prints "remark 1". | Write `-numbered` on it to keep the 0.5.1 look. |
| `<note placement=foot position=margin>`: one of the two was dropped without a word | It is placed by `placement`, and the run says that `position` was not used. | Write one place: `position=foot`. |
| An `<endnotes />` with no notes to place showed nothing | It shows "No notes." where it stands, as a list of references that resolved no works shows "No citations resolved.", and the run warns once, at its line. | Take out an `<endnotes />` that has no notes to place. |
| `<$$ #eq:mass \| E = mc^2 $$>` or `<$ .key \| x $>`, written by hand or by `lift` or `enscribe import` | `<display-math #eq:mass>E = mc^2</display-math>`, `<inline-math .key>x</inline-math>`: a sign takes no settings. The old form shows KaTeX's red error, and a reference to its label is said not found; nothing says why. | Search for `<$$ #`, `<$$ -` and `<$ .`, and rewrite each as the named tag. |
| `$$x^2$$` in a sentence was a small formula in the line | It is a centred display, as `<$$x^2$$>` is. | Write `$x^2$` for a formula in the line. |
| `<eqnarray>` set its rows in pairs of columns | It sets three columns, right, centre and left, as LaTeX does. | Nothing; check that the rows line up as you want. |
| A stylesheet that names `<theorem data-name>`, `figcaption > p`, `figcaption.title` or the pieces of a note in the list of notes | A theorem's name is `<theorem-name>` in its label. A one-paragraph caption has no `<p>` and stands on its label's line. A figure's title is `<p class="title">`. A note in the list is one `<p>`. A captioned diagram stands in a `<figure>`. An item holding one paragraph has no `<p>`. | Change the stylesheet, for example `figure > .title` for `figcaption.title`. |
| The first note in `<minipage #mp:начало>` had the id `mp-note-1`; `#mp:x` and `#mp-x` gave their notes the same ids | Ids inside a box keep its id's letters: `mp-начало-note-1`. The later of two such boxes gets `-2`: `mp-x-2-note-1`. | Change links that point into such a box. |
| A `<title>` inside a `<theorem>` | The `<title>` is not read: it is shown as typed in the statement, and the run says that a `<title>` stands only in a tag that holds it. | Write the name as `name="…"` or as a `<name>` child. |
| An `<aside>` holding an `<aside>`, a `<dd>` holding a `<dl>`: the first closing tag of the name closed the outer one. A tag written where its place does not hold it (a `<config>` or `<library>` in a box, a heading in a note, a link in a link, a note in a note, a `<dt>` outside a `<dl>`) was read and then marked, moved or dropped; a closing tag with no opening tag went through as HTML | Tags written over lines pair in order. A tag its place does not hold is shown as typed, with a warning that names the place and where the tag stands; a closing tag with no opening tag is shown as typed, with a warning. | Move the tag where its warning says it stands. For a note inside a note, give that note a label and write `<xref @label>`. |
| In a line, `<b>a <b>b</b> c</b>`: the first closing tag of the name closed the outer tag. A `<title>`, `<config>` or `<meta>` in a sentence or a table cell was read, and a section tag in a sentence was marked | A tag in a line pairs with its own closing tag, and a closing tag in backticks is words. A tag that a line of text does not hold is shown as typed, with a warning. | Write the tag on a line of its own, or where its warning says it stands. |
| **Lists and code** | | |
| `` <` python \| x = 1 `> `` showed `x = 1` as Python | With a space after the back-tick, everything up to the closer is code: `python \| x = 1`. | Write the language right after the back-tick: `` <`python \| x = 1 `> ``. |
| `<code \| a\\b>` showed `a\b` | A backslash in `<code>` and the other tags that keep their words as typed is a plain backslash: `a\\b`. | Write one backslash. |
| Words after a code fence's language were ignored with no warning | The fence's first line is read like a code tag's opening. Words it cannot read, and a `caption=` or `title=` on a code block, are named in the run. | Caption a listing as the run says. |
| `- [ ] to do` drew a checkbox | It prints `[ ] to do` as typed. | No form draws a checkbox. |
| Words before a list's first item were lost; a heading in an item took in the rest of the list; `<li>` outside a list showed as `<list-item \| >` | Words before the first item stand before the list, with a warning. A heading in an item is an ordinary line, with a warning. `<li>` outside a list shows as written, with a warning. | Move such words and headings out of the list. |
| **The title block** | | |
| A stylesheet that names `meta[data-document-type]` | The title block is `<title-block>`. | Write `title-block`. |
| A `<title>` written at the top of the file, outside the `<meta>`, was on no page, and only the tab showed it | It heads the page. | Take it out if it was not meant to show, or move it into the `<meta>`. |
| `<author \| Jane Goodall>` gave bare text inside `<author>` | `<author><name>Jane Goodall</name></author>`. `lift` and `enscribe import --emd` write `<name \| Jane Goodall>` inside the author. | Change a stylesheet or script that reads the author's text. |
| `<license href=… \| CC BY 4.0>` in `<meta>` showed in the title block as bare words | It stands at the end of the page, under "Reuse", as a link. In the HTML it is the last child of `<article-back>` or `<book-back>`. | Change a stylesheet that styled it in the title block. |
| A heading inside an abstract was listed in the contents and had an address | It is not listed, and has no `#` link and no id unless you write one. | Give it an id if a link points to it. |
| **Import and export** | | |
| An export to Quarto or Pandoc wrote the list of references under a "References" heading | It writes the list's block with no heading. For a document with no `<bibliography />`, it writes `suppress-bibliography: true`. | Write `<bibliography \| References>` where the list should stand. |
| An export to LaTeX wrote biblatex's `authoryear`, `ieee` or `numeric` | It writes the style the page shows: `apa` by default. A numbered CSL file goes out as `vancouver`, any other as `authoryear`, with a warning. | Set `citation-style` to the style you want. |
| Every theorem went to LaTeX numbered, and to JATS with a `<label>` | An unnumbered statement goes to LaTeX as `theorem*`, and to JATS with no `<label>`. | Label the statement, or turn on numbering for its kind. |
| An export wrote `<eqnarray>` as `aligned` | It writes `\begin{array}{rcl}`. | Nothing. |
| A book with `<part>` exported | Quarto and Pandoc get each part as an unnumbered chapter. LaTeX gets a reference to a part or a chapter as `\ref`. | Nothing. |
| An import wrote `<config bibliography-heading=… />` | It writes `<bibliography />` where Pandoc places the list, titled from the heading above it. | Nothing. |
| `enscribe import-jats` numbered every figure, table and equation | It numbers an item only where its `<label>` gives a number. An import from LaTeX writes one `<config>` line that numbers as LaTeX does. | Nothing. |
| **The command line** | | |
| Node.js 22 | Enscribe needs Node.js 22.12 or later. On an older Node 22, npm warns at install, and a page whose music is drawn at build time stops. | Install Node.js 22.12 or later. |
| `enscribe lift` and `lower` wrote a code block as a Markdown fence, `@fig:x` in quotes, a link with `href=`, on/off settings bare, and a box holding a `$$` formula as `<aside \| <$$x^2$$>>` | They write `` <``` python \| `` with the code on the lines after it, values without quotes, a `\|` only where needed, `<a https://… \| words>`, on/off settings with their sign, and the box's tags on lines of their own. Both print a render's warnings. | Change a script that reads their output. |
| `enscribe build` printed none of a render's warnings; an unknown escape such as `\q` was marked on the page only | `render` and `build` print these warnings in the terminal, each with its line. | Change a script that expects a quiet run. |
| Lines beginning `[enscribe] warning:`, `enscribe build (website):` or `enscribe build (--live):` | Each is a line of the run, under its file, counted in the summary. | Change a script that matched those words. |
| `enscribe lift` wrote `<note placement=foot>` and `<xref target=sec:a>` | It writes `<note position=foot>` and `<xref @sec:a>`. | Nothing: the page is the same. |
| A Markdown link, picture or footnote shown as typed, `<img>`, `<h1>`, a ```` ```{r} ```` block or a `\label` in mathematics: nothing was said | The run says so once in each file, and says what to write. | Write what the tip says. |
| A message about a chapter's file named the main file; one about `/parts/intro.emd` or `parts/my%20intro.emd` named it so | Each message names its file from the folder the command was given: `book/ch1.emd`, `paper/parts/intro.emd`, `paper/parts/my intro.emd`. The page's record of warnings (`data-enscribe-diagnostics`) names no folder of your computer. | Change a script that reads the messages or the record. |
| An error Enscribe did not expect printed a page of program detail | It prints one line. `ENSCRIBE_STACK=1` prints the detail. | Set `ENSCRIBE_STACK=1` when you need it. |
| A missing file was said in several ways: "no such file or directory", "HTTP 404 Not Found" | Every message says `file not found` or `folder not found`. | Change a script that matches the old words. |
| `--pandoc-time` took any whole number above zero | It takes a whole number of seconds from 1 to 86400. | Give at most 86400. |
| A picture whose path climbs out of the output's folder (`../../pics/a.png`) was written outside it | It is not copied, and the run names it. | Keep pictures inside the project's folder. |
| **For code that uses the library** | | |
| `renderLiveArticleEditView`, `renderLiveChapterEditView`, `renderLiveChapterPreviewBody`, `enscribeListStructuring` and `ENSCRIBE_SOURCE_HANDLERS` from `@enscribejs/enscribe`; `readTableData`, `parseTableData`, `buildTableBodyHast` (`…/interpreter/handlers/table`); `FRAMEABLE_LIFTABLE`, `getFrameableLiftSpec`, `isFrameableLiftable` (`…/core/frameable-elements`); `booleanValuesOf`, `configValueSpellings` (`…/interpreter/lib/config-options-doc`) | Gone. | Remove the import. |
| The shell writers' `headExtra` option; `composeWebsiteShellPage`'s `playgroundHref`; `collectDslNames`' second argument; `loadRows`' `complete` option (`@enscribejs/ehtml/interchange`) | Gone. `loadRows` holds every converter to its whole table. | Remove them from the call. |
| `…/interpreter/plugins/ref-resolution`, `enscribeRefResolution`, `…/core/ref-prefixes`, `harvestCrossRefRegistry`, `ENSCRIBE_CROSSREF_REGISTRY` | `…/interpreter/plugins/xref-resolution`, `enscribeXrefResolution`, `…/core/xref-prefixes`, `harvestXrefRegistry`, `ENSCRIBE_XREF_REGISTRY` | Rename them. |
| In the HTML, a cross-reference's class `ref` (`ref-error`), `data-ref-type`, `data-ref-format`, `??ref: fig:none??`, the message kind `ref:target-not-found`; the vocabulary entry `ref` in `@enscribejs/ehtml` | `xref` (`xref-error`), `data-xref-type`, `data-xref-format`, `??xref: fig:none??`, `xref:target-not-found`; the entry `xref`. Fewer kinds are numbered by default in the vocabulary. | Rename them. |
| `assign({ position })` in `…/core/registry.js`; `onCollision` given `position` | `assign({ node })`, and `onCollision` is given `node`. A call with `{ position }` gets no error, but its entry has no position. | Pass `{ node }`. |
| The parser's tree (`@enscribejs/enscribe/parser`) read the emphasis, code and tags in a Markdown table's cell | A cell holds its words as one piece of text: `\| *a* <b \| x> \|` gives `*a* <b \| x>`. | Run the whole pipeline (`buildEnscribePipeline`) to have a cell read. |
| `liftToCanonicalMdast` gave a formula written between two `$$` lines alone | The formula stands in a paragraph of its own. | Change a script that expects it alone. |
| `WEBSITE_NAV_CSS`, `SHELL_ACTIONS_CSS` and `WEBSITE_SHELL_CSS` | `websiteNavCss()` and `shellActionsCss()`; `WEBSITE_SHELL_CSS` is gone. | Call the functions. |
| `buildSingleFile` and `buildLiveFolder` printed their warnings and took `warn`; `discoverWebsitePages` returned the list of pages | They print nothing, and their result's `record` holds what they say; `discoverWebsitePages` returns `{ pages, title }`. | Read the `record`; take `pages`. |
| `file.data.enscribeConfig` gave an on/off setting as `'true'` or `'false'` | `true` or `false`. | Compare with the values. |
| In `@enscribejs/ehtml`, `expands_to` was a string, `book-part type="chapter"` | `{ tagname: 'book-part', kwargs: { type: 'chapter' } }` | Read its fields. |

### Writing a book

- In a book, a part (`<part>`) holds the chapters after it, as LaTeX's `\part` does: in a book that numbers its headings, its heading reads "Part I", and the chapters are numbered straight through the book; the contents and the chapter list show them under it. A part's page shows its heading and its own text, and a figure there counts on with the chapter before it. In 0.5.1, a part took a chapter's number, every chapter after it was numbered one higher, and its chapters stood beside it on the page, in the lists and in the HTML.
- A chapter, a section or another part kept in its own file with no title has none: where the book numbers its chapters, its number stands alone, and a `<title>` in the file's `<meta>` gives it its title. Nothing is said, since it is not a mistake. In 0.5.1, it was headed "Title Missing", and its page was `title-missing.html`.
- A book with no title shows none: its cover has no title, built and live. The link back to its cover above a chapter's list, and the first chapter's "previous" link, name the cover by the book's file name. A chapter page's tab names the chapter alone, and the cover's tab the book's main file (on a website, its menu label, as for a page with no title). In 0.5.1, the book was called "Book" on its cover, in its chapter list and in every tab.
- In a book whose figures are numbered by chapter, every numbered kind counts within its chapter, and one in an appendix carries the appendix's letter ("Figure A.1"). One in a chapter left out of the numbering (`-numbered`) counts on with the chapter before it, and the chapters after it keep their own numbers. In 0.5.1, an appendix went on with the last chapter's number ("Figure 2.3"), every chapter after a `-numbered` one carried the next chapter's number ("Figure 3.1" in the chapter headed 2), and boxes counted through the whole book; `<config counter-reset-scope=none />` gives one count through the book. Cross-references, the JATS export and the LaTeX export's counters (`\newtheorem{remark}{Remark}[chapter]`) carry the new numbers.
- An include, `<include src=part.emd />`, is followed only on a line of its own, outside any tag, quotation or list item. One written inside a box, a quotation, a list item, a line of text or a minipage shows a box where it stands, with one sentence, the same everywhere, and the run says it once, with its line (`include:not-followed`); in 0.5.1, it showed as typed and was called an unknown tag, and in a minipage the box said that an include is not allowed there. A `<section src>` or `<chapter src>` written inside a tag keeps its heading, with the box of a file that cannot be read after it, saying the same sentence; before, its file was left out and nothing was said.
- A file name that starts with `/`, such as `/img/plot.png`, is read from the project's folder (the folder of the article, the book's main file or the website's main file), in every file and on every page. A full path of the computer, such as `/home/me/zotero.bib`, is not read: copy the file into the project, or name it with `../`.
- A link to a file, written in a chapter kept in a folder, leads to the file in that folder: `<a notes.pdf | the notes>` in `ch/one.emd` links to `ch/notes.pdf`, on the page and in the JATS export. Before, the link was read from the book's main file's folder, and the build said "file not found". A link to a page of a website, to a place, to a web address or to a file from `/` is as before. Link to another chapter with `<xref @ch:two>`, since `<a two.html>` there is read from the chapter's folder too.
- A picture named in a chapter kept in a folder is found in that folder wherever the chapter names it: in a cell of a table written in HTML, in a caption a table carries, in the rows of a `<table md>` and in a box. In 0.5.1, those were looked for beside the main file. A tip and a message about a file a chapter names quote the name as the chapter writes it (`<fig src=mug.png | …>`, `could not load data.csv`), and a tag the page shows as typed shows it so; before, they named it from the main file's folder (`ch/mug.png`). A name in a cell of a CSV, TSV or JSON table is still looked for beside the main file.
- A part named by a web address (`https://…`, or `//` and a host) is not read from the web, on any page Enscribe makes: an `<include src=…>`, a section's or a chapter's `src`, and a website's page or footer. The page shows a box in its place (a website's page shows the page that could not be loaded), and the run says to download the file into the project and name it there. In 0.5.1, a live folder, a one-file page and the editor fetched such a part and showed it, while the command line said "file not found", and a live copy of a website skipped such a page with the same words.
- A file name is read as a web address is: `my%20notes.emd` is the file `my notes.emd`, and a tail such as `?v=2` or `#intro` is not part of the name. A name with a `:` before its first `/`, such as `fig:data.csv`, is written `fig%3Adata.csv`.
- A part whose name names no file, with nothing before its fragment or query (`<include src="#x">`, `src="?q"`, `src="./#x"`, `src="/"`, and a website's `<footer src="#x">`), is not read, on any page: the box and the run say that the name names no file, and to write the part's file name. In 0.5.1, the command line said "illegal operation on a directory", and a live page read the page itself as the part.
- A loop of includes back to a file through another of its names (`/notes.emd`, `notes.emd?v=2`) is caught the first time it comes back.
- A book's cover is the first page of its reading order: its "next" link and arrow lead to the first part, whether or not it shows the list of chapters. In 0.5.1, a cover with its list of chapters turned off had no link.
- A book's text keeps one width and one place on every page, whichever lists it shows: a list turned off leaves its margin empty, and margin notes widen the right margin. In 0.5.1, the text changed width between pages.
- A book's chapter arrows (‹ and ›) stand in the gaps beside the text, sized to fit them, and stop at the end of a short page. In 0.5.1, they were fixed in the middle of the window and could cover the text and the lists.
- In a book cut into pages or read live, a note's number and a reference to the note (`<xref @note:dawn>`) lead to the page that holds the note.
- In a book that collects its notes in one chapter (`<config note-scope=document />`), cut into pages or read live, the arrow beside each note leads back to the note's number in the chapter that marks it.
- A book with no chapter yet, built as separate pages, is built as its cover, with one warning. In 0.5.1, the build stopped and wrote nothing.
- In a book with its cover off and a preface or an appendix but no chapter yet, the words written before that part stand at its head.
- In every list of contents, the `--toc` sidebar included, a space stands between a number and its title: "1.1 Aerial Transects", where 0.5.1 showed "1.1Aerial Transects".
- A book built as one page with `--toc --chapter-nav` shows each chapter's links to the previous and next chapter once.
- A chapter or an appendix whose id has no colon, such as `#intro`, gets no duplicate-id warning; in 0.5.1, it got a false one.
- A book built as one page per chapter keeps every word of a chapter whose words hold a `book-part` tag written as raw text, in a heading, a picture's description or a drawing's words. Before, such a page was empty, or a closing tag ended the chapter's page there, with no message of its own; the book built as one page showed them.
- A chapter's page shows its text when a heading or a picture's description holds the word `<book-part>`; in 0.5.1, such a page was empty.
- A book built as one page per chapter keeps every word of a chapter whose words hold a `book-part` tag written as raw text. In 0.5.1, a closing tag ended that chapter's page there, and an opening one inside a drawing's words left the page empty, with no message.
- Every page of a book built as one page per chapter, the cover too, carries what its words need, as the book built as one page does: the theme given to the build (`enscribe build book.emd --theme tufte`), the style of strict mode's marks, the preview a reader sees on pointing at a note or at a cross-reference to a place on the same page, and what draws a diagram. A chapter shown in the live book or on a website shows the preview and strict mode's marks too. In 0.5.1, such a page drew no diagram, showed no preview and had no style for strict mode's marks, and a theme given to the build reached no page.
- A citation on a chapter's page of a book built as one page per chapter shows the work it cites when the reader points at it, as the book built as one page does: the page carries the entries it cites, hidden. A cross-reference to a place on another page, another chapter's or a website's other page, shows the place when the site is served, as Quarto's preview does; a page opened from the disk shows none. In 0.5.1, neither showed a preview.
- A heading that holds a note is listed by its title alone, in the contents and in a chapter page's tab; in 0.5.1, the note's number ran into the title ("A heading1").
- A chapter, a part, a section or a glossary kept in its own file, with no number and no title, is listed by its file's name; before, "Untitled".
- A chapter, a part or a section written closed around its text (`<chapter>`, its text, `</chapter>`) holds that text,
  and what follows the closing tag up to the next tag of its level, as `<chapter | Title>` would. A `<title>` written between
  the tags is its title; with none it has no title. The run warns that the tag is not closed in an `.emd` file and
  that its closing tag is ignored, and shows how to write it. Before, the text ran together into the heading, a
  figure stood inside it, and a `<title>` written there gave a second heading, with no warning. One paragraph between
  the tags, or a `<title>` alone, is still the title, with no warning, and a glossary still holds its entries. `enscribe lift` and `lower`
  write such a tag with a bar.

### A website

- A website's page is built where its file stands, as in Quarto: `guide/intro.emd` at `guide/intro.html`, a folder's `index.emd` at the folder, and a page written in the menu at `<name>.html` beside the main file; the home page stays at the site's top. In 0.5.1, the address came from the page's place in the menu, so pages in a menu group move, and old links to them are not forwarded.
- A page's file name keeps the accents and the scripts of its title: "Résumé and Café" is `résumé-and-café.html`, where 0.5.1 wrote `r-sum-and-caf.html`, and a title in Greek gives a Greek name, where 0.5.1 wrote `section.html`. A page's own `<meta slug>` keeps them too. A name made only of the letters a to z and digits does not change; a link from elsewhere to a page whose name changed needs its address changed.
- A page name made from a very long title is cut at a word within 80 characters and 200 bytes, and the run says so; a heading's address, a `<meta slug>` and an id stay whole. In 0.5.1, a title of about 250 letters stopped the build with "could not write". A name leaves out characters that show nothing, and a chapter titled only with signs (—) is named from its id.
- A `<title>` written indented in a website's `<meta>` is read as the title: the site shows its own name in its bar and its tab. In 0.5.1, the site was named "Enscribe".
- A website with no title shows no title in its bar and no empty link there, built and live; in 0.5.1, the built site said "Enscribe" there and in every tab.
- A website's page is named by the `slug=` of its own `<meta>`: a `slug=` shown in a code block or a code span is the page's words, and a quoted `slug="My Page"` is read whole. In 0.5.1, a `<meta slug=…>` anywhere in the page's text named it.
- The home page is the page whose menu item carries `+homepage`, as in `<item +homepage src=welcome.emd | Welcome>`; with no item marked, it is the menu's first page, as in 0.5.1. The built site writes it at its top, the live site shows it at its own address, and the site's name links to it. With two items marked, the first is the home page, and the build says so.
- A footer written once in the main file, `<footer src="footer.emd" />`, shows under every page, built and live, and its links, pictures and cross-references work from every page. In 0.5.1, the built site showed no footer, and the live copy said "footer failed to load".
- A footer that holds something that belongs to one page (a heading, a note, a numbered figure) gets one warning.
- A website's footer whose file stands outside the site's folder (`<footer src="../footer.emd" />`) is not read: every page shows the footer's marker, and the build says that its file stands outside the site's folder, as it says of a page. Before, the built site and a page's one-file copy showed it, and the live site showed the marker. A footer that is not shown is said in one sentence on the built site, in the live folder's build, on the live site and in a one-file copy: `<footer src="…">: <why> — every page shows the footer's marker`. Before, each said it in its own words, and the live site's named no file.
- `<config +editable />` in the main file lets a reader edit every page in the browser, and the build publishes each page's source beside it, comments included, with the files it reads, and says so. `<config playground=… />` is gone and gets the warning for an unknown setting; in 0.5.1, it drew an "Open in playground" link.
- A footer whose file stands outside the site's folder (`<footer src="../footer.emd" />`) is not read: every page shows the footer's marker, and the build says that its file stands outside the site's folder. A footer that is not shown is said in one sentence, the same on the built site, in the live folder's build, on the live site and in a one-file copy: `<footer src="…">: <why> — every page shows the footer's marker`.
- `<config +editable />` in the main file lets a reader edit every page in the browser, and the build publishes each page's source beside it, comments included. `<config playground=… />` is gone and gets the warning for an unknown setting; in 0.5.1, it drew an "Open in playground" link.
- The build publishes only the files the pages name, and the whole `assets/` folder, so a file that no page names goes in `assets/`. In 0.5.1, a page kept in a folder of its own took that whole folder with it.
- The build stops before it writes anything, and names both files and what can be done, when two pages would be written at one place (a page written in the menu named `about` and a page's file `about.emd`; two books in files beside each other whose chapters share a title), or a page's file at the place of a file the build writes itself: a page's `index.html` that the page links to beside its own file, or, in a live folder, one of Enscribe's own (`default.css`). Before, one was written over the other, with no word.
- A `<config>` written in the menu after a page's item sets that page's settings, not the site's. Write the site's settings, such as `+editable` and `+sidebar`, above the menu. In 0.5.1, such a `<config>` set the site's settings too.
- A file the menu names twice is one page, and both items lead to it. The menu's text after the second item is not shown, and the build says so.
- A page that the main file names in a folder without its ending, `<item src="sub/page">`, reads its files from its own folder, `sub/`, built and live, as it does when named with its ending. In 0.5.1, it read them from the site's folder (`<include src=part.emd />` in it read the site's `part.emd`), and a book named so could not load its chapters; to read a file at the site's top, name it `/part.emd`.
- The live folder (`enscribe build --live`) holds every file at its own path, as the site's folder does: the page `home.emd` at `home.emd`, `sub/page.emd` at `sub/page.emd`, and the files each page names beside it. In 0.5.1, each page stood in a folder named after its menu entry (`home.emd/index.emd`), with its files inside that folder, and a page that included another page's file from `/` stopped the live build ("that path is a directory"). A page given as a folder (`guide/index.emd`) stands where it stood; the reader's addresses (`?page=home`) do not change.
- The live folder holds every file a page reads, shows or links to, the site's icon, and the files fetched from the web, so its pages show their pictures and work with no network. It names each file a page needs that is missing, and goes on.
- The live copy takes the theme, `text-width` and `+wide` that its main file sets, as the built site does. A page that sets its own theme shows that theme alone, built, live and in a one-file copy; in 0.5.1, live pages kept the default theme.
- `enscribe build` of a website takes `--site-url <address>`, where the site is published, and `--one-file <slug>`, which writes that page again as one file whose links lead to the published site. The one-file copy shows the footer, the menu's text for the page, and the numbers of figures on other pages. In 0.5.1, it showed neither the footer nor the menu's text, and a reference to a figure on another page, in a page that includes another file, showed `??xref`.
- A one-file page (`--single-file`, or a website's `--one-file` copy) carries each picture it shows from a web address, so it shows the picture with no network. The build says which pictures it could not carry.
- `enscribe build` of a website fetches a library or a citation style named by a web address once for all its pages. In 0.5.1, each such page showed its citations as missing.
- A link can go to a place on another page: `<a install#sec:windows | the Windows steps>` goes to the page `install`, at `sec:windows`. A link to a place that no page holds gets a warning.
- A link or a cross-reference to an id that its own page's author wrote stays on that page, even when a later page uses the same id. In 0.5.1, it went to the later page. A link from a third page still goes to the later page.
- A link to a page by its name, such as `<a install | the install page>`, gets a warning in a document that is not a website, because only a website's pages have names.
- A link whose address is one lower-case word in any script, such as `<a αρχή | …>`, links to the website's page of that name, as a word of the letters a to z does.
- On a phone (a window under 900 pixels wide), the top bar is one row with a menu button, which shows the pages and groups in a column. In 0.5.1, the bar wrapped onto several rows, and a group's list could run past the window's edge.
- In a wide window, a menu group's list opens when the pointer moves onto its name. A click keeps it open, and Escape closes it.
- On a website with a sidebar, in a wide window, the sidebar stands at the window's left edge, and the page takes the rest of the window. A page shows three columns only where the space beside the sidebar can hold them.
- A heading reached by its address stands below the top bar, and in a narrow window the bar scrolls away. In 0.5.1, the bar could cover the heading.
- A book on a website with its list of chapters turned off (`chapter-nav=false`) shows each chapter's text in the wide column, with its sections listed to the right.
- A page in a menu group whose title has no letter from a to z, such as `Ελληνικά`, or in a group with no title, links to the other pages correctly. In 0.5.1, its links went up one folder too many.
- The site's name, the bar's links and the menu's items keep their colours after the reader has opened their pages. A link in a page's text still takes the visited colour.
- A built site links only the icons that its `assets/` folder has. A shared link shows the site's own picture only when the build has `--site-url` and the site has `assets/icon-512.png`.
- A site that does not ask for the editor carries none of the editor's files.
- A page's description, which search engines and shared links show, is the first paragraph of the page's own text.
- `enscribe build` writes only into its output folder: a picture that would land outside the built site, such as `../../pics/a.png`, is named in the run and not copied.
- A picture that a page in a folder names with `../`, such as `../logo.png`, is the file it names, on the built site as in the source.
- A page whose file is missing shows as failed at the place its name points to. A page whose file is outside the site's folder is not built: it is shown failed beside the main file, and the build says why. Before, both stood in folders named after their titles, and the second was read from outside the site.
- The link on a website's not-found and failed pages reads "Go to the home page", where it read "Go to the first page". A failed page that stands at the site's top shows it too, as the live site does; before, it showed none.
- A page that cannot be read is named by its menu label, and a second page with the same label gets `-2`, built and live alike. Each name collision is reported once. Before, the built site gave the later page the same name, so both items, and a link by that name, led to the later page; the live site could give the failed page another name than the built site did, and say nothing.
- When a website page named by its label in the menu (one written in the menu, or one that cannot be read) is renamed for a collision, the build says to give it another label in the menu. Before, it said to give it a `<meta slug>`, and it named a page written in the menu as "undefined".
- Beside a page built from its own file, its editor's source and its one-file copy are named after it: `about.enscribe-source.json` and `about.one-file.html` beside `about.html`. Beside a folder's page they keep their names (`enscribe-source.json`, `<slug>.html`).
- A page of a built website keeps the strict mode it sets when the menu has text after its item. In 0.5.1, that text turned the page's strict mode off.
- A website shown live prints its warnings in the browser's console, each with its file and line.
- A picture marked `.logo`, and a website's icon whose `<meta>` is marked `.logo`, is drawn light on a dark page.
- A word a tag takes in place of a setting can be written with the setting's name: `<table format=csv>` is
  `<table csv>`, and `<list type=ordered>` is `<list ordered>`. `enscribe lift` writes the word.
- In `@enscribejs/ehtml`, the vocabulary says where each tag may stand: beside `source_position: inline`, `top` for a
  tag that stands only at the top of a file (`<meta>`, `<config>`, `<data>`), and `named` for one that stands only in
  a tag whose entry names it (a `<caption>`, a `<dt>`, an `<affiliation>`). `contains: [opaque]` marks each tag whose
  words are not read as Enscribe (code, a formula, data), and `content.excludes` names the tags a tag may never hold
  anywhere inside it: a link and a cross-reference hold neither, and a note holds no note. A holder's entry names the tags an author writes in it: `<list>` holds
  `[block, li]`, and `<meta>`, a section, a chapter and a glossary name their own title tags. No page changes.
- In `@enscribejs/ehtml`, `content.becomes` says where a tag's words are a document of their own: `pages` for `<nav>`
  and `<nav-group>`, `document` for `<article>` and `<book>`, beside a `<minipage>`'s `sealed-subdocument`. The
  examples of `<summary>`, `<dt>`, `<dd>`, `<date>` and `<glossary-entry>` show each in the tag that holds it.
- A list of references names which works it holds with `references-from`: `anywhere`, the default, for every work the
  document cites; `@` and the label of a section, a chapter, a part or a titled list, for the works cited inside it,
  numbered from 1 there; `@` and the label of a library, `<library #mine>`, for every work of that library, each with
  the number it has in the document; `library` for every work of every library, cited or not. A label that names
  nothing, or something else, gives a warning, and the list shows no work. The page writes the value on the list,
  `data-references-from`. An export to Quarto, Pandoc or LaTeX writes a list named to a place or a library as its
  format's one list of every work cited, and says so; the JATS file holds one list of every work cited.
- A list of references can carry a title of its own: `<bibliography | Cited Works>`, or
  `<bibliography>Cited Works</bibliography>`. The title is a heading, listed in the contents unless the list carries
  `-listed`, with no number unless it carries `+numbered`; in eHTML it is the list's `<emd-title>`. A titled list a
  book's main file writes outside a chapter stands in a chapter of its own, titled by the list's title.
- A list of references written in a table's cell is not shown, and the run says so (#1090). Before, the cell showed
  an empty list and the run warned that the document had no list.
- A page you can edit has three buttons: View, Edit and Side by side, on an article and on a book's chapter. Switching
  does not load the page again, and the next page opens the same way. While you edit, a page shows the text it takes
  from other files. On a website, a change stays in the browser tab until the tab is closed or the page is loaded
  again, and the page says "Changed here only". Before, a live page had an Edit/Read button that loaded the page again
  and dropped a change, Source and Preview tabs, and a layout button.
- Every page of a website can be edited in the reader's browser when the website's main file has `<config editable
  />`. The build then publishes each page's source beside it, comments included, with the files it reads, and says so.
- The editor colours the source as Enscribe reads it, so the colours and the page agree. A tag left open has a wavy
  red line under it, and a tag Enscribe does not know a dotted one. Enscribe's own marks are one grey, your words keep
  their strength, and code reads as code. A theme can set the editor's colours, with a light and a dark value each. A
  code box marked `enscribe` on a page takes the same colours.
- Every heading has an address, and a `#` beside it links to it. The sign shows when you point at the heading or reach
  it with the keyboard, and always on a phone. `<config heading-links=false />` turns it off.
- A picture's `width` sizes it on the page: `width=50%` is half the column, and `5cm` or `300px` is that length, never
  wider than the column. `align=left`, `right` or `full-width` places it. Before, the page ignored both. A width the
  page cannot read is named in the run.
- Two settings set the text's width. `<config text-width=46rem />` makes the lines of text exactly that wide (also in
  `px`, `em`, or `ch` for a count of characters); the reader's own text width still wins. `<config wide />` lets the
  text take each margin where no list and no margin note stands, on every page of a book. In a website's main file,
  each sets every page of the site, and a page can set its own. Before, only the theme or the author's own CSS set the
  width, and an empty margin stayed empty.
- A caption, title or theorem name written as a setting (`caption="…"`) holds what any text holds: mathematics,
  emphasis, code, links, references, citations and notes. A `<caption>` written first inside a table, a drawing, a
  diagram or a minipage is its caption, also on the same line as the rest. Before, Enscribe asked for `caption="…"`.
- A dataset can be kept in a file: `<dataset #harvest src=harvest.csv />`.
- `enscribe build` of a website takes `--site-url <address>`, where the site is published, and `--one-file <slug>`,
  which writes that page a second time as one file whose links lead to the published site.
- A website's one-file copy of a page (`--one-file`) shows the site's footer and the text written after the page's item
  in the menu, as the built page does. Before, it showed neither.
- In a website's one-file copy of a page that includes another file, a reference to a figure on another page shows its
  number. Before, it showed `??xref`.
- In the editor on a live website or on a built page, a link to a place the page has just been given stays on that page.
  Before, it went to another page that held a place of that name when the site was opened.
- `<a … +download>` makes the browser save the linked file instead of opening it.
- `enscribe build --live --assets inlined` of a website says whether its pages draw a diagram: "(it needs no network)" or "(it needs no network, except to draw its diagrams)". Before, it said "(it needs no network, except to draw a diagram if a page has one)", as it read no page.
- A menu entry with no label shows its page's title, else its file's name; before, it was an empty link. A page with no title takes its menu label in its tab, else its own file's name; before, the tab began with " — ", said the site's main file, or said the page's address. A menu group with no title says "Untitled" in its dropdown; before, the dropdown had no words. Only a book's cover takes the website's name in its tab when the book is the home page; before, its chapters did too.
- The built site and the live site name every page by one rule, from the page as it shows: its `<meta slug>`, else its title, one an included file writes too, else its menu label, else its file's name. Before, each site read the page's file once more for its name, and an included file's title did not name it. A link to a page by its name, with no words of its own, shows the page's title, else its menu label, else its file's name (`Field Notes` for `Field Notes.emd`); before, the last of these was the page's name (`field-notes`).
- What a website's build, or its live page, says of a page's name is one sentence on both, about the page's file: a name another page has already, a `<meta slug>` written another way, a name cut from a long title. Before, each said these in its own words, and the live page named no page.
- The name `not-found` is the site's "page not found" page's on both sites, so a page titled "Not Found" is `not-found-2`, and the live site's `?page=not-found` shows the "page not found" page. Before, the live site named that page `not-found`.
- A book kept in its own file whose chapter shares the file's name, `thesis.emd` with a chapter "Thesis", has that chapter at `thesis-2` on both sites, and a reference from another page leads to it. Before, the built site's reference led to the cover, and the live site named the chapter `thesis`.
- What a link to a page by its name says is said at the link's line, under its page's file, by the built site, the live site and a one-file copy (a book's when its chapter is written): ``the link to the page `notes` goes nowhere: no page of the site has that name``, and a sentence for a link to a name made from a page's title. Before, the built site said these among the build's own warnings, and the live site and a one-file copy on the console, each in its own words, with no line.

### Tables

- A table that loads a file takes its format from the file's ending (`.csv`, `.tsv`, `.json`, `.yaml`), so `<table src=yields.csv />` shows its rows. In 0.5.1, it drew an empty table and said nothing.
- A table written in JSON or YAML shows each value as you wrote it (`5.0`, `010`, `~`), where 0.5.1 showed 5, 10 and "null". A YAML table with a type tag such as `!!int` shows no rows and says why.
- A table written in JSON or YAML keeps its columns in the order you wrote them, a column named like a year (`2023`) included. In 0.5.1, such a column came first.
- A cell of a JSON or YAML table that holds a list or a map is empty, and the table says which row and column. In 0.5.1, it showed the items joined by commas, or "[object Object]".
- A date in a YAML table shows as you wrote it, `2024-01-01`. In 0.5.1, it showed a date and time in the computer's time zone, a day early west of UTC.
- A value in quotes in a CSV file can hold a comma, a line break or a doubled quote. In 0.5.1, a line break started a new row.
- A row with more or fewer values than the header row shows as written, with a warning. Every problem with a table's data is reported under the table and in the terminal.
- A dataset can be kept in a file: `<dataset #harvest src=harvest.csv />`.
- `+parse-text` and `parse-columns` work on rows from a file or a dataset, and `+parse-text` (or `<config +parse-data-tables />`) formats the header row too: `*Crop*` shows *Crop*. In 0.5.1, they did nothing on such rows.
- The colons under a Markdown table's first row (`:---`, `:---:`, `---:`) align its columns, on the page and in the JATS, Quarto and LaTeX exports. A cell of an HTML table with `align="right"` shows on the right; in 0.5.1, neither had any effect.
- A `<caption>` written first inside a table is its caption, also when it stands on the same line as the rows.
- In a data table that shows formatting, and in a table written in HTML, a cell that begins like a heading, a list item or a quotation shows as typed: `# of plots`, `- none`, `>65 years`.
- A figure written in a table's cell is numbered in a document that numbers by chapter or by section, and a reference to it works.
- A stored dataset or picture named in a table's cell, such as `<fig src="@pic" />`, shows as it does in a paragraph. In 0.5.1, the cell stayed empty, or the picture's path was `@pic`.
- A box (`<minipage>`) written in a table's cell or caption shows its words, and its notes where the cell can hold them. In 0.5.1, it showed only its label, "Minipage 1.".
- A note, an id or a link in a table's cell inside a minipage leads where it should.
- A box (`<minipage>`) with no id, in a cell of a table written in HTML, is named by where it stands, so the ids of its notes change (`mp-l4c9-note-1`, where 0.5.1 gave `mp-note-1`).
- A table written in HTML says what it does not show. A table with `src=` and words after the bar says that those words are not shown, and how to write a caption.
- A Markdown table with `src=` (`<table md src=rows.md />`) gets a warning that says to put the whole table, its `<table md>` tag too, in the file, and to bring the file in with `<include>` on a line of its own.
- In the HTML Enscribe writes, a table's title is a `<p class="title">` inside its one `<caption>`, and the label and caption follow it there in a `<div>`. In 0.5.1, the title was a second `<caption class="title">`, which HTML does not allow. The page looks the same; in a link's preview the title looks as a figure's does. A stylesheet that names `caption.title` needs `caption > .title`.
- A dataset or a picture given one id in two `<data>` blocks gets a run warning and no page warning: the later one wins, and nothing on the page needs fixing. In 0.5.1, a page warning at the top said so too.

### Citations and references

- Enscribe shows a list of references only where you write `<bibliography />`, and it warns a document that cites works but has no list: the warning says where to write it, and, with a numbered style such as vancouver, that a citation's number names nothing without the list. In 0.5.1, such a document got a list at its end.
- A list holds only the works the document cites; `<bibliography references-from=library />` lists every work of the library. In 0.5.1, the list held every work in the bibliography file.
- A list of references has a heading only when you give it a title: `<bibliography | References>`, or `<bibliography -listed | References>` to keep it out of the contents; `<bibliography>Cited Works</bibliography>` gives a title too. The title is a heading, with no number unless the list carries `+numbered`; in eHTML it is the list's `<emd-title>`. In 0.5.1, every list showed "References"; `<config bibliography-heading=… />` is gone, and a document that sets it is told what to write.
- A list holds every work the document cites, wherever you write it. To keep a list to one chapter's works, name the chapter: `<bibliography references-from=@ch:one />`; in 0.5.1, a list in a chapter's own file held only that chapter's works.
- `references-from` names what a list holds: `anywhere`, the default, for every work the document cites; `@` and the label of a section, a chapter, a part or a titled list, for the works cited inside it, numbered from 1 there; `@` and the label of a library, `<library #mine>`, for every work of that library, each with the number it has in the document; `library` for every work of every library, cited or not. A label that names nothing, or something else, gives a warning, and the list shows no work. The page writes the value on the list, `data-references-from`.
- A list stands exactly where you write it, inside the section it is written in, as a figure does; written in a line of text or in a note, it stands between the two halves of its paragraph. A subsection written after it is a subsection of the section the list is in, numbered "1.1". A titled list, `<bibliography | Cited Works>`, is a section of its own: what follows it, up to the next heading, belongs to it. In 0.5.1, it was moved to the end of the document.
- In a book, a list with no title stands where you write it, so one written after a chapter ends that chapter. To keep a book's list at its end, give it a title: `<bibliography | References>`, or, in a book in one file, write `<book-part type=bibliography -numbered | References>` before it.
- A titled list that a book's main file writes outside a chapter stands in a chapter of its own, titled by the list's title and with no number, as in LaTeX and Quarto. The words the main file writes after the list, up to the next chapter, are in that chapter, with their notes and headings; before, they were on no page. A titled list written before the first chapter stands there, a page before chapter one; before, it went to the end of the book. In a book cut into pages, a website's books included, the list gets a page of its own, named from its title (`references.html` for "References"), at the end of the book or between the two chapter files its main file writes it between; the list of chapters and the "previous" and "next" links show it. Before, that list was on no page. A book with no chapter yet that writes such a list has that page too, and its warning says "its pages are its cover and its list of references". The contents of a book on one page list that chapter; before, they left the book's list out. The JATS export writes the chapter as a `<book-part book-part-type="bibliography">`. The Quarto export writes a list a chapter of a book in one file holds in that chapter, as the page shows it; before, it wrote the list at the end of the book.
- Every list you write is filled, so two lists show the works twice. A work in two lists has the address `ref-KEY` in the first and `ref-KEY-2` in the next; in 0.5.1, only the first list was filled. Each citation names the entry it goes to in a new attribute, `data-refs`: the one in the list named to its chapter or section (`references-from=@…`), where there is one, else the one in the first list of every work cited. The preview shown when the reader points at a citation is that entry; before, it was the work's first entry on the page. A chapter file built alone shows its list, with the works it cites, notes included; before, its list stayed empty.
- `<bibliography type=hybrid>`, which did nothing, is gone, and the run says so: write `<bibliography />` and `<bibliography references-from=library />`. `<bibliography type=full>`, which did nothing in 0.5.1, lists every work, as `references-from=library` does, and `lift` and `lower` write it as `references-from=library`.
- A list of references written in a box shows as an empty example, and one written in a table's cell is not shown. The run says so for both. In 0.5.1, the cell showed an empty list and the run warned that the document had no list.
- The warning that a list of references resolved no works names the line of its `<bibliography />`; in 0.5.1, it named no line.
- A cross-reference is written `<xref @fig:cup>`, and in HTML `<emd-xref>`, and its label word is set with `xref-prefix-fig`. 0.5.1's `<ref @fig:cup>` and `ref-prefix-fig` now get the warnings for an unknown tag and an unknown setting, and `<emd-ref>` stops working too.
- A cross-reference with no words of its own, pointing to an unnumbered figure, table, equation, statement, box or listing, shows a short underlined blank that links to the target; a screen reader names it by the target's kind ("figure"). A heading with no number still shows its title. Give it words: `<xref @fig:off | the cup>`; in 0.5.1, it showed the end of the label ("off").
- `<xref @term:otter>` links to that glossary entry and shows its term, "Otter". In 0.5.1, it showed an error mark.
- A cross-reference's target is its `@id`: `enscribe lift` and `lower` write `<xref target=sec:a>` as `<xref @sec:a>`. A reference given both an `@id` and another `target=` follows the `@id`, and the run says so.
- A link to an entry of the list, `<a href=#ref-KEY>`, gets no warning. In a book cut into pages or on a website, it goes to the page that holds the entry.
- `citation-style` takes `apa` (the default), `vancouver`, `harvard1`, or a CSL style file, such as `<config citation-style=styles/nature.csl />`, and every style is written in English. Another name, such as `ieee` or `chicago-author-date`, gets a warning and the page shows APA; 0.5.1 accepted such a name without a word. The default's name is `apa` where it was `chicago-author-date`, and the settings gear offers the three.
- In a numbered style such as `vancouver`, each citation shows its work's number, in the order the document first cites the works. In 0.5.1, every citation read (1).
- In a numbered style, `<cite style=narrative @reed2019>` shows "Reed & Vale (1)". In 0.5.1, it showed "[NO_PRINTED_FORM] (1)".
- In an author-date style such as `apa`, two works by one author in one year read 2020a and 2020b in the citations, as in the list. In 0.5.1, both read 2020. With a list of every work (`<bibliography references-from=library />`), a citation tells works apart as the list does: "(J. Smith, 2019)" where it holds two authors named Smith; before, "(Smith, 2019)", since only the list saw the works no one cites.
- A citation's prefix and suffix get the same typography as the text: `7--9` shows as 7–9, `...` as an ellipsis, and straight quotes curl.
- A quote or an apostrophe typed right after a citation curls the right way: "Lark (2019)’s view".
- A DOI or a web address in the list of references is a link.
- In APA, a section locator is spelled out: `<cite @smith2023, sec. 3.4.1>` shows "Section 3.4.1".
- A `<library>` whose text is a DOI or a Wikidata id is not read from the web, and the run says it could not be read. In 0.5.1, the entry was fetched.
- A citation key defined twice, in one library or in two, gets a run warning and no page warning: the later definition wins, and nothing on the page needs fixing. In 0.5.1, a page warning at the top said so too.
- A reference with no words, to a target with no number, shows what the target is called where it has a name: a figure's, a table's or a box's title (`title=`), a statement's name, as it shows a heading's title. A caption is no name. Before, it was a blank link on the target's page, and on another page it showed the figure's words, its caption among them; the two read the same now. So does a reference on another page to a formula, a code listing or a glossary entry with no number: before, it showed the formula's TeX, the listing's code, or the term with its definition; now a blank link, a blank link, and the term.

### Settings

- An on/off setting is written with its sign, `+toc` or `-toc`, or as `toc=true` or `toc=false`, on `<config>` and on every tag. A bare name, as in 0.5.1's `<config toc />` or `<details open>`, sets nothing and gets a warning that gives the spelling to write. A signed setting wins over the same setting written with `=`, as on every other tag: `<config +toc toc=false />` has its contents list. The settings panel's Default takes a switch out in any form.
- `enscribe lift` and `lower` write the sign, and the settings panel writes `+toc` or `-toc` where it wrote `toc=true` or `toc=false`.
- A list's kind is a word, `<list ordered>` or `<list type=ordered>`; `<list +ordered>` sets nothing and is said. A word that a tag takes can be written with its setting's name: `<table format=csv>` is `<table csv>`. `enscribe lift` writes the word.
- In a heading sign, settings work as they do on the tag the sign stands for: `<## +listed | Title ##>` is `<sub-section +listed | Title>`. A bare `listed` there sets nothing, and the run says so.
- `-numbered` and `-listed` on `<appendix>`, and in a book on `<chapter>`, `<part>` or another book part's name, take that part out of the numbering or the contents list. So do `numbered=false` and `listed=false`. In 0.5.1, they were not read there, and `lift` wrote a file that showed another page. A bare `listed` or `numbered` on a shorthand (`<csv numbered>`) sets nothing and is said, as on the tag it becomes; in 0.5.1, it was said nowhere.
- In a document written in HTML, an attribute that is present is on: `<emd-config toc>` shows the contents list.
- A `<config>` setting given a word it does not take keeps its default, as its warning says. In 0.5.1, `toc=yes` turned the contents list on, and `toc-location=Left` was read as `left`.
- `<config text-width=46rem />` makes the lines of text exactly that wide (also in `px`, `em`, or `ch` for a count of characters); the reader's own text width still wins. `<config +wide />` lets the text take a margin that holds no list and no note, on every page of a book; in a website's main file, each sets every page of the site, and a page can set its own. In 0.5.1, only the theme or the author's own CSS set the width, and an empty margin stayed empty.
- `<config theme=default />` gives the default theme with no warning. In 0.5.1, it was warned about as an unknown theme.


### Figures, notes, mathematics and boxes

- Enscribe numbers a figure, table, equation, theorem, box or minipage only when it has a label (`#fig:cup`), carries `+numbered`, or its kind is numbered by a setting such as `<config +number-figures />`; `-numbered` always wins. In 0.5.1, every figure, table, equation and theorem was numbered, with or without a label.
- A box, a remark or a proof with a label gets a number, and a reference to it prints that number ("remark 1"); in 0.5.1, it had no number, and a reference printed the end of its label ("one").
- A theorem or another statement with no number prints its word, "Theorem." or "Theorem (Pythagoras)."; in 0.5.1, it printed no word.
- A picture's `width` sets its size on the page: `width=50%` is half the column, and `5cm` or `300px` is that length, never wider than the column. `align=left`, `right` or `full-width` places it; in 0.5.1, the page ignored both. A width the page cannot read is named in the run.
- A figure whose picture is a PDF (`<fig src=contour.pdf>`) shows the picture: the build draws the PDF's first page into `contour.pdf.svg` with Poppler's `pdftocairo`. In 0.5.1, the browser showed no picture there.
- A caption, a title or a theorem's name written as a setting (`caption="…"`) can hold mathematics, emphasis, code, links, references, citations and notes. A `<caption>` written first inside a table, a drawing, a diagram or a minipage is its caption, also on the same line as the rest; in 0.5.1, Enscribe asked for `caption="…"`.
- A caption of one paragraph stands on its label's line: "Figure 3. Compilation flow"; in 0.5.1, it stood under the label. "Box 1." and "Minipage 1." are bold, as "Figure 1." is.
- Every note shows. In 0.5.1, on a wide screen a note set in the margin hid all the others, and a chapter's own page or a book's cover lacked the notes listed elsewhere.
- A note's number sits against the word before it when one space or a line break stands between them, "every prime.¹", on the page and in an article's JATS export; in 0.5.1, a space stood before the number. Two spaces still show one. Citations and cross-references keep their space.
- After a note in the margin, the space before the next word stays: "three seasons.¹ Each count"; in 0.5.1, the words ran into the note's number.
- A note's place is `position` (`end`, `foot` or `margin`), and `placement` is another name for it; `enscribe lift` and `lower` write `position`, and `position=side` as `position=margin`. A note given two places, `<note placement=foot position=margin>`, is placed by `placement`, and the run says which it used; in 0.5.1, the other was dropped without a word.
- In the list of notes, each note's number, words and arrow back sit on one line, as in a printed footnote. A numbered list inside a note shows its numbers and its indent; in 0.5.1, it showed neither.
- An `<endnotes />` written in a document's main file gathers the notes where it stands, with `enscribe build` as with `render`, live and on a website; in 0.5.1, the build showed a box there saying the placement was "deferred".
- An `<endnotes />` with no notes to place shows "No notes." where it stands, and the run says so once, at its line, as a list of references that resolved no works shows "No citations resolved."; in 0.5.1, it showed nothing and the run said nothing. A document with no notes and no `<endnotes />` shows nothing.
- The page sets an `<eqnarray>` (or `<math eqnarray>`) as LaTeX does, in three columns (right, centre, left), so the right-hand sides line up and the `=` stands in a column of its own; a fraction in the first or last column keeps its full size. In 0.5.1, it set the rows in pairs of columns.
- A formula with a mistake is drawn in the theme's error colour, which reads well on a dark page; in 0.5.1, it was always dark red.
- `<$ … $>` and `<$$ … $$>` take no settings: everything between the two signs is the formula, a `|` included, so
  `<$ |x| $>` shows |x|. A label, a class, a flag or an environment word is written in the tag:
  `<display-math #eq:mass>` … `</display-math>`, `<math align>` … `</math>`, `<inline-math .key>` … `</inline-math>`.
  A sign written with settings now reads them as part of its formula, and nothing warns of it:
  `<$$ #eq:mass | E = mc^2 $$>` shows KaTeX's red error in its place, and a reference to its label is reported as not
  found; `<$$ -numbered | a = b $$>` and `<$ .key | x $>` show the words as part of the formula. `lift`, `lower` and
  `enscribe import` write a math tag that has settings as the named tag.
- Markdown's display, `$$ … $$`, is read as `<$$ … $$>` is, wherever it stands, as Pandoc and LaTeX read it:
  - Words on the line just above or just under `$$` lines go on with the paragraph. Before, each stood in a paragraph
    of its own, with space between.
  - Words after an opening or a closing `$$` on its line are kept. Before, they were lost.
  - `$$x^2$$` in a sentence, alone on a line, in a heading, in a table's cell or in a caption is a display, centred,
    as `<$$x^2$$>` is there. Before, it was a small formula in the line. Inside a tag's words, a `>` in the formula
    still ends the tag, as in `$x$`: write `<$$ … $$>` there.
  - A row of the formula that begins with `-`, `+`, `#` or `>` stays in the formula, in a quotation or a list item
    too. Before, the row became a list or a heading, and the formula lost it.
  - A blank line ends an open `$$`, as in Pandoc and LaTeX. A `$$` with no closing `$$` before it is flagged where
    it stands, "opens a formula with no closing `$$`", and the words after it are read again. Before, a blank line
    stayed inside the formula; a `$$` never closed on a line of its own made the rest of the document its formula,
    with no mark; and one never closed in a sentence showed as two dollar signs. Money is written `\$5`, as before:
    `$$5` now opens a formula.
- A formula tag opened in the middle of a line (`<display-math>`, `<math>`, `<inline-math>`, or an environment tag
  such as `<align>`) holds its paragraph to its closing tag, as `$$` does: a row of the formula that begins with `-`,
  `+`, `#` or `>` is the formula's, and the words after the closing tag go on in the paragraph. Before, such a row
  became a list or a heading, the display was empty, and the closing tag showed as text. A blank line ends it: one whose
  words run onto a later line and meet no closing tag is flagged where it opens, and the lines it held read as they did.
  One whose words stay on its line and meet no closing tag is flagged too, with a warning that names its line, and its
  words show. Before, it showed an empty formula, with no message.
- A display equation stays in its paragraph, as in LaTeX, in every spelling (`<$$ … $$>`, `<display-math>`, `<math>`,
  `<align>` and the other environment tags): the words after it go on with the paragraph, and a display on the line
  under a list item's or a quotation's words goes on with that item or quotation. A display alone between blank lines
  shows as before. Before, a display that stood on lines of its own ended its paragraph, and the words after it began
  a new one. The JATS export writes a display inside a paragraph as a `<disp-formula>` in the `<p>`; before, it wrote
  the formula's TeX as words.
- An inline formula opened alone on its line with a setting and never closed, `<inline-math .k>`, is flagged where it
  opens. Before, it showed an empty formula, with no message.
- A box (`<aside>`, of any type) has space above and below it, as a figure has; in 0.5.1, the text after it touched the box.
- A diagram with a caption, a title or a number stands inside a `<figure>` with them, as a drawing does, so a screen reader knows which diagram the caption belongs to. A tune drawn at build time shrinks to fit a narrow column.
- A link inside a minipage to an id in the box (`<a href=#section-2>`) reaches it; in 0.5.1, it led nowhere.
- The ids inside a minipage whose id has accents or another script keep its letters: the first note of `<minipage #mp:начало>` is `mp-начало-note-1`. In 0.5.1, it was `mp-note-1`, so two such boxes shared ids.
- Two minipages whose ids differ only in signs, such as `#mp:x` and `#mp-x`, give the ids inside them two prefixes: the later box's first note is `mp-x-2-note-1`. In 0.5.1, the two boxes shared ids, and a link in the second led into the first.
- In the HTML Enscribe writes, the title of a figure, a frame, a drawing, a diagram or a minipage is a `<p class="title">`, as a box's is, so the figure holds one `<figcaption>`, its caption, as HTML allows, and a caption of one paragraph holds no `<p>`. In 0.5.1, the title was a second `<figcaption class="title">`, and a screen reader could take the title for the figure's caption. The page looks the same, in a document written in HTML too. In a link's preview, the figure's title looks as a box's title does there, bold and at the size of the page's words; before, it was small and grey, like the caption. A box that holds only its title has the space below its title that every title has. A stylesheet that names `figcaption.title` needs `figure > .title`.
- In the HTML Enscribe writes, a theorem's name is a `<theorem-name>` element inside its label, and `<theorem>` has no `data-name`. Each note in the list of notes is one `<p>` that holds its number, its words and its arrow back.
- A theorem given two names, `name=` and a `<name>` inside it, keeps the first, shows the second as a marked paragraph, and the run says so. A `<title>` written inside a theorem is marked on the page and named in the run.
- A picture's description for screen readers is its caption's plain words, with mathematics as its TeX and notes left out.

### Lists and code

- An item of a list that holds one paragraph shows it bare, and a blank line between items changes nothing: a list written with `<list>` and `<li>` and the same list written with `-` give one page. In 0.5.1, a blank line between items put every item in `<p>`.
- `- [ ] to do` is an item whose words are `[ ] to do`, printed as typed; in 0.5.1, it drew a checkbox.
- Words before a list's first item stand before the list, and a heading in an item is an ordinary line; the run says so for both. In 0.5.1, the words vanished, and the heading took in the rest of the list.
- A list's id and classes reach the list on the page and the JATS export's `<list>`; in 0.5.1, they were dropped.
- A `<ul>` or an `<ol>` written in a `.emd` file gets a tip toward `<list>`.
- An inline code sign takes its language only right after its back-tick: `` <`python | factorial(n) `> ``. With a space after the back-tick, everything up to the closer is code, so `` <` ls | wc -l `> `` shows `ls | wc -l`; in 0.5.1, it showed `wc -l` in the language `ls`.
- The first line of a Markdown code fence is read like the opening of a code tag: ```` ```python #code:a ```` gives the block an id. Words it cannot read are named in the run, and the code still shows.
- `<inline-code>`, `<inline-math>` and `<display-math>` written by name show; in 0.5.1, they left an empty place on the page and in exports.
- A backslash in `<code | …>` and the other tags that keep their words as typed is a plain backslash; in 0.5.1, most backslashes emptied the tag, and `\\`, `\|` and `\<` lost theirs.
- Code in a sentence that is too long for a line breaks at the column's edge; in 0.5.1, it ran past the edge on a phone.
- A tag whose opening ends a line in the middle of a sentence ends at its closing tag in the same paragraph, as
  `<em>` and then `important</em>` on the next line do. So `<cite @smith2020>` at the end of a line, with a `</cite>`
  later in its paragraph, holds the words between them. Before, such a tag ended with its line, and `<em>` came out
  empty.

### The title block

- A document's title and subtitle in its `<meta>` can hold mathematics, emphasis, code and links, read as the text's words are.
- A `<title>` you write is shown: one at the top of the file outside its `<meta>`, or before the first chapter, heads the page, and one on a line of the `<meta>` with another tag is shown too, as a chapter whose file writes one so is headed by it. A section or a chapter kept in its own file, with no title in its file's `<meta>`, takes the `<title>` at the top of its file as its title. A second title stands under the first, and the run says so (`meta:second-title`), as for two written in the `<meta>`. In 0.5.1, such a title was on no page, and only the tab showed it.
- A file's own title is the one in its `<meta>`: a file with no title there is not named by the title of a figure, a box or a Quarto callout in it. Its tab says its file's name, and a website's page takes its menu label. A `<book-part-title>` in a file's `<meta>`, which the page shows as its heading, is its tab's title too. Before, the first `<title>` anywhere in the file named the tab and the page.
- Under a document's title, each author is a row: the name, then beside it each affiliation and the email, one to a line, as Quarto shows them. The date and the keywords (after "Keywords:") each have a line of their own; in 0.5.1, all of these ran on as one line.
- An editor is a row like an author's, marked "Editor" or with its role: `role=series-editor` shows "Series editor". In 0.5.1, nothing told an editor from an author.
- A document's licence, `<license href=… | CC BY 4.0>` in its `<meta>`, stands at the end of the page, after the notes and the references, under "Reuse", and its name is a link. In 0.5.1, it stood in the title block as bare words, with no link.
- A heading inside an abstract, such as a structured abstract's "Background", shows in the abstract but not in the contents, the `--toc` sidebar or a book's lists; it has no `#` link of its own and no `id` unless its author wrote one. In 0.5.1, it was listed among the paper's sections, and `--toc=auto` counted it.
- An author's or an editor's name in italics, `<author | <i>Tarun</i> Banerjee>`, gets no warning; in 0.5.1, the run warned that `<author>` does not accept `<i>`.
- In the HTML Enscribe writes, the title block is a `<title-block>` element; in 0.5.1, it was a `<meta>`, which a browser ends at once. A stylesheet that names `meta[data-document-type]` needs `title-block`.
- In the HTML Enscribe writes, every author's and editor's name is a `<name>` element, its first child: `<author><name>Jane Goodall</name></author>`. A document written in HTML is read the same way: `<emd-author>Jane Goodall</emd-author>` has a name. In 0.5.1, `<author | Jane Goodall>` gave bare text in `<author>`.
- In the HTML Enscribe writes, the licence is the last child of `<article-back>` (or `<book-back>`) and holds `<a rel="license" href="…">`; in 0.5.1, it stood in the title block.
- `enscribe lift`, `import --emd` and `import-jats --emd` write an author's name as `<name | Jane Goodall>` inside the author. `enscribe lower` writes an author that holds only a name as `<author | Jane Goodall>`, also one written `<author name="Jane Goodall" />`.

### The page, as its reader sees it

- The browser's tab repeats the title the page shows. With no title, it shows the file's name without its ending, in a live folder and a one-file copy too (`notes`, where it was `notes.emd`); with no file, as in the browser's editor, `Enscribe Document`. On a built website, a page's tab says its own title, then the site's; in 0.5.1, it said the page's menu label. The tab's title is the one the page's own reading found, so a title an include brings in is the tab's too, rendered alone, built or live, and on a built website's page; a built website whose main file leaves an HTML comment or a tag open keeps its name in its bar and tabs. Before, the tab and the site's name came from a second reading of the main file alone, which missed both.
- Every heading has an address and a `#` beside it that links to it. The sign shows when you point at the heading or reach it with the keyboard, and always on a phone. `<config heading-links=false />` hides the `#`, and a link the author writes to the heading still lands on it: on the same page, from another chapter of a book cut into pages, and from another page of a website, built or live. Before, the heading had no address and the browser did not move.
- A heading's address keeps the accents and the scripts of its words: "Résumé" is `#sec:résumé`, where 0.5.1 gave `#sec:r-sum`. A character that shows nothing, such as a zero-width joiner or a soft hyphen, is left out and splits no word, and a Turkish `İ` gives `i`. A title with mathematics has one address in a book on one page and in a book cut into pages. An id you write yourself never changes.
- A page follows the browser's own text size, and the gear's text size applies on top, on a phone too. In 0.5.1, a page stayed at 16 pixels, and the gear's text size did nothing on a phone.
- The gear's sliders start at the page's own text size, line spacing and text width, and Reset puts them back there; on a phone, the gear's panel stays inside the window. In 0.5.1, the sliders started at the default theme's values.
- A page becomes one column where its text would be narrower than 66 characters: a book at 1020 pixels, an article with a contents list at 748. In 0.5.1, every page became one column at 900 pixels.
- An article is laid out as a book's page is: its margin notes stand a gap from the text, and a contents list on the right stands in the notes' margin.
- In dark mode and in every theme, the chapter arrows, the button back to the top, a reference's preview and the bar's menus take the theme's colours. In 0.5.1, the arrows stood white on a dark page.
- The class `.visually-hidden` hides words from the eye only: a screen reader still reads them.
- A document whose head shows nothing, its title hidden and no author, draws no line under the head and leaves no room
  for it.
- Where something needs a name to work, a thing with no title takes one by one order: the words written for that place, its title, another name you gave it (a menu label, its number), its file's name, then one fixed word. The page itself shows no title it was not given.

### The editor and the live page

- A page you can edit has three buttons, View, Edit and Side by side, on an article and on a book's chapter. Switching does not load the page again, and the next page opens the same way. While you edit, a page shows the text it takes from other files; in 0.5.1, an Edit/Read button loaded the page again and dropped your change, and there were Source and Preview tabs and a layout button.
- On a website, a change you make stays in the browser tab until you close the tab or load the page again, and the page says "Changed here only".
- The editor colours the source as Enscribe reads it, so the colours and the page agree: a tag left open has a wavy red line, a tag Enscribe does not know a dotted one, and Enscribe's own marks are one grey; your words keep their strength, and code reads as code. A theme can set the editor's colours, light and dark, and a code box marked `enscribe` on a page takes them.
- In the editor on a dark page, the line numbers, the current line, the selection, the cursor, the completions and the search panel take the page's dark colours; in 0.5.1, several stayed light and were hard to read.
- When you change a setting in the settings panel, the panel changes that setting in the document's `<config>` and nothing else: a value with a `/` or a space stays whole, and a `<config>` written with opening and closing tags gets the setting in its opening tag. In 0.5.1, a value was cut at a `/` (`citation-style=vancouver/ieee.csl`).
- In the live editor, a file you name while you type, in an `<include>` or a `<section src>`, is fetched after a pause and shown; in 0.5.1, the page said "child source not preloaded" until you loaded it again.
- Save, on a page kept as one file, suggests a file name made from the title as a page's name is made, its accents kept and cut at 80 characters.
- In the book editor, an edit of a file that the book names two ways (`one.emd` and `/one.emd`) shows in both places; in 0.5.1, one place kept the old words until you loaded the page again.
- On a live website, an edit shows on every page that reads the edited file; in 0.5.1, the other pages kept the old words until you loaded the site again.
- In the editor, a key typed on an empty line inside a tag, a code box or a fence goes in where you type it; in 0.5.1, `x` typed between `A` and `B` in an `<aside>` gave `A` and `xBB`.
- In the editor, View draws a diagram whole, also when you press Edit right after View or the page opens in Edit; in 0.5.1, it could show an empty square until the next change.
- In the editor, printing prints the page with your last change, without the buttons. A book with a missing chapter file can be edited, and a book opened live draws its diagrams and its music.
- The editor does not close a typed `<$>` with `</$>`, and it marks `<chapter>` in an article with the dotted line of a tag Enscribe does not know, as the page does.
- A live document kept in several files follows the strict mode its main file sets; in 0.5.1, only the built page did, so a live page could show what the built page refused.
- A book written in one file opens live (`enscribe build book.emd --live`); in 0.5.1, the page showed "Failed to mount the live shell".
- In a live book, a link to another chapter opens it at its top, or at the section the link names; in 0.5.1, it opened at the height where the reader left the last chapter.
- An article read live opens at the section its address names (`paper/#sec:results`), an address with letters beyond a to z included; in 0.5.1, it opened at its top.
- A book, or an article kept in several files, shown live prints its warnings in the browser's console, each with its file (`ch1.emd:1:68 — Reference target not found`); in 0.5.1, it printed none.
- On a live website or book, a click with Ctrl (Cmd on a Mac), Shift or Alt held does what the browser does with any link; in 0.5.1, it opened the page in the same tab.
- In the editor of a live website or a built page, a link to a place you have just written stays on that page; in 0.5.1, it went to another page that held a place of that name.
- A page of a live website shows its citations and its tables' data the first time it is shown; in 0.5.1, a page that included no other file showed `??cite` and its tables as not loaded.
- A one-file page of a document whose only parts are named by a web address can be edited; in 0.5.1, it opened read-only.

### Documents written in HTML

- `enscribe build paper.html` reads a document written in HTML with Enscribe's tags (an `.html` file whose root is `<emd-article>` or `<emd-book>`), and writes its built file, which a browser shows whole with no JavaScript.
- In a browser, two lines load the library: `dist/default.css` in the head and `dist/enscribe-elements.js`, which calls `enscribe.defineElements()` and shows the document numbered and linked, with its notes and references.
- A page of ordinary HTML with some of Enscribe's tags and no `<emd-article>` is read as a loose article: `enscribe build` writes its built file, and in a browser the library shows its tags.
- A paragraph whose note holds paragraphs or a list is written `<emd-p>`, and `enscribe build` says where a browser would cut a `<p>` short.
- `<emd-svg viewBox="0 0 24 24">` keeps its `viewBox`: an attribute matches a setting whatever its capitals. In 0.5.1, the drawing lost it with no word.
- A note's arrow back in the list of notes leads to the note's number in the text.

### Import and export

- `enscribe import --from docx`, `latex`, `quarto` or `rmarkdown` reads a file as a file with that ending is read. In 0.5.1, `--from latex` lost the references and numbers, `--from docx` lost the citations, and `--from quarto` or `rmarkdown` stopped.
- Quarto and R Markdown: an import reads Quarto's blocks. A block labelled `#fig-…` or `#tbl-…` becomes a numbered figure or table that references reach, `#lst-…` a figure holding code, and a callout a box of its kind; a passage only for another output (`when-format="pdf"`) is left out and named.
- Quarto and R Markdown: a code cell or chunk with a caption, `#|` lines included, becomes a numbered figure holding its code, which is not run. A chunk whose options hide its picture stays a listing, and a caption written as R code gives a figure with no caption, which the run says.
- Quarto, R Markdown and Markdown: an import reads the LaTeX written in the file as a LaTeX file is read (tables, references, theorems, equations), and a `\label` inside `$$ … $$` labels its equation. A heading marked `{.appendix}` becomes an appendix.
- Quarto and R Markdown: an import reads a caption given as a setting (`fig-cap="A *cup*"`) as Markdown, and keeps `fig-alt` as the picture's description; in 0.5.1, the marks came in as typed and `fig-alt` was dropped.
- Quarto: importing a document of a Quarto project merges `_quarto.yml` and each folder's `_metadata.yml` as Quarto does (title, authors, bibliography), and a `when-meta` passage follows them. The run names the project files it does not read, such as `_quarto-<name>.yml`.
- R Markdown: an import pastes in child documents (`child="part.Rmd"`) and reads bookdown's forms: theorem blocks and chunks, `\@ref(thm:x)`, `(\#tab:x)` labels, text references `(ref:label)` and `# (APPENDIX)`. In 0.5.1, each came in as typed.
- LaTeX: an import brings in tables and pictures inside `\resizebox`, `\scalebox`, `\rotatebox`, `\adjustbox`, `table*`, `sidewaystable`, `wraptable`, `wrapfigure`, `sidewaysfigure` and `longtable`, with `\cline`, `\cmidrule`, `\addlinespace` and `\hdashline`, keeping their captions and references.
- LaTeX: an import reads a table's rows kept in a file of their own (`\input{rows}`), `\input chapter1` without braces, and a web address with `%`, `&` or `\url|…|` in a table.
- LaTeX: an import writes one `<config>` line that numbers equations, figures, tables and theorems as LaTeX does, and turns a width such as `.5\linewidth` into that share of the column.
- LaTeX: an import brings in a theorem, lemma or other statement whose environment has another name, by the word its `\newtheorem` line gives (`\newtheorem{thm}{Theorem}`), unnumbered for `\newtheorem*`. The run names `\newtheorem` numbering it cannot follow.
- LaTeX: a file in the R Journal's style (`\usepackage{RJournal}`), or R Markdown in an rjtools format, keeps `\CRANpkg`, `\code`, `\kbd`, `\samp`, `\var` and `\R`; `\dfn` comes in as a defined term and `\bm` as bold.
- JATS: an import numbers an item only where its `<label>` gives a number ("Figure 1"); in 0.5.1, every figure, table and equation was numbered.
- Every import keeps what a figure holds besides its picture (a table, code, words, panels), every picture of a figure made of several, and the mathematics and emphasis of a table's caption and a theorem's name.
- Every import says more about what it leaves out: the words of a left-out LaTeX command, a `\footnotetext` Pandoc drops, a Word file's heading numbers and the words of a text box in a cell or a note, and a picture in PDF, EPS, PS, EMF or WMF, with what to do.
- `enscribe import-jats --help` says what the import reads: the title block, sections, lists, quotations, formulas, figures, tables, boxes, statements, code, notes, cross-references, citations with their list of references, and appendices. In 0.5.1, it said that citations, formulas, figures and tables were dropped with a note.
- `enscribe import` says when a picture named by a full path of the computer (`/home/me/fig.png`) is not in the project, and how to bring it in. An import into another folder takes its pictures with it.
- A file that asks for every work (`nocite: "@*"`, `\nocite{*}`) imports as `<bibliography references-from=library />`, and an export gives the same request back.
- An import writes `<bibliography />` where Pandoc places the list of references, takes its title from the heading over it, from `reference-section-title`, from the last heading where Pandoc places the list under it, or from a `<ref-list>`'s `<title>`, and writes no `bibliography-heading`. An import of a Pandoc Markdown, Quarto, R Markdown or LaTeX file says the list is moved only when it stands after an appendix.
- Exports to Quarto and Pandoc write a list of references where the page shows it, with a heading only when the list has a title, and `suppress-bibliography: true` for a document with no list. LaTeX writes a titled list's `biblio-title`, and JATS gives a `<ref-list>` a `<title>` only for a titled list. The JATS file of a document that cites works and writes no list still holds its list in `<back>`, since JATS needs an entry for each citation, and the export says so. An export to Quarto writes a list that the page shows with more of the article after it where the page shows it, with its heading at the page's level and its `::: {#refs}` block; before, it wrote the list after the last section. An export to LaTeX still prints it at the end, where Pandoc's template puts it.
- A list of references named to a place or a library (`references-from=@ch:one`) exports to Quarto, Pandoc and LaTeX as the format's one list of every work cited, and the run says so; the JATS file holds one list of every work cited.
- Quarto export: a theorem's name is the first heading inside its block, a picture's width is the width the page shows, and one-line code written with the code sign keeps its language. In 0.5.1, the name went into `name=` as plain words.
- LaTeX export: an unnumbered statement is `theorem*`, a picture's width is the width the page shows, and an apostrophe right after a citation stays one (`\textcite{reed2015}'s`); in 0.5.1, it became an opening quote.
- LaTeX export: the citation style is the one the page shows, biblatex's `apa` by default, `vancouver` for vancouver or a numbered CSL file, and `authoryear`, with a warning, for harvard1 or any other CSL file.
- JATS export: the code of a Markdown fence and the rows of a table loaded from a file or written in JSON or YAML are written, and an unnumbered statement has no `<label>`. In 0.5.1, the code and the rows were missing.
- JATS, Quarto and Pandoc exports write an `<eqnarray>` as LaTeX's `\begin{array}{rcl}`, the same three columns, where a fraction in an outer column is set smaller than on the page; in 0.5.1, they wrote `aligned`.

### The command line

- Every warning a command prints is one of the run's messages: the terminal shows it under its file, the summary counts it, and a page's record holds it. This covers a picture or another file a page names that is not there, a file outside the document's folder, a picture in PDF, what a website's build says of the whole site, what a live folder's or a one-file page's build says of its files, and an article given a title both in `<meta>` and after `<article |`, which now names its line. No line begins with `[enscribe] warning:`, `enscribe build (website):` or `enscribe build (--live):` any more, and `render` to standard output now says a missing picture. A `<config +quiet />` document no longer prints what `render` and `build` say of its files; `--quiet` still prints nothing.
- A book built as separate pages with no `-o` folder is refused before its pages are made; in 0.5.1, the refusal came after them, with their warnings.
- Enscribe needs Node.js 22.12 or later; 0.5.1 asked for Node.js 22. On an older Node 22, npm warns at install, and a page whose music is drawn at build time stops with an error.
- Commands end without Node's two warning lines about `punycode`; in 0.5.1, Node 22 before 22.14 printed them after every command.
- When a command cannot go on, it says why in one line; when the cause is a fault inside Enscribe, a second line says so and asks for a report. `ENSCRIBE_STACK=1` adds the stack trace; in 0.5.1, a page of program detail followed every unexpected error.
- A missing file is said one way everywhere, `file not found`, and a missing folder `folder not found` (`cannot write drafts/paper.html: folder not found`). In 0.5.1, it was said seven ways, and `export` into a missing folder said Pandoc was not installed.
- A missing library is said as `could not load library source "refs.bib": file not found`; in 0.5.1, the run and the page showed Node's error code and the file's full path.
- `enscribe build` of an article, a book on one page or a document written in HTML prints every warning made while its page is made, as `render` does; in 0.5.1, it printed none of them.
- The terminal prints every warning about a missing picture, dataset or file, and a warning about something inside a tag, a setting, a table row or a library entry names its own line and column.
- A message about a chapter's file or an included file names that file from the folder you ran the command in (`book/ch1.emd`), and the terminal lists each file's messages under its name, and the summary counts each file on its own line; in 0.5.1, it named the main file with the other file's line.
- A message about a file named from `/` is headed with its path from where you ran the command (`paper/parts/intro.emd`), so a terminal opens it; in 0.5.1, it was headed `/parts/intro.emd`. A website's build names it by its path on the computer, as it names its pages. The browser's console names it as the document writes it.
- A message about a file whose name holds an escape or a `?…` tail (`my%20intro.emd`, `tail.emd?v=2`) is headed with the file's real name.
- The message about a duplicate id names the file of the first one: `first declared at paper/parts/intro.emd:1:1`.
- The record of warnings a page carries (`data-enscribe-diagnostics`) names files as the document does and no folder of your computer. A warning in Pandoc's words says on the page only that Pandoc warned; the command prints Pandoc's words unless it runs with `--quiet`.
- Rendering or exporting an appendix kept in its own file prints nothing about it; in 0.5.1, it printed `document type "book-part" is not handled…`.
- When the reader of a command's output stops early (`enscribe render paper.emd | head -1`), the command ends quietly; in 0.5.1, it printed a page of program detail about a broken pipe.
- `--pandoc-time`, on `enscribe import` and `enscribe export`, takes a whole number of seconds from 1 to 86400. In 0.5.1, a number of 16 digits or more could be misread or stop the run.
- `enscribe build`, `export` and `export-jats` fetch a library or a citation style named by a web address, as `render` does, and say once that they fetched each address. With no network, the run says the file could not be read and still writes the page.
- `enscribe build --single-file` carries each picture the page shows by a web address, so the page shows it with no network; the build names a picture it could not get, and the page loads that one when it is opened.
- A live folder (`enscribe build --live`) of an article or a book holds each file its build fetched (a library, a citation style, a table's data), so its page works on any server and with no network.
- A file named by a web address that answers with a web page, such as GitHub's page about a file, is not read as the file: the run says to name the file's own address. In 0.5.1, Enscribe read the page's HTML as the file.
- An address written `//` and a host, with no scheme, gets the message to write it with one, `https://…`; in 0.5.1, the run printed Node's "Failed to parse URL".
- `enscribe import` and `import-jats` say that they fetch no web address, and which commands do.
- `enscribe render` copies a picture whose name has a space, and names but does not copy one whose path climbs out of the page's folder (`../../up.png`); in 0.5.1, it could write outside the folder.
- `enscribe lift` and `lower` write a code block as `` <``` python | `` with its code on the lines after it, a value such as `@fig:x` without quotes, and a tag's `|` only where it is needed; code or mathematics that a sign cannot hold is written in its long form (`<inline-code>…</inline-code>`). Both commands print the warnings a render prints.
- `enscribe lower` writes a link with its address first, `<a https://example.org | words>`; in 0.5.1, it wrote `href=`.
- `enscribe lift` and `lower` write a list's `reversed` with its sign, after its settings: `<list ordered start=3 +reversed>`. In 0.5.1, they wrote the bare word first.
- `enscribe lift` and `lower` write a box, a quotation, a list item or a theorem that holds only a `$$` formula the same way every run, with `<aside>`, `<$$x^2$$>` and `</aside>` on lines of their own; in 0.5.1, each run rewrote it. The page and the exports do not change, but for a Markdown footnote, which Enscribe shows as typed: a formula in one stands in the paragraph of its `[^1]:`.
- `enscribe lift` and `lower` write a setting whose value ends in `/` in quotation marks, `width="a/"`, so a box written over lines keeps its words. They wrote it bare, `<aside width=a/>`, which reads as a box that closes itself: the box came back empty, and its paragraphs stood after it.
- `enscribe lift`, `lower` and the Pandoc export read words indented inside a tag as words, not as code; `lift` keeps an indented `<aside>` body, and a `<table md>` in it, as written.
- Enscribe installs semver 7.8.6 and reads HTML with parse5 8.1.1, which mend two security advisories. In 0.5.1, two low surrogates in a row, which only the editor or a script can pass, stopped a render or broke a formula.

### For code that uses the library

- Cross-references are renamed: `…/interpreter/plugins/ref-resolution` is `…/xref-resolution`, `enscribeRefResolution` is `enscribeXrefResolution`, `…/core/ref-prefixes` is `…/core/xref-prefixes`, `harvestCrossRefRegistry` is `harvestXrefRegistry`, and `ENSCRIBE_CROSSREF_REGISTRY` is `ENSCRIBE_XREF_REGISTRY`.
- These exports are gone from `@enscribejs/enscribe`: `renderLiveArticleEditView`, `renderLiveChapterEditView`, `renderLiveChapterPreviewBody` and `enscribeListStructuring`. Every list is the `<list>` tag holding `<li>` tags, and no step turns it into Markdown's list.
- These exports are gone from the engine's modules: `readTableData`, `parseTableData` and `buildTableBodyHast` (`…/interpreter/handlers/table`); `FRAMEABLE_LIFTABLE`, `getFrameableLiftSpec` and `isFrameableLiftable` (`…/core/frameable-elements`); `booleanValuesOf` and `configValueSpellings` (`…/interpreter/lib/config-options-doc`); `ENSCRIBE_SOURCE_HANDLERS` (`…/core/dsl-registry`).
- `extractBookPart` is gone from `@enscribejs/enscribe`: `renderChapter` writes a chapter from its place in the tree the compiler wrote, and no code cuts a chapter out of a page's HTML.
- A page body that `publishBookPageBodies` gives, and a view that `renderLiveChapterView` or `renderLiveCoverView` gives, holds the files its words need: their styles before what it shows, and their scripts at its end. A view brings what draws its diagrams only from its compile (`dslMode` `live-link` or `live-inline`); in 0.5.1, it added it by the diagrams' names in its HTML.
- `KNOWN_CITATION_STYLES` is gone from `…/interpreter/lib/citation-styles`: ask `isCitationStyle(name)` or `citationStyles()`. `SCOPED_COUNTER_TYPES` is gone from `…/interpreter/plugins/numbering`, since every counted kind starts again where `counter-reset-scope` says.
- The shell writers `emitLiveShell` and `emitSingleFileShell` take no `headExtra`, `composeWebsiteShellPage` takes no `playgroundHref`, and `collectDslNames` takes no second argument and gives the diagram kinds of the one page it is given.
- The registry's `assign()` (`@enscribejs/enscribe/core/registry`) takes the tree element an entry is about, `{ node }`, in place of `{ position }`, and the entry keeps that node's position; `onCollision` gets `node`. A call that still gives `position` gets no error, but its entry has no place, and the message about a duplicate id does not say where the first one stood.
- In the tree the parser gives (`@enscribejs/enscribe/parser`), a Markdown table's cell holds its words as one unread text: a cell `*a* <b | x>` gives that text. To read a cell's contents, run the whole pipeline (`buildEnscribePipeline`).
- In the tree `liftToCanonicalMdast` gives, a formula written between two `$$` lines stands in a paragraph of its own.
- In `@enscribejs/ehtml`, the vocabulary's entry `ref` is `xref`, and fewer kinds are numbered by default.
- In `@enscribejs/ehtml`, the vocabulary says where each tag may stand: beside `source_position: inline`, `top` for a tag that stands only at the top of a file (`<meta>`, `<config>`, `<data>`), and `named` for one that stands only in a tag whose entry names it (a `<caption>`, a `<dt>`, an `<affiliation>`). `contains: [opaque]` marks each tag whose words are not read as Enscribe (code, a formula, data), and `content.excludes` names the tags a tag may never hold anywhere inside it: a link and a cross-reference hold neither, and a note holds no note. A holder's entry names the tags an author writes in it: `<list>` holds `[block, li]`, and `<meta>`, a section, a chapter and a glossary name their own title tags. No page changes.
- In `@enscribejs/ehtml`, each element an author writes has `html_name`, its name in a document written in HTML (`emd-fig`, or HTML's own `code` for `inline-code`). New fields `html_name_whole`, `html_counterparts`, `html_key`, `html_words`, `shows_as` and `list_element` describe more of each element.
- In `@enscribejs/ehtml`, three examples of `<note>` hold only the example's HTML, so `data.js` is about a third smaller: 353 KB, where it was 541 KB.
- In `@enscribejs/ehtml`, the vocabulary says where each tag may stand: beside `source_position: inline`, `top` for a
  tag that stands only at the top of a file (`<meta>`, `<config>`, `<data>`), and `named` for one that stands only in
  a tag whose entry names it (a `<caption>`, a `<dt>`, an `<affiliation>`). `contains: [opaque]` marks each tag whose
  words are not read as Enscribe (code, a formula, data), and `content.excludes` names the tags a tag may never hold
  anywhere inside it: a link and a cross-reference hold neither, and a note holds no note. A holder's entry names the tags an author writes in it: `<list>` holds
  `[block, li]`, and `<meta>`, a section, a chapter and a glossary name their own title tags. No page changes.
- `loadRows`, in `@enscribejs/ehtml/interchange`, takes no `complete` option: every converter is held to its whole table.
- `WEBSITE_NAV_CSS` and `SHELL_ACTIONS_CSS` are the functions `websiteNavCss()` and `shellActionsCss()`, and `WEBSITE_SHELL_CSS` is gone: the styles and scripts of a page's parts are files in `src/interpreter/assets/page-parts/`, where they were strings in its scripts. `src/shell/enscribe-shell.css` no longer holds the style of a book's title above its chapter list: the live book adds that style to the page itself.
- `extractBookPart` is gone: `renderChapter` writes a chapter from its place in the tree the compiler wrote, and no code cuts a chapter out of a page's HTML.
- `makeFooter` (`…/master-document/site-footer`) makes a website's footer for every surface, given how the surface reads a file, writes a link and says a message, and `footerNotShown` gives the sentence for a footer that is not shown.
- `WEBSITE_NAV_CSS` and `SHELL_ACTIONS_CSS` are the functions `websiteNavCss()` and `shellActionsCss()`, and `WEBSITE_SHELL_CSS` is gone: the styles and scripts of a page's parts are files in `src/interpreter/assets/page-parts/`, where they were strings in its scripts.
- `siteFooter` is gone: `makeFooter` makes a website's footer for every surface, given how the surface reads a file, writes a link and says a message, and `footerNotShown` gives the sentence for a footer that is not shown.
- `buildSingleFile` and `buildLiveFolder` (`@enscribejs/cli/build-live`) print nothing and take no `warn`: what they say is in the `record` of their result. `discoverWebsitePages` returns the site's pages and its title, `{ pages, title }`, where it returned the list of pages.
- A program that reads the run's settings (`file.data.enscribeConfig`) gets an on/off setting as `true` or `false`, where it got the words `'true'` and `'false'`.
- In `@enscribejs/ehtml`, a shorthand's expansion (`shorthand_expansions[].expands_to`) is the tag and the words and settings it gives, `{ tagname: 'book-part', kwargs: { type: 'chapter' } }`, where it was a string, `book-part type="chapter"`. Every setting's entry has a `summary`, one sentence for an author, and `<config>`'s entry has no `kwargs`: its words are in `enscribe_attributes.notes`.
- `resolvePageSlug` and `allocatePageSlug` are gone from `@enscribejs/enscribe`: `settlePageNames` names every page of a website from its run, for both sites, and `pageFileStem` gives the name a page's own file is built at. `composeSiteRegistry` takes each page's run (`page.run`) in place of a `read` function, and `buildStaticWebsite` says what it says of a page's name on its `record`.
- `siteLinks`, now exported from `@enscribejs/enscribe`, is the one link layer a website's page takes on every surface: it writes a link to a page by its name, and the address of a place on another page, as `?page=` routes, which each surface writes as its own addresses. `composeSiteRegistry` no longer gives `ownerToUrl`, and `resolvePageSlugLinksInTree` takes the run's file, on which it says what the resolver says of a link.

## 0.5.1 — 2026-12-15

Install it, or update to it, with `npm install -g @enscribejs/cli`. It needs what 0.5.0 needs: Node.js 22
or later, and Pandoc 3.10 or later to import and export.

### New

- A Word file's citations placed by Zotero or EndNote come across as citations, with the works they cite.
  This has been tried on files written in those programs' formats by our tests, not yet on a file saved by
  Zotero or EndNote itself.
  Those placed by Mendeley or by Word itself, and EndNote's longer ones, mostly keep their words, and the
  run says so.
- Importing a Word file says what does not come across: pictures it only links to, charts, diagrams and
  some text boxes, tracked changes and comments, and the words of a running header or footer.
- An import says when a picture is in a format that browsers do not show (EMF and WMF).
- Works listed under `references:` at the top of a Markdown or Quarto file are imported. Before, citing one
  showed it as missing.

### Changed

- A page of a website shows its words at once. Before, every page first loaded the programs that draw
  diagrams, even a page with no diagram.
- Pointing at a reference to a diagram shows the diagram. Before, it showed the diagram's source.
- The command, the library and the vocabulary ask for each other's exact version, so an install never
  mixes two versions.

## 0.5.0 — 2026-12-15

Install the command with `npm install -g @enscribejs/cli`. It needs Node.js 22 or later; import and
export also need Pandoc 3.10 or later on the PATH.

### New

- `enscribe export <file.emd> --to quarto` or `--to latex` writes an Enscribe document as a Quarto file
  (`.qmd`) or a LaTeX file (`.tex`), through Pandoc, with the works it cites in a `.bib` file beside it.
  What it cannot write, it says.
- `enscribe import` reads a Quarto file (`.qmd`) or an R Markdown file (`.Rmd`) with Quarto's
  conventions: references such as `@fig-x`, an equation's label `{#eq-x}`, and a number only for what
  carries a label. A code cell comes in as a listing of its code; nothing runs, and the run says so.
- `enscribe import` reads a LaTeX file (`.tex`) with LaTeX's conventions: `\label`, `\ref` and `\eqref`,
  citations from the bibliography `\bibliography` names, and figures with their captions. A command it
  does not read is left out and named, with its line.
- `enscribe import` says what it leaves out or changes, one sentence for each kind with its count, and a
  summary at the end.
- `enscribe import` and `enscribe export` take `--pandoc-time` and `--pandoc-memory`, the limits Pandoc
  runs under.
- `enscribe import` writes the pictures a Word, OpenDocument, EPUB or RTF file holds into a folder
  beside its output.
- `enscribe build --single-file --assets inlined` writes one file with the engine inside it, which opens
  from disk with the editor. The page asks before an unsaved change is lost, and says where a save went.
- `enscribe export-jats --package -o <folder>` writes the XML and the pictures it names into one folder.
- `enscribe render --emit-css` prints the default stylesheet, `--css <file>` links your own stylesheet
  instead, and `--title` sets the page's title.
- `@enscribejs/ehtml`, the vocabulary as data, is published for the first time; the other two packages
  depend on it.

### Changed

- `enscribe render`, `enscribe import` and `enscribe import-jats` write a complete page by default:
  `<!DOCTYPE html>`, a title, and the stylesheet inside. `--fragment` writes the bare fragment, as 0.4.1
  wrote by default.
- `enscribe import` and `enscribe export` need Pandoc 3.10 or later. With an older Pandoc they stop with
  one line saying which Pandoc was found.
- The command and the library need Node.js 22 or later; 0.4.1 said 18.
- The command and the library list every package they load. `vfile` was missing, and an installer that
  gives each package only what it lists could leave it out.
