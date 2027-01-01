# Sidenotes — design (margin render mode)

## What it is

A sidenote is not new vocabulary. It is a **render mode** for the footnotes / notes enscribe already has: the note stays the same in the tree and exports to JATS exactly as it does today; only the HTML projection changes — the note's content renders **in the page margin, beside its reference**, instead of collected at the bottom of the document.

This follows the core split: semantics live in the tree (a note is a note), and "bottom vs margin" is a display choice. No new authoring construct, no new JATS, no change to how notes are written.

## Selecting it

A **document-level render option**, `note-position` — set per document via `<config note-position=…>`, or for one run on the command line (`--note-position=margin`) or by a program (`settings`), which wins (`master-document.md`, "The command line's settings"). It reuses the existing reserved `note-position` config key. Values: **`bottom`** (default — today's foot-of-document footnotes) and **`margin`**. It's a whole-document mode — every note renders in the margin, but one that says its own place (`<note position=foot>`, `position=end`), which keeps it, since a tag's own setting wins over its document's (`note.md`, "Document-level note-position") — not a per-note marking. The command line's setting comes before the note's own (`master-document.md`, "One order, the command line first"): `--note-position=margin` puts every note in the margin for that build, one that says `foot` or `end` included. Where a note stands is asked of the one reader, `settingAt`, with the note's own place (`goesToMargin`, `lib/sidenotes.js`).

## Layout and render

- The footnote **marker stays inline** in the text, unchanged — same marker, same numbering as the existing footnote system.
- The note's **content renders in a wide margin column** (body column + margin column, the Tufte-style layout), added as one layout variant (`.enscribe-layout--margin`) reusing enscribe's existing `.enscribe-layout` / `.enscribe-body` chrome.
- The note floats into the margin near its marker via CSS.
- **Implementation:** the compiler copies each note's rendered content from the bottom `<note-list>` into a `<sidenote>` after its marker (the mdast tree is untouched), and injects the sidenote CSS as a scoped `<style>` **only in margin mode**. Default (bottom) output is therefore byte-identical — the mode adds nothing unless selected.

## No note is hidden (#773)

**Every note is on the page, at every width, on paper, and on a chapter's own page.** A note may stand in two places, the margin and the list; a page hides one of them only when the other is in sight.

- **Where there is room for the margin,** an entry of the list is hidden when its own copy stands in the margin, and only then. The projection marks such an entry (class `in-margin`), since it alone knows which notes it copied: not an ordinary note beside a single margin note, and not a note whose body cannot stand in the margin. A list is hidden when nothing else is in it.
- **Where there is none** (a narrow screen, paper, Side by side in the editor) the copies are hidden and the whole list stands.
- **A page lists every note it marks,** a chapter's page and a book's cover alike. The book itself lists some of them elsewhere: a chapter's margin notes, and with `note-scope=document` or `section` others too. On the page they join the page's own list, in the order of their numbers, or make one at its end. This is display only: in the book, and so in eHTML and JATS, the notes stand where the author asked. A reference to a note leads to the chapter that marks it. So does a note's way back (↩) from a page that lists a note it does not mark, such as the book's Notes chapter (#793; `spec-internal-links.md`, "What is not a place").
- **A note that cannot stand in the margin is in the list:** one whose body holds a block (a list, a code block), and one in a table's cell, since a table is a box of its own that scrolls.

## Mobile

Below a breakpoint (where the page becomes one column, `page-columns.md`), sidenotes **fall back to the existing bottom-of-document footnote rendering** — notes return to the bottom, reusing the rendering that already exists. No new mobile UI.

## Alignment

For v1, CSS float places each note in the margin near its marker. **Precise top-alignment** (lining a note's top up exactly with its marker's line) needs JS measurement and is **deferred** — allowed under enscribe's no-no-JS stance, just not required to ship.

## Unchanged

- **Markers / numbering** — the existing footnote markers and numbering, reused as-is.
- **JATS / semantics** — a sidenote exports identically to a footnote; the margin placement is display-only and never reaches the archival channel.

## Placement — the note-list always finds a home (#406)

The default (`note-position=bottom`) collects a document's notes into one computed `<note-list>` placed in the back-matter region (`<article-back>` / `<book-back>`), or at an authored `<endnotes>` placement marker. A `<note-list>` is a render *product*, never authored (Rule 2), so it must always find a home — a note body is never dropped for want of one (always-renders). When a document has collected notes but **neither an `<article>` nor a `<book>` root** to hold a back-matter region — the three confirmed rootless shapes: a website master rendered directly, a standalone `<meta type=book-part>` chapter, and a root-level canonical `<book-part>` in an untyped document — the renderer **improvises a home at the document's end**, emitting the *same* `<note-list>` as the last element (not a parallel variant). This is not exempted by margin mode: margin notes still render a below-breakpoint fallback `<note-list>`, which lands in the improvised home too, so both the margin projection and the fallback survive.

A document (or chapter) with **no notes and no `<endnotes>`** emits no `<note-list>`: an author who wrote nothing gets nothing. An **`<endnotes>` the author wrote that has no notes to place** shows a placeholder where it stands, "No notes.", and the run says so once, at the tag's line (`endnotes:empty`) (Ariel, 31 December, Q5: "Yes, and yes to placeholdr"; reply 36-8). The `<endnotes>` becomes a `<note-list class="endnotes">` that holds the placeholder, so it never reaches output as a raw `<endnotes></endnotes>` (a placement marker must never render raw). This is what an authored `<bibliography>` that resolved no citations does ("No citations resolved.", `bibliography:empty`), and both lists ask one place what an empty list shows and what the run says: `interpreter/lib/empty-list.js` (`principles.md`, "A placement element that produces nothing"). The same holds for a chapter's own `<endnotes>` with no notes, and for a second `<endnotes>` after the first has taken the notes.

## Margin notes — `<note position=margin>` (#333)

A **margin note** is a note positioned in the margin — one note type, three positions (`foot`, `end`, `margin`), not a separate element. The former `<marginnote>` element was collapsed into `<note position=margin>` (#333); numbering is independent of position.

- **Construct.** `<note position=margin | body>` (`placement` and `side`, the older spellings of `position` and `margin`, are retired: the gate reads them as today's until 0.7.0, with a run warning, `lib/retired-spellings.js`). A margin note is a `<note>` like any other — numbered, collected, cross-referenceable.
- **Render.** Numbered and collected like any note (a `sidenote-fallback` list item is the below-breakpoint fallback), with its content **also** projected into the margin column beside its marker as a `<sidenote>` — per-note, independent of `note-position`. Above the breakpoint the margin copy floats into the gutter, and its entry in the list is hidden; below it, the copy hides and the entry shows ("No note is hidden", above). The copy holds the note's number and words: not the way back to the text that ends the list's entry, and not the space before it, so the space after the marker stays in the text ("three seasons.¹ Each count"; #790).
- **The margin copy is phrasing content — a hard requirement, not a style choice.** The `<sidenote>` is injected *inside the host paragraph* (the inline float anchors the copy at the marker's line — the Tufte pattern), and a spec-conformant HTML parser force-closes an open `<p>` on any nested block start tag (the p-in-button-scope rule), closing the `<sidenote>` with it and **ejecting the note body into the main text column**. So the projection unwraps the copied paragraph(s) to their inline children (consecutive paragraphs joined by a double `<br>`), and the number runs into the note text on one line. A note body that still carries a block element after the unwrap (a list, a code block) is **not relocated** — it stays in the bottom `<note-list>`, with a `sidenote:block-content` warning (never a silent skip, never knowingly-invalid HTML). String-level tests cannot see this failure mode — the serialized HTML looks right and only a real parse destroys it — so the guard (`sidenote-parser-safety.test.js`) asserts DOM containment after a JSDOM parse.
- **JATS.** Position drives the element: `position=margin` → `<boxed-text content-type="marginnote">` at the marker position (the number rides as a `<label>`); `end`/`foot` → `<fn>`. Both round-trip (element → position; numbering is independent). See `note.md`.

The margin column (`.enscribe-layout--margin`) is shared by the `note-position=margin` projection (every note that does not say its own place, or, given on the command line, every note) and per-note margin notes; a document establishes it whenever `applySidenotes` relocated at least one note into the column. Its CSS is injected only then, so a non-margin document is byte-identical.

**Beside a contents sidebar.** The notes stand in the page's right margin, a gap from the text, as wide as the notes, on every page: an article, a book's page, with a contents list or without (`page-columns.md`). An article's contents list stands in the margin of its `toc-location`: on the left, the page has a margin each side; on the right, it stands in the notes' margin, over the notes, which pass behind it, as a book's list does (`book-navigation.md`, "The stacking rule"). A note belongs beside the line that marks it, so the notes keep their place whatever list stands in their margin.

## Deferred

- Precise JS top-alignment of each margin note to its marker.
- A tap-to-expand inline mobile mode (instead of the bottom-footnote fallback).
- Pixel-tuning the combined ToC + margin layout (it lays out without overlap today; precise spacing is a refinement).
