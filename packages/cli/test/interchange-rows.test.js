// The guard of the disposition tables (#491; notes/specs/interchange.md, "The guard").
//
// Every row of every table whose converter exists is run, on the command line's own path: the
// row's example, in its frame, through `enscribe export-jats` or `enscribe import-jats --emd`,
// and, for an export row, back through `import-jats --emd` and `render` on both sides. The guard
// holds the result to the row, check by check, and fails naming each row that does not hold:
//
//   from        the example holds the construct `from` names: for an export row, in the
//               canonical tree the example reads as, or, for an element the pipeline makes
//               (article-title, note-list), in the eHTML the example renders to; for an import
//               row, in the example's XML;
//   converter   the command runs, or refuses the input, and refuses only a `none` row;
//   valid       an export output is valid against the format's DTD (xmllint, as the export tests
//               validate): a format allows a valid file for every row, `none` rows included;
//   to          `to` is in the output more often than in the bare frame's output (or is in it
//               at all, for a construct the bare frame itself holds, or a row whose frame is
//               only its example: an empty document still exports a title); `to: text` keeps the
//               construct's words and wraps no element round exactly them; a `none` row's words
//               are not in the output (an output that is not XML holds nothing);
//   round trip  export rows: `round-trip: maps` needs the two documents to render byte for byte
//               the same (and an attribute of `from` that does not come back is named in the
//               row's note, where the round trip is not a registered failure); a `degrades` round trip that gives back the row's own element must
//               render differently; a `none` round trip gives the words back nowhere;
//   back        `back` is in what comes back, by the same counting as `to`;
//   to, back    and the word rule holds for each: one of the construct's own words stands inside
//               the target, and the lowest element holding its words is the target or a child of
//               it (pairs the rule cannot hold are on WORD_RULE_LIST, held by counting alone);
//   choice      on a row that names a choice, the default's `writes` is in the output, by the same
//               counting as `to`, and no other option's is (more often than in the bare frame's).
//
//   report      for a table whose converter prints from it (the table of Pandoc's tree): a node
//               that takes only `maps` rows reports nothing, a `degrades` / `none` row's message
//               is reported as its `report` says (once per node, or once in the run), and nothing
//               is reported that is not a row's message.
//
// A ROW OF PANDOC'S TREE (pandoc.yaml, #187 slice 3) is run from the tree Pandoc made of its framed
// example (interchange-pandoc-trees.json, made by make-pandoc-trees.mjs), which takes the place of
// the call to Pandoc: through the importer and writeImported, the one function that writes an
// imported tree as source, as `import --emd` does. So these rows run with no Pandoc.
//
// Beside the rows: the importer's own lists of what it handles and drops are held to the import
// rows (each name has a row, or is on NAMES_WITHOUT_ROW with its reason). Every kind of node found
// in a stored Pandoc tree has a row of the table of Pandoc's tree, or is Pandoc's text (TEXT_KINDS).
// The stored trees of that table's rows are held to their framed examples, and, where this machine
// has the Pandoc that made them, to a fresh run.
//
// What running does not check (the spec says so): the JATS converters' `message` and `report`,
// which they do not print from the table yet (#496, #513).
//
// A (row, check) that does not hold and is listed in interchange-rows.known-failures.js is a known
// failure, held to the rules of round-trip-law.js: the list only shrinks.

import assert from 'node:assert';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SaxesParser } from 'saxes';
import { VOCABULARY } from '@enscribejs/ehtml';
import { INTERCHANGE, meetsSelector } from '@enscribejs/ehtml/interchange';
// meetsSelector: the one statement of what each form of a selector tests; the importer tests with it too.
import { liftToCanonicalMdast } from '@enscribejs/enscribe';
import { VFile } from 'vfile';
import { run, writeImported } from '../src/cli.js';
import { convertPandoc, findBibtex, pandocView, pandocNodes, pandocVersion, PANDOC_KINDS, loadPandocRows, PANDOC_CASES, PANDOC_KINDS_BY_ROWS } from '../src/pandoc-import.js';
import { readRowTrees, rowTreeJobs, readerOfFrame, framedPandocExample, makeTextTree, textSha256, storedTrees, TREE_SUFFIX } from './make-pandoc-trees.mjs';
import { THREW, judgeRegistry } from './round-trip-law.js';
import { validateFile } from './xmllint.js';
import { HANDLED_META, HANDLED_BACK, DROPPED_METADATA } from '../src/jats-import/index.js';
import { CHECKS, CLASSES, KNOWN_FAILURES } from './interchange-rows.known-failures.js';

// THE PAIRS THE WORD RULE CANNOT HOLD (notes/specs/interchange.md, "The guard"): each (row, check),
// with the reason, held by counting alone. The list only shrinks: a listed pair the rule holds
// fails, and so does a listed pair the guard no longer meets.
const WORD_RULE_REASONS = {
  W1: 'the construct has no words of its own (a link, a citation, a cross-reference, a figure with no caption, the place of a generated list)',
  W2: 'its words reach the output only further than one element inside its target (a figure\'s caption, a book part\'s title group, the article\'s metadata, a note in a note group)',
  W3: 'its target\'s words are generated (the title "Untitled"; the number of a cross-reference)',
  W4: 'the Enscribe tree keeps a section flat, so the body of the section the shape becomes is not inside it',
  W5: 'its words are markup the output carries encoded (an SVG drawing, written as a data URI)',
  W6: 'its target is where a list is placed; the entries\' words are in another element (the library of a bibliography)',
};
const WORD_RULE_LIST = {
  'jats export a-bare': { to: 'W1', back: 'W1' },
  'jats export endnotes': { to: 'W1' },
  'jats export cite': { to: 'W1', back: 'W1' },
  'jats export cite-legacy': { to: 'W1', back: 'W1' },
  'jats export cite-two-keys': { to: 'W1', back: 'W1' },
  'jats export cite-locator': { to: 'W1', back: 'W1' },
  'jats export cite-prefix': { to: 'W1', back: 'W1' },
  'jats export cite-narrative': { to: 'W1', back: 'W1' },
  'jats export cite-suppress-author': { to: 'W1', back: 'W1' },
  'jats export cite-unknown': { to: 'W1' },
  'jats export bibliography': { to: 'W1', back: 'W1' },
  'jats export ref': { to: 'W1', back: 'W1' },
  'jats export ref-section': { to: 'W1', back: 'W1' },
  'jats export ref-table': { to: 'W1', back: 'W1' },
  'jats export ref-table-other-prefix': { to: 'W1' },
  'jats export ref-remark': { to: 'W1' },
  'jats export ref-box': { to: 'W1' },
  'jats export ref-code': { to: 'W1', back: 'W1' },
  'jats export ref-note': { to: 'W1', back: 'W1' },
  'jats export ref-unresolved': { to: 'W1' },
  'jats export ref-format-number': { to: 'W1', back: 'W1' },
  'jats export fig-no-caption': { to: 'W1', back: 'W1' },
  'jats export hr': { to: 'W1', back: 'W1' },
  'jats export hr-type': { to: 'W1', back: 'W1' },
  'jats export hr-md': { to: 'W1', back: 'W1' },
  'jats import xref-bibr': { to: 'W1' },
  'jats import xref-fn': { to: 'W1' },
  'jats export meta': { to: 'W2' },
  'jats export article-tag-form': { to: 'W2' },
  'jats export article-back': { to: 'W2' },
  'jats export book-part': { to: 'W2' },
  'jats export book-part-part': { to: 'W2' },
  'jats export book-part-appendix': { to: 'W2' },
  'jats export book-part-preface': { to: 'W2' },
  'jats export book-part-foreword': { to: 'W2' },
  'jats export book-part-dedication': { to: 'W2' },
  'jats export note-list': { to: 'W2' },
  'jats export fig': { to: 'W2' },
  'jats export figure': { to: 'W2' },
  'jats export fig-alt': { to: 'W2' },
  'jats export fig-unnumbered': { to: 'W2' },
  'jats export article-untitled': { to: 'W3' },
  'jats import xref-bibr-two': { to: 'W3' },
  'jats import xref-fig': { to: 'W3' },
  'jats import xref-table': { to: 'W3' },
  'jats import xref-sec': { to: 'W3' },
  'jats import xref-disp-formula': { to: 'W3' },
  'jats import xref-statement': { to: 'W3' },
  'jats import author-notes': { to: 'W4' },
  'jats import funding-group': { to: 'W4' },
  'jats import funding-award': { to: 'W4' },
  'jats import sec-untitled': { to: 'W4' },
  'jats export svg': { to: 'W5' },
  'jats export svg-unnumbered': { to: 'W5', back: 'W5' },
  'jats export bibliography-auto': { back: 'W6' },
  'jats import ref-list': { to: 'W6' },
  // The table of Pandoc's tree (#187 slice 3).
  'pandoc import horizontal-rule': { to: 'W1' },
  'pandoc import image-alone': { to: 'W1' },
};
const WORD_RULE_SEEN = new Set();
const WORD_RULE_HELD = new Set();
const WORD_LIST_PROBLEMS = [];
const NOTE_PROBLEMS = []; // rows whose `from` tests an attribute that does not come back, and whose note does not say so
const WORD_RULE_FAILING = new Set(); // failing the rule: so every one is a registered failure, or the run fails
const CHOICES_HELD = new Set(); // "format choice" pairs that reached the choice check on some row
let countingPairs = true; // false while the false rows run: they are not rows of the table

// THE IMPORTER'S OWN LISTS, HELD TO THE IMPORT ROWS (notes/specs/interchange.md, "The guard"): each
// name a list of the importer gives is the element of an import row's `from`, or stands here with
// its reason. N2 names the row whose example holds the element, and the guard checks that it does.
// The list only shrinks: a name here that has a row of its own, or that no list of the importer
// gives any more, fails. It goes with the importer's lists (#513).
const NAMES_WITHOUT_ROW_REASONS = {
  N1: 'a wrapper: the importer reads its children, which have rows',
  N2: 'held in the example of another row, which it goes with',
  N3: 'no row yet: publishing metadata, or a part of the back matter, that no probe has shown on its own',
};
const NAMES_WITHOUT_ROW = {
  jats: {
    'contrib-group': { reason: 'N1' }, 'fn-group': { reason: 'N1' }, 'app-group': { reason: 'N1' },
    issue: { reason: 'N2', row: 'volume' }, fpage: { reason: 'N2', row: 'volume' }, lpage: { reason: 'N2', row: 'volume' },
    license: { reason: 'N2', row: 'permissions' },
    date: { reason: 'N3' }, title: { reason: 'N3' }, label: { reason: 'N3' }, 'volume-id': { reason: 'N3' },
    'volume-series': { reason: 'N3' }, 'issue-id': { reason: 'N3' }, 'issue-title': { reason: 'N3' }, 'issue-part': { reason: 'N3' },
    'page-range': { reason: 'N3' }, product: { reason: 'N3' }, 'pub-history': { reason: 'N3' }, 'related-object': { reason: 'N3' },
    'author-comment': { reason: 'N3' }, 'aff-alternatives': { reason: 'N3' }, x: { reason: 'N3' },
  },
};

/** The importer's lists against the import rows: what fails, as messages. */
function checkImporterLists(format, table, lists) {
  const problems = [];
  const rows = table.import ?? [];
  const rowNames = new Set(rows.map((r) => r.selectors.from?.name));
  const named = new Map();
  for (const [list, names] of Object.entries(lists)) for (const n of names) named.set(n, [...(named.get(n) ?? []), list]);
  const without = NAMES_WITHOUT_ROW[format] ?? {};
  for (const [n, where] of named) {
    if (!rowNames.has(n) && !without[n]) problems.push(`${n} (in ${where.join(', ')}) has no import row and is not on the list of names without one`);
  }
  for (const [n, { reason, row }] of Object.entries(without)) {
    if (!NAMES_WITHOUT_ROW_REASONS[reason]) problems.push(`${n}: the reason ${reason} is not one of the list's`);
    if (rowNames.has(n)) problems.push(`${n} has an import row of its own now: delete it from the list of names without one`);
    if (!named.has(n)) problems.push(`${n} is in no list of the importer any more: delete it from the list of names without one`);
    if (reason === 'N2') {
      const r = rows.find((x) => x.id === row);
      if (!r || xmlElements(parseXml(`<w>${r.example}</w>`), { name: n, classes: [], attrs: [] }).length === 0) problems.push(`${n}: the row ${row} is gone, or its example holds no <${n}>`);
    }
  }
  return problems;
}

// The converter of each format, by the commands that run it. A table with no converter here
// fails: its rows would be rows nothing runs.
const CONVERTERS = {
  jats: {
    exportCommand: 'export-jats', importCommand: 'import-jats', extension: 'xml', validate: validateFile,
    // The importer's own lists of the shapes it handles and drops (#491, Q9), until it reads the table (#513).
    importerLists: { HANDLED_META, HANDLED_BACK, DROPPED_METADATA },
    checkRow: (table, conv, row, dir, bare, direction) => (direction === 'export' ? checkExportRow : checkImportRow)(table, conv, row, dir, bare),
    printsFromTable: false,
  },
  // The table of Pandoc's tree: import only, each row run from its stored tree (no Pandoc). The
  // importer prints from the table, so the `report` check is run on its rows.
  pandoc: {
    checkRow: (table, conv, row, dir, bare) => checkPandocRow(table, row, dir, bare),
    bare: (table, row, dir) => pandocRun(table, row, '', dir),
    printsFromTable: true,
  },
};

// The checks, in the order they run (CHECKS, from the registry's module); every row reports each.

// How the canonical tree writes four constructs as Markdown nodes, by design: a paragraph is a
// <p> (elements/p.md), a list and its items are <list> and <li> (notes/specs/lists.md: <list>
// lowers to a Markdown list at the gate), and a comment is an `html` node. Permanent.
const CANONICAL_MDAST = { paragraph: 'p', list: 'list', listItem: 'li', html: 'comment' };

// TEMPORARY: Markdown nodes the gate does not yet make into the element they stand for. Each
// entry names the issue that removes it, and a probe; the guard fails when the gate rewrites the
// probe's node, so the entry is deleted then (Ariel's ruling on the dispositions-table note).
const GATE_GAPS = [
  { type: 'code', element: 'code-block', issue: '#480', probe: 'Alpha.\n\n```python\nx = 1\n```\n\nBravo.\n' },
  { type: 'blockquote', element: 'blockquote', issue: '#480', probe: '> A quotation.\n' },
  { type: 'thematicBreak', element: 'hr', issue: '#480', probe: 'Alpha.\n\n---\n\nBravo.\n' },
  { type: 'break', element: 'br', issue: '#481', probe: 'Alpha  \nbravo.\n' },
];
const MDAST_ELEMENT = { ...CANONICAL_MDAST, ...Object.fromEntries(GATE_GAPS.map((g) => [g.type, g.element])) };

// THE GUARD'S PROMISE, TESTED: rows changed to something false must fail, each naming the row,
// in the check given. F1-F5 are the first review's (2026-12-11), one per check; S1-S4 are the
// false rows that review found the guard let pass, which the rulings on Q6 and Q7 close.
const sel = (name, attrs = []) => ({ name, classes: [], attrs });
const withRow = (fields, selectors = {}) => (table, row) => [table, { ...row, ...fields, selectors: { ...row.selectors, ...selectors } }];
const FALSE_ROWS = [
  { label: 'F1', format: 'jats', direction: 'export', id: 'i-type', check: 'from', what: '`from` names a type the example does not have',
    change: withRow({ from: 'i[type=foreign]' }, { from: sel('i', [{ name: 'type', op: '=', value: 'foreign' }]) }) },
  { label: 'F2', format: 'jats', direction: 'export', id: 'item', check: 'converter', what: 'a refused website element said to degrade',
    change: withRow({ disposition: 'degrades', to: 'text', message: 'x', 'round-trip': 'degrades', back: 'text' }) },
  { label: 'F3', format: 'jats', direction: 'export', id: 'sub', check: 'to', what: '`to: sup` for a subscript', change: withRow({ to: 'sup' }, { to: sel('sup') }) },
  // JATS has one `<bold>` for `<strong>` and `<b>`: `<b>` comes back, and renders differently.
  { label: 'F4', format: 'jats', direction: 'export', id: 'strong', check: 'round trip', what: 'a false `round-trip: maps`', change: withRow({ 'round-trip': 'maps' }) },
  { label: 'F5', format: 'jats', direction: 'export', id: 'em', check: 'back', what: '`back: em`, where `<i>` comes back', change: withRow({ back: 'em' }, { back: sel('em') }) },
  { label: 'S1', format: 'jats', direction: 'export', id: 'code-block-fence', check: 'to', what: 'a lost fence said to degrade to `<p>`, which the example\'s other paragraphs make',
    change: withRow({ disposition: 'degrades', to: 'p', back: 'p', 'round-trip': 'degrades' }, { to: sel('p'), back: sel('p') }) },
  { label: 'S2', format: 'jats', direction: 'export', id: 'title', check: 'to', what: '`to: article-meta`, the element round the title', change: withRow({ to: 'article-meta' }, { to: sel('article-meta') }) },
  { label: 'S3', format: 'jats', direction: 'export', id: 'title-inline', check: 'to', what: '`to: article-meta` on a variant whose frame is only its example', change: withRow({ to: 'article-meta' }, { to: sel('article-meta') }) },
  { label: 'S4', format: 'jats', direction: 'export', id: 'note-margin', check: 'choice', what: 'the margin-notes default changed to `fn`',
    change: (table, row) => [{ ...table, choices: { ...table.choices, 'margin-notes': { ...table.choices['margin-notes'], default: 'fn' } } }, row] },
  // The table of Pandoc's tree (#187 slice 3): one false row for each of `from`, `to` and `report`.
  { label: 'P1', format: 'pandoc', direction: 'import', id: 'emph', check: 'to', what: '`to: b` for emphasis', change: withRow({ to: 'b' }, { to: sel('b') }) },
  { label: 'P2', format: 'pandoc', direction: 'import', id: 'header-2', check: 'from', what: '`from` names a level the example does not have',
    change: withRow({ from: 'Header[level=3]' }, { from: sel('Header', [{ name: 'level', op: '=', value: '3' }]) }) },
  { label: 'P3', format: 'pandoc', direction: 'import', id: 'strong', check: 'report', what: 'a mapping said to degrade, with a message nothing prints',
    change: withRow({ disposition: 'degrades', message: 'Strong words are not kept.' }) },
  // A main row whose example meets a row with a case of its kind: `header` run on the example of
  // `header-attributes` (a heading with classes), which only a stored tree can give (treeOf).
  { label: 'P4', format: 'pandoc', direction: 'import', id: 'header', check: 'from', what: 'a main row whose example holds its kind\'s case',
    change: withRow({ treeOf: 'header-attributes' }) },
];

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

// ─── the command line ─────────────────────────────────────────────────────────

/** Run one command of the CLI in this process; its exit code and what it wrote. */
function cli(argv) {
  let stdout = '';
  let stderr = '';
  const code = run(argv, { stdout: { write: (s) => { stdout += s; } }, stderr: { write: (s) => { stderr += s; } } });
  assert.ok(typeof code === 'number', `${argv.join(' ')}: the command did not finish synchronously`);
  return { code, stdout, stderr };
}

/** The document element of a fragment render, as the jats-dispositions probes cut it. */
function documentPart(html) {
  const m = /\n<(article|book|website|main|div|nav)\b/.exec(html);
  return (m ? html.slice(m.index + 1) : html).replace(/<style[\s\S]*?<\/style>/g, '').replace(/<script[\s\S]*?<\/script>/g, '');
}

function render(path) {
  const r = cli(['render', path, '--fragment', '--no-embed', '--quiet']);
  return r.code === 0 ? documentPart(r.stdout) : null;
}

// ─── reading a source: its canonical tree, and (when asked) its render ────────

const norm = (s) => s.replace(/\s+/g, ' ').trim();

/** A source file: the canonical tree it reads as, and its eHTML render, made only when asked. */
function source(path) {
  let html;
  return {
    gate: liftToCanonicalMdast(readFileSync(path, 'utf8')),
    html: () => (html === undefined ? (html = render(path) ?? '') : html),
  };
}

/** The words a node holds, whatever its shape. */
function wordsOf(node) {
  if (node == null) return '';
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map(wordsOf).join(' ');
  // A comment (`html`) holds its words in its value, as code does.
  if (['text', 'inlineCode', 'code', 'math', 'inlineMath', 'html'].includes(node.type)) return node.value ?? '';
  let out = typeof node.content === 'string' ? node.content : '';
  for (const key of ['children', 'content']) if (Array.isArray(node[key])) out += ' ' + node[key].map(wordsOf).join(' ');
  return out;
}

/** What a selector sees of a canonical tree node: its name, classes and attributes. */
function enscribeView(node) {
  if (node?.type === 'enscribeTag') {
    const attrs = new Map();
    for (const [k, v] of Object.entries(node.kwargs ?? {})) attrs.set(k, String(v));
    for (const [k, v] of Object.entries(node.booleans ?? {})) attrs.set(k, String(v));
    const names = (VOCABULARY[node.tagname]?.enscribe_attributes?.positional ?? []).map((p) => p.name);
    (node.positional ?? []).forEach((v, i) => { if (names[i]) attrs.set(names[i], String(v)); });
    if (node.id) attrs.set('id', String(node.id));
    return { name: node.tagname, classes: node.classes ?? [], attrs };
  }
  const name = MDAST_ELEMENT[node?.type];
  if (!name) return null;
  const attrs = new Map();
  for (const [k, v] of Object.entries(node)) if (['string', 'number', 'boolean'].includes(typeof v) && k !== 'type' && k !== 'value') attrs.set(k, String(v));
  // A list's `marker=` is kept as its style (notes/specs/lists.md): read it back as the attribute.
  const marker = /list-style-type:\s*([\w-]+)/.exec(node.data?.hProperties?.style ?? '');
  if (node.type === 'list' && marker) attrs.set('marker', marker[1]);
  return { name, classes: [], attrs };
}

/** Names match, counting an alias as its target (they share one vocabulary entry). */
function sameName(a, b) {
  return a === b || (VOCABULARY[a] !== undefined && VOCABULARY[a] === VOCABULARY[b]);
}


function* walkTree(node) {
  if (!node || typeof node !== 'object') return;
  yield node;
  for (const key of ['children', 'content']) if (Array.isArray(node[key])) for (const c of node[key]) yield* walkTree(c);
}

/**
 * How often a source holds a construct: in its canonical tree; or, for a selector that is only a
 * name and is found nowhere in that tree, as an element of that name in its eHTML render (an
 * element the pipeline makes).
 */
function countIn(src, sel) {
  let n = 0;
  for (const x of walkTree(src.gate)) if (meetsSelector(sel, enscribeView(x))) n++;
  if (n > 0 || sel.classes.length > 0 || sel.attrs.length > 0) return n;
  const names = [sel.name, ...Object.keys(VOCABULARY).filter((k) => k !== sel.name && sameName(k, sel.name))];
  for (const name of names) n += (src.html().match(new RegExp(`<${name}[\\s>/]`, 'g')) ?? []).length;
  return n;
}

/** The node of the canonical tree a selector names, for its words (null where only the render has it). */
function findIn(src, sel) {
  for (const x of walkTree(src.gate)) if (meetsSelector(sel, enscribeView(x))) return x;
  return null;
}

/** No node of the tree holds exactly these words and nothing else: nothing wraps them. */
function wrapsExactly(tree, words, elementsOnly) {
  for (const n of walkTree(tree)) {
    if (elementsOnly && !(n.type === 'enscribeTag' || n.name)) continue;
    if (n.name === '#root' || ['text', 'root', 'paragraph'].includes(n.type)) continue;
    if (n.type === 'enscribeTag' && ['p', 'article', 'article-body', 'book', 'book-body'].includes(n.tagname)) continue;
    if (norm(n.text ?? wordsOf(n)) === words) return true;
  }
  return false;
}

// ─── the other format's XML ───────────────────────────────────────────────────

/** Parse XML into { name, attrs, children, text }, or null when it is not XML. */
function parseXml(xml) {
  const root = { name: '#root', attrs: new Map(), children: [], text: '', parent: null, words: new Set(), wordList: [] };
  const stack = [root];
  const parser = new SaxesParser({ xmlns: false });
  let failed = false;
  parser.on('error', () => { failed = true; });
  parser.on('opentag', (t) => {
    const el = { name: t.name, attrs: new Map(Object.entries(t.attributes)), children: [], text: '', parent: stack[stack.length - 1], words: new Set(), wordList: [] };
    stack[stack.length - 1].children.push(el);
    stack.push(el);
  });
  parser.on('closetag', () => { stack.pop(); });
  // Words are taken text node by text node, so two elements' words never run together.
  const addText = (s) => { const ws = wordsIn(s); for (const el of stack) { el.text += s; for (const w of ws) { el.words.add(w); el.wordList.push(w); } } };
  parser.on('text', addText);
  parser.on('cdata', addText);
  try { parser.write(xml).close(); } catch { failed = true; }
  return failed ? null : root;
}
function* walkXml(el) { yield el; for (const c of el.children) yield* walkXml(c); }
const xmlView = (el) => ({ name: el.name, classes: (el.attrs.get('class') ?? '').split(/\s+/).filter(Boolean), attrs: el.attrs });
const xmlElements = (root, sel) => (root ? [...walkXml(root)].filter((el) => el.name !== '#root' && meetsSelector(sel, xmlView(el))) : []);

// ─── the word rule (notes/specs/interchange.md, "The guard"; the ruling on Q7) ─────

const wordsIn = (s) => String(s ?? '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** The construct's own words: those every occurrence of which, in the whole, is inside it. */
function ownWords(inside, whole) {
  const count = (list) => list.reduce((m, w) => m.set(w, (m.get(w) ?? 0) + 1), new Map());
  const a = count(inside);
  const b = count(whole);
  return [...a.keys()].filter((w) => a.get(w) === b.get(w));
}

/** The inner HTML of each element of this name in a render, nesting-aware; and a render's words. */
function renderInner(html, name) {
  const out = [];
  const open = new RegExp(`<${name}(?=[\\s>/])[^>]*>`, 'g');
  while (open.exec(html)) {
    const tag = new RegExp(`<(/?)${name}(?=[\\s>/])[^>]*>`, 'g');
    tag.lastIndex = open.lastIndex;
    let level = 1;
    for (let t = tag.exec(html); t; t = tag.exec(html)) {
      level += t[1] ? -1 : 1;
      if (level === 0) { out.push(html.slice(open.lastIndex, t.index)); break; }
    }
  }
  return out;
}
const htmlWords = (html) => wordsIn(html.replace(/<[^>]*>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' '));

/** The elements of a canonical tree (every node a selector can name), each with its parent and words. */
function treeElements(tree) {
  const out = [];
  const visit = (n, parent) => {
    if (!n || typeof n !== 'object') return;
    const view = enscribeView(n);
    let here = parent;
    if (view) { here = { name: view.name, view, parent, words: new Set(wordsIn(wordsOf(n))) }; out.push(here); }
    for (const key of ['children', 'content']) if (Array.isArray(n[key])) for (const c of n[key]) visit(c, here);
  };
  visit(tree, null);
  return out;
}
const isUnder = (e, t) => { for (let p = e; p; p = p.parent) if (p === t) return true; return false; };
const depthOf = (e) => { let d = 0; for (let p = e.parent; p; p = p.parent) d++; return d; };

/**
 * The rule for one instance of the construct: at least one of its own words that reach the output
 * stands inside a target; and, of its own words inside that target, the lowest element holding
 * them all is the target or one directly inside it. null when it holds; otherwise why not.
 */
function wordRule(elements, isTarget, own, target) {
  const reached = own.filter((w) => elements.some((e) => e.words.has(w)));
  if (reached.length === 0) return `none of the construct's own words (${own.slice(0, 4).join(', ')}) is in the output`;
  let why = `none of the construct's own words (${reached.slice(0, 4).join(', ')}) stands inside a ${target}`;
  for (const t of elements) {
    if (!isTarget(t)) continue;
    const held = reached.filter((w) => t.words.has(w));
    if (held.length === 0) continue;
    let low = t;
    for (const e of elements) if (isUnder(e, t) && depthOf(e) > depthOf(low) && held.every((w) => e.words.has(w))) low = e;
    if (low === t || low.parent === t) return null;
    why = `the construct's words stand inside a ${target}, but the lowest element holding them all, ${low.name}, is further down than one element inside it`;
  }
  return why;
}

/** The rule where the target exists only in a render: its first half, read in the render's text. */
function wordRuleInRender(html, name, own) {
  const all = new Set(htmlWords(html));
  const reached = own.filter((w) => all.has(w));
  if (reached.length === 0) return `none of the construct's own words (${own.slice(0, 4).join(', ')}) is in what comes back`;
  return renderInner(html, name).some((inner) => { const ws = new Set(htmlWords(inner)); return reached.some((w) => ws.has(w)); })
    ? null : `none of the construct's own words (${reached.slice(0, 4).join(', ')}) stands inside a ${name} (read in the render)`;
}

/** Each instance of an export row's construct, as its own words: from the canonical tree, or, for
 *  a construct only the pipeline makes, from the render. */
function exportInstances(src, fromSel) {
  const whole = wordsIn(wordsOf(src.gate));
  const nodes = [...walkTree(src.gate)].filter((x) => meetsSelector(fromSel, enscribeView(x)));
  if (nodes.length > 0) return nodes.map((n) => ownWords(wordsIn(wordsOf(n)), whole));
  if (fromSel.classes.length > 0 || fromSel.attrs.length > 0) return [];
  const html = src.html();
  return renderInner(html, fromSel.name).map((inner) => ownWords(htmlWords(inner), htmlWords(html)));
}

/**
 * Hold one (row, check) pair to the word rule: it holds when it holds for one instance. A pair on
 * the list (WORD_RULE_LIST) is held by counting alone, and fails if the rule now holds it.
 */
function applyWordRule(key, check, instances, evaluate, broken) {
  if (countingPairs) WORD_RULE_SEEN.add(`${key} ${check}`);
  const usable = instances.filter((own) => own.length > 0);
  let why = usable.length === 0 ? 'the construct has no words of its own' : null;
  if (usable.length > 0) {
    for (const own of usable) { why = evaluate(own); if (why === null) break; }
  }
  const listed = WORD_RULE_LIST[key]?.[check];
  if (countingPairs && why === null && !listed) WORD_RULE_HELD.add(`${key} ${check}`);
  if (countingPairs && why !== null && !listed) WORD_RULE_FAILING.add(`${key} ${check}`);
  // The list's own truth is checked apart from the row: the registry, which excuses a failing
  // (row, check), must not excuse a wrong entry on the list.
  if (listed) {
    if (!countingPairs) return;
    if (why === null) WORD_LIST_PROBLEMS.push(`${key} [${check}] is on the word rule's list (${listed}), and the rule holds it: delete it from the list`);
    // W1 is a fact the guard can see: a construct listed as having no words of its own must have none.
    else if (listed === 'W1' && usable.length > 0) WORD_LIST_PROBLEMS.push(`${key} [${check}] is on the word rule's list as having no words of its own (W1), and the construct has words of its own`);
  } else if (why !== null) {
    broken[check].push(`the word rule: ${why}`);
  }
}

// ─── one row ──────────────────────────────────────────────────────────────────

/** The row's example in its frame: a frame of the row's own file (an inherited row keeps the
 *  frames of the file it comes from). A function replacer, so that `$$` in an example stays. */
function framed(table, direction, row, example = row.example) {
  const frames = (row.inherited ? INTERCHANGE[row.inherited] : table).frames;
  return frames[direction][row.frame].replace('{example}', () => example);
}

/** `to` (or `back`) holds against the bare frame: more often than there, or at all when the bare
 *  frame itself holds the row's construct. A bare frame with no output counts as zero. */
const enough = (n, base, inFrame) => (inFrame ? n > 0 : n > base);

/** The choice check: `count(selector, output)` and `count(selector, bare frame's output)`. */
function checkChoice(table, row, count, countBare, inFrame, broken) {
  if (!row.choice) return;
  if (countingPairs) CHOICES_HELD.add(`${table.format} ${row.choice}`);
  const c = table.choices?.[row.choice];
  if (!c) { broken.choice.push(`the choice ${row.choice} is not in the table`); return; }
  for (const [key, o] of Object.entries(c.options)) {
    const n = count(o.selectors.writes);
    const base = countBare(o.selectors.writes);
    if (key === c.default) {
      if (!enough(n, base, inFrame)) broken.choice.push(`the default, ${key}, writes ${o.writes}, and there is none in the output`);
    } else if (n > base) {
      broken.choice.push(`${o.writes} is in the output: the option ${key} writes it, not the default (${c.default})`);
    }
  }
}

function checkExportRow(table, conv, row, dir, bare) {
  const broken = Object.fromEntries(CHECKS.map((c) => [c, []]));
  const probe = join(dir, 'probe.emd');
  writeFileSync(probe, framed(table, 'export', row));
  const src = source(probe);
  const frame = bare(row);

  // from
  const fromSel = row.selectors.from;
  if (countIn(src, fromSel) === 0) { broken.from.push(`the example holds no ${row.from}`); return broken; }
  const inFrame = frame.whole === true || (frame.src !== null && countIn(frame.src, fromSel) > 0);
  const words = norm(wordsOf(findIn(src, fromSel)));

  // converter
  const out = join(dir, `export.${conv.extension}`);
  const ex = cli([conv.exportCommand, probe, '-o', out, '--quiet']);
  if (ex.code !== 0) {
    if (row.disposition !== 'none') broken.converter.push(`${conv.exportCommand} refused it (${norm(ex.stderr).slice(0, 120)})`);
    return broken;
  }
  const root = parseXml(readFileSync(out, 'utf8'));

  // valid
  const diagnostic = conv.validate ? conv.validate(out) : null;
  if (diagnostic !== null) {
    const first = diagnostic.split('\n').find((l) => /error/.test(l)) ?? diagnostic.split('\n')[0];
    broken.valid.push(`the output is not valid: ${norm(first.replace(/^[^:]*:\d+: /, '')).slice(0, 150)}`);
  }

  // to
  if (row.disposition === 'none') {
    if (root && words && norm(root.text).includes(words)) broken.to.push(`a none row, and its words are in the output ("${words.slice(0, 60)}")`);
  } else if (row.to === 'text') {
    if (!words) broken.to.push('`to: text`, and the construct has no words');
    else if (!root || !norm(root.text).includes(words)) broken.to.push(`\`to: text\`, and its words are not in the output ("${words.slice(0, 60)}")`);
    else if (wrapsExactly(root, words, true)) broken.to.push(`\`to: text\`, and an element wraps exactly its words ("${words.slice(0, 60)}")`);
  } else if (!enough(xmlElements(root, row.selectors.to).length, xmlElements(frame.xml, row.selectors.to).length, inFrame)) {
    broken.to.push(`${row.to} is not in the output${root ? '' : ' (the output is not XML)'}`);
  }
  const key = `${table.format} export ${row.id}`;
  const instances = exportInstances(src, fromSel);
  if (row.disposition !== 'none' && row.to !== 'text') {
    const els = root ? [...walkXml(root)].filter((e) => e !== root) : [];
    applyWordRule(key, 'to', instances, (own) => wordRule(els, (e) => meetsSelector(row.selectors.to, xmlView(e)), own, row.to), broken);
  }

  // choice
  checkChoice(table, row, (sel) => xmlElements(root, sel).length, (sel) => xmlElements(frame.xml, sel).length, inFrame, broken);

  // round trip and back
  const rt = row['round-trip'];
  if (rt === undefined) return broken;
  const backPath = join(dir, 'back.emd');
  const im = cli([conv.importCommand, out, '--emd', '-o', backPath, '--quiet']);
  if (im.code !== 0 || !existsSync(backPath)) {
    if (rt !== 'none') broken['round trip'].push(`${conv.importCommand} gave nothing back (exit ${im.code})`);
    return broken;
  }
  const back = source(backPath);
  const same = src.html() === back.html();

  // An attribute that does not come back (notes/specs/interchange.md, "The four dispositions"): on a
  // row whose `from` tests an attribute or a class and whose round trip maps, "the same construct"
  // is the same element rendering the same; an attribute that stays behind is named in the row's
  // note. Checked where the round trip is not a registered failure, so that it is measured.
  if (rt === 'maps' && countingPairs && !KNOWN_FAILURES[`${table.format} export ${row.id}`]?.['round trip']) {
    const tests = [...fromSel.attrs.map((a) => ({ label: a.name, sel: { name: fromSel.name, classes: [], attrs: [a] } })),
      ...fromSel.classes.map((c) => ({ label: c, sel: { name: fromSel.name, classes: [c], attrs: [] } }))];
    for (const t of tests) {
      const comesBack = [...walkTree(back.gate)].some((x) => meetsSelector(t.sel, enscribeView(x)));
      const named = new RegExp(`\\b${t.label.replace(/[^\w-]/g, '')}\\b`, 'i').test(row.note ?? '');
      if (!comesBack && !named) NOTE_PROBLEMS.push(`${table.format} export ${row.id}: \`${t.label}\` of ${row.from} does not come back, and the row's note does not say so`);
    }
  }
  const ownElement = row.selectors.back && sameName(row.selectors.back.name, fromSel.name);
  if (rt === 'maps' && !same) broken['round trip'].push('`maps`, and the two documents do not render the same');
  if (rt === 'degrades' && same && ownElement) broken['round trip'].push(`\`degrades\`, and ${row.back} comes back and the two documents render the same`);
  if (rt === 'none') {
    if (words && norm(wordsOf(back.gate)).includes(words)) broken['round trip'].push(`none, and its words came back ("${words.slice(0, 60)}")`);
  } else if (row.back === 'text') {
    if (words && !norm(wordsOf(back.gate)).includes(words)) broken.back.push('`text`, and its words did not come back');
    else if (words && wrapsExactly(back.gate, words, false)) broken.back.push('`text`, and a node wraps exactly its words');
  } else if (!enough(countIn(back, row.selectors.back), frame.back ? countIn(frame.back, row.selectors.back) : 0, inFrame)) {
    broken.back.push(`no ${row.back} came back`);
  }
  if (rt !== 'none' && row.back !== 'text') {
    const backSel = row.selectors.back;
    const els = treeElements(back.gate);
    const inTree = els.some((e) => meetsSelector(backSel, e.view));
    const evaluate = inTree ? (own) => wordRule(els, (e) => meetsSelector(backSel, e.view), own, row.back)
      : backSel.classes.length === 0 && backSel.attrs.length === 0 ? (own) => wordRuleInRender(back.html(), backSel.name, own)
        : () => `no ${row.back} in the tree that comes back`;
    applyWordRule(key, 'back', instances, evaluate, broken);
  }
  return broken;
}

function checkImportRow(table, conv, row, dir, bare) {
  const broken = Object.fromEntries(CHECKS.map((c) => [c, []]));
  const probe = join(dir, `probe.${conv.extension}`);
  const text = framed(table, 'import', row);
  writeFileSync(probe, text);
  const frame = bare(row);

  // from
  const fromEls = xmlElements(parseXml(text), row.selectors.from);
  if (fromEls.length === 0) { broken.from.push(`the example holds no ${row.from}`); return broken; }
  const inFrame = frame.whole === true || xmlElements(frame.xml, row.selectors.from).length > 0;
  const words = norm(fromEls[0].text);

  // converter
  const backPath = join(dir, 'back.emd');
  const im = cli([conv.importCommand, probe, '--emd', '-o', backPath, '--quiet']);
  if (im.code !== 0 || !existsSync(backPath)) {
    if (row.disposition !== 'none') broken.converter.push(`${conv.importCommand} refused it (${norm(im.stderr).slice(0, 120)})`);
    return broken;
  }
  const got = source(backPath);
  const gotWords = norm(wordsOf(got.gate));

  // to
  if (row.disposition === 'none') {
    if (words && gotWords.includes(words)) broken.to.push(`a none row, and its words are in the output ("${words.slice(0, 60)}")`);
  } else if (row.to === 'text') {
    if (!words) broken.to.push('`to: text`, and the shape has no words');
    else if (!gotWords.includes(words)) broken.to.push(`\`to: text\`, and its words are not in the output ("${words.slice(0, 60)}")`);
    else if (wrapsExactly(got.gate, words, false)) broken.to.push(`\`to: text\`, and a node wraps exactly its words ("${words.slice(0, 60)}")`);
  } else if (!enough(countIn(got, row.selectors.to), frame.src ? countIn(frame.src, row.selectors.to) : 0, inFrame)) {
    broken.to.push(`no ${row.to} in the output`);
  }

  if (row.disposition !== 'none' && row.to !== 'text') {
    const srcRoot = parseXml(text);
    const instances = xmlElements(srcRoot, row.selectors.from).map((el) => ownWords(el.wordList, srcRoot.wordList));
    const toSel = row.selectors.to;
    const els = treeElements(got.gate);
    const inTree = els.some((e) => meetsSelector(toSel, e.view));
    const evaluate = inTree ? (own) => wordRule(els, (e) => meetsSelector(toSel, e.view), own, row.to)
      : toSel.classes.length === 0 && toSel.attrs.length === 0 ? (own) => wordRuleInRender(got.html(), toSel.name, own)
        : () => `no ${row.to} in the imported tree`;
    applyWordRule(`${table.format} import ${row.id}`, 'to', instances, evaluate, broken);
  }

  // choice
  checkChoice(table, row, (sel) => countIn(got, sel), (sel) => (frame.src ? countIn(frame.src, sel) : 0), inFrame, broken);
  return broken;
}

// ─── the table of Pandoc's tree ───────────────────────────────────────────────

// PANDOC'S TEXT (notes/specs/interchange.md, "The table of Pandoc's tree"): the kinds of node with no
// row, each with its reason. The list only shrinks: a kind here that has a row, or that no stored
// tree holds any more, fails.
const TEXT_KINDS_REASONS = { T1: "Pandoc's text: the words themselves, as character data is in XML" };
const TEXT_KINDS = { Str: 'T1', Space: 'T1', SoftBreak: 'T1' };

// The probe's bibliography, written beside each example with the image (as elephant.png is for JATS).
const PROBE_BIB = '@article{probe2024, title={A Probe}, author={Probe, Ada}, journal={Probes}, year={2024}}\n@article{other2023, title={Another Probe}, author={Other, Bea}, journal={Probes}, year={2023}}\n';

let ROW_TREES = null;
const rowTrees = () => (ROW_TREES ??= readRowTrees());
const rowKinds = (table) => new Set((table.import ?? []).map((r) => r.selectors.from.name));

/** The Pandoc tree of a row's framed example (`example` '' for the bare frame): the stored tree,
 *  or, for a `tree` frame, the frame itself, read as it stands. */
function pandocTreeOf(table, row, example) {
  if (readerOfFrame(row.frame) === null) return JSON.parse(framedPandocExample(table, row.frame, example));
  // `treeOf`, on a row the guard changed to something false: the stored tree of another row.
  const key = example === '' ? `frame ${row.frame}` : `row ${row.treeOf ?? row.id}`;
  const rec = rowTrees()[key];
  if (!rec) throw new Error(`no stored tree for ${key}: make them with node packages/cli/test/make-pandoc-trees.mjs --rows`);
  return rec.tree;
}

/** The tests of a selector that set a value (`.class`, `[attr=value]`); a presence test is not one. */
const valueTests = (sel) => [...sel.classes.map((c) => `.${c}`), ...sel.attrs.filter((a) => a.op === '=').map((a) => `[${a.name}=${a.value}]`)];
const isMainRow = (r) => r.selectors.from.classes.length === 0 && r.selectors.from.attrs.length === 0 && r.variant === undefined;

/**
 * Whether a row decides the element of a node of its kind, or adds to the main row's
 * (notes/specs/interchange.md, "How rows combine on one node").
 */
function decides(row, main) {
  if (row === main) return true;
  if (!row.to || !main.to || row.to === 'text' || main.to === 'text') return true;
  const a = row.selectors.to;
  const b = main.selectors.to;
  if (!sameName(a.name, b.name)) return true;
  const mine = new Set(valueTests(a));
  return !valueTests(b).every((t) => mine.has(t));
}

/**
 * A node of a Pandoc tree meets a row's `from` selector, by its view. A main row is met only by a node no
 * more specific deciding row of its kind meets (a variant's case is decided by the importer, so here
 * only rows without one: part 3a counts the cases); `Block` / `Inline` meet a node of that family
 * whose kind has no row and is not Pandoc's text.
 */
function meetsPandoc(row, { node, family }, kinds, table) {
  const sel = row.selectors.from;
  if (sel.name === 'Block' || sel.name === 'Inline') return family === sel.name && !kinds.has(node.t) && !TEXT_KINDS[node.t];
  const view = pandocView(node);
  if (!meetsSelector(sel, view)) return false;
  if (!isMainRow(row)) return true;
  const rows = (table.import ?? []).filter((r) => r.selectors.from.name === sel.name);
  return !rows.some((r) => r.id !== row.id && r.variant === undefined && decides(r, row) && meetsSelector(r.selectors.from, view));
}

/** The words of a Pandoc node, or of a whole tree. */
function pandocText(x) {
  if (Array.isArray(x)) return x.map(pandocText).join(' ');
  if (!x || typeof x !== 'object') return '';
  switch (x.t) {
    case 'Str': case 'MetaString': return String(x.c);
    case 'Space': case 'SoftBreak': case 'LineBreak': return ' ';
    case 'Code': case 'Math': case 'RawInline': case 'CodeBlock': case 'RawBlock': return String(x.c[1]);
    case 'Meta': return pandocText(x.value);
    // A citation's own words are its items' prefixes and suffixes (its locators among them), not its
    // keys, nor the citation as the reader saw it written, which the pipeline prints again.
    case 'Cite': return x.c[0].map((cit) => `${pandocText(cit.citationPrefix)} ${pandocText(cit.citationSuffix)}`).join(' ');
    default:
  }
  let out = '';
  for (const v of Object.values(x.t === undefined ? x : { c: x.c })) if (v && typeof v === 'object') out += ` ${pandocText(v)}`;
  return out;
}

/**
 * A tree through the command line's own path after Pandoc: the importer (with the bibliography the
 * command finds), then writeImported, what `import --emd` writes. The reports are what the importer
 * hands the diagnostics seam.
 */
function pandocRun(table, row, example, dir) {
  writeFileSync(join(dir, 'probe.bib'), PROBE_BIB);
  writeFileSync(join(dir, 'probe.png'), PNG);
  const ast = pandocTreeOf(table, row, example);
  const input = join(dir, 'probe.md');
  const reports = [];
  const tree = convertPandoc(structuredClone(ast), { bibtex: findBibtex(input, ast.meta), onDropped: (what) => reports.push(String(what)) });
  const out = join(dir, 'back.emd');
  const file = new VFile({ path: input });
  writeFileSync(out, writeImported(tree, file, null));
  // What the run puts on the file as it writes (the serializer's account) is reported too: a loss
  // there is a loss no row's words say.
  for (const m of file.messages) reports.push(`${m.ruleId ?? m.source ?? 'message'}: ${m.reason}`);
  return { ast, src: source(out), reports };
}

function checkPandocRow(table, row, dir, bare) {
  const broken = Object.fromEntries(CHECKS.map((c) => [c, []]));
  const kinds = rowKinds(table);
  const frame = bare(row);

  // from: the nodes that take the row. Where the rows map the kind, the importer says which rows each
  // node takes, its cases decided (convertPandoc's onTaken); LIFESPAN: for the kinds part 3b moves,
  // the nodes whose view meets the row, its case not decided.
  const fromSel = row.selectors.from;
  const ast = pandocTreeOf(table, row, row.example);
  const byRows = PANDOC_KINDS_BY_ROWS.has(fromSel.name);
  const taking = (tree) => {
    if (!byRows) return [...pandocNodes(tree)].filter((x) => meetsPandoc(row, x, kinds, table));
    const out = [];
    convertPandoc(structuredClone(tree), { onDropped: () => {},
      onTaken: (node, t) => {
        // The importer says which rows the node takes; the row's `from`, as given, must also see it.
        if ((t.deciding.id === row.id || t.adding.some((r) => r.id === row.id)) && meetsSelector(fromSel, pandocView(node))) out.push({ node });
      } });
    return out;
  };
  const nodes = taking(ast);
  if (nodes.length === 0) { broken.from.push(`the example holds no ${row.from}${row.variant ? ` whose case holds ("${row.variant}")` : ' that takes the row'}`); return broken; }
  const inFrameN = taking(frame.ast).length;
  const inFrame = inFrameN > 0;
  // A main row's example meets no row with a case of its kind, so every case has an example on which
  // it does not hold (notes/specs/interchange.md, "The table of Pandoc's tree").
  if (byRows && isMainRow(row)) {
    const cased = new Set();
    convertPandoc(structuredClone(ast), { onDropped: () => {}, onTaken: (node, t) => {
      if (node.t !== fromSel.name) return;
      for (const r of [t.deciding, ...t.adding]) if (r.variant !== undefined) cased.add(r.id);
    } });
    if (cased.size) broken.from.push(`the main row's example meets ${[...cased].join(', ')}, a row with a case of its kind`);
  }

  // converter
  let run;
  try { run = pandocRun(table, row, row.example, dir); } catch (e) { broken.converter.push(`the importer threw (${e?.message ?? e})`); return broken; }
  const got = run.src;
  const words = norm(pandocText(nodes[0].node));
  const gotWords = norm(wordsOf(got.gate));

  // to
  if (row.disposition === 'none') {
    if (words && gotWords.includes(words)) broken.to.push(`a none row, and its words are in the output ("${words.slice(0, 60)}")`);
  } else if (row.to === 'text') {
    if (!words) broken.to.push('`to: text`, and the shape has no words');
    else if (!gotWords.includes(words)) broken.to.push(`\`to: text\`, and its words are not in the output ("${words.slice(0, 60)}")`);
    else if (wrapsExactly(got.gate, words, false)) broken.to.push(`\`to: text\`, and a node wraps exactly its words ("${words.slice(0, 60)}")`);
  } else if (!enough(countIn(got, row.selectors.to), countIn(frame.src, row.selectors.to), inFrame)) {
    broken.to.push(`no ${row.to} in the output`);
  }
  if (row.disposition !== 'none' && row.to !== 'text') {
    const whole = wordsIn(pandocText(ast));
    const instances = nodes.map((x) => ownWords(wordsIn(pandocText(x.node)), whole));
    const toSel = row.selectors.to;
    const els = treeElements(got.gate);
    const inTree = els.some((e) => meetsSelector(toSel, e.view));
    // A target that holds no words at all in the canonical tree has its words made by the pipeline (a
    // citation prints from the library, with its items' prefixes and locators): for it alone, the
    // rule's first half is read in the render (notes/specs/interchange.md, "The guard").
    const targets = els.filter((e) => meetsSelector(toSel, e.view));
    const wordless = targets.length > 0 && targets.every((e) => e.words.size === 0);
    const inTreeRule = (own) => {
      const why = wordRule(els, (e) => meetsSelector(toSel, e.view), own, row.to);
      if (why === null || !wordless) return why;
      return wordRuleInRender(got.html(), toSel.name, own) === null ? null : why;
    };
    const evaluate = inTree ? inTreeRule
      : toSel.classes.length === 0 && toSel.attrs.length === 0 ? (own) => wordRuleInRender(got.html(), toSel.name, own)
        : () => `no ${row.to} in the imported tree`;
    applyWordRule(`${table.format} import ${row.id}`, 'to', instances, evaluate, broken);
  }

  // report: what the run reports, the bare frame's reports set aside
  const own = [...run.reports];
  for (const r of frame.reports) { const i = own.indexOf(r); if (i >= 0) own.splice(i, 1); }
  const messages = new Set((table.import ?? []).map((r) => r.message).filter(Boolean));
  const stray = own.filter((r) => !messages.has(r));
  if (stray.length && row.disposition !== 'maps') broken.report.push(`the run reports what is no row's message: ${JSON.stringify(stray.slice(0, 2)).slice(0, 140)}`);
  if (row.disposition === 'maps') {
    if (own.length) broken.report.push(`a maps row, and the run reports ${JSON.stringify(own.slice(0, 2)).slice(0, 140)}`);
  } else {
    const n = own.filter((r) => r === row.message).length;
    // Each node that takes the row says it once; a `summary` row once a run. LIFESPAN: for the kinds
    // part 3b moves, a variant row's case is not decided yet, and its example holds it once.
    const want = row.report === 'summary' ? 1 : !byRows && row.variant !== undefined ? 1 : nodes.length - inFrameN;
    if (n !== want) broken.report.push(`its message is reported ${n} time${n === 1 ? '' : 's'}, not ${want}${own.length ? `; the run reports ${JSON.stringify(own.slice(0, 2)).slice(0, 140)}` : ''}`);
  }
  return broken;
}

/**
 * The stored trees of the table of Pandoc's tree, held to its framed examples (and to a fresh run,
 * where this machine has the Pandoc that made them); and every kind of node in any stored tree
 * (the read-back corpus's and the rows') held to the rows. The problems, as messages.
 */
function checkPandocTrees(table) {
  const problems = [];
  const trees = rowTrees();
  const jobs = rowTreeJobs(table);
  const here = pandocVersion();
  const notCompared = {};
  for (const job of jobs) {
    const rec = trees[job.key];
    if (!rec) { problems.push(`${job.key} has no stored tree`); continue; }
    if (rec['source-sha256'] !== textSha256(job.text)) { problems.push(`${job.key}: its framed example changed after its tree was made`); continue; }
    if (rec.from !== job.reader) { problems.push(`${job.key}: its tree was read with -f ${rec.from}, and its frame is read with -f ${job.reader}`); continue; }
    if (rec.pandoc !== here) { notCompared[rec.pandoc] = (notCompared[rec.pandoc] ?? 0) + 1; continue; }
    if (JSON.stringify(makeTextTree(job.text, job.reader).tree) !== JSON.stringify(rec.tree)) problems.push(`${job.key}: Pandoc ${here} gives another tree now`);
  }
  const keys = new Set(jobs.map((j) => j.key));
  for (const key of Object.keys(trees)) if (!keys.has(key)) problems.push(`${key}: a stored tree for no row or frame of the table`);
  for (const [version, n] of Object.entries(notCompared)) {
    console.log(`interchange rows: ${n} stored trees of the table of Pandoc's tree were made with Pandoc ${version}; this machine has ${here ? `Pandoc ${here}` : 'no Pandoc'}: not compared with a fresh run`);
  }

  const kinds = rowKinds(table);
  for (const kind of PANDOC_KINDS) {
    if (!kinds.has(kind) && !TEXT_KINDS[kind]) problems.push(`the kind ${kind} of Pandoc's schema has no row of the table of Pandoc's tree, and is not Pandoc's text`);
  }
  const seen = new Map();
  const sources = [
    ...storedTrees().map((path) => [path.slice(path.indexOf('fixtures/'), -TREE_SUFFIX.length), JSON.parse(readFileSync(path, 'utf8')).tree]),
    ...Object.entries(trees).map(([key, rec]) => [key, rec.tree]),
  ];
  for (const [where, tree] of sources) for (const { node } of pandocNodes(tree)) if (!seen.has(node.t)) seen.set(node.t, where);
  for (const [kind, where] of seen) {
    if (!kinds.has(kind) && !TEXT_KINDS[kind]) problems.push(`the kind ${kind} (in ${where}) has no row of the table of Pandoc's tree, and is not Pandoc's text`);
    if (kind !== 'Meta' && !PANDOC_KINDS.includes(kind)) problems.push(`the kind ${kind} (in ${where}) is not in the importer's schema of Pandoc's tree (PANDOC_CONTENT in pandoc-import.js): what it holds is not read`);
  }
  for (const [kind, reason] of Object.entries(TEXT_KINDS)) {
    if (!TEXT_KINDS_REASONS[reason]) problems.push(`${kind}: the reason ${reason} is not one of TEXT_KINDS_REASONS`);
    if (kinds.has(kind)) problems.push(`${kind} has a row of its own now: delete it from TEXT_KINDS`);
    if (!seen.has(kind)) problems.push(`${kind} is in no stored tree: delete it from TEXT_KINDS`);
  }
  const withRow = [...seen.keys()].filter((k) => kinds.has(k)).length;
  console.log(`pandoc's kinds: ${PANDOC_KINDS.length} in the schema, ${seen.size} in ${sources.length} stored trees (with the metadata's); ${withRow} found with a row, ${seen.size - withRow} Pandoc's text (${Object.keys(TEXT_KINDS).join(', ')})`);
  return problems;
}

// ─── the guard ────────────────────────────────────────────────────────────────

/**
 * The importer's checks on loading the table of Pandoc's tree (notes/specs/interchange.md, "How rows
 * combine on one node" and "The table of Pandoc's tree"), each held by a table changed to something
 * false: the importer must refuse it, naming the rows. The real table loads, or the importer could not
 * be imported at all.
 */
function checkImporterLoad() {
  const rows = INTERCHANGE.pandoc.import;
  const kinds = new Set(rows.filter((r) => r.variant !== undefined && PANDOC_CASES[r.id]).map((r) => r.selectors.from.name));
  const row = (id) => rows.find((r) => r.id === id);
  const refuses = (label, table, cases, names) => {
    let message = null;
    try { loadPandocRows(table, cases, kinds); } catch (e) { message = e.message; }
    assert.ok(message !== null, `interchange rows: the importer loads a table with ${label}`);
    for (const n of names) assert.ok(message.includes(n), `interchange rows: the importer refuses ${label}, but does not name ${n}: ${message}`);
  };
  // Two deciding rows of one rank, deciding differently, whose selectors do not exclude each other.
  const header2 = row('header-2');
  refuses('a tie between two deciding rows', [...rows, { ...header2, id: 'header-2-false', to: 'sub-sub-section',
    selectors: { ...header2.selectors, to: { name: 'sub-sub-section', classes: [], attrs: [] } } }], PANDOC_CASES, ['header-2', 'header-2-false']);
  // Two rows with cases, of different ranks, deciding differently: a case cannot be shown to exclude another.
  const nested = row('header-nested');
  refuses('two rows with cases that decide differently', [...rows, { ...nested, id: 'header-probe-false', from: 'Header.probe', to: 'hr',
    selectors: { from: { name: 'Header', classes: ['probe'], attrs: [] }, to: { name: 'hr', classes: [], attrs: [] } } }],
  { ...PANDOC_CASES, 'header-probe-false': () => true }, ['header-nested', 'header-probe-false']);
  // Two rows of one rank deciding one element with different dispositions: the order would decide whether a loss is reported.
  refuses('two rows of one rank with different dispositions', [...rows, { ...nested, id: 'header-nested-false', disposition: 'maps', message: undefined }],
    { ...PANDOC_CASES, 'header-nested-false': () => true }, ['header-nested', 'header-nested-false']);
  // Two adding rows setting one attribute to different values.
  const unnumbered = row('header-unnumbered');
  refuses('two adding rows that set one attribute differently', [...rows, { ...unnumbered, id: 'header-numbered-false', from: 'Header.numbered',
    to: 'section[numbered=true]', selectors: { from: { name: 'Header', classes: ['numbered'], attrs: [] },
      to: { name: 'section', classes: [], attrs: [{ name: 'numbered', op: '=', value: 'true' }] } } }], PANDOC_CASES, ['header-unnumbered', 'header-numbered-false']);
  // A row with a case the importer has none for; a case that names no such row.
  const { 'header-nested': _nested, ...withoutNested } = PANDOC_CASES;
  refuses('a row with a case the importer does not have', rows, withoutNested, ['header-nested']);
  refuses('a case that names no row', rows, { ...PANDOC_CASES, 'header-sideways': () => true }, ['header-sideways']);
  // `[level>=4]` does not exclude `[level=5]`, nor another `>=`: two rows of one rank deciding
  // differently from header-deep tie.
  const deep = row('header-deep');
  const deciding = (id, from, attr) => ({ ...header2, id, from, to: 'sub-section',
    selectors: { from: { name: 'Header', classes: [], attrs: [attr] }, to: { name: 'sub-section', classes: [], attrs: [] } } });
  assert.ok(deep && deep.selectors.from.attrs[0]?.op === '>=', 'interchange rows: the table has the row header-deep, Header[level>=4]');
  refuses('a row of `[level=5]` beside `[level>=4]`, deciding differently', [...rows, deciding('header-5-false', 'Header[level=5]', { name: 'level', op: '=', value: '5' })],
    PANDOC_CASES, ['header-deep', 'header-5-false']);
  refuses('a row of `[level>=6]` beside `[level>=4]`, deciding differently', [...rows, deciding('header-6-false', 'Header[level>=6]', { name: 'level', op: '>=', value: '6' })],
    PANDOC_CASES, ['header-deep', 'header-6-false']);
  // Selectors that exclude each other do not tie: the real table loads, with header-2 (`=2`), header-3
  // (`=3`) and header-deep (`>=4`) of one rank, each deciding differently from the others.
  const decisionOf = (r) => `${r.to} ${r.disposition}`;
  assert.ok(new Set([row('header-2'), row('header-3'), deep].map(decisionOf)).size === 3,
    'interchange rows: header-2, header-3 and header-deep decide three different things, so only their selectors keep them from tying');
  loadPandocRows(rows, PANDOC_CASES, kinds);
  console.log('PASS: the importer refuses a table of Pandoc\'s tree with a tie (of one rank, between cases, of dispositions, or of `>=` beside `=` at or above it and beside another `>=`), a missing case or a stray case, naming the rows; `>=4` excludes `=2` and `=3`');
}

/**
 * How rows combine on one node, run (notes/specs/interchange.md, "How rows combine on one node"): the
 * spec's worked example, `## Methods {.unnumbered key="value"}`, meets four rows and takes three; the
 * same heading inside a block quote becomes a paragraph, which takes no `numbered`.
 */
function checkCombination() {
  const message = (id) => INTERCHANGE.pandoc.import.find((r) => r.id === id).message;
  const heading = { t: 'Header', c: [2, ['methods', ['unnumbered'], [['key', 'value']]], [{ t: 'Str', c: 'Methods' }]] };
  const run = (blocks) => {
    const reports = [];
    const taken = [];
    const tree = convertPandoc({ meta: {}, blocks }, { onDropped: (m) => reports.push(m),
      onTaken: (node, t) => { if (node.t === 'Header') taken.push([t.deciding.id, ...t.adding.map((r) => r.id).sort()]); } });
    return { tree, reports, taken };
  };
  const flow = run([heading]);
  assert.deepEqual(flow.taken, [['header-2', 'header-attributes', 'header-unnumbered']],
    'interchange rows: the worked example takes header-2, header-unnumbered and header-attributes, and not header');
  const el = flow.tree.children[0];
  assert.ok(el.type === 'enscribeTag' && el.tagname === 'sub-section' && el.booleans.numbered === false && el.id === 'methods',
    `interchange rows: the worked example is a <sub-section numbered=false> with its id: ${JSON.stringify(el).slice(0, 200)}`);
  assert.deepEqual(flow.reports, [message('header-attributes')], 'interchange rows: the worked example reports its lost attribute once, and nothing else');
  const quoted = run([{ t: 'BlockQuote', c: [heading] }]);
  assert.deepEqual(quoted.taken, [['header-nested', 'header-attributes', 'header-unnumbered']],
    'interchange rows: inside a block quote, header-nested decides');
  const p = quoted.tree.children[0].children[0];
  // It keeps its id, so it is the `<p>` tag, a paragraph that can hold one; it takes no `numbered`.
  assert.ok(p.type === 'enscribeTag' && p.tagname === 'p' && p.id === 'methods' && p.booleans?.numbered === undefined,
    `interchange rows: a heading inside a block quote is a paragraph keeping its id, with no numbered: ${JSON.stringify(p).slice(0, 200)}`);
  assert.deepEqual(quoted.reports, [message('header-nested'), message('header-attributes')].sort((a, b) => quoted.reports.indexOf(a) - quoted.reports.indexOf(b)),
    'interchange rows: a heading inside a block quote reports header-nested and header-attributes, once each');
  console.log('PASS: how rows combine, run: the worked example takes three of the four rows it meets; inside a quotation, a paragraph');
}

export function run_tests() {
  checkImporterLoad();
  checkCombination();
  // A table must exist to be read: deleting the JATS table fails here.
  assert.ok(INTERCHANGE.jats?.export?.length > 0 && INTERCHANGE.jats?.import?.length > 0,
    'interchange rows: the JATS table, with an export list and an import list, is not in @enscribejs/ehtml/interchange');

  // The temporary map shrinks on its own: an entry whose node the gate now rewrites fails.
  for (const gap of GATE_GAPS) {
    const types = new Set([...walkTree(liftToCanonicalMdast(gap.probe))].map((n) => n.type));
    assert.ok(types.has(gap.type),
      `interchange rows: the gate now rewrites a Markdown ${gap.type} node; delete its GATE_GAPS entry (${gap.issue})`);
  }

  const work = mkdtempSync(join(tmpdir(), 'enscribe-interchange-'));
  const records = [];
  const counts = [];
  const falseRows = [];
  const listProblems = [];
  try {
    for (const [format, table] of Object.entries(INTERCHANGE)) {
      const conv = CONVERTERS[format];
      assert.ok(conv, `interchange rows: the ${format} table has no converter in this guard, so nothing runs its rows`);

      // The bare frame, run once per frame: an example of nothing. For an export frame: its
      // source, its XML, and what an import of that XML gives back. For an import frame: its XML
      // and what its import gives. A frame with no output (the empty `whole` frame) gives nulls.
      const bares = new Map();
      const bare = (direction) => (row) => {
        const key = `${direction} ${row.inherited ?? format}.${row.frame}`;
        if (bares.has(key)) return bares.get(key);
        if (framed(table, direction, row, '') === '') {
          // A frame that is only its example: there is nothing to compare against.
          bares.set(key, { whole: true, src: null, xml: null, back: null });
          return bares.get(key);
        }
        const dir = join(work, format, 'frames', key.replace(/[ .]/g, '-'));
        mkdirSync(dir, { recursive: true });
        let result;
        if (conv.bare) {
          result = conv.bare(table, row, dir);
        } else if (direction === 'export') {
          const probe = join(dir, 'probe.emd');
          writeFileSync(probe, framed(table, 'export', row, ''));
          const out = join(dir, `export.${conv.extension}`);
          const backPath = join(dir, 'back.emd');
          const ex = cli([conv.exportCommand, probe, '-o', out, '--quiet']);
          const im = ex.code === 0 ? cli([conv.importCommand, out, '--emd', '-o', backPath, '--quiet']) : { code: 1 };
          result = {
            src: source(probe),
            xml: ex.code === 0 ? parseXml(readFileSync(out, 'utf8')) : null,
            back: im.code === 0 && existsSync(backPath) ? source(backPath) : null,
          };
        } else {
          const probe = join(dir, `probe.${conv.extension}`);
          const text = framed(table, 'import', row, '');
          writeFileSync(probe, text);
          const backPath = join(dir, 'back.emd');
          const im = cli([conv.importCommand, probe, '--emd', '-o', backPath, '--quiet']);
          result = { xml: parseXml(text), src: im.code === 0 && existsSync(backPath) ? source(backPath) : null };
        }
        bares.set(key, result);
        return result;
      };

      if (format === 'pandoc') {
        const problems = checkPandocTrees(table);
        for (const line of problems) console.error(`  PANDOC TREES: ${line}`);
        assert.equal(problems.length, 0, `interchange rows: ${problems.length} problem(s) with the stored trees of the table of Pandoc's tree, or its kinds: remake the trees with node packages/cli/test/make-pandoc-trees.mjs --rows, or write the row`);
      }

      for (const f of FALSE_ROWS.filter((x) => x.format === format)) {
        const row0 = (table[f.direction] ?? []).find((r) => r.id === f.id);
        assert.ok(row0, `interchange rows: the false row ${f.label} names a row that is gone (${f.direction} ${f.id})`);
        const [table2, row2] = f.change(table, row0);
        const dir = join(work, format, 'false-rows', f.label);
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, 'elephant.png'), PNG);
        let broken;
        countingPairs = false;
        try {
          broken = conv.checkRow(table2, conv, row2, dir, bare(f.direction), f.direction);
        } catch (e) { broken = { [f.check]: [] }; }
        countingPairs = true;
        falseRows.push({ f, caught: broken[f.check] ?? [] });
      }

      for (const [direction, rows] of [['export', table.export ?? []], ['import', table.import ?? []]]) {
        for (const row of rows) {
          const dir = join(work, format, direction, row.id);
          mkdirSync(dir, { recursive: true });
          writeFileSync(join(dir, 'elephant.png'), PNG);
          let results;
          try {
            const broken = conv.checkRow(table, conv, row, dir, bare(direction), direction);
            // The `report` check is run only on a table whose converter prints from it.
            if (!conv.printsFromTable) delete broken.report;
            results = Object.fromEntries(Object.entries(broken).map(([check, list]) => [check, list.map((b) => `${check}: ${b}`)]));
          } catch (e) {
            results = { ...Object.fromEntries(CHECKS.map((c) => [c, []])), [THREW]: [`${THREW}: ${e?.message ?? e}`] };
          }
          records.push({ doc: `${format} ${direction} ${row.id}`, results });
        }
        if (rows.length) counts.push(`${rows.length} ${format} ${direction} rows`);
      }
      if (conv.importerLists) {
        const problems = checkImporterLists(format, table, conv.importerLists);
        listProblems.push(...problems.map((p) => `${format}: ${p}`));
        const total = new Set(Object.values(conv.importerLists).flatMap((set) => [...set])).size;
        console.log(`importer's lists (${format}): ${total} names; ${total - Object.keys(NAMES_WITHOUT_ROW[format] ?? {}).length} with an import row, ${Object.keys(NAMES_WITHOUT_ROW[format] ?? {}).length} on the list of names without one`);
      }
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }

  // A false row is run without the registry, to show that its check catches it. Where that (row, check)
  // is itself a registered failure, the same falsehood written into the table would not be seen: the
  // pair is expected to fail (notes/specs/interchange.md, "What running does not check").
  for (const { f, caught } of falseRows) {
    const hidden = KNOWN_FAILURES[`${f.format} ${f.direction} ${f.id}`]?.[f.check] ? `; but ${f.id} [${f.check}] is a registered failure, so written into the table it would not be seen` : '';
    console.log(`  ${caught.length ? 'caught' : 'MISSED'} ${f.label}: ${f.format} ${f.direction} ${f.id}, ${f.what}${caught.length ? ` (${caught[0].slice(0, 110)})` : `: no failure in the ${f.check} check`}${hidden}`);
  }
  judgeRegistry(records, {
    classes: CLASSES,
    knownFailures: KNOWN_FAILURES,
    words: {
      registry: 'interchange-rows.known-failures.js',
      law: 'a row of the disposition tables',
      pair: '(row, check)',
      thrower: 'the guard of the disposition tables',
      summary: ({ checks, failing }) => `interchange rows: ${counts.join(', ')}; ${checks} checks, ${checks - failing} hold, ${failing} registered failures`,
      pass: 'PASS: every row of the disposition tables holds when run, or is a registered failure',
    },
  });
  assert.ok(listProblems.length === 0, `interchange rows: the importer's lists and the import rows disagree: ${listProblems.join('; ')}`);
  const unheld = Object.entries(INTERCHANGE).flatMap(([format, t]) => Object.keys(t.choices ?? {}).filter((k) => !CHOICES_HELD.has(`${format} ${k}`)).map((k) => `${format} ${k}`));
  assert.ok(unheld.length === 0, `interchange rows: a declared choice reaches the choice check on no row, so nothing holds its default: ${unheld.join(', ')}`);
  const listedPairs = Object.values(WORD_RULE_LIST).reduce((n, checks) => n + Object.keys(checks).length, 0);
  console.log(`word rule: ${WORD_RULE_SEEN.size} (row, to or back) pairs; ${WORD_RULE_HELD.size} held by the rule, ${listedPairs} on its list (held by counting), ${WORD_RULE_FAILING.size} failing it (each a registered failure)`);
  assert.ok(NOTE_PROBLEMS.length === 0, `interchange rows: a round trip that maps leaves an attribute behind, unnamed: ${NOTE_PROBLEMS.join('; ')}`);
  assert.ok(WORD_LIST_PROBLEMS.length === 0, `interchange rows: the word rule's list is wrong: ${WORD_LIST_PROBLEMS.join('; ')}`);
  const stale = Object.entries(WORD_RULE_LIST).flatMap(([key, checks]) => Object.keys(checks).map((c) => `${key} ${c}`)).filter((k) => !WORD_RULE_SEEN.has(k));
  assert.ok(stale.length === 0, `interchange rows: a pair on the word rule's list is no longer one the guard holds to the rule; delete it from the list: ${stale.join('; ')}`);
  const missed = falseRows.filter((x) => x.caught.length === 0).map((x) => `${x.f.label} (${x.f.format} ${x.f.direction} ${x.f.id}: ${x.f.what})`);
  assert.ok(missed.length === 0, `interchange rows: a row changed to something false passes the guard: ${missed.join('; ')}`);
  console.log(`PASS: ${falseRows.length} rows changed to something false each fail the guard, naming the row`);
}
