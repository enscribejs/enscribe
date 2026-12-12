// Known failures of the disposition tables' guard (#491) — rows the code does not yet keep.
//
// The guard (interchange-rows.test.js) holds this file to the rules in round-trip-law.js: a listed
// (row, check) that holds fails, and an unlisted one that breaks fails, so the list only shrinks.
// The tables never say whether a row is built; this file does (notes/specs/interchange.md, "The
// guard").
//
// CHECKS: the guard's checks of a row, in the order it runs them. ROUND_TRIP_CHECKS are those about
// what comes back; the others are about what the converter writes. Defined here, beside the entries
// keyed by them, so that the guard and the generated page "What translates" read one list.
export const CHECKS = ['from', 'converter', 'valid', 'to', 'choice', 'round trip', 'back'];
export const ROUND_TRIP_CHECKS = ['round trip', 'back'];

// CLASSES: the root of each kind of failure, where it is, and the issue that removes it.
export const CLASSES = {
  B1: {
    root: 'packages/ehtml/elements/bib-entry.md — the vocabulary declares a generated element `<bib-entry>` (and a plugin, enscribeBibEntryRegistration, that does not exist); nothing makes it: no tree holds a bib-entry node and the render holds no <bib-entry> (the bibliography renders each entry as <div class="csl-entry">), so the row\'s `from` is found nowhere',
    owner: 'bib-entry-not-made (#544)',
  },
  // Classes added by "what a row records" (#491, Q8): a row states what the formats allow, and what
  // today's converter does otherwise is a known failure here, under the issue that removes it.
  X1: {
    root: 'packages/cli/src/jats-export — writes output the DTD refuses, or that is not XML: a tag whose name is a sentence (<lang>, <version>); metadata out of place or missing its required children (<pub-date>, <article-id>, <kwd-group>, <license>, <subject>); `content-type` on <def-list>; a footnote group in <body>; a reference to an id nothing has',
    owner: 'jats-export-gaps (#496, items 1 to 3 of the comment of 2026-12-09)',
  },
  X2: {
    root: 'packages/cli/src/jats-export — writes a construct as something else, or leaves out a part JATS has a form for: a code block as a paragraph, an abbreviation or a term as its words, a box\'s or a table\'s caption, a header row in <tbody>, alt text, a second definition, a reference\'s `ref-type`, a corresponding author, a submission date, the formatted citation, an abstract outside <meta>, a quotation alias, a <minipage> or <frame> as other than <boxed-text>, a thematic break (JATS 1.3 has <hr>)',
    owner: 'jats-export-gaps (#496: items 4 to 7, AUD-E17, AUD-C12, GAP-J3)',
  },
  X3: {
    root: 'packages/cli/src/jats-import — `import-jats` refuses a book (BITS), so no book construct comes back',
    owner: 'import-jats: read a BITS book (#580)',
  },
  G1: {
    root: 'packages/enscribe/src/interpreter (the gate) — a Markdown fence is not made a <code-block>, nor a `>` quotation a <blockquote>, so the exporter never sees them',
    owner: 'gate-native-blocks (#480)',
  },
  M1: {
    root: 'packages/cli/src/jats-import — drops, or reads as something else, a JATS shape the vocabulary has a form for: <code>, <abbrev>, <named-content>, `corresp`, a <p> id, <alt-text>, keywords, <glossary>, <app>, a box\'s title, a group\'s type, an unnumbered item (it is numbered), an <xref> with no `ref-type` or one to a note, a second abstract, a `sec-type`, a list\'s `list-type`, a <verse-group>, a term in <named-content>, publishing metadata the vocabulary holds (<history>, <article-version>, <article-categories>, <article-id>, <permissions>, a linked <aff>); and the key of a citation comes back prefixed',
    owner: 'jats-import-gaps (#513)',
  },
  M2: {
    root: 'packages/cli/src/jats-import — a footnote in <back> that no marker points at is not imported',
    owner: '#119',
  },
};

// KNOWN_FAILURES: "<format> <list> <row id>" → check → the classes that block it.
export const KNOWN_FAILURES = {
  'jats export bib-entry': { from: ['B1'] },
  'jats export a-internal': { 'round trip': ['M1'], back: ['M1'] },
  'jats export abbr': { to: ['X2'], 'round trip': ['X2', 'M1'], back: ['X2', 'M1'] },
  'jats export abstract-body': { to: ['X2'], back: ['X2'] },
  'jats export abstract-structured': { to: ['X2'], back: ['X2'] },
  'jats export aside-caption': { 'round trip': ['X2'] },
  'jats export aside-numbered': { 'round trip': ['X2'], back: ['X2'] },
  'jats export aside-title': { 'round trip': ['M1'] },
  'jats export author-corresponding': { to: ['X2'], 'round trip': ['X2', 'M1'], back: ['X2', 'M1'] },
  'jats export blockquote-md': { to: ['G1'], 'round trip': ['G1'], back: ['G1'] },
  'jats export book': { 'round trip': ['X3'] },
  'jats export book-back': { 'round trip': ['X3'] },
  'jats export book-body': { 'round trip': ['X3'] },
  'jats export book-front': { 'round trip': ['X3'] },
  'jats export book-part': { 'round trip': ['X3'] },
  'jats export book-part-appendix': { 'round trip': ['X3'] },
  'jats export book-part-article-appendix': { 'round trip': ['X2', 'M1'], back: ['X2', 'M1'] },
  'jats export book-part-dedication': { 'round trip': ['X3'] },
  'jats export book-part-foreword': { 'round trip': ['X3'] },
  'jats export book-part-part': { 'round trip': ['X3'] },
  'jats export book-part-preface': { 'round trip': ['X3'] },
  'jats export book-part-subtitle': { 'round trip': ['X3'] },
  'jats export book-part-title': { 'round trip': ['X3'] },
  'jats export book-subtitle': { 'round trip': ['X3'] },
  'jats export book-title': { 'round trip': ['X3'] },
  'jats export cite': { 'round trip': ['X2', 'M1'] },
  'jats export cite-legacy': { 'round trip': ['X2', 'M1'] },
  'jats export cite-two-keys': { 'round trip': ['X2', 'M1'] },
  'jats export code-block': { to: ['X2'], 'round trip': ['X2', 'M1'], back: ['X2', 'M1'] },
  'jats export code-block-caption': { to: ['X2'], back: ['X2', 'M1'] },
  'jats export code-block-fence': { to: ['G1', 'X2'], 'round trip': ['G1', 'X2', 'M1'], back: ['G1', 'X2', 'M1'] },
  'jats export code-block-sigil': { to: ['X2'], 'round trip': ['X2', 'M1'], back: ['X2', 'M1'] },
  'jats export date-type': { to: ['X2'], 'round trip': ['X2', 'M1'], back: ['X2', 'M1'] },
  'jats export display-math-unnumbered': { 'round trip': ['M1'], back: ['M1'] },
  'jats export dl-two-definitions': { 'round trip': ['X2'] },
  'jats export doi': { valid: ['X1'], 'round trip': ['X1', 'M1'], back: ['X1', 'M1'] },
  'jats export endnotes': { valid: ['X1'], 'round trip': ['X1'], back: ['X1'] },
  'jats export fig-alt': { 'round trip': ['X2', 'M1'], back: ['X2', 'M1'] },
  'jats export fig-table': { 'round trip': ['M1'], back: ['M1'] },
  'jats export fig-title': { 'round trip': ['M1'] },
  'jats export fig-unnumbered': { 'round trip': ['M1'], back: ['M1'] },
  'jats export frame': { to: ['X2'], back: ['X2'] },
  'jats export frame-type-title': { to: ['X2'], back: ['X2'] },
  'jats export glossary': { valid: ['X1'], to: ['X2'], 'round trip': ['X2', 'M1'], back: ['X2', 'M1'] },
  'jats export glossary-entry': { valid: ['X1'], to: ['X2'], 'round trip': ['X2', 'M1'], back: ['X2', 'M1'] },
  'jats export keywords': { valid: ['X1'], 'round trip': ['X1', 'M1'], back: ['X1', 'M1'] },
  'jats export keywords-kwarg': { valid: ['X1'], 'round trip': ['X1', 'M1'], back: ['X1', 'M1'] },
  'jats export lang': { valid: ['X1'], to: ['X1'], 'round trip': ['X1'] },
  'jats export license': { valid: ['X1'], 'round trip': ['X1', 'M1'], back: ['X1', 'M1'] },
  'jats export minipage': { to: ['X2'], back: ['X2'] },
  'jats export minipage-figs': { to: ['X2'], back: ['X2'] },
  'jats export note-foot': { 'round trip': ['M1'] },
  'jats export p-tag': { to: ['X2'] },
  'jats export publication-date': { valid: ['X1'] },
  'jats export quote': { to: ['X2'], 'round trip': ['X2'], back: ['X2'] },
  'jats export quote-cite': { to: ['X2'], back: ['X2'] },
  'jats export ref-box': { to: ['X2'], 'round trip': ['X2'], back: ['X2'] },
  'jats export ref-code': { valid: ['X1'], 'round trip': ['X2'] },
  'jats export ref-note': { 'round trip': ['M1'], back: ['M1'] },
  'jats export ref-remark': { to: ['X2'], 'round trip': ['X2'], back: ['X2'] },
  'jats export ref-table-other-prefix': { to: ['X2'], 'round trip': ['X2'], back: ['X2'] },
  'jats export section-unnumbered': { 'round trip': ['M1'], back: ['M1'] },
  'jats export subject': { valid: ['X1'], 'round trip': ['X1', 'M1'], back: ['X1', 'M1'] },
  'jats export table': { to: ['X2'], 'round trip': ['X2', 'M1'] },
  'jats export table-csv': { 'round trip': ['M1'] },
  'jats export table-unnumbered': { 'round trip': ['M1'], back: ['M1'] },
  'jats export term': { to: ['X2'], 'round trip': ['X2', 'M1'], back: ['X2', 'M1'] },
  'jats export theorem-unnumbered': { 'round trip': ['M1'], back: ['M1'] },
  'jats export version': { valid: ['X1'], to: ['X1'], 'round trip': ['X1', 'M1'] },
  'jats import abbrev': { to: ['M1'] },
  'jats import abstract-second': { to: ['M1'] },
  'jats import aff-linked': { to: ['M1'] },
  'jats import app': { to: ['M1'] },
  'jats import article-categories': { to: ['M1'] },
  'jats import article-id': { to: ['M1'] },
  'jats import article-version': { to: ['M1'] },
  'jats import book': { converter: ['X3'] },
  'jats import code': { to: ['M1'] },
  'jats import contrib-corresp': { to: ['M1'] },
  'jats import fig': { to: ['M1'] },
  'jats import fn-unreferenced': { to: ['M2'] },
  'jats import glossary': { to: ['M1'] },
  'jats import history': { to: ['M1'] },
  'jats import kwd-group': { to: ['M1'] },
  'jats import kwd-group-two': { to: ['M1'] },
  'jats import p-id': { to: ['M1'] },
  'jats import permissions': { to: ['M1'] },
  'jats import xref': { to: ['M1'] },
  'jats import xref-app': { to: ['M1'] },
  'jats export hr': { to: ['X2'], 'round trip': ['X2', 'M1'], back: ['X2', 'M1'] },
  'jats export hr-type': { to: ['X2'], back: ['X2', 'M1'] },
  'jats export hr-md': { to: ['G1', 'X2'], 'round trip': ['G1', 'X2', 'M1'], back: ['G1', 'X2', 'M1'] },
  'jats import sec-type': { to: ['M1'] },
  'jats import list-alpha': { to: ['M1'] },
  'jats import verse-group': { to: ['M1'] },
  'jats import named-content-term': { to: ['M1'] },
};
