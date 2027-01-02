// Tests for the generated `src/data.js` data module — the run-time
// vocabulary that ships from this package.
//
// Relocated from `enscribe/interpreter/test/schema/load-vocabulary.test.js`
// in Slice 4 of the @enscribejs/enscribe/core extraction arc, where the runtime
// `loadVocabulary` loader was replaced by a build-time generator
// (`build/generate-data-module.js`) emitting this module. The structural
// invariants the old test checked are reframed against `VOCABULARY` and
// `VOCABULARY_ERRORS`; the loader-internal `parseFrontmatter` tests are
// dropped (parseFrontmatter is now a build-time-only helper).

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { VOCABULARY, VOCABULARY_ERRORS, TRAITS } from '../src/data.js';

let pass = 0;
let fail = 0;
function check(label, cond) {
  if (cond) {
    pass++;
    console.log(`PASS: ${label}`);
  } else {
    fail++;
    console.log(`FAIL: ${label}`);
  }
}

// Entry count: 103 primary + 2 aliases ('quote', 'figure') = 105.
// Recent additions:
// - 2026-Q2: Phase 3 slice 3b — `fig.md`, `svg.md`, `frame.md` added
//   as the three settled frameable members that lacked vocab entries
//   (per Phase 3 Phase 0 findings, `cec620c`); `figure.md` deleted in
//   favor of `<figure>` as a shorthand alias declared on fig.md (the
//   Phase 3 frameable design settled `<fig>` as the canonical name
//   with `<figure>` as authoring alias). Net: 107 → 109 primary,
//   1 → 2 aliases. Total: 108 → 111 entries.
// Recent additions:
// - 2026-Q2: 5 <meta> allowlist members (doi, license, lang, version,
//   keywords) added by the apparatus-tag reconciliation follow-on.
//   Brought count from 66 → 71 primary.
// - 2026-Q2: 11 deferred-vocabulary sub-slice 1 elements added —
//   publication-date, affiliation, orcid, email, subject (metadata /
//   author sub-elements); abbr, term (inline-semantic); kbd, var,
//   samp, output (HTML-native inline). Brought count from 71 → 82.
// - 2026-Q2: <name> added by the <author> structured-interface
//   reconciliation slice (the missing entry surfaced as a finding in
//   deferred-vocab sub-slice 1). Brought count from 82 → 83 primary.
// - 2026-Q2: 7 deferred-vocabulary sub-slice 2 elements added —
//   dl, dt, dd (definition lists); glossary, glossary-entry;
//   details, summary (HTML-native disclosure). Brought count from
//   83 → 90 primary.
// - 2026-Q2: 8 deferred-vocabulary sub-slice 3 elements added — the
//   theorem family: theorem, lemma, corollary, proposition,
//   definition, example, remark, proof. All map to JATS
//   <statement content-type="X">. Brought count from 90 → 98 primary.
// - 2026-Q2: 2 entries added by Phase 2 slice 2a — csv, tsv (the
//   standalone CSV/TSV DSL handlers, parallel to <table>'s qualifying
//   form). Brought count from 98 → 100 primary.
// - 2026-Q2: 5 entries added by Phase 2 slice 2b — math (long-form
//   block math) plus the four math-environment tags matrix, cases,
//   align, eqnarray. All dispatch to handlers/math.js (extended for
//   per-tagname dispatch). Brought count from 100 → 105 primary.
// - 2026-Q2: 2 entries added by Phase 2 slice 2c — mermaid, abc
//   (external DSLs; handlers emit pass-through markup with a
//   `data-enscribe-dsl` marker for downstream tooling).
//   Brought count from 105 → 107 primary.
// - 2026-05-31: `<img>` removed (vocabulary-correction slice) — images are
//   `<fig>` / `<figure>`, and the markdown image lift was removed, so `<img>`
//   is reachable by no path. Brought count from 109 → 108 primary.
// - 2026-06-02: #22 slice 3 (member migration) — `mermaid.md` / `abc.md`
//   removed (retired to `<diagram>` gate shorthands) and `diagram.md` added
//   (the diagram host; the engine is the format-word positional). Net:
//   108 → 107 primary. Then `csv.md` / `tsv.md` removed (retired to `<table>`
//   gate shorthands → `<table csv>` / `<table tsv>`). Net: 107 → 105 primary.
// - 2026-06-08: #137 lists cleanup — `ul.md` / `ol.md` / `li.md` removed.
//   `<ul>` / `<ol>` / `<li>` are render output of the `<list>` construct, not
//   authoring vocabulary (notes/specs/lists.md); `<list>` lowers to mdast
//   list/listItem and never consults these entries. Net: 105 → 102 primary.
// - 2026-06-09: #33 part 2 — `marginnote.md` added (an unnumbered inline margin
//   aside; the first element whose authoring tagname, `marginnote`, differs from
//   its HTML element, `aside`). Net: 102 → 103 primary.
// - 2026-06-15: #190 — `endnotes.md` added (the author placement marker for the
//   collected end-notes block, parallel to <bibliography>). Net: 103 → 104 primary.
// - 2026-06-18: #246 S1 — `nav.md` / `item.md` / `nav-group.md` added (the website
//   navigation vocabulary: a <nav> of <item> pages and <nav-group> groups, consumed by
//   enscribeWebsiteStructuring into a nav model). Net: 104 → 107 primary.
// - 2026-06-19: #115 — `minipage.md` added (a sealed frameable: a box whose body is a
//   self-contained sub-document processed in its own pipeline run). Net: 107 → 108 primary.
// - 2026-06-26: #326 — `caption.md` added (the frameable caption surface, classified flow so
//   both authoring forms — the `<caption>` child tag and the legacy pipe-content-as-caption —
//   wrap a single paragraph identically through the one content-model gate). Net: 108 → 109 primary.
// - 2026-07-02: #334 — `span.md` removed (`<span>` leaves the vocabulary; an authored `<span>` now
//   echoes as escaped literal text like any unknown tag). Net: 109 → 108 primary.
// - 2026-07-02: #333 — `marginnote.md` removed (collapsed into `<note position=margin>`: one note
//   type, three positions foot/end/margin; a margin note now renders like any note). Net: 108 → 107 primary.
// - 2026-07-05: #223 — `dataset.md` added (promoted to a first-class storage element with its own
//   registry key + generated docs section; it was previously documented only inside `data.md`). Net:
//   107 → 108 primary.
// - 2026-12-11: #543 — `align.md` / `cases.md` / `matrix.md` / `eqnarray.md` removed (folded into
//   display math as its environment words; the four tags are gate shorthands → `<display-math align>`
//   and kin). Net: 107 → 103 primary. (The aliases are three: `quote`, `figure` and `math`.)
// #187 (pandoc-mapper): `<lost>`, the loss mark an import writes where it could not bring something
//   across (elements/lost.md). Net: 103 → 104 primary.
// #873 (list-entry): `<list>`, which authors write and the list step turns into Markdown's list (elements/list.md).
//   Net: 104 → 105 primary.
// #484 (lists-one-shape): `<li>`, a list's item; the gate makes every list a `<list>` holding `<li>` tags
//   (elements/li.md). Net: 105 → 106 primary.
// list-title-titled (design-list-title-2.md): `<bibliography-title>`, a titled list's title element
//   (elements/bibliography-title.md). Net: 106 → 107 primary.
check(
  `VOCABULARY has 110 entries (107 primary + the 'quote', 'figure' and 'math' aliases)`,
  Object.keys(VOCABULARY).length === 110,
);

// Build-time loader has nothing to report in normal state.
check('VOCABULARY_ERRORS is empty', VOCABULARY_ERRORS.length === 0);

// semantic_family: every element carries a semantic_family that is one of the 10
// taxonomy families (notes/taxonomies/semantic-taxonomy.md §§1-10), and all 10 are
// represented. The anti-drift lever — the semantic taxonomy made mechanically checkable
// per element, kept distinct from the processing-flavored `category`.
const SEMANTIC_FAMILIES = new Set([
  'primary-prose', 'emphasis-and-marking', 'aside', 'quotation-and-sourcing', 'exhibit',
  'formal-statements', 'notation', 'stores', 'declarations-and-metadata', 'structural-scaffolding',
]);
{
  const bad = [];
  const used = new Set();
  for (const [name, entry] of Object.entries(VOCABULARY)) {
    const fam = entry.semantic_family;
    if (typeof fam !== 'string' || !SEMANTIC_FAMILIES.has(fam)) bad.push(`${name}=${fam}`);
    else used.add(fam);
  }
  check(`every vocabulary entry has a valid semantic_family (bad: ${bad.join(', ') || 'none'})`, bad.length === 0);
  check(`all 10 semantic families are represented (have ${used.size}/10)`, used.size === 10);
}

// source_position (#483; shape-tokens.md, "Where an element sits"): where an element itself sits, beside `contains`
// (what it holds). `inline`: it sits in a line of text, so a line holding only it is a paragraph; every formatting tag
// does, so a new `inline-formatting` element cannot be added without it. `top`: it stands only at the top of a file, or
// in a tag that names it. `named`: it stands only in a tag that names it. `none`: no place reads it (Enscribe makes it:
// the documents and their regions). No other value: an element without the field stands as a block, or as a section on
// the outline ladder.
{
  const VALUES = new Set(['inline', 'top', 'named', 'none']);
  const badValue = [];
  const formattingWithout = [];
  let declared = 0;
  for (const [name, entry] of Object.entries(VOCABULARY)) {
    if ('source_position' in entry) {
      declared++;
      if (!VALUES.has(entry.source_position)) badValue.push(`${name}=${entry.source_position}`);
    }
    if (entry.category === 'inline-formatting' && entry.source_position !== 'inline') formattingWithout.push(name);
  }
  check(`source_position is declared somewhere (${declared} entries)`, declared > 0);
  check(`source_position is inline, top, named or none (bad: ${badValue.join(', ') || 'none'})`, badValue.length === 0);
  check(`every inline-formatting element declares source_position: inline (missing: ${formattingWithout.join(', ') || 'none'})`, formattingWithout.length === 0);
}

// none and written_as (shape-tokens.md, "Where an element sits"; design-typed-in-the-reader-1, accepted in reply 111 to
// session 42): the documents and their regions, which Enscribe makes, are read by no place; `written_as` is what the
// author writes instead, given on the two documents alone, each its `<meta>`'s first word.
{
  const NONE = ['article', 'article-back', 'article-body', 'article-front', 'book', 'book-back', 'book-body', 'book-front'];
  const declaring = [...new Set(Object.values(VOCABULARY))].filter((e) => e.source_position === 'none').map((e) => e._sourceFile.replace(/\.md$/, '')).sort();
  check(`source_position none is declared on the documents and their regions and on no other (got: ${declaring.join(', ') || 'none'})`, JSON.stringify(declaring) === JSON.stringify(NONE));
  const writtenAs = [...new Set(Object.values(VOCABULARY))].filter((e) => 'written_as' in e).map((e) => `${e._sourceFile.replace(/\.md$/, '')}=${e.written_as}`).sort();
  check(`written_as is <meta article> on article and <meta book> on book, and on no other entry (got: ${writtenAs.join(', ') || 'none'})`,
    JSON.stringify(writtenAs) === JSON.stringify(['article=<meta article>', 'book=<meta book>']));
  const becomesDocument = [...new Set(Object.values(VOCABULARY))].filter((e) => e.content?.becomes === 'document').map((e) => e._sourceFile);
  check(`no entry's words become a document of their own by being written as a tag (becomes: document; got: ${becomesDocument.join(', ') || 'none'})`, becomesDocument.length === 0);
}

// counts_as (shape-tokens.md, "How many a place holds"): an element counted as another in its place, whose `occurs` then
// counts both. One entry declares it: a <book-part-title> counts as a <title> (reply 111 to session 42).
{
  const declaring = [...new Set(Object.values(VOCABULARY))].filter((e) => 'counts_as' in e).map((e) => `${e._sourceFile.replace(/\.md$/, '')}=${e.counts_as}`).sort();
  check(`counts_as is title on book-part-title, and on no other entry (got: ${declaring.join(', ') || 'none'})`, JSON.stringify(declaring) === JSON.stringify(['book-part-title=title']));
  check('the element book-part-title counts as is allowed once', VOCABULARY.title?.occurs === 'once');
}

// occurs (shape-tokens.md, "How many a place holds: `occurs`"): an element that stands at most once in the place that
// holds it. One value, `once`, on the eight entries of Ariel's list (31 December 2026, 21:15, "YEs"; reply 93 to session
// 41), each placed `top` or `named`, so the place it counts in is one its entry already gives.
{
  const LIST = ['abstract', 'caption', 'config', 'meta', 'name', 'subtitle', 'summary', 'title'];
  const declaring = [...new Set(Object.values(VOCABULARY))].filter((e) => 'occurs' in e).map((e) => e._sourceFile.replace(/\.md$/, '')).sort();
  check(`occurs is declared on the eight entries of the list and on no other (got: ${declaring.join(', ') || 'none'})`, JSON.stringify(declaring) === JSON.stringify(LIST));
  const badValue = [...new Set(Object.values(VOCABULARY))].filter((e) => 'occurs' in e && e.occurs !== 'once').map((e) => e._sourceFile);
  check(`occurs is once (bad: ${badValue.join(', ') || 'none'})`, badValue.length === 0);
  const unplaced = LIST.filter((n) => !['top', 'named'].includes(VOCABULARY[n]?.source_position));
  check(`each entry with occurs is placed top or named (unplaced: ${unplaced.join(', ') || 'none'})`, unplaced.length === 0);
}

// What a holder names (shape-tokens.md, "What a holder names"): the elements a `contains` list names beside the kinds,
// a list of child elements, and the child an attribute that is content becomes (`lifts_to_child`). An element placed
// `named` stands only where a holder names it, so some holder must name it; one placed `top` stands at the top of a
// file too, and needs no holder.
{
  const TOKENS = new Set(['inline', 'block', 'section', 'opaque']);
  const named = new Set();
  for (const entry of new Set(Object.values(VOCABULARY))) {
    const shape = entry.content?.shape;
    const lists = Array.isArray(shape) ? shape : [shape ?? {}];
    for (const part of lists) {
      if (part?.element) named.add(part.element);
      for (const c of part?.contains ?? []) if (!TOKENS.has(c)) named.add(c);
    }
    for (const def of Object.values(entry.enscribe_attributes?.kwargs ?? {})) if (def?.lifts_to_child) named.add(def.lifts_to_child);
  }
  // An entry's own name is its file's (`_sourceFile`); an alias shares its target's entry.
  const orphans = Object.entries(VOCABULARY).filter(([n, e]) => e.source_position === 'named' && e._sourceFile === `${n}.md` && !named.has(n)).map(([n]) => n);
  check(`every element placed "named" is named by a holder (orphans: ${orphans.join(', ') || 'none'})`, orphans.length === 0);
}

// Words that are not read (shape-tokens.md, "Words that are not read: opaque"): `opaque` stands alone in its list,
// and the tags whose words are code, a formula, data or another language declare it.
{
  const OPAQUE = ['code', 'code-block', 'dataset', 'diagram', 'display-math', 'inline-code', 'inline-math', 'library', 'svg', 'table'];
  const mixed = Object.entries(VOCABULARY).filter(([, e]) => (e.content?.shape?.contains ?? []).includes('opaque') && e.content.shape.contains.length > 1).map(([n]) => n);
  const without = OPAQUE.filter((n) => !(VOCABULARY[n]?.content?.shape?.contains ?? []).includes('opaque'));
  check(`opaque stands alone in a contains list (mixed: ${mixed.join(', ') || 'none'})`, mixed.length === 0);
  check(`the tags whose words are not read declare contains: [opaque] (missing: ${without.join(', ') || 'none'})`, without.length === 0);
}

// excludes (shape-tokens.md, "Tags a tag may never hold: excludes"): the tags an element may not hold anywhere inside
// it. A link and a cross-reference bar each other, and a note bars a note (Ariel, 2026-12-31: "yes, bar those tags from
// nesting", "Yes to the link & xref bar"), and a minipage a <config> (1 January 2027, "B1: Agree no"); no other entry
// declares it, and each name it gives is an entry.
{
  const declaring = [...new Set(Object.values(VOCABULARY))].filter((e) => e.content && 'excludes' in e.content)
    .map((e) => `${e._sourceFile.replace(/\.md$/, '')}=${[...e.content.excludes].join('+')}`).sort();
  check(`excludes is a+xref on a and xref, note on note, config on minipage, and on no other entry (got: ${declaring.join(', ') || 'none'})`,
    JSON.stringify(declaring) === JSON.stringify(['a=a+xref', 'minipage=config', 'note=note', 'xref=a+xref']));
  const unknown = [...new Set(Object.values(VOCABULARY))].flatMap((e) => e.content?.excludes ?? []).filter((n) => !VOCABULARY[n]);
  check(`each tag an entry excludes is an entry (unknown: ${unknown.join(', ') || 'none'})`, unknown.length === 0);
}

// shows_as (#482): how an element shows, beside where it sits. One value, `block`: the element shows as a block
// wherever it stands (notes/specs/shape-tokens.md, "How an element shows"). A display equation sits in a line of text
// and shows as a block, so the entry that declares the field is display-math's.
{
  const badValue = [];
  const declaring = [];
  for (const [name, entry] of Object.entries(VOCABULARY)) {
    if (!('shows_as' in entry)) continue;
    declaring.push(name);
    if (entry.shows_as !== 'block') badValue.push(`${name}=${entry.shows_as}`);
  }
  check(`shows_as is declared by display-math (declaring: ${declaring.join(', ') || 'none'})`, declaring.includes('display-math'));
  check(`shows_as has the one value "block" (bad: ${badValue.join(', ') || 'none'})`, badValue.length === 0);
}

// html_name: the name an author writes the tag with in HTML (notes/specs/ehtml-spelling.md, "Names").
// Rule 3: a tag Enscribe acts on is written `emd-` followed by its own name in the vocabulary; a tag
// that is plain HTML is written with HTML's own name, which has no hyphen. Every entry an author writes
// carries a name. An entry Enscribe builds (`authoring: generated`) carries one only when an author
// may place it (the two list tags, `endnotes` and `bibliography`); one an author never writes
// (`authoring: output-only`) carries none. No two entries share a name. That a name with no hyphen is
// HTML's own element, and that a browser's parser keeps it whole, is the engine's test to hold
// (packages/enscribe/test/html-names.test.js), as the engine holds `id_prefix` to its words.
{
  const missing = [];
  const badForm = [];
  const outputOnlyNamed = [];
  const byName = new Map();
  const primaries = Object.entries(VOCABULARY).filter(([key, entry]) => entry._sourceFile === `${key}.md`);
  for (const [key, entry] of primaries) {
    const name = entry.html_name;
    if (entry.authoring === 'output-only') {
      if (name !== undefined) outputOnlyNamed.push(key);
      continue;
    }
    if (name === undefined) {
      if (entry.authoring !== 'generated') missing.push(key);
      continue;
    }
    if (!(name === `emd-${key}` || /^[a-z][a-z0-9]*$/.test(name))) badForm.push(`${key}=${name}`);
    byName.set(name, [...(byName.get(name) ?? []), key]);
  }
  const shared = [...byName].filter(([, keys]) => keys.length > 1).map(([name, keys]) => `${name}: ${keys.join(', ')}`);
  check(`every entry an author writes has an html_name (missing: ${missing.join(', ') || 'none'})`, missing.length === 0);
  check(`every html_name is emd- and the entry's own name, or a name with no hyphen (bad: ${badForm.join(', ') || 'none'})`, badForm.length === 0);
  check(`no entry an author never writes has an html_name (named: ${outputOnlyNamed.join(', ') || 'none'})`, outputOnlyNamed.length === 0);
  check(`no two entries share an html_name (shared: ${shared.join('; ') || 'none'})`, shared.length === 0);
  // A positional value may name the element (SPEC.md, the html_name field): `list` is <ul>, and <ol> when it is ordered.
  // Such a name is HTML's own, and no other entry's.
  const flagNamed = primaries.flatMap(([key, e]) => (e.enscribe_attributes?.positional ?? []).flatMap((p) => Object.entries(p?.html_names ?? {}).map(([value, n]) => [key, `${p.name}=${value}`, n])));
  const flagBad = flagNamed.filter(([, , n]) => !/^[a-z][a-z0-9]*$/.test(n) || byName.has(n)).map(([key, name, n]) => `${key} ${name}=${n}`);
  check(`every positional value's html_name is HTML's own name and no entry's (bad: ${flagBad.join(', ') || 'none'})`, flagNamed.length > 0 && flagBad.length === 0);
  check('the list is written <ul>, and <ol> when it is ordered', VOCABULARY.list?.html_name === 'ul'
    && VOCABULARY.list?.enscribe_attributes?.positional?.find((p) => p?.name === 'type')?.html_names?.ordered === 'ol');
  check('the two list tags an author may place have an html_name',
    VOCABULARY.endnotes?.html_name === 'emd-endnotes' && VOCABULARY.bibliography?.html_name === 'emd-bibliography');

  // html_name_whole (SPEC.md, "A name that keeps a tag's content whole"): the element's second name, written where HTML's
  // own name would be cut short. Only an element written with HTML's own name has one; it is `emd-` and the element's
  // own name; and it is no other element's name. That the parser cuts exactly these short is the engine's test
  // (packages/enscribe/test/html-name-whole.test.js).
  const wholeBad = primaries.filter(([key, e]) => e.html_name_whole !== undefined
    && (e.html_name_whole !== `emd-${key}` || /-/.test(e.html_name ?? '-') || byName.has(e.html_name_whole)))
    .map(([key, e]) => `${key}=${e.html_name_whole}`);
  check(`every html_name_whole is emd- and the entry's own name, on an entry written with HTML's own name, and no entry's html_name (bad: ${wholeBad.join(', ') || 'none'})`, wholeBad.length === 0);

  // A book's parts (ehtml-spelling.md, "A book's parts"): every kind of book part, the words of `type`, has a
  // shorthand name that is the kind, except `other`, which names no kind, and `bibliography`, the part Enscribe makes
  // around a book's list (#994), whose name is the list's own; and an HTML name, `emd-` and the kind, except also
  // `glossary`, which is another entry's name. The entries live under `book-part`'s
  // `shorthand_expansions`; the gate reads its short names from them. No HTML name of a kind is another's.
  const bookPart = VOCABULARY['book-part'];
  const kinds = bookPart?.enscribe_attributes?.kwargs?.type?.values ?? [];
  const expansions = new Map((bookPart?.shorthand_expansions ?? []).map((e) => [e.shorthand, e]));
  const noShort = [];
  const wrongExpansion = [];
  const badName = [];
  for (const kind of kinds) {
    const entry = expansions.get(kind);
    if (kind === 'other' || kind === 'bibliography') {
      if (entry) noShort.push(`${kind} has one`);
      continue;
    }
    if (!entry) { noShort.push(kind); continue; }
    const to = entry.expands_to ?? {};
    const sets = Object.entries(to.kwargs ?? {});
    if (to.tagname !== 'book-part' || to.positional || sets.length !== 1 || sets[0][0] !== 'type' || sets[0][1] !== kind) {
      wrongExpansion.push(`${kind}=${JSON.stringify(entry.expands_to)}`);
    }
    const expected = Object.hasOwn(VOCABULARY, kind) ? undefined : `emd-${kind}`;
    if (entry.html_name !== expected) badName.push(`${kind}=${entry.html_name ?? 'none'} (expected ${expected ?? 'none'})`);
    if (entry.html_name !== undefined) byName.set(entry.html_name, [...(byName.get(entry.html_name) ?? []), `book-part ${kind}`]);
  }
  const strays = [...expansions.keys()].filter((s) => !kinds.includes(s) && expansions.get(s).expands_to?.kwargs?.type !== undefined);
  const sharedAfter = [...byName].filter(([, keys]) => keys.length > 1).map(([name, keys]) => `${name}: ${keys.join(', ')}`);
  check(`every kind of book part but other and bibliography has a shorthand name that is the kind (missing: ${noShort.join(', ') || 'none'})`, noShort.length === 0);
  check(`each kind's short name expands to book-part with type=<kind> (bad: ${wrongExpansion.join(', ') || 'none'}; not a kind: ${strays.join(', ') || 'none'})`, wrongExpansion.length === 0 && strays.length === 0);
  check(`every kind but glossary, other and bibliography has the HTML name emd-<kind>, and no other (bad: ${badName.join('; ') || 'none'})`, badName.length === 0);
  check(`no HTML name of a book part's kind is another element's (shared: ${sharedAfter.join('; ') || 'none'})`, sharedAfter.length === 0);
}

// What a shorthand stands for (SPEC.md, "What a shorthand stands for"): `expands_to` is the tag, and the words and the
// settings it gives, as data: `tagname`, then `positional` and `kwargs` where it gives some. Every reader reads these
// fields; none takes the expansion apart. The tag is an entry of the vocabulary, each word one of its bare word's values,
// and each setting one of its settings, with one of its values where it lists them.
{
  const EXPANSION_FIELDS = new Set(['tagname', 'positional', 'kwargs']);
  const bad = [];
  for (const [key, entry] of Object.entries(VOCABULARY)) {
    if (entry._sourceFile !== `${key}.md`) continue;   // an alias shares its target's entry
    for (const e of entry.shorthand_expansions ?? []) {
      const to = e.expands_to;
      const name = `${key}: ${e.shorthand}`;
      if (to === null || typeof to !== 'object' || Array.isArray(to)) { bad.push(`${name} is ${JSON.stringify(to)}, not a tag and its settings`); continue; }
      const stray = Object.keys(to).filter((f) => !EXPANSION_FIELDS.has(f));
      if (stray.length) bad.push(`${name} has ${stray.join(', ')}`);
      const target = VOCABULARY[to.tagname];
      if (!target || target._sourceFile !== `${to.tagname}.md`) { bad.push(`${name} names ${JSON.stringify(to.tagname)}, which is no entry`); continue; }
      const attrs = target.enscribe_attributes ?? {};
      const words = (attrs.positional ?? []).flatMap((p) => p.values ?? []);
      for (const w of to.positional ?? []) if (!words.includes(w)) bad.push(`${name} gives the word ${w}, which <${to.tagname}> does not take`);
      for (const [k, v] of Object.entries(to.kwargs ?? {})) {
        const def = attrs.kwargs?.[k];
        if (!def) bad.push(`${name} sets ${k}, which <${to.tagname}> does not take`);
        else if (def.values && !def.values.includes(v)) bad.push(`${name} sets ${k}=${v}, not one of its values`);
      }
    }
  }
  check(`every shorthand's expansion is an entry's tag with words and settings it takes (bad: ${bad.join('; ') || 'none'})`, bad.length === 0);
}

// A spelling that is retired (SPEC.md, "A spelling that is retired"): `written` is a setting as an author wrote it
// (`name=` or `name=value`, the name a setting's or a named word's), or the entry's own name (`<publication-date>`);
// `now` what to write (`name=`, `name=value`, `@`, the reference's sign, or `<name>`, a tag inside that holds the value,
// or the entry the tag is now, which must be an entry), each a setting or a named word the entry takes, with one of its
// values where it lists them, and `until` the first release that does not read it, later than
// this package's version: an entry whose release has come fails here, so it is taken out when its release comes.
{
  const SETTING = /^([a-z][a-z0-9-]*)=(.*)$/;
  const FIELDS = new Set(['written', 'now', 'until']);
  const RELEASE = /^(\d+)\.(\d+)\.(\d+)$/;
  const later = (a, b) => { const [x, y] = [a, b].map((v) => RELEASE.exec(v).slice(1).map(Number)); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; };
  const version = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
  const bad = [];
  let count = 0;
  for (const [key, entry] of Object.entries(VOCABULARY)) {
    if (entry._sourceFile !== `${key}.md`) continue;
    const attrs = entry.enscribe_attributes ?? {};
    // A setting, or a named word, by its name (a code box's `language` is a word with a name).
    const kwargs = { ...Object.fromEntries((attrs.positional ?? []).filter((p) => p?.name).map((p) => [p.name, p])), ...(attrs.kwargs ?? {}) };
    const written = new Set();
    for (const r of entry.retired_spellings ?? []) {
      count += 1;
      const name = `${key}: ${r?.written}`;
      const stray = Object.keys(r ?? {}).filter((f) => !FIELDS.has(f));
      if (stray.length) bad.push(`${name} has ${stray.join(', ')}`);
      if (written.has(r?.written)) bad.push(`${name} is listed twice`);
      written.add(r?.written);
      // A form of the tag's own words (`<cite key>`), or a setting retired to one (`page=` → `<cite @key, p. N>`): read by
      // the reader of those words, which puts the author's key and value in the pattern.
      const words = (v) => /^<([a-z][a-z0-9-]*) (.+)>$/.exec(String(v));
      if (words(r?.written) || words(r?.now)) {
        const from = words(r.written);
        const to = words(r.now);
        if (from && from[1] !== key) bad.push(`${name}: a form of words is the entry's own, <${key} …>`);
        if (!to || to[1] !== key) bad.push(`${name}: now ${JSON.stringify(r.now)} is no form of <${key}>'s words`);
        if (!from && !SETTING.exec(String(r.written))) bad.push(`${name}: written is neither a form of <${key}>'s words nor a setting`);
        if (!RELEASE.test(String(r.until))) bad.push(`${name}: until ${JSON.stringify(r.until)} is not a release`);
        else if (later(r.until, version) <= 0) bad.push(`${name}: its release ${r.until} has come (this is ${version}): take it out`);
        continue;
      }
      const own = /^<([a-z][a-z0-9-]*)>$/.exec(String(r?.written));
      if (own) {
        if (own[1] !== key) bad.push(`${name}: a tag's name retired is the entry's own, <${key}>`);
        const to = /^<([a-z][a-z0-9-]*)>$/.exec(String(r.now));
        if (!to || !VOCABULARY[to[1]] || VOCABULARY[to[1]] === entry) bad.push(`${name}: now ${JSON.stringify(r.now)} is no other entry`);
      }
      const old = own ? null : SETTING.exec(String(r?.written));
      if (!own && !old) { bad.push(`${name}: written is not name=, name=value or the entry's own name`); continue; }
      if (own) {
        if (!RELEASE.test(String(r.until))) bad.push(`${name}: until ${JSON.stringify(r.until)} is not a release`);
        else if (later(r.until, version) <= 0) bad.push(`${name}: its release ${r.until} has come (this is ${version}): take it out`);
        continue;
      }
      const inside = /^<([a-z][a-z0-9-]*)>$/.exec(String(r.now));
      if (inside) {
        if (!VOCABULARY[inside[1]]) bad.push(`${name}: now names <${inside[1]}>, which is no entry`);
      } else if (r.now !== '@') {
        const now = SETTING.exec(String(r.now));
        if (!now) bad.push(`${name}: now ${JSON.stringify(r.now)} is not name=, name=value or @`);
        else if (!kwargs[now[1]]) bad.push(`${name}: now names ${now[1]}, which <${key}> does not take`);
        else if (now[2] !== '' && kwargs[now[1]].values && !kwargs[now[1]].values.includes(now[2])) bad.push(`${name}: now gives ${now[1]}=${now[2]}, not one of its values`);
        else if (now[2] === '' && old[2] !== '') bad.push(`${name}: a value written (${old[2]}) is retired to a setting with no value`);
      } else if (!entry.html_key) bad.push(`${name}: now is @, but <${key}> is no reference`);
      if (!RELEASE.test(String(r.until))) bad.push(`${name}: until ${JSON.stringify(r.until)} is not a release`);
      else if (later(r.until, version) <= 0) bad.push(`${name}: its release ${r.until} has come (this is ${version}): take it out`);
    }
  }
  check(`every retired spelling says what was written, what to write and the release that stops reading it (bad: ${bad.join('; ') || 'none'})`, bad.length === 0 && count > 0);
}

// Every setting an author writes has a summary (SPEC.md, "A setting's summary"): one sentence, on one line, that the
// docs' reference tables show beside its name. A setting's entry is an object: a map of settings holds settings only.
{
  const missing = [];
  for (const [key, entry] of Object.entries(VOCABULARY)) {
    if (entry._sourceFile !== `${key}.md`) continue;
    const attrs = entry.enscribe_attributes ?? {};
    const settings = [
      ...(attrs.positional ?? []).map((p) => [p?.name, p]),
      ...Object.entries(attrs.kwargs ?? {}),
      ...Object.entries(attrs.booleans ?? {}),
    ];
    for (const [name, def] of settings) {
      if (def === null || typeof def !== 'object') missing.push(`${key}: ${name} is not a setting's entry`);
      else if (typeof def.summary !== 'string' || def.summary.trim() === '' || /\n/.test(def.summary)) missing.push(`${key}: ${name}`);
    }
  }
  check(`every setting has a summary of one line (missing: ${missing.join(', ') || 'none'})`, missing.length === 0);
}

// A setting not built yet says so in one field, `status: reserved`, which the gate reads (SPEC.md, "A setting not built
// yet"), and its summary says it to the docs' reader: the two hold each other, so that neither is left when the
// setting is built or taken out. `reserved` is the one status a setting writes.
{
  const apart = [];
  for (const [key, entry] of Object.entries(VOCABULARY)) {
    if (entry._sourceFile !== `${key}.md`) continue;
    const attrs = entry.enscribe_attributes ?? {};
    for (const [name, def] of [...Object.entries(attrs.kwargs ?? {}), ...Object.entries(attrs.booleans ?? {})]) {
      if (def === null || typeof def !== 'object') continue;
      const saysIt = /^(Not used yet|Not read on this tag):/.test(def.summary ?? '');
      if (def.status !== undefined && def.status !== 'reserved') apart.push(`${key}: ${name} has status ${def.status}`);
      else if (saysIt !== (def.status === 'reserved')) apart.push(`${key}: ${name}`);
    }
  }
  check(`a setting whose summary says it is not used has status: reserved, and the other way round (apart: ${apart.join(', ') || 'none'})`, apart.length === 0);
}

// html_key and html_words (SPEC.md, "What an attribute or a tag's words hold in HTML"): each names a thing that
// exists. html_key names a setting of the entry; html_words names what the entry's words are when a reader never
// sees them as written: `arguments`, `source`, `note` or `data`.
{
  const HTML_WORDS = new Set(['arguments', 'source', 'note', 'data']);   // SPEC.md, the table under html_words
  const badKey = [];
  const badWords = [];
  for (const [key, entry] of Object.entries(VOCABULARY)) {
    if (entry._sourceFile !== `${key}.md`) continue;
    if (entry.html_key !== undefined && !Object.hasOwn(entry.enscribe_attributes?.kwargs ?? {}, entry.html_key)) badKey.push(`${key}=${entry.html_key}`);
    if (entry.html_words !== undefined && !HTML_WORDS.has(entry.html_words)) badWords.push(`${key}=${entry.html_words}`);
  }
  check(`every html_key names a setting of its entry (bad: ${badKey.join(', ') || 'none'})`, badKey.length === 0);
  check(`html_words is one of ${[...HTML_WORDS].join(', ')} (bad: ${badWords.join(', ') || 'none'})`, badWords.length === 0);
  check('the reference names its key in HTML, and the citation its words', VOCABULARY.xref?.html_key !== undefined && VOCABULARY.cite?.html_words !== undefined);
}

// A name is read from HTML whatever its capitals (SPEC.md, "What an attribute or a tag's words hold in HTML"; #949): an
// HTML parser gives every attribute's name in lower case. So no two settings, flags or bare words of one element may
// differ only in their capitals, or the reader could not tell which one an attribute sets.
{
  const clash = [];
  for (const [key, entry] of Object.entries(VOCABULARY)) {
    if (entry._sourceFile !== `${key}.md`) continue;
    const attrs = entry.enscribe_attributes ?? {};
    const names = new Set([...Object.keys(attrs.kwargs ?? {}), ...Object.keys(attrs.booleans ?? {}),
      ...(attrs.positional ?? []).map((p) => p.name)]);
    const byLower = new Map();
    for (const name of names) {
      const other = byLower.get(name.toLowerCase());
      if (other) clash.push(`${key}: ${other} and ${name}`);
      else byLower.set(name.toLowerCase(), name);
    }
  }
  check(`no two settings, flags or bare words of one element differ only in their capitals (bad: ${clash.join('; ') || 'none'})`, clash.length === 0);
}

// list_element (SPEC.md, "Where a list tag's list stands on today's page"): the two list tags name an element of
// the vocabulary that Enscribe builds, and no other entry declares the field.
{
  const declaring = Object.entries(VOCABULARY).filter(([key, e]) => e._sourceFile === `${key}.md` && e.list_element !== undefined).map(([key]) => key).sort();
  check(`the two list tags, and only they, declare list_element (declaring: ${declaring.join(', ') || 'none'})`,
    declaring.join(',') === 'bibliography,endnotes');
  for (const key of declaring) {
    const named = VOCABULARY[VOCABULARY[key].list_element];
    check(`${key}'s list_element names an element of the vocabulary with an HTML output`, Boolean(named?.html_output?.element));
  }
}

// In-scope structural elements (the old test's required set).
const required = [
  'article', 'section', 'sub-section', 'sub-sub-section',
  'p', 'aside', 'blockquote', 'hr', 'figure',
  'em', 'strong', 'code',
  'meta',
  'inline-math', 'display-math',
  'code-block', 'inline-code',
  'quote',  // AUD-12 shorthand alias
];
for (const r of required) {
  check(`in-scope vocabulary entry present: ${r}`, VOCABULARY[r] !== undefined);
}

// AUD-12 alias identity: <quote> shares the spec object reference of <blockquote>.
check(
  'quote alias points at the same spec object as blockquote',
  VOCABULARY.quote === VOCABULARY.blockquote,
);

// Generated wrapper / title / subtitle entries.
const generated = [
  'article-front', 'article-body', 'article-back',
  'book-front', 'book-body', 'book-back',
  'article-title', 'article-subtitle',
  'book-title', 'book-subtitle',
  'book-part-title', 'book-part-subtitle',
  'section-title', 'section-subtitle',
  'sub-section-title', 'sub-section-subtitle',
  'sub-sub-section-title', 'sub-sub-section-subtitle',
];
for (const g of generated) {
  check(`auto-generated entry present: ${g}`, VOCABULARY[g] !== undefined);
}

// book-part-meta was removed (book-parts use <meta> directly).
check('book-part-meta absent', VOCABULARY['book-part-meta'] === undefined);

// Field shape spot-checks (the old test's targeted reads).
const p = VOCABULARY.p;
check('<p> html_output.element === "p"', p?.html_output?.element === 'p');
check('<p> interpreter_strategy === "schema"', p?.interpreter_strategy === 'schema');

const fig = VOCABULARY.figure;
check('<figure> interpreter_strategy === "handler"', fig?.interpreter_strategy === 'handler');
check('<figure> declares handler_module', Boolean(fig?.handler_module));

const meta = VOCABULARY.meta;
const typeValues = meta?.enscribe_attributes?.kwargs?.type?.values ?? [];
for (const t of ['article', 'book', 'website']) {
  check(`<meta> type kwarg includes "${t}"`, typeValues.includes(t));
}
check('<meta> type kwarg excludes "report" (deferred)', !typeValues.includes('report'));
// A part of a book kept in its own file says no kind (meta.md; Ariel, 1 January 2027, X9).
check('<meta> type kwarg excludes "book-part" (X9)', !typeValues.includes('book-part'));
check('<meta> has no book-part-type setting (X9)', meta?.enscribe_attributes?.kwargs?.['book-part-type'] === undefined);

const art = VOCABULARY.article;
// An <article> takes no title from its own words: a title is written in <meta> and only there (title.md, "A title is
// written in one place"; Ariel, 31 December 2026).
check('<article> declares title_extraction: false', art?.title_extraction === false);

// The one reader of an entry's file (build/entry-file.js; review 4, row 18.7): every file of elements/ is an entry, so
// a file that does not open with its frontmatter stops the build, named, where it was once passed over in silence.
{
  const { readEntryFile } = await import('../build/entry-file.js');
  const fails = (text, why) => {
    try { readEntryFile(text, 'probe.md'); check(`an entry's file ${why} is refused`, false); } catch (err) {
      check(`an entry's file ${why} is refused, named (${err.message.split('.')[0]})`, /elements\/probe\.md/.test(err.message));
    }
  };
  fails('semantic_role: x\n', 'with no frontmatter');
  fails('--- \nsemantic_role: x\n---\n', 'whose first line has a space after `---`');
  fails('\uFEFF---\nsemantic_role: x\n---\n', 'that begins with a byte-order mark');
  fails('---\nsemantic_role: x\n', 'whose frontmatter is not closed');
  fails('---\n---\nBody.\n', 'whose frontmatter holds nothing');
  const read = readEntryFile('---\r\nsemantic_role: x\r\n---\r\nThe [fig](fig.md) body.\r\n', 'probe.md');
  check('an entry\'s file is read: its data and the Markdown after it (lines ending in CR LF too)',
    read.data.semantic_role === 'x' && read.body.trim() === 'The [fig](fig.md) body.');
}

// What every tag carries, what its body is, where its body comes from (SPEC.md; traits.md): every entry's answers are
// ones traits.md defines, and the check the build runs says so when one is not.
{
  const { checkTraits } = await import('../build/traits-check.js');
  const primary = new Map(Object.entries(VOCABULARY).filter(([key, spec]) => spec._sourceFile === `${key}.md`));
  const problems = checkTraits(primary, TRAITS);
  check(`every entry's carries, body, reader, from, shown and series are ones traits.md defines (${primary.size} entries; problems: ${problems.join('; ') || 'none'})`, problems.length === 0);
  // A series' id prefix is the entry's own (`id_prefix`): one statement of which prefix goes with which series.
  const prefixWrong = [...primary].filter(([, spec]) => spec.series && TRAITS.series[spec.series].prefix !== spec.id_prefix).map(([key]) => key);
  check(`every entry in a series has the series' id prefix as its own (differ: ${prefixWrong.join(', ') || 'none'})`, prefixWrong.length === 0);
  // The check names each wrong answer.
  const wrong = new Map([
    ['p1', { carries: ['heading'], body: 'text', from: ['written'], shown: 'in-place' }],
    ['p2', { carries: [], body: 'embedded', from: ['written'], shown: 'in-place' }],
    ['p3', { carries: [], body: 'text', reader: 'rows', from: ['written'], shown: 'in-place' }],
    ['p4', { carries: [], body: 'text', from: ['computed'], shown: 'in-place' }],
    ['p5', { carries: [], body: 'none', from: ['written'], shown: 'in-place' }],
    ['p6', { carries: ['label'], body: 'text', from: ['written'], shown: 'in-place', series: 'chart' }],
    ['p7', { carries: 'title', body: 'text', shown: 'somewhere' }],
  ]);
  const said = checkTraits(wrong, TRAITS);
  const saysOf = (key, words) => said.some((line) => line.startsWith(`elements/${key}.md: `) && line.includes(words));
  check('the check names a value traits.md does not define, a body with no reader and a reader with no body, a value held for later, `from` on a tag with no body, an unknown series, and a missing `from`',
    saysOf('p1', 'carries `heading`') && saysOf('p2', 'no `reader`') && saysOf('p3', 'no embedded body') && saysOf('p4', 'holds for later')
    && saysOf('p5', 'gives `from`') && saysOf('p6', 'series `chart`') && saysOf('p7', '`carries` is not a list') && saysOf('p7', 'gives no `from`') && saysOf('p7', 'shown `somewhere`'));
}

console.log(`\n${pass}/${pass + fail} data-module tests passed`);
if (fail > 0) process.exit(1);
