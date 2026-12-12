// Staleness guard for the committed generated modules, `src/data.js` and `src/interchange.js`.
//
// The Slice 4 Phase 0 ruled on Option A (commit the generated file). The
// risk of that choice is staleness — a developer changes an `elements/*.md`
// source and forgets to re-run `npm run build`. This guard, wired in as
// `pretest`, catches that:
//
//   1. Regenerate the modules into a temporary path.
//   2. Read the committed modules.
//   3. Compare. If they differ, exit non-zero with a clear instruction to
//      run `npm run build`.
//
// Cost: one extra read+generate per `npm test` invocation. Worth it for a
// guarantee that the committed modules are in sync with their sources.

import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = join(__dirname, '..');
// The generator writes two modules: the vocabulary (data.js) and the disposition tables
// (interchange.js, #491). Both are committed, and both are checked here.
const COMMITTED_PATHS = [join(PACKAGE_ROOT, 'src', 'data.js'), join(PACKAGE_ROOT, 'src', 'interchange.js')];
const GENERATOR_PATH = join(__dirname, 'generate-data-module.js');

// Generate into a temp dir, then compare. The generator writes to a fixed
// path relative to itself, so we copy the temp output afterward (or run the
// generator in a forked process with a temp OUTPUT_PATH overridden via env).
// Simpler: snapshot the committed file's bytes, regenerate (which overwrites
// the committed file in place), compare the two byte sequences, restore the
// committed file if it changed.
//
// This is a read-only verification — any in-place change is reverted before
// the script exits. The exit code communicates the result.

const read = (p) => { try { return readFileSync(p, 'utf8'); } catch { return null; } };
const committedBefore = COMMITTED_PATHS.map(read);
const restore = () => COMMITTED_PATHS.forEach((p, i) => { if (committedBefore[i] !== null) writeFileSync(p, committedBefore[i], 'utf8'); });

const result = spawnSync(process.execPath, [GENERATOR_PATH], {
  stdio: ['ignore', 'pipe', 'pipe'],
  encoding: 'utf8',
});
if (result.status !== 0) {
  // Restore (defensively — the generator should not have written if it failed,
  // but be safe).
  restore();
  console.error('[ehtml] generator failed during freshness check:');
  console.error(result.stderr || result.stdout);
  process.exit(1);
}

const committedAfter = COMMITTED_PATHS.map(read);
const stale = COMMITTED_PATHS.filter((p, i) => committedAfter[i] !== committedBefore[i]);

if (stale.length > 0) {
  // Restore the original committed bytes so the working tree is unchanged.
  restore();
  console.error('');
  console.error(`[ehtml] STALE: ${stale.map((p) => `src/${p.split(/[\\/]/).pop()}`).join(' and ')} does not match what`);
  console.error('  the generator would produce from the current elements/*.md and');
  console.error('  interchange/*.yaml sources. A committed module has drifted from');
  console.error('  its source files.');
  console.error('');
  console.error('  To resolve: run `npm run build` in packages/ehtml');
  console.error('  and commit the updated module alongside your changes.');
  console.error('');
  process.exit(1);
}

// Quiet success — no output, exit 0. Avoids cluttering pretest hooks.
