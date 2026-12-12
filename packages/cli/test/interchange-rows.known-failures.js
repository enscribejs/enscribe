// Known failures of the disposition tables' guard (#491) — rows the code does not yet keep.
//
// The guard (interchange-rows.test.js) holds this file to the rules in round-trip-law.js: a listed
// (row, check) that holds fails, and an unlisted one that breaks fails, so the list only shrinks.
// The tables never say whether a row is built; this file does (notes/specs/interchange.md, "The
// guard").
//
// CLASSES: the root of each kind of failure, where it is, and the issue that removes it.
export const CLASSES = {
  B1: {
    root: 'packages/ehtml/elements/bib-entry.md — the vocabulary declares a generated element `<bib-entry>` (and a plugin, enscribeBibEntryRegistration, that does not exist); nothing makes it: no tree holds a bib-entry node and the render holds no <bib-entry> (the bibliography renders each entry as <div class="csl-entry">), so the row\'s `from` is found nowhere',
    owner: 'bib-entry-not-made (#544)',
  },
};

// KNOWN_FAILURES: "<format> <list> <row id>" → check → the classes that block it.
export const KNOWN_FAILURES = {
  'jats export bib-entry': { from: ['B1'] },
};
