# #115 — minipage: a sealed frameable

## What it is
A LaTeX-style minipage: a block holding self-contained, recursively-processed content that returns
eHTML. Outwardly it is an ordinary **exhibit** (caption, title, numbering — on by default since #272,
its own `minipage` counter — label, xref-prefix, the `<figure>` wrapper) — so it is itself
cross-referenceable like any float. Inwardly its content is a
**sealed sub-document**: processed in its own pipeline run with its own registry.

The seal is the design. Everything Ariel wants from a minipage falls out of "process the body as its own
sealed sub-interpret" rather than inline:

- **inbound cross-references to content forbidden** — the body's ids stay in the child registry, never enter the
  parent, so an outside `<xref>` can't reach them (a normal xref-error, no blocking code);
- **private internal numbering** — the body numbers in its own context, doesn't touch document counters;
- **LaTeX-local footnotes** — `note-placement` running inside the sub-tree collects the body's notes at
  the minipage's own boundary, which is exactly the LaTeX bottom-of-minipage behavior.

The things paid for are the **read-throughs** (body → document): the parent's registry of ids is seeded into the
sub-run read-only (outbound cross-references), and — #411, following LaTeX — the parent **citation index** is seeded the
same way (cites in a minipage resolve against the document library and feed its bibliography). See "The seal policy"
below for the full three-way table.

## The model that does NOT work (and why)
An ordinary exhibit renders its body inline via `recursive-content.js` into the **main** tree (this is what
`<frame>` does). Inline means the body's sections take document numbers, its ids enter the shared
registry (referenceable from outside — the thing we forbid), and its footnotes bubble to the nearest real
section. Sealing that inline would mean hand-carving three separate exceptions (registry exclusion, private
numbering scope, a new minipage-local note scope). The sealed sub-interpret inverts all three into freebies.

## The seal policy — three-way, LaTeX-verified (#411)

The seal is **not** one uniform wall: each mechanism follows what LaTeX's minipage actually does,
verified empirically on #411 (pdflatex + bibtex, TeX Live 2023 — footnotes render at the minipage's bottom
on their own alphabetic counter; `\label`/`\ref` and `\cite` are document-global; a minipage-only
`\cite` pulls its entry into the bibliography; LaTeX has no minipage-local bibliography concept). Ariel's
decision, refined 2026-07-12:

> *"Only notes local. Both cross-refs and citations (references) follow global. No local `<data>`
> or `<library>` in a minipage."*

Refined 2026-12-11 (#530): the numbering settings are local to the minipage too. Refined 2027-01-01 (replies
39-120 and 39-121): the document's settings reach the minipage, a minipage's own numbering settings are written on its
tag, and a `<config>` in the box is shown as typed (the table's "Settings" row).

| Mechanism | Seal behavior | LaTeX fidelity |
|---|---|---|
| **Notes** (`<note>`, `<^ …>`) | **Sealed** — minipage-local counter, collected at the minipage's own bottom boundary | Exactly LaTeX (`mpfootnote`, letter marks at the minipage's bottom). Deliberate; no change ever intended |
| **Cross-references** (`<xref>`) | **Read through, outbound** — an `<xref>` in a minipage resolves against the document registry; the minipage's own ids stay private (inbound forbidden) | LaTeX is two-way; enscribe is deliberately **one-way outbound** because a minipage's numbering is private (**decided 2026-07-12, #411**). Pointing *at* a minipage is not done by targeting an id inside it; the minipage is referenced as a whole through its own outward id, `<xref @mp:…>` (the minipage's number as an exhibit) — the minipage-target escape hatch |
| **Citations** (`<cite>`) | **The document's** — a `<cite>` in a minipage resolves against the DOCUMENT's library. The minipage's run makes its markers in the minipage's own order, before the minipage's notes move, and formats none; it hands its record up with the minipage's body (`minipageCitations`), and the document formats the minipage's citations with its own, where the minipage stands (`interpreter.md`, "The citations are recorded in citing order", #763). So a cite in a minipage joins the document's first-cited `order` at the minipage's place, feeds the document References, and in a numbered style takes its work's number there. A citation in a minipage's note counts where the note is marked. A minipage's message about a citation (a key the library lacks) stays with the minipage, as its other messages do; its page warning is shown | Exactly LaTeX (`\cite` in a minipage resolves globally and its entry joins the bibliography) |
| **Settings** | **The document's, with the box's own over them** — the document's settings reach the minipage's body, as they reach every part of the document (Ariel, 2027-01-01: "B2: Yes is fine"). A minipage's numbering settings are written on its tag, `<minipage +number-figures \| …>`, and win over the document's for its contents ("B2: Let's give a minipage the option to have it's own settings. By default it carries the page's"; reply 39-121; "What a minipage takes on its tag", below). A `<config>` written in the box is shown as typed ("B1: Agree no"): a minipage excludes it, however deep (`shape-tokens.md`, "Tags a tag may never hold"). Its run warning is made in the box's own run, whose messages are the document's, as every warning made inside a box is (reply 36-30: "the box's messages are the document's"). The box's words are read in the document's strict mode, set once for the whole document (Ariel, 31 December 2026, S4). The box's counters still start at 1. A top-level minipage's own number is outside its body, so the document's `number-minipages` applies to it | LaTeX: a minipage takes the document's settings (the document's `secnumdepth` holds inside it), and its section and equation numbers continue the document's; only its footnotes are its own (measured, and `https://latexref.xyz/minipage-footnotes.html`). Enscribe keeps a box's counters its own (Ariel, 2026-12-11, #530) |
| **Libraries** (`<data>`/`<library>` in the minipage) | **Prohibited** — never loaded, with a page warning from the #410 misplacement family with a cite-count hint; one document, one library. A `<bibliography>` marker in a minipage is removed with a warning (one document, one References) | LaTeX has no minipage-local bibliography concept — one global cite-key namespace; the prohibition is the honest enscribe rendering of that fact |

### What a minipage takes on its tag

A minipage takes on its tag the settings that number what it holds, and no other: an author numbers, or stops
numbering, a box's figures, tables, equations, sections and statements, and says how deep its sections are numbered.

| On a minipage's tag | Settings |
|---|---|
| **Taken**, for the box's contents, over the document's | `number-sections`, `number-depth`, `number-figures`, `number-tables`, `number-equations`, `number-theorems`, `number-definitions`, `number-examples`, `number-boxes`, `number-minipages` (the boxes inside it) |
| **The whole document's**: said where it is written, and not used | `strict-mode` (S4) and `theme` (S5); the four settings of a whole website (`sidebar`, `repo`, `editable`, `theme-variant`); and every other: the contents list, the page's layout and navigation, the notes' place and scope, the citation style, the words of a reference, the headings' tags and links |

- The list of settings marks the ones taken (`inABox`, `lib/apparatus-allowlists.js`), and the gate reads the box's
  settings from it: a setting a minipage takes is no unknown setting of the tag.
- One written on the tag that is the whole document's is said where it stands: "`<minipage theme=tufte>`: `theme`
  holds for the whole document, and is set in its `<config>`. This one is not used." (Ariel, 31 December 2026, Q8: a
  setting that cannot apply where it is written is said.) A word the setting does not take is said as a `<config>`'s
  is, and not used.
- The box's run asks its settings through the one reader, `settingAt`, which asks, nearest first, the run's settings,
  the box's own words' (none: a `<config>` there is shown as typed), the box's settings (its tag's over its
  document's, `ENSCRIBE_BOX_SETTINGS`), then a website's. A minipage in a minipage takes its outer box's. The command
  line's settings still win over a box's, as they win over every file (`master-document.md`, "The command line's
  settings").

## The one load-bearing subtlety: a one-way registry view
The sub-run gets **read** access to the parent registry (so outbound cross-references resolve) but its own ids do
**not** merge upward (so inbound stays forbidden and numbering stays private). A read-through parent with a
private child overlay. This single seam is the whole reason one-way is strictly easier than two-way — two-way
would force merging child ids up, unique-id namespacing across minipages, and document-coordinated
numbering, eroding the very seal that makes the rest free. (LaTeX's read-through of ids **is** two-way — it
can afford to be, because its numbering is globally scoped; under enscribe's private minipage numbering, two-way
targeting would collide, so **one-way outbound is the decided rule** — #411, resolved 2026-07-12, not an open
question. An author who needs to point at material in a minipage references the **minipage as a whole** via its own
outward `<xref @mp:…>` id, not an id buried inside it — the minipage-target escape hatch, and the honest
consequence of minipage-private numbering.) The **citation index**
rides the same seam in the same direction (#411): the parent's `enscribeCitations` is seeded by reference
into the sub-run, read for resolution and by the minipage's guards. The minipage's run formats no citation: it hands its
record of them up, and the document formats them at the minipage's place, so they feed the document bibliography in
citing order (#763).

The minipage resolves its own cross-references *inside* the sub-run before splicing, so the parent's xref-resolution
treats the finished minipage as an opaque black box carrying exactly one outward-facing id.

## Ordering
1. **Main pass** structures + numbers the main tree. The minipage appears as an exhibit and gets its **own**
   outward id and number in the parent registry (so it's referenceable, and one minipage can cross-reference another).
   The main pass does **not** descend into the minipage body — see *the held body* below: the body is opaque
   at parse time, so every main-pass walk skips it for free.
2. **Deferred phase** (after the parent registry is complete): for each minipage, wherever it stands, also in what a
   node carries beside its body, as every walker reaches it (a table's cells, a part read from an attribute, a box's
   own caption written as `caption=`; `core/walkers/cell-descent.js`; #1075), run the sealed sub-interpret
   on its body with read-through access to the parent registry; it does its own structure / numbering / notes
   / xref-resolution internally; produces resolved eHTML (resolved mdast).
3. **Splice** the resolved eHTML onto the exhibit's node (a side-channel field), and the compile-time
   handler renders it inside the `<figure>` shell.
4. Parent xref-resolution runs over the main tree, seeing each minipage as a resolved black box.

Because the parent registry is complete before any minipage runs, forward and backward outbound cross-references both
work, and a minipage-in-a-minipage just recurses within the deferred phase.

## The held body — opaque at parse (as built)
The body is **held as the raw source string**, opaque at parse time, exactly the way `<math>` / `<code>` /
`<svg>` hold their foreign-language bodies: `minipage` is registered in the parser's `LANGUAGES` map, so
`getContentHandler('minipage')` is non-default and the parser sets `isOpaqueContent: true` and leaves
`node.content` a raw string (the micromark extension still balances nested `<…>` to capture the *full* body —
opacity decides only whether the body is re-parsed, not where it ends).

This is the whole "main pass does not descend" mechanism, and it is **structural, not a maintained skip-list**:
`recursive-content` skips it (so the body is never parsed into the main tree), and the `discover` / `walk-replace`
walks every main-pass plugin uses (numbering, notes, citation/asset index, structuring, cross-reference/cite resolution) all
honor the same `!isOpaqueContent` guard, so none of them can see the body. The minipage *node itself* is still a
walked tag, so it is registered and numbered (its own outward id). This is what the earlier draft of this spec
mislabeled as "the asset-load stripping precedent": stripping is a different, weaker mechanism (asset-load
physically removes `<data>` declarations); the minipage needs nothing removed because the opaque body is never in
the tree to begin with. Opacity must be set at parse — `recursive-content` hardcodes `isOpaqueContent: false` for
default-handler tags, so a later transform cannot un-leak a body it already parsed.

The sub-interpret in the deferred phase is `buildEnscribePipeline(options).runSync(parse(bodySource), childFile)`
with a **fresh** `childFile` — a fresh `file.data` mints a fresh registry via `ensureRegistry`, and *that* is the
seal. (The earlier draft's "the master already runs each child through `processSync(source, {
ENSCRIBE_LOADED_SOURCES })` with its own registry/loop-guard" was inaccurate: the master assembler stitches child
mdast into **one** tree with **one** shared registry — the opposite of a seal — and `ENSCRIBE_LOADED_SOURCES` is a
pre-fetched-content map, not a loop guard. The fresh-VFile-per-run idiom the seal actually borrows is
`live-book.js`'s incremental rebuilder; the subtree-projection idiom is `render-chapter.js`.) `runSync` (not
`processSync`) stops at resolved mdast, so no document-level asset wrappers (fonts / KaTeX / ToC) are injected
into the fragment — the parent compiler renders the spliced body once, so its assets inject once.

The deferred phase runs as a pipeline pass between **apply-numbers** (step 8 — the parent registry is complete
and numbered) and **xref-resolution** (step 9). It stamps the resolved body on `node.minipageResolved`, a
side-channel field the mdast walks do not traverse; `node.content` stays the opaque raw string, so no later parent
pass re-enters the body. The handler reads `node.minipageResolved` at toHast time and splices it as the figure
body. Because the sub-run runs the full pipeline (including this same deferred pass), a nested minipage recurses;
`recursive-content`'s `MAX_DEPTH` resets per fresh run and so does **not** bound nesting, so the deferred phase
carries its own `ENSCRIBE_MINIPAGE_DEPTH` (bound 10) — this is the "loop guard" the master role would have played.

## Outward identity (Ariel's ruling)
A numbered minipage counts in its **own "Minipage N" series** — the `minipage` registry counter, the
`number-minipages` config suppress key, the `mp` xref-prefix (`<xref @mp:x>` → "minipage N") — **not** the figure
counter. A sealed sub-document is distinct from a figure and must never consume a document figure number. Like
`<aside>`'s "Box N", the counter counts as every counted kind does: in a book numbered by chapter, within its chapter
("Minipage 2.1"; `interpreter.md`, "The chapter's number is the one its heading shows", #560). border defaults **true**; whether it is
numbered is the one rule of the counted kinds (`interpreter.md` §3.7): its switch, `number-minipages`, whether it has an id. Caption / title are **kwarg-only** (`caption=` / `title=`), not child tags —
the body is opaque, so the opaque guard of the gate's lift for exhibits leaves them as kwargs, the same as every other
opaque exhibit (`<svg>` / `<table>` / `<csv>`); a `<caption>` written inside the pipe is part of the sealed body.

## No external files
The body is sealed inline content with no outward pulls. `@src` (a body `<fig src="@id">` asset-store reference)
and `<data>` (the declaration host for embedded base64 / external image paths / external `<library>` sources) are
disallowed inside a minipage — these are the outward-pull surface, so forbidding them keeps the minipage
self-contained; a `<library>` in a minipage (in `<data>` or bare) is additionally prohibited by the #411 one-document-
one-library rule (see the seal-policy table). An `<include>` in the minipage is not followed, as in any tag
(`master-document.md`, "Where an include is followed"). A forbidden construct renders a page warning (reject, never
resolve, never a silent drop): an `@src` pull renders a `__asset-error` in place; a `<data>`/`<library>` renders
its page warning **injected into the minipage's body** — a `__library-error` from the #410 misplacement family (with the
cite-count hint) for each library, a generic `__asset-error` for other `<data>` content. The body injection is
load-bearing, not a style choice: article-structuring relocates `<data>` to a root *sibling* of the minipage's
article, and `projectMinipageBody` splices only the article's regions, so an in-place error at the `<data>`
node's position would be **discarded by the projection** (pre-#411 this silently swallowed the page warning — a fixed
bug). A plain `<fig src="path.png">` / `<fig src="http://…">` image is **allowed** — it is not an
asset-store pull (no `@`), cannot pull enscribe source, and is outside the forbid. The guard is a pipeline pass
(`enscribeMinipageGuard`) that is a no-op on every normal document and active only on a minipage sub-run (the
`ENSCRIBE_MINIPAGE_SUBRUN` flag), running before the citation/asset index passes so the pull is neutralized before
any of them would resolve it — and before library-load's misplacement classifier, whose "move it into `<data>`"
advice would mislead inside a minipage.

## Reuse map (what exists vs. what's new)
- **Exhibit shell** — reuse `lib/frameable.js` + `core/frameable-elements.js`. The minipage is a new
  exhibit (`FRAMEABLE_ELEMENTS` + `KIND_META` — kept in lockstep by the load-time guard — plus the
  `HANDLER_REGISTRY`, `NUMBERED_TAGNAMES`/`CONFIG_KEY`, and `DEFAULT_PREFIXES` entries). *(exists; extended)*
- **Opaque held body** — reuse the parser's `LANGUAGES` / `getContentHandler` opacity, the same mechanism
  `<math>` / `<code>` / `<svg>` use. *(exists)*
- **Sealed sub-interpret** — `buildEnscribePipeline().runSync(parse(source), freshFile)`; the fresh VFile is the
  seal (fresh registry). Borrows the fresh-VFile idiom from `live-book.js` and subtree-projection from
  `render-chapter.js`. *(exists; composed — NOT the master assembler, which shares one registry)*
- **Local notes** — `note-placement` running inside the sub-run collects the body's notes at the minipage's boundary
  (the sub-run produces a real `<article>` so `<article-back>` is the boundary host). *(exists; consequence)*
- **One-way read-through registry seed + the deferred phase + splice + the no-external guard + the nesting depth
  guard** — the genuinely new wiring. *(new, bounded)*

## Tests (fixtures)
`document-69-minipage` (the sealed self-contained minipage) and `document-70-minipage-outbound` (the one-way
read-through) cover, with HTML assertions + hast snapshots:
- private numbering — a `<fig>` inside the minipage is "Figure 1" in the minipage's private registry and does not
  advance the document figure counter;
- inbound cross-reference (document → an id in the body) produces a normal `??xref:…??` not-found xref-error;
- the minipage itself, as an exhibit, can be referenced, and two minipages each resolve (the "Minipage N" series
  advances);
- footnote inside the minipage renders at the minipage's bottom boundary (LaTeX);
- nested minipage — each level numbers in its own private registry;
- an `@src` / `<data>` pull inside a minipage is rejected with a page warning;
- outbound cross-reference (body → document section / float) resolves read-through, while inbound stays forbidden (the
  read-through is one-way — child ids never merge up).

## Limitations
- **DOM id namespace — body ids are scope-qualified (#267, implemented).** The seal is at the registry /
  cross-reference level; the DOM-id level is closed by `qualifyScopeIds` (lib/minipage.js), called at the sub-run
  tail (index.js's deferred phase) on the minipage's **resolved body mdast**, before the handler converts it to hast.
  Every id a minipage emits — auto `note-N` / `noteref-N`, author colon-ids — is prefixed with the minipage's
  slug, unique in its run (`minipageScopeSlug`: the minipage's own id, else its source position for a bare minipage, else `mp`
  for a bare minipage with no place in the file, as one in a cell of a data table read with `+parse-text`; #1075), and
  every reference to one inside the minipage (a resolved `<xref>`'s `targetId`, the note marker↔list `noteId` / `refId`, and an
  authored link `<a href=#id>`'s address, which is marked `placeInBox` so the link handler does not check it against
  the page's places; `spec-internal-links.md`, "A link to a place") is rewritten in lockstep, so the marker↔list, any
  `<xref>` and any link inside the minipage still resolve. **The slug keeps the letters and digits of every script** in
  the minipage's id, as they are written, and turns each run of anything else into one `-`, with none at the ends (#1053).
  These are the letters a heading's address keeps (`toc-and-numbering.md`, "A heading's address"), by one function,
  `keptLetters` (`lib/slugs.js`), which a page's name and a heading's address ask too (reply 127). Unlike the
  address, the slug keeps the id's own case and does not normalize it, because Enscribe compares ids as they are
  written: two ids that differ only in case, or only in how an accent is encoded, name two minipages. So
  `<minipage #mp:начало>` gives the slug `mp-начало`, and the minipage's first note has the id `mp-начало-note-1`. Two
  minipages whose ids differ only in letters outside a to z (`#mp:čaj` and `#mp:ćaj`) get two slugs. **No two minipages
  of one run share a slug:** two whose ids still give one, because they differ only in what is not a letter, a mark
  or a digit (`#mp:x` and `#mp-x`, `#mp:x` and `#mp:x!`, `#mp:🙂` and `#mp:🙃`), get two as well, and so do two
  bare minipages at the same line and column of two files of one book. The later minipage gets `-2` (then `-3`, …), by the
  rule of a heading's address (`uniqueId`, `lib/slugs.js`; reply 126). The slugs are given in the document's order,
  in the one run of the document, so a book cut into pages gives each minipage the slug it has in the whole book; a minipage
  nested in a minipage is given its slug in its outer minipage's run, and takes the outer prefix too.
  The pass reaches what a node carries beside its body, as the other walkers do (`core/walkers/cell-descent.js`): a
  table's cells, and the parts read from an attribute (a caption written as `caption=`), so a note, an id or a link
  written in a cell of a data table read with `+parse-text`, of a Markdown table or of an HTML table, or in such a
  part, is renamed like one in the minipage's words. A link there to a
  place of the page stays as written, as any outbound reference does. Acting on the structured mdast
  (not the serialized hast) means a `<table>`/`<csv>` colon-id is qualified on `node.id` **before** the handler
  bakes it into a raw-HTML (`type:'raw'`) string — no regex over the literal. Outbound references — targets NOT
  defined in the minipage (the document's ids the sub-run resolves read-through) — are left untouched, so the one-way
  seal holds. **Nesting composes:** the pass descends a nested minipage's `node.minipageResolved` (already qualified
  with the inner slug by that minipage's own sub-run), so inner ids also pick up the outer prefix
  (`outer-inner-fig:x`) and a repeated nested example stays unique. Narrow boundaries remain documented
  rather than guarded: (a) `<svg>`-internal ids (mermaid/abc marker/clip defs, referenced by `url(#id)` this
  does not track) live in the minipage's string content, which the pass does not descend, so they are left intact and
  two minipages holding diagrams can still share an SVG-internal id; (b) a nested minipage's prefix is made of two slugs given in two
  runs, so it can equal a slug or an id of the outer run: `<minipage #a>` holding `<minipage #b>` gives its ids
  `a-b-…`, and so does a minipage `#a-b` beside it, and an id written `#mp-x-2-note-1` meets the note of a second minipage
  `#mp-x`; (c) a live website's footer is run apart from its page, so a minipage in the footer and one in the page can
  share a slug.
- **Book-typed body (deliberate non-goal).** The body is processed as an article; a `<meta type=book>` body is
  out of scope (`projectMinipageBody` falls back to splicing the resolved root as-is).

## The gallery convergence (why this is more than #115)
A sealed minipage is the structural version of the frame/aside skip-rules we've been adding per nav builder
(4ece570 taught the website on-this-page rail to skip demo frames; the pending fork would teach `collectEntries`
the same). A demo wrapped in a sealed minipage has internals that are invisible to page nav **because they're
in a separate registry**, not because each builder learned to skip `<frame>`. So migrating the gallery/catalog
demo frames to minipages likely **retires** the skip-list approach rather than extending it.

## Open sequencing call (for Ariel)
This intersects two in-flight things; it should not silently absorb either:
1. **The pending `collectEntries` ToC-leak fork.** Two coherent paths: (a) still land the small `collectEntries`
   frame-skip now as the immediate fix, and let the minipage retire it later when demos migrate; or (b) treat
   the minipage as the real fix and skip the interim `collectEntries` change. (a) keeps the current docs work
   unblocked; (b) avoids writing a skip-rule we plan to delete. Leaning (a) — the minipage is a fresh feature,
   not something to block the docs site on.
2. **The in-flight intros slice.** The minipage is its own feature and worktree (`~/enscribe-wt/minipage`),
   landed independently; it doesn't merge into or hold up the intros slice.

**Resolution (as landed, #115).** The slice landed on the `minipage` branch through commit 4 (outbound), so
#115 is closed by the merge. Point 2 resolved as expected — minipage landed independently of the intros slice.
Point 1 (the `collectEntries` ToC-leak fork) is untouched here: it is the docs/intros slice's call, explicitly
out of scope for #115. The gallery/catalog demo migration to minipages (which would retire the per-builder
frame/aside skip-rules) remains a separate later slice.
