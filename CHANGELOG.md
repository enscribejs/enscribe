# Changelog

What each version of `@enscribejs/cli`, `@enscribejs/enscribe` and `@enscribejs/ehtml` changes for
someone who installs it. A change that such a person would notice adds its line under "Unreleased", in the
same branch as the change. A line stands under "Breaking changes" when an author or a script has to act: a
tag, a setting, an export or a command is removed or renamed; a number, an address, a list or a text changes;
or output that a script may read changes. A page that only looks different, with the same words, is under
"Changed". At a release, the person who publishes reads that section, corrects it, and gives it the version
and the date. The commit log is the record of every change.

## Unreleased

### Breaking changes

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
  display in a bold, a link or a reference inside a link or a reference, a note inside a note (its warning says to
  give that note a label and write `<xref @label>`), a `<summary>` outside a `<details>`, a `<dt>` outside a `<dl>`,
  and an `<email>` outside an author's block. Before, such a tag was read as a tag and then marked, moved or dropped.
  A closing tag that pairs with no opening tag is shown as typed, with a warning; before, it went through as HTML and
  the page showed nothing. A tag written over lines now pairs with its own closing tag, in order, whatever its name: a
  box holds a box of its name, a `<dd>` holds a `<dl>`, an `<aside>` an `<aside>`, and a closing tag indented as its
  opening tag is its own; before, the first closing tag of the name closed the outer one. A box shows its own closing
  tag in a fenced code block, and a box left open in a quotation or a list item ends with it.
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
    longer holds the style of a book's title above its chapter list: the live book adds that style to the page itself.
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

### New

- A word a tag takes in place of a setting can be written with the setting's name: `<table format=csv>` is
  `<table csv>`, and `<list type=ordered>` is `<list ordered>`. `enscribe lift` writes the word.
- In `@enscribejs/ehtml`, the vocabulary says where each tag may stand: beside `source_position: inline`, `top` for a
  tag that stands only at the top of a file (`<meta>`, `<config>`, `<data>`), and `named` for one that stands only in
  a tag whose entry names it (a `<caption>`, a `<dt>`, an `<affiliation>`). `contains: [opaque]` marks each tag whose
  words are not read as Enscribe (code, a formula, data), and `content.excludes` names the tags a tag may never hold
  anywhere inside it: a link and a cross-reference hold neither, and a note holds no note. A holder's entry names the tags an author writes in it: `<list>` holds
  `[block, li]`, and `<meta>`, a section, a chapter and a glossary name their own title tags. No page changes.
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
- `enscribe build` reads a document written in HTML with Enscribe's tags (an `.html` file whose root is
  `<emd-article>` or `<emd-book>`) into the same tree as the same document written in `.emd`. In a browser,
  `enscribe.defineElements()` shows such a document as written: numbered, linked, with its notes and references.
- A page of ordinary HTML with some of Enscribe's tags and no `<emd-article>` is read as a loose article:
  `enscribe build` writes its built file, and in a browser the library shows its tags.
- In a document written in HTML, a paragraph whose note holds paragraphs or a list is written `<emd-p>`, and it looks
  like a `<p>`. `enscribe build` says where a browser would cut a `<p>` short, and where an Enscribe tag has no
  closing tag.
- `enscribe build paper.html` writes the built file of an article written in HTML: the file as written, with
  Enscribe's parts written into its tags, and `default.css` beside it. A browser shows it whole with no JavaScript.
  `--fragment` gives the page the same document written in `.emd` gives.
- In a document written in HTML, a note's arrow back in the list of notes leads to the note's number in the text, in a
  browser and in a built file with JavaScript off. Before, it led nowhere. A theme styles that number with an ordinary
  rule, `sup[data-note-id]`, as on a page made from the shorthand.
- A document written in HTML loads Enscribe's library with two lines: `dist/default.css` in its head and
  `dist/enscribe-elements.js`, which loads the library and calls `enscribe.defineElements()`. Before, an author copied
  the library and the stylesheet from two folders of the package and wrote the call. The package's `dist/` now holds
  `default.css`, and a one-file page, and a live folder built with `--assets cdn`, load the stylesheet from there.
- The class `.visually-hidden` hides words from the eye only. A picture marked `.logo`, and a website's icon when its
  `<meta>` is marked `.logo`, is drawn light on a dark page.
- Importing a Quarto or an R Markdown file reads Quarto's blocks. A block labelled `#fig-…` or `#tbl-…` becomes the
  figure or table it frames, and a reference to it shows its number. A block labelled `#lst-…` becomes a figure that
  holds its code. A callout becomes a box of its kind. A code cell whose `#|` lines give a figure's label and caption
  becomes a numbered figure that holds the cell's code, which is not run. A passage written only for another output
  (`.content-visible when-format="pdf"`) is left out, and the run names it. Before, a caption came in as a loose
  paragraph and a reference to the block found nothing.
- Importing a Quarto, R Markdown or Markdown file reads the LaTeX written in it as a LaTeX file is read: tables,
  references, theorems and equations come in, and a `\label` inside `$$ … $$` labels its equation. Before, each piece
  showed as a marker, and a reference to such an equation found nothing. A heading marked `{.appendix}` becomes an
  appendix, lettered when sections are numbered.
- Importing an R Markdown file pastes in its child documents (`child="part.Rmd"`) where their chunk stood. Before,
  such a chunk came in as an empty listing.
- Importing a Quarto or R Markdown file reads a caption or a title written as a setting (`fig-cap="A *cup*"`) as
  Markdown, so its emphasis, mathematics and code come through. Before, the marks came in as typed.
- Where a Markdown link, picture or footnote, or a link named on its own line (`[site]: https://…`), shows as typed,
  the run says so once in each file, at the first, and says what to write instead, such as
  `<a https://example.com | my site>` or `<^ The note.>`. It says the same of a `\label` typed inside mathematics,
  of `<img>` and `<h1>` to `<h3>`, for which Enscribe has tags of its own, and of a code block opened
  ```` ```{r} ````. In a strict document, the mark on such a form gives the same words. Before, the page showed the
  characters, and nothing said why.
- A link can go to a place on another page of a website: `<a install#sec:windows | the Windows steps>` goes to the
  page `install`, at its heading or element `sec:windows`. A link written `<a href=#sec:windows>` goes there too when
  another page holds the place, and in a book cut into pages it goes to the chapter that holds it, as it does in the
  book built as one page. A link to a place that no page holds gets a warning, `link:place-missing`, in a lone document
  too. Before, `<a install#sec:windows>` was written out as the address `install#sec:windows`, which a built site does
  not have, a link to a place on another page or chapter stayed on its own page, and nothing warned.
- A citation style can be any CSL style, given as its file: `<config citation-style=styles/nature.csl />`. The path
  starts from the `.emd`'s folder, and a one-file page carries the file; with `enscribe render`, the file can be a
  web address. Every style is written in English. The LaTeX export writes a numbered style file as biblatex's
  `vancouver` style, which numbers the works as the page does, and any other style file as `authoryear`, with a
  warning. Before, the setting took only the three styles citation-js has, `apa`, `vancouver` and `harvard1`.
  web address. Every style is written in English. Before, the setting took only the three styles citation-js has,
  `apa`, `vancouver` and `harvard1`.
- A figure whose picture is a PDF (`<fig src=contour.pdf>`) shows that picture on the page: a build makes an SVG of the
  PDF's first page beside the page, `contour.pdf.svg`, with Poppler's `pdftocairo`, and a one-file page carries it.
  Before, the page named the PDF, which a browser does not show as a picture, and nothing said why. The document and its
  exports keep the PDF. A live page whose SVG no build has made shows the picture's words and says what makes it shown.

### Changed
- A picture named in a chapter kept in a folder is found in that folder wherever the chapter names it: in a cell of a
  table written in HTML, in a caption a table carries, in the rows of a `<table md>` and in a box. Before, the page
  looked for each of these beside the main file. A tip and a message about a file a chapter names quote the name as the
  chapter writes it (`<fig src=mug.png | …>`, `could not load data.csv`), and a tag the page shows as typed shows it
  so; before, they named it from the main file's folder (`ch/mug.png`). A name in a cell of a CSV, TSV or JSON table
  is still looked for beside the main file.
- In the book editor, an edit of a file that the book names two ways (`one.emd` in one place, `/one.emd` in another)
  shows in both places. Before, the place that used the other name showed the old words until the page was loaded again.
- An include, `<include src=part.emd />`, is followed only on a line of its own, outside any tag, quotation or list
  item, as before. One written inside a box, a quotation, a list item, a line of text or a minipage now shows a box where
  it stands, with one sentence, the same everywhere, and the run says it once, with its line (`include:not-followed`).
  Before, the page showed the tag as typed and the run called it an unknown tag; in a minipage, the box said that an
  include is not allowed there. A `<section src>` or `<chapter src>` written inside a tag keeps its heading, with the
  box of a file that cannot be read after it, saying the same sentence; before, its file was left out and nothing was
  said.
- An export to Quarto writes a list of references that the page shows with more of the article after it where the page
  shows it, with its heading at the page's level and its `::: {#refs}` block. Before, it wrote the list after the last
  section. An export to LaTeX still prints it at the end, where Pandoc's template puts it.
- Under a document's title, each author is a row: the name, then in a column beside it each affiliation and an email,
  one to a line, the column starting at the same place for every author, as Quarto's title block shows them. An editor
  is a row the same way, and the page says it is an editor: last in its second column, "Editor", or its role, such as
  "Series editor" for `role=series-editor`. The date and the keywords each stand on a line of their own, the keywords
  after "Keywords:". Before, the authors, their affiliations, the editors, the date and the keywords ran on as one line
  ("Imogen Farrow University of Leeds , Tarun Banerjee 2025-03-04 moths, …"), with a space before each comma, and
  nothing told an editor from an author. The page's words are the same but for each editor's role (its HTML gains each
  author's `<name>`: see "Breaking changes").
- Every list of references the author writes is filled (`<bibliography />` twice shows twice). Before, a second list
  showed nothing. A chapter file built alone shows its list, with the works it cites, notes included; before, its list
  stayed empty.
- A list of references written in a chapter of a book in one file stands in that chapter, and the chapter goes on
  after it. Before, the list went to the end of the book, and the chapter's words after it left the chapter.
- A book built with one page for each chapter, a website's books included, gives a titled list its main file writes
  outside a chapter a page of its own, named from its title (`references.html` for "References"): at the end of the
  book, or between the two chapter files its main file writes it between. The list of chapters and the "previous" and
  "next" links show it. Before, that list was on no page. A book with no chapter yet that writes such a list has that
  page too, and its warning says "its pages are its cover and its list of references".
- A titled list a book's main file writes outside a chapter stands in a chapter of its own, titled by the list's title
  and with no number, as in LaTeX and Quarto. The words
  the main file writes after the list, up to the next chapter, are in that chapter, with their notes and headings. In
  a book with one page for each chapter they are on the list's page; before, they were on no page. A titled list written
  before the first chapter stands there, a page before chapter one; before, it went to the end of the book. The contents of a
  book on one page list that chapter; before, they left the book's list out. The JATS export writes the chapter as a
  `<book-part book-part-type="bibliography">`. The Quarto export writes a list a chapter of a book in one file holds in
  that chapter, as the page shows it; before, it wrote the list at the end of the book.
- A link to an entry of a list of references (`<a href=#ref-KEY>`) no longer gets the warning that it finds no such
  place. In a book with one page for each chapter, and on a website, it goes to the page that holds the entry.
- The record of warnings a page carries (`data-enscribe-diagnostics`) names no folder of the author's computer. Each
  warning names its file as the document names it (`ch1.emd`). A warning made of Pandoc's words, such as a reader's,
  says on the page only that Pandoc warned; the command prints Pandoc's words, unless it runs with `--quiet`. Before,
  a warning named the path given on the command line, and the page carried Pandoc's words with the paths they name.
- With the heading signs turned off (`heading-links=false`), a link the author writes to a heading lands on it: on the
  same page, from another chapter of a book cut into pages, and from another page of a website, built or live. Before,
  the heading had no address and the browser did not move.
- In `@enscribejs/ehtml`, three examples of `<note>` hold only the example's HTML. Before, each held the whole page,
  with the hover preview's stylesheet and script: about 60,000 characters. `data.js` is about a third smaller: 541 KB
  before, 353 KB now.
- A list of references written between two sections (`<bibliography />`) stands there, as a section of its own at their
  level. Before, it was moved after the last section. A list written after the last section stays at the end. An import of
  a Pandoc Markdown, Quarto, R Markdown or LaTeX file says the list is moved only when it stands after an appendix.
- A reference with no words of its own to a figure, table, equation, statement, box or code listing that has no number
  shows a short blank with a line under it, a link to the target; a screen reader names it by the target's kind
  ("figure"). Before, it showed the end of the target's label ("off" for `fig:off`). A heading with no number still
  shows its title, and `<xref @fig:off | the cup>` shows the words given.
- A reference to a glossary entry with an id (`<xref @term:otter>`) is a link into the entry, showing its term ("Otter"). Before,
  the page showed an error mark and the run said the target was not found.
- The page sets an `<eqnarray>` (or `<math eqnarray>`) as LaTeX sets it: in three columns, right, centre and left, so
  the right-hand sides line up under one another and the `=` stands in a column of its own. A fraction in the first or
  last column keeps its full size. Before, the rows were set in pairs of columns, right then left, so the right-hand
  sides did not line up and a gap followed the `=`. An export to JATS, Quarto or Pandoc writes the display as LaTeX's
  array of the same three columns, `\begin{array}{rcl}`, where a fraction in an outer column is set smaller than on the
  page; before, it wrote `aligned`.
- A display equation stays in its paragraph, as in LaTeX, in every spelling (`<$$ … $$>`, `<display-math>`, `<math>`,
  `<align>` and the other environment tags): the words after it go on with the paragraph, and a display on the line
  under a list item's or a quotation's words goes on with that item or quotation. A display alone between blank lines
  shows as before. Before, a display that stood on lines of its own ended its paragraph, and the words after it began
  a new one. The JATS export writes a display inside a paragraph as a `<disp-formula>` in the `<p>`; before, it wrote
  the formula's TeX as words.
- An inline formula opened alone on its line with a setting and never closed, `<inline-math .k>`, is flagged where it
  opens. Before, it showed an empty formula, with no message.
- A formula with a mistake, or a command the formula does not know, is drawn in the theme's error colour, so it is easy
  to read in dark mode and follows the theme. Before, it was always the same dark red, hard to read on a dark page.
- A note's number sits against the word before it when one space or a line break stands between them: "every
  prime.¹". Before, the page showed a space before the number ("every prime. ¹"), as did the JATS export. Two spaces
  still show one. Citations and cross-references keep their space.
- A heading that holds a note is listed by its title alone: in the contents, the book's chapter rail and "on this
  page" rail, and a separate chapter page's title. Before, the note's number was glued to the title ("A heading1").
- A heading inside an abstract, such as a structured abstract's Background and Methods, is not listed in the
  contents, the sidebar of `--toc`, or a book's lists, as a heading inside a box is not. It still shows in the
  abstract, with no `#` link of its own and no `id` unless its author wrote one. Before, it was listed among the
  paper's sections, and `--toc=auto` counted it.

- A page Enscribe makes follows the browser's own text size: a reader who sets a larger text size in the browser's
  settings gets it, and the gear's text size applies on top. The widths at which a page changes its layout follow it
  too, so a book's text keeps its room. Before, the page stayed at 16 pixels whatever the browser was set to. At the
  browser's default size a page looks as before.
- On a phone (a window 30em wide or narrower, 480 pixels at the browser's default text size), the gear's text size
  changes the text, as in a wider window, and the text is a step smaller than the page's text size, the theme's or the
  gear's. Before, the text there was 0.95rem whatever the gear or the theme said: the gear did nothing on a phone, and
  `compact`'s text was larger on a phone (15.2 pixels) than in a wide window (14).
- In a book read live in the browser (built with `--live`), the link to another chapter opens it at its top, or at
  the section the link names. Before, the next chapter opened at the height the reader had left the last one.
- A book written in one file opens live (`enscribe build book.emd --live`, and as one file): its cover and each
  chapter, read in the browser; its chapters have no file of their own to edit. Before, the page showed only "Failed
  to mount the live shell: mountLiveBook: source is not a multi-file master".
- Save, on a page kept as one file that has no file name of its own in its address, suggests a name made from the
  title as a page's name is: "How fast tea cools" gives `how-fast-tea-cools.html`, and a title in Greek or with
  accents keeps its letters (`αρχή-του-ποταμού.html`). A long title's name is cut as a page's is, at its last whole
  word within 80 characters. Before, it kept capitals and only the letters a to z, so such a title gave
  `enscribe-document.html` or lost its accents (`R-sum-and-Caf.html`).
- An article read live in the browser opens at the section its address names (`paper/#sec:results`), as a built page
  does. Before, it opened at its top and stayed there.
- In lists of contents (a book's lists, and an article's `<config toc>` list), a space stands between a number and its
  title, whatever the number's width: "1.1 Aerial Transects". Before, a number such as 1.1 touched its title.
- The contents list that `enscribe build --toc` puts beside an article shows a space between a section's number and
  its title, "1.1 Deep wells", with the number in a column of its own as in every other contents list. Before, each
  number touched its title: "1.1Deep wells".
- In a book with its notes in the margin, the arrows to the next and the previous chapter are not drawn beside the
  text on a wide screen, as in a book whose lists float; the links at the chapter's foot lead on. Before, the arrows
  covered the text and its notes.
- In dark mode and in every theme, a book's arrows to the next and the previous chapter and its button back to the top
  have the page's background. Before, they stood white on a dark page, and on the cream page of the `tufte` theme.
  Beside a book's text, an arrow at rest shows its chevron in the theme's muted text colour, easy to see in light and
  dark mode. Before, the whole arrow was half faded, and its chevron hard to see against the page.
  Everything Enscribe draws around a page takes the theme's colours the same way: the focus ring of an arrow follows
  the link colour, the editor's message of an error is in the theme's error colour (lighter on a dark page, where the
  old red was hard to read), and the hover preview of a reference has the page's background, words and border in
  light mode too. The bar's menus and the notes of the settings panel have the settings panel's shadow, a little
  deeper than before, and the settings panel's "i" mark is in the theme's body font (a sans-serif in `modern`, where
  it was Georgia).
- A book built as one page with `--toc --chapter-nav`, which shows one chapter at a time, shows that chapter's own
  links to the previous and the next chapter once: "← 1 Wells". Before, a second bar stood under them, each number
  touching its title and a note in the title adding its number ("← 1Wells1"). With `page-navigation=false` the
  paging view now shows no such links, as a book does everywhere else; with `chapter-nav=false` too, the book is not
  paged.
- A book's text keeps one width and one place on every page, whichever lists the book shows and on whichever side:
  a list turned off or moved leaves its margin empty, and margin notes widen the right margin, not the text. The text
  is as wide as an article's, and the arrows to the next and the previous chapter stand beside it in every book.
  Before, the text changed its width and its place with the lists and between a book's pages (on a website, a book
  with no list ran its text across the whole window), and the arrows covered the text of some chapters, or were not
  drawn in a book with its notes in the margin or a list moved.
- An article is laid out as a book's page is: its margin notes stand a gap from the text; with its contents list on
  the right and notes in the margin, the list stands in the notes' margin, over them, and in a window narrower than
  about 1370 pixels the text is wider; and on a phone every page has the same side margins. Before, an article's margin notes touched the text, a contents list
  on the right took a column of its own beyond the notes, a website's page with margin notes ran its text from edge
  to edge in a narrow window, and on a phone a website's page, or one with a contents list, had wider side margins
  than a page on its own.
- A page becomes one column where its text would be narrower than 66 characters (428 pixels in the default theme),
  so the window width at which it does follows from its margins: a book at 1020 pixels, a book with margin notes at
  1084, an article with a contents list at 748, one with margin notes at 812. Before, every page became one column
  at 900 pixels: there a book's text was 308 pixels wide (244 with margin notes), and an article with a contents list
  lost it beside the text although the text had room.
- A page has its three columns where the box it stands in holds them, not the window. So on a website with a
  sidebar it has them only where the room beside the sidebar holds them, and is one column below that, as in a narrow
  window, on the built site and in the live copy. Before, a page took them by the window's width, and beside the
  sidebar a book's text could be 188 pixels wide. A page of its own measures the window less a scrollbar the browser
  draws beside it, so in such a browser it becomes one column about 15 pixels sooner than before. A browser that
  cannot query a box's size (Chrome before 106, Firefox before 110, Safari before 16) shows every page in one column.
- On a website with a sidebar, in a window 900 pixels wide or more, the sidebar stands at the window's left edge, and a
  page has the rest of the window beside it: in a wide window a book's text is as wide as its settings make it, 712
  pixels in the default theme. Before, the sidebar and the page stood in a frame at most 84rem (1344 pixels) wide in
  the middle of the window, and a book's text stayed at 496 pixels in any wider window.
- A website's footer, written once in its main file (`<footer src="footer.emd">`), shows on every page of the built
  site and of the live copy, as the words of its file, below the page and in its room: beside a sidebar, in the room
  the sidebar leaves. Its links to pages, its pictures and its cross-references work on every page, and a link to a file
  leads to the file's place in the site, as a page's does (the build copies no linked file). A footer that holds what
  belongs to a page and not to the site (a heading, a note, a numbered figure) is said in one line of the build's
  warnings. Before, the built site had no footer, and the live copy showed
  "⚠ footer failed to load", its file not copied.
- A book's chapter arrows (‹ and ›) stand in the gaps beside the text wherever the text stands, beside a website's
  sidebar too, and stay at the window's middle while the reader scrolls the chapter, but never below its end: on a
  page that ends higher, such as a book's cover or a short chapter, they stand at its end, beside the links at its
  foot. Before, they were fixed at the window's middle and placed from the window's width, as if the page stood in its
  middle: beside a sidebar they stood on the chapter list and on the text.
- In a book, each chapter arrow is two thirds of the gap beside the text, and at most as large as before, so it keeps
  clear of the text and the lists in every theme. In the `compact` theme, whose gap is narrower, the arrows are
  smaller: about 19 pixels across at the browser's default text size, in place of 32. Before, they were as large there
  as in the default theme, and touched the text and the lists. Now, whatever its size, an arrow takes a click anywhere
  in a square 24 pixels across around its middle, or a little narrower than the gap where the gap is narrower.
- After a note in the margin (`<note position=margin | …>`, or every note with `note-position=margin`), the space
  before the next word stays: "three seasons.¹ Each count". Before, the words ran into the note's number.
- A box (`<aside>`, of any type, with or without its border) has space above and below it, as a figure has. Before,
  the text after it touched the box.
- A `<ul>` or an `<ol>` written in a `.emd` file gets the tip toward `<list>` in its message, as `<img>` and `<h1>`
  get theirs: "Enscribe's tag for a list is `<list>`". Before, the message named the tag only. The element reference
  has a page for `<list>`.
- In the editor, `<chapter>` in an article has the dotted line of a tag Enscribe does not know, as the page says.
  Before, the editor read it as a book's part and drew no line.
- A word in a sign is read as in the named tag: `<## +listed | Title ##>` is `<sub-section +listed | Title>`, and a bare
  `listed` in either sets nothing and is said, so `lift` writes `<sub-section | Title>`. Before, a bare word in a sign
  was kept as a stray word, and `lift` wrote `<sub-section listed | Title>`.
- A book with no part of any kind yet (no chapter, preface or appendix), built as separate pages, is built as its
  cover, `index.html`, and the build warns once that the book has no chapters. Before, the build stopped and made nothing. A website's page that
  is such a book is built too; before, its address showed the page that says it failed.
- A book's cover is the first page of its reading order: it carries the "next" link and arrow to the book's first
  part, and the first part's "previous" leads back to it, on the separate pages, in the live book and on a website,
  whether or not the list of chapters is shown. The cover says "Select a chapter to begin reading." only when it shows a
  list of chapters. Before, a cover with its list of chapters off held no link at all, and still said "Select a chapter".
- In a book with its cover off and a preface or an appendix but no chapter yet, the words written before that part
  stand at its head, under its title: on the page the book opens on, on one page, and in an export to LaTeX or Quarto.
  Before, they showed on none of its separate pages, nor in the live book; on one page they stood after the part, and
  the export put them before it.
- A caption of one paragraph stands on its label's line: "Figure 3. Compilation flow". Before, it stood under the
  label. "Minipage 1." and "Box 1." are bold, as "Figure 1." is.
- In a note's list, each note's number, words and arrow back sit in one run, as in a printed footnote. A numbered list
  inside a note shows its numbers and its indent; before, it had neither.
- Notes no longer disappear. Before, on a wide screen a note set in the margin hid all the others, and a chapter that
  is a page of its own, or a book's cover, lacked the notes listed elsewhere.
- In a book that collects its notes in one chapter (`note-scope=document`), cut into pages or read live, the arrow
  beside each note on that chapter's page leads back to the note's number, in the chapter that marks it or on the
  cover. Before, it led nowhere: it pointed at a place on its own page that is not there.
- In a book cut into pages or read live, a note's number and a reference to the note (`<xref @note:dawn>`) lead to the
  page that holds the note: the chapter that marks it, or the cover. Before, they could lead to another page: the cover,
  when the book lists its notes there with `<endnotes />`; the page of the notes, when the note stands in a table's
  cell, in a caption written as `caption="…"`, or in a part after the Notes chapter; and the Notes page, for a note
  marked on the cover. On a website, a reference from another page to a formula labelled in a table's cell or in such
  a caption now finds it; before, it was an error.
- `enscribe build` places an `<endnotes />` written in a document's main file where it stands, as `enscribe render`
  places it in a document of one file: in a book written in one file with `<config note-scope=document />`, an
  `<endnotes />` after `<chapter | Notes>` gathers the book's notes in the Notes chapter. Before, the build showed a box
  there saying the placement was "deferred", and the Notes page of a book cut into pages held only that box. The same
  goes for the main file of a book or an article whose parts are in files of their own, under `render` and
  `export-jats` too, and in the live view and on a website. `enscribe build --help` no longer calls the marker
  deferred.
- Words written right after a block's closing tag on the same line are read as a line is. Before, their first
  character was lost and the tag showed as text.
- Code written with opening and closing tags, such as `<code>a > b</code>`, works inside a footnote or any tag
  written with a bar, when it closes on the same line. Before, the footnote ended at the code's first `>`.
- A footnote, or any tag whose words run over several lines, holds them when a lone backtick or a dollar sign, such as
  money written `$5`, stands earlier in its paragraph. Before, the tag was cut where its next line began like a list
  item or a heading, and flagged. Where the backtick's partner comes on a later line, the lines between stay in the
  paragraph, in the code, even when they begin like a list item, as Pandoc reads them; before, such a line could start
  a list.
- A `$$` left without its partner, or a formula tag opened in a line and never closed, no longer cuts a code block, a
  box or a list written in the lines after it, in any file of a document: the page shows the flag where it stands, and
  the rest as it reads with the `$$` written `\$\$`, a footnote after it on its line included, and emphasis written
  around it. Before, such a block was cut at its first blank line, and what followed was misread.
- An opening tag of words with no closing tag, such as `This is <b>bold text`, is flagged with a warning that names it
  and its line, and the words after it show. So is one alone on its line that gives only a class, such as `<b .warn>`.
  Before, each became an empty tag and nothing said so. An opening tag that names something else to show, a link's
  address, a picture's file or a citation's key, stays whole, as before.
- A picture written alone on its line with no closing tag, such as `<fig src=cup.png>`, shows the picture, as
  `<fig src=cup.png />` does. So does any block tag whose opening tag names something to show or that holds no words,
  such as `<bibliography>` or a `<config …>` alone on its line. Before, each was flagged as a tag with no closing tag.
- An HTML opener left open in a line of text, `<!--` with no `-->` in its paragraph, or `<!DOCTYPE`, `<?`,
  `<![CDATA[` or a tag's quoted value with no closer on its line, gets a warning that names it and its line; the page
  shows its characters, as before. A tag written over lines after it, such as a footnote that holds a list, now reads
  whole. Before, nothing warned, and such a footnote was cut and flagged, with its list outside it.
- A line that begins with `<!--`, `<?`, `<!DOCTYPE` or `<![CDATA[` and is never closed no longer hides the rest of
  its list item, quotation or document: its characters show as words with a warning that names it and its line, and
  what follows reads, headings, boxes and included parts among it. Before, everything after it was shown as typed, as
  raw HTML, with only the warning that raw HTML is passed through.
- A code block whose closing fence never comes gets a warning at its opening fence; the rest of its list item,
  quotation or document is still code, as Markdown reads it. Before, nothing said so.
- A tag left open in a book's main file, or a `$$` left open in a main file before an included part, no longer leaves
  out the chapters or the part after it: Enscribe reads each file, and gives back what a tag left open took, before it
  puts the files together. Before, the chapters after such a tag were empty, and the include showed as an unknown tag.
- Code and mathematics written by name (`<inline-code>`, `<inline-math>`, `<display-math>`) show. Before, they left
  an empty place on the page and in exports. A tag that runs over three or more lines inside a sentence no longer
  stops the whole document. `lift`, `lower` and the imports keep code and mathematics whole, and what no form can
  hold is marked, with a message that names the place.
- Words indented inside a tag, such as a `<title>` line indented inside a `<meta>`, are read as the page reads them
  by `lift`, `lower`, the Pandoc export and the step that finds a document's title: as words, not as code. A
  website whose `<title>` line is indented has its own name in its bar and its pages' titles; before, a built one
  said "Enscribe" and a live one showed no name. A website's page whose `<title>` line is indented takes its address
  and its title from that title, as a page with the line not indented does, so its address may change. `enscribe
  render` and `build --live` give such a page its title in the browser's tab, not its file's name. `lift` keeps an
  indented `<aside>` body, and a `<table md>` in one, as words and a table; before, it wrote them as a code block.
- Code in a sentence that is too long for a line of its own breaks at the edge of the column. Before, on a phone,
  a long path or address ran past the edge, and the page slid sideways.
- A value after `=` can begin with `-`, `+` or `@` without quotes, as in `href=-notes.pdf`. Before, the link or the
  picture was lost and nothing was said.
- A heading written `<# … #>` can hold mathematics, code or another tag in its title. Before, it showed a tag error.
- The docs site's menu is regrouped into Home, Usage, Import and Export, Try It! and About. Its pages' addresses
  moved with it, as every website's do: Design is at `about/design/`, and the Authoring Guide, Writing in HTML,
  Theming and both vocabularies are under `usage/`. Before, most of those pages stood alone in the bar, at the
  site's top, and the vocabularies under `reference/`.
- On a website, in a window 900 pixels wide or more at the browser's default text size, a group's list in the top bar
  opens when a mouse pointer comes onto the group's name, and stays while the pointer moves into it; it closes a
  moment after the pointer leaves. A click on the name keeps it open, and Escape closes it. A tap, Enter and Space
  open it as before. Before, only a click or a key opened the list.
- On a website, in a window narrower than 900 pixels at the browser's default text size, such as a phone's, the top
  bar is one row: a menu button (three lines), the site's name and its corner. The button shows the bar's pages and
  groups in a column under it, where a group's list opens in place and its titles wrap. Where scripts do not run, the
  bar wraps as before, and a group's list stands just under it, across its width, its titles wrapping. Before, the bar
  wrapped onto as many rows as its items needed (three or four on a phone with large text), and a group's list hung
  from its name and could run past the window's right edge.
- On a website, a page in a menu group whose title has no letter from a to z and no digit, such as `Ελληνικά`, or in a
  group with no title, links to the other pages from the folder it stands in, and the other pages link to it the same
  way, the README's links too. Before, its links climbed one folder too many, and the home page linked to it from the
  server's root.
- On a live website or book, a click on a link with a key held does what the browser does with any link: Ctrl (Cmd on
  a Mac) opens the page in a new tab, Shift in a new window, and Alt saves it. The same holds for the links of a book's
  paging view (`--chapter-nav`). Before, such a click opened the page in the same tab.
- The live copy of a website (`build --live`) takes the theme, `text-width` and `wide` its main file sets, on every
  page that sets none of its own, as the built site does. Before, its pages kept the default theme.
- A page of a website that sets its own theme shows that theme alone, on the built site, in the live copy, in the
  editor and in a one-file copy: a book in its main file as an article in its own, and `theme=default` too. Its own
  `text-width` holds there as well. Before, an article's own theme was laid over the site's (a `tufte` article on a
  `compact` site kept `compact`'s text size), `theme=default` gave the site's theme, and a book's own theme was not
  read.
- On a website, the brand, the bar's links, a menu's items and the repository's mark keep their colours after the
  reader has opened their pages, and so do a book's chapter arrows and a note's way back to its mark. A link in a
  page's text still takes the visited colour. A pointer over a visited link shows the hover colour, as over any link.
  Before, a link whose page the reader had opened turned to the visited colour, blue in the default theme, also under
  the pointer.
- The first line of a Markdown code fence is read like the opening of a code tag: after the language it can take an
  id, classes and settings (```` ```python #code:a ````). Before, only the language was read. Words it cannot read are
  named in the run, and the code still shows. A code block written `` <``` python | `` with its code on the next line
  no longer begins with an empty line. A `caption=` or `title=` on a code block is named in the run, which says how
  to caption a listing.
- An inline code sign takes its language and other settings only right after its back-tick, with no space, as a
  Markdown fence takes its language: `` <`python | factorial(n) `> ``. With a space after the back-tick, everything up
  to the closer is code, a bar included: `` <` ls | wc -l `> `` shows `ls | wc -l`. One space at each side of the code
  is the sign's own, as in a Markdown code span. Before, `` <` ls | wc -l `> `` showed `wc -l` in the language `ls`,
  and the space before the closer showed in the code. A code block's sign is as before. An earlier `enscribe lift`
  or `lower` wrote code that holds a bar as `` <` |a | b`> ``, which now shows the code ` |a | b`, its bar and space
  included: write it `` <` a | b `> ``.
- A table that loads a file takes its format from the file's ending (`.csv`, `.tsv`, `.json`, `.yaml`). Before,
  `<table src=yields.csv />` drew an empty table and said nothing. A value in quotes can hold a comma, a line break or
  a doubled quote; before, a line break started a new row. A row with more or fewer values than the header row is
  shown as written, with a warning. `+parse-text` and `parse-columns` work on rows from a file or a dataset; before,
  they did nothing there. Each problem with a table's data is said under the table and in the terminal.
- Enscribe shows a date in a table written in YAML as you wrote it: `2024-01-01`, or `2024-01-01T10:30:00Z`. Before,
  it showed a date and time in the time zone of the computer that made the page, such as `Sun Dec 31 2023 16:00:00
  GMT-0800 (Pacific Standard Time)`, a day early west of UTC.
- A table written in JSON or YAML shows its columns in the order you wrote them, a column named like a year, such as
  2023, included. Before, such a column came first.
- A cell of a table written in JSON or YAML that holds a list or a map is empty, and the table says which row and
  column, since a cell holds one value. Before, it showed a list's items joined by commas, or the words "[object
  Object]", and said nothing.
- A data table with `+parse-text` shows formatting in its header row too, and so does every data table in a document
  with `<config parse-data-tables />`. A header `*Crop*` shows *Crop* in italics, in a CSV table and in a JSON key.
  Before, the header row showed what was typed. Under `parse-columns` alone, it still does.
- In a data table that shows formatting, and in a table written in HTML, a cell that begins like a heading, a list item
  or a quotation shows as typed, as in a Markdown table: `# of plots`, `- none`, `>65 years`. Before, `# of plots` showed
  a section holding "of plots", `- none` a list and `>65 years` a quotation.
- In a data table that shows formatting, and in a table written in HTML, a cell's words read as the same words read
  in a paragraph. A note in a cell keeps its paragraph, a figure's `caption="…"` is its caption, a strict mode reads no
  Markdown in a cell, and a tag left open in a cell is flagged, with the words after it shown. Before, a note in a cell
  had no paragraph, a figure showed its words as its caption and lost its caption, a strict mode still read `**bold**`
  in a cell, and a tag left open took the rest of the cell into its flag. What the run says about something in such a
  cell is printed too: in a data table naming no line, in a table written in HTML naming the cell's line in its file;
  before, some of it was lost. `enscribe export` reads these cells as the page does.
- A Markdown table's cell is read as a data table's cell is: a tag in it reads as the same words read in a paragraph.
  `<b \| it's bold>` is bold, a link whose words hold an apostrophe is a link, and a footnote that holds a link reads.
  Before, such a tag showed as typed, or as a flag. A tag left open in such a cell is flagged at its place; before, it
  showed as typed, with nothing said. In a strict document, a `<table md>`'s cells read no Markdown, as the rest of the
  document reads none; before, `**b**` in one was bold.
- The flag and the warning for a Markdown table with `src=` (`<table md src=rows.md />`), or for a stored table of
  Markdown rows, say to put the whole table, its `<table md>` tag too, in the file, and to bring the file in with
  `<include src=…>` on a line of its own. Before, they said to keep the rows in a file with `<include src=…>`, but an
  include inside the table's tag does not bring the rows in.
- A table written in HTML says what it does not show, and a table with `src=` and words after the bar says that the
  words are not shown and how to write a caption.
- Every warning about a missing picture, dataset or file is printed in the terminal too. Before, some were marked on
  the page only. A warning about something inside a tag, a setting, a table row or a library entry names its own line
  and column in the file. Before, it named the tag's line, or counted from the tag.
- A tag left open, a tag whose inside Enscribe cannot read, and an escape Enscribe does not know, such as `\q`, are
  printed in the terminal by `enscribe render` and `enscribe build` as warnings, with the line each stands on, in the
  words of their mark on the page, and the page's record of warnings holds them. Before, they were marked on the page
  only, and the terminal, the summary and the page's record said nothing of them.
- `enscribe build` of an article, a book on one page or a document written in HTML prints every warning made while
  its page is made: a tag Enscribe does not know, an item outside a list, a link to a place that is not there. Before,
  it printed none of these, though `enscribe render` did. An article's or a book's page held them in its record.
- `<config theme=default />` is the default theme, as the list of settings says, and gives no warning. Before, it was
  warned about as a theme Enscribe does not know, though the page showed the default theme all the same.
- On a website, a heading opened by its address stands below the top bar in a window 900 pixels wide or more, and in
  a narrower window the bar scrolls away. Before, the bar could cover the heading. The settings button is a gear that
  reads clearly at its size. A long heading can break one word earlier, to leave room for its `#`.
- When you change a setting in the settings panel, the panel changes that setting in the document's `<config>` and
  nothing else. Before, a value with a `/` in it was cut at the `/`: picking another citation style in a document with
  `<config citation-style=styles/ieee.csl />` wrote `citation-style=vancouver/ieee.csl`, and Default left
  `<config/ieee.csl />`. A value with a space is now written in quotation marks. A setting added to a `<config>`
  written with opening and closing tags goes into its opening tag; before, it went into the closing tag, `</config
  theme=tufte />`. A new `<config>` goes after a `<meta … />` written as one tag; before, it went at the top of the
  file, or into a code block that showed `</meta>`.
- The gear's sliders start at the page's own text size, line spacing and text width, and Reset puts them back there.
  Where a page's own value lies outside a slider's range, such as a text width under 540 or over 1000 pixels that a
  document sets, the slider's range grows to take it in, also when the reader has set another value; a value the
  reader sets there shows on every page. Before, the sliders started at the default theme's values on every page, so
  in `compact` one step down in "Text size" made the text larger, and a slider could not reach a page's value outside
  its range.
- A built website links only the icons its `assets` folder has, copies a shortcut (a symbolic link) in that folder as
  the file it points to, and names a shortcut that points to nothing. A page shared elsewhere shows the site's own
  picture only when the build has `--site-url` and the site has `assets/icon-512.png`. Before, it showed Enscribe's
  logo. A website that does not ask for the editor no longer carries four files that no page used (4.1 MB).
- A website page's description, which a search engine and a shared link show, is the first paragraph of the page's
  own text. Before, it could be the title or the words of a box, a frame or a figure that came before that
  paragraph.
- A chapter's page is no longer empty when a picture's description or a heading names `<book-part>`. On a website, a
  page's contents list no longer leads to another page that has a heading with the same id. A live page opens at an
  address with letters other than a to z.
- In the editor, printing prints the page with your last change, without the buttons. A book with a missing chapter
  file can be edited; before, the editor showed only an error. A book opened live draws its diagrams and its music;
  before, it showed their source. The editor no longer closes a typed `<$>` with `</$>`.
- In the editor, a diagram drawn while the source stands alone is whole in View: when Edit is pressed at once after
  View, in a chapter reached by a link while editing, and on a page that opens in Edit. Before, it could be an empty
  square until the next change.
- In the editor on a dark page, the strip of line numbers, the current line, the selection, the cursor, the list of
  completions and the search panel take the page's dark colours. Before, the strip and the list were light, the
  cursor was black, and selected words and the list's words could hardly be read. On a light page the current line
  and the highlights are now tints of the page's colours, and the search panel's buttons are flat.
- In the editor, a key typed on an empty line inside a part written over several lines, such as a tag, a code box or
  a fence, goes in where it is typed. No other character changes. Before, `x` typed on the empty line between `A` and
  `B` in an `<aside>` left `A` and `xBB`. The editor now uses CodeMirror's `@codemirror/view` 6.43.6 or later, which
  mends this.
- Enscribe puts a diagram that has a caption, a title or a number inside a `<figure>` with them, as it does for a
  drawing. Before, the caption came after the diagram with no `<figure>` around the two, which HTML does not allow, so
  a screen reader could not tell which diagram it belongs to. A captioned diagram now has a figure's space above and
  below it, and a tune drawn at build time shrinks to fit a narrow column.
- In the live editor, a file you name while typing, in an `<include>` or a `<section src>`, is fetched after the pause,
  and the page shows its text: in a book, an article and a page of a live website. Before, the page showed "child
  source not preloaded" in its place until it was loaded again.
- A book, or an article written over several files, shown live prints its warnings in the browser's console, each
  naming the file it is about (`ch1.emd:1:68 — Reference target not found`). Before, it printed none of its run's
  warnings, while the same warning in a document of one file was printed.
- A website shown live prints its runs' warnings in the browser's console, each naming the file it is about
  (`sources.emd:1:38 — Reference target not found`). It prints the menu's and the footer's as the site loads, and a
  page's the first time the page is shown. Before, it printed none of its runs' warnings. What drawing a book
  page's chapter says (a tag Enscribe does not know) still prints nowhere, as on a live book.
- `enscribe render` copies a picture whose name has a space in it, and an import into another folder takes its
  pictures with it. A picture path that climbs out of the page's folder (`../../up.png`) is named and not copied.
  Before, `render` could overwrite a file outside the folder.
- `enscribe build` writes only into its output folder. On a website, a picture or the site's icon whose place would
  stand outside the built site, such as `../../pics/a.png` shown by a page one folder deep, is named and not copied. A
  live folder does not hold a file named `./../a.png` or `img/../../a.png`, nor a website's page at `../elsewhere`, and
  says so, as it already did for `../a.png`. Before, each was written beside the output folder.
- A file a document names is read by its web address: `my%20notes.emd` is the file `my notes.emd`, and a `?…` or `#…`
  tail, as in `data.csv?v=2` or `part.emd#intro`, is no part of the file's name. `enscribe render` and `enscribe build`
  read such an included file, a section's file, a library and a table's data. A live folder and a one-file page hold
  them. A website build, `enscribe export-jats --package` and `enscribe export` find a picture named so. Before, only
  the live page read them so: the command line said each was not found, and a live copy of a website stopped. A name
  with a `:` before its first `/`, such as `fig:data.csv`, is a web address of another kind, as in a browser, and is
  not found: write the `:` as `%3A`, `fig%3Adata.csv`. Before, the command line read it as a file.
- A loop back to a file through another of its names is caught at its first return: `<include src=/notes.emd />` or
  `<include src="notes.emd?v=2" />` in a file that `notes.emd` includes. This holds on the command line, live, in a
  one-file page, in a website's live copy and in the editor of a built website. Before, the document was pasted in once
  more, and the loop was caught at its second return. `enscribe build --live` of a website whose page leads back to
  itself so no longer stops with "that path is a directory".
- A file named by a web address that answers with a web page, such as the page GitHub shows about a file
  (`https://github.com/…/blob/…`), is not read as the file: the run says the address gave a web page, not the file, and
  to name the file's own address. So is such a page that begins with HTML comments, a byte-order mark or an XML
  declaration (`<?xml …?>`). A server that sends a data file, or a CSL style, and calls it a web page still has it
  read. Before, Enscribe read the page's HTML as the file: a table filled with pieces of it.
- A command given a library, a citation style or a table's data named by `//` and a host, with no scheme, or a picture
  a one-file page carries named so, says that it cannot fetch an address without its scheme, and to write it with one,
  as `https://…`. Before, it said Node's words, "Failed to parse URL from //…". A page still reads such an address on
  its own scheme.
- A one-file page (`enscribe build --single-file`, and a website's `--one-file` copies) carries each picture it shows
  by a web address: the build fetches it, says that it did, and the page shows it with no network. A picture the build
  could not get, or one a browser does not show as a picture (a picture in PDF), is not carried: the build says why,
  once, and the page loads it from its address when it is opened. Before, the page kept the address, and the build said
  it needed no network.
- A live folder (`enscribe build --live`) of an article or a book holds each file its build fetched (a library, a
  citation style or a table's data named by a web address) in its `index.html`, and its page reads it there, on any
  server and with no network. The build says each address it fetched, and each it could not fetch, and its words name
  the files it holds. Before,
  the build fetched nothing, and the page fetched each address when it was opened, which a browser does only when the
  other site allows it.
- A one-file page of a document whose only parts are named by a web address is editable: such a part holds nothing.
  Before, it opened read-only, and the build said the document was "kept in 1 files".
- A live copy of a website (`enscribe build --live`) holds each file a page reads, shows or links to where the page
  asks for it, as a live copy of an article does: a page written as one `.emd` file beside the main file shows its
  pictures, and a page shows a picture, and leads to a file, that stands outside its own folder in the site. Before,
  such a page showed each of those pictures broken, and each such link led nowhere, with no warning.
- In a website, a picture a page in a folder names with `../` (`../logo.png`) is the file it names, on the built site as in
  the source. Before, it was placed from where the menu put the page, so it could stand over another page's picture of
  that name, or be left out as standing outside the built site.
- A website's live folder (`enscribe build --live`) holds the files its pages and its footer read from the web, fetched
  once for the whole site, so its pages show them with no network, as an article's live folder does. Before, each page
  fetched them from the other site whenever it was opened.
- A website's built site holds the files its pages link to (`<a report.pdf | the report>`), from a page at the site's
  top too. Before, only a page in a folder of its own took them, with the rest of its folder.
- A website's live folder holds the icon its main file names (`<meta type=website icon=logo.png>`), as the built site
  does, and the files a page written in the menu shows and reads. Before, the live site showed no icon, and such a page
  showed its pictures broken.
- A website's live folder says each file a page puts together, reads or shows that is not there, and goes on; the live
  page shows it missing, as the built site does. Before, it said nothing of such a file, and stopped at a part (an
  included file, a book's chapter) that was not there.
- A page of a live website shows its library and its tables' data when it is first shown, whether or not it includes
  another file. Before, a page that included none showed its citations as `??cite` and its tables as not loaded.
- The footer of a live website follows an `<include>`, as the built site does. Before, it showed the tag as text.
- On a live website, an edit made on one page shows on every page that reads the edited file. Before, another page
  that included it showed the old words until the site was loaded again.
- A warning about text written in a website's menu (a page written there, or text after a page's item) names the
  website's main file at its line, and is said once, built and live. Before, the live site said each twice, the built
  site said twice those its earliest steps make (the width of a figure that has no picture), and the warning named the
  page's file, or no file.
- `enscribe import --from` reads a file as a file with that ending is read, for `docx`, `latex`, `quarto` and
  `rmarkdown` in any case. Before, `--from latex` lost the references, the numbers and the list of works, `--from
  docx` lost the citations, and `--from quarto` or `rmarkdown` stopped.
- `enscribe import` says when a picture that a document names by a path of the computer, such as `/home/me/fig.png`,
  is not in the project's folder: the folder of the `.emd` it writes, or the source's folder when it writes a page.
  Enscribe reads a name that starts with `/` from there, and the import writes the path as it stands. The line names
  the picture, says where it was looked for, and says that the file can be copied into the project or named by
  climbing out of the folder with `../`. A bibliography named so is said by the engine's line, with the same words.
  Before, the import looked for such a picture at the computer's root, and said nothing when it was there.
- Importing a LaTeX file brings in tables and pictures in `\resizebox`, `\scalebox`, `\rotatebox` or `\adjustbox`,
  `table*`, `sidewaystable`, `wraptable`, `wrapfigure` and `sidewaysfigure`, tables with `\cline` or `\cmidrule`, and
  `longtable`, with their captions and references. Before, some lost their caption or vanished. A heading across the
  columns, a year or a cell in brackets after `\addlinespace` or `\hdashline` comes in; before, it was lost.
- Importing a LaTeX file brings in a table whose rows stand in a file of their own (`\input{rows}`). Before, only its
  heading and one row came in. `\input chapter1` without braces is read. A web address with `%` or `&`, or written
  between two signs (`\url|…|`), no longer breaks a table or stops the import. A centred picture comes in once.
- Importing a LaTeX file writes one `<config>` line that numbers its equations, figures, tables and theorems as LaTeX
  does, and gives a picture whose width is a share of the line (`.5\linewidth`) that share of the column. A Quarto or
  R Markdown file's import no longer writes `number-…=labeled`; a document that has them needs no change.
- An import keeps what a figure holds besides its picture (a table, code, words, panels) inside the figure, keeps every
  picture of a figure made of several, and keeps the mathematics and emphasis of a table's caption and a theorem's
  name. Before, these came in after the figure, only the first picture was kept, and only the words of a caption came
  in.
- An R Markdown chunk or a Quarto cell with a caption is a figure, whatever its name. A caption written as R code
  gives the figure its number and no caption, and the run says so. A chunk or a cell whose options hide its picture
  (`eval=FALSE`, `include: false`, `fig-show: hide` and their kin) stays a listing, so later figures keep their
  numbers.
- Importing a file that asks for every work (`nocite: "@*"`, `\nocite{*}`), or a JATS article whose list holds works
  its text does not cite, gives `<bibliography references-from=library />`, and exporting gives the same request back.
- Importing a JATS file numbers an item only where its `<label>` gives a number ("Figure 1", "(A.1)"). Before, every
  figure, table and equation was numbered, also one the file showed with no number.
- An import says more about what it leaves out: what a left-out LaTeX command held (up to 80 characters), a
  `\footnotetext` whose words Pandoc drops, a Word file's heading numbers and the words lost with a text box in a
  table's cell or a note, a picture in PDF, EPS or PS (with EMF and WMF), with what to do about it, and the files a
  LaTeX paper reads in when Pandoc stops on it.
- Exporting to Quarto writes a theorem's name as the first heading inside its block; before, it went into `name=` as
  plain words. Exporting to Quarto or LaTeX writes the width the page shows, and keeps the language of a one-line code
  written with the code sign; before, a width went into the file as typed, and the language was lost. Exporting to
  JATS writes the code of a Markdown fence and the rows of a table that loads a file or is written in JSON or YAML;
  before, both were missing.
- Importing a LaTeX file brings in a theorem, lemma, corollary, proposition, definition, example or remark whose
  environment the author named otherwise, by the English word its `\newtheorem` line gives it:
  `\newtheorem{thm}[prop]{Theorem}` comes in as a theorem, unnumbered where the line is starred, and a reference to it
  reaches it. Before, it came in as plain words, and each reference to it showed as missing. Where the document's
  `\newtheorem` lines number the statements otherwise than Enscribe does (again in each section, with another kind, or
  in other series), the import says so once, naming the lines.
- A link inside a minipage to an id of the box (`<a href=#section-2>` beside `<section #section-2>`) leads to it.
  Before, the box renamed the id for the page, as it does every id in it, and the link led nowhere.
- Two minipages whose ids differ only in signs, such as `<minipage #mp:x>` and `<minipage #mp-x>`, give the ids inside
  them two prefixes: the later box's first note is `mp-x-2-note-1`, as a heading's address gets `-2`. So do two
  minipages with no id at the same line and column of two files of one book. Before, the two boxes' notes and labels
  shared ids, and a link in the second box led into the first.
- Commands no longer end with Node's two warning lines about `punycode`, which Node 22 before 22.14 printed after every
  command. Before, they came from an old program citation-js used to fetch from the web, which Enscribe does not load
  any more.
- Rendering or exporting an appendix kept as its own file (`<meta type=book-part book-part-type=appendix />`) prints
  nothing about it, as a chapter's file does. Before, it printed `document type "book-part" is not handled by
  enscribeArticleStructuring; skipping structural wrapping`, though nothing was wrong.
- In APA, the default style, a citation with a section locator spells the word out:
  `<cite @smith2023, sec. 3.4.1, p. 24>` shows "(Smith, 2023, Section 3.4.1, p. 24)". Before, it showed "sec. 3.4.1".
- When a library file that a document names is not there, the run and the page say
  `could not load library source "refs.bib": file not found`. Before, they said Node's error code and the
  file's full path on the author's computer, and a published page showed that path.
- A file that is not there is said in the same words: `file not found`, on the disk as on the web. A table says
  `Table: could not load cups.csv: file not found.`, a chapter `could not load <chapter src=leaves.emd>: file not
  found`, and a website's page `could not load "absent.emd": file not found`, on the built site and the live one.
  The build's line for a picture or a link, the import's line for a picture, and the Quarto reader's line for an
  included file say it too. A folder that is not there is `folder not found`: `cannot write drafts/paper.html:
  folder not found`. Before, Enscribe said it in several ways ("no such file or directory", "Enscribe cannot find
  the file", "which is not there", "is not there", "no such file", "did not resolve", "no such directory"), and a
  live page said `HTTP 404 Not Found`. A library or a table named by its web address no longer says the address
  twice when the web answers with an error.
- `enscribe export` into a folder that does not exist says `cannot write drafts/paper.tex: folder not found`.
  Before, it said that Pandoc was not installed.
- An error inside Enscribe that the command did not expect is said in one line, such as
  `enscribe: JATS import: <book> (BITS) import is not yet supported (article only)`. Before, a page of program detail
  (a stack trace) followed it.
- When a command cannot go on, it says why in one line, such as
  `enscribe: JATS import: <book> (BITS) import is not yet supported (article only)`. When the cause is a fault inside
  Enscribe, a second line says so and asks for a report at the project's issue tracker. With `ENSCRIBE_STACK=1` the
  command also prints where the error happened (a stack trace). Before, a page of program detail followed an error
  the command did not expect, and nothing said whether it was the author's mistake or a fault.
- When whoever reads a command's output stops early, as `enscribe render paper.emd | head -1` does, the command ends
  quietly. Before, it ended with a page of program detail about a broken pipe.
- Importing an R Markdown file reads more of bookdown's forms. A theorem, lemma, corollary, proposition, definition or
  example written as a block (`::: {.theorem #pyth name="…"}`) or as a chunk (```` ```{theorem, pyth} ````) comes in as
  that statement, and `\@ref(thm:pyth)` reaches it. A table's label in its caption (`Table: (\#tab:x) …`) is the
  table's id. A text reference, `(ref:label)`, is written where it is used, a table's cells and a chunk's caption
  included. The headings after `# (APPENDIX) …` are appendices. Before, each came in as typed, and a reference to it
  showed as missing. A statement written in Quarto's form in an R Markdown file (`::: {#thm-x name="…"}`) now keeps its
  name; before, the name was lost.
- In a numbered citation style, such as `vancouver`, each citation shows the number of its work in the list of
  references. The works are numbered in the order the document first cites them. Before, every citation read (1). A
  citation in a note counts where the note is marked, and a citation in a box counts where the box stands, in the
  numbers and in the list; before, the box's works came first in the list. In an author-date style such as `apa`,
  two works of one author and one year read 2020a and 2020b in the citations, as the list already shows them;
  before, both citations read 2020.
- Importing a document of a Quarto project brings in the metadata of the project's `_quarto.yml` and of the
  `_metadata.yml` of each folder down to the document's (the project folder's own only for a document in it), merged as
  Quarto merges them: its title, authors and bibliography, where the project's file holds
  them. Before, the import read the document's own file alone, and said nothing: such a paper came in with no title,
  and every citation showed the missing-work mark. The import names the project's files it does not read, such as a
  profile's `_quarto-<name>.yml`. A passage shown or hidden for a value of the metadata (`when-meta="draft"`) follows
  the project's value too, unless the document gives its own.
  profile's `_quarto-<name>.yml`.
- Importing a LaTeX file that uses the R Journal's style (`\usepackage{RJournal}`), or an R Markdown file whose output
  is one of rjtools' article formats, keeps the words of the style's commands: `\CRANpkg{longevity}` comes in as a link
  to the package's page on CRAN holding its name in bold, `\code{lm()}` as code, `\kbd`, `\samp` and `\var` as keys,
  output and a variable, and `\R` as "R". Before, each was left out with its words, and the run named it. A file that
  does not use the style is read as before. `\dfn{hazard}` comes in as a defined term. `\bm{…}` in a sentence, in a
  LaTeX file or in LaTeX written in a Markdown file, comes in bold; before, it was left out with what it held.
- A note, an id or a link in a table's cell inside a minipage leads where it should: the box renames it with its
  other ids. Before, a note's mark in such a cell led nowhere, and a link to a row's anchor there found nothing.
- A box (`<minipage>`) written in a table's cell, in a table's `caption=` or in a box's own caption shows its words,
  and its notes where the cell can hold them (a data table read with `+parse-text`, an HTML table). Before, it showed
  only its label, "Minipage 1.", and nothing said so. Two boxes with no id in such cells take ids of their own.
- An article with its contents on the right (`toc-location=right`) and its notes in the margin shows its text, its
  notes and its contents side by side, in that order. Before, the text stood in the narrow column meant for the
  contents, and the notes were drawn over the contents.
- In a document written in HTML, `<emd-svg viewBox="0 0 24 24">` sets the drawing's `viewBox`. Enscribe matches an
  attribute to a setting whatever its capitals, since a browser gives every attribute's name in lower case. Before,
  the drawing lost its `viewBox`, and nothing said so.
- An item of a list that holds one paragraph shows it bare, and an item that holds more shows each in `<p>`; a blank
  line between items changes nothing. A list written with `<list>` and `<li>` and the same list written with `-` give
  one page. Before, a blank line between items, or a nested list in an item written with `<li>`, put every item of
  the list in `<p>`.
- `- [ ] to do` is an item whose words are `[ ] to do`, printed as typed. Before, it drew a checkbox.
- Words before a list's first item are kept, before the list, and the run says so. `<li | words>` in a list is an
  item. A heading in an item is shown as an ordinary line, with a warning, and the next item stays an item. Before,
  the words and the `<li | …>` item vanished, and the heading became a section that took in the rest of the list.
- `<li>` outside a list is shown as it was written, and the run says it stands only in a list. Before, it was shown
  as `<list-item | >`.
- A list's id and classes reach its `<ul>` or `<ol>`, and the JATS export's `<list>`. Before, they were dropped.
- `enscribe lift` and `lower` write a list that stands in a tag's words, a section's title say, as
  `<list | <li | …>>`, which reads back as the same list. Before, they wrote a marker that the list had no source
  form, and the list was lost.
- `enscribe lift` and `lower` write a setting whose value ends in `/` in quotation marks, `width="a/"`, so a box
  written over lines keeps its words. Before, they wrote it bare as the box's last setting, `<aside width=a/>`, which
  reads as a box that closes itself: the box came back empty, and its paragraphs stood after it.
- On a website, a book with its list of chapters turned off (`chapter-nav=false`) shows each chapter's text in the
  wide column, with the list of its sections to its right. Before, the text stood in a narrow strip and the list of
  sections took the wide column.
- In a book with its list of chapters turned off (`chapter-nav=false`), a chapter that lists its sections keeps a
  margin left of its text, and the arrow to the previous chapter stands in it, as the arrow to the next chapter
  stands right of the text. In a window the page fills, the text is 48 pixels narrower for it. Before, the arrow
  covered the first words of every line.
- A link to a page by its name, such as `<a install | the install page>`, in a document that is not a website is
  said once in the run: it goes nowhere, since a page has a name only on a website. Its words stay, and a link with
  no words shows its address, `install`. Before, nothing was said, and a link with no words showed nothing.
- `enscribe build`, `enscribe export` and `enscribe export-jats` fetch a library or a citation style named by a web
  address, as `enscribe render` does, and each command now says once for each address that it fetched it. With no
  network, the file is said as one that could not be read, and the page is still written. Before, those three wrote
  the page without the file, and said it "needs an async render".
- On a website, a book with its list of chapters turned off (`chapter-nav=false`) shows each chapter's text in the
  wide column, with the list of its sections to its right. Before, the text stood in a narrow strip and the list of
  sections took the wide column.
- A tag closed with spaces or a tab between its `/` and its `>`, such as `<code / >`, is closed at once, as `<code />`
  is. Before, it showed a tag error, and with a tab a tag on a line of its own took in the rest of the document.
- In a book or an article with numbered sections, a chapter or an appendix whose id has no colon, such as `#intro`, no
  longer gets a warning that its id is a duplicate. Before, the build warned once for each such id and named its own
  line as the first one.
- Importing a LaTeX file, or LaTeX written in a Markdown file, whose `\newtheorem*` line declares an environment of one
  of Enscribe's names (`\newtheorem*{remark}{Remark}`, `\newtheorem*{lemma}{Lemma}`) gives an unnumbered statement, as
  LaTeX prints it. Before, it came in numbered, and a reference to it showed a number LaTeX does not print.
- A figure written in a table's cell is numbered in a document that numbers by chapter or by section
  (`counter-reset-scope`, as a book with `<config number-sections />` does), and a reference to it works. Before, it
  had no number there, and a reference to it said that its target was not found.
- A Markdown table's colons in the line under its first row (`:---`, `:---:`, `---:`) align its columns: on the page,
  in `enscribe export-jats`, and in `enscribe export` to Quarto and LaTeX. Before, they had no effect. A cell of a
  table written in HTML with `align="right"` is shown on the right too; before, the page showed it on the left.
- A cross-reference with words of its own, such as `<xref @sec:soil | the soil chapter>`, shows those words as its
  link on the page. Before, the page showed the words Enscribe makes, such as "section 1", and dropped the author's
  without a warning. `enscribe export` and `enscribe export-jats` still write the words Enscribe makes.
- A link whose words hold a note, a cross-reference or another link is written in pieces around it:
  `<a https://example.com | the <note | a note> site>` shows "the" and "site" both leading to the address, with the
  note's mark between them. Before, a browser ended the link at the note's mark, and the words after it led nowhere.
  An email address whose words hold a note is a link to its mailbox; before, it was no link. A cross-reference in a
  cross-reference's own words is resolved too; before, it was lost.
- A `^{…}` or `_{…}` in a tag written with a bar, or in a heading sign's title, is read with the words around it,
  as in a paragraph: an italic, a bold or a link around it keeps its formatting, and `<note | see <i>H_{2}O</i>>`
  shows H₂O in italics. Before, the formatting was lost and a closing tag such as `</i>` showed as text. A shortcut
  there now closes on its line, as in a paragraph: one whose `}` is on a later line shows an error.
- A citation's prefix and suffix get the typography of the rest of the text: `--` shows as an en dash, `---` as an
  em dash, `...` as an ellipsis, and a straight quote curls as it does in the text. `<cite @smith2023, p. 4, and
  7--9 there>` shows "and 7–9 there", and `suffix=", and 'passim'"` shows ‘passim’. Before, the dashes and dots
  showed as typed, and 'passim' showed “passim”.
- In a citation style that numbers its citations, such as vancouver, `<cite style=narrative @reed2019>` shows the
  authors and then the number, "Reed & Vale (1)". The authors are written as the apa style writes them, because a
  numbered style prints no names in a citation. Before, it showed "[NO_PRINTED_FORM] (1)".
- A quote or an apostrophe typed right after a citation curls as it does after a word: `<cite style=narrative
  @lark2019>'s view` shows "Lark (2019)’s view", and in `"<cite @lark2019>"` the second `"` shows as ”. Before, each
  curled as an opening mark: "Lark (2019)‘s", and “.
- A DOI or a web address in the list of references is a link to it, as on a Quarto page and in LaTeX with
  `hyperref`. Before, it was not a link.
- An export to LaTeX writes an apostrophe or a closing quotation mark right after a citation as the page shows it:
  `\textcite{reed2015}'s`, and ``` ``\autocite{reed2015}'' ```. Before, it wrote an opening mark there.
- `enscribe build` of a website fetches a library or a citation style that a page names by a web address, once for
  all the pages that name it, and says once that it fetched it. Before, each such page showed its citations as
  missing and said the library "needs an async render". A page built as one file (`--single-file`, or a website's
  `--one-file` copy) holds what was fetched, so it shows its citations with no network; before, it fetched the
  address again when it was opened. Such a build says each address it could not fetch. An editable website
  publishes the fetched file with each page's other files.
- A library, a citation style or a table's data named by a web address, in a run that fetches nothing (`enscribe
  import`, `enscribe import-jats`), now says that the run does not fetch a web address, and what does: every enscribe
  command but import and import-jats, a live page and the engine's renderAsync. Before, the run said that the source
  "needs an async render", or, for a table, that only `enscribe render` and a live page read a web address.
- `enscribe import-jats --help` says what the import reads: the title block, sections, lists, quotations, formulas,
  figures, tables, boxes, statements, code, notes, cross-references, citations with their list of references, and
  appendices. Before, it said that citations, formulas, figures and tables were dropped with a note.
- A reference to a stored dataset or picture in a table's cell, such as `<code src="@snip" />` or `<fig src="@pic"
  />`, shows the dataset or the picture, as it does in a paragraph; so does a reference to a dataset in a table's
  caption. For a dataset that does not exist, the page shows an error there and the build warns of it. Before, the
  code element was empty, the picture's path was `@pic`, and the build said nothing. The warning for a `<code>`
  written over several lines now also comes for one in a table's caption.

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
