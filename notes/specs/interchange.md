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

## Pandoc's tree (every format Pandoc reads)

Pandoc reads the file into its tree (its JSON AST: blocks, inlines and metadata), and
the importer maps that tree to Enscribe nodes. What each kind of node becomes is the
table of Pandoc's tree, `packages/ehtml/interchange/pandoc.yaml` ("The table of
Pandoc's tree", below): a row for each kind, and for each case of a kind that the
selector cannot say. The table holds what is true of Pandoc's tree for every format
Pandoc reads. A format that lays conventions of its own on the tree (Quarto's callouts
and cross-reference prefixes, LaTeX's theorem environments, R Markdown's labels)
states them in a table of its own, which names this one with `extends: pandoc`.

The importer reads its rules from the table: its code states no mapping. Where a case
depends on what a node holds or where it sits, the code decides it and names the row
by its `id` ("How rows combine on one node", below). It builds the node shapes the
parser builds, before the gate (inline code as a Markdown code span, not the gate's
`inline-code` tag): the render pipeline takes those as its input. With `--emd`, both
import commands then run the gate's steps over the tree and write it with the
serializer, in one place (`writeImported`); the read-back law holds the two paths
together (`notes/specs/lift-lower-round-trip.md`, "Imported trees: the read-back law").

## Import loss accounting (#412 — placeholders + the complete account)

Import is where the author cannot eyeball the source for what got lost, so a
drop is never console-only:

- **Every drop reaches the diagnostics seam** (#402) on the imported document's
  vfile — a complete, per-occurrence account (`jats-import:dropped` /
  `pandoc-import:dropped`), with the source XML line where the parser supplies
  one (pandoc's AST carries no positions; the node kind is the provenance the
  model allows). The Pandoc importer's account is in its table's words: each
  `degrades` or `none` row a node takes prints the row's `message`, for each node
  (`report: each`) or once in the run (`summary`), and the same message said again is
  printed once with its count, as Pandoc's own warnings are (Pandoc's tree gives no
  position that would tell two apart). An explicitly named `bibliography:` file that
  cannot be read is a warned miss (`pandoc-import:bibliography`), not a silent
  fall-through.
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
judged by the element that comes back and by the render. For a row whose `from` tests
an attribute or a class, "the same construct" is the same element, rendering the
same. An attribute the render does not show may stay behind: a `<table md>` comes
back as a `<table>` written in another form, and renders the same. Then the round
trip still maps, and the row's `note` says that the attribute does not come back. The
round trip is promised only where the mapping is one to one. A many-to-one mapping
maps on export and degrades on the round trip: `<em>` and `<i>` both export as JATS
`<italic>`, and `<i>` comes back, a different element. Export reports nothing for it.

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
(`jats.yaml`; `pandoc.yaml`, the table of Pandoc's tree). The table states what the language has a home for in another format,
so it belongs to the language package. The `ehtml` generator compiles every file
into one module of its own, `packages/ehtml/src/interchange.js`, beside `data.js`,
under the same freshness check (`check-data-fresh`). The package exports it as
`@enscribejs/ehtml/interchange`. The browser entry does not import it: the browser
never reads the tables, and they grow with every format.

Three things read the tables:

- **the guard** (`packages/cli/test/interchange-rows.test.js`), which runs every row
  through its converter and holds the result to the row (below);
- **the generated page "What translates"** (`docs-source/interchange/`), which lists
  every row of every format. It groups a table's import rows by the part of the
  document their frame stands for (front matter, body, …); a frame the page has no
  part for makes the generator fail, naming the table and the frame, so that no row
  is left off the page in silence;
- **the eHTML vocabulary pages**, which show each element's JATS target from its
  main export row.

The converters read them too, each when its own slice makes it read the table:
the JATS exporter (#496), the JATS importer (#513), the Pandoc importer
(`pandoc-mapper`, #187). Until then the guard holds each converter to the table.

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

A selector names a node and tests its attributes. It has six forms, on every side:

| Form | Tests | Example |
|---|---|---|
| `name` | the node's kind; it may carry a namespace prefix | `note`, `boxed-text`, `Div`, `mml:math` |
| `.class` | a class | `Div.callout-note` |
| `[attr]` | the attribute is present | `fig[alt]` |
| `[attr=value]` | it has this value | `note[position=margin]`, `fig[numbered=false]` |
| `[attr^=value]` | its value starts with this | `Cite[id^=fig-]` |
| `[attr>=number]` | the value is a whole number, and at least this | `Header[level>=4]` |

On the Enscribe side the attributes are an element's kwargs, its boolean flags
(`true` or `false`), its named positionals (`table[format=csv]`) and `id`; its
classes are its classes. On the JATS side they are XML attributes. On Pandoc's side
they are a node's id, classes and key-value attributes, and the fields the node
carries with no attribute syntax: `level` (`Header`), `type` (`Math`, `Quoted`),
`format` (`RawBlock`, `RawInline`), `start`, `style` and `delim` (`OrderedList`),
`mode` (`Cite`, when every item of the citation has the same one), and `target` and
`title` (`Link`, `Image`; a title that is empty is absent). A field wins over a
key-value attribute of the same name: `## Methods {level=5}` is seen with `level` 2.
An entry of the document's metadata is a node named `Meta` whose attribute `key` is
the entry's key (`Meta[key=title]`). The importer exports the one function that gives
this view of a node (`pandocView`), and the guard imports it, so it is stated once. A value is written bare, or in double quotes when it holds a space or
`]`. No value holds a double quote: a quoted value ends at the next one, and no row
needs one.

The sixth form is for a field that is a number, where a rule holds from one value on:
a heading below the third level is one fact, so it is one row, `Header[level>=4]`,
whatever depth a reader goes to. Its value is a whole number (`0`, `1`, `2`, …), and a
node whose value is not one does not match it. There is no other comparison: no `<=`,
`>`, `<` and no range.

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
runtime dependency, and a general CSS parser accepts far more than these six forms,
all of which would have to be refused. Selectors are parsed when the table is
compiled. The compiled module holds each one both as written and parsed, so nothing
parses a selector at runtime. It also exports what the forms test, once: whether a
node meets a parsed selector (`meetsSelector`), and whether two selectors exclude each
other ("How rows combine on one node"; `excludeEachOther`). Every converter that reads
a table, and the guard, use these two, so a node is tested the same way everywhere.

### How rows combine on one node

A converter that reads a table finds, for each node, every row the node meets: a row
whose `from` matches the node, and, for a row with a `variant`, whose case holds. The
case is decided in the converter's code, which names the row by its `id` there, and
holds no case that names no row. From the rows a node meets, it *takes* some:

- **Rank.** A row with a `variant` ranks above every row without one. Between two rows
  that both have a variant, or both have none, the one whose `from` tests more classes
  and attributes (each `.class` and each `[…]` counts one) ranks higher.
- **Adding and deciding.** A row *adds* when its `to` names the element its kind's
  main row names, with every test of a value (`[attr=value]`, `.class`) of the main
  row's `to`, and perhaps more (`section[numbered=false]` against `section`). A
  presence test (`code[language]`, `fig[width]`) is not compared: it says that the
  value is the node's, where the node has one. Every other row *decides*: it names
  another element, or another value, or `text`, or nothing (a `none` row). The main
  row decides.
- **The node takes** the deciding row of highest rank it meets, and every adding row
  it meets. A deciding row it meets but that is outranked is not taken: neither its
  element nor its report applies. So a main row is taken only when no more specific
  deciding row is met, as "The main row" says; and the `Block`, `Inline` and `Meta`
  defaults of Pandoc's tree only for a node no row of its own takes.
- **The element** is the one the deciding row it takes decides. Each adding row it
  takes adds its tests to that element when the element takes them: when it is the
  element the adding row names, or when the vocabulary gives it every attribute the
  adding row tests. A test with a value sets that value; a presence test takes the value
  from the node, as the converter reads that kind. Otherwise the adding row adds
  nothing. So a level-2 heading that becomes a `<sub-section>` takes `numbered=false`,
  since the vocabulary gives `sub-section` the flag; a heading that becomes a paragraph
  takes none, since `p` has no such attribute. A node's id is the id of the element it
  becomes, whatever row decides, when the vocabulary gives that element an id: a
  paragraph that keeps one is the `<p>` tag. The id of a node that becomes `text` is
  lost, and its row says so.
- **Every `degrades` and `none` row the node takes is reported**, by its `report`.
- **A tie fails when the converter loads the table.** Two deciding rows decide
  differently when they decide another element, another value, `text` or nothing, or
  give another disposition. Two deciding rows of one kind with the same rank that decide
  differently, or two adding rows that set one attribute to different values, are
  refused, naming both rows, unless their `from` selectors exclude each other: both test
  one attribute with `=` for different values (`Header[level=2]`, `Header[level=3]`), or
  one tests it with `>=` and the other with `=` for a value that is not a whole number of
  at least that one (`Header[level>=4]`, `Header[level=3]`). A `>=` test does not exclude
  an `=` test at or above its number (`Header[level=5]`), nor another `>=` test. A
  case cannot be shown to exclude another, so two variants of one kind that decide
  differently must have `from` selectors that exclude each other, whatever their ranks.
  Classes never exclude each other: a node can carry both. So which row a node takes
  never depends on the order of the rows.
- **What a row takes in.** The element a row decides is built from some of what its
  node holds, and holds the rest as its children. What it is built from takes no row of
  its own, and what it loses there is the row's: a figure's image and caption, a
  table's cells, a citation's items, the content of a `none` row's node, an image a
  link holds when the link takes `link-image`. What it holds as children (a paragraph's
  inlines, a section's title, a list item's blocks) takes rows of its own. A node that
  takes a row to `text` makes no element: its content stands in its place, and it wraps
  nothing. A row whose case is that its node stands alone in a paragraph or a tight block
  (`math-display-alone`, `image-alone`) takes in that paragraph, which takes no row, and
  the node stands in its place; "alone" is read on the paragraph as its nodes stand once
  mapped, so a span round the node does not count. A paragraph that would hold nothing
  is not made, as the parser makes none. Which parts of a kind a builder takes in is
  stated once, beside the builder, in the converter.

So the order is computed from the rows alone. A level-2 heading written
`## Methods {.unnumbered key="value"}` meets four rows of the table of Pandoc's tree:
`header` (the main row; it decides `section`), `header-2` (it decides `sub-section`,
and ranks higher), `header-unnumbered` (it adds `numbered=false`) and
`header-attributes` (a variant whose `to` is the main row's: it adds nothing, and it
degrades). It takes the last three. The heading becomes a `<sub-section>` with
`numbered=false`, and the lost attribute is reported once; `header`, outranked, is
neither applied nor reported.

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

### The table of Pandoc's tree

`pandoc.yaml` has an import list only. Its rows are keyed by the kinds of node Pandoc
returns (`Header`, `Cite`, `RawBlock`, …) and by the entries of the document's
metadata (`Meta[key=…]`), and they hold for every format Pandoc reads. It declares no
choices: a choice is a format's, in its own table.

- **Every kind has a row, or falls to its family's.** `Block` and `Inline` name
  Pandoc's two families of node. The row keyed by one of them is the default for a
  node of that family whose kind has no row of its own: such a kind appears only when
  Pandoc is newer than the table. An entry of the metadata with no row of its own falls
  to the main `Meta` row.
- **Pandoc's text has no row.** `Str`, `Space` and `SoftBreak` are the words, as
  character data is in XML; the importer makes them text, one node for each run of
  text, as the parser does. They are named, with that reason, on a list in the guard,
  which only shrinks.
- **A node a `none` row takes leaves a marker** where it stood, in the reading flow
  ("Import loss accounting"), and nothing of what it holds. One kind holds nothing to
  mark: a line break (`LineBreak`, the row `line-break`) leaves the space between its two
  lines, as a `SoftBreak` is a space. An entry of the metadata stands outside the
  reading flow, so a `none` row of the metadata leaves no marker.
- **An example is written in Pandoc's Markdown,** and read by Pandoc's Markdown reader
  (`-f markdown`, the reader `enscribe import` uses for `.md`). The frame says which
  reader reads it: `html` is read by Pandoc's HTML reader, for a shape Markdown cannot
  make (a table's foot rows, a figure of several images); `tree` is Pandoc's tree
  itself, as JSON, read as it stands, for the two family rows, whose kinds no reader
  makes, and for a shape only a reader of another format makes (a short caption, which
  Pandoc's LaTeX reader gives); every other frame is read as Markdown. A `tree` frame is valid JSON with its
  example empty, so a `tree` example is a whole list of blocks.
- **Pandoc makes each example's tree once,** through the one call to Pandoc, and the
  tree is stored beside the guard (`packages/cli/test/interchange-pandoc-trees.json`)
  with the Pandoc that made it, the reader, and the hash of the framed example: the
  read-back guard's stored trees, keyed by row. `make-pandoc-trees.mjs` makes and
  remakes them, so the guard runs with no Pandoc. When the trees are made again with a
  newer Pandoc, a changed tree shows in the stored file; a row whose example no longer
  holds its `from`, or whose output changed, fails its check; and a kind no row names
  fails the completeness check (below).
- **The importer's cases are held to the rows.** Each row with a `variant` has one case
  in the importer's code, named by the row's `id`, and each case names such a row; the
  importer refuses to load otherwise. A main row's example meets no variant row of its
  kind, so every case has an example on which it does not hold.

### The checks, when the tables are compiled

The generator refuses to write the module, naming the file and the row, when:

1. a top-level key or a row field is not one of those above, a value is not one of
   its listed values, a selector is not made of the six forms (a `>=` test whose value
   is not a whole number is not), or a choice's option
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
in its frame, through `export-jats` or `import-jats`. A row of Pandoc's tree is run
from its stored tree, which takes the place of the call to Pandoc: through the
importer, and the one function that writes an imported tree as source (what `import
--emd` writes); the guard reads that source back as the JATS rows' output is read. A
table whose format has no converter in the guard fails the guard, because its rows
would be rows nothing runs. It fails, naming the row, when:

- the example, in its frame, does not hold the construct `from` names: for an export
  row, in the canonical tree it reads as, or, for an element the pipeline makes
  (`article-title`, `note-list`), in the eHTML it renders to; for an import row, in
  its XML, or in its stored tree for a row of Pandoc's tree. For a row of Pandoc's tree,
  a node holds it when the importer says the node takes the row (the importer reports
  the rows each node it maps takes, its cases decided) and the node's view meets the
  row's `from`. The frame counts, because some rows are about a construct of the frame
  itself (the title of an article);
- on a main row of Pandoc's tree: its example meets a row with a case of its kind, so
  no example shows that case not holding;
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
- on an export row whose `from` tests an attribute or a class and whose round trip
  maps: an attribute or class that does not come back is not named in the row's
  `note`. This is checked only where the round trip is not a registered failure,
  because otherwise nothing came back to look at;
- on a row that names a choice: the default's `writes` is not in the output (more
  often than in the bare frame's, or at all where the bare frame holds the
  construct), or another option's is; and a declared choice that no row brings to
  this check fails, because nothing would hold its default;
- on an export row: the output is not valid against the format's schema (below);
- on a row of a table whose converter prints from the table (the Pandoc importer):
  the run reports something for a node that takes only `maps` rows; or a `degrades`
  or `none` row's `message` is not reported as its `report` says: once for each node
  of the example that takes the row (`each`), or once in the run (`summary`). What the
  run puts on the imported document's file as it writes it (the serializer's account)
  counts as reported. The bare frame's own reports are set aside first. This is the
  `report` check.

Two checks of the Pandoc importer stand apart from the rows. The importer must refuse
a table with a tie, a row with a case it has no case for, or a case that names no row
("How rows combine on one node"), each shown it by a table changed to something false.
And the spec's worked example of how rows combine, run through the importer, must take
the rows the spec says it takes, become the element it says, and report what it says.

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
for a `none` row or round trip. On a row of Pandoc's tree whose target holds no words
at all in the canonical tree (a citation, whose words the pipeline prints from the
library with its items' prefixes and locators), the rule's first half is read in the
render. A citation's own words are its items' prefixes and suffixes, not its keys.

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
included, so an output that is not valid is a converter's failure. The same check
(`packages/cli/test/xmllint.js`) parses the file a second time without the DTD, as a
reader that does not load it does, so an output must also be namespace-well-formed
on its own: the DTD supplies `xmlns:xlink` as a fixed attribute, which hides a prefix
the file uses and does not declare (#496 GAP-J2).

**The importer's own lists.** Until the JATS importer reads its table (#513), it
names elements in three lists of its own: the metadata it handles (`HANDLED_META`),
the back matter it handles (`HANDLED_BACK`) and the metadata it drops
(`DROPPED_METADATA`). The importer exports them, and the guard holds them to the
import rows: each name is the element of an import row's `from`, or is on a list in
the guard of names with no row of their own, which only shrinks. The lists, and this
check, go with #513.

**Pandoc's kinds and the stored trees.** For the table of Pandoc's tree, the guard
also fails when:

- a kind of node has no row of its own and is not on the list of Pandoc's text
  (`Str`, `Space`, `SoftBreak`; the list only shrinks): every kind the importer's
  schema of Pandoc's tree names, and every kind found in any stored tree (the read-back
  corpus's, and the rows' own). A kind found in a stored tree that the schema does not
  name also fails, since the importer would not read what it holds. The stored trees
  are Pandoc's own output, so a kind a newer Pandoc adds shows as soon as a tree that
  holds it is made;
- a row framed for a reader has no stored tree, or its stored tree was made from
  another framed example (its hash differs), or a stored tree names no row; and,
  when this machine has the Pandoc that made the trees, that Pandoc gives another
  tree now. With another Pandoc, or none, one line says the trees were not compared.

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
The JATS converters do not print from the table yet, so the guard does not compare
their `message` and `report` with what they print. It does when the JATS exporter
prints from the table (#496) and the JATS importer does (#513). The Pandoc importer
prints from the table, and the guard holds both (the `report` check). Whether a construct maps or degrades on export, where its round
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
- the second half of the word rule where the target exists only in a render;
- a value no selector reads on the Enscribe side: a code block's language, which is a
  format word, not an attribute of `code-block`.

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
resolves), with the file name it was given. Pandoc's words name files by the paths
Pandoc opened: a reader by that path, which can climb through the home folder, or by a
path in its data folder, and a file the reader loads by its path from the input's
folder. They reach the run's report, and a written page, as Pandoc wrote them; keeping a
path the author did not put in the document off a written page is the page boundary's
rule, for every message whoever produced it (#574), not the call's. One not found there is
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
- **`<html-passthrough>` (#37)** — not used on import: a raw node Pandoc hands over
  leaves a visible marker and a warning (IX-Q1, ruled on #187), unless the table of
  Pandoc's tree gives it a form (an HTML comment; a LaTeX math environment).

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
- `packages/ehtml/interchange/jats.yaml` — the JATS disposition table: what each
  construct becomes in JATS and back.
- Pandoc AST documentation (the `Pandoc` / `Block` / `Inline` types).
