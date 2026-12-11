// Known failures of the register round-trip law (#477) — the guard's registry.
//
// The guard (register-roundtrip.test.js) fails when a (document, command) pair breaks the
// law and is NOT listed here, and when a listed pair starts to hold. So this file can only
// shrink: fixing a class means deleting its id from the entries below, and an entry goes
// when its last class goes.
//
// Each entry names the classes that block that pair. The lists were measured, not guessed:
// one fix switched off at a time against a prototype of all of them (the Phase 0
// investigation of #477), plus the classes whose root is outside the serializer, found by
// inspection. They are documentation: the guard itself checks only "breaks the law"
// against "is listed". A list may name a class the pair turns out not to need; it does not
// leave one out — a pair that still fails with its list emptied is one to investigate.
// Where one class hides another (U4 breaks `lower` on a page before its other classes are
// reached), the page's `lift` list shows what else it carries.
//
// CLASSES: where the root of each class lives, and who owns the fix. An owner is the name
// of a slice of work and the issue that holds it; several classes can share one.
export const CLASSES = {
  S9: { root: 'packages/cli/src/serialize-canonical.js fence() — a fixed three-backtick fence; it exists only because fenced code is not normalized at the gate', owner: 'gate-native-blocks (#480)' },
  S12: { root: 'parser — a lone inline tag on its own line is not a paragraph, while the markdown form of the same thing is', owner: 'lone-inline-tag (#483; ruling pending)' },
  S14: { root: 'language — a hard line break and an h4–h6 heading have no canonical form', owner: 'gate-rulings (#481)' },
  S15: { root: 'packages/cli/src/serialize-canonical.js escapeText() — text is not escaped for the markdown characters the parser reads', owner: 'text-escaping (#479)' },
  S17: { root: 'packages/cli/src/serialize-canonical.js — content read as tag content is put inside a markdown idiom (`**x**`, `# x`) as it stands; a parse error in it (`\\z`) is an error only in tag content, so it is gone', owner: 'text-escaping (#479)' },
  X1: { root: 'interpreter — the unknown-tag echo is rebuilt from parsed parts; the node does not carry its source', owner: 'unknown-tag-echo (#485)' },
  U1: { root: 'packages/enscribe/src/interpreter/index.js liftToCanonicalMdast() — a drifted hand copy of the render pipeline\'s opening steps', owner: 'lift-assembly (#486)' },
  U2: { root: 'gate (the markdown list path keeps remark\'s blank-line flag) and plugins/list-structuring.js (a nested list counts as a second block) — two looseness rules', owner: 'list-one-shape (#484)' },
  U3: { root: '<li> marker parsing — a soft line break after the <li> line splits the item\'s first paragraph', owner: 'list-one-shape (#484)' },
  U4: { root: 'parser — a tag at the start of a line followed by trailing whitespace is a tag error (hit by a heading sigil whose title is one lone tag: `<# <b | x> #>`)', owner: 'parser-tag-boundaries (#482)' },
  U5: { root: 'gate — the kwarg form and the child-tag form of a value are autolinked differently', owner: 'autolinks (#487)' },
  U6: { root: 'sigil syntax — `inline-code` cannot hold content that contains its closer (a backtick followed by `>`), in sigil or named form; `<code>…</code>` can', owner: 'inline-code-closer (#488)' },
  U7: { root: 'parser tag finder — an opaque sigil nested in pipe content can break the outer tag', owner: 'parser-tag-boundaries (#482)' },
  U8: { root: 'parser — an escaped | in a hash-sigil title is taken as the attribute separator (escape-rules-spec.md: escapes apply in hash-sigil content)', owner: 'parser-tag-boundaries (#482)' },
  U9: { root: 'parser / gate — a reference-style link (`[text][label]` with its definition) is kept as a markdown linkReference node, though it renders as its literal text; the serializer has no source form for that node and writes its marker', owner: 'gate-rulings (#481)' },
  U10: { root: 'language — a task-list item (`- [ ]`, `- [x]`) has no canonical form: no form of <li> carries the checkbox', owner: 'gate-rulings (#481)' },
};

// KNOWN_FAILURES: document → command → the classes that block it.
export const KNOWN_FAILURES = {
  'packages/enscribe/test/fixtures/context/ctx-article-complete.emd': { 'lift': ['U5'], 'lower': ['U5'], 'lower --markdown': ['U5'] },
  'packages/enscribe/test/fixtures/document-15-bare-headings.emd': { 'lift': ['S14'], 'lower': ['S14'], 'lower --markdown': ['S14'] },
  'packages/enscribe/test/fixtures/document-27-author-structured-interface.emd': { 'lift': ['U3'], 'lower': ['U3'] },
  'packages/enscribe/test/fixtures/document-30-csv-tsv-code-handlers.emd': { 'lift': ['S15', 'U6'], 'lower': ['S15', 'U6'], 'lower --markdown': ['S15', 'U6'] },
  'packages/enscribe/test/fixtures/document-73-code-block-indentation.emd': { 'lift': ['U6'], 'lower': ['U6'], 'lower --markdown': ['U6'] },
  'packages/enscribe/test/fixtures/sweep/swp-meta.emd': { 'lift': ['U5'], 'lower': ['U5'], 'lower --markdown': ['U5'] },
  'packages/cli/test/fixtures/register-roundtrip/error-in-idiom.emd': { 'lower --markdown': ['S17'] },
  'packages/cli/test/fixtures/register-roundtrip/fence-in-fence.emd': { 'lift': ['S9'], 'lower': ['S9'], 'lower --markdown': ['S9'] },
  'packages/cli/test/fixtures/register-roundtrip/loose-list.emd': { 'lift': ['U2'], 'lower': ['U2'], 'lower --markdown': ['U2'] },
  'packages/cli/test/fixtures/register-roundtrip/pipe-in-section-title.emd': { 'lower': ['U8'] },
  'packages/cli/test/fixtures/register-roundtrip/reference-link.emd': { 'lift': ['U9'], 'lower': ['U9'], 'lower --markdown': ['U9'] },
  'packages/cli/test/fixtures/register-roundtrip/task-list.emd': { 'lift': ['U10'], 'lower': ['U10'], 'lower --markdown': ['U10'] },
  'packages/cli/test/fixtures/register-roundtrip/unknown-tag-echo.emd': { 'lift': ['X1'], 'lower': ['X1'], 'lower --markdown': ['X1'] },
  'docs-source/authoring_guide/aside.emd': { 'lift': ['S12', 'S15'], 'lower': ['S12', 'S15', 'U4'], 'lower --markdown': ['S15', 'U4'] },
  'docs-source/authoring_guide/config-options.emd': { 'lift': ['S12'], 'lower': ['S12'] },
  'docs-source/authoring_guide/declarations-and-metadata.emd': { 'lift': ['S12', 'S15', 'U3'], 'lower': ['S12', 'S15', 'U3', 'U4'], 'lower --markdown': ['S15', 'U3', 'U4'] },
  'docs-source/authoring_guide/emphasis-and-marking.emd': { 'lift': ['S12', 'S15'], 'lower': ['S12', 'S15', 'U4'], 'lower --markdown': ['S15', 'U4'] },
  'docs-source/authoring_guide/exhibit.emd': { 'lift': ['S12', 'S15'], 'lower': ['S12', 'S15', 'U4'], 'lower --markdown': ['S15', 'U4'] },
  'docs-source/authoring_guide/formal-statements.emd': { 'lift': ['S12', 'S15'], 'lower': ['S12', 'S15', 'U4'], 'lower --markdown': ['S15', 'U4'] },
  'docs-source/authoring_guide/mathematical-typesetting.emd': { 'lift': ['S12', 'S15'], 'lower': ['S12', 'S15', 'U4'], 'lower --markdown': ['S15', 'U4'] },
  'docs-source/authoring_guide/multi-file-documents.emd': { 'lift': ['S12', 'U3'], 'lower': ['S12', 'U3'], 'lower --markdown': ['S12', 'U3'] },
  'docs-source/authoring_guide/primary-prose.emd': { 'lower': ['U4'], 'lower --markdown': ['U4'] },
  'docs-source/authoring_guide/quotation-and-sourcing.emd': { 'lift': ['S12', 'S15'], 'lower': ['S12', 'S15', 'U4'], 'lower --markdown': ['S15', 'U4'] },
  'docs-source/authoring_guide/sigil-tag-shorthand.emd': { 'lift': ['S12', 'S15', 'U7'], 'lower': ['S12', 'S15', 'U4', 'U7'], 'lower --markdown': ['S12', 'S15', 'U4', 'U7'] },
  'docs-source/authoring_guide/stores.emd': { 'lift': ['S12', 'S15'], 'lower': ['S12', 'S15', 'U4'], 'lower --markdown': ['S15', 'U4'] },
  'docs-source/authoring_guide/structural-scaffolding.emd': { 'lift': ['S12', 'S15'], 'lower': ['S12', 'S15', 'U4'], 'lower --markdown': ['S15', 'U4'] },
  'docs-source/design/index.emd': { 'lift': ['U2'], 'lower': ['U2', 'U4'], 'lower --markdown': ['U2'] },
  'docs-source/ehtml/aside.emd': { 'lift': ['S12', 'S15'], 'lower': ['S12', 'S15', 'U4'], 'lower --markdown': ['S15', 'U4'] },
  'docs-source/ehtml/declarations-and-metadata.emd': { 'lift': ['S12', 'S15', 'U3'], 'lower': ['S12', 'S15', 'U3', 'U4'], 'lower --markdown': ['S15', 'U3', 'U4'] },
  'docs-source/ehtml/emphasis-and-marking.emd': { 'lift': ['S12', 'S15'], 'lower': ['S12', 'S15', 'U4'], 'lower --markdown': ['S15', 'U4'] },
  'docs-source/ehtml/exhibit.emd': { 'lift': ['S12', 'S15'], 'lower': ['S12', 'S15', 'U4'], 'lower --markdown': ['S15', 'U4'] },
  'docs-source/ehtml/formal-statements.emd': { 'lift': ['S12', 'S15'], 'lower': ['S12', 'S15', 'U4'], 'lower --markdown': ['S15', 'U4'] },
  'docs-source/ehtml/notation.emd': { 'lift': ['S12', 'S15'], 'lower': ['S12', 'S15', 'U4'], 'lower --markdown': ['S15', 'U4'] },
  'docs-source/ehtml/primary-prose.emd': { 'lift': ['S12', 'S15'], 'lower': ['S12', 'S15', 'U4'], 'lower --markdown': ['S15', 'U4'] },
  'docs-source/ehtml/quotation-and-sourcing.emd': { 'lift': ['S12', 'S15'], 'lower': ['S12', 'S15', 'U4'], 'lower --markdown': ['S15', 'U4'] },
  'docs-source/ehtml/stores.emd': { 'lift': ['S12', 'S15'], 'lower': ['S12', 'S15', 'U4'], 'lower --markdown': ['S15', 'U4'] },
  'docs-source/ehtml/structural-scaffolding.emd': { 'lift': ['S12', 'S15'], 'lower': ['S12', 'S15', 'U4'], 'lower --markdown': ['S15', 'U4'] },
  'docs-source/enscribe_vocabulary/aside.emd': { 'lift': ['S12', 'S15'], 'lower': ['S12', 'S15', 'U4'], 'lower --markdown': ['S15', 'U4'] },
  'docs-source/enscribe_vocabulary/declarations-and-metadata.emd': { 'lift': ['S12', 'S15', 'U3'], 'lower': ['S12', 'S15', 'U3', 'U4'], 'lower --markdown': ['S15', 'U3', 'U4'] },
  'docs-source/enscribe_vocabulary/emphasis-and-marking.emd': { 'lift': ['S12', 'S15'], 'lower': ['S12', 'S15', 'U4'], 'lower --markdown': ['S15', 'U4'] },
  'docs-source/enscribe_vocabulary/exhibit.emd': { 'lift': ['S12', 'S15'], 'lower': ['S12', 'S15', 'U4'], 'lower --markdown': ['S15', 'U4'] },
  'docs-source/enscribe_vocabulary/formal-statements.emd': { 'lift': ['S12', 'S15'], 'lower': ['S12', 'S15', 'U4'], 'lower --markdown': ['S15', 'U4'] },
  'docs-source/enscribe_vocabulary/notation.emd': { 'lift': ['S12', 'S15'], 'lower': ['S12', 'S15', 'U4'], 'lower --markdown': ['S15', 'U4'] },
  'docs-source/enscribe_vocabulary/primary-prose.emd': { 'lift': ['S12', 'S15'], 'lower': ['S12', 'S15', 'U4'], 'lower --markdown': ['S15', 'U4'] },
  'docs-source/enscribe_vocabulary/quotation-and-sourcing.emd': { 'lift': ['S12', 'S15'], 'lower': ['S12', 'S15', 'U4'], 'lower --markdown': ['S15', 'U4'] },
  'docs-source/enscribe_vocabulary/stores.emd': { 'lift': ['S12', 'S15'], 'lower': ['S12', 'S15', 'U4'], 'lower --markdown': ['S15', 'U4'] },
  'docs-source/enscribe_vocabulary/structural-scaffolding.emd': { 'lift': ['S12', 'S15'], 'lower': ['S12', 'S15', 'U4'], 'lower --markdown': ['S15', 'U4'] },
  'docs-source/home/index.emd': { 'lift': ['U2'], 'lower': ['U2'], 'lower --markdown': ['U2'] },
  'docs-source/index.emd': { 'lift': ['U1'], 'lower': ['U1'], 'lower --markdown': ['U1'] },
  'docs-source/theming/index.emd': { 'lift': ['S12', 'S15'], 'lower': ['S12', 'S15'] },
};
