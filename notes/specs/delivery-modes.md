# Delivery modes: how an `.emd` document reaches a reader

An enscribe document (`.emd`) is authored once and can be *delivered* to a reader in several
shapes. This spec is the normative map of those shapes. It owns one question only — **how the
rendered (or renderable) document is packaged and reaches the reader** — and deliberately owns
nothing about *what* the render contains. The render itself (eHTML → HTML, composition,
numbering, parity) is owned elsewhere: single-document rendering by `notes/specs/pipeline.md`,
multi-page composition by `notes/specs/website.md`, the live/static equivalence contract by
`notes/specs/render-parity.md`, and the optional plain-HTML lowering by
`notes/specs/render-mode.md` (a distinct, orthogonal concern — *render-mode* is a flavor of the
HTML; a *delivery mode* is how that HTML is packaged). The engine, composition, and `.emd`
semantics are identical across every mode here; that shared center is the premise, not the subject.

## The shape of the space — three modes, two cross-cutting axes

The delivery space is not a flat list. It is **three modes** — distinguished by the properties
that change the artifact's *contract* (does an engine run at read time? where does the content come
from? is a server required?) — and **two axes that cut across the modes** rather than defining
them. The axes are the overlap regions: more than one mode draws from them, so they are specified
once here and referenced by each mode that admits them.

| Mode | Content at read time | Engine at read time | Server required | Capability | Built? |
|---|---|---|---|---|---|
| **Static** | already HTML (pre-rendered) | no; on a website that can be edited, from the first press of Edit | no; to edit, yes (HTTP) | view; view+edit on a website whose author asks for it | yes |
| **Live** | `.emd`, **fetched** from siblings | yes (in browser) | yes (HTTP) | view, or view+edit | yes |
| **Single-file** | `.emd` + the files it names, **carried** in the HTML | yes (in browser) | no (only the chrome needs network) | view+edit | **yes** (a document + the files it reads and shows; chrome from web) |

**The two cross-cutting axes (the overlaps):**

- **Asset delivery** — where the engine bundle and CSS come from: *sibling files*, *CDN*, or
  *inlined*. This is **not** a mode; it is an option a mode selects. Live admits all three;
  single-file admits CDN-or-inlined (it cannot have siblings — it is one file). Static references
  its assets as siblings (and may use CDN for display assets). Because asset delivery spans Live
  *and* single-file, it is a shared axis, not a distinguishing one — an earlier framing that listed
  "live with assets" and "live without assets" as separate modes was conflating this axis with a
  mode boundary. There is one Live mode; asset delivery is a knob on it.
- **Capability** — *view* or *view + edit*. Edit is the in-browser editor, one for article and book so the
  two cannot drift (#211/#216); what a reader sees of it is §"One control: View, Edit, Side by side". It
  needs the page's source and an engine. Live and single-file have both; the live shell flips it with `?edit` or
  a `data-enscribe-edit` mount attribute. A static page has neither, unless it is a page of a website whose author
  asks for the editor (§"An editor on a built page").

The discriminators that *do* define a mode are therefore: **(1) is the content pre-rendered or
rendered at read time, (2) is the content fetched or embedded, (3) is a server required.** Those
three are the mode boundaries; asset delivery and capability are options within them.

---

## Mode: Static

**Axis choices:** content = pre-rendered HTML; engine at read time = none; assets = sibling files
(+ CDN for display assets); capability = view (and edit, on a website whose author asks for it: §"An editor on a
built page"); server = none (any static host).

The document is rendered to HTML at **build time** and delivered as finished pages. No engine runs
in the reader's browser; the page is plain HTML referencing a stylesheet (and, for interactive
display affordances, build-inlined JS — but no composition engine). A multi-page static site is the
website composition (`website.md`) emitted as a dir-per-page tree; a single static document is one
HTML file (plus its asset siblings).

**A static page is finished.** It contains no engine and no `.emd` source, so by itself it can only be read: there
is nothing to edit and nothing to render again from. Static is the read-time projection of a past author-time
render. (This is the same read-time/author-time boundary the live/static parity contract rests on;
`render-parity.md`.)

### An editor on a built page

A page of a built website can be edited when its source is published beside it (#719). That is the one fact, and
the author decides it, for the whole site: `<config +editable />` in the website's main file. Without it no source
is published, no page has a button, and a visitor is sent nothing for an editor.

With it:

- **The source is published beside the page**, with every file the page reads (its included files, its libraries,
  its tables' data), in one file: `enscribe-source.json` beside a folder's page (`guide/index.html`), and
  `<name>.enscribe-source.json` beside a page built from its own file (`guide/intro.html`), as several such pages can
  share a folder (`spec-internal-links.md`, "Output URLs"); a book has one for all its chapters. A book written wholly
  in its main file has no chapter to edit, so its source is not published. The site has one
  more, `enscribe-references.json`: the numbers, titles and addresses of everything its pages can refer to. The
  source is then public, what the page does not show included, such as comments; the build says so. The engine, the
  editor and the editor's styles stand once, at the site's root.
- **A page without a source of its own has no control**, by the rule in §"One control: View, Edit, Side by side":
  a book's cover, a chapter written in the book's main file, a page written inside the website's main file, a page
  that could not be built.
- **The page comes first.** It is shown as any static page is. When it has loaded, it fetches those files in the
  background and runs none of them; a browser that is asked to save data fetches nothing. The first press of Edit
  or Side by side runs them. For a reader who is editing already (§"One control: View, Edit, Side by side") they are
  fetched and run at once, after the page is shown; it then goes into the reader's state in one step. Files that cannot be had leave the page as it is, in View, and the status says so; the
  next press tries again. A page opened from a folder on the disk cannot fetch them, and the status says that.
- **It is the one control and the one editor.** The page's own content moves beside the source, as it stands. A
  changed page is rendered as a live website renders it, with the settings the site's main file sets (its `wide`,
  `page-columns.md`, "The text's width"; `master-document.md`, "A website's settings reach its pages"), and its links
  are written as the built site's addresses.
  So a change that is undone gives back the page as it was built, the words about a file that was not there
  included: both say the reason in plain words, with no folder of the author's computer (principles.md).
- **A change stays in the browser tab (#469).** The tab's own storage holds one entry for each changed page, under the
  page's address: its source as the reader has it, and the page as the engine last drew it. It is written with every
  change, and again when the page has been drawn, so whichever way the reader leaves, nothing is left to be done then. A
  change undone by hand takes its entry with it.
- **Who comes back to a changed page finds it changed.** The page the engine drew is read in the place of the published
  content, as a published page is read: its scripts run, and its words wait for no diagram's library. Nothing of the
  published content is shown or run. The status says `Changed here only` with it, before an editor is opened or
  the engine has run; the editor then opens with the changed source. (A page left in Edit with a change that was not
  drawn yet is drawn when it comes into sight, so there the engine runs at once. Until it has, the published page
  stands there, and the status says that there is a change.)
- **What comes back is the page as reading shows it.** A light or dark that the reader picked for the page in the gear
  is in its source, and shows when it is picked; reading shows the site's own, and so does a page that is come back to.
- **No older visit comes back with older text.** For the way back a browser keeps a page as it stood. One that was kept
  before the last change of it is given up by the browser, because the visit that writes the change sends a word to it;
  the way back then loads the page anew, and finds the change. Where nobody edits, pages are kept as ever. (Chrome and
  Firefox do this. Safari is not tried.)
- **Loading the page again brings the published page back**, and the entry is gone; closing the tab forgets them all. A
  tab that a browser dropped to save memory and loads again by itself is not loaded again by the reader: its changes
  are there.
- **A page that was published anew wins.** An entry holds the mark of the page it was made on: what a visitor sees there,
  its content as built and the pictures of the site it shows. Where the published page has another mark, the change was
  made on a page that is gone: the published one is shown, and the status says once `Your change is gone`.
- **A page's change shows on that page only.** A book's other chapters, each a page of its own, keep the numbers and the
  names they were published with; so does one that is written in the same file. To change those, every page would have
  to run the engine. (A live book is one page: there a change shows in every chapter.)

**The files a static page shows travel beside it.** A built page bakes in what the engine reads — its libraries, its
tables' data, its included files — but shows a picture by its name, so the picture must sit beside the page. When
`render -o` or `build -o` writes a page (or a book's separate pages) into a folder other than the document's, the
build copies each file the page shows beside it, at its one name, and says what it copied; a file the page links to is
not copied, and the run names it; each file the document names that is not there is named once (§What travels with a
document). A file outside the document's folder is named and not copied (it would land outside the page's folder). A
website's build places a page where its file stands in the site's folder (`birds/heron/index.emd` at `birds/heron/`;
`spec-internal-links.md`, "Output URLs"), so it copies each file a page shows or links to to its own place in the built
site, the place it has in the site's folder, and the site's icon to its name at the site's top; it copies no other file
of a page's folder (`website.md`, "What a website's outputs hold"). A name written without `/` is written as the author
wrote it. A name from `/` that a page shows or links to is written from the page's place in the built site, and its
file is copied from the site's folder to the same name from the built site's top: `/img/logo.png` in a page built at
`birds/heron/` is `../../img/logo.png`, and the logo is copied to `img/logo.png`. A file whose place would stand outside
the built site (a page at the site's top shows `../pics/a.png`) is named, with its page, and not copied.
A picture in PDF is not made there, and an icon there is not shown. A build writes only into its own output (#910).
Whether a name lands outside a folder is read as every build places a file: the name read as a web address in the
folder (§What travels with a document), so `./../a.png` and `img/../../a.png` climb out as `../a.png` does, and
`my%20a.png` is placed as `my a.png`. A page written to standard output, or a `--fragment` (not a page), copies
nothing.

**Invariants.**
- Output is self-displaying HTML: a reader needs only a browser and the referenced stylesheet; no
  network round-trip to enscribe, no runtime composition.
- Asset references are depth-relative, so the tree is portable to any path on any static host
  (verified property the website build holds).
- Static is the canonical/default delivery for a published site; the other modes are demos or
  handoffs of the same source.

**The single-document static render (`enscribe render`, #395 D2 / audit W3; extended to the
import commands by #414; and to `build --single-page` by #454).** Every CLI command that emits
a single document — `render`, `import`, `import-jats`, and `build --single-page` (which assembles a
whole book or a multi-file article into one file) — shares one default and one option surface. Each
emits a **complete, styled, standalone page by default**: doctype,
`<html lang>`, charset/viewport, a `<title>` that repeats the document's title (fallback: the input
file's name without its ending; `--title` overrides; `title.md`, "Semantic intent"), and the default stylesheet **inlined** —
what an author pipes to a file and opens, matching the expectation set by `quarto render` /
`pandoc -s` (with the toggle pointing the right way for this audience: standalone is the
default, the fragment is the opt-in). The frame is the minimal document shell
(`document-shell.js`, the static sibling of the live shell); the rendered fragment keeps
carrying its own font/KaTeX assets per `--embed`/`--no-embed`, so the shell never double-loads
them. The option surface:
- `--fragment` — the bare eHTML fragment (no doctype/head/stylesheet), for embedding into a
  host page or pipeline; the pre-#395 default, demoted to an explicit choice. The CSS the
  fragment carries (a hover preview's, margin notes', a contents list's, strict mode's page warnings)
  reads `default.css`'s tokens with no fallback (theming, "The token reference"; #1106), so
  the host page supplies them, as it supplies the stylesheet: it loads `default.css`
  (`--emit-css`) or a stylesheet that defines them.
- `--css <path-or-url>` — link the given stylesheet from `<head>` **instead of** inlining the
  default one (replace, not add: an author theming a document set wants one sheet, not N
  inlined copies). Incompatible with `--fragment` (no `<head>` to link from — the CLI errors).
  The stylesheet given supplies the tokens the page's own CSS reads, as `default.css` does.
- `--emit-css` — print the default stylesheet and exit, making the referenced sheet obtainable
  (the W3 gap); pairs with `--css` as the customize-from-default workflow.
- The document stylesheet is inlined under BOTH embed modes (`--no-embed` governs the heavy
  font/KaTeX payload, not the small structural sheet); `--css` is the externalization path.
- The import commands (#414) share `--fragment` / `--css` / `--title` with the same semantics;
  their derived title is the imported document's own title (a JATS `<article-title>` / pandoc
  title metadata becomes the enscribe `<title>` post-conversion; fallback: the input filename).
  `--emit-css` stays on `render` (it needs no input document). Their `--emd` output is enscribe
  source, not HTML, so combining it with a shell option is refused rather than silently ignored.

## Diagnostics (the reporting seam — #402/#415)

The pipeline accumulates diagnostics on the vfile (`file.message(...)` — the unified model);
**every document-emitting command surfaces that one stream through three channels**, all consumed
at one seam (`packages/cli/src/diagnostics.js`); no pipeline plugin knows channels exist.

**A message is said in one way, to the run** (cause 4 of review 4; Ariel: "Why be clever. Just report what actually
happened."). Every message the engine or a command makes about a document goes on a run's record, a file (a `VFile`),
and nothing prints a message to the console beside it. The terminal, the summary and the page's record are each
printed from that record. So the summary counts every message the terminal prints, and the page's record holds every
message said before the page is written.
- The engine's own warnings go on the run's file, with the node they are about (`interpreter.md` §11.1). A step or a
  handler given no file has no record: it draws its page warning and says nothing.
- What `render`, `build`, `import` and `import-jats` say of the files a page shows and links to goes on the run's file
  before the page is written, so the page's record holds it: a file that is not there, a file outside the document's
  folder, a picture in PDF of several pages or one that cannot be read (the command makes each SVG before it writes the
  page). Its kind is `files:` and what happened, such as `files:not-found`. The files are written beside the page after
  it. A page written to standard output says a file that is not there too.
- What a website says of the whole site, about no one page, goes on a record of the site's main file, on both sites
  (`website.md`, "What a site says of itself"): the built site's on the command's record of the site, which the command
  prints once the site is written, before it says what it wrote; the live site's on the main file's run, which the page
  prints to the browser's console as it says it. Each such fact has one sentence and one kind, made by the function
  that finds it (the engine's, for a fact both sites find), and both sites say it at the same place (the menu's item it
  is about, or none). The website's
  build hands back no list of sentences of its own (before, its `warnings`, which the command put on the record as one
  kind, `website:build`).
- What a website says of one page's assembly (a file it includes that is not there) goes on that page's run, on both
  sites, and the built page's record holds it, as a page `render` makes does. Before, the website's build said it on the
  site's record, begun with `page "…":`. So is a file a page shows that is not there: the built website says it on the
  page's run, in the sentence every build says (`notThere`, `lib/output-files.js`): `home.emd names gone.png: file not found;
  the page shows it missing`, which names no folder of the computer, and the built page's record holds it (channel 3,
  below; the project manager's call, reply 42-107, question 1: "The main thing is no fragile or local rules."). The
  site's icon that is not there is said on the site's record in the same form, each build ending it with what it does without it (`iconNotThere`): `site.emd names the icon logo.svg: file
  not found; the top bar shows none`. Before, both were said on the site's record in sentences of their own, which named
  the folder they were looked for in (`… not found under /home/you/site — the emitted page will 404 it`). A file a page
  shows that would stand outside the built site is still said on the site's record, begun with `page "…"`. A file the
  site's footer shows that is not there is said on the footer's run, once, as it is read for its first page; no page's
  record holds it. A page's one-file copy (`--one-file`) does not say it again. A name written from `/` adds where it was looked for, as every run adds it to `file not found`.
- What a live folder's build and a one-file page's build say of the files they hold goes on the build's own record. The
  command prints it with the note of each address it fetched. The page says its run's own messages when it is opened.
- What a command says of what it wrote ("Wrote …", "Copied …") is its result, on standard output. It is not a message.
- A message moved onto the record keeps its words. The words the console needed to say who spoke (`[enscribe]
  warning:`, `enscribe build (website):`, `enscribe build (--live):`) are gone: the record's channels say it, by the file,
  the word `warning` and the kind, as for the JATS export's two events (below).

1. **Terminal, as they occur.** Each document's messages print to stderr when that document's
   run completes — per-document granularity (once for a single document; per page as a website
   builds). A run completes when its pages are made. Some messages are made only while a page is made:
   a tag Enscribe does not know, an item outside a list, a link to a place that is not there. So
   `render` and `build` print a document's messages once, after they have made its pages (#1002). A
   build of one page prints the messages `render` prints for the same file. A book cut into pages can
   add warnings of its own. A build that stops while it makes the pages prints the messages made before
   it stopped. Format: **vfile-reporter** (the unified ecosystem's terminal formatter — delegation
   principle; one convention authors already know from remark/rehype tooling).
2. **End-of-run summary.** Grouped by file, then by kind (the producer's `source[:ruleId]`, else
   the `producer:` message-prefix convention), with counts. **Silent when there is nothing to
   say** — a clean run adds zero lines. Two contract properties the summary makes visible:
   *every message names its rule* — via `source:ruleId` or a `producer:` prefix; the bare
   `message` fallback bucket is an un-named producer and should be empty on a clean build (its
   presence is a producer to migrate, not a message class). And *every message names its page* —
   a diagnostic with **no page attribution** (bucketed under `(input)`) is categorically a defect
   (a producer emitting without a vfile path, or a build-path bug), never a legitimate documented
   survivor; the flagship's `check:docs-clean` gate rejects an anonymous bucket **un-suppressibly**
   (no allowlist entry can explain anonymity away).
3. **Carried into the rendered document (#415).** Build-time diagnostics are serialized into the
   emitted page as a `<script data-enscribe-diagnostics>` block that recapitulates each message
   to the browser console when the document is viewed — the author who ignored (or never saw)
   the terminal finds the messages *at the artifact*. Each entry carries the provenance fields
   the producer supplied: `message`, `file`, `line`, `column`, `kind`, `fatal` or `info`, and `program`
   (#412's as-much-provenance-as-possible principle), with `message` and `file` as the next rule
   writes them. Console shape:
   `[enscribe] file:line:col — message [kind]` (console.error when fatal, console.info for a note, a
   message with no `fatal`, and console.warn otherwise). **Zero messages ⇒ zero bytes** (no empty script blocks). Escape-safe: every `<`
   in the JSON payload is emitted as `\u003c`, so `</script>`/`<!--` cannot occur in the block.

   **One printer in a browser** (review 4, row 15-D). A record is printed to a browser's console by one function,
   `printRecord` in `core/console-record.js`, with one line for a message, `recordLine`; the entries it prints are made
   by one function, `recordEntry`, from a message and the channel's namer of its file. A built page carries the text of
   the two functions in its recap script, and a live page calls them (`routeMessagesToConsole`), so a message prints
   the same line, at the same level, on a built page and a live one. A message's level has one rule, `consoleLevel`: an
   error for a fatal message, a note for a message with no `fatal` (what `file.info` makes), a warning otherwise, as
   the terminal labels them `error`, `info` and `warning`. The library of documents written in HTML prints its own line
   (the tag and the element, `ehtml-spelling.md`, "Messages") at the same level. Before, the three printers each worked
   out the level, and a live page printed a note as a warning.
   A `--fragment` output carries no script (shell furniture belongs to the host page), and neither does
   the built file of a document written in HTML, which a browser shows with no JavaScript
   (`ehtml-spelling.md`, "A built file"): its messages reach the terminal and the summary. In a
   separate-pages book, every page carries the document's stream (any page is an entry point);
   a website page carries its own page-scoped stream.

   **A page's record names no path the author did not write** (#574; the ruling on #538; reply
   29-115). An author publishes the page, and whoever opens it can read the record.
   - Each entry's `file` is the file a message is about, by the name the document gives it
     (`core/message-file.js`, `messageFileName`): the place's one name, which assembly writes relative to
     the folder of the file the run was given (`ch1.emd`, `parts/ch2.emd`, `../shared/ch.emd`), else the
     given file's own name (`master.emd`). It is never the path the command was given, and it is read
     with no path functions and no current folder, so it is the same on any computer. The terminal and
     the summary keep the command's path, since the terminal is the author's own.
   - A message that carries the words of an outside program that Enscribe runs on the author's files names
     files by the paths that program opened. Pandoc is such a program, and so is a reader or filter that
     Pandoc runs. Such a message is marked with the program's name (`program`: `Pandoc`) where its words
     are read: the call to Pandoc marks each sentence it reads from Pandoc, and a sentence of Enscribe's
     that quotes Pandoc's own error (the second reading that did not finish) carries the mark too. A
     sentence of Enscribe's that the call hands on with Pandoc's (a file of the Quarto project not read,
     a caption not read as Markdown) is Enscribe's own and keeps its words. A program that runs inside
     Enscribe on text it is handed (KaTeX, citation-js, csv-parse) opens no file and carries no mark.
   - The page's record keeps such a message's kind and program, and its line where it has one. In
     place of the program's words it says "Pandoc warned while reading this file. The command prints
     what it said, unless it runs with --quiet." The terminal prints the program's words whole, as it
     prints every message. A run with `--quiet` prints nothing, so its program's words reach no one; the
     page says so.
   - The writer of the record reads the mark and nothing else of a message's words. It holds no list of
     programs and reads no sentence. Rewriting a program's words (a path in them) was tried and taken
     out on #538: it chased the shapes of each program's sentences.
   - Enscribe's own words name a file as the document wrote it (a library, a table's file, a file that
     cannot be read), or by its own name (the reader a Quarto file is read with).

**A message names its own file (#619).** A book or an article may be written over several files, and
each place in the tree says the file it stands in (`recursive-content-spec.md`, "Where a node stands").
One function (`core/message-file.js`) says which file a message is about, by the name the document gives it. The
page's record and the browser's console name the file by it: the record by the place's one name alone (#574, above).
The terminal and the summary ask the one reader of a name which file that name addresses (#1064, below), and name it
by the path the command was given. A message whose place says a file names that file there by the folder of the file
the run was given, as the command spelled it, joined to the file's path from that folder: for `enscribe build
book/master.emd`, a warning about a place in `ch1.emd` names `book/ch1.emd`. A file named from `/` is named from the project's top (#1061; `master-document.md`, "A name from
`/`"): the rest of its name joined to the project's folder (a website's, its main file's), spelled as the run's own
file is spelled. So for `enscribe render paper/main.emd`, a warning in `/parts/intro.emd` is listed under
`paper/parts/intro.emd`, which a terminal opens. It is never listed under `/parts/intro.emd`, which a terminal opens
at the computer's root. A website's build gives each page's run the page's path on the computer
(`/home/me/site/birds/heron.emd`), so it names a file a page reads from `/` from the site's folder by its path on the
computer too. A file that one page reads from `/` and another page reads from its own folder then has one name, and
the summary counts it on one line. The command gives the terminal's channel that folder; the browser's console,
which has no folder of the computer, names such a file as the document writes it, its address from the live folder's
top. A message whose words name another place, as a duplicate id's "first declared at", keeps that place beside its
words (#1074; reply 42-65). Each channel writes those words with the namer it names the message's own file with,
through one function (`messageWords`, `core/message-file.js`). The terminal names the file the command read: `first
declared at paper/parts/intro.emd:1:1` for `enscribe render paper/main.emd`. The page's record names it by the
document's name: `first declared at /parts/intro.emd:1:1`, or `parts/ch1.emd:1:1` for a file named from a folder. The
browser's console names it as it names the message's own file. The message's own words hold the document's name, for
any reader of the message that is not a channel. So no channel that reaches a published page writes a path the author
did not write: not the folder of the path the command was given, and no folder of the computer. The terminal and the
summary list a message under the file the command read (#1064): the reporter asks the one reader of a name (`fileAt`, "A
name is a web address", below) which file the place's name addresses, and writes that
file's path from the folder of the run's file, joined to that folder as the command spelled it. So `enscribe render
../x/paper/main.emd` lists `../x/paper/parts/intro.emd`, and a full path given stays full. So an escape in a
name is its letter, and a `?…` or `#…` tail is no part of it: `parts/my%20intro.emd` is listed under
`paper/parts/my intro.emd`, and `parts/tail.emd?v=2` under `paper/parts/tail.emd`. A name that addresses no file on
the computer is listed as the name joined above. The page's record and the browser's console name the file as the
document writes it, which is its address, and so do their words for another place a message names. A website's page
runs on a file of its own, given the page's file, whether the page is read straight from its file or put together from
it and the files it names. Text of the website's
main file that a page shows (written after its `<item src>`) says no file of its own yet, so a message
about it names the page's file (#974). A message whose place says no file, a place in the master's own
text, names the file the run was given. So does a message with no place, and a message about a piece the engine makes
itself (a list of notes, a contents list, a number): such a piece stands in no file, and the message
gives no line. The terminal lists each file's messages under that file's name, and the summary counts
each file on its own line, with the messages of every run about it. In the browser, a file the page was
given with no name is named by the place's one name alone ("Live surfaces", below).

**A message names no issue** (ruled 2026-12-13, replies 32-13 and 32-15). An author reading a run,
a build or the browser's console does not know one; an issue number goes in a comment beside the
code that makes the message. This holds for every message the engine and the builders print,
including what a website says of itself on both sites, and for a placeholder's
words on the page. No one place refuses such a message, as check 8 of the table compiler refuses
one in a table: the messages are made in code at many places and reach the author two ways (this
seam, which prints what a website's build says too, and the live site's console), so the test that provokes a message
holds it. A pattern over the source cannot tell a message from a stylesheet's colour or a comment
inside generated HTML. A thrown error the package makes only when its own code has drifted (a
vocabulary or a dependency changed under it) may name the issue: it is a developer's message, and a
working package never prints it.

**Live surfaces.** A live/single-file document renders client-side, so its channel-3 equivalent
is direct: the engine's public render façades (`render`, `renderAsync`, `renderInto`,
`renderIntoAsync`, `renderMasterAsync`, `renderMasterIntoAsync`) route the completed run's
messages to the browser console with the one printer (channel 3, "One printer in a browser"), a document of several
files as one of a single file: each run is given a
run file of its own (a `VFile`), so the messages on it are the ones the run made (#973). (A minipage
is read in a run whose file is thrown away on purpose: its page warnings show on the page, #427.) A live page
prints the messages of the run that loads it, once: an article's, a split one's included, after the page is
written (writing it says some: a link to a place no page holds), and a book's reading of its whole text
(`mountLiveBook`); each is read by the one reading (`website.md`, "One reading of a page"). What drawing a book's chapter says (an unknown
tag, the tip on an HTML tag) waits, with the routers, for #402. A live website prints the messages of
the runs that load it, once each (#995). The site reads its menu and its footer as it loads, so the
messages of those runs print then. A page's messages print the first time the page is drawn to be read, from
the read that has every file the page names (`readFetching`; a read that still lacks a file prints nothing): an
article page's run, and a book page's reading of its whole text. A page drawn again prints nothing more, and
neither do the editor's draws. The pass that numbers every page to collect the site's ids prints nothing: it
reads each page without the other pages' ids, so a reference to another page is not found there. Each run is
named for the file it reads, at its path in the site's folder (a page given as a folder is read from its
`index.emd`, one given by a bare name from the file the site holds, `sub/page.emd`; #1069). So each line names the
file it is about. The menu's run does not read a page written in the site's main file, nor text written
after an item: that text is its page's, and its page's run says its messages once, each naming the site's
main file and its line (#974, #1082; `website.md`, "One reading of a page"), on the built site too. The menu's
run takes that text out before its first step that reads words, so no step of it says a message about it (#1104).
The live page says nothing to the console beside a run's record (review 4, row 15-C): what it says of the site goes on
the main file's run ("Diagnostics", above), and what the assembly of a document of several
files says goes on its run. A fault of the code in the browser, not of a document (the editor could not be loaded, a
save failed, a page could not be drawn again, a page could not be mounted), is said to the console as an error where
it is met: a live page says a failure its own way for now (`principles.md`, #928).
The live-shell **router/edit-loop** paths (chapter routers, the
debounced editor re-render) are deliberately not yet wired: a per-keystroke re-render would
re-print the stream on every edit, so their routing needs a dedup/refresh design — scoped out
on #402.

**The JATS export (#576, #496).** `export-jats` reads its document by the route `render` takes
(`runArticleFile` in `packages/cli/src/render-document.js`: one parse, the master's children
assembled, the document's strict mode applied, one run on one file), and that file goes to the seam.
The XML is not a page, so channels 1 and 2 apply and channel 3 does not: an XML file carries no
console recap. The exporter's own two events join the same file, worded by the command line:

| Rule | When | Once |
|------|------|------|
| `jats-export:dangling-asset` | a lone XML file names an external file it does not carry (`--package` would copy it) | per run, naming every such file |
| `jats-export:asset-not-copied` | `--package` could not copy an external file into `assets/` | per file |

The file goes to the seam after the export (for `--package`, after the copies), before the command
prints its result. The export reports what the run makes. A warning made only while a page is
written (an unknown tag, a handler error, #412) is not made by the export, which writes no page
(#615). `--quiet` silences channels 1 and 2, as for `render`, and a document's `<config +quiet>`
clears the export's two events too (below). This changes what a script
reading the terminal sees: before, the two events were bare `enscribe export-jats: …` lines printed
outside the seam (`--quiet` silenced them then too); now they print in the seam's format, with their
rule, and are counted in the summary. A website has no JATS projection (`master-document.md`
§Outputs): the export refuses it in one line, exits 1 and writes nothing, and the messages of the run
that found it to be a website are not reported. A library named by a URL is fetched before the export's
run, as every command fetches it ("Every command reads a file named by a web address"; #611).
A table's `src`, a file or a URL, is read only by the page's table handler, after the run, so the
export writes no data for it (#496).

**Commands that write source (#489).** `lift`, `lower` and the importers' `--emd` output write
Enscribe source, not a page, and they report through the same seam. The command makes one file
for the run before the work; what the write has to report lands on that file as messages; the
file goes to the seam **after** the serializer has written the source — also when that write
fails — and before the source is emitted to standard output or to the `-o` file. Channels 1 and
2 apply as above. Channel 3 does not: there is no page to carry a recap. The exit code is 0, as
for every command with warnings.

`lift` and `lower` read the document through the gate's steps (`liftToCanonicalMdast`, the steps
`canonicalizeTree` states once), and what the gate reports goes on the run's file, ahead of what
the writer reports, as it does for the importers below and for `render`. So words the gate drops are
named by the commands that write the document again, which are where they are dropped for good: a
fence's first line the reader of the sign's opener cannot read (`code-block:fence-words`,
`interpreter.md`, "Fenced code: one node in three spellings"; #480).

The serializer (`packages/cli/src/serialize-canonical.js`) has two events. It hands each out as
a fact, through an optional callback on its options — the importers' `onDropped` pattern. It
builds no message, and it knows no file and no channel. The command line (`cli.js`) owns the
wording and the rule id. A listener belongs to one call: it may call the serializer again (to
write a node's children, say) without touching the write in flight, and it is gone when its
call ends, also when the call throws.

| Rule | The serializer's callback | When | In the written source | Position |
|------|------|------|------|------|
| `serializer:no-source-form` | `onNoSourceForm(node)` | the tree holds a node the serializer has no case for in the place where it stands: a type it has no case for at all, or a block where only inline content is written (a second paragraph in a section's title); or text written as it stands (code, mathematics, data, raw HTML, fenced code) that no form holds there (code with both its sigil's closer and `</inline-code>` in it; `escape-rules-spec.md`, "Writing text back", #488) | a marker stands where the node stood, `??serializer: no source form for a "<type>" node??`, or `… a "<name>" tag??` for a tag, and the node's own text is not written (always-renders: a visible marker, never a silent drop) | the node's own |
| `serializer:register-not-read` | `onRegisterNotRead({ asked, written, strictMode })` | the document's strict mode does not read the register that was asked for, so the shortest one it does read is written (`lower` on a `strict-mode=canonical` document; `lower --markdown` on `sigil` or `canonical`) | nothing is lost and nothing is flagged: the output is only longer than asked | none; the message names the file and the strict mode |

The message texts, with the event's facts filled in:

- `no source form for a "<type>" node: a marker was written in its place, and its text is not in the output` (for a tag, `a "<name>" tag`)
- `strict-mode=<mode>: this document does not read the "<asked>" register, so the output is written in the "<written>" register (a shorter form would be literal text here)`

`import --emd` and `import-jats --emd` write the canonical register through the same writer, so
`serializer:no-source-form` is reported for them too, on the file that already holds the
importer's own messages (`pandoc-import:noted`, `jats-import:dropped`). Before the writer they run the gate's steps over the
importer's tree (`notes/specs/lift-lower-round-trip.md`, "Imported trees: the read-back law"),
and what the gate reports goes on that same file, as it does when the import renders HTML. `serializer:register-not-read` cannot arise there: every
document reads the canonical register. One path stands beside the writer: the importers (the JATS importer, and the
importer of Pandoc's tree) write the content of a table cell through `inlineToCanonicalSource`,
which takes no listener, so a marker written into a cell is not reported, nor a line break
written as a space in a value of a tag inside a cell (everywhere else the gate reads a line
break in a value as a space, and says so where its messages reach the run: `escape-rules-spec.md`,
"Escapes in attributes").

Two things do not reach the seam on `lift` and `lower`. A message produced **before** the
serializer (the gate's, the list step's) is lost, because the lift path's assembly
(`liftToCanonicalMdast`) takes no file. And a document's own `<config +quiet>` does not apply
(below). Both belong to the lift path's assembly and are open work there (#486). A data table's
cell that holds markup is read with the run's file (`makeCellReader`, `lib/parse-inline.js`;
#531), so what the gate says in it reaches the run, with no line: a cell's words have no place in
the file (#524).

**Quiet semantics — two "quiet" notions, two scopes, both pre-existing:**
- `<config +quiet>` (per-document) clears `file.messages` **in-pipeline**
  (`enscribeQuietSuppression`), so all three channels are naturally silent for that document —
  the document opts out entirely, artifact included. It is applied at the tail of each phase that
  makes messages: the transforms', the compiler's, the JATS export's, which adds its own two
  events after the run (#576), and the step that says what goes beside a page. It does not reach `lift` or `lower`: it is applied after config
  discovery, and the lift path runs neither. `--quiet` governs those two commands. It clears the run's record only: what
  a whole website's build, a live folder's build or a one-file page's build says is the build's own record, which only
  `--quiet` silences.
- `--quiet` (per-invocation) silences the **terminal** channels (1 + 2) only. It is a choice about printing the
  record: the command prints none of it. Nothing else needs silencing, since nothing else prints a message. The artifact keeps
  its record (channel 3): #415's point is that the terminal can be ignored — the artifact
  travels with its provenance. For a command that writes source there is no channel 3, and
  `--quiet` changes nothing but the terminal: standard output and the `-o` file hold the same
  bytes with and without it, the marker included.

## Mode: Live

**Axis choices:** content = `.emd`, fetched at runtime; engine at read time = yes (in browser);
assets = sibling / CDN / inlined (the asset-delivery axis); capability = view or view+edit; server =
required (the shell fetches over HTTP).

A minimal HTML **shell** — an `index.html` whose body is only a mount point (plus a one-line
`<noscript>` no-JavaScript notice) — loads the engine and, at runtime,
**fetches** the master `.emd` and its children, composes them in the browser, and mounts the result.
One shell drives either kind of document: the runtime dispatch reads `<meta type>` and routes an
article, a book, or a website through the same path (the shell is type-agnostic; the dispatch is the
mounter's job). A live *website* is the multi-page case — the shell fetches the master, follows the
nav for page fetches, and composes exactly as the static build does (`website.md`,
`render-parity.md`); a live *document* is the single-master case. **Same mode, same shell; "website"
is the multi-page profile of Live, not a separate mode.**

**A live page opens at the place its address names**, as a built page does. The browser looks for that
place when the page loads, before the live page has put the document in. So once a live article stands,
it goes there itself, at once, or to its top where the address names nothing on it, by the one function
the live routers use when they show a page or a chapter (`goToAddress`; `website.md`, "The routing
invariant", point 3; #734). It does not wait for the editor of a page opened to be edited: the reader may
be reading by the time it has come. A page being edited keeps the place until it comes into sight, as the
control does for every page.

**The server requirement is intrinsic.** Live fetches its content (and, unless inlined, its assets)
over HTTP relative to the shell's location. It therefore needs to be *served*, not opened from
`file://`. Removing the server requirement is not an option on Live — it is the boundary that
defines the single-file mode below.

**Asset delivery on Live (the cross-cutting axis, here concretely):**
- *Siblings* — the deployed default: the engine bundle + CSS copied flat alongside the shell, the
  shell's asset base pointing at them. Self-standing folder, no CDN dependency for the chrome.
  *A live copy of a website holds each file at its own path* (#1069; the project manager's ruling on question 2 of
  `design-file-names-1.md`, reply 132): every file the site reads, shows or links to stands in the live folder where
  it stands in the site's folder, from the site's top. A page's file is at its own path (`home.emd`,
  `sub/page.emd`, a folder's `guide/index.emd`), and so is every file a page reads, a book's chapters among them. A
  path holds one file, so two books' chapters of one name (each a `frameables.emd`, #331) stay apart, and a page that
  names another page's file from `/` reads that file. The live page fetches a page at its path, which the live build
  writes beside it (`enscribe-pages`: each page's file and folder, `pageReading`), and reads a name the page writes from
  the page's folder with the one `new URL(child, pageUrl)` rule (no fetch fork). As the live SPA renders a page,
  the page writer writes each of its page-relative content references (`<img src>`, `<a href>`, …) behind the page's
  own folder, and a name from `/` from the shell's folder, the live folder's top (`pageAddressOf`;
  `master-document.md`, "A name from `/`", the fourth place). It writes the page's content only, so nav / chrome / engine / CSS (and a
  document `<base>`, which would re-target the `?page=` nav and break middle-click / open-in-new-tab) are
  untouched. This does NOT break parity: the website contract compares the display number + scheme-normalized
  owner, *never the raw href* (raw hrefs already differ by design between the `.html`-path and `?page=`-route
  schemes; `render-parity.md` "The website path"). And because each file stands at its own path, two pages'
  same-named DISTINCT files stay distinct: each is a file of its own folder.
- *CDN* — the same shell with asset hrefs pointing at a CDN instead of siblings (smaller folder,
  network dependency). Display assets (fonts, KaTeX) are already CDN by default; the engine/CSS are too
  under **`--assets cdn`** (#363), which points the emitter's `assets` at the pinned jsDelivr package.
- *Inlined* — engine + CSS (and fonts + KaTeX + the editor) embedded in the shell, built under
  **`--assets inlined`** (#364/#365): a served folder with no network dependency for its chrome. The
  hover previews' library is inside too (§"Asset delivery"). Note
  that inlining *assets* does not by itself make the document single-file, because the **content** is
  still fetched (a live folder still serves its `.emd` content over HTTP); embedded-*content* is what
  crosses into single-file.

**Capability on Live:** a page opens in View, or in the state the reader is in; `?edit` (or `data-enscribe-edit` on the mount) opens it
editing (§"One control: View, Edit, Side by side"). An edit is in memory only (no save).

**Invariants.**
- The shell body carries no *content* — just the mount point and a one-line `<noscript>` fallback
  (#396, the no-JavaScript degrade so a scripting-disabled load is an explanation, not a blank page);
  all content arrives at runtime by fetch/mount. The static modes embed already-rendered HTML in their
  body and so need no such notice.
- The CHROME (engine bundle, sibling/CDN CSS) resolves **relative to the shell's location**
  (`document.baseURI` / a relative asset base), so the folder is portable to any served sub-path — e.g.
  served at `/live/` it resolves `/live/…`. A page's own CONTENT references, by contrast, are written behind
  that page's folder (#352, #1069, `pageAddressOf`) — the shell-relative default would
  send `<img src=elephant.jpg>` to the shell root, where a picture beside a page in a folder does not sit. Routing is
  query-string (`?page=`), which is path-agnostic. (This portability is what lets the live folder be a
  sub-path demo of a static site.)
- A live render is equivalent to the static render of the same source on display number and
  scheme-normalized owner (the parity contract; `render-parity.md`).
- **Every read asks the server.** The live page reads the document's files with
  `fetch(url, { cache: 'no-cache' })`: the browser keeps its copy but asks the server whether it has
  changed (an unchanged file costs a 304 with no body), so an ordinary reload shows a file edited since
  the last load. A server that says when a file changed but not how long to keep it (Python's
  `http.server`) otherwise lets the browser reuse its copy unasked for a while, and the reload shows the
  old text. A picture is loaded by the browser itself, not by these reads, so a replaced picture can
  still need a hard reload.
- **The live folder holds what the page reads.** `build --live` copies the document's files into the
  folder, each to its one name (§What travels with a document), so the served page finds every file it
  reads, shows or links to. A website's live folder holds its pages and the files they name, and the site's footer
  and icon (`website.md`, "What a website's outputs hold"). A page that names a file that is not there is said, and the
  live page shows that file missing; the build goes on, as the built site's does.

## Mode: Single-file  *(built: a document and the files it names, carried; editable when the document is one file)*

**Axis choices:** content = `.emd`, **embedded** in the HTML; engine at read time = yes (in
browser); assets = inlined **or** CDN (never siblings — it is one file); capability = view+edit;
server = **none** (`file://` works).

A **single HTML file** that is both viewer and editor for the document it carries, with the files the
document reads and shows carried inside it (§What travels with a document).
You hand the file to someone; they open it (even from disk, no server); it renders, and the control
(§"One control: View, Edit, Side by side") gives them the editor over the embedded source. The defining difference from
Live is **embedded content + no server**: where the Live shell *fetches* the master and children,
the single-file artifact *carries* them inside itself, and the engine reads them from there rather
than over the network.

**What this mode reuses (so it is an increment, not a new system).** The edit/preview view, the
runtime dispatch, and the engine-as-one-bundle already exist and are mode-independent. The
single-file mode does **not** invent an editor or a renderer; it changes *content delivery* (embed
instead of fetch) and forecloses the server.

**What is built (the single-document core).**
- **Content embedding + read-from-embedded.** `enscribe build … --single-file` emits ONE `.html` that
  carries the document's `.emd` in an inert `<template id="enscribe-source">` (HTML-escaped, so it
  round-trips exactly via `.content.textContent`). At mount, the engine reads that embedded source via
  **`mountLiveDocument`** — the read-from-provided-source entry that runs the same `<meta type>`
  dispatch + edit switch as the served `mountLiveShell`, only WITHOUT fetching the master. The
  source-provider seam: `mountLiveShell` fetches then delegates to `mountLiveDocument`; the single-file
  shell reads its `<template>` and calls `mountLiveDocument` directly, with the carried files as its
  reader (`files`), so every file the page reads comes from the page and none is fetched.
- **The files it names, carried.** The page carries the document's source exactly as written and,
  beside it, each file the document reads or shows — a section, chapter or included file, a library, a
  table's data, a picture — by its one name, in one JSON block (`<script type="application/json"
  id="enscribe-files">`; each file's bytes in base64 with a MIME type from its extension; every `<`
  written `\u003c`, as in the diagnostics recap). The list is the build's record of what its render read
  and what the rendered page shows (§What travels with a document); `buildSingleFile` renders the document
  once to make it, twice when the document names a file on the web, which the command fetches between the two. At mount the live page's reader reads the carried files instead of fetching, and a
  carried picture is shown from its bytes: the page writer writes a content `src` that names a carried file as a
  `data:` URL (`pageAddressOf`, given the carried files). The produced HTML is the same as the served page's; only the
  shown picture's address differs. Nothing is written into the source: the editor shows the author's file as it
  is, and Save keeps it so. A file the document only **links to** is not carried (a linked PDF could weigh
  many megabytes in every Save); the run names it, and the link works where that file sits beside the
  page. Embedded assets (`<fig #id fmt>base64</fig>`) and `<dataset>`s travel inside the source, as ever;
  an `@id`, `data:` or URL `src` names no file, except a web address whose text the command fetched, which is
  carried under that address ("What a page carries"). **A picture the page shows by a web address is carried too
  (#1050):** after its render, the command fetches the bytes of each picture on the page writer's list of them
  (`web`), once each, and the page carries each under its address, shown from its bytes, as Quarto's and Pandoc's
  self-contained pages download theirs. The page is not made again: only its shell is written again with them, so
  its run's lines are said once. A picture is carried only when it is one a browser shows: its type, as the server
  says it, or by the address's ending when the server says another kind (a raw file on GitHub comes as text), is a
  picture's (`image/…`); a picture in PDF named by a web address is not. A picture whose address does not answer,
  answers with a web page (the one check, "What comes back must be the file"), is named by `//` and a host (which a
  command does not fetch, "A file named by a web address"), or is no picture a browser shows, is not carried: the
  build says why, once, the page loads it from its address when it is opened, and the build's line with Enscribe
  inside (`--assets inlined`) says the page needs the network for it. Each address the command fetched
  is noted as a text's is ("The run says it reached out"), on the run's file of the page that shows it, and follows
  its `<config +quiet>`.
- **A page of a website, as one file (#824).** A website's build can make a one-file copy of one of its pages, from the
  same source as the page and each time the site is built, so the two cannot drift apart: `enscribe build <site.emd>
  --site-url <address> --one-file <slug>` writes it beside the page, named after it: `<slug>.html` beside a folder's
  page (`try-it/try-it.html`), and `<name>.one-file.html` beside a page built from its own file at `<name>.html`, whose
  own name `<slug>.html` could be (reply 80). The build command
  says where the site is published (`--site-url`: the folder its home page stands in), and every address the build
  writes uses it, the shared picture of the pages' link previews too; without it a copy cannot be made, and the
  pages name no shared picture (`website.md`, "Page head metadata": no default address, #727). The copy carries what the site holds of the page: the site's references (each page's place and each
  target's, as the editor on a built page reads them) and the settings of the site's main file, which the copy reads
  the page with, as the site does: the site's light or dark, and every other setting the page's own, else the site's
  (its theme, text width and `wide` among them). It carries the menu's text after the page's item, and the site's footer with the files the
  footer reads and shows (each under its name from the site's top), and shows both as the built page does: the
  menu's text at the page's end, the footer under the page, with the site's styles for it; the footer's pictures and
  links are written from its own folder on the published site, as the built page writes them. The run says it holds
  the footer, in a line of its own ("It holds the site's footer too: /footer.emd, /credits.emd."). It reads the page
  through the one reading (`website.md`, "One reading of a page"), with the site's links given before the run, fresh
  for each read (#1081). A downloaded copy has
  no site around it, so in it a link written by a page's name (`<a design>`) and a reference to another page lead to
  that page on the published site, and a link to a file beside the page leads to that file there; the run names no
  such file. Everything else is as in any one-file page, and the run says what it wrote in the same words. The docs
  site makes one for its "Try It!" page, which links to it with `<a … +download>`: a link with `+download` asks the
  browser to save the file, not to open it. (A bare `download` first in a link is where it leads, the page of that
  name.) In the copy itself that link leads to the published copy, which a browser opens rather than saves: a file
  opened from the disk may not ask another place for a download.
- **Editable when the document is one file (the principled line).** Edit needs a single source of
  truth, and the editor edits one file: the page is editable IFF the master names no other document
  file of the project (`namesFilesOfTheProject`, beside the structural gate `hasMasterSrcEntries`, #426: a part
  named by a web address, or by a name that names no file, is refused and holds nothing, #1050, #1072) and is an
  article: not a website, and not a book, whose editor edits a chapter's own file (a book written in one file has none, #783). Then it
  wires the editor and honors `?edit`. A master with section, chapter or included files is carried
  whole and renders whole, **read-only**, and the run says so; so does a book written in one file; a
  website's pages are not carried (below).
- **Save — the self-saving document (#351).** A single-file document's edits are no longer preview-only.
  **Save** serializes the edited source back into the vessel by REUSING its exact structure: a copy of the page's
  tree, kept at mount (before the render / editor mutate the DOM), with ONLY the `<template id="enscribe-source">`
  content set to the edited source, the template found by its place in the tree, then written
  (`serializeSavedFile`; `design-page-from-its-own-tree-1.md`, step 7). Before, the page was kept as text, and the
  template was found by searching that text before its first `<script>`. So the saved file is
  the original vessel with a new embedded source — its asset-delivery mode is preserved by construction
  (inlined stays inlined, CDN stays CDN) and it self-renders when reopened; no re-build, no re-render. It
  writes via the **File System Access API** (Chromium/Edge — the reader picks the file, the one they opened
  or another; its handle is kept for the session, so later saves go to it without asking, until a save to it
  fails) with a **download fallback** everywhere else (Firefox/Safari — a fresh copy of the page); feature-detected, never
  hard-failing. Save is offered ONLY for the single-file vessel — a served/live document stays preview-only
  (there is no file to write back into) — and only when the page is editable. Save suggests the page's own
  file name (the last part of its address), so the reader replaces the file they opened; the document's
  title is the fallback when the page has no file name, named by the one rule of a page's name
  (`website.md`, "What a slug keeps"; reply 39-80) and cut as every name made from a title is (`website.md`,
  "How long a name made from a title may be"; reply 127): "How fast tea cools" gives
  `how-fast-tea-cools.html`, "Αρχή του ποταμού" `αρχή-του-ποταμού.html`, and a title that gives no
  name `enscribe-document.html`. The write path (`writeSavedFile`) lives beside
  `serializeSavedFile` in `master-document/save-single-file.js`; the vessel structure is unchanged (no
  `emitSingleFileShell` edit — the page's tree is copied at runtime).
- **The status beside Save says what happened (#708).** It compares the editor's text with the text last
  written: they differ, `unsaved`; they are the same, where that text is. After a save through the
  browser's file picker, `saved`, and the sentence behind it names the file the reader chose. After a download,
  `saved in the downloaded file`, and the sentence behind it says that loading this page again shows the old text,
  since that comes from the page's own file. (The page hands the file to the browser
  and is not told whether the reader then stopped the download, so it says the same in that case.) A
  download of a page with no edits holds the page's own text, so nothing is called old. The words never say
  that the change is in this page's own file, because the page cannot know it: the reader may have chosen
  another file. An edit made while a save is being written is not in what was written, so it stays
  `unsaved`. A save can fail: the file was moved, or the browser took back the right to write it. Then the status
  says `Save failed` beside what it says of the text (#1111), whatever that is: `unsaved · Save failed`, or
  `saved · Save failed` when the failed save held no new edit. The sentence behind it adds the browser's reason:
  "The file could not be written: …". It stays until a save works. The page forgets the file it could not write.
  So the next Save asks where to save, with the browser's file picker; the download fallback downloads again.
  Closing the save picker is no failure: it writes nothing and changes nothing the status says. Only the picker's
  own cancel counts as one (`writeSavedFile` answers `cancelled`): the same error from writing the file is a
  failure. The words are one table (`SAVE_STATUS`, `master-document/live-edit-view.js`).
- **An unsaved change is not lost without a question (#708).** While the status says `unsaved`, the page
  asks before it is left, with the browser's own question (`beforeunload`; its words are the browser's, it
  asks only after the reader has typed or clicked in the page, and a phone's browser may not ask at all).
  One rule covers every way out — a reload, closing the tab, following a link — because it is held
  where the status is set (`wireSave`, `interpreter/browser.js`) and not at any of them. View is not a
  way out: it leaves nothing. A cancelled save leaves the text unsaved, so the page still asks. **Only a
  surface with Save asks:** on the others nothing can be saved (`Changed here only`), and a question on every exit
  there would have no better answer to offer.
- **Assets from the web.** The chrome + display assets (engine, CSS, KaTeX, fonts, CodeMirror) load
  by URL — the file is small (shell + content), no engine inlined. The default source is the
  engine's **own version** of its npm package on jsDelivr, pinned in the address: an **immutable
  version** (not the moving `@main` git ref the initial stopgap used). A test holds the pin to the
  version in the engine's `package.json`, so the version a page is built with and the engine it loads
  are one. The address answers once that version is published; a page built with a version not yet
  published opens blank. The npm tarball is not flat, so the four chrome assets are referenced at their
  real per-package paths (engine + the bundled editor in `dist/`, the stylesheets under `src/`). A
  self-host or alternate tag is
  the emitter's `assetBase` / `assets` override. (NB: `raw.githubusercontent.com` serves `text/plain`
  + `nosniff`, which browsers refuse to execute — hence jsDelivr.)

**What is still unbuilt (the widenings, recorded as axes, not gaps in the core).**
- **Site-in-a-file** — a WEBSITE in one file. A book or a multi-file article is carried whole (its
  section, chapter and included files are among the files it reads) and renders read-only; a website's
  pages are not carried, so the build says the page holds one document, not a site, and names the
  pages it does not hold.

**Relationship to zero-build-in-place (#288), corrected.** A shell that renders a *directory of source
in place* (no copy, no build — GitHub issue #288) shares THIS mode's read-from-provided-source seam:
instead of carrying the `.emd` embedded, the shell reads sibling `.emd` files. But the shared seam does
**not** make #288 fall out free, and specifically **not over `file://`**: a `file://` page cannot
`fetch()` sibling files (browsers block `file://` XHR/fetch), so in-place reading of siblings needs an
HTTP server — exactly the server #288 wants to avoid. Over **HTTP**, in-place is near-free (point the
provider at sibling URLs instead of the embedded `<template>`); over `file://` it would need the
children carried too, which the single file now does. **Status:** single-file is **built**, with the
files a document names carried and inlined-offline assets (`--assets inlined`); a website in one file is
unbuilt; #288 over HTTP is near-free on the seam, #288 over `file://` is not.

**Invariants (target, for when it is built).**
- The file opens and renders with **no server and no sibling files** (the `file://` test) when
  assets are inlined; with only a network dependency when assets are CDN.
- The embedded content is the single source the file renders *and* the source the editor edits — a
  reader's edits act on the carried source, with no external file.
- The rendered output is equivalent to the static/live render of the same source (the parity
  contract extends to this mode).

---

## What travels with a document

A document is its source file and the files it names: its section, chapter and included files (read
by assembly, `master-document.md` §The files assembly reads), its libraries and its tables' data (read
by the engine), its pictures (shown by its page), and the files it links to. Every surface that moves a
document somewhere moves them by one list, made by the reading itself — never by a list of tags.

**The list.** The engine reads a library or a table's data through one reader
(`interpreter/lib/named-files.js`), which keeps a record of each name it is asked for and what it got:
the file's text, the reason it could not be read, or — in a browser — that the file has not been fetched
yet (`file.data` `enscribeFilesRead`). Assembly's reads go into the same record. Both are read in the
global pass (`runSync`): a table's data is read there, not first when the table is compiled — one named
through the data store (`@id`) by its file's name, one inside a minipage by the minipage's run, which shares
the record — so the record is whole before any part of the document is compiled. The files the page **shows** are the
names the page writer writes as a `src`; the files it **links to** are the names it writes as an `href`
(`pageAddressOf`, the fourth place of `master-document.md` §Path resolution, "A name from `/`"): the step that writes
each name's address on the page lists the name as the author wrote it. A URL, a
`data:` address, an `@id`, an in-page `#anchor` and a `?query` route name no file; a `src=` written
inside a code example is never read, so it is never on the list. Each name is in the one spelling of
`master-document.md` §Path resolution. The page writer lists apart each picture the page shows by a web address
(an `<img>`'s `src` that is one, as written: `web`), so that a page that carries its files can carry it (#1050; "A file
named by a web address"). A link to a web address is not listed: a page carries no file it only links to. Nor is any
other `src` named by one, a video's, a frame's or a script's: each keeps its address. In a document written in HTML,
the author's own tags keep their addresses as written (#625, "An address in the author's own HTML is left as
written"), so a picture there keeps its address too.

**A name is a web address** (#625; Ariel, 12 December 2026: "Use resources that can be accessed via properly specified
URLs"). A browser fetches it relative to the page. The command line reads the file the same address names in the
document's folder, as a browser reads a page opened from that folder: `my%20plot.png` is the file `my plot.png`, a
`?…` or `#…` tail is no part of the file's name, and a name that starts with `/` is read from the project's root: the
folder of the article, of the book's main file or of the website's main file (`master-document.md` §Path resolution,
"A name from `/`"; Ariel, 25 December 2026: "Yes. Take them as relative to the project root."). A full path of the
computer (`/home/me/zotero.bib`) is read the same way, so it is not found: the run says that a name from `/` is looked
for in the project's folder, and that the file can be copied into the project or named by climbing out of the folder
(`../../zotero.bib`). A `%` that starts no escape is a `%`. One function reads every name so, for every read and every
copy (`fileAt`, `interpreter/lib/file-at.js`), given the folder the name is read in and the project's folder; the
terminal names the file a message is about by it too ("A message names its own file", above; #1064); and a
file's place in a folder a build writes is its name read the same way in that folder (`placeOf`,
`packages/cli/src/lib/folder-names.js`): a live folder holds `my%20plot.png` as `my plot.png`, where a server finds it,
and `/img/plot.png` at `img/plot.png` from its top. A file outside the document's folder (one that climbs above the folder) is read where it is:
a one-file page carries it by its name, but a live folder cannot hold it without writing outside itself, so it does
not, and the run says so. The live page fetches such a name from its server, which does not hold it there either, and
shows the file missing. A name from `/` is inside the project, so a live folder holds it at its place from the live
folder's top, and the live page fetches it there, never from the top of the server the folder is published on. A
picture or a link whose name starts with `/` is on the list of the files a page shows or links to, as any other name:
every page writes it from its own place, so a page published in a folder of its server, not at its top, still finds
it. A website's live folder holds each file at its own path: a page the main file names outside the site's
folder (`<item src="../elsewhere">`), or a file a page reads from outside, is not held either, and the run says so.
The names of a website's pages, in its main file, follow a rule of their own (a folder or a `.emd` file,
`resolvePageSource`): they are joined to the site's folder as written.

**Where each goes.**

| Surface | Files read | Files shown | Files linked to |
|---|---|---|---|
| A live folder (`build --live`) | copied, each to the place its name addresses | copied | copied |
| A one-file page (`build --single-file`) | carried inside the page | carried | not carried; the run names each |
| A page built into another folder (`render -o`, `build -o`) | baked into the page | copied beside it | not copied; the run names each |
| A website | as `website.md`, "What a website's outputs hold", states: the files each page names, and the site's own | | |

**A picture in PDF** (#907; ruled 2026-12-23, replies 69 and 70). A browser does not show a PDF as a picture in a page, as
it shows an SVG or a PNG (the browser the tests use shows a broken picture: measured, design-real-paper-faults-3). So a picture whose file is
a PDF (`<fig src=contour.pdf>`: a name, its `#…` or `?…` tail left out, ending `.pdf` in any case, that the list below
reads as a file) is shown from an SVG made of the PDF's first page, named for it: `contour.pdf.svg`. It cannot clash with
an author's own `contour.svg`, and its name says which file it was made from. A file of that name beside the PDF is that
SVG, the build's own, made again at each build. The rule has one place:
the figure's handler names the SVG in the page (`<img src="contour.pdf.svg">`) and the PDF beside it
(`data-enscribe-pdf="contour.pdf"`), and the list of the files the page shows holds both (the page writer's list, its
`pdfs`), so
every surface knows which names are made, and none rewrites the page. The document keeps naming the PDF, and so does every
export: LaTeX's `\includegraphics{contour.pdf}` is the author's own picture, which LaTeX reads.
- **Where a page is built**, the build makes the SVG where it places the files the page shows, each row of the table above,
  in place of copying the PDF: beside a page built into another folder, in a live folder, in each website page's folder; a
  one-file page carries it. The PDF is the file each surface's checks read: one that is not there, or outside the
  document's folder (or the site's), is said as any file the page shows is, and no SVG is made of it. A website's page,
  built or live, has the SVG of each PDF its own list shows; the PDF itself is published only where a page links to it
  (`website.md`, "What a website's outputs hold"). A build writes only into its own output (condition 1 of reply 70): a page built in the
  document's own folder has its SVG made beside it, which is that build's output. Poppler's `pdftocairo` makes it
  (`-svg`, the first page, to standard output), and the build writes it as it writes any file, so a write that fails stops
  the build as a copy's does. A page written to standard output, or as a fragment, takes no files with it: the run says
  once that it has no SVG of its pictures in PDF, naming each, and says to write the page to a file.
- **What the run says, once in a run** (a website's pages and its one-file copies with it), each PDF by its path from the
  build's own folder: a PDF of several pages, that the page shows its first (condition 2); a PDF that `pdftocairo` cannot
  read, with the reason Poppler gives last, the build going on (the PDF is the author's file); and with no `pdftocairo`,
  that it is not found, each picture named, and where it comes from (condition 3; "The run says what happened"). Where no
  SVG is made, the page shows the picture's words in its place, as a browser shows a picture it cannot load.
- **A live page whose SVG no build has made** (a picture added in the editor since the build, or a build that ran without
  `pdftocairo`): the engine in the browser cannot make one, and a build writes into its own output only. Where the live
  page cannot load the SVG, it puts the page warning of a picture that is not shown in its place (`markUnbuiltPdfPictures`,
  `interpreter/browser.js`): the picture's words, then `A picture in PDF: the page shows it once a build has made its SVG,
  with Poppler's pdftocairo.`, in a box the stylesheet draws (`<span class="picture-not-shown">`), its words also its label
  for a screen reader. The page warning says it where the picture is, not the status beside the editor's buttons, which says where
  the reader's change is and is written again at each edit. A live folder and a one-file page hold the SVGs their build
  made, so their pages show those.

**The run says what happened**, in plain words: the files it copied or carried, by name, and once each,
every file the document names that is not there (the page shows it missing: a page warning for a file
read, an empty picture for a file shown), every file it links to that is not there, and every file it
left out. It does not call a page self-contained.

**The live page reads what it is missing.** In a browser the reader holds only the files fetched so far.
The live page assembles (fetching what assembly asks for), runs the global pass, fetches each file the
record says it asked for and did not have, and runs again, until nothing is missing; then it compiles, a
book's chapters as the reader opens them. Only the last run's messages are said. So a chapter's own
library or table loads live as it does built. A one-file page is the same live page with another reader:
the carried files. A file named by a URL is read the same way, on every surface that can fetch.

**A file named by a web address (#1050).** A document may name a file by a web address (a scheme and `//`, as
`https://…`, or `//` and a host, which a browser reads on the page's own scheme). What Enscribe does with it depends on what the file is to the document, and on nothing else (Ariel, 25
December: "I accept the rules about web content"; `design-web-address-files-1.md`):

- **A part of the document** (an included file, a section's or a book part's file, a website's page or its footer) is
  a file of the project: Enscribe does not read it from the web, on any surface. The run says so in the rule's own
  sentence, and the page shows the page warning of a part it could not load; a website's page shows its failed page
  (`master-document.md`, "A part is a file of the project").
- **A file the document uses** (a library, a citation style's file, a table's or a dataset's data) is fetched by every
  command that reads a document and by every page, and a command says so (below, "Every command reads a file named by
  a web address", which lists the commands; `import` and `import-jats` fetch nothing yet). A page reads `//` and a host
  on its own scheme; a command has no page, so it does not fetch such a name. It says, in the reader's words, that the
  address cannot be fetched without its scheme, and that the author can write it with one (`https://…`). Enscribe does
  not guess the scheme (reply 42-64).
- **A file the page shows or links to** (a picture, a website's icon, a link) keeps its address: the reader's browser
  loads it.

What a file is to the document is the vocabulary's. Each attribute of the vocabulary that names a file says it:
`file: part`, `used`, `shown` or `linked` (`packages/ehtml/elements/*.md`), as each positional entry says `kind: word`
or `kind: address` (`source-constructs.md`). The setting `citation-style` says it in the list of settings
(`config-options-doc.js`, `file: 'used'`). The entries the assembler splices (an `<include>`'s, a section's and a book
part's `src`) and the website's `<footer src>` are not attributes of the vocabulary: `master-document.md` defines them,
and each is a part. One function answers, for the command line and the browser alike: `webAddressAnswer(role)`
(`core/web-address.js`) gives `fetched`, `refused` or `kept`. Each reader asks it with the role of what it reads: the
assembler as a part; the website's footer as a part, through one check (`notAFooterFile`, `master-document/
site-footer.js`) that the built site, the live folder's build, the live copy and a one-file copy all ask; the website's step that reads
the menu with the vocabulary's role
of `<item src>`; and the engine's one reader of the files a document uses (`readNamedFile`) with the role its caller's
attribute has in the vocabulary. That reader reads only files a document uses: any other role named with a web
address is its caller's mistake, and throws.

**What comes back must be the file.** A web address can answer with a web page about the file, not the file: the
address of a file's page on GitHub (`https://github.com/…/blob/…`) answers with GitHub's page. When the server says it
sent a web page (`text/html`) and what came back begins as one, the answer is not read as the file: no reader of a file
a document uses reads HTML. It begins as one when, after any white space, byte-order mark and HTML comments
(`<!-- … -->`), it begins `<!doctype html` or `<html`, in any case (reply 42-64). A comment ends where HTML's parser
ends it: at its first `-->` or `--!>`, and `<!-->` and `<!--->` are whole comments. HTML's parser reads `<?…>` as a
comment too, ended at its first `>`, so an XML declaration (`<?xml version="1.0"?>`) before an XHTML page is skipped
(reply 42-66). A CSL style begins with one and then `<style`, so it is still read. The check reads the whole answer.
The reader says it could not read the file, for the reason `the address gave a web page, not the file: name the file's own address`. A
server that sends a data file and calls it a web page, as a server program does by default (`…/export.php`), has it
read, since what came back does not begin as a web page; no list of endings is kept (reply 42-63). A name that is not a
web address is a file of the page's own folder, and is not judged. Both fetches ask one check, the command line's and
the browser's (`core/web-address.js`, `notTheFile`).
Enscribe does not rewrite one site's addresses into another's: the check holds for every site.

**What the rule cannot do.**

- A browser reads a file from another site only when that site allows it. This is the browser's rule, not Enscribe's
  to change. Raw files on GitHub are allowed; GitHub's own pages are not; many sites allow nothing. A live page or the
  editor that fetches such a file shows the page warning of a file it could not load. A picture is not affected: a browser
  shows a picture from any site.
- A file behind a login is not fetched.
- A file on the web can change or go away. Enscribe fetches it anew at each build, and keeps no copy between builds.
  A build without the network cannot fetch it. Pandoc and biber do the same.
- A server can call a file a web page by mistake, or name the wrong kind. The check reads what the server says, and
  how what came back begins.

**Every command reads a file named by a web address (#944).** A library's `src` or a citation style's file can be a web
address. Every command that reads a document reads it the way the live page does, through the engine's one loop
(`readFetching`, `master-document/read-page.js`, which the live page uses too): it runs the command's read step,
fetches each web address the run's record says it missed, once each, with Node's `fetch`, and runs the read step again
with the fetched text given (`enscribeLoadedSources`). The command line's reader fetches only a web address: a file of
the computer the run did not find is not there. The note of what it fetched is the command line's own (below). A read step writes nothing; the command writes what the last run made. A document that names no web address
is read once, as before. Design: `design-build-fetch-1.md`, accepted in reply 27 to session 41.

- **Which commands.** `render`; `build` of an article and of a book, on one page or cut into pages, of a document
  written in HTML, and of a website (#761); `export`; and `export-jats`, with `--package` too. A website's read
  step is the whole site's build: every page's run is given the texts fetched for the site, each address fetched
  once for all its pages, and the build's messages are held until its last read, which the command then says.
  `lift` and `lower` write the document's source, which needs no file's text.
- **What a page carries.** A one-file page (`build --single-file`, and each of a website's `--one-file` copies)
  carries each fetched text inside it, in its block of carried files, under the address the document names: its
  reader reads a name from that block first (§Mode: Single-file), so the page shows the text with no network. An
  editable website publishes the text with each page's other files, from the run's record. **A live folder** (`build
  --live`, of an article or a book) **holds each one too (#1050):** its build reads the document first, as every
  command does, fetching what the run missed (a read step writes nothing), and then writes the folder; its
  `index.html` holds each fetched text in a block of held files (`<script type="application/json"
  id="enscribe-held">`, the form of the carried block), and its page's reader reads a name from that block before it
  fetches a name from the folder. So the page shows the file on any server, and with no network, whether or not the
  other site lets a page read it. A file the command could not fetch is said once, in the reader's words, and the page
  fetches it when it is opened. A live folder holds no picture: the reader's browser loads each picture the page shows
  by a web address. Its words with Enscribe inside (`--assets inlined`) name each file the page needs the network
  for, as a one-file page's do. **The live copy of a website holds them too (#1066):** its build reads each of the
  site's pages and its footer first, as the built site reads them (the one reading, `website.md`, "One reading of a
  page"), fetching what their runs missed once for the whole site, and its `index.html` holds each fetched text in
  the block of held files. Every page's reader, and the footer's, reads a name from that block before it fetches
  one. Not yet: `import` and `import-jats`, whose page fetches nothing yet (import and export are on hold,
  2026-12-23).
- **The run says it reached out.** For each address it fetched, the run says so once, as a note, not a warning:
  "fetched from the web: https://…" (`read:fetched`, a message with no `fatal`). So an author can see that a build
  used the network. It is a note on every channel: the terminal prints it as `info`, and the page's own list shows
  it with `console.info` (channel 3). It follows the document's `<config +quiet>`, as the run's other messages do.
  A website's build says it once for the whole site, on the first file whose run read the address and does not
  keep quiet: a page's, or the site's main file's. So that page's own list shows it too. Each run that writes a
  part of the site is given the fetched texts: a page's, the footer's, and the run that reads the site's menu. A
  page's first run, which only numbers it for the site's links (`website.md`, Phase 1), is given none and asks for
  none. A one-file page's build, which says
  none of its run's other messages (the page shows them when it is opened), says this note, and each address it
  could not fetch, in the reader's words: the page does not carry that file, and fetches it when it is opened.
- **With no network,** or an address that answers with an error, the file is said in the reader's words, once ("the
  file could not be read: fetch failed"), the page is written without it, and the command ends with exit 0, as a
  warning does. A library's citations show as missing, and a style falls back to the default. Pandoc stops instead
  (exit 61, with no output); Enscribe writes the page and says what is missing.

## Cross-cutting axis: Asset delivery

Independent of mode: where the **engine bundle and CSS** (the chrome plumbing) come from. Display
assets (fonts, KaTeX) are a separate, already-CDN concern routed through a single head-asset source;
this axis is the *chrome* assets. **Inlined takes in the display assets too**, because it means
everything is inside: fonts and KaTeX go into the shell's head, and the library of the hover previews
(Popper, Tippy) comes out of the render, as it does in the pages `enscribe render` and `enscribe import`
write (`hoverPreviewMode: 'inline'`, `interpreter.md` §10.2). The one exception is a diagram's library
(Mermaid, abcjs), which still loads from the web; with no network it costs that diagram, with a page warning that
says so, and nothing else on the page. **The build's line says the exception where it applies (#715):** a
document with a diagram "needs no network, except to draw its diagrams"; one without "needs no network". A page that
will fetch a file named by a web address when it is opened, because the build could not fetch it or what came back
was not the file (#1050), needs the network for it, and the line names each: "It needs the network for the 1 file it
names on the web and does not hold: https://…".
The build knows it from the one render that lists the files a document names (§"What travels with a
document"), by the diagrams that render finds in the page's tree, which it records on the run
(`enscribePageDiagrams`; `design-page-from-its-own-tree-1.md`, step 5), not from the source. For a
website it knows it from the reading of each page and of the footer, which its live build makes to learn what
to hold (#1066): a site says the exception when one of them draws a diagram.

| Value | Who admits it | Shape |
|---|---|---|
| **Siblings** | Static, Live | assets copied flat next to the HTML; href = a relative asset base |
| **CDN** | Live, Single-file | href = a CDN URL; smallest artifact; network dependency |
| **Inlined** | Live, Single-file | engine + CSS embedded in the HTML; largest artifact; offline-complete, but for a diagram's library |

The axis is selected through **one seam** — the shell's asset-href resolution (`resolveShellAssets`
in `emit-shell.js`) — so a new asset profile is a different value at that seam, never a different
shell or a different engine. This is why asset delivery is an axis and not a mode: it changes href
strings, not the artifact's contract.

**All three are wired (verified against code).** The `enscribe build --assets <siblings|cdn|inlined>`
option (#363) selects the value, honored by `--live` and `--single-file`. **Siblings** (the deployed
default for `--live`) copies the four chrome assets flat next to the shell and emits it with
`assetBase: './'` (`buildLiveFolder`). **CDN** (the default for `--single-file`) references the pinned
jsDelivr package (`SINGLE_FILE_ASSETS`) and copies no chrome. **Inlined** *embeds* the engine + CSS
content — a classic `<script>` (IIFE) / `<style>` — rather than referencing it: a different shell shape
the emitter now emits (`emitLiveShell` / `emitSingleFileShell` `inline` bytes path, #364), with the
bundled editor inlined too (carried in an escaped `<template>`, blob-imported lazily; #365). (This is
the *chrome* assets; the *display* assets — fonts, KaTeX — are CDN by default via `HEAD_ASSET_LINKS`
and inlined via its single-source counterpart `getInlineDisplayHead` under `--assets inlined`.)

## Cross-cutting axis: Capability

Independent of mode: **view** or **view + edit**. It requires an engine at read time, so:

| Mode | View | Edit |
|---|---|---|
| Static | yes | **no** (no engine at read time — principled, see §Static) |
| Live | yes | yes |
| Single-file | yes | yes (the mode's defining use is viewer+editor) |

Edit being available on a mode is a function of "is there an engine at read time," which is exactly
the static-vs-live boundary — so the capability axis is not free-floating; it is gated by the same
discriminator that separates Static from the others.

### One control: View, Edit, Side by side

A page that can be edited has one control, the same on every surface (#718): a row of buttons in the
chrome's corner, **View**, **Edit**, **Side by side**, the one in force filled in. The words are one table
(`MODES`, `master-document/live-edit-view.js`).

| State | What it shows |
|---|---|
| View | the page alone, as reading shows it. After a change, the page with the change in it |
| Edit | the source alone |
| Side by side | the source, and the page beside it |

- **Going from one to another loads nothing again.** A page opens in View as it opens for a reader, with no
  editor fetched. The first press of Edit or Side by side fetches the editor, once, and puts the page's own
  content, as it stands, beside the source. In a book the chapter's text moves, and the lists at its sides do
  not. From then on a press only changes what is shown. So no press can lose a change. If the
  editor cannot be fetched, the page stays in View and says so. (One thing is loaded again, at that first
  press: a page that the document embeds in a frame, such as a video. A browser does so when it is moved.)
- **The page stays where the reader sees it.** Going between View and Side by side, the paragraph at the top of
  the window stays there. Edit shows no page; after it, the page comes back where it was, or at the section whose
  link was followed meanwhile, or at the top of another page or chapter opened meanwhile (`website.md`, "The
  routing invariant", point 3).
- **View after a change is the reading render of the changed source**: the same numbers, references, links,
  arrows and lists at the sides, and the same included files. While the source stands alone nothing is
  rendered; the page is when it comes into sight. (One exception: on a live website with a light or dark
  default, a page that sets its own `theme-variant` is shown in it from the first press on, so its author sees what
  they set. Reading shows the site's. A built page changes only when a reader picks one in the gear.)
- **In Edit the page is out of sight, yet laid out as in View (#777).** What is drawn into it after it is written
  measures itself as it is drawn: a diagram does, and it may still be drawing when Edit is pressed, or be drawn while
  the source stands alone (a chapter reached by a link in Edit, a page opened in Edit). So in Edit the page takes no
  room, shows nothing and can be reached by nothing, but it has the sizes it has in View, and what is drawn there is
  drawn as in sight.
- **In the source, the editor colours each part by what it is (#815)**: a tag's brackets, its name or sign, its settings,
  its words, Markdown's own marks, a comment, an error. Which parts there are, and how each looks, is
  `source-constructs.md`; the look is the theme's, one stylesheet for the editor and for the docs' code boxes. In the
  first theme a grey stands behind each tag, its brackets are darker than the text, its signs, name, settings and bar
  are one colour, and Markdown's marks are that colour too, inside a tag or not. Code has no look of its own in the
  source, and no background: it is a tag's words, or Markdown's, like any other (the background of #776 is gone).
- **The editor's own parts take the page's colours too (#775)**: the strip with the line numbers, the current line,
  the selection and the other copies of the selected words, the cursor, the outline of the editor in use, the list of
  completions, and the search panel with its matches. CodeMirror's own colours for them are made for a light page,
  and none of them is used. Each part takes the page's colours (`--enscribe-*`) in `enscribe-shell.css`, as the
  editor's border and font do, so on a dark page each is dark with it, and nothing tells the editor which the page is.
  - The strip and the search panel stand on the page's second background (`--enscribe-bg-subtle`), the strip with the
    page's border. The list of completions stands on the page's background, with the page's stronger border
    (`--enscribe-border-strong`). The words of each are in the page's text colours: the line numbers in the second
    text colour (`--enscribe-text-secondary`), the current line's number in the text colour. The chosen completion is
    in the link colour.
  - The search panel's field and buttons have an edge in the muted text colour (`--enscribe-text-muted`), so that each
    can be seen on the panel; a pressed button is in the page's border colour.
  - The current line and every highlight are tints made from the page's colours (`color-mix`). The current line's
    tint is made from the text colour, and lets the grey behind a tag show through it. The selection is a tint of the
    link colour, and of the text colour while the editor is not in use. The other copies of the selected words and
    the search's matches are lighter tints of the link colour. The match the search is at is the selection, with an
    outline in the link colour. The cursor is in the text colour, and the outline of the editor in use in the second
    text colour.
  - Every part's words can be read on it, and no part stands out from the page as a light strip on a dark page. On a
    light page the editor looks much as before. The current line, its number and the highlights take these tints in
    place of CodeMirror's blue, purple, yellow and green, and the search panel's buttons are flat.
- **The colours come from the parse.** When the editor opens, and after each pause in every state, the page runs the
  reading stage (`pipeline.md`, "Stages 1 and 2: the reading") on the text of the file being edited, and gives the
  editor the parts it finds (`sourceConstructs`). It reads that text and nothing else: no other file, nothing fetched.
  In a book or on a website, that is the chapter's or the page's own file.
  - The text is the one the editor holds, so the parts' places are places in it. The editor keeps its own line
    endings (one character each), whatever the file's are, so a file whose lines end in CR LF is placed right.
  - It is read in the strict mode the page reads it in: the file's own, or the run's `strict-mode` setting, or, for a
    book's chapter, the book's main file's, as assembly reads every chapter (`resolveAssemblyStrict`).
  - It is read as part of the kind of document the page reads it in: the file's own (`<meta type>`), or, for a book's
    chapter, a book. So a tag is known, or not, as the page's run knows it: `<chapter>` is a book's part in a book, and
    a tag Enscribe does not know in an article (#875).
  - The colours have a pause of their own. The page, drawn after the same pause in Side by side or View, is drawn as
    before, so there the file's text is read twice after a pause: once for the page, once for the colours. A switch of
    mode within the pause draws the page at once, and the colours still come at the pause's end.
- **Between two pauses the colours move with the text.** What was typed since the last pause takes no colour of its own
  until the next.
- **The colours change how the text looks, never the text (#986).** A key typed in the editor goes in where the
  cursor stands. No other character changes. That holds on every line, an empty line inside a part written over
  several lines included, such as a tag, a code box or a fence. The engine's package declares the release of
  CodeMirror's `@codemirror/view` it needs for this (`packages/enscribe/package.json`): an older one joined such a line
  to the next and wrote the next line twice.
- **A tag left open is coloured as the page reads it** (`recursive-content-spec.md`, "Error recovery"): its opening is
  an error, and what follows is read as the page reads it, so it never takes the colour of a tag's words, and nothing
  below it changes colour while the author writes the tag to its end.
- **An example of Enscribe inside a code box** marked `enscribe` (or `emd`) is coloured as Enscribe, as the page
  will show it (`source-constructs.md`, "Enscribe's source on a page"); a box with no word, or another language's,
  stays in the text colour, as code.
- **The help that closes a tag** (`<b>` typed: `</b>` goes after the cursor) closes one only where its `<` starts a
  word: at the start of the text or a line, after a space, or after another tag's `>`. So `` `<b> ``, a tag written
  about in code before the code's closing backtick is typed, and `(<b>` do not close (Ariel, 21 December). It does not
  close one in words that are not Enscribe's writing: code, mathematics, a tag's data rows (`<csv>` and `<table csv>`
  alike) or another language (a diagram), by the parts of the last pause. In code typed since that pause, it may, where
  the `<` starts a word.
- **A book's chapters share one book.** A change in one shows in every other: its numbers, its references and its
  names in the lists. A chapter keeps its address while the book is
  edited, also when its title is changed. Each chapter shows the file it is written in: one written inside another
  chapter's file shows that file.
- **A page has an editor or it has none.** With one it has the control, an article and a book's chapter alike
  (#722). A page with no source of its own in hand (a book's cover, a chapter whose file is missing or
  that is written in the book's main file, a page written inside the website's main file, a page that is not there)
  has none.
- **Two columns need a wide screen** (60rem). On a narrower one there is no Side by side, and a reader who was in
  it sees Edit. On a page with no top bar the control stands over the page's corner, so the page begins below it.
- **In Side by side the page is laid out as on a narrow screen**, since its column is narrow: a contents list
  stands above or below the text, not at its side, and margin notes stand in the list at the end.
  A book's chapter is laid out by the same rule as an article with a contents list: the same edges, the same
  longest line.
- **In Side by side a book's lists step aside**, the list of its chapters and the list of the chapter's sections:
  the chapter stands between them, and two halves do not fit there. View and Edit show them again, where they were.
  The links to the previous and to the next chapter stay, at the chapter's end, on every screen.
- **Printing prints the page**, with every change in it, without the control, and the same from every state: two
  columns are for a screen.
- **The state is the reader's, one for the whole site (#765).** A reader who is editing and follows a link is
  still editing on the next page; one in View reads on. Following a link, loading the page again, going back and
  going forward change the page, not the state. A page with no editor is shown as it is, and the state waits for
  the next page; so it does when a page's editor cannot be had. (Not on a built site opened from a folder on the
  disk: there no page can be edited, and the reader stays in View.) The browser tab keeps the state once the
  reader is out of View, under the site's address (the folder the site stands in), so two sites at one host do
  not share it, and closing the tab forgets it. Where a browser keeps nothing, a live page holds the state while
  it is open, and a built page opens in View. (One exception, in Firefox: a page it has kept for the way back
  goes on seeing the tab's storage as it was when the reader left, so it is shown as it was left. The next page
  is in the state last picked.)
- **The address** has `edit` in it while the page is not in View, so a link to it opens the editor for whoever
  follows it, and puts a reader who was in View in that state. (Not a link inside a live site: there a link
  names the page and the chapter, and the state stays.) Where a browser refuses to change the address, the
  control works without it.
- **`?edit`, `data-enscribe-edit` and `build --edit` open the page in Side by side** where it fits, else in Edit,
  until the reader has picked one of the two: the browser remembers that choice, per host. It is the reader's,
  and it is never written into the document. The last two are the author's word: they hold for a reader who has picked
  nothing on this site yet.
- **While the editor is on its way** the status says `Opening…`, and the button of the state to come is filled in.
- **Save and the status stand beside the buttons** from the first time the editor opens, in every state. Only a
  one-file page has Save (above). Elsewhere the status is empty until the source differs from the page's own, and
  then says `Changed here only`: the change is in this browser tab, and loading the page again brings the
  published page back.
- **A change stays when the reader goes to another page and comes back (#469).** A live page holds every change in its
  memory, an article's and a book's alike, until it is loaded again; a built page, §"An editor on a built page". A
  page that is shown with a change in it says so, in every state. On a live website a change is the site's: it shows
  on every page that reads the changed file (#1095; `master-document.md`, "The editors").
- **The status never promises what the browser refused.** A browser may store nothing for a site, or have no room left.
  A built page knows it from the first change on, and then says `Changed here, until you leave`. Its sentence begins
  "This browser could not keep the change.", which is true in both cases, and says no more than is known (#469, reply
  14).
- **Every status has a sentence that explains it**, behind the ⓘ beside it: the same small note the gear's settings have,
  opened by touch, by click or by key, and closed by Escape or a press elsewhere.

### The settings panel's two tiers (the same discriminator, applied to settings)

The chrome settings gear (#398/#430) carries two tiers, split by **whether the setting travels with the
document** — and the split lands on the very view-vs-edit boundary above:

- **Reader tier** (text size, line spacing, text width, light/dark) — the **viewer's**, local to the
  browser (`localStorage`, per-origin), applied as CSS-var overrides on the document root, **never
  written to the document**. The reader's own choice wins over the document's, also while editing. Present on **every** surface the gear appears on: static, live, single-file,
  read or edit.
- **Document tier** (theme, default variant — later, other `<config>` settings) — the **document's**.
  It is not a separate store: it **rewrites the editable document's `<config>` block in the source
  buffer** (visible in the source pane), and the render follows from the changed source. It is therefore
  present **only where an editable single-document source with a `<config>` is in the editor** — a live
  or single-file **article**, and an **article page of a website**, live or built. It is absent
  from every page whose editor is not open (static bakes the theme at build; a read-only live document has no
  source to act on) and from a **book** in edit mode: a book's live loop edits its `<chapter src>` files,
  while the theme lives in the **master** `<config>`, which is in no editor buffer — so a book stays
  reader-tier-only (editing a book's theme is a master-`<config>` affordance, not the per-chapter surface;
  #434). The document tier is thus gated by the same "is there an editable `<config>` at hand"
  discriminator the edit capability itself is — an application of the view-vs-edit boundary, not a new one.

---

## Status summary

- **Static** — built (canonical/default site delivery; single static documents likewise).
- **Live** — built (shell + fetch + runtime dispatch; `?edit` editor; sibling assets the deployed
  default). All three chrome asset-delivery profiles are now **wired and author-selectable** via
  `enscribe build --assets <siblings|cdn|inlined>` (#363): **siblings** (default), **cdn** (pinned
  jsDelivr), and **inlined** (engine + CSS + display + editor embedded → a no-network served folder;
  #364/#365). See §"Asset delivery". (Display assets — fonts/KaTeX — are CDN by default, separately.)
- **Single-file** — **built.** `build --single-file` carries the `.emd` exactly as written in a
  `<template>` and the files it reads and shows beside it (§What travels with a document), and mounts
  it via `mountLiveDocument` with the carried files as its reader; editable iff the document is one
  file (no `<… src>` entry that names a file of the project, `namesFilesOfTheProject`), else read-only, and the run says so; chrome +
  display assets load from the web (the **pinned npm package**, the engine's own version, on
  jsDelivr — *not* `raw.githubusercontent.com`, which serves `text/plain`+`nosniff` and won't execute)
  under the **`--assets cdn`** default; **`--assets inlined`** (#364/#365) instead embeds the engine +
  CSS + fonts + KaTeX + the hover previews' library + the bundled editor so the file opens from `file://`
  with **no network at all** (external-DSL diagram libs still load from the CDN). **Still unbuilt:** a website in one file.

This document is the single home for the *delivery-mode model*; whether each mode is built is a
STATUS/ROADMAP question, tracked there. The spec relocates and unifies a model previously implicit
across the shell, the live folder build, and the website spec; it does not extend the render itself.
