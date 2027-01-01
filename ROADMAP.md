# Roadmap

Where Enscribe is headed. **GitHub milestones are the source of truth** — this file
is the readable plan behind them. If the two disagree, the milestones win and this
file is what needs updating.

## How to read this

- **Releases** are what ships, in order — the *output*. Each carries a theme and
  draws its work from one or more epics.
- **Epics** are the large bodies of work — the *input*. An epic is decomposed into
  slices that land across releases; you never ship "an epic," you ship its slices.
- **Bugs** are triaged by severity, off this roadmap: serious ones get fixed
  immediately (patch releases); minor ones ride the next consolidation pass.

## The path to launch

The spine, in order — each step unblocks the next:

1. **Multi-file / master-document system** — the long pole. A real document spans
   many files; nothing downstream works without it. *Article-, book-, and website-level
   assembly all landed — cross-file numbering and cross-references resolve across files,
   cross-file citations/bibliography merge, placement markers, the book type
   (assembly + separate-pages publish + live app-shell render), and the website type
   (composition over a merged site registry, static + live; #246) all shipped, and the
   browser renders the same assembly live. The spine is complete — its live-website tails
   landed too: a book page now renders as a book (#314), `<a {slug}>` links resolve at render
   time (#318), and live/static parity is proven both ways (#320), so the live SPA composes
   exactly like the static build (the live #300 epic, #324, is done).*
2. **Dogfood** — build Enscribe's own website and book in the multi-file system.
   The centerpiece demo, not housekeeping: the tool authoring its own docs is the
   proof.
3. **Interchange import** — the on-ramp. Academics arrive with existing documents
   (Quarto, LaTeX, DOCX); import lets them start without retyping. (Export is the
   trust half — no lock-in — but *import* is what gates adoption.)
4. **Paper examples** — a handful of real papers rebuilt in Enscribe, as evidence
   it handles actual scholarship.
5. **Remaining fixes** — the known gaps that block a credible first impression.
6. **Soft launch** to friendlies → **public launch** (Show HN, r/LaTeX, academic
   Bluesky/fedi, Lobsters, and the markup-tool niche — Typst / Asciidoctor / djot
   watchers).

Everything else is roadmap, not a launch gate. Slides, full LaTeX/DOCX fidelity,
and Quarto-perfection are post-launch.

## Releases

> Reconcile the issue lists below against `gh` milestones — these mirror the
> tracker and drift if issues move.

- **v0.5.0 — HTML output.** eHTML becomes HTML-shaped; the render projection is
  the display channel. Draws from the HTML-output epic. (#147, #117)
- **JATS.** The archival/semantic export translation, hardened — export gaps,
  `enscribe fetch`, and import round-trip. (#136, #118, #142)
- **v0.6.0 — The solid basis.** Enscribe's own mistakes fixed before any new feature;
  the state of import and export made solid and said in the docs; a modest review of
  the code, and the fixes it finds; all of the work on settings (`notes/decisions.md`,
  "The order of the work"; Ariel, 24 and 31 December).
- **After v0.6.0 — An export that says what it cannot carry.** Its design waits until
  after v0.6.0 (Ariel, 31 December); until then each loss is listed on the docs page
  "What translates".
- **After v0.6.0 — A semantic divider or break (planned, #1139).** "A proper semantic
  divider or break should become part of the vocabulary with necessary options." and
  "For the short term, I think it's enough to create one or more types of semantic
  break, and leave how they are styed to CSS." (Ariel, 31 December). `<hr>` stays as it
  is until then.
- **v0.7.0 — The eHTML release.** First the eHTML library: a document written in HTML
  works as a custom element, in a browser with one script tag, and as a built file that
  needs no JavaScript. Then the shorthand on the eHTML path: a shorthand document is
  turned into eHTML and shown the same way, the editor follows, and the page's own tags
  and render mode go (`notes/specs/ehtml-spelling.md`, "While both forms make pages").
  Then the docs brought up to date and the docs site refined.
- **Advanced layout.** Multi-column, figure placement, the harder display surfaces,
  held in the "After feedback" milestone. (#34, #35, #116, #164)
- **Data model.** Config-as-data and the document data block, settled and built.
  (#102, #134, #166, #168)
- **Interchange.** Quarto round-trip + LaTeX/DOCX import-export. Draws from the
  Interchange epic. (#187, #188, #189)
- **Later releases (after v0.7.0).** Post-launch polish and features, held in
  their milestones — browser-bundle trim (#25), then presentations/slides (#50),
  minipage panels (#115), and the MDN-grade vocabulary reference (#122). *(Arrow
  smart-typography #139 shipped early on `main`.)*
- **An idea, not planned work: Enscribe's own kind of stylesheet.** "To fully separate
  them, enscribe would need it's own kind of stylesheet that would say where notes are
  placed, whether exhibits are boxed, etc." (Ariel, 31 December, on separating meaning
  from display.)
- **Not planned / icebox.** Out-of-scope and parked items live in the `Not Planned`
  and `future` milestones, not here.

## Epics

The bodies of work feeding the releases, with where each stands:

- **HTML output** — *in progress, mostly delegable.* Lists and figures migrated. Queue:
  frame/diagram, code, cross-references (output-neutral reconciliations); then the
  genuinely output-changing groups (theorem, math, front-matter). **Sections are
  blocked** on the #40 heading-level decision (see below).
- **Multi-file / master-document** — *the spine is complete.* Assembles
  `<section src>` children into an article and book-part `src` children into a book,
  with cross-file continuous numbering and cross-references resolved across files,
  and the same assembly rendered live in the browser (`renderMasterAsync`, #194).
  Shipped: the cross-file citation registry, master-level `<library src>`
  live-loading (#197), placement markers (toc/endnotes/bibliography), the book
  type (assembly + separate-pages publish #205 + live app-shell render #216 + book
  navigation #221), and the **website** page model (#246) — composition over a
  merged site registry, static + live (`notes/specs/website.md`). The live SPA now composes
  exactly like the static build — a book page renders as a book (#314), `<a {slug}>` links
  resolve at render time on both surfaces (#318), and parity is proven both ways with the dead
  flatten deleted (#320): the live #300 epic (#324) is complete. Next for the live website is
  the zero-build shell (#288).
- **Data model** — *needs Phase-0.* Settle the taxonomy (#166) and the meta-data
  block (#168) before the slices delegate.
- **Interchange** — *needs Phase-0.* Settle import coverage (IX-Q1) — the launch
  on-ramp — before building. Designed in `notes/specs/interchange.md`.

## Pending decisions

The forks that gate delegable work — each a call to make before its epic opens up:

- **#40 — heading-level mapping.** Gates the sections migration in HTML output
  (whether `<section-title>` → `<h2>` etc., against the Rule 3 named-depth-ladder
  decision). Currently parked in the `Not Planned` milestone (re-homed into
  render-mode lowering); unblocking sections means scheduling it, or carving the
  narrower heading-level call out of it.
- **Interchange IX-Q1 — import coverage.** Gates Quarto/LaTeX import (the on-ramp).
- **Data model #166 / #168.** Gate the Data model epic's slices.
