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
// The comparison, why rendered eHTML is its oracle, and the rules this guard holds its
// registry (register-roundtrip.known-failures.js) to are in round-trip-law.js, shared with
// the import read-back guard.
//
// THE CORPUS is every single-file `.emd` under the four roots below. A multi-file master
// is skipped and counted: it renders by assembling its child files, so re-serializing the
// master alone is not a round trip of one document (each child is in the corpus itself).
import assert from 'node:assert';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, sep } from 'node:path';
import { readFileSync, readdirSync } from 'node:fs';
import { liftToCanonicalMdast, buildEnscribePipeline, hasMasterSrcEntries } from '@enscribejs/enscribe';
import { SERIALIZER_TARGETS } from '../src/serialize-canonical.js';
import { THREW, render, brokenLaws, judgeRegistry } from './round-trip-law.js';
// The CLI commands, by the name the registry uses, and the serializer target each one runs:
// the command line's own table, the one its commands read. run_tests checks that it names
// every target the serializer has, so a target added there cannot go unguarded.
import { COMMAND_TARGETS as TARGETS } from '../src/cli.js';
import { CLASSES, KNOWN_FAILURES } from './register-roundtrip.known-failures.js';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const CORPUS_ROOTS = ['packages/enscribe/test/fixtures', 'packages/cli/test/fixtures', 'docs-source', 'examples'];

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
          results[command] = brokenLaws(liftToCanonicalMdast(source), path, target, rendered);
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

  assert.deepStrictEqual(Object.values(TARGETS), [...SERIALIZER_TARGETS],
    'the guard runs every serializer target: a target added to the serializer needs a command in COMMAND_TARGETS (cli.js)');

  judgeRegistry(records, {
    classes: CLASSES,
    knownFailures: KNOWN_FAILURES,
    words: {
      registry: 'register-roundtrip registry',
      law: 'the register round-trip law',
      pair: '(document, target)',
      thrower: 'the serializer or the renderer',
      summary: ({ tested, skipped, checks, failing }) =>
        `register round-trip: ${tested} documents × ${Object.keys(TARGETS).length} targets = ${checks} checks ` +
        `(${skipped} multi-file masters skipped); ${checks - failing} hold, ${failing} registered failures`,
      pass: 'PASS: register round-trip law (render(t) === render(serialize(parse(t))) for lift / lower / lower --markdown)',
    },
  });
}
