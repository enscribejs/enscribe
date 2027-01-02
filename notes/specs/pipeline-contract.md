# The interpreter/pipeline contract

**This document is the single source for the three list-shaped tables that the
interpreter and pipeline share: the plugin roster, the `file.data` namespace, and
the internal node types.** `notes/specs/interpreter.md` and `notes/specs/pipeline.md`
reference this document rather than restating these tables — each was previously
written in both specs and drifted in parallel (a dropped path and a dissolved
field once appeared in both copies; wired plugins were missing from one; a live
internal node type was missing from both). Keeping them in one place, each
**verified against code** (`packages/enscribe/src/interpreter/index.js` for the
roster; `packages/enscribe/src/core/file-data-keys.js` and the per-plugin sources
for the namespace; the `INTERNAL_REGISTRY` for the node types), removes that drift
surface. The interpreter and pipeline specs keep the *prose* that is each one's job
(interpreter: dispatch, handlers, schema, per-plugin algorithm detail, the
descent-order rationale and the centralized-walker design property; pipeline: the
stage/phase narrative, the ordering constraints, and the data-flow examples).

The tables' owning code is the authority; if code and this document disagree, the
code is right and this document has the bug. The roster is now **guarded**: the
root `check:roster` script (`scripts/check-pipeline-roster.mjs` — at the repo root
because the check reads both the engine source and this prose surface, which the
one-way boundary forbids engine code from doing) asserts this document's roster
table equals `index.js`'s actual `this.use(...)` registration order,
name for name — a new, removed, or reordered pass fails the suite until this table
names it (the wave-1 walk-merges slice built the guard this paragraph used to defer).
It also holds every plugin the other tables name (the `file.data` table's "Set by" /
"Read by", the internal-node table's "Produced by", and the roster's "after …" /
"before …" clauses) to the registered steps, so a merged or renamed step cannot
linger there (#567).
Its sibling, the `walk-budget` test, pins the shared-walker traversal count — see
"The walk budget" below.

---

## Plugin roster

The plugins registered on `enscribeInterpreter`, in **registration order**.
`enscribeInterpreter` registers two named stages, `enscribeReading` (steps 0a to 1.1)
and then `enscribeRendering` (steps 1.4 to 12.5) (`pipeline.md`, "Stages 1 and 2: the
reading"); each stage registers its plugins. The stages are not plugins of the roster:
the authority is the `this.use(...)` sequence of each stage in
`packages/enscribe/src/interpreter/index.js`, in the order `enscribeInterpreter`
registers the stages (`scripts/check-pipeline-roster.mjs` reads it so). Step numbers use the interpreter's
fractional convention — integers are the original steps; fractional steps mark
plugins inserted between them, so §3's step references stay stable. Phase legend:
**0** Normalize · **1** Discovery · **2** Structural · **3** Semantic · **compile**.

| Step | Plugin | Phase | Source file | Purpose | Key dependency / `file.data` output |
|------|--------|-------|-------------|---------|-------------------------------------|
| 0a | `languageParser` | parse | `src/interpreter/lib/content-model.js` | The parser's registers (`enscribeParser`, `src/parser/index.js`), stated once, handed the set of tags that sit in a line of text (#483), and used by every parser the interpreter assembles (outer, inner, recovery, lift, table cell, strict mode): `remark-math` (bare `$x$` / `$$x$$`), `remark-gfm` (bare GFM pipe tables), then `remarkEnscribe` — combined last, so its constructs are tried first (#562). Parser extensions, not enscribe transforms | after `remarkParse`; produces `inlineMath` / `math` / `table` nodes (later normalized) and `enscribeTag` nodes |
| 0b | `enscribeRunSettings` | 0 | `src/interpreter/index.js` (inline; `readRunSettings`, `src/interpreter/lib/config-helpers.js`) | The run's settings (`master-document.md`, "The command line's settings"): the pipeline's option `settings`, read once by the check a `<config>` is read by, set on each run's file, with what is wrong with them said on it (`settings:not-used`), and kept with the pipeline for a page's reading. No walk: it reads the options and writes the file's data. It begins the rendering too (1.3), since a document written in HTML runs the rendering alone; a file that has them keeps them | first of the reading; before `resolveStrictMode`, which takes the run's `strict-mode` as its option; writes `file.data.enscribeRunSettings` |
| 0c | `resolveStrictMode` | 0 | `src/interpreter/lib/strict-mode.js` | #36 — selects the strict-mode register; off the loosest rung, re-parses the source via the sigil / canonical processors | after `remarkEnscribe` (needs source); writes `file.data.enscribeStrictMode` |
| 0d | `remarkRecoverUnclosedTags` | 0 | `src/interpreter/plugins/recover-unclosed-tags.js` | #378, #562 always-render — splits every unclosed tag (long form, short form; at block position or inside a paragraph) into its opener, which gets a page warning, and its swallowed-to-EOF content read again as flow, placed in the document (repairs the finder's consume-to-EOF) | after `resolveStrictMode`; re-parses swallowed spans via the recovery processors |
| 1 | `remarkRecursiveContent` | 0 | `src/parser/recursive-content.js` | A tag's words written in the file are read by the one reading (`remarkEnscribe`; `recursive-content-spec.md`, "A tag's words are read once"): on such a tag it applies the paragraph rule; it reads what is still a string (a setting that is content, a body's leading child, a program's string) via the inner processor (skips opaque content) | after `remarkEnscribe` (a tag's words read, or a string); sets `node.content` to `Node[]` |
| 1.1 | `enscribeMarkdownCells` (anon inline fn) | 0 | `src/interpreter/index.js` (inline; `src/interpreter/lib/markdown-cells.js`) | #1077, #898 — reads each Markdown table cell's words, kept by the parse, with the one cell reader, in place of what the Markdown library read of them | after `remarkRecursiveContent` (the cells' words are read as every tag's are); before the gate, which then sees a cell as it sees a paragraph |
| 1.3 | `enscribeRunSettings` | 0 | `src/interpreter/index.js` | The same step as 0b, first of the rendering: a run that had the reading has its settings already and keeps them; a document written in HTML, whose run has the rendering alone, gets them here | first of the rendering; before config discovery and every reader of a setting |
| 1.4 | `enscribeDocTypeResolve` | 0 | `src/interpreter/plugins/doc-type.js` | #200 — resolves the document class and stamps `<meta type>` so structural plugins can branch on it | after `remarkRecursiveContent`; writes `file.data.enscribeDocType` |
| 1.42 | `enscribeIncludesNotFollowed` | 0 | `src/interpreter/index.js` (inline; the walk is `markIncludesNotFollowed`, `src/master-document/assemble.js`) | #627 — where an include is followed (`master-document.md`, "Where an include is followed"): assembly followed each include and each structural `src` entry among the blocks at the top of its file (`blocksAtTheTop`), before the run; this gives every other one the include's page warning (`__include-error`), with one sentence, said once at the entry; a structural entry keeps its element, its `src` taken off, and the page warning follows it, made by the splice's own functions (`entryElement`, `entryBox`), so the two cannot differ. A walk of its own, through the shared `walkNormalize` (the walk budget counts it): it puts two nodes in the place of one, which `discover` cannot do, and the gate's rule walk, which can, runs in `enscribe lift` too, which writes the tree back as the author's source | after `enscribeDocTypeResolve`; before `enscribeSiteMenuText` (an include written in a website's menu text gets its page warning where it stands, inside the menu, and the page warning goes to its page with the text), `enscribeNormalizeToCanonical` and the structuring, so the blocks at the top are still the root's, and a chapter or section written closed has not given up its text yet; in a minipage's run (`file.data.enscribeMinipageSubrun`) nothing is at the top |
| 1.45 | `enscribeSiteMenuText` | 0 | `src/interpreter/plugins/website-structuring.js` | #1104 — when a website's main file is read for its menu (`file.data.enscribeSiteMenu`, a site's build and the live site), takes each item's menu text out of the tree, before the gate reads a word of it, for the menu's step to give to its page (`website.md`, "One reading of a page"); a no-op for every other run. No walk: it looks at the root's children for the `<nav>`, and at the nav's and its groups' content | after `enscribeDocTypeResolve` (reads `file.data.enscribeDocType`); before `enscribeNormalizeToCanonical` |
| 1.5 | `enscribeNormalizeToCanonical` | 0 | `src/interpreter/plugins/normalize-to-canonical.js` | The single normalization gate: coerces every authored form (delegated-parser nodes, sigils, shorthands, kwarg lifts, markdown idioms) to canonical `enscribeTag` nodes | after `remarkRecursiveContent` (both parses complete); must precede every structural plugin |
| 1.6 | `enscribeTitleBlock` | 0 | `src/interpreter/plugins/title-block.js` | Ariel, 31 December 2026 — a title is written in the document's title block and only there (`title.md`, "A title is written in one place"). Where a tag may stand is the reader's, as it reads the file (`shorthand-syntax.md`, "What each place reads"): a `<title>` outside `<meta>`, every `<article>`, `<book>` and region an author writes (`source_position: none`), a second title in a `<meta>` in either spelling (`occurs: once`, `counts_as`), so this step decides none of them (design-typed-in-the-reader-1). It reads a line of the `<meta>` that holds a title as its tags, and says a field the `<meta>` gives twice (`meta:field-twice`: the first stands). It writes the title's plain words on `file.data.enscribeTitle` ('' with none), which the tab of a page rendered alone, built or live, a one-file copy's, a website's name and a built website page's tab read after the run, and the title block's `slug`, a website page's fixed name, on `file.data.enscribeSlug` (null with none), which a website page's name reads with the title, from the page's run (`settlePageNames`). For the titles it looks at the title block's content only. Runs in `canonicalizeTree` too, so every lifted reading sees it; its title rules not in a minipage's run; a table cell's reading runs the gate alone, so a cell is no document | after `enscribeNormalizeToCanonical` (each part is a `<book-part>`); before `enscribeConfigDiscovery` and the structuring, whose title promotion reads the title block's own tags |
| 1.8 | `enscribeTextNotTaken` | 2 | `src/interpreter/plugins/text-not-taken.js` | #1135 — the text a `<config>` or a `<data>` does not take, which the reader keeps in the tag as typed (`src/parser/from-markdown.js`, `keepTextAsTyped`; `shorthand-syntax.md`, "What each place reads"), is moved to just after the tag, so the page shows it where the tag stands. It looks at the root's children only and walks no tree: such a tag stands only at the top of a file (`source_position: top`), where the reader leaves it, and a book's assembled tree is flat, so no shared walker runs and the walk budget is unchanged. Not in `canonicalizeTree`: `lift` writes the text inside the tag, as typed | after `enscribeNormalizeToCanonical`; before the structuring, which takes a `<data>` to the root and a `<config>` out of every region |
| 2 | `enscribeConfigDiscovery` | 1 | `src/interpreter/plugins/config-discovery.js` | Collects the kwargs of every `<config>` tag (deep); no tree mutation | after `enscribeNormalizeToCanonical`; writes `file.data.enscribeConfig` |
| 2.4 | `enscribeWebsiteStructuring` | 2 | `src/interpreter/plugins/website-structuring.js` | #246 — owns `<meta type=website>`: builds the nav model on `file.data` (no `<article>`/`<book>` wrapper); byte-identical no-op otherwise; first of the three structurers | after `enscribeConfigDiscovery`; gated on `enscribeDocType === 'website'`; writes `file.data.enscribeNavModel` |
| 2.5 | `enscribeBookStructuring` | 2 | `src/interpreter/plugins/book-structuring.js` | Wraps a `<meta type=book\|book-part>` document into `<book>` front/body/back; no-op otherwise; runs before article-structuring | after `enscribeConfigDiscovery`; produces book structure nodes |
| 3 | `enscribeArticleStructuring` | 2 | `src/interpreter/plugins/article-structuring.js` | Wraps the flat root into `<article>` (front / body / back); promotes `<title>`; `<data>` stays a root sibling | after `remarkRecursiveContent`; skips a book-wrapped tree; produces article structure |
| 4 | `enscribeSectionNesting` | 2 | `src/interpreter/plugins/section-nesting.js` | Converts flat `section` / `sub-section` / `sub-sub-section` runs into a nested tree; promotes pipe titles | after `enscribeArticleStructuring`; produces the nested section tree |
| 4.5 | `enscribeHeadingLevels` | 2 | `src/interpreter/plugins/heading-levels.js` | #397: stamps `computedHeadingLevel` on outline titles (gated on `<config +heading-tags>`, default on). It lowers no list: from the gate on, every list is the `<list>` tag holding `<li>` tags (`lists.md`, "One shape"; #484) | after `enscribeSectionNesting`; before the semantic plugins |
| 4.9 | `enscribeMinipageGuard` | 2 | `src/interpreter/plugins/minipage-guard.js` | #115 — on a **sealed** minipage sub-run, neutralizes a forbidden `@src` / `<data>` external pull to a visible `__asset-error`; no-op on every normal document | after `enscribeNormalizeToCanonical`; active only when `file.data.enscribeMinipageSubrun` is set; before the citation / asset index passes |
| 5 | `enscribeDataIndexes` (anon fn wrapping `buildCitationIndex` + `buildAssetIndex`) | 3 | `src/interpreter/plugins/library-load.js` + `asset-load.js` | ONE `collectDataNodes` harvest (wave-1 merge) feeds BOTH indexes: the citation index (parses BibTeX / CSL-JSON from `<library>` in `<data>`, builds a citation-js `Cite`) then the asset index (#190 — harvests embedded `<fig>` / `<dataset>` declarations into a keyed store and STRIPS each from its `<data>`, on the live harvested references, so numbering never counts a declaration). Order rule: citation before asset — both unshift visible error nodes at the same body target, so consumer order is the rendered error-block order and the `file.messages` order | after `enscribeConfigDiscovery` (reads `citation-style`) and the minipage guard (#411); writes `file.data.enscribeCitations` + `file.data.enscribeAssets` |
| 5.5 | `enscribeTableCellParse` | 3 | `src/interpreter/plugins/table-cell-parse.js` (+ `html-table-cells.js`) | ONE `table` walk, two mutually-exclusive branches (wave-1 merge): #21/#105 opt-in parse of DATA-format table cells as inline markup (`_parsedCells`), and the #108 no-format raw-HTML-grid stamp (`_htmlTable`, the JATS-import escape hatch). No-op without an opt-in or a grid | after `enscribeDataIndexes`; before notes/numbering/cross-references |
| 5.6 | `enscribeContentModel` | 2 | `src/interpreter/plugins/content-model.js` (+ `lib/content-model.js`) | #571 — a tag holding a kind its own declaration does not allow (`content.shape.contains`, the three kinds) gets one page warning (an `enscribeTagError` carrying `warnedAs`) and one run warning (`content-model:not-allowed`); what it holds still renders, except that #590's heading where no section may stand becomes an ordinary line (a paragraph keeping its id; never numbered) (`shape-tokens.md` §"What a tag may hold is checked"). One walk of its own (a deliberate new walk, counted by the walk budget as `contentModel`: §The walk budget) records, over every tag's content, every Markdown node's children (a Markdown paragraph may hold no heading) and every parsed table cell; the page warnings are given after it. Render path only | after `enscribeTableCellParse` (a data table's cells hold nodes) and so after the gate, where a list in any spelling became the one `<list>` tag holding `<li>` tags (#484); before numbering |
| 5.7 | `enscribeAssetResolution` | 3 | `src/interpreter/plugins/asset-load.js` | #190, #313 — resolves each `src="@id"` against the asset index: a `<fig>` gets its `data:` URI / external path, a `<diagram>`, `<code>` or `<code-block>` the dataset's text; unresolved → `__asset-error` and a message; walks with the shared `discover`, so a reference in a table's cell or caption is reached (#476) | after the asset index (in `enscribeDataIndexes`) and after `enscribeTableCellParse` (a data table's cells exist only once it has read them); before numbering (so a resolved asset numbers as a figure), and before `enscribeHeadingAddresses` (so the id a placed asset gives its figure is among the ids and the places that step learns; a link to it lands and is not warned of) |
| 5.8 | `enscribeHeadingAddresses` | 2 | `src/interpreter/plugins/heading-addresses.js` | #643 — the one step that makes a heading's address (`toc-and-numbering.md`, "A heading's address"): each section and book part without an id of its own gets `computedAddress`, from its title's words; each title, where `<config +heading-links>` is on (the default), the target and name of its sign; and the run's places, every id and every address by the chapter that holds it, on `file.data[ENSCRIBE_PLACES]` (`spec-internal-links.md`, "A link to a place": the link handler, a book's pages and a website's Phase 1 read them, `lib/places.js`). Computed facts that the render and the lists read; no export and no written source does. One walk of its own (counted by the walk budget as `headingAddresses`): it needs every id in the document, those in table cells included, and whether a heading stands in an exhibit or a minipage, which no walk after the cells are parsed knows. Not in a minipage's own run | after `enscribeTableCellParse` (an id in a cell counts), `enscribeContentModel` (which makes a line of a heading that may not stand where it does) and `enscribeAssetResolution` (the id a placed asset gives its figure counts); before the compiler, whose lists only read it |
| 5.9 | `enscribeCitationNotes` | 3 | `src/interpreter/plugins/cite-resolution.js` | #1079 — in a document whose citation style is a note style (`citationFormOf`, the style's category), each `<cite>` that stands in no `<note>` becomes a `<note>` holding it (`cite.md`, "A note style"): the punctuation that follows the citation moves before the note, and the space before it goes; a narrative citation keeps a `<cite>` of its name in the sentence, and the note holds the citation whole, the name included. A citation inside a note gets no note of its own (a note holds no note). One walk of its own (`walkReplace` over `cite`, `note` and `minipage`), and only in a note style: it must put new `<note>` nodes in the tree before the notes are registered and numbered, in reading order, with the author's; no walk before numbering replaces a node (the table walk and the registration walk read, the content model checks). In any other document it walks nothing. It is the page's: the JATS export builds the pipeline without it (`citationNotes: false`), so JATS keeps each citation in the text (`pipeline.md`, "The JATS branch leaves out one step"). The walk budget's probe document is in no note style, so the budget pins neither this walk nor step 10's walk into each note, which also runs only in a note style | after `enscribeDataIndexes` (the style and its form are known: `file.data.enscribeCitations`), `enscribeTableCellParse` (a citation in a cell exists), `enscribeContentModel` (which checks what the author wrote, not the notes this step makes) and `enscribeHeadingAddresses`; before `enscribeNumbering`, which registers the notes it makes |
| 7 | `enscribeNumbering` | 3 | `src/interpreter/plugins/numbering.js` (+ `notes.js`) | The merged step 6+7 (wave-1): registers `<note>` elements AND the numbered (`$$` / figure / table) + id-indexed (section / code) elements in ONE discover walk (disjoint visitor keys; both record-only; per-type registry sequences make interleaving moot). DISCOVER-BRANCH ONLY: a scoped document (`counter-reset-scope` chapter/section) keeps notes' own discover walk beside `walkWithScope`, which stamps `_scope`; both walks reach a table's cells by the shared descent (#475). `enscribeNotes` remains a standalone public plugin | writes `file.data.enscribeNotesPending` + `file.data.enscribeNumberingPending`; sets `node.registryType` |
| 8 | `enscribeApplyNumbers` (anon inline fn) | 3 | `src/interpreter/index.js` (inline) | Single numbering pass: `numberRegistry()` assigns display numbers, `fillNumbering` writes them back, `numberSections` (#57) applies hierarchical section numbers | after `enscribeNumbering`; before `enscribeXrefResolution`; sets `node.computedNumber` + id index |
| 8.5 | `enscribeMinipageDeferred` (anon inline fn) | 3 | `src/interpreter/index.js` (inline; `src/interpreter/lib/minipage.js`) | #115 — sealed sub-interpret of each minipage's held opaque body in its own pipeline run + VFile (read-through parent registry); scope-qualifies ids (#267) | after `enscribeApplyNumbers` (parent registry complete); before `enscribeXrefResolution` |
| 9 | `enscribeXrefResolution` | 3 | `src/interpreter/plugins/xref-resolution.js` | Replaces each `<xref>` with `__xref-marker` (found) or `__xref-error`; computes display text from id prefix + number; sets aside each reference that says its target's name (no words of its own, a target with no number) for `enscribeXrefNames` | after `enscribeApplyNumbers`; produces `__xref-marker` / `__xref-error`; writes `file.data.enscribeXrefNames` |
| 10 | `enscribeCiteResolution` | 3 | `src/interpreter/plugins/cite-resolution.js` | Replaces each `<cite>` with `__cite-marker` / `__cite-error`; records first-cited key order. In a note style (#1079) it walks into each note too, one walk a note, and gives each citation the number of the note it stands in, and a citation in the author's note its place in the note's words | after `enscribeDataIndexes` (`buildCitationIndex`) and, in a note style, `enscribeApplyNumbers` (it reads the notes' numbers from `file.data.enscribeNotesPending`); produces `__cite-marker` / `__cite-error`; fills `citations.order` |
| 11 | `enscribeNotePlacement` | 3 | `src/interpreter/plugins/note-placement.js` | Splices `__note-marker` in place of each `<note>`; builds `__note-list-item`s; injects `__note-list` into back-matter | after `enscribeCiteResolution` + `enscribeApplyNumbers`; produces `__note-marker` / `__note-list` / `__note-list-item` |
| 12 | `enscribeBibliography` | 3 | `src/interpreter/plugins/bibliography.js` | Renders the bibliography via citation-js; injects `__bibliography` into `<article-back>` / `<book-back>` | after `enscribeCiteResolution` (needs `citations.order`) and `enscribeNotePlacement` (a list of one place counts a note's citation where the note's mark, `__note-marker`, stands: interpreter.md §3.12, "The groups"); produces `__bibliography` |
| 12.2 | `enscribeXrefNames` | 3 | `src/interpreter/plugins/xref-resolution.js` | #1138 — each reference set aside by `enscribeXrefResolution` reads its target's name now, as the page shows it, the references and citations in it resolved and worded (`targetName`, `lib/xref-registry.js`); a name holding such a reference has it read first. Walks no tree: it reads the set-aside list, and walks each name's node for the references in it (`walkReplace`, counted by the walk budget; the budget's probe has none) | after `enscribeBibliography` (a citation's words); before `enscribeQuietSuppression` (which must see its message); reads and takes off `file.data.enscribeXrefNames` |
| 12.5 | `enscribeQuietSuppression` (anon inline fn) | 3 | `src/interpreter/index.js` (inline) | #281/#450 — a `<config +quiet />` document clears its own run warnings (`file.messages`) (emission-only; tree/HTML byte-identical). This is the TRANSFORM tail; the compiler emits more (unknown-tag/handler-error #412, sidenote block-content), so the compiler clears again at its own tail (`compileToHtml` → `suppressMessagesIfQuiet`) — the transform tail alone does NOT catch every producer | after `enscribeConfigDiscovery`; the compiler-tail clear runs after every producer |
| — | compiler (`toHast`) | compile | `src/interpreter/index.js` (custom `this.compiler`) | Converts the final mdast → hast with the custom `enscribeTag` handler | after all mdast transforms; produces the hast tree |
| — | asset injection | compile | `src/interpreter/index.js` | Prepends conditional CSS/JS (ToC, margin, strict-flag, book scripts, fonts, theme, KaTeX, hover-preview, DSL) | after the compiler; prepends CSS/JS to `hast.children` |
| — | serialization | compile | `src/interpreter/index.js` (`formatHtml` → `hast-util-to-html`) | Formats then serializes the hast tree to the HTML fragment string | after asset injection; produces the HTML string |

**Naming note.** One roster entry is registered as an *anonymous* plugin function
that wraps imported workers: `enscribeDataIndexes` wraps `buildCitationIndex`
(from `library-load.js`) and `buildAssetIndex` (from `asset-load.js`) around one
shared `collectDataNodes` harvest. Prose that says "buildCitationIndex" /
"buildAssetIndex" is naming the worker; the registered plugin is the name above.

## The walk budget — the co-travel rule

**A new check joins an existing walk; a new full traversal is a deliberate,
reviewed act.** The pass-map audit measured the cost of the opposite habit — each
new check arriving as its own full-tree walk — and the wave-1 merges reclaimed the
mechanically mergeable ones (one table walk hosting two stamps; one registration
walk hosting notes + numbering; one `<data>` harvest feeding two indexes; the
promotion of bare switch names riding the gate's rule walk; heading stamps riding the list
walk; the sidenote collect walk gated on the asset scan's `notes` flag). Before
adding a traversal, exhaust these shapes: a visitor added to an existing
`discover` Map, a branch in an existing visitor, a per-node hook in an existing
pass, a flag computed by a walk that already runs.

Two guards enforce the rule mechanically (`packages/enscribe/test/`):

- **`scripts/check-pipeline-roster.mjs`** (root `check:roster`) — this document's roster table must equal the
  actual registration order, name for name. A new pass fails the suite until the
  roster names it (and the PR diff on this spec is where the justification is
  reviewed). Every plugin the other tables name must be a registered step.
- **`walk-budget.test.js`** — the four shared walkers (`discover`, `walkReplace`,
  `walkNormalize`, `walkWithScope`) carry an inert once-per-walk tally hook; the
  test pins the exact walk count for a fixed probe document. A walk added inside
  an existing plugin fails it too — the budget moves only with a deliberate edit.

Stated limits: the budget sees only shared-walker entries — a hand-rolled
recursion is invisible to it (it is caught by the roster guard if it arrives as a
new pass, and by review under this rule if it hides inside an existing one), and
no shared hast walker exists yet, so the compile phase's walks are roster-and-
review terrain. Order-dependences the wave-1 merges surfaced and honor are
recorded in the merged rows above and at the merge sites in code: promotion
before dispatch per node (on the tag as written, its switches read by the tag the gate makes of it); citation before asset
(error-unshift and message order); stamp-descend a `<list>` before lowering it;
`injectMarginLayout` after `injectToc` (the margin marker co-marks the ToC's
layout wrapper); host-format validation stays its own walk (its messages must
trail the rule walk's, and it must visit rule-less nodes with cell descent).

---

## The `file.data` namespace

The unified `VFile` is the shared data bus between plugins. The canonical key
registry is `packages/enscribe/src/core/file-data-keys.js` (the `ENSCRIBE_*`
constants); every field below is read/written through a constant except where
noted. "Set by" / "Read by" name the plugins (see the roster for their sources).

| `file.data` field | Type | Set by | Read by |
|-------------------|------|--------|---------|
| `enscribeRunSettings` (`ENSCRIBE_RUN_SETTINGS`) | `Map<setting, value>`, the run's settings as readRunSettings read them | the pipeline's first step, from its option `settings` (the command line's `--name=value`, or a program's) | `settingAt` (`lib/config-helpers.js`), before the document's own settings and its website's (`master-document.md`, "The command line's settings") |
| `enscribeStrictMode` | `'off' \| 'sigil' \| 'canonical'` | `resolveStrictMode` (#36) | `remarkRecursiveContent`, the compiler |
| `enscribeDocType` | `'article' \| 'book' \| 'book-part' \| 'website'` | `enscribeDocTypeResolve` (#200) | `enscribeArticleStructuring`, `enscribeBookStructuring`, `enscribeWebsiteStructuring`, `enscribeNormalizeToCanonical` |
| `enscribeConfig` | `Map<string, string>` | `enscribeConfigDiscovery` | `enscribeDataIndexes` (`buildCitationIndex`), `enscribeNumbering`, `enscribeApplyNumbers`, `enscribeXrefResolution`, `enscribeNotePlacement`, `enscribeBibliography`, `enscribeTableCellParse`, the book/ToC scaffold, the compiler, the website builder |
| `enscribeNavModel` | `{ entries: [...] }` (page/group tree) | `enscribeWebsiteStructuring` (#246) | the live-website render |
| `enscribeCitations` | `{ cite, order, style, incomplete }` | `enscribeDataIndexes` (`buildCitationIndex`) | `enscribeCitationNotes`, `enscribeCiteResolution`, `enscribeBibliography` |
| `enscribeAssets` | `Map<id, { format, base64 }>` | `enscribeDataIndexes` (`buildAssetIndex`, #190) | `enscribeAssetResolution` |
| `enscribeLoadedSources` | `{ [src]: { content } \| { error } }` | the caller (browser / CLI) via `processSync` data (#133 — pre-loaded `<library src>` / `<table src>`) | `enscribeDataIndexes` (`buildCitationIndex`), `enscribeTableCellParse`, the compiler |
| `enscribeFilesRead` (`ENSCRIBE_FILES_READ`) | `Map<name, { content } \| { error, from } \| { missing: true, url } \| { document: true }>` (the last: a file assembly read) | the one reader of a library or a table's data (`readNamedFile`, `src/interpreter/lib/named-files.js`), called by `enscribeDataIndexes` (`buildCitationIndex`), `enscribeTableCellParse` and the compiler; the assembler's callers add its reads (#633) | the caller: the live page fetches what it missed, a build that moves a document copies or carries what was read (`delivery-modes.md` §What travels with a document) |
| `enscribeRegistry` | registry object | first `ensureRegistry(file)` call (read-through variants seeded for minipage / site runs) | `enscribeNumbering`, `enscribeApplyNumbers`, `enscribeMinipageDeferred`, `enscribeXrefResolution`, `harvestXrefRegistry` |
| `enscribeNotesPending` | array of `{ node, entry }` | `enscribeNumbering` (`buildNoteRegistration`, in `notes.js`) | `enscribeCiteResolution` (a note style's note numbers), `enscribeNotePlacement`, `enscribeBibliography` (which citations each note holds, and the address of its mark, `entry.refId`: a note's citation counts for a list of one place where the note's mark stands) |
| `enscribeNumberingPending` | array of `{ node, entry }` | `enscribeNumbering` | `enscribeApplyNumbers` |
| `enscribeCounterResetScope` (`ENSCRIBE_COUNTER_RESET_SCOPE`) | scope string (`'none'` default) | `enscribeNumbering` | `enscribeApplyNumbers` |
| `enscribeXrefRegistry` | `Map<anchor, { number, title, type, chapter }>` | `harvestXrefRegistry` (#204, master-document render) | a read-only product — runtime consumers read the harvester's return value |
| `enscribeNoteMarks` (`ENSCRIBE_NOTE_MARKS`) | `Map<marker id, chapter id \| null>` (`noteref-N` → the `<book-part>` that holds the marker, null on the cover) | `harvestXrefRegistry`, in the walk that gives each note's entry the same chapter (#999) | a book's pages and its live model (`prepareBook`, `buildLiveBook`): where a note's way back leads (#793) |
| `enscribeXrefNames` (`ENSCRIBE_XREF_NAMES`) | `Map<marker, { entry, targetId, node, format }>`: each reference that says its target's name | `enscribeXrefResolution` (#1138) | `enscribeXrefNames`, which takes it off |
| `enscribeMinipageSubrun` | boolean flag | the minipage deferred phase, on the child VFile (#115) | `enscribeMinipageGuard`, `enscribeIncludesNotFollowed` |
| `enscribeMinipageDepth` | number (nesting depth) | the minipage deferred phase, on the child VFile (#115) | the minipage deferred phase |
| `enscribeListedAddresses` (`ENSCRIBE_LISTED_ADDRESSES`) | `Set<address>` | a website's builder, static or live: the places the site's links name on the page (compose-site.js `linkedOn`, #915); the book scaffold adds its lists and its chapters' links, where a book is cut into pages or live and `heading-links` is off (#643) | the compiler: a heading not in it, and in no list of the page, loses its computed address |
| `enscribeLinkedPlaces` (`ENSCRIBE_LINKED_PLACES`) | `Map<page \| null, Set<address>>` | the address pass (heading-addresses.js): the places the author's links name, by the page each names (null: the run's own, `#place`; a page's name: `<a page#place>`) | the book scaffold (the run's own) and a website's first pass (compose-site.js: the page each link lands on); #915 |
| `enscribePageLinkResolver` | `(slug, { empty, place }) => { href, label, said?, kind? } \| { broken, label, said?, kind? }`: `href` a `?page=` route, `said` what the run says at the link | the website builder, static / live (#318), from the one link layer (`siteLinks`, `master-document/cross-page-links.js`) | the compiler (last hast mutation before serialization) |
| `enscribeSiteSettings` (`ENSCRIBE_SITE_SETTINGS`) | `Map<setting, value>`, the website's main file's settings as config discovery keeps them | the website builder, static and live, on each page's run in both passes (the main file's settings, as config discovery kept them); the editor on a built page and a one-file copy of a page, from the settings they carry (`siteLinks`, `master-document/cross-page-links.js`) | `settingAt` (`lib/config-helpers.js`), after the page's own settings; config discovery, which says a `sitewide` setting the page sets; `resolveAssemblyStrict`, for the site's `strict-mode` (`master-document.md`, "A website's settings reach its pages") |

Initialization semantics (per-key, not part of the set/read contract above):

- `enscribeConfig` is set to a new (possibly empty) `Map` even when the document
  has no `<config>` blocks.
- `enscribeRegistry` is created lazily on the first `ensureRegistry(file)` call —
  the note and number registration in `enscribeNumbering` is typically first.
- `enscribeCitations` is set whenever at least one `<library>` is declared inside a
  `<data>` block, whether or not it loaded (#539): unset means none is declared, so
  `cite-resolution`'s "no `<library>` in scope" is true whenever it prints. `incomplete`
  is true when a declared source, or an entry of one, was not read.

---

## Internal node types

Internal node types (`__*` tagnames) are created by structural/semantic plugins
and rendered by `INTERNAL_REGISTRY` handlers (defined in
`src/interpreter/interpret-plugin.js`). They have no vocabulary entry, cannot be
authored directly, and are dispatched **before** the vocabulary lookup.

| Internal node type | Produced by | Handler | Rendered output |
|--------------------|-------------|---------|-----------------|
| `__note-marker` | `enscribeNotePlacement` | `noteMarkerHandler` | `<sup id="noteref-N" data-note-id="ID"><a href="#ID">N</a></sup>` |
| `__note-list` | `enscribeNotePlacement` | `noteListHandler` | `<note-list class="..."><ol>...</ol></note-list>` |
| `__note-list-item` | `enscribeNotePlacement` | `noteListItemHandler` | `<li id="ID">…</li>` (inner `<sup>` number + `<a class="note-backref">↩</a>` back-reference) |
| `__xref-marker` | `enscribeXrefResolution` | `xrefMarkerHandler` | `<a href="#ID" class="xref" [data-xref-type] [data-xref-format]>TEXT</a>`; in `-link` mode `<xref [data-xref-type] [data-xref-format]>TEXT</xref>` |
| `__xref-error` | `enscribeXrefResolution` | `xrefErrorHandler` | `<a href="#ID" class="xref-error">??xref: ID??</a>` |
| `__cite-marker` | `enscribeCiteResolution` | `citeMarkerHandler` | `<cite class="cite" data-keys="..." data-refs="...">FORMATTED HTML</cite>` (`data-refs`: the entry each work goes to) |
| `__cite-error` | `enscribeCiteResolution` | `citeErrorHandler` | `<cite class="cite-error" data-keys="...">??cite: KEY??</cite>` |
| `__bibliography` | `enscribeBibliography` | `bibliographyHandler` | `<bibliography>HEADING + BIB HTML</bibliography>` |
| `__library-error` | `enscribeDataIndexes` (`buildCitationIndex`, in `library-load.js`) | `libraryErrorHandler` | `<div class="enscribe-library-error" role="alert">⚠ …</div>` (#133 — a `<library src>` that could not load) |
| `__asset-error` | `enscribeAssetResolution` (in `asset-load.js`; reused by `minipage-guard.js`) | `assetErrorHandler` | `<div class="enscribe-asset-error" role="alert" [data-ref]>⚠ …</div>` (#190 — a `<fig src="@id">` that could not be resolved) |
| `__include-error` | `enscribeIncludesNotFollowed` (an include not at the top of its file, #627), and assembly before the run (`master-document/assemble.js`: a loop of includes, a file that cannot be read) | `includeErrorHandler` | `<div class="enscribe-include-error" role="alert" [data-src]>⚠ ??…??</div>` |

**Suppressed apparatus.** Separately, `<data>` and `<library>` are **real
vocabulary tags** (they have `data.md` / `library.md` entries, category
`storage-hosts`) whose rendered body is suppressed — their content is consumed at
build time by `enscribeDataIndexes` (`buildCitationIndex`), so they render to
`null`. They are held in the `SUPPRESSED_APPARATUS` set (derived in
`lib/apparatus-allowlists.js` from the `storage-hosts` category) and suppressed in
dispatch **step 4**, *after* the vocabulary lookup confirms them — **not** in
`INTERNAL_REGISTRY`, which is reserved for plugin-created nodes with no vocabulary
entry, so each registry's name matches its contract.
