// The round-trip laws' comparison and their registry rules, shared by the two guards that hold
// a serialization to the rendered document (notes/specs/lift-lower-round-trip.md):
//   - register-roundtrip.test.js: a parsed document, rewritten in each register (#477);
//   - import-readback.test.js: an imported tree, written as source and read back (#187).
//
// WHY RENDERED eHTML IS THE ORACLE. The older check (lift.test.js) compares two outputs
// of the serializer with each other. A serializer that DROPS something drops it both
// times, so that check certifies stability, not fidelity. The oracle here is one the
// serializer does not control: the rendered eHTML of the document before it was serialized.
//
// KNOWN FAILURES ARE DATA (each guard's *.known-failures.js). A guard fails when an
// unregistered (document, command) breaks its law, AND when a registered one starts to
// hold — so a registry can only shrink, and nothing is skipped silently.
//
// WHAT A REGISTRY DOES NOT SAY is how a registered pair fails, only that it does. So:
//   - a THROW is never a known failure. If the serializer or the renderer throws, the
//     guard fails, whatever the registry says about that pair;
//   - a registered pair that gets worse in some other way (a second law breaks, the
//     rendered page differs more) is NOT seen here. That blind spot is as wide as the
//     registry, which is one more reason it only shrinks.
import assert from 'node:assert';
import { dirname } from 'node:path';
import { liftToCanonicalMdast } from '@enscribejs/enscribe';
import { serializeCanonical } from '../src/serialize-canonical.js';
import { renderArticleDocument, renderArticleTreeFile } from '../src/render-document.js';

/** How a result says something threw (see the guards' callers of brokenLaws). */
export const THREW = 'threw';

export function countErrorNodes(node) {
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
export function render(text, path) {
  return renderArticleDocument({ value: text, path }, { assetsDir: dirname(path) });
}

/**
 * The same oracle for a tree that never was source (an importer's): the interpreter and
 * the HTML compiler run over the tree, as an import without --emd runs them, with the
 * options `render` uses. The run changes the tree it is given, so it is given a copy.
 */
export function renderTree(tree, path) {
  return String(renderArticleTreeFile(structuredClone(tree), { assetsDir: dirname(path) }));
}

/**
 * Which of the three laws `tree` breaks when it is written in one serializer target and
 * read back ([] = it holds). `rendered` is the oracle, the eHTML of the document `tree`
 * is; the written source is rendered as the file at `path`. `once` is the source written:
 * by default the serializer's, in `target`; the import guard gives what `--emd` writes
 * (writeImported: the gate, then the serializer).
 */
export function brokenLaws(tree, path, target, rendered, once = serializeCanonical(tree, { target })) {
  const sourceErrors = countErrorNodes(tree);
  const reparsed = liftToCanonicalMdast(once);
  const broken = [];
  if (render(once, path) !== rendered) broken.push('render differs');
  if (serializeCanonical(reparsed, { target }) !== once) broken.push('not a fixed point');
  if (countErrorNodes(reparsed) !== sourceErrors) broken.push('error nodes differ');
  return broken;
}

/**
 * Judge a guard's run against its registry: print the summary, one line per class that
 * blocks something, and what the registry does not account for; then fail on that.
 *
 * `records` is the run, one per document:
 *   { doc, skipped }  or  { doc, results: { <command>: string[] broken laws } }.
 * `classes` is id → { root, owner }; `knownFailures` is document → command → class ids.
 * `words` is each guard's own text, so each prints what it always has:
 *   registry  - names the registry in its hygiene messages;
 *   law       - names the law in the "unregistered" message;
 *   pair      - names a (document, command) pair in the messages;
 *   thrower   - names what can throw in the "threw" message;
 *   summary   - ({ tested, skipped, checks, failing }) => the summary line;
 *   pass      - the last line.
 */
export function judgeRegistry(records, { classes, knownFailures, words }) {
  const tested = records.filter((r) => !r.skipped);
  const skipped = records.filter((r) => r.skipped);

  const unregistered = []; // breaks the law, not in the registry
  const stale = [];        // in the registry, but the law now holds
  const threw = [];        // something threw: never a known failure
  const perClass = {};
  let checks = 0;
  let failing = 0;
  for (const { doc, results } of tested) {
    for (const [command, broken] of Object.entries(results)) {
      const ids = knownFailures[doc]?.[command];
      checks++;
      if (broken.length > 0) failing++;
      if (broken.some((law) => law.startsWith(THREW))) threw.push(`${doc} [${command}]: ${broken.join('; ')}`);
      if (broken.length > 0 && !ids) unregistered.push(`${doc} [${command}]: ${broken.join('; ')}`);
      if (broken.length === 0 && ids) stale.push(`${doc} [${command}] (registered under ${ids.join(', ')})`);
      if (broken.length > 0 && ids) for (const id of ids) perClass[id] = (perClass[id] ?? 0) + 1;
    }
  }

  // Registry hygiene: every entry names a tested document, a command the guard ran on it,
  // and known classes.
  const resultsOf = new Map(tested.map((r) => [r.doc, r.results]));
  for (const [doc, byCommand] of Object.entries(knownFailures)) {
    assert.ok(resultsOf.has(doc), `${words.registry}: "${doc}" is not a tested corpus document`);
    for (const [command, ids] of Object.entries(byCommand)) {
      assert.ok(command in resultsOf.get(doc), `${words.registry}: "${doc}" names an unknown command "${command}"`);
      assert.ok(ids.length > 0, `${words.registry}: "${doc}" [${command}] lists no class`);
      for (const id of ids) assert.ok(id in classes, `${words.registry}: "${doc}" [${command}] names an unknown class "${id}"`);
    }
  }

  console.log(words.summary({ tested: tested.length, skipped: skipped.length, checks, failing }));
  for (const id of Object.keys(classes)) {
    if (perClass[id]) console.log(`  ${id.padEnd(4)} ${String(perClass[id]).padStart(3)}  owner: ${classes[id].owner}`);
  }

  for (const line of threw) console.error(`  THREW: ${line}`);
  for (const line of unregistered) console.error(`  UNREGISTERED: ${line}`);
  for (const line of stale) console.error(`  NOW HOLDS — remove from the registry: ${line}`);
  assert.equal(threw.length, 0, `${words.thrower} threw on ${threw.length} ${words.pair} pair(s) — a throw is never a known failure`);
  assert.equal(unregistered.length, 0, `${words.law} is broken by ${unregistered.length} unregistered ${words.pair} pair(s)`);
  assert.equal(stale.length, 0, `${stale.length} registered failure(s) now hold — the registry only shrinks: delete them`);
  console.log(words.pass);
}
