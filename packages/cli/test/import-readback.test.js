// The read-back law — the import guard (#187).
//
// THE LAW is the read-back law of notes/specs/lift-lower-round-trip.md ("Imported trees: the
// read-back law"), with the two checks that go with it. For a tree `t` an importer returns:
//
//     render(t)  ===  render(parse(serialize(gate(t))))
//
// `enscribe import --emd` and `enscribe import-jats --emd` write serialize(gate(t)), in one
// place, writeImported (cli.js), which this guard calls; without --emd the same commands
// render t.
//
// The comparison, and the rules this guard holds its registry
// (import-readback.known-failures.js) to, are in round-trip-law.js, shared with the register
// round-trip guard.
//
// THE CORPUS is every import input under packages/cli/test/fixtures:
//   - every Pandoc source with a stored tree beside it (make-pandoc-trees.mjs). The guard
//     imports the stored tree, so it runs on a machine with no Pandoc;
//   - every JATS `.xml`. A BITS book is skipped and counted: importJats refuses a book.
//
// A STORED TREE IS CHECKED before the law runs:
//   - always, that its source is the one it was made from (by hash), so a source edited
//     without remaking its tree fails, also where there is no Pandoc; and that it was read
//     with the reader `enscribe import` picks for that source, where import can tell it;
//   - when this machine has the Pandoc version that made it, that Pandoc gives the same tree
//     now, so a change to how the importer calls Pandoc fails;
//   - with another version, or none, one line says the trees were not compared, and the
//     guard goes on;
//   - every file under the fixtures that `enscribe import` reads has a stored tree.
import assert from 'node:assert';
import { fileURLToPath } from 'node:url';
import { dirname, extname, join, relative, sep } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { SaxesParser } from 'saxes';
import { convertPandoc, detectFormat, findBibtex } from '../src/pandoc-import.js';
import { importJats } from '../src/jats-import/index.js';
import { VFile } from 'vfile';
import { writeImported } from '../src/cli.js';
import { THREW, brokenLaws, judgeRegistry } from './round-trip-law.js';
import { renderArticleTreeFile } from '../src/render-document.js';
import { FIXTURES_DIR, TREE_SUFFIX, filesUnder, storedTrees, sourceSha256, pandocVersion, makeTree, treeText } from './make-pandoc-trees.mjs';
import { CLASSES as REGISTER_CLASSES } from './register-roundtrip.known-failures.js';
import { CLASSES as READBACK_CLASSES, KNOWN_FAILURES } from './import-readback.known-failures.js';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

// The two commands, by the name the registry uses. Both write an imported tree through the
// CLI's writeImported, which gives the serializer no target: the canonical register, its default.
const PANDOC = 'import --emd';
const JATS = 'import-jats --emd';

const docName = (path) => relative(REPO_ROOT, path).split(sep).join('/');

// The CLI hands each importer an onDropped callback (its drops go on the run's file); without
// one, an importer prints them to the console. Where they go does not change the tree.
const onDropped = () => {};

/**
 * A file `enscribe import` reads: one whose format the importer can tell from its name.
 * Until detectFormat knows `.Rmd` (#187, slice 7), a new `.Rmd` fixture with no stored tree
 * is not noticed: it joins the corpus only when its tree is made (with --from markdown).
 */
function isPandocSource(name) {
  try { detectFormat(name); return true; } catch { return false; }
}

function rootElement(xml) {
  let root = null;
  const parser = new SaxesParser();
  parser.on('opentag', (tag) => { root ??= tag.name; });
  parser.write(xml).close();
  return root;
}

/** The stored-tree checks of the header. Prints one line for trees it could not compare. */
function checkStoredTrees(trees) {
  const here = pandocVersion();
  const problems = [];
  const notCompared = {};
  for (const treePath of trees) {
    const source = treePath.slice(0, -TREE_SUFFIX.length);
    const text = readFileSync(treePath, 'utf8');
    const stored = JSON.parse(text);
    if (!existsSync(source)) problems.push(`${docName(treePath)}: its source is gone (delete the tree, or put the source back)`);
    else if (sourceSha256(source) !== stored['source-sha256']) problems.push(`${docName(source)}: the source changed after its tree was made`);
    else if (isPandocSource(source) && detectFormat(source) !== stored.from) problems.push(`${docName(source)}: its tree was read with -f ${stored.from}, and import reads it with -f ${detectFormat(source)}`);
    else if (stored.pandoc !== here) notCompared[stored.pandoc] = (notCompared[stored.pandoc] ?? 0) + 1;
    else if (treeText(makeTree(source, stored.from)) !== text) problems.push(`${docName(source)}: Pandoc ${here} gives another tree now`);
  }
  const withTree = new Set(trees.map((t) => t.slice(0, -TREE_SUFFIX.length)));
  for (const source of filesUnder(FIXTURES_DIR, isPandocSource)) {
    if (!withTree.has(source)) problems.push(`${docName(source)}: no stored tree`);
  }
  for (const [version, n] of Object.entries(notCompared)) {
    console.log(`import read-back: ${n} stored trees were made with Pandoc ${version}; this machine has ${here ? `Pandoc ${here}` : 'no Pandoc'}: not compared with a fresh run`);
  }
  for (const line of problems) console.error(`  STORED TREE: ${line}`);
  assert.equal(problems.length, 0,
    `${problems.length} stored Pandoc tree(s) stale or missing — remake each with: node packages/cli/test/make-pandoc-trees.mjs <source> (add --from <reader> if import cannot tell it)`);
}

/** One input under the law: its record, as round-trip-law.js's judgeRegistry reads it. */
/**
 * The vocabulary check (the decision's second check, #187 slice 3): an imported tree, rendered, holds
 * no tag the vocabulary does not hold, and the gate drops none of its attributes. The messages that
 * say so, by their rule.
 */
const VOCABULARY_RULES = {
  'unknown-tag': 'a tag the vocabulary does not hold',
  'unknown-config-kwarg': 'an attribute the gate drops',
};
function vocabularyProblems(file) {
  return file.messages.filter((m) => VOCABULARY_RULES[m.ruleId]).map((m) => `${VOCABULARY_RULES[m.ruleId]}: ${m.reason}`);
}

function readBack(path, command, importTree) {
  // The written source is rendered as the `.emd` beside the input, with the input's folder for
  // its assets: what `enscribe render` does with the file the import writes.
  const emdPath = path.slice(0, -extname(path).length) + '.emd';
  // A throw is recorded as the input's result, so the run goes on and reports every input.
  try {
    const tree = importTree();
    // The source is what the command writes: writeImported changes the tree it is given, so it
    // is given a copy, and the oracle renders the importer's own tree.
    const written = writeImported(structuredClone(tree), new VFile({ path: emdPath }), null);
    // The oracle: the import's HTML path, the interpreter over the importer's own tree. The run changes
    // the tree it is given, so it is given a copy; its messages are the vocabulary check's.
    const file = renderArticleTreeFile(structuredClone(tree), { assetsDir: dirname(emdPath) });
    return { doc: docName(path), vocabulary: vocabularyProblems(file),
      results: { [command]: brokenLaws(tree, emdPath, undefined, String(file), written) } };
  } catch (err) {
    return { doc: docName(path), results: { [command]: [`${THREW}: ${err?.message ?? err}`] } };
  }
}

/**
 * Run the law over the corpus. Returns one record per input:
 *   { doc, skipped: 'JATS book' }  or  { doc, results: { <command>: string[] broken laws } }.
 */
export function runLaw() {
  const records = [];
  for (const treePath of storedTrees()) {
    const source = treePath.slice(0, -TREE_SUFFIX.length);
    records.push(readBack(source, PANDOC, () => {
      const ast = JSON.parse(readFileSync(treePath, 'utf8')).tree;
      return convertPandoc(ast, { bibtex: findBibtex(source, ast.meta), onDropped });
    }));
  }
  for (const path of filesUnder(FIXTURES_DIR, (name) => name.endsWith('.xml'))) {
    const xml = readFileSync(path, 'utf8');
    if (rootElement(xml) === 'book') records.push({ doc: docName(path), skipped: 'JATS book' });
    else records.push(readBack(path, JATS, () => importJats(xml, { onDropped })));
  }
  return records;
}

export function run_tests() {
  for (const id of Object.keys(READBACK_CLASSES)) {
    assert.ok(!(id in REGISTER_CLASSES), `import-readback registry: class "${id}" is also a register class — a root is stated once, in one table`);
  }
  checkStoredTrees(storedTrees());

  // The vocabulary check fails on a tag the vocabulary does not hold: held by a tree that has one.
  const span = { type: 'root', children: [{ type: 'paragraph', children: [
    { type: 'text', value: 'Some ' }, { type: 'enscribeTag', form: 'short', tagname: 'span', positional: [], booleans: {}, kwargs: {}, id: null, classes: [], atRefs: [],
      content: [{ type: 'text', value: 'small caps' }], isOpaqueContent: false, contentHandler: 'default', selfClosing: false }] }] };
  assert.ok(vocabularyProblems(renderArticleTreeFile(span, { assetsDir: FIXTURES_DIR })).length === 1,
    'import read-back: the vocabulary check does not see a <span>, which the vocabulary does not hold');

  const records = runLaw();
  const ran = (command) => records.filter((r) => r.results && command in r.results).length;
  judgeRegistry(records, {
    classes: { ...READBACK_CLASSES, ...REGISTER_CLASSES },
    knownFailures: KNOWN_FAILURES,
    words: {
      registry: 'import-readback registry',
      law: 'the read-back law',
      pair: '(fixture, command)',
      thrower: 'the importer, the serializer or the renderer',
      summary: ({ tested, skipped, checks, failing }) =>
        `import read-back: ${tested + skipped} inputs, ${tested} imported (${ran(PANDOC)} ${PANDOC}, ${ran(JATS)} ${JATS}; ` +
        `${skipped} JATS books skipped); ${checks - failing} hold, ${failing} registered failures`,
      pass: 'PASS: import read-back law (render(t) === render(parse(serialize(gate(t)))) for import --emd / import-jats --emd)',
    },
  });

  const vocabulary = records.flatMap((r) => (r.vocabulary ?? []).map((v) => `${r.doc}: ${v}`));
  for (const line of vocabulary) console.error(`  VOCABULARY: ${line}`);
  assert.equal(vocabulary.length, 0, `import read-back: ${vocabulary.length} imported tree(s) hold what the vocabulary does not, or lose an attribute at the gate`);
  console.log(`PASS: the vocabulary check: ${records.filter((r) => r.vocabulary).length} imported trees hold only the vocabulary's tags, and the gate drops none of their attributes`);
}
