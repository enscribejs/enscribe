# Interchange — import/export with external authoring formats

Interchange is enscribe's import/export bridge to the **external authoring
formats** people already write in — **Quarto**, **LaTeX**, and **DOCX**. Its
purpose is adoption: an academic or technical author has existing documents, and
"get mine in, get mine back out" is the on-ramp to trying enscribe and the
no-lock-in guarantee that earns commitment. This document describes the intended
mechanism. (Whether it is built is a STATUS question; the open work is tracked in
GitHub Issues.)

Interchange is **not** JATS. JATS is the archival/semantic channel and is handled
natively (enscribe reads and writes JATS XML directly; what each construct becomes
is the JATS disposition table, "The disposition tables" below) because archival
fidelity demands full control. Interchange is a *feature* — a set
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
intermediary. Its rules become the rows of the table of Pandoc's tree (`pandoc`,
"The disposition tables" below), written as the spec-first step of the slice that
rebuilds the importer on them (`pandoc-mapper`).

## Import loss accounting (#412 — placeholders + the complete account)

Import is where the author cannot eyeball the source for what got lost, so a
drop is never console-only:

- **Every drop reaches the diagnostics seam** (#402) on the imported document's
  vfile — a complete, per-occurrence account (`jats-import:dropped` /
  `pandoc-import:dropped`), with the source XML line where the parser supplies
  one (pandoc's AST carries no positions; the node kind is the provenance the
  model allows). An explicitly named `bibliography:` file that cannot be read is
  a warned miss (`pandoc-import:bibliography`), not a silent fall-through.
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

## The disposition tables (#491)

Import and export do not aim at complete fidelity. They aim at a practical level of
function and an honest list of what does not translate. That list is data: **one
table per format**, JATS included, which states for every construct and each
direction what it becomes. The table is the one statement of what translates. No
other file states it: not the vocabulary files, not a converter's own lists, not a
hand-written page.

### The four dispositions

For each format and each direction, every construct has one of four dispositions:

1. **Maps** (`maps`). One construct here, one there.
2. **Maps with a choice** (`choice`). Several targets are reasonable, and the user
   decides (see "Choices" below).
3. **Degrades** (`degrades`). It comes through in a weaker form.
4. **Does not translate** (`none`). It is left out.

A degrade or a loss is reported to the user, on the stream and, where content is
lost in the reading flow, by a marker in the document (the "Import loss accounting"
section above). A setting or a piece of publishing metadata that is left out is
listed once per run, in one line, not once per occurrence. Nothing is left out with
no report, so no row can say "never report".

**A round trip** (export, then import, for a format that has both) **maps** when the
same construct comes back and the two documents render byte for byte the same. It is
promised only where the mapping is one to one. A many-to-one mapping maps on export
and degrades on the round trip: `<em>` and `<i>` both export as JATS `<italic>`, and
`<i>` comes back. Export reports nothing for it.

### What a row records

A row states what the two formats allow: what a converter that used every form both
of them have would do. It does not record what one converter does today. A loss is
in a row only where the other side has no form for it: no element and no attribute
with that meaning in its schema (for JATS, the JATS and BITS DTDs; on the Enscribe
side, the vocabulary). A hook that any element carries, such as JATS's
`specific-use`, is not a form for one of Enscribe's meanings. `limit` says whose the
loss is.

Where today's converter does otherwise (it leaves out something that has a form,
writes it as something else, or writes what the schema refuses), the guard fails on
the row, and the failure is listed in the guard's registry of known failures under
the issue that removes it ("The guard", below). So the table says what translates,
and the registry says what Enscribe does not do yet. A row is written so that the
difference fails a check: its `to` names the attribute the converter leaves out
(`author[corresponding=true]`), or its round trip maps where both formats have the
form, so that comparing the two renders shows the loss.

### Where the tables live, and who reads them

The tables are under `packages/ehtml/interchange/`, one YAML file per format
(`jats.yaml`). The table states what the language has a home for in another format,
so it belongs to the language package. The `ehtml` generator compiles every file
into one module of its own, `packages/ehtml/src/interchange.js`, beside `data.js`,
under the same freshness check (`check-data-fresh`). The package exports it as
`@enscribejs/ehtml/interchange`. The browser entry does not import it: the browser
never reads the tables, and they grow with every format.

Three things read the tables:

- **the guard** (`packages/cli/test/interchange-rows.test.js`), which runs every row
  through its converter and holds the result to the row (below);
- **the generated page "What translates"** (`docs-source/interchange/`), which lists
  every row of every format;
- **the eHTML vocabulary pages**, which show each element's JATS target from its
  main export row.

The converters read them too, each when its own slice makes it read the table:
the JATS exporter (#496), the JATS importer (#513), the Pandoc importer
(`pandoc-mapper`). Until then the guard holds each converter to the table.

### A file

```yaml
format: jats                 # the file's name, once; the prefix of its config keys (jats-<key>)
name: JATS 1.3 and BITS 2.0  # how the page names it
extends: pandoc              # optional; see "extends" below
frames:                      # where an example sits, per direction; {example} occurs once
  export: { body: "<meta type=article>\n<title | Probe>\n</meta>\n\n{example}\n", … }
  import: { body: "<?xml …?><article>…<body>\n{example}\n</body></article>\n", … }
choices:                     # each key declared once
  margin-notes:
    default: boxed-text
    options:                 # each option: what it does, and what it writes (a selector)
      boxed-text: { description: "…", writes: "boxed-text[content-type=marginnote]" }
      fn: { description: "…", writes: fn }
export: [ … ]                # rows keyed by the Enscribe construct
import: [ … ]                # rows keyed by the other format's shape
```

**Two lists.** Export rows are keyed by the Enscribe construct (`from` is an
Enscribe selector, `to` the other format's). Import rows are keyed by the other
format's shape (`from` is its selector, `to` an Enscribe one): a JATS element, or a
node of Pandoc's tree, which is how Quarto, R Markdown, LaTeX and DOCX rows are all
keyed.

**A row:**

```yaml
- id: b-keyword                  # unique in the file
  from: b[type=keyword]          # what the row is about
  example: The keyword <b type=keyword | recursion> is fundamental.
  disposition: degrades
  to: bold                       # what it becomes
  message: The `type` of `<b>` is not written.
  back: b                        # export rows: what an import of the output gives back
  round-trip: degrades
```

| Field | Lists | Holds | Required |
|---|---|---|---|
| `id` | both | a name unique in its list | always |
| `from` | both | a selector: export, an Enscribe construct; import, a shape of the format | always |
| `variant` | both | words for a case the selector cannot say (what the element holds, where it sits, what it refers to) | when another row has the same `from` |
| `example` | both | the input, in the source format | always |
| `frame` | both | a key of `frames.<direction>` | no; `body` |
| `disposition` | both | `maps`, `choice`, `degrades`, `none` | always |
| `to` | both | a selector on the other side, or `text` (only its words are kept) | unless `none` |
| `choice` | both | a key of `choices` | exactly when `disposition` is `choice` |
| `message` | both | one sentence: what is lost, in the words a user will read | when `degrades` or `none` |
| `report` | both | `each` or `summary` (once per run, in one line) | no; `each`; only with `none` |
| `limit` | both | whose limit the loss is: `format` (the other format has no form for it), `reader` (the outside reader or writer, Pandoc, does not hand it over; `note` names the upstream issue when one is known), `language` (Enscribe has no form for it) | no; only with `degrades` or `none` |
| `back` | export | a selector on the Enscribe side, or `text` | when the format has an import list and something comes back |
| `round-trip` | export | `maps`, `degrades`, `none` | when the format has an import list |
| `vocabulary` | export | why `from` names no vocabulary element, or the issue that adds one | exactly when `from` names none |
| `note` | both | anything a reader of the table should know | no |

A field not in this list is refused, so no format grows a field of its own.

"Today's converter loses it" is not a `limit`. A loss that a converter could avoid
is an unkept promise (below), not a limit of anyone's format.

**The main row.** For each element named in a `from`, one row has no attribute
selectors and no `variant`: the main row. It is what a converter does when no more
specific row applies, and what the vocabulary page shows. A case that a selector
cannot express is its own row with the same `from`, a `variant`, and its own
example; a converter that reads the table names that row by its `id` where its code
decides the case.

### Selectors

A selector names a node and tests its attributes. It has five forms, on every side:

| Form | Tests | Example |
|---|---|---|
| `name` | the node's kind; it may carry a namespace prefix | `note`, `boxed-text`, `Div`, `mml:math` |
| `.class` | a class | `Div.callout-note` |
| `[attr]` | the attribute is present | `fig[alt]` |
| `[attr=value]` | it has this value | `note[position=margin]`, `fig[numbered=false]` |
| `[attr^=value]` | its value starts with this | `Cite[id^=fig-]` |

On the Enscribe side the attributes are an element's kwargs, its boolean flags
(`true` or `false`), its named positionals (`table[format=csv]`) and `id`; its
classes are its classes. On the JATS side they are XML attributes. On Pandoc's side
they are a node's id, classes and key-value attributes, and a field such as a math
node's type. A value is written bare, or in double quotes when it holds a space or
`]`. No value holds a double quote: a quoted value ends at the next one, and no row
needs one.

A selector does not test what a node holds or where it sits. Those cases are
variants.

The selector is not Enscribe's own tag-opener syntax (`<note #id .class
position=margin>`), although that also writes an element with classes and
attributes, for three reasons. The tag opener has no prefix test (`Cite[id^=fig-]`
is how Quarto's `@fig-x` is recognised) and no presence test: a bare word in the
opener is a positional or a flag. And it would give foreign names Enscribe's
meaning: `Div.callout-note` and `boxed-text[content-type=marginnote]` are not
Enscribe tags, and a JATS attribute such as `xlink:href` is not a kwarg.

The parser is the language package's own, in its generator. The package has no
runtime dependency, and a general CSS parser accepts far more than these five forms,
all of which would have to be refused. Selectors are parsed when the table is
compiled. The compiled module holds each one both as written and parsed, so nothing
parses a selector at runtime.

### Choices

A choice has one key, declared once per format under `choices`, with its options
and its default. Each option has a `description`, one sentence, and `writes`: a
selector on the other side naming an element that the option writes and the default
does not (for the default, one that no other option writes). Rows with
`disposition: choice` name the key. The guard holds the default: in the output of
every row that names the choice, the default's `writes` is there and no other
option's is.

A choice whose options no selector can tell apart is not declared. Two options may
differ only in the words written (the word "Untitled", or the first heading's words,
as an article's title) or in which entries are written (the cited ones, or the whole
library); a selector does not test words. Such a construct's rows are `maps`, with
the other options in `note`, until the slice that builds the flags can hold the
choice by running each option.

The value used comes from three places, in this order:

1. a command-line flag, generated from the table (`--margin-notes=fn`);
2. a pin in the document's `<config>`, `<format>-<key>` (`<config jats-margin-notes=fn />`);
   the family `<format>-*` is admitted as `ref-prefix-*` is, and a key in it that no
   table declares is rejected;
3. the table's default.

An import writes every choice that was not the default into the `<config>` of the
`.emd` it produces, so the file says how it was made, and a later export reverses the
same choice.

The flags and the `<config>` family are built in one later slice (`quarto-choices`).
Until then only the default can be used. The page shows each choice as what Enscribe
writes today, and lists its other options under a heading that says they cannot be
selected yet.

### `extends`

A format that Pandoc reads (Quarto, R Markdown, LaTeX, DOCX) names the table of
Pandoc's tree with `extends: pandoc`, and holds only its own rows: the conventions it
lays on Pandoc's tree, and its choices. A rule about Pandoc's tree is then written
once. The rules:

- the file it names must exist, and cannot itself extend another;
- a row of the extending file overrides the row of the extended file with the same
  `from` and `variant`; the extended file's other rows apply as they are;
- a choice key is declared in one of the two files, never both;
- a row's example sits in a frame of its own file: a row inherited from the extended
  file keeps that file's frames, and the compiled row names the file it comes from;
- `limit: reader` is allowed only in a file that extends another or is extended:
  a format with a direct converter (JATS) has no outside reader.

The page for a format shows its rows with the extended file's.

### The checks, when the tables are compiled

The generator refuses to write the module, naming the file and the row, when:

1. a top-level key or a row field is not one of those above, a value is not one of
   its listed values, a selector is not made of the five forms, or a choice's option
   has anything but a `description` and a `writes`;
2. two rows of one list have the same `id` (the two lists are keyed from opposite
   sides, and each reader reads one of them);
3. an export row's `from` names no vocabulary element and has no `vocabulary`, or
   names one and has it;
4. an attribute in an export row's `from` is not one the element declares, or has
   a value the element does not list;
5. a format has an export list and some key of the vocabulary (each element, each
   alias) has no export row in it;
6. an element named in a `from` has no main row, or two rows with the same `from`
   have the same `variant`;
7. a choice key is declared twice (in one file, or in a file and the file it
   extends), is named by no row, has fewer than two options, or has a default that is
   not one of them, or the default's `writes` is another option's; or a row's
   `choice` names an undeclared key, or `choice` and `disposition: choice` do not go
   together;
8. a `none` row has a `to`, another row has none; `to: text` is `maps` or `choice`; a
   `degrades` or `none` row has no `message`; `report` is on a row that is not
   `none`; `limit` is on a row that is not `degrades` or `none`; or `limit: reader` is
   in a file with no outside reader;
9. on an export row: `round-trip` is missing where the format has an import list, or
   present where it has none; a `none` export does not round-trip `none`; a `degrades`
   export round-trips `maps`; something comes back and there is no `back`, or nothing
   does and there is one;
10. a row with `round-trip: maps` has a `back` that is not its own `from` element;
11. a row's `frame` is not a frame of its direction, or a frame holds `{example}`
    other than once;
12. `extends` names a file that does not exist, or one that itself extends another.

No file uses `extends` yet, so the checks of `extends` are provoked with test data
only.

### The guard

The guard runs every row of every table, on the command line's own path: the example
in its frame, through `export-jats` or `import-jats`. A table whose format has no
converter in the guard fails the guard, because its rows would be rows nothing runs.
It fails, naming the row, when:

- the example, in its frame, does not hold the construct `from` names: for an export
  row, in the canonical tree it reads as, or, for an element the pipeline makes
  (`article-title`, `note-list`), in the eHTML it renders to; for an import row, in
  its XML. The frame counts, because some rows are about a construct of the frame
  itself (the title of an article);
- the converter throws, or refuses a row that is not `none`;
- `to` is not in the output more often than in the output of the bare frame (or at
  all, where the bare frame holds the construct itself, or the frame is only the
  example: an empty document still exports a title), or
  `to: text` leaves an element round exactly the construct's words, or a `none` row's
  words are in the output (an output that is not XML holds nothing);
- on an export row: `round-trip: maps` and the two documents do not render the same;
  a `degrades` round trip gives back the row's own element and the two documents
  render the same; `back` is not in what the import gives back (more often than for
  the bare frame); or a `none` round trip gives the words back;
- the word rule does not hold for `to` or `back` (below);
- on a row that names a choice: the default's `writes` is not in the output (more
  often than in the bare frame's, or at all where the bare frame holds the
  construct), or another option's is; and a declared choice that no row brings to
  this check fails, because nothing would hold its default;
- on an export row: the output is not valid against the format's schema (below).

**The word rule.** A construct's words are the runs of letters and digits in its
text, case ignored. Its own words are those every occurrence of which, in the framed
example, is inside the construct. They are read from the canonical tree the example
reads as, or, for a construct the pipeline makes, from its render; on an import row,
from the example's XML, text node by text node. The rule: at least one of the
construct's own words that reach the output stands inside an element that `to`
names; and, of the construct's own words inside that element, the lowest element
holding all of them is that element or one directly inside it. The second half is
what keeps `to` from naming an element round the target: `<article-meta>` holds
exactly the words of `<article-title>`, two levels down. The rule holds the same way
for `back`, on the canonical tree of what comes back, and for an import row's `to`, on
the canonical tree of the import; where either names an element only the pipeline
makes, its render is read, for the first half only. When the
example holds the construct more than once, the rule holds if it holds for one of
them. It is not made for `to: text` or `back: text`, which have their own test, nor
for a `none` row or round trip.

A (row, `to` or `back`) pair the rule cannot hold is named on a list in the guard,
with the reason: the construct has no words of its own (a link, a citation, a
cross-reference); its words reach the output only further than one element inside
its target (a figure's caption, a book part's title); the target's words are
generated (the text of a cross-reference); or the Enscribe tree keeps a section flat,
so the section's body is not inside it. A listed pair is held by counting alone. The
list only shrinks: a listed pair that the rule holds fails ("delete it"), and so
does a listed pair whose row is gone. The first reason is a fact the guard sees, so it
is checked: a pair listed as having no words of its own, whose construct has some,
fails. The list is checked apart from the registry, which excuses a failing row, not
a wrong entry on the list.

**Valid output.** Every export output is validated against the format's schema: for
JATS, the JATS 1.3 and BITS 2.0 DTDs in `packages/cli/dtd`, with `xmllint`, as the
JATS export tests do. A format allows a valid file for every row, `none` rows
included, so an output that is not valid is a converter's failure.

**The importer's own lists.** Until the JATS importer reads its table (#513), it
names elements in three lists of its own: the metadata it handles (`HANDLED_META`),
the back matter it handles (`HANDLED_BACK`) and the metadata it drops
(`DROPPED_METADATA`). The importer exports them, and the guard holds them to the
import rows: each name is the element of an import row's `from`, or is on a list in
the guard of names with no row of their own, which only shrinks. The lists, and this
check, go with #513.

A row that the code does not yet keep ("What a row records", above) is listed in a
registry of known failures beside the guard (`interchange-rows.known-failures.js`),
by row and check, with the issue that removes it, held to the rules of the two
round-trip guards' registries (`round-trip-law.js`): a listed row that holds fails,
an unlisted row that breaks fails, so the list only shrinks. The table itself never
says whether a row is built.

**The page's mark.** On "What translates", a row with a registered failure is marked
as not working yet, with the issue that owns it: its disposition says what the
formats allow, and the mark says that Enscribe does not do it yet. The vocabulary
pages' JATS line carries the same mark. The page reads the registry, so `docs:check`
fails when the registry changes and the page is not regenerated.

**What running does not check.** `message` and `report` are what a converter prints.
No converter prints from the table yet, so the guard does not compare them with what
it prints. It does when the JATS exporter prints from the table (#496) and the JATS
importer does (#513). Whether a construct maps or degrades on export, where its round
trip degrades, is a judgement about what the other format can carry; the guard checks
only the bounds of check 9. So is whether a row records what the formats allow, and
`limit`: nothing mechanical holds a judgement.

Nor does running check:

- a falsehood in a (row, check) pair that is a registered failure. The registry names
  the pair and not the way it fails, so the pair is expected to fail and a different
  failure there looks the same. The more rows Enscribe does not do yet, the wider this
  is;
- that the default's `writes` is an element no other option writes: the other
  options are not run, because nothing can select them yet;
- the reasons on the word rule's list other than the first, the reasons on the list
  of the importer's names other than "held in another row's example", and a registry
  entry's class (so the issue the page names beside a mark);
- a `from` that names an element of the frame: the frame counts, as above;
- the second half of the word rule where the target exists only in a render.

## Per-format fidelity contracts

Each format ships an explicit fidelity contract — what survives, what is lossy, what
is dropped and why. The contract is the format's disposition table (above), and its
published form is the generated page "What translates". A contract is honest by
construction: it states the boundary rather than implying completeness.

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
- **IX-Q4 — pandoc dependency posture.** pandoc is an external binary. Is it a hard
  dependency for LaTeX/DOCX (fail clearly if absent), a soft one (feature-detect
  and disable), or bundled? The CLI already has a pandoc bridge — this formalizes
  the contract.

## Related references

- `notes/specs/lift-lower-round-trip.md` — the round-trip correctness model
  Quarto interchange follows.
- `notes/specs/master-document.md` — the project model Quarto projects map onto.
- `packages/ehtml/elements/config.md` — the `<config>` / data-block
  surface Quarto frontmatter maps onto.
- `packages/ehtml/interchange/jats.yaml` — the JATS disposition table: what each
  construct becomes in JATS and back.
- Pandoc AST documentation (the `Pandoc` / `Block` / `Inline` types).
