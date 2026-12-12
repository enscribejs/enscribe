# Interchange — import/export with external authoring formats

Interchange is enscribe's import/export bridge to the **external authoring
formats** people already write in — **Quarto**, **LaTeX**, and **DOCX**. Its
purpose is adoption: an academic or technical author has existing documents, and
"get mine in, get mine back out" is the on-ramp to trying enscribe and the
no-lock-in guarantee that earns commitment. This document describes the intended
mechanism. (Whether it is built is a STATUS question; the open work is tracked in
GitHub Issues.)

Interchange is **not** JATS. JATS is the archival/semantic channel and is handled
natively (enscribe reads and writes JATS XML directly — see the JATS specs)
because archival fidelity demands full control. Interchange is a *feature* — a set
of conveniences for moving between enscribe and the tools authors already use — not
the mission. The mission is rich documents that render as HTML.

## Two engines, and why the choice differs by format

Interchange uses two distinct engines, picked per format by a single principle:
**does enscribe already speak the format's substrate?**

- **Pandoc bridge** — for formats enscribe cannot parse natively. Pandoc is the
  universal document converter, with mature readers and writers for LaTeX and
  DOCX. enscribe maps between **pandoc's AST** and its own eHTML model; pandoc
  does the format parsing. Writing a LaTeX or DOCX parser from scratch would be
  wasted effort — pandoc already did it. enscribe already ships the import half of
  this (`enscribe import`, the pandoc bridge); the export half is the new work.
- **Direct mapping** — for Quarto only. Quarto source (`.qmd`) is
  pandoc-flavored Markdown plus a set of extensions, and **enscribe already parses
  Markdown** (it is one of enscribe's three authoring registers). So enscribe is
  uniquely positioned to handle `.qmd` *directly*: its Markdown register covers the
  prose, and Quarto's extensions map onto enscribe constructs that already exist.

The split is not arbitrary. **Round-trip requires the direct engine, and only
Quarto rounds trips.** Pandoc is a *converter*: it normalizes and reflows source on
output — it does not preserve source form. A `.qmd → pandoc → .qmd` pass is
therefore not faithful (heading styles, emphasis markers, wrapping, and ordering
all drift). Faithful round-trip needs source-form-aware handling, which the direct
reader/writer provides and pandoc structurally cannot. So:

| Format | Import | Export | Round-trip | Engine |
|---|---|---|---|---|
| Quarto | yes | yes | **yes (the target)** | direct |
| LaTeX | yes (lossy) | yes (lossy) | no | pandoc |
| DOCX | yes (content) | yes (content) | no | pandoc |

## The pandoc-AST ⇄ eHTML mapping (LaTeX, DOCX)

Pandoc's AST is a tree of Blocks and Inlines. The bridge maps each to an eHTML
construct, both directions:

- Header → `<section>` (by level); Para → paragraph; CodeBlock → `<code>`;
  BulletList / OrderedList → `<list>` (+ `ordered`); Table → `<table>`; Image →
  `<figure>` / `<img>`; Link → `<a URL | text>`; Emph / Strong → emphasis tags;
  Math → `<$ … $>` / `<$$ … $$>`; Cite → enscribe's citation; BlockQuote →
  `<blockquote>`.
- Div`[attrs]` / Span`[attrs]` → a classed container / span, with known attribute
  conventions recognized and lifted to real constructs where one exists (e.g. a
  callout Div → `<aside type=…>`).
- RawBlock / RawInline → routed through the `<html-passthrough>` policy (#37) on
  import; dropped with a diagnostic where no passthrough target exists
  (always-renders: a located note, never a silent loss).

This mapping is the workhorse for LaTeX and DOCX. It is intentionally the same
shape as the JATS mapping, with pandoc's AST standing in for JATS XML as the
intermediary.

## Import loss accounting (#412 — placeholders + the complete account)

Import is where the author cannot eyeball the source for what got lost, so a
drop is never console-only:

- **Every drop reaches the diagnostics seam** (#402) on the imported document's
  vfile — a complete, per-occurrence account (`jats-import:dropped` /
  `pandoc-import:dropped`), with the source XML line where the parser supplies
  one (pandoc's AST carries no positions; the node kind is the provenance the
  model allows). An explicitly named `bibliography:` file that cannot be read is
  a warned miss (`pandoc-import:bibliography`), not a silent fall-through.
  What Pandoc itself warns about (an include file it could not load, for one)
  reaches the seam too, in Pandoc's words (`pandoc-import:pandoc-warning`; see
  "The call to Pandoc"). Pandoc's tree carries no positions, so no placeholder
  stands where such content was lost; whether the document should show it is
  open (#546).
- **Content genuinely lost in the reading flow leaves a visible placeholder** at
  the loss point — the `__import-error` node, rendered in the `??…??` marker
  family (`??import: what — detail (source line N)??`, error-styled): an
  unresolvable or circular footnote body, an empty `table-wrap`, an unknown JATS
  block, an unmapped pandoc block or raw block. Degrades that keep the content
  visible warn WITHOUT a placeholder: math falling back to literal code text, an
  unknown statement rendering as a `<theorem>`, an unknown xref keeping its link
  text, a graphic-less `fig` keeping its caption — the reader already sees the
  content; the warning says it arrived degraded.

An author auditing an import finds every loss point in the document AND in the
end-of-run summary; the recap script carries the account to the viewer's console.

## Per-format fidelity contracts

Each format ships an explicit, documented fidelity contract — what survives, what
is lossy, what is dropped and why — exactly as JATS ships its reduction policy. A
contract is honest by construction: it states the boundary rather than implying
completeness.

### Quarto — round-trip (the target)

Quarto and enscribe share the RMarkdown lineage, so the **document models align**:
sections, floats, cross-references, citations, code chunks, and frontmatter all
have natural enscribe counterparts. The direct engine maps:

- **Prose** — via enscribe's existing Markdown register.
- **Cross-references** (`@fig-x` / `#fig-x`) → enscribe's colon-id reference
  resolution.
- **Callouts** (`::: {.callout-note}` …) → `<aside type=note>` (the callout
  taxonomy already exists).
- **Frontmatter** (YAML) → `<config>` (flat) and the structured **data block**
  (config-as-data, #134) — Quarto's `title:` / `bibliography:` / `format:` land on
  exactly the `<meta>` / `<config>` / data surfaces enscribe just settled.
- **Code chunks** + chunk options (`#| echo: false`) → `<code>` with the
  execution/display kwargs (the runnable-code model — `run` / `echo` / `output`).
- **Project model** (`_quarto.yml`, multi-file) → the **master-document** system:
  a Quarto project maps onto an enscribe master document almost one-to-one.

The round-trip correctness model mirrors `lift` / `lower`: parse `.qmd` to the
canonical eHTML form, and serialize back so that a directly-authored document
survives the trip. Round-trip is expected to be *lossless for the constructs in
the contract*, not for arbitrary Quarto — see the open forks for the v1 coverage
line.

That config-as-data, master-document, and runnable-code all map onto Quarto's
core surfaces is why Quarto round-trip is tractable: most of the target already
exists in enscribe. Those subsystems landing first is the precondition.

### LaTeX — lossy both directions (pandoc)

LaTeX is a Turing-complete macro language, not a document model. **Import** captures
only the structural subset pandoc resolves — sections, math, figures, tables,
citations, common formatting — and loses custom macros, package behavior, and fine
typographic control. **Export** projects enscribe's structured model to LaTeX (a
controlled projection, like JATS export) and loses HTML-display features with no
LaTeX equivalent (interactive previews, scroll-spy, theme styling). The contract
states the subset; the loss is inherent, not a defect.

### DOCX — content in, styling lost (pandoc)

DOCX content (paragraphs, headings, lists, tables, images, footnotes) maps
reasonably; Word's presentational styling (fonts, colors, exact layout) does not —
**and should not.** enscribe re-semanticizes; Word styling is presentational noise
the author re-expresses through enscribe themes. DOCX is primarily an *ingestion*
on-ramp (get a Word manuscript's content into enscribe), not a fidelity target.

## Commands and pipeline

The CLI surface (the existing `enscribe import` bridge is the foundation; export is
new):

- `enscribe import <file>` — Quarto / LaTeX / DOCX → HTML, or canonical `.emd`
  (`--emd`). Quarto via the direct reader; LaTeX / DOCX via the pandoc bridge.
- `enscribe export <file> --to <quarto|latex|docx>` — `.emd` → the target format.
  Quarto via the direct writer; LaTeX / DOCX via the pandoc bridge.

Both run on the same eHTML model as every other enscribe operation, so an
imported document is indistinguishable from a hand-authored one once it lands.

### The call to Pandoc

Every format read through Pandoc reaches it through **one call**, `runPandoc` in
`packages/cli/src/pandoc-import.js`. One module-private function there is the only
place in the repository that starts Pandoc: reading a document and reading Pandoc's
version both go through it, so a check on the version has one place to read it
from. Another runner (Pandoc's WebAssembly build, or the Pandoc a Quarto install
carries) goes behind the same call, with the same shape.

| | |
|---|---|
| Given | the input's path, Pandoc's reader (`-f`), the limits, and a sink for what Pandoc says |
| Runs | `pandoc +RTS -M<memory> -RTS -f <reader> -t json -- <file name>`, in the input's folder, with stdin closed |
| Returns | Pandoc's tree (its JSON AST) |
| Hands out | each message Pandoc gives, as `{ level, text, count }` (the same message once, with its count), however the run ends; on a run that did not finish, the first 20 different messages, then how many more |

| How it ends | What the caller gets |
|---|---|
| done | the tree |
| no Pandoc | the "pandoc is required" error, known from the read's own failure to start: no `--version` run comes first |
| Pandoc stopped | an error (`ending: 'stopped'`) with Pandoc's own reason |
| a limit | an error (`ending: 'limit'`, `limit: 'time'` or `'memory'`) naming the limit |

**The limits.** Some inputs make Pandoc read without end: in LaTeX, a macro that
names itself after `\@ifnextchar` makes Pandoc's macro expansion grow until memory
runs out. So every run of Pandoc is bounded twice:

- **time**, default 120 seconds. At the limit Node ends Pandoc with `SIGKILL`, and
  returns only once it has exited. Node ends the process it started and no other:
  if the `pandoc` on PATH is a wrapper that starts Pandoc as its child, the time
  limit ends the wrapper and Pandoc reads on, under its memory limit.
- **memory**, default `2g` of Pandoc's heap, given to Pandoc's own runtime
  (`+RTS -M`), so it holds wherever Pandoc runs, a wrapper included. Pandoc's process holds somewhat
  more than its heap limit when it stops (about 1.4 times); `2g` keeps that well
  inside an ordinary laptop's memory, and far above what real documents use.

An author changes either for one run: `enscribe import --pandoc-time <seconds>
--pandoc-memory <size>` (a size as Pandoc's runtime writes it: `512m`, `4g`). They
are flags, not `<config>` keys: they govern the run, not the document. The call
itself refuses a limit that is not of these forms (whole seconds above zero; a size),
before Pandoc starts: Node reads a timeout of 0 as none.

The memory limit is always on Pandoc's command line, never in its `GHCRTS`
environment variable. A Pandoc built without runtime options refuses `+RTS -M` and
stops, but ignores `GHCRTS` with a warning and reads on with no limit; on the
command line the call fails closed.

**The folder.** Pandoc runs in the input's folder, as LaTeX does, so `\input`,
`\include`, `\lstinputlisting` and a local `.sty` resolve as the author's LaTeX
resolves them, wherever the command is typed. The file is named after `--`, so a
name that starts with `-` is never read as an option. The rule: **a path the caller
gives is read from the caller's folder; a path inside the document is read from the
input's folder.** The caller gives two: the input's own path, and a custom reader's
(by Pandoc's rule, a reader whose name, before any `+ext` / `-ext`, ends in `.lua`).
A custom reader found from the caller's folder is given to Pandoc by its path relative
to the input's folder, computed between real folders (so a symlinked folder still
resolves), with the file name it was given. Pandoc names the reader in its messages by
the path it opened: that path, which can climb through the home folder; Lua's shortened
form of it (`...` and its last characters); or a path in its data folder. Each ends in
the reader's file name, and the call writes each as the caller typed it, so a home path
the author did not type reaches no message, and no page. One not found there is
passed as given, so Pandoc's own lookup still applies: from its working folder,
which is the input's, then in its data folder. In that case alone a reader beside the
input is found too.

**What Pandoc says.** Pandoc's warnings are read from its stderr and go through the
diagnostics seam on the run's file, in Pandoc's words (`pandoc-import:pandoc-warning`,
with no position: Pandoc's text holds it, and it may name an included file). They are
printed with the run's other messages and, when the run completes, counted in the
end-of-run summary. Nothing Pandoc says goes straight to the terminal. A warning of
several lines stays one message: Pandoc indents its later lines, and until Pandoc's error
starts (at its first line that is neither a message nor indented) an indented line
continues the message above it, on a run that failed as on one that finished; the one
line then holds only the error. The same message said again is one message with a count (`… (N times)`), and the summary counts it once:
a looping input can repeat one warning without end. The run's file keeps the messages in
the order of their first appearance; the terminal's reporter sorts messages that have no
position by their text. Pandoc ends every line it writes, so a last line with no line
ending was cut by a kill, and is dropped, whatever the ending. On a memory ending,
Pandoc's runtime writes its own lines (`pandoc: Heap exhausted; …`), which can land on
the line Pandoc was cut in the middle of: what stands before them on that line is the
cut line, and is dropped. A run that finished imported a document, and its warnings
are the account of what did not translate: every different message is listed, each with
its count. A run that did not finish imported nothing: the author needs the one line that
says why, and enough of what Pandoc said before it to find the cause, so the first 20
different messages are listed (`UNFINISHED_MESSAGES_LISTED`, beside `PANDOC_LIMITS`),
then one message saying how many more different warnings Pandoc gave, not listed. An
input that makes Pandoc warn with a new text on every turn (an include whose file name
grows each turn) is the case this bounds.

**The two failures an author meets** are each one line, printed after the warnings
Pandoc gave before it stopped:

- Pandoc stopped: `enscribe: Pandoc could not read <input>: <Pandoc's error>. Change
  the source there, or try a newer Pandoc.` Pandoc's error is joined into one line,
  without the copy of the source line and the caret Pandoc prints under a parser
  error, since its first line already names the line and column.
- Pandoc did not finish: `enscribe: Pandoc did not finish reading <input>: it reached
  its memory limit (--pandoc-memory 2g) and was stopped. Pandoc reads some inputs
  without end; in LaTeX, a macro that names itself after \@ifnextchar is one.
  Simplify such a definition, or raise the limit.` For the time limit: "it ran for
  its time limit (--pandoc-time 120)". The flag shown carries the value in force.

What Pandoc cannot read is Pandoc's limit, not Enscribe's: Enscribe does not repair
the input or retry, and a feature Pandoc lacks is fixed upstream.

## Relationship to existing subsystems

- **JATS** — the deliberate contrast: native (XML, full control, archival) vs
  bridge (pandoc, lossy, convenience). Interchange is *not* an extension of JATS.
- **`lift` / `lower`** — the round-trip discipline Quarto interchange inherits
  (parse to canonical, serialize faithfully).
- **config-as-data (#134)** — Quarto frontmatter maps here.
- **master-document** — Quarto projects map here.
- **runnable code (future)** — Quarto code-chunk options map onto the
  execution/display kwargs; until that ships, imported chunks degrade to inert
  `<code>` listings (the chunk options are preserved as a deferred concern — see
  the open forks).
- **`<html-passthrough>` (#37)** — the target for pandoc Raw nodes on import.

## Open design questions

Decisions owed before the feature is built; each is a discussion item in GitHub
Issues, decided there, not here.

- **IX-Q1 — Quarto v1 extension coverage.** Quarto's extension surface is large and
  evolving (shortcodes, conditional content, crossref kinds, layout attributes).
  Which subset is in the v1 round-trip contract, and what is the policy for an
  out-of-contract construct on import (preserve as a classed passthrough, or
  diagnose-and-drop)? The contract must name its boundary.
- **IX-Q2 — code-chunk mapping before runnable code exists.** Runnable code is a
  future subsystem. Until it ships, how does an imported Quarto chunk render — an
  inert listing with its options stored for later, or a flagged "execution not yet
  supported" block? This sets whether early Quarto round-trip is lossless for
  chunk *options* even when it can't execute them.
- **IX-Q3 — export form decisions.** For LaTeX export, which document class /
  template assumptions are baked in vs configurable? For DOCX export, which
  reference styling (a default `reference.docx`) ships? These are projection
  choices, parallel to JATS export's structural defaults.
- **IX-Q4 — pandoc dependency posture.** *Answered* for the Pandoc on PATH: a soft
  dependency. The read itself finds out whether Pandoc is there; with none,
  `enscribe import` fails with one line naming where to get it, and the rest of
  Enscribe runs without it. Every run is bounded and runs in the input's folder
  ("The call to Pandoc"). For Quarto, the reader also looks for the Pandoc a Quarto
  install carries (ruled on #187). That fallback starts Quarto's Pandoc binary
  itself: a time limit on the `quarto pandoc` wrapper ends the wrapper and leaves
  Pandoc running.

## Related references

- `notes/specs/lift-lower-round-trip.md` — the round-trip correctness model
  Quarto interchange follows.
- `notes/specs/master-document.md` — the project model Quarto projects map onto.
- `packages/ehtml/elements/config.md` — the `<config>` / data-block
  surface Quarto frontmatter maps onto.
- The JATS specs — the native-vs-bridge contrast.
- Pandoc AST documentation (the `Pandoc` / `Block` / `Inline` types).
