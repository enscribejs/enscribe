// DTD validation of JATS and BITS output, shared by the JATS export tests (jats-export.test.js) and
// the guard of the disposition tables (interchange-rows.test.js).
//
//   xmllint --noout --valid --nonet --path <DTD_DIR>:<DTD_DIR>/iso9573-13 <file>
//   xmllint --noout --nonet <file>        (no DTD: namespace-well-formed on its own, #496 GAP-J2)
//
// --valid enforces the DTD; --nonet forbids network fetches, so the bundled DTDs in packages/cli/dtd
// are the only source; --path resolves the DOCTYPE's system id there, and the ISO entity sets MathML
// names by bare file name.
//
// xmllint is provided by micromamba (`~/micromamba/bin/xmllint`); it is NOT a system binary, so the
// ambient PATH may not have it. The micromamba path is tried first, then a PATH xmllint. A DTD
// check that cannot run is a FAILURE, never a silent pass: with no xmllint, the process exits 1.
import { execSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

export const DTD_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'dtd');

let bin = null;
export function resolveXmllint() {
  if (bin !== null) return bin;
  const home = process.env.HOME || process.env.USERPROFILE || '';
  const candidates = [];
  if (home) candidates.push(join(home, 'micromamba', 'bin', 'xmllint'));
  candidates.push('xmllint'); // PATH fallback (e.g. a system-installed xmllint)
  for (const candidate of candidates) {
    try {
      execSync(`"${candidate}" --version`, { stdio: 'pipe' });
      bin = candidate;
      return bin;
    } catch { /* try the next candidate */ }
  }
  console.error(
    '\nFATAL: xmllint not found — JATS DTD validation cannot run.\n' +
    '  xmllint is provided by micromamba at ~/micromamba/bin/xmllint (it is NOT a\n' +
    '  system binary). Ensure that path exists, or provide xmllint on PATH.\n' +
    '  A DTD check that cannot run is a failure, not a skip — refusing to report green.\n',
  );
  process.exit(1);
}

/**
 * Validate one file: null when it is valid, else xmllint's diagnostic. Two runs. First against the
 * bundled DTDs. Then without them (no --valid, so the external DTD is not loaded), as a reader that does
 * not load the DTD parses it: the file must be namespace-well-formed on its own. The DTD supplies
 * `xmlns:xlink` as a #FIXED attribute, so the first run alone cannot see a prefix the file uses and
 * does not declare (#496 GAP-J2; notes/specs/interchange.md, "Valid output").
 */
export function validateFile(path) {
  const valid = spawnSync(resolveXmllint(), ['--noout', '--valid', '--nonet', '--path', `${DTD_DIR}:${DTD_DIR}/iso9573-13`, path], { encoding: 'utf8' });
  if (valid.status !== 0) return valid.stderr || valid.stdout || `exit ${valid.status}`;
  const wellFormed = spawnSync(resolveXmllint(), ['--noout', '--nonet', path], { encoding: 'utf8' });
  // libxml2 reports a namespace error and still exits 0 (measured: libxml 2.15.3), so anything this run
  // prints is a failure: a clean parse prints nothing.
  const said = `${wellFormed.stderr ?? ''}${wellFormed.stdout ?? ''}`;
  return wellFormed.status === 0 && said.trim() === '' ? null : (said || `exit ${wellFormed.status}`);
}
