// Known failures of the read-back law (#187) — the import guard's registry.
//
// The guard (import-readback.test.js) holds this file to the rules in round-trip-law.js.
//
// Each entry names the classes that block that input under its command. The lists were
// measured, not guessed (#187, first slice): a class was confirmed by a minimal input that
// shows it alone, or by a scratch prototype that switched its fix on and saw the failure go.
// A class is recorded where its failure starts: a defect that an input meets only because of
// another class's output is recorded under that other class (see R7).
//
// HIDDEN CLASSES were found by switching the hiding class off in one of three prototypes, and
// an entry that lists one says which:
//   labels-out:    R10's inputs with their equation labels taken out;
//   gate-first:    R1's, with the gate run over the importer's tree before the serializer;
//   ws-collapsed:  R7's, with the XML's layout whitespace collapsed to one space.
//
// CLASSES: the roots new with this law. A root the register guard has already found keeps its
// id in register-roundtrip.known-failures.js, and the guard reads both tables, so a root is
// stated once. The R is for "read-back"; the guard checks that no id is in both tables. Each
// root says where it is: an importer, the import command, the serializer, the parser, the
// reader or the language.
export const CLASSES = {
  R1: { root: 'packages/cli/src/cli.js doImport() / doImportJats() — the --emd path of both import commands hands the importer\'s tree to writeSource() without the gate, and the serializer is written for the gate\'s output; so the source holds shapes the gate rewrites on reading (inline code in backticks, `<mermaid>`), and is not a fixed point', owner: 'pandoc-mapper (#187, slice 3), for both importers' },
  R2: { root: 'packages/cli/src/serialize-canonical.js — the importer\'s loss marker (an `__import-error` node) is written as a named tag; the parser reads no tag whose name begins with `_`, so it reads back as text, and the marker is gone with no warning', owner: '#187 (checklist item 15)' },
  R3: { root: 'packages/cli/src/pandoc-import.js convertBlock() (Para) — a paragraph that holds only display math stays a paragraph around the equation, where the parser reads a display equation on its own as a block', owner: 'pandoc-mapper (#187, slice 3)' },
  R4: { root: 'packages/cli/src/pandoc-import.js convertInline() (RawInline) — a paragraph whose only content was a dropped raw inline is left empty; the parser never makes an empty paragraph, and the serializer writes nothing for one', owner: '#187 (checklist item 5)' },
  R5: { root: 'packages/cli/src/pandoc-import.js listNode() — every list is spread: false, and Pandoc\'s tight and loose items (Plain / Para) are not read; an item with two paragraphs renders them run together, where the parser makes that list loose', owner: 'pandoc-mapper (#187, slice 3)' },
  R6: { root: 'packages/cli/src/pandoc-import.js convertInline() — one text node per Pandoc Str / Space / SoftBreak, where the parser makes one per run of text; the HTML formatter (packages/enscribe/src/interpreter/lib/format-html.js) drops a text node that is only whitespace before a display element, and keeps the same space at the end of a longer node, so the two renders differ in bytes', owner: 'pandoc-mapper (#187, slice 3; LaTeX: #188)' },
  R7: { root: 'packages/cli/src/jats-import — text keeps the XML\'s layout whitespace (a line break and the next line\'s indentation), which the parser never produces; a line break just before a tag\'s closer puts the closer at the start of a line, where the parser reads it as a block-quote marker', owner: 'jats-import-gaps (#513)' },
  R8: { root: 'packages/cli/src/jats-import frontKeywords() — the label is written `<b>Keywords: </b>`, with a space inside the tag; the parser trims a tag\'s content at its edges', owner: 'jats-import-gaps (#513)' },
  R9: { root: 'packages/enscribe/src/interpreter/lib/parse-inline.js parseInlineCellToMdast() — it runs recursive content without the flow-tag list the render pipeline passes, so a <note> read in a table cell loses the paragraph the same note keeps in prose; plain .emd shows it too', owner: 'cell-parse-steps (#531)' },
  R10: { root: 'parser — a display-math closer `$$>` that starts a line, with no `$` after it on that line, is read as a markdown `$$` fence (#187 checklist item 1)', owner: 'parser-tag-boundaries (#482)' },
  R11: { root: 'parser — a <note> that holds two paragraphs, written inside a paragraph, does not read back', owner: 'parser-tag-boundaries (#482)' },
  R13: { root: 'language — a URL in text has no source form as text: autolinking runs after escapes are read, so `https\\://…` is linked too, and `h\\ttps` prints its backslash', owner: 'autolinks (#487)' },
};

// KNOWN_FAILURES: input → command → the classes that block it.
export const KNOWN_FAILURES = {
  'packages/cli/test/fixtures/import-readback/findings/01-labelled-equation/t.qmd': { 'import --emd': ['R10'] },
  // S12: behind R1 (gate-first).
  'packages/cli/test/fixtures/import-readback/findings/02-code-cell/t.qmd': { 'import --emd': ['R1', 'S12'] },
  'packages/cli/test/fixtures/import-readback/findings/05-raw-tex-equation/t.qmd': { 'import --emd': ['R4'] },
  'packages/cli/test/fixtures/import-readback/findings/12-html-comment/t.qmd': { 'import --emd': ['R2'] },
  'packages/cli/test/fixtures/import-readback/findings/14a-escapes/t.qmd': { 'import --emd': ['S15'] },
  'packages/cli/test/fixtures/import-readback/findings/14b-hard-break/t.qmd': { 'import --emd': ['S14'] },
  'packages/cli/test/fixtures/import-readback/findings/14c-autolink/t.qmd': { 'import --emd': ['U5'] },
  'packages/cli/test/fixtures/import-readback/findings/14d-lone-emphasis/t.qmd': { 'import --emd': ['S12'] },
  // R3: behind R10 (labels-out).
  'packages/cli/test/fixtures/import-readback/quarto/p02-xrefs.qmd': { 'import --emd': ['R10', 'R3'] },
  // R3, R4, R6: behind R10 (labels-out).
  'packages/cli/test/fixtures/import-readback/quarto/p03-equations.qmd': { 'import --emd': ['R10', 'R3', 'R4', 'R6'] },
  'packages/cli/test/fixtures/import-readback/quarto/p08-footnotes.qmd': { 'import --emd': ['R11'] },
  // R3: behind R10 (labels-out).
  'packages/cli/test/fixtures/import-readback/quarto/p10-theorems.qmd': { 'import --emd': ['R10', 'R3'] },
  'packages/cli/test/fixtures/import-readback/quarto/p11-divs-spans.qmd': { 'import --emd': ['R3'] },
  // S12: behind R1 (gate-first).
  'packages/cli/test/fixtures/import-readback/quarto/p12-code.qmd': { 'import --emd': ['R1', 'S12'] },
  'packages/cli/test/fixtures/import-readback/quarto/p13-shortcodes.qmd': { 'import --emd': ['R13'] },
  'packages/cli/test/fixtures/import-readback/quarto/p14-raw.qmd': { 'import --emd': ['R2'] },
  'packages/cli/test/fixtures/import-readback/quarto/p15-markdown.qmd': { 'import --emd': ['R1', 'R5', 'R13', 'S14', 'S15', 'U2', 'U5'] },
  'packages/cli/test/fixtures/import-readback/quarto/p16-rmd.Rmd': { 'import --emd': ['R1', 'R4'] },
  'packages/cli/test/fixtures/import-readback/shapes/bare-url.qmd': { 'import --emd': ['R13'] },
  'packages/cli/test/fixtures/import-readback/shapes/display-math-alone.qmd': { 'import --emd': ['R3'] },
  'packages/cli/test/fixtures/import-readback/shapes/list-item-two-paragraphs.qmd': { 'import --emd': ['R5', 'U2'] },
  'packages/cli/test/fixtures/import-readback/shapes/list-nested.qmd': { 'import --emd': ['U2'] },
  'packages/cli/test/fixtures/import-readback/shapes/note-two-paragraphs.qmd': { 'import --emd': ['R11'] },
  'packages/cli/test/fixtures/import-readback/shapes/softbreak-display-math.qmd': { 'import --emd': ['R6'] },
  'packages/cli/test/fixtures/paper.tex': { 'import --emd': ['R6'] },
  'packages/cli/test/fixtures/article.xml': { 'import-jats --emd': ['R1', 'R7', 'R8'] },
  'packages/cli/test/fixtures/document-39-jats-minimal-article.xml': { 'import-jats --emd': ['R1'] },
  'packages/cli/test/fixtures/document-40-jats-body-content.xml': { 'import-jats --emd': ['R1'] },
  'packages/cli/test/fixtures/document-41-jats-refs-notes-tables.xml': { 'import-jats --emd': ['R1', 'R2'] },
  'packages/cli/test/fixtures/document-43-jats-bibliography-dsls.xml': { 'import-jats --emd': ['R1'] },
  'packages/cli/test/fixtures/document-45-jats-svg-figure.xml': { 'import-jats --emd': ['R1'] },
  'packages/cli/test/fixtures/document-55-table-cell-parse.xml': { 'import-jats --emd': ['R1'] },
  'packages/cli/test/fixtures/document-56-jats-cell-content.xml': { 'import-jats --emd': ['R7'] },
  'packages/cli/test/fixtures/document-57-jats-complex-table.xml': { 'import-jats --emd': ['R7', 'R9'] },
  'packages/cli/test/fixtures/document-75-number-labeled.xml': { 'import-jats --emd': ['R1'] },
  // U4: behind R7 (ws-collapsed).
  'packages/cli/test/fixtures/import-readback/jats/layout-whitespace.xml': { 'import-jats --emd': ['R7', 'U4'] },
  'packages/cli/test/fixtures/import-readback/jats/loss-marker.xml': { 'import-jats --emd': ['R2'] },
  // S15, U4: behind R7 (ws-collapsed).
  'packages/cli/test/fixtures/pnas_sample.xml': { 'import-jats --emd': ['R7', 'S15', 'U4'] },
};
