// The register round-trip law — the guard (#477).
//
// THE LAW (notes/specs/lift-lower-round-trip.md). For a source document `t` and each
// serializer target T — `lift` (canonical), `lower` (shorthand), `lower --markdown`:
//
//     render(t)  ===  render(serialize_T(parse(t)))
//
// Rewriting a document into another register must not change the document. Two
// secondary laws ride along: the serializer's output is a fixed point of itself, and
// re-parsing it yields no error node the source did not already have.
//
// WHY RENDERED eHTML IS THE ORACLE. The older check (lift.test.js) compares two outputs
// of the serializer with each other. A serializer that DROPS something drops it both
// times, so that check certifies stability, not fidelity. The oracle here is one the
// serializer does not control: the rendered eHTML of the source.
//
// THE CORPUS is every single-file `.emd` under the four roots below. A multi-file master
// is skipped and counted: it renders by assembling its child files, so re-serializing the
// master alone is not a round trip of one document (each child is in the corpus itself).
//
// KNOWN FAILURES ARE DATA (register-roundtrip.known-failures.js). The guard fails when an
// unregistered (document, target) breaks the law, AND when a registered one starts to
// hold — so the registry can only shrink, and nothing is skipped silently.
//
// WHAT THE REGISTRY DOES NOT SAY is how a registered pair fails, only that it does. So:
//   - a THROW is never a known failure. If the serializer or the renderer throws, the
//     guard fails, whatever the registry says about that pair;
//   - a registered pair that gets worse in some other way (a second law breaks, the
//     rendered page differs more) is NOT seen here. That blind spot is as wide as the
//     registry, which is one more reason it only shrinks.
import assert from 'node:assert';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, sep } from 'node:path';
import { readFileSync, readdirSync } from 'node:fs';
import { liftToCanonicalMdast, buildEnscribePipeline, hasMasterSrcEntries } from '@enscribejs/enscribe';
import { serializeCanonical, SERIALIZER_TARGETS } from '../src/serialize-canonical.js';
import { renderArticleDocument } from '../src/render-document.js';
import { COMMAND_TARGETS as TARGETS } from '../src/cli.js';
import { CLASSES, KNOWN_FAILURES } from './register-roundtrip.known-failures.js';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const CORPUS_ROOTS = ['packages/enscribe/test/fixtures', 'packages/cli/test/fixtures', 'docs-source', 'examples'];

// The CLI commands, by the name the registry uses, and the serializer target each one runs:
// the command line's own table (COMMAND_TARGETS in ../src/cli.js), the one its commands read.
// run_tests checks it names every target the serializer has, so a target added there cannot
// go unguarded.

/** How a result says the serializer or the renderer threw (see brokenLaws' caller). */
const THREW = 'threw';

function emdFilesUnder(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules') continue;
    const abs = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...emdFilesUnder(abs));
    else if (entry.name.endsWith('.emd')) out.push(abs);
  }
  return out.sort();
}

function countErrorNodes(node) {
  if (!node || typeof node !== 'object') return 0;
  let n = node.type === 'enscribeParseError' || node.type === 'enscribeTagError' ? 1 : 0;
  for (const key of ['children', 'content']) {
    if (Array.isArray(node[key])) for (const child of node[key]) n += countErrorNodes(child);
  }
  return n;
}

/**
 * The oracle: the rendered eHTML of `text`, as the CLI renders the document at `path`.
 * Compared byte for byte — NO normalization. (Rendering one source twice gives identical
 * bytes for every corpus document, so there is nothing to normalize away.)
 */
function render(text, path) {
  return renderArticleDocument({ value: text, path }, { assetsDir: dirname(path) });
}

/** Which of the three laws `source` breaks under one serializer target ([] = it holds). */
function brokenLaws(source, path, target, rendered) {
  const tree = liftToCanonicalMdast(source);
  const sourceErrors = countErrorNodes(tree);
  const once = serializeCanonical(tree, { target });
  const reparsed = liftToCanonicalMdast(once);
  const broken = [];
  if (render(once, path) !== rendered) broken.push('render differs');
  if (serializeCanonical(reparsed, { target }) !== once) broken.push('not a fixed point');
  if (countErrorNodes(reparsed) !== sourceErrors) broken.push('error nodes differ');
  return broken;
}

/**
 * Run the law over the corpus. Returns one record per document:
 *   { doc, skipped: 'master' }  or  { doc, results: { <command>: string[] broken laws } }.
 */
export function runLaw() {
  const records = [];
  for (const root of CORPUS_ROOTS) {
    for (const path of emdFilesUnder(join(REPO_ROOT, root))) {
      const doc = relative(REPO_ROOT, path).split(sep).join('/');
      const source = readFileSync(path, 'utf8');
      if (hasMasterSrcEntries(buildEnscribePipeline({}).parse(source))) {
        records.push({ doc, skipped: 'master' });
        continue;
      }
      const rendered = render(source, path);
      const results = {};
      for (const [command, target] of Object.entries(TARGETS)) {
        // A serializer or re-render that THROWS breaks the law too. It is recorded, so the
        // run goes on and reports every pair; run_tests then fails on it unconditionally.
        try {
          results[command] = brokenLaws(source, path, target, rendered);
        } catch (err) {
          results[command] = [`${THREW}: ${err?.message ?? err}`];
        }
      }
      records.push({ doc, results });
    }
  }
  return records;
}

export function run_tests() {
  const records = runLaw();
  const tested = records.filter((r) => !r.skipped);
  const skipped = records.filter((r) => r.skipped);

  assert.deepStrictEqual(Object.values(TARGETS), [...SERIALIZER_TARGETS],
    'the guard runs every serializer target: a target added to the serializer needs a command in COMMAND_TARGETS (cli.js)');

  const unregistered = []; // breaks the law, not in the registry
  const stale = [];        // in the registry, but the law now holds
  const threw = [];        // the serializer or the renderer threw: never a known failure
  const perClass = {};
  let failing = 0;
  for (const { doc, results } of tested) {
    for (const [command, broken] of Object.entries(results)) {
      const classes = KNOWN_FAILURES[doc]?.[command];
      if (broken.length > 0) failing++;
      if (broken.some((law) => law.startsWith(THREW))) threw.push(`${doc} [${command}]: ${broken.join('; ')}`);
      if (broken.length > 0 && !classes) unregistered.push(`${doc} [${command}]: ${broken.join('; ')}`);
      if (broken.length === 0 && classes) stale.push(`${doc} [${command}] (registered under ${classes.join(', ')})`);
      if (broken.length > 0 && classes) for (const id of classes) perClass[id] = (perClass[id] ?? 0) + 1;
    }
  }

  // Registry hygiene: every entry names a corpus document, a real command, and known classes.
  const corpusDocs = new Set(tested.map((r) => r.doc));
  for (const [doc, byCommand] of Object.entries(KNOWN_FAILURES)) {
    assert.ok(corpusDocs.has(doc), `register-roundtrip registry: "${doc}" is not a tested corpus document`);
    for (const [command, classes] of Object.entries(byCommand)) {
      assert.ok(command in TARGETS, `register-roundtrip registry: "${doc}" names an unknown command "${command}"`);
      assert.ok(classes.length > 0, `register-roundtrip registry: "${doc}" [${command}] lists no class`);
      for (const id of classes) assert.ok(id in CLASSES, `register-roundtrip registry: "${doc}" [${command}] names an unknown class "${id}"`);
    }
  }

  const checks = tested.length * Object.keys(TARGETS).length;
  console.log(`register round-trip: ${tested.length} documents × ${Object.keys(TARGETS).length} targets = ${checks} checks ` +
    `(${skipped.length} multi-file masters skipped); ${checks - failing} hold, ${failing} registered failures`);
  for (const id of Object.keys(CLASSES)) {
    if (perClass[id]) console.log(`  ${id.padEnd(4)} ${String(perClass[id]).padStart(3)}  owner: ${CLASSES[id].owner}`);
  }

  for (const line of threw) console.error(`  THREW: ${line}`);
  for (const line of unregistered) console.error(`  UNREGISTERED: ${line}`);
  for (const line of stale) console.error(`  NOW HOLDS — remove from the registry: ${line}`);
  assert.equal(threw.length, 0, `the serializer or the renderer threw on ${threw.length} (document, target) pair(s) — a throw is never a known failure`);
  assert.equal(unregistered.length, 0, `the register round-trip law is broken by ${unregistered.length} unregistered (document, target) pair(s)`);
  assert.equal(stale.length, 0, `${stale.length} registered failure(s) now hold — the registry only shrinks: delete them`);
  console.log('PASS: register round-trip law (render(t) === render(serialize(parse(t))) for lift / lower / lower --markdown)');
}
