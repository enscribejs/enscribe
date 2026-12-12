// #539 — a .bib holding an entry the reader cannot read, through the command line:
//   - `enscribe render`: the good entries resolve; the stream (stderr, through the diagnostics
//     seam) names the bad entry by file and line, and the end-of-run summary counts it;
//   - `enscribe export-jats`: the <ref-list> holds the entries that loaded;
//   - `enscribe import`: the importer copies the .bib as found (findBibtex → an inline
//     <library>, unchanged); rendering keeps the good entries — directly, and through the
//     `--emd` source it writes.
// The inputs are written here; no Pandoc runs (the Pandoc tree is built by hand).

import assert from 'node:assert';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { VFile } from 'vfile';
import { buildEnscribePipeline } from '@enscribejs/enscribe';
import { run } from '../src/cli.js';
import { convertPandoc, findBibtex } from '../src/pandoc-import.js';
import { serializeCanonical } from '../src/serialize-canonical.js';

// knuth1984 is lines 1-5, a blank line 6, the bad entry (no key) starts on LINE 7, then lamport1986.
const BIB = [
  '@book{knuth1984,\n  author = {Knuth, Donald E.},\n  title = {The TeXbook},\n  year = {1984}\n}\n',
  '@Manual{,\n  title = {A manual},\n  year = {2016},\n}\n',
  '@article{lamport1986,\n  author = {Lamport, Leslie},\n  title = {A Paper},\n  journal = {A Journal},\n  year = {1986}\n}\n',
].join('\n');
const DOC = 'A <cite @knuth1984> and <cite @lamport1986>.\n\n<data>\n<library src=refs.bib />\n</data>\n';

function sink() {
  let text = '';
  return { write(s) { text += s; }, get text() { return text; } };
}
const invoke = (argv) => {
  const out = sink();
  const err = sink();
  const code = run(argv, { stdout: out, stderr: err });
  return { code, out: out.text, err: err.text };
};

export function run_tests() {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-539-cli-'));
  try {
    writeFileSync(join(dir, 'refs.bib'), BIB);
    writeFileSync(join(dir, 't.emd'), DOC);

    // ── render: the page keeps the good entries; stderr names the bad one ──
    {
      const { code, out, err } = invoke(['render', join(dir, 't.emd'), '--fragment']);
      assert.equal(code, 0, 'render exits 0 (always-renders)');
      assert.ok(out.includes('data-keys="knuth1984">(Knuth, 1984)') && out.includes('data-keys="lamport1986">(Lamport, 1986)'),
        'render: both good entries resolve');
      assert.ok(err.includes('library-load: "refs.bib" line 7: an entry could not be read and was skipped (expected "label", got "comma")'),
        `render: stderr names the bad entry by file and line — got:\n${err}`);
      assert.ok(err.includes('library-load: library source "refs.bib": 1 entry could not be read and was skipped (line 7); 2 entries loaded'),
        'render: stderr carries the library block\'s sentence');
      assert.ok(/1 × library:unread-entry/.test(err) && /1 × library:partial-load/.test(err), 'render: the end-of-run summary counts them');
      assert.ok(!err.includes('no <library> in scope'), 'render: no false "no <library> in scope"');
      console.log('PASS: #539 — CLI render: good entries resolve; stderr names the bad entry at refs.bib line 7, and the summary counts it');
    }

    // ── #539's own report: a library that loads nothing must not be called missing ──
    {
      writeFileSync(join(dir, 'only-bad.bib'), '@Manual{,\n  title = {A manual},\n  year = {2016},\n}\n');
      writeFileSync(join(dir, 'u.emd'), 'A <cite @knuth1984>.\n\n<data>\n<library src=only-bad.bib />\n</data>\n');
      const { code, err } = invoke(['render', join(dir, 'u.emd'), '--fragment']);
      assert.equal(code, 0, 'render exits 0');
      assert.ok(!err.includes('no <library> in scope'), `the false "no <library> in scope" is gone — got:\n${err}`);
      assert.ok(err.includes('cite-resolution: key not found in library: "knuth1984" (the library did not load completely — see the library-load warnings)'),
        'the citation points to the library-load warnings');
      assert.ok(err.includes('library-load: "only-bad.bib" line 1: an entry could not be read and was skipped'), 'which name the entry');
      console.log('PASS: #539 — CLI render: a library that loads nothing is never called missing; the citation points to the warning that names the entry');
    }

    // ── export-jats: the <ref-list> holds what loaded ──
    {
      const { code, out } = invoke(['export-jats', join(dir, 't.emd')]);
      assert.equal(code, 0, 'export-jats exits 0');
      assert.ok(out.includes('<ref id="ref-knuth1984">') && out.includes('<ref id="ref-lamport1986">'),
        'export-jats: both loaded entries are in the <ref-list>');
      assert.ok(!out.includes('cite-error'), 'export-jats: no citation fails');
      console.log('PASS: #539 — export-jats: the <ref-list> holds the entries that loaded');
    }

    // ── import: findBibtex copies the .bib as found; the render keeps the good entries ──
    {
      const S = (s) => ({ t: 'Str', c: s });
      const cite = (key) => ({ t: 'Cite', c: [[{ citationId: key, citationMode: { t: 'NormalCitation' } }], [S(`[@${key}]`)]] });
      const ast = {
        'pandoc-api-version': [1, 23, 1],
        meta: {},
        blocks: [{ t: 'Para', c: [S('A'), { t: 'Space' }, cite('knuth1984'), { t: 'Space' }, cite('lamport1986')] }],
      };
      // the .bib is found the way `enscribe import` finds it: basename.bib beside the input
      writeFileSync(join(dir, 'paper.bib'), BIB);
      const bibtex = findBibtex(join(dir, 'paper.qmd'), ast.meta);
      assert.equal(bibtex, BIB, 'import: findBibtex returns the .bib unchanged (the importer does not clean it)');
      const tree = convertPandoc(ast, { bibtex });
      const emd = serializeCanonical(tree); // what `import --emd` writes (read before runSync mutates the tree)
      const proc = buildEnscribePipeline({});
      const file = new VFile({ path: join(dir, 'paper.qmd') });
      const html = String(proc.stringify(proc.runSync(tree, file), file));
      assert.ok(html.includes('data-keys="knuth1984">(Knuth, 1984)') && html.includes('data-keys="lamport1986">(Lamport, 1986)'),
        'import: both good entries resolve');
      // The importer writes the .bib inline, so the line counts from the <library> tag it writes
      // (`--emd` shows that tag): paper.bib's line 7 is line 8 here. The importer is outside #539;
      // naming paper.bib itself is reported on #188.
      assert.ok(file.messages.some((m) => String(m.reason) ===
        'library-load: the inline <library>, line 8 (counting its tag as line 1): an entry could not be read and was skipped (expected "label", got "comma")'),
        `import: the bad entry is named on the stream — got ${JSON.stringify(file.messages.map((m) => String(m.reason)))}`);
      // the --emd source keeps the .bib text as found, and renders the same way
      assert.ok(emd.includes('@Manual{,'), 'import --emd: the bad entry is kept in the source, as found');
      const again = String(buildEnscribePipeline({}).processSync(emd));
      assert.ok(again.includes('data-keys="knuth1984">(Knuth, 1984)') && again.includes('data-keys="lamport1986">(Lamport, 1986)'),
        'import --emd: rendering the written source keeps the good entries');
      console.log('PASS: #539 — import: the .bib is copied as found; the render (direct and via --emd) keeps the good entries and names the bad one');
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
