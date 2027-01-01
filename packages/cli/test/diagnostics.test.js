// Tests for the diagnostics seam (#402 + #415) — the three channels.
//
//   1. terminal-as-they-occur (vfile-reporter per document, stderr)
//   2. end-of-run summary (grouped by file → kind, with counts; silent when clean)
//   3. the emitted recap script (<script data-enscribe-diagnostics>, provenance-carrying,
//      zero bytes when clean, absent from --fragment output)
//
// plus the quiet semantics: --quiet silences 1+2 only (the artifact keeps its record);
// <config +quiet> clears the stream in-pipeline, so ALL channels are silent.
//
// Tier 2 (opportunistic, the delivery-browser.mjs pattern): a REAL headless browser opens
// the emitted page and the recap script's console.warn lines are captured via the driver's
// console hook. Skips with a notice when no driver is importable — never silently green.

import assert from 'node:assert';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join, basename } from 'node:path';
import { writeFileSync, mkdtempSync, rmSync, readFileSync, mkdirSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { VFile } from 'vfile';
import { buildEnscribePipeline, canonicalizeTree } from '@enscribejs/enscribe';
import { run, COMMAND_TARGETS, writeImported, lossAccount } from '../src/cli.js';
import { convertPandoc } from '../src/pandoc-import.js';
import { createDiagnostics, diagnosticsScript, messageKind } from '../src/diagnostics.js';
import { routeMessagesToConsole } from '../../enscribe/src/interpreter/lib/diagnostics-format.js';
import { importJats } from '../src/jats-import/index.js';
import { serializeCanonical } from '../src/serialize-canonical.js';
import { findChromium, detectDriver, openBrowser } from './delivery-browser.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURES = join(__dirname, 'fixtures');
const WARNS = join(FIXTURES, 'warns.emd');          // two no-library cites → two messages
const WARNS_QUIET = join(FIXTURES, 'warns-quiet.emd'); // same, with <config +quiet />
const CLEAN = join(FIXTURES, 'sample.emd');

function sink() {
  const chunks = [];
  return { write: (s) => chunks.push(s), get text() { return chunks.join(''); } };
}
function invoke(argv) {
  const out = sink(), err = sink();
  const code = run(argv, { stdout: out, stderr: err });
  return { code, out: out.text, err: err.text };
}

// The commands that rewrite a document's source (#489), as argv: the command line's own
// table, so a command added there is run here.
const REWRITE_COMMANDS = Object.keys(COMMAND_TARGETS).map((typed) => typed.split(' '));

/**
 * Run a rewrite command on `path` four ways — plain, with --quiet, and to an -o file with and
 * without --quiet — and hold --quiet to its contract: it empties the terminal and changes
 * nothing that is written. Returns the plain run.
 */
function runBothWays(argv, path, dir) {
  const name = argv.join(' ');
  const plain = invoke([...argv, path]);
  const quiet = invoke([...argv, '--quiet', path]);
  assert.equal(plain.code, 0, `${name}: a run with a warning still exits 0`);
  assert.equal(quiet.code, 0, `${name} --quiet: exits 0`);
  assert.equal(quiet.err, '', `${name} --quiet: nothing on the terminal`);
  assert.equal(quiet.out, plain.out, `${name} --quiet: standard output is the same bytes`);
  // Two files of this run's own: a file left by another run must not stand in for a failed write.
  const stem = join(dir, `${argv.join('')}.${basename(path)}`);
  const toFile = `${stem}.plain.out`, toFileQuiet = `${stem}.quiet.out`;
  assert.equal(invoke([...argv, path, '-o', toFile]).code, 0, `${name} -o: exits 0`);
  assert.equal(invoke([...argv, '--quiet', path, '-o', toFileQuiet]).code, 0, `${name} --quiet -o: exits 0`);
  assert.equal(readFileSync(toFile, 'utf8'), plain.out, `${name}: the -o file holds what standard output would`);
  assert.equal(readFileSync(toFileQuiet, 'utf8'), plain.out, `${name} --quiet: the -o file is the same bytes`);
  return plain;
}

export async function run_tests() {
  // ── unit: messageKind ────────────────────────────────────────────────────────
  {
    assert.equal(messageKind({ source: 'doc-type-resolve', ruleId: 'unknown-type' }), 'doc-type-resolve:unknown-type');
    assert.equal(messageKind({ source: 'nav' }), 'nav');
    assert.equal(messageKind({ reason: 'cite-resolution: no <library> in scope' }), 'cite-resolution');
    assert.equal(messageKind({ reason: 'A bare sentence with no prefix' }), 'message');
    console.log('PASS: diagnostics — messageKind (source:ruleId / producer-prefix / fallback)');
  }

  // ── #427 sweep: NO producer falls to the `message` fallback bucket ────────────────
  // The §8-spirit inventory: every diagnostic names its rule (source:ruleId) or carries a
  // producer prefix. A document exercising the known error producers — cross-reference (no-id / target-
  // not-found, newly named #427), cite (no keys / no library), misplaced-apparatus,
  // raw-html-passthrough — must emit ZERO messages that bucket under the fallback `message`.
  // Pre-#427 the two cross-reference classes fell here (the `5 × message` line in the #426 build summary).
  {
    const src = [
      '<meta>\n<title | Sweep>\n</meta>',
      '',
      '<xref />',                        // xref:no-id
      'See <xref @fig:ghost>.',          // xref:target-not-found
      '<cite />',                       // cite-resolution (no keys)
      'Cited <cite @unknownkey>.',      // cite-resolution (no library)
      '<config><library bibtex | @book{a,title={x}}></library></config>',  // misplaced <library>
    ].join('\n');
    const file = new VFile({ path: 'sweep.emd' });
    const proc = buildEnscribePipeline({});
    proc.runSync(proc.parse(src), file);
    const fallback = file.messages.filter((m) => messageKind(m) === 'message');
    assert.ok(file.messages.length >= 5, 'the sweep document actually produced diagnostics');
    assert.deepEqual(fallback.map((m) => m.reason), [],
      'no producer falls to the fallback `message` bucket — every message names its class (#427 §8-spirit)');
    // and the two cross-reference classes are now specifically named
    const kinds = file.messages.map((m) => messageKind(m));
    assert.ok(kinds.includes('xref:no-id'), 'a cross-reference with no id buckets as xref:no-id');
    assert.ok(kinds.includes('xref:target-not-found'), 'a cross-reference to a missing target buckets as xref:target-not-found');
    console.log('PASS: #427 — the sweep: no message falls to the fallback bucket; cross-reference classes named (xref:no-id / xref:target-not-found)');
  }

  // ── unit: createDiagnostics (channels 1+2, quiet, silence-when-clean) ───────
  {
    const err = sink();
    const diag = createDiagnostics({ err });
    const file = new VFile({ path: 'doc.emd' });
    file.message('cite-resolution: no <library> in scope for "x"');
    file.message('cite-resolution: no <library> in scope for "y"');
    diag.report(file);
    assert.ok(err.text.includes('doc.emd'), 'channel 1 names the file');
    assert.ok(err.text.includes('no <library> in scope'), 'channel 1 carries the message');
    diag.summary();
    assert.ok(err.text.includes('diagnostics summary — 2 messages in 1 file'), 'channel 2 totals');
    assert.ok(err.text.includes('2 × cite-resolution'), 'channel 2 groups by kind with counts');

    const quietErr = sink();
    const quietDiag = createDiagnostics({ quiet: true, err: quietErr });
    quietDiag.report(file);
    quietDiag.summary();
    assert.equal(quietErr.text, '', '--quiet silences channels 1+2');

    const cleanErr = sink();
    const cleanDiag = createDiagnostics({ err: cleanErr });
    cleanDiag.report(new VFile({ path: 'clean.emd' }));
    cleanDiag.summary();
    assert.equal(cleanErr.text, '', 'a clean run writes nothing (silent when nothing to say)');
    console.log('PASS: diagnostics — createDiagnostics channels 1+2, quiet, clean-run silence');
  }

  // ── unit: diagnosticsScript (channel 3) ──────────────────────────────────────
  {
    assert.equal(diagnosticsScript([]), '', 'zero messages ⇒ zero bytes');
    assert.equal(diagnosticsScript(undefined), '', 'no stream ⇒ zero bytes');

    const file = new VFile({ path: 'doc.emd' });
    const m = file.message('cite-resolution: key not found', { line: 5, column: 12 });
    m.source = 'cite-resolution'; m.ruleId = 'missing-key';
    const script = diagnosticsScript(file.messages);
    assert.ok(script.startsWith('<script data-enscribe-diagnostics>'), 'the recap block is marked');
    assert.ok(script.includes('"file":"doc.emd"') && script.includes('"line":5') && script.includes('"column":12'),
      'provenance fields carried (file, line, column)');
    assert.ok(script.includes('"kind":"cite-resolution:missing-key"'), 'kind carried (source:ruleId)');

    // escape safety: a hostile message cannot break out of the script block.
    const evil = diagnosticsScript([{ reason: 'bad </script><script>alert(1)</script> content' }]);
    const closeAt = evil.indexOf('</script>');
    assert.equal(closeAt, evil.trimEnd().length - '</script>'.length, 'the ONLY </script> is the block terminator');
    assert.ok(evil.includes('\\u003c/script'), 'every < in the payload is \\u003c-escaped');
    console.log('PASS: diagnostics — diagnosticsScript provenance, zero-bytes rule, escape safety');
  }

  // ── One printer in a browser (delivery-modes.md, channel 3; review 4, row 15-D): a built page's record and a live page
  //    print the same messages as the same lines, each at its level — a warning, a note (file.info) and an error. ──
  {
    const file = new VFile({ path: 'doc.emd' });
    const warning = file.message('key not found in library: "knuth1984"', { line: 5, column: 12 });
    warning.source = 'cite-resolution'; warning.ruleId = 'missing-key';
    file.info('read teas.bib from https://example.org/teas.bib', undefined, 'read:fetched');
    file.message('the page could not be made').fatal = true;
    const printed = (print) => {
      const lines = [];
      const kept = { error: console.error, warn: console.warn, info: console.info };
      for (const level of Object.keys(kept)) console[level] = (...words) => lines.push([level, words.join(' ')]);
      try { print(); } finally { Object.assign(console, kept); }
      return lines;
    };
    const script = diagnosticsScript(file.messages);
    const recap = printed(() => new Function(script.slice(script.indexOf('>') + 1, script.lastIndexOf('</script>')))());
    const live = printed(() => routeMessagesToConsole(file));
    assert.deepEqual(recap.map(([level]) => level), ['warn', 'info', 'error'], `the built page's record prints each at its level:\n${JSON.stringify(recap)}`);
    assert.deepEqual(live, recap, `a live page prints what a built page's record prints:\n  live:  ${JSON.stringify(live)}\n  built: ${JSON.stringify(recap)}`);
    console.log('PASS: diagnostics — one printer: a built page and a live page print a warning, a note and an error as the same lines, each at its level');
  }

  // ── #574: the page's record names no path the author did not write (delivery-modes.md, channel 3; reply 29-115). Each
  //    entry's file is written from the folder of the file the run was given; a message that carries an outside
  //    program's words keeps its kind, its line and the program, and the terminal prints the words whole. ──
  {
    const file = new VFile({ path: '/home/someone/My Drive/papers/note.emd' });
    file.message('Reference target not found: sec:missing', { line: 1, column: 37 });
    file.message('Reference target not found: fig:x', { start: { line: 3, column: 2, file: 'ch/one.emd' }, end: { line: 3, column: 9, file: 'ch/one.emd' } });
    const said = file.message('pandoc-import: Pandoc: Scripting warning at ../My Drive/readers/r.lua line 2 column 1: from the reader', undefined, 'pandoc-import:pandoc-warning');
    said.program = 'Pandoc';
    const script = diagnosticsScript(file.messages);
    assert.ok(!script.includes('My Drive') && !script.includes('/home/someone'), `#574: the record names no folder of the author's computer:\n${script}`);
    assert.ok(script.includes('"file":"note.emd","line":1'), `#574: the document's own message names its file from its folder:\n${script}`);
    assert.ok(script.includes('"file":"ch/one.emd","line":3'), `#574: a message about an included file names it from the document's folder:\n${script}`);
    assert.ok(script.includes('"message":"Pandoc warned while reading this file. The command prints what it said, unless it runs with --quiet."')
      && script.includes('"program":"Pandoc"') && script.includes('"kind":"pandoc-import:pandoc-warning"'),
      `#574: an outside program's message keeps its kind and program, and says where its words are:\n${script}`);
    const err = sink();
    createDiagnostics({ err }).report(file);
    assert.ok(err.text.includes('Scripting warning at ../My Drive/readers/r.lua line 2 column 1: from the reader'),
      `#574: the terminal prints the program's words whole:\n${err.text}`);
    console.log('PASS: diagnostics (#574) — the page\'s record names files from the document\'s folder, and leaves an outside program\'s words to the terminal');
  }

  // ── #574, review: a message with no mark keeps its words on the page; the record names a file the same way on any
  //    computer, by the place's one name or the given file's own name, with no path functions. ──
  {
    const file = new VFile({ path: 'D:\\Drive\\book\\master.emd' });
    file.message('Reference target not found: sec:missing', { line: 2, column: 5 });
    file.message('Reference target not found: fig:x', { start: { line: 4, column: 1, file: 'parts/ch2.emd' }, end: { line: 4, column: 8, file: 'parts/ch2.emd' } });
    const script = diagnosticsScript(file.messages);
    assert.ok(script.includes('"message":"Reference target not found: sec:missing","file":"master.emd","line":2'),
      `#574, review: an unmarked message keeps its words, and a Windows path names the file by its own name:\n${script}`);
    assert.ok(script.includes('"file":"parts/ch2.emd","line":4') && !script.includes('Drive'),
      `#574, review: a chapter's file by the place's one name, with no folder of the computer:\n${script}`);
    console.log('PASS: diagnostics (#574, review) — an unmarked message keeps its words; the file\'s name is the same on any computer');
  }

  // ── CLI: render — all three channels ─────────────────────────────────────────
  {
    const { code, out, err } = invoke(['render', WARNS]);
    assert.equal(code, 0, 'a warning-bearing render still exits 0 (always-renders)');
    assert.ok(err.includes('warning') && err.includes('no <library> in scope for "ghost2020"'),
      'channel 1: the reporter block reaches stderr');
    assert.ok(err.includes('diagnostics summary — 2 messages in 1 file') && err.includes('2 × cite-resolution'),
      'channel 2: the grouped summary reaches stderr');
    assert.ok(out.includes('<script data-enscribe-diagnostics>'), 'channel 3: the recap script rides the page');
    assert.ok(out.includes('"line":5') && out.includes('warns.emd'), 'channel 3 carries provenance');

    const frag = invoke(['render', WARNS, '--fragment']);
    assert.ok(!frag.out.includes('data-enscribe-diagnostics'), '--fragment carries no recap script');
    assert.ok(frag.err.includes('no <library> in scope'), '--fragment still reports to the terminal');

    const quiet = invoke(['render', WARNS, '--quiet']);
    assert.equal(quiet.err, '', '--quiet: channels 1+2 silent');
    assert.ok(quiet.out.includes('<script data-enscribe-diagnostics>'),
      '--quiet: channel 3 unaffected — the artifact keeps its record');

    const configQuiet = invoke(['render', WARNS_QUIET]);
    assert.equal(configQuiet.err, '', '<config +quiet>: terminal silent (stream cleared in-pipeline)');
    assert.ok(!configQuiet.out.includes('data-enscribe-diagnostics'),
      '<config +quiet>: no recap script either — the document opted out entirely');

    const clean = invoke(['render', CLEAN]);
    assert.equal(clean.err, '', 'a clean document: stderr empty');
    assert.ok(!clean.out.includes('data-enscribe-diagnostics'), 'a clean document: no script block');
    console.log('PASS: diagnostics — render: three channels; --fragment/--quiet/<config +quiet>/clean matrix');
  }

  // ── CLI: an error the reading flags reaches every channel, with its line (#512; shorthand-syntax.md, "Error nodes") ──
  {
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-tag-error-'));
    try {
      const path = join(dir, 'errors.emd');
      // An empty shortcut is a parse error; a backslash before a letter is none since one-reading (B) (reply 100 to session 41).
      writeFileSync(path, 'First <aside | She wrote ^{} here.> and then.\n\nSecond <b | unclosed\n', 'utf8');
      const { code, out, err } = invoke(['render', path]);
      assert.equal(code, 0, 'a document with a tag error still renders, and exits 0 (always-renders)');
      assert.ok(/1:26-1:29 +warning +empty-shortcut "\^\{\}" +parse-error +enscribe/.test(err),
        `channel 1: the empty shortcut, with its line and column:\n${err}`);
      assert.ok(/3:8-3:12 +warning +<b \| — tag has no closing `>` +tag-error +enscribe/.test(err),
        `channel 1: the tag left open, with its line and column:\n${err}`);
      assert.ok(err.includes('1 × enscribe:parse-error') && err.includes('1 × enscribe:tag-error'), `channel 2: the summary counts both:\n${err}`);
      assert.ok(out.includes('"kind":"enscribe:tag-error"') && out.includes('"line":3,"column":8'), 'channel 3: the page\'s record holds them');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    console.log('PASS: diagnostics (#512) — a tag left open and an empty shortcut: printed with their lines, counted, recorded on the page');
  }

  // ── CLI: build (separate-pages book) — assembler warn joins the stream; every page recaps ──
  {
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-diag-'));
    try {
      writeFileSync(join(dir, 'book.emd'), '<meta type=book>\n<title | Diag Book</title>\n</meta>\n\n<chapter src="one.emd" | One>\n<chapter src="missing.emd" | Gone>\n');
      writeFileSync(join(dir, 'one.emd'), '# One\n\nSee <cite @ghost2020>.\n');
      const outDir = join(dir, 'out');
      const { code, err } = invoke(['build', join(dir, 'book.emd'), '-o', outDir]);
      assert.equal(code, 0, 'build exits 0 (always-renders)');
      assert.ok(err.includes('missing.emd'), 'channel 1: the assembler missing-child diagnostic reaches stderr (rerouted from console.warn)');
      assert.ok(err.includes('diagnostics summary'), 'channel 2: summary present');
      const pages = readdirSync(outDir).filter((f) => f.endsWith('.html'));
      assert.ok(pages.length >= 2, 'separate pages written');
      for (const p of pages) {
        assert.ok(readFileSync(join(outDir, p), 'utf8').includes('data-enscribe-diagnostics'),
          `every page carries the document stream (${p})`);
      }
      console.log('PASS: diagnostics — build separate-pages: assembler warn in-stream; recap on every page');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  // ── #1061: a message about a file named from `/` names it from the project's top, the folder of the main file the
  //    command was given, so a terminal opens it: never `/parts/intro.emd`, which a terminal opens at the computer's
  //    root. A website's page in a folder names it from the site's folder. ──
  {
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-1061-'));
    const cwd = process.cwd();
    try {
      mkdirSync(join(dir, 'paper', 'parts'), { recursive: true });
      writeFileSync(join(dir, 'paper', 'main.emd'), 'The paper begins.\n\n<include src=/parts/intro.emd />\n');
      writeFileSync(join(dir, 'paper', 'parts', 'intro.emd'), 'The introduction.\n\nA tag Enscribe does not know: <heronwatch | at dusk>.\n');
      const article = invoke(['render', join(dir, 'paper', 'main.emd'), '-o', join(dir, 'paper.html')]);
      assert.equal(article.code, 0, article.err);
      const intro = join(dir, 'paper', 'parts', 'intro.emd');
      const lines = article.err.split('\n');
      assert.ok(lines.includes(intro), `#1061: the terminal lists the message under the file from the project's top:\n${article.err}`);
      assert.ok(!lines.includes('/parts/intro.emd') && lines.includes(`  ${intro}: 1`), `#1061: not as written, and the summary the same:\n${article.err}`);
      mkdirSync(join(dir, 'site', 'birds'), { recursive: true });
      mkdirSync(join(dir, 'site', 'parts'), { recursive: true });
      writeFileSync(join(dir, 'site', 'index.emd'), '<meta type=website>\n<title | Birds>\n</meta>\n\n<nav>\n<item src="birds/heron.emd" +homepage | Heron>\n</nav>\n');
      writeFileSync(join(dir, 'site', 'birds', 'heron.emd'), 'A heron.\n\n<include src=/parts/note.emd />\n');
      writeFileSync(join(dir, 'site', 'parts', 'note.emd'), 'A note.\n\nA tag Enscribe does not know: <egretwatch | at dawn>.\n');
      const site = invoke(['build', join(dir, 'site', 'index.emd'), '-o', join(dir, 'out')]);
      assert.equal(site.code, 0, site.err);
      assert.ok(site.err.split('\n').includes(join(dir, 'site', 'parts', 'note.emd')), `#1061: a website's page names it from the site's folder:\n${site.err}`);
      // The command given a path from the folder above: the article's file is named from that folder, as the command
      // spelled it (review, finding 3).
      process.chdir(dir);
      const typed = invoke(['render', 'paper/main.emd', '-o', 'paper-typed.html']);
      assert.equal(typed.code, 0, typed.err);
      const typedLines = typed.err.split('\n');
      assert.ok(typedLines.includes('paper/parts/intro.emd') && typedLines.includes('  paper/parts/intro.emd: 1'),
        `#1061: a path given from the folder above names paper/parts/intro.emd, in the terminal and the summary:\n${typed.err}`);
      // A website given the same way names each page by its path on the computer; a file one page reads from `/` and
      // another from its own folder has that one name, and the summary counts it on one line (review, finding 2).
      writeFileSync(join(dir, 'site', 'index.emd'), '<meta type=website>\n<title | Birds>\n</meta>\n\n<nav>\n<item src="birds/heron.emd" +homepage | Heron>\n<item src="about.emd" | About>\n</nav>\n');
      writeFileSync(join(dir, 'site', 'about.emd'), 'About.\n\n<include src=parts/note.emd />\n');
      const typedSite = invoke(['build', 'site/index.emd', '-o', 'out-typed']);
      assert.equal(typedSite.code, 0, typedSite.err);
      const note = join(dir, 'site', 'parts', 'note.emd');
      const siteLines = typedSite.err.split('\n');
      assert.ok(typedSite.err.includes('2 messages in 1 file') && siteLines.includes(`  ${note}: 2`) && !siteLines.includes('site/parts/note.emd'),
        `#1061: a website given from the folder above names the file both pages read by one name, counted on one line:\n${typedSite.err}`);
      console.log("PASS: #1061 — a message about a file named from / names it from the project's top, on an article and a website's page");
    } finally {
      process.chdir(cwd);
      rmSync(dir, { recursive: true, force: true });
    }
  }

  // ── #1064: the terminal lists a message under the file the command read: an escape in the name is its letter, and a
  //    `?…` tail is no part of it, from a folder and from `/`. The page's record keeps the name as the document writes
  //    it, which is its address. ──
  {
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-1064-'));
    const cwd = process.cwd();
    try {
      mkdirSync(join(dir, 'paper', 'parts'), { recursive: true });
      writeFileSync(join(dir, 'paper', 'main.emd'), 'The paper begins.\n\n<include src=parts/my%20intro.emd />\n\n<include src=/parts/caf%C3%A9.emd />\n\n<include src=parts/tail.emd?v=2 />\n\n<include src=parts/hash.emd#part />\n');
      writeFileSync(join(dir, 'paper', 'parts', 'my intro.emd'), 'Spaced.\n\nA tag Enscribe does not know: <owlwatch | at night>.\n');
      writeFileSync(join(dir, 'paper', 'parts', 'café.emd'), 'Accented.\n\nA tag Enscribe does not know: <wrenwatch | at noon>.\n');
      writeFileSync(join(dir, 'paper', 'parts', 'tail.emd'), 'Tailed.\n\nA tag Enscribe does not know: <kitewatch | at dawn>.\n');
      writeFileSync(join(dir, 'paper', 'parts', 'hash.emd'), 'Hashed.\n\nA tag Enscribe does not know: <ternwatch | at dusk>.\n');
      process.chdir(dir);
      const typed = invoke(['render', 'paper/main.emd', '-o', 'paper.html']);
      assert.equal(typed.code, 0, typed.err);
      const lines = typed.err.split('\n');
      for (const name of ['paper/parts/my intro.emd', 'paper/parts/café.emd', 'paper/parts/tail.emd', 'paper/parts/hash.emd']) {
        assert.ok(lines.includes(name) && lines.includes(`  ${name}: 1`), `#1064: the terminal and the summary list ${name}, the file the command read:\n${typed.err}`);
      }
      assert.ok(!typed.err.includes('%20') && !typed.err.includes('%C3') && !typed.err.includes('?v=2') && !typed.err.includes('#part'), `#1064: no heading keeps the escape or the tail:\n${typed.err}`);
      const page = readFileSync(join(dir, 'paper.html'), 'utf8');
      assert.ok(page.includes('"file":"parts/my%20intro.emd"') && page.includes('"file":"/parts/caf%C3%A9.emd"') && page.includes('"file":"parts/tail.emd?v=2"'),
        `#1064: the page's record names each file as the document writes it, its address`);
      // Given a path on the computer, the full path of the file read, from a folder and from `/`.
      const full = invoke(['render', join(dir, 'paper', 'main.emd'), '-o', join(dir, 'paper-full.html')]);
      assert.equal(full.code, 0, full.err);
      for (const name of [join(dir, 'paper', 'parts', 'my intro.emd'), join(dir, 'paper', 'parts', 'café.emd')]) {
        assert.ok(full.err.split('\n').includes(name) && full.err.split('\n').includes(`  ${name}: 1`), `#1064: a full path given, the full path read, in the terminal and the summary:\n${full.err}`);
      }
      // Given a path through the folder above the main file's, from inside that folder: the run's folder as the command
      // spelled it, joined to the file's path from it, as the main file's own messages are named (review, finding 2).
      process.chdir(join(dir, 'paper'));
      const around = invoke(['render', '../paper/main.emd', '-o', '../paper-around.html']);
      assert.equal(around.code, 0, around.err);
      assert.ok(around.err.split('\n').includes('../paper/parts/my intro.emd') && around.err.split('\n').includes('../paper/parts/café.emd'),
        `#1064: ../paper/main.emd names ../paper/parts/my intro.emd, as the command spelled the run's folder:\n${around.err}`);
      console.log('PASS: #1064 — the terminal lists a message under the file the command read: an escape is its letter, a tail no part of it');
    } finally {
      process.chdir(cwd);
      rmSync(dir, { recursive: true, force: true });
    }
  }

  // ── #1074 (way B, reply 42-65): no channel that reaches a published page writes a path the author did not write. A
  //    duplicate id whose first declaration stands in another file, named from a folder (a book's chapter) and from `/`
  //    (an article's part): the page's record names that file by the document's name, whatever path the command was
  //    given; the terminal names the file the command read. ──
  {
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-1074-'));
    const cwd = process.cwd();
    try {
      mkdirSync(join(dir, 'book', 'parts'), { recursive: true });
      mkdirSync(join(dir, 'paper', 'parts'), { recursive: true });
      writeFileSync(join(dir, 'book', 'main.emd'), 'The book begins.\n\n<include src=parts/ch1.emd />\n\n<section #sec:again | Second>\n');
      writeFileSync(join(dir, 'book', 'parts', 'ch1.emd'), '<section #sec:again | First>\n\nA chapter.\n');
      writeFileSync(join(dir, 'paper', 'main.emd'), 'The paper begins.\n\n<include src=/parts/intro.emd />\n\n<section #sec:twice | Second>\n');
      writeFileSync(join(dir, 'paper', 'parts', 'intro.emd'), '<section #sec:twice | First>\n\nThe introduction.\n');
      const recordOf = (html) => html.match(/<script data-enscribe-diagnostics>([\s\S]*?)<\/script>/)?.[1] ?? '';
      // The first declaration in the main file's own text, the second in a chapter (review): its place names no file, so
      // the record names the main file by its own name, and the terminal by the path the command read.
      mkdirSync(join(dir, 'essay', 'parts'), { recursive: true });
      writeFileSync(join(dir, 'essay', 'main.emd'), '<section #sec:once | First>\n\nWords.\n\n<include src=parts/ch2.emd />\n');
      writeFileSync(join(dir, 'essay', 'parts', 'ch2.emd'), '<section #sec:once | Second>\n\nMore words.\n');
      const essay = invoke(['render', join(dir, 'essay', 'main.emd'), '-o', join(dir, 'essay-full.html')]);
      assert.equal(essay.code, 0, essay.err);
      const essayPage = readFileSync(join(dir, 'essay-full.html'), 'utf8');
      assert.ok(!essayPage.includes(dir), `#1074: a first declaration in the main file's own text: the page holds no folder of the computer:\n${recordOf(essayPage)}`);
      assert.ok(recordOf(essayPage).includes('first declared at main.emd:1:1'), `#1074: the record names the main file by its own name:\n${recordOf(essayPage)}`);
      assert.ok(essay.err.includes(`first declared at ${join(dir, 'essay', 'main.emd')}:1:1`), `#1074: the terminal names it by the path the command read:\n${essay.err}`);
      for (const [doc, inRecord] of [['book', 'first declared at parts/ch1.emd:1:1'], ['paper', 'first declared at /parts/intro.emd:1:1']]) {
        // Given a full path: the page holds no folder of the computer, and its record names the file as the document does.
        const full = invoke(['render', join(dir, doc, 'main.emd'), '-o', join(dir, `${doc}-full.html`)]);
        assert.equal(full.code, 0, full.err);
        const page = readFileSync(join(dir, `${doc}-full.html`), 'utf8');
        assert.ok(!page.includes(dir), `#1074: the ${doc}'s page holds no folder of the computer:\n${recordOf(page)}`);
        assert.ok(recordOf(page).includes(inRecord), `#1074: the ${doc}'s record says "${inRecord}":\n${recordOf(page)}`);
        const read = join(dir, doc, 'parts', doc === 'book' ? 'ch1.emd' : 'intro.emd');
        assert.ok(full.err.includes(`first declared at ${read}:1:1`), `#1074: the terminal names the file the command read, in full:\n${full.err}`);
        // Given a path from the folder above: the terminal names it so, and the record is the same.
        process.chdir(dir);
        const typed = invoke(['render', `${doc}/main.emd`, '-o', `${doc}-typed.html`]);
        assert.ok(typed.err.includes(`first declared at ${doc}/parts/${doc === 'book' ? 'ch1.emd' : 'intro.emd'}:1:1`),
          `#1074: the terminal names the file from the folder above, as the command was given it:\n${typed.err}`);
        assert.equal(recordOf(readFileSync(join(dir, `${doc}-typed.html`), 'utf8')), recordOf(page), `#1074: the ${doc}'s record does not depend on how the command was given`);
        process.chdir(cwd);
      }
      console.log('PASS: #1074 — no channel that reaches a published page writes a path the author did not write; the terminal names the file the command read');
    } finally {
      process.chdir(cwd);
      rmSync(dir, { recursive: true, force: true });
    }
  }

  // ── #619: a message about a chapter's file names that file, on every channel. The terminal lists each file's
  //    messages under its name, the summary counts each file on its own line, and each page's record names the file.
  //    The name is the chapter's path joined to the folder of the main file, as the command was given it. ──
  {
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-619-'));
    const cwd = process.cwd();
    try {
      mkdirSync(join(dir, 'book', 'parts'), { recursive: true });
      writeFileSync(join(dir, 'book', 'master.emd'), '<meta type=book>\n<title | Files>\n</meta>\n\n<chapter src=ch1.emd />\n\n<chapter src=parts/ch2.emd />\n');
      writeFileSync(join(dir, 'book', 'ch1.emd'), '<meta>\n<title | One>\n</meta>\n\nA missing reference <xref @fig:nowhere>.\n');
      writeFileSync(join(dir, 'book', 'parts', 'ch2.emd'), '<meta>\n<title | Two>\n</meta>\n\nWords.\n\nAnother <xref @eq:missing>.\n');
      const given = join(dir, 'book', 'master.emd');
      const one = join(dir, 'book', 'ch1.emd');
      const two = join(dir, 'book', 'parts', 'ch2.emd');
      const outDir = join(dir, 'out');
      const { code, err } = invoke(['build', given, '-o', outDir]);
      assert.equal(code, 0, '#619: the build exits 0');
      const lines = err.split('\n');
      const under = (name) => lines[lines.indexOf(name) + 1] ?? '';
      assert.ok(lines.includes(one) && under(one).startsWith('5:21'), `#619: the terminal lists the first chapter's message under its file:\n${err}`);
      assert.ok(lines.includes(two) && under(two).startsWith('7:9'), `#619: the terminal lists the second chapter's message under its file:\n${err}`);
      assert.ok(!lines.includes(given), `#619: no message is listed under the main file:\n${err}`);
      assert.ok(err.includes('2 messages in 2 files') && lines.includes(`  ${one}: 1`) && lines.includes(`  ${two}: 1`),
        `#619: the summary counts each file on its own line:\n${err}`);
      for (const page of readdirSync(outDir).filter((f) => f.endsWith('.html'))) {
        const html = readFileSync(join(outDir, page), 'utf8');
        // #574: the record writes each file from the folder of the file the run was given.
        assert.ok(html.includes('"file":"ch1.emd","line":5') && html.includes('"file":"parts/ch2.emd","line":7') && !html.includes(dir),
          `#619, #574: the page's record names each chapter's file, from the main file's folder (${page})`);
      }
      // The name follows the path as the command was given it.
      process.chdir(dir);
      const typed = invoke(['build', 'book/master.emd', '-o', 'out-typed']);
      assert.ok(typed.err.split('\n').includes('book/ch1.emd') && typed.err.split('\n').includes('book/parts/ch2.emd'),
        `#619: a path given from the folder above names book/ch1.emd and book/parts/ch2.emd:\n${typed.err}`);
      // A website: a page put together from its file and a file it includes runs on the page's own file, and the
      // summary counts on one line a file that two pages include.
      const site = join(dir, 'site');
      mkdirSync(join(site, 'pages'), { recursive: true });
      writeFileSync(join(site, 'index.emd'), '<meta type=website>\n<title|S>\n</meta>\n\n<nav>\n<item src="pages/one.emd" +homepage | One>\n<item src="pages/two.emd" | Two>\n</nav>\n');
      writeFileSync(join(site, 'pages', 'one.emd'), '<meta type=article>\n<title|One>\n</meta>\n\nOwn <xref @fig:own>.\n\n<include src=shared.emd />\n');
      writeFileSync(join(site, 'pages', 'two.emd'), '<meta type=article>\n<title|Two>\n</meta>\n\n<include src=shared.emd />\n');
      writeFileSync(join(site, 'pages', 'shared.emd'), 'Shared <xref @fig:shared>.\n');
      const built = invoke(['build', join(site, 'index.emd'), '-o', join(dir, 'site-out')]);
      const siteLines = built.err.split('\n');
      const pageOne = join(site, 'pages', 'one.emd');
      const shared = join(site, 'pages', 'shared.emd');
      assert.ok(siteLines.includes(pageOne) && siteLines.includes(shared) && !siteLines.includes('<stdin>'),
        `#619: a website page's own message names the page, and an included file's names that file:\n${built.err}`);
      assert.ok(built.err.includes('3 messages in 2 files') && siteLines.includes(`  ${shared}: 2`),
        `#619: the summary counts on one line a file two pages include:\n${built.err}`);
      console.log('PASS: diagnostics (#619) — a message about a chapter names its file: terminal, summary and record');
    } finally {
      process.chdir(cwd);
      rmSync(dir, { recursive: true, force: true });
    }
  }

  // ── #574: an import read by a reader in another folder. Pandoc names the reader by the path it opened; the page's
  //    record keeps that the reader warned, not its words, and names the file from the document's folder. ──
  {
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-574-'));
    try {
      mkdirSync(join(dir, 'My Drive', 'readers'), { recursive: true });
      mkdirSync(join(dir, 'papers'), { recursive: true });
      writeFileSync(join(dir, 'My Drive', 'readers', 'r.lua'), 'function Reader(input)\n  warn("from the reader")\n  return pandoc.Pandoc({pandoc.Para(pandoc.Str(tostring(input)))})\nend\n');
      writeFileSync(join(dir, 'papers', 'doc.txt'), 'A line of text.\n');
      const page = join(dir, 'papers', 'page.html');
      const { code, err } = invoke(['import', join(dir, 'papers', 'doc.txt'), '--from', join(dir, 'My Drive', 'readers', 'r.lua'), '-o', page]);
      assert.equal(code, 0, `#574: the import exits 0:\n${err}`);
      assert.ok(err.includes('from the reader'), `#574: the terminal prints the reader's words:\n${err}`);
      const record = readFileSync(page, 'utf8').match(/<script data-enscribe-diagnostics>[\s\S]*?<\/script>/)?.[0] ?? '';
      assert.ok(record.includes('Pandoc warned while reading this file. The command prints what it said, unless it runs with --quiet.'), `#574: the record says Pandoc warned:\n${record}`);
      assert.ok(!record.includes('My Drive') && !record.includes(dir), `#574: the record names no folder of the author's computer:\n${record}`);
      assert.ok(record.includes('"file":"doc.txt"'), `#574: the record names the file from its folder:\n${record}`);
      // --quiet: the command prints nothing, and the page's sentence still says where the words are.
      const quietPage = join(dir, 'papers', 'quiet.html');
      const quiet = invoke(['import', '--quiet', join(dir, 'papers', 'doc.txt'), '--from', join(dir, 'My Drive', 'readers', 'r.lua'), '-o', quietPage]);
      assert.equal(quiet.err, '', '#574: --quiet prints nothing');
      assert.ok(readFileSync(quietPage, 'utf8').includes('unless it runs with --quiet'), '#574: under --quiet the page says where the words would be');
      // Enscribe's own sentence on the same channel keeps its words: a file of a Quarto project the import does not read.
      mkdirSync(join(dir, 'project'), { recursive: true });
      writeFileSync(join(dir, 'project', '_quarto.yml'), 'project:\n  type: default\n');
      writeFileSync(join(dir, 'project', '_quarto-pdf.yml'), 'format:\n  pdf: default\n');
      writeFileSync(join(dir, 'project', 'doc.qmd'), '# Kettles\n\nA lid makes the kettle boil sooner.\n');
      const projectPage = join(dir, 'project', 'page.html');
      const project = invoke(['import', join(dir, 'project', 'doc.qmd'), '-o', projectPage]);
      assert.equal(project.code, 0, `#574: the Quarto import exits 0:\n${project.err}`);
      const projectRecord = readFileSync(projectPage, 'utf8').match(/<script data-enscribe-diagnostics>[\s\S]*?<\/script>/)?.[0] ?? '';
      assert.ok(projectRecord.includes('A file of the Quarto project is not read') && !projectRecord.includes('"program"'),
        `#574, review: Enscribe's own sentence keeps its words, with no mark:\n${projectRecord}`);
      console.log('PASS: diagnostics (#574) — an import\'s page keeps that a reader warned, not its words or its folders');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  // ── #465: a LATE producer (publishBookPages → resolveBookNavConfig split-by warning) reaches ALL
  //    THREE channels. Before the seam fix it reached NONE — the warning is produced after diag.report
  //    + diagnosticsScript already ran. Uses split-by=none as the SOLE diagnostic (unlike the block
  //    above, whose missing-child warning is produced BEFORE the seam, so it always routed). ──
  {
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-465-'));
    try {
      writeFileSync(join(dir, 'book.emd'), '<meta type=book>\n<title | Late</title>\n</meta>\n\n<config split-by=none />\n\n<chapter | One>\n\nBody one.\n\n<chapter | Two>\n\nBody two.\n');
      const outDir = join(dir, 'out');
      const { code, err } = invoke(['build', join(dir, 'book.emd'), '--separate-pages', '-o', outDir]);
      assert.equal(code, 0, '#465: the build still completes (always-renders)');
      // Channel 1 + 2: the late split-by warning reaches stderr AND the summary (was swallowed).
      assert.ok(/split-by=none makes the whole book one file/.test(err), '#465: the late split-by warning reaches stderr (channel 1)');
      assert.ok(/book-navigation:split-by-deferred/.test(err), '#465: the late warning is counted in the end-of-run summary (channel 2)');
      // Channel 3: it rides the per-page recap script too.
      const pages = readdirSync(outDir).filter((f) => f.endsWith('.html') && f !== 'index.html');
      assert.ok(pages.length >= 1 && readFileSync(join(outDir, pages[0]), 'utf8').includes('split-by=none makes the whole book one file'),
        '#465: the late warning also rides the in-page recap script (channel 3)');
      console.log('PASS: diagnostics (#465) — a late book-nav producer (split-by) now reaches all three channels');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  // ── #1002: build prints what render prints. Some messages are made only while a page is made (a tag Enscribe does
  //    not know, a link to a place that is not there); a one-page build printed the run's messages before it made its
  //    page, so those reached the page's record and the summary, and not the terminal. An article (with the unknown tag
  //    alone, and with a message made before the page beside it) and a book (on one page, and cut into pages) print
  //    what render prints, once; a document written in HTML (its built file, and --fragment) prints every message its
  //    summary counts; each run prints the line made while its page is made; and a build that stops while it makes
  //    the page prints the messages made before it stopped. ──
  {
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-1002-'));
    try {
      const FILES = {
        'alone.emd': 'Herons <heronish | wade> in the shallows.\n',
        'beside.emd': 'Herons <heronish | wade> in the shallows <cite @nokey>.\n',
        'book.emd': '<meta type=book>\n<title | Shore Birds>\n</meta>\n\n<chapter | Herons>\n\nHerons <heronish | wade> in the shallows.\n\n<chapter | Gulls>\n\nGulls wheel.\n',
        'page.html': '<!DOCTYPE html>\n<html><head><title>Herons</title></head><body>\n<emd-article>\n<p>Herons <emd-heronish>wade</emd-heronish> in the <a href="#nowhere">shallows</a>.</p>\n</emd-article>\n</body></html>\n',
      };
      for (const [name, text] of Object.entries(FILES)) writeFileSync(join(dir, name), text);
      // The lines a run prints for its messages (with no colour), and the summary's count of them.
      const said = (err) => {
        const plain = err.replace(/\x1b\[[0-9;]*m/g, '');
        return {
          lines: plain.split('\n').filter((l) => /^\s*(?:\d+:\d+(?:-\d+:\d+)?\s+)?(?:warning|error|info)\s/.test(l)).map((l) => l.trim().replace(/\s+/g, ' ')),
          summary: Number(/diagnostics summary — (\d+) message/.exec(plain)?.[1] ?? 0),
        };
      };
      const UNKNOWN = 'unknown tag <heronish>';
      const NO_PLACE = 'finds no such place';
      const RUNS = [
        { name: 'alone.emd', flags: [], must: [UNKNOWN] },
        { name: 'beside.emd', flags: [], must: [UNKNOWN, 'no <library> in scope'] },
        { name: 'book.emd', flags: ['--single-page'], must: [UNKNOWN] },
        { name: 'book.emd', flags: [], must: [UNKNOWN] },
        { name: 'page.html', flags: [], must: ['not a tag of Enscribe', NO_PLACE] },
        { name: 'page.html', flags: ['--fragment'], must: ['not a tag of Enscribe', NO_PLACE] },
        // The built file of a document written in HTML refuses a flag that shapes the page, after it has made the page.
        { name: 'page.html', flags: ['--theme=tufte'], must: ['not a tag of Enscribe', NO_PLACE], stops: 'does not apply to the built file' },
      ];
      const wrong = [];
      for (const { name, flags, must, stops } of RUNS) {
        const what = `build ${name} ${flags.join(' ')}`.trim();
        const out = flags.length === 0 && name === 'book.emd' ? join(dir, 'pages') : join(dir, `${name}${flags.join('')}.html`);
        const built = invoke(['build', join(dir, name), ...flags, '-o', out]);
        const b = said(built.err);
        for (const words of must) if (b.lines.filter((l) => l.includes(words)).length !== 1) wrong.push(`${what}: prints "${words}" ${b.lines.filter((l) => l.includes(words)).length} times: ${JSON.stringify(b.lines)}`);
        if (stops) {
          if (built.code === 0 || !built.err.includes(stops)) wrong.push(`${what}: does not stop with "${stops}" (exit ${built.code})`);
          continue;
        }
        if (built.code !== 0) { wrong.push(`${what}: exit ${built.code}: ${built.err.slice(0, 200)}`); continue; }
        if (b.lines.length !== b.summary) wrong.push(`${what}: prints ${b.lines.length} messages, and its summary counts ${b.summary}: ${JSON.stringify(b.lines)}`);
        if (name.endsWith('.emd')) {
          const r = said(invoke(['render', join(dir, name), '-o', join(dir, `${name}.render.html`)]).err);
          if (JSON.stringify(b.lines) !== JSON.stringify(r.lines)) wrong.push(`${what}: prints ${JSON.stringify(b.lines)}; render prints ${JSON.stringify(r.lines)}`);
        }
      }
      assert.deepStrictEqual(wrong, [], '#1002: build prints what render prints, once, and every message its summary counts');
      console.log('PASS: diagnostics (#1002) — build prints what render prints (an article, a book on one page and cut into pages), once; a document written in HTML prints every message its summary counts; a build that stops prints the messages made before it stopped');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  // ── CLI: lift / lower — the commands that write source report through the seam (#489) ──
  // The serializer hands out two events as facts; cli.js puts each on the run's file as a
  // message (delivery-modes.md §Diagnostics, "Commands that write source"). No page is
  // emitted, so channels 1 + 2 are the whole of it. What is written — to standard output or
  // to -o — is the serializer's bytes, the same with and without --quiet.
  //
  // Event 1 — a node the serializer has no case for where it stands. A rule in a section's title is
  // one (a block where only inline content is written). (A reference-style link was the example until
  // Markdown's link syntax stopped being read: shorthand-syntax.md, "Markdown links and images are
  // not read"; then a list, until every list became the `<list>` tag, which is written there and reads
  // back, #484.)
  {
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-rewrite-'));
    try {
      const listTitle = join(dir, 'rule-title.emd');
      writeFileSync(listTitle, 'Alpha.\n\n<section | ---\n>\n', 'utf8');
      // The section is written in each command's register; the marker stands in its title.
      const MARKER = '??serializer: no source form for a "thematicBreak" node??';
      const WRITTEN = {
        'lift': `Alpha.\n\n<section | ${MARKER}>\n`,
        'lower': `Alpha.\n\n<# ${MARKER} #>\n`,
        'lower --markdown': `Alpha.\n\n# ${MARKER}\n`,
      };
      for (const argv of REWRITE_COMMANDS) {
        const name = argv.join(' ');
        const { out, err } = runBothWays(argv, listTitle, dir);
        assert.equal(out, WRITTEN[name], `${name}: standard output is what the serializer writes, marker included`);
        const named = err.indexOf('rule-title.emd');
        assert.ok(named !== -1 && named < err.indexOf('no source form'), `${name}: channel 1 names the file, ahead of its messages: ${err}`);
        assert.ok(err.includes('no source form for a "thematicBreak" node'), `${name}: channel 1 names the node type: ${err}`);
        // The node's own position, in the file: the rule in the section's words begins at 3:12 (#524).
        assert.ok(/3:12-3:15 warning no source form for a "thematicBreak" node/.test(err), `${name}: channel 1 carries the node's own position: ${err}`);
        assert.ok(err.includes('diagnostics summary — 1 message in 1 file') && err.includes('1 × serializer:no-source-form'),
          `${name}: channel 2 counts the one message under its rule: ${err}`);
        assert.equal(invoke([...argv, CLEAN]).err, '', `${name}: a run with nothing to report is silent`);
      }
      console.log('PASS: diagnostics — lift / lower: a node with no source form reaches channels 1+2; --quiet changes the terminal only');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  // …and code that no spelling of inline code holds: it has the code sign's closer and the long form's own (#488).
  {
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-rewrite-'));
    try {
      const both = join(dir, 'both-closers.emd');
      writeFileSync(both, 'One.\n\nWords `` a `> </inline-code> b `` after.\n\nMore.\n', 'utf8');
      for (const argv of REWRITE_COMMANDS) {
        const name = argv.join(' ');
        const { out, err } = runBothWays(argv, both, dir);
        assert.equal(out, 'One.\n\nWords ??serializer: no source form for a "inline-code" tag?? after.\n\nMore.\n', `${name}: a marker stands where the code stood, and the rest is written`);
        assert.ok(/both-closers\.emd/.test(err) && /3:7-3:34 warning no source form for a "inline-code" tag: a marker was written in its place, and its text is not in the output/.test(err),
          `${name}: the line names the file, the place and the tag: ${err}`);
      }
      console.log('PASS: diagnostics — lift / lower: code that no form holds is named with its place (#488)');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  // Event 2 — the document's strict mode does not read the register that was asked for.
  {
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-rewrite-'));
    try {
      const strictDoc = (mode) => {
        const path = join(dir, `strict-${mode}.emd`);
        writeFileSync(path, `<config strict-mode=${mode} />\n\n<section | Title>\n\nSome <b | bold> text.\n`, 'utf8');
        return path;
      };
      const canonical = strictDoc('canonical'), sigil = strictDoc('sigil');
      const swaps = [ // [command, document, the facts the message names, the command that writes the same bytes]
        [['lower', '--markdown'], canonical, 'strict-mode=canonical: this document does not read the "markdown" register, so the output is written in the "canonical" register', ['lift']],
        [['lower'], canonical, 'strict-mode=canonical: this document does not read the "shorthand" register, so the output is written in the "canonical" register', ['lift']],
        [['lower', '--markdown'], sigil, 'strict-mode=sigil: this document does not read the "markdown" register, so the output is written in the "shorthand" register', ['lower']],
      ];
      for (const [argv, path, text, sameAs] of swaps) {
        const name = `${argv.join(' ')} on ${basename(path)}`;
        const { out, err } = runBothWays(argv, path, dir);
        assert.equal(out, invoke([...sameAs, '--quiet', path]).out, `${name}: writes what '${sameAs.join(' ')}' writes`);
        assert.ok(err.includes(text), `${name}: channel 1 says which register was not read and which was written: ${err}`);
        assert.ok(err.includes('diagnostics summary — 1 message in 1 file') && err.includes('1 × serializer:register-not-read'),
          `${name}: channel 2 counts the one message under its rule: ${err}`);
      }
      // Nothing to say ⇒ nothing said: the register asked for is one the document reads.
      for (const [argv, path] of [[['lift'], canonical], [['lift'], sigil], [['lower'], sigil]]) {
        assert.equal(invoke([...argv, path]).err, '', `${argv.join(' ')} on ${basename(path)}: the register asked for is read, so the run is silent`);
      }
      console.log('PASS: diagnostics — lower: a register the document does not read is reported with what was written in its place');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  // What the gate says while the command reads the document reaches the seam too (#480): the commands that
  // write the document again are where words the gate drops are lost for good (delivery-modes.md, "Commands that
  // write source"). A fence whose first line the reader of the sign's opener cannot read: the code is kept, the
  // words after its language are dropped, and each command names them, as render does.
  {
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-rewrite-'));
    try {
      const fence = join(dir, 'fence-words.emd');
      writeFileSync(fence, 'Alpha.\n\n```python title="demo\nx = 1\n```\n', 'utf8');
      const rendered = invoke(['render', fence, '--fragment', '--no-embed']).err;
      assert.ok(rendered.includes('title="demo') && rendered.includes('1 × code-block:fence-words'), `render names the words it did not read: ${rendered}`);
      for (const argv of REWRITE_COMMANDS) {
        const name = argv.join(' ');
        const { out, err } = runBothWays(argv, fence, dir);
        assert.ok(out.includes('x = 1') && !out.includes('demo'), `${name}: the code is written, the words are not: ${out}`);
        assert.ok(err.includes('title="demo'), `${name}: channel 1 names the words it did not read: ${err}`);
        assert.ok(err.includes('diagnostics summary — 1 message in 1 file') && err.includes('1 × code-block:fence-words'),
          `${name}: channel 2 counts the one message under the gate's rule: ${err}`);
      }
      console.log('PASS: diagnostics — lift / lower: what the gate says while the command reads the document is reported (a fence\'s words not read)');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  // ── CLI: the importers' --emd — the same writer, the same file (#489) ────────────────
  // Their report now follows the write, so a serializer event would land on the file that
  // already holds the importer's own messages. No importer input yields a serializer event
  // today (each builds only node types the serializer has a case for), so what can be shown
  // from the command line is that the importer's messages still arrive and the bytes are
  // the serializer's. That all four commands go through ONE writer is the source guard below.
  {
    const PNAS = join(FIXTURES, 'pnas_sample.xml');
    const { code, out, err } = invoke(['import-jats', '--emd', PNAS]);
    assert.equal(code, 0, 'import-jats --emd exits 0');
    const gated = canonicalizeTree(importJats(readFileSync(PNAS, 'utf8'), { onDropped: () => {} }), new VFile({ path: PNAS }));
    assert.equal(out, serializeCanonical(gated),
      'import-jats --emd: standard output is the serializer\'s bytes, written from the gate\'s tree');
    assert.ok(err.includes('jats-import: dropped') && err.includes('× jats-import:dropped'),
      `import-jats --emd: the importer's dropped-element messages reach channels 1+2: ${err}`);
    const quiet = invoke(['import-jats', '--emd', '--quiet', PNAS]);
    assert.equal(quiet.err, '', 'import-jats --emd --quiet: nothing on the terminal');
    assert.equal(quiet.out, out, 'import-jats --emd --quiet: standard output is the same bytes');

    // SOURCE GUARD (the no-stack.test.js pattern): cli.js calls the serializer in one place —
    // the writer that turns its events into messages. A second call site would write source
    // that can report nothing.
    const cliSource = readFileSync(join(__dirname, '..', 'src', 'cli.js'), 'utf8');
    assert.equal((cliSource.match(/serializeCanonical\(/g) || []).length, 1,
      'cli.js: one call to serializeCanonical( — every command that writes source goes through the one writer');
    console.log('PASS: diagnostics — import-jats --emd: the importer\'s messages still arrive; one writer for every source-writing command');
  }

  // ── import: each loss in the table's words, said once with its count (#187, slice 3) ──
  // notes/specs/interchange.md, "Import loss accounting": the same message said again is printed
  // once with its count, as Pandoc's own warnings are; a row reported once a run (`summary`) is
  // said once. The tree is built by hand, so no Pandoc runs.
  {
    const lines = (n) => ({ t: 'LineBlock', c: Array.from({ length: n }, (_, i) => [{ t: 'Str', c: `line${i}` }]) });
    const ast = { meta: {}, blocks: [lines(2), lines(2), lines(2),
      { t: 'Para', c: [{ t: 'Str', c: 'a' }, { t: 'LineBreak' }, { t: 'Str', c: 'b' }, { t: 'LineBreak' }, { t: 'Str', c: 'c' }] }] };
    const account = lossAccount();
    convertPandoc(ast, { onDropped: account.onDropped });
    const file = new VFile({ path: 'losses.md' });
    account.report(file);
    assert.deepEqual(file.messages.map((m) => `${m.source}:${m.ruleId} ${m.reason}`), [
      "pandoc-import:noted pandoc-import: A line block's line breaks are not kept; its lines join into one paragraph. (3 times)",
      'pandoc-import:noted pandoc-import: A hard line break is not kept; the two lines join with a space.',
    ], 'import: each loss said once, in its row\'s words, with its count, under the word `noted`, true of every line (reply 29-26)');
    const exported = lossAccount('pandoc-export');
    exported.onDropped('A probe line.');
    const out = new VFile({ path: 'probe.emd' });
    exported.report(out);
    assert.deepEqual(out.messages.map((m) => `${m.source}:${m.ruleId}`), ['pandoc-export:noted'], 'export: the same word');
    console.log('PASS: diagnostics — import: each loss is said once in the table\'s words, with its count');
  }

  // ── writeImported: the gate runs before the writer, on the same file (#187, slice 3) ──
  // No corpus input makes the gate speak on an import, so these trees are built by hand. What
  // the gate reports lands on the file that holds the importer's messages, and the file goes
  // to the seam once. When the gate throws (a malformed tree: an importer's bug), the file
  // still goes to the seam, as when the write throws (delivery-modes.md, "Commands that write
  // source"): the importer's messages on it are not lost.
  {
    const reported = [];
    const diag = { report: (file) => reported.push(file) };
    const deep = new VFile({ path: 'deep.emd' });
    deep.message('pandoc-import: A probe line.', undefined, 'pandoc-import:noted');
    writeImported({ type: 'root', children: [{ type: 'heading', depth: 5, children: [{ type: 'text', value: 'Deep' }] }] }, deep, diag);
    assert.deepEqual(reported, [deep], 'writeImported: the file goes to the seam once');
    assert.deepEqual(deep.messages.map((m) => `${m.source}:${m.ruleId}`),
      ['pandoc-import:noted', 'normalize-to-canonical:heading-depth-out-of-range'],
      'writeImported: the gate\'s message lands on the file that holds the importer\'s');

    reported.length = 0;
    const broken = new VFile({ path: 'broken.emd' });
    broken.message('pandoc-import: A probe line.', undefined, 'pandoc-import:noted');
    assert.throws(() => writeImported({ type: 'root', children: [null] }, broken, diag), 'writeImported: a malformed tree throws');
    assert.deepEqual(reported, [broken], 'writeImported: when the gate throws, the file still goes to the seam, once');
    console.log('PASS: diagnostics — writeImported: the gate\'s messages join the importer\'s on one file; a throw in the gate loses none');
  }

  // ── A message is said in one way, to the run (delivery-modes.md, "Diagnostics"; cause 4 of review 4) ──────────────
  // Every message goes on a run's record, and the terminal, the summary and the page's record are printed from it:
  // nothing is printed to the console beside it, the summary counts every message the terminal prints, and a page's
  // record holds what was said before the page was written. --quiet prints none of it.
  {
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-one-way-'));
    // The page's own record: the messages its recap script carries.
    const recordOf = (html) => JSON.parse(/<script data-enscribe-diagnostics>[\s\S]*\}\)\((\[[\s\S]*\])\)<\/script>/.exec(html)?.[1] ?? '[]');
    // The command, run here, with the console watched.
    const onTheRun = (argv) => {
      const consoled = [];
      const was = { warn: console.warn, error: console.error, log: console.log };
      console.warn = (...a) => consoled.push(a.join(' '));
      console.error = (...a) => consoled.push(a.join(' '));
      console.log = (...a) => consoled.push(a.join(' '));
      let r;
      try { r = invoke(argv); } finally { Object.assign(console, was); }
      assert.deepEqual(consoled, [], `${argv.join(' ')}: nothing is printed outside the run's record`);
      return r;
    };
    try {
      // An article given a title in <meta> and words after `<article |`: the one in <meta> is the title, the <article> is
      // shown as typed (article.md, "An `<article>` the author writes"), and the warning names the file and the line of
      // the <article> tag, is counted, and stands in the page's record.
      writeFileSync(join(dir, 'survey.emd'), '<meta>\n<title | River survey>\n</meta>\n\n<article | Lake survey>\n\nThe survey counted otters along the river.\n', 'utf8');
      const titled = onTheRun(['render', join(dir, 'survey.emd'), '-o', join(dir, 'survey.html')]);
      assert.equal(titled.code, 0, titled.err);
      assert.ok(/5:1-5:\d+ +warning +<article> is no tag to write: a document's kind is its <meta>'s, as <meta article>, so the tag is shown as typed/.test(titled.err), `with its line:\n${titled.err}`);
      assert.ok(/1 message in 1 file/.test(titled.err) && /1 × meta:kind-outside/.test(titled.err), `counted:\n${titled.err}`);
      assert.deepEqual(recordOf(readFileSync(join(dir, 'survey.html'), 'utf8')).map(({ file, line, kind }) => [file, line, kind]),
        [['survey.emd', 5, 'meta:kind-outside']], 'the page\'s record holds it, with its file and line');

      // A page that shows a picture that is not there, and holds a tag Enscribe does not know.
      mkdirSync(join(dir, 'heron'));
      const heron = join(dir, 'heron', 'count.emd');
      writeFileSync(heron, '<meta type=article>\n<title | Heron counts>\n</meta>\n\n<fig src="heron.png" | A heron at the weir.>\n\nThe count rose in <spring | March>.\n', 'utf8');
      const missing = 'count.emd names heron.png: file not found; the page shows it missing';
      const twoCounted = (r, how) => {
        assert.equal(r.code, 0, `${how}: exits 0; stderr:\n${r.err}`);
        assert.equal(r.err.split(missing).length - 1, 1, `${how}: the picture is said once:\n${r.err}`);
        assert.ok(/2 messages in 1 file/.test(r.err) && /1 × files:not-found/.test(r.err) && /1 × enscribe:unknown-tag/.test(r.err),
          `${how}: the summary counts both:\n${r.err}`);
      };
      // To standard output, the picture is said too (before, it was said only when the page went to a file).
      twoCounted(onTheRun(['render', heron]), 'render to standard output');
      for (const command of ['render', 'build']) {
        const at = join(dir, `heron-${command}.html`);
        twoCounted(onTheRun([command, heron, '-o', at]), `${command} -o`);
        const record = recordOf(readFileSync(at, 'utf8'));
        assert.deepEqual(record.map(({ message, kind }) => [message, kind]),
          [['unknown tag <spring>', 'enscribe:unknown-tag'], [missing, 'files:not-found']], `${command}: the page's record holds the picture`);
        const quiet = onTheRun([command, heron, '-o', at, '--quiet']);
        assert.deepEqual([quiet.code, quiet.err], [0, ''], `${command} --quiet: prints nothing`);
        assert.equal(recordOf(readFileSync(at, 'utf8')).length, 2, `${command} --quiet: the page keeps its record`);
      }
      // A live folder and a one-file page: the build's own record says the picture, and the summary counts it; the page
      // says its run's own messages when it is opened.
      for (const [how, argv] of [['build --live', ['--live', '-o', join(dir, 'live')]], ['build --single-file', ['--single-file', '-o', join(dir, 'one.html')]]]) {
        const r = onTheRun(['build', heron, ...argv]);
        assert.equal(r.code, 0, r.err);
        assert.ok(r.err.split(missing).length - 1 === 1 && /1 message in 1 file/.test(r.err) && /1 × files:not-found/.test(r.err), `${how}: said and counted:\n${r.err}`);
        assert.equal(onTheRun(['build', heron, ...argv, '--quiet']).err, '', `${how} --quiet: prints nothing`);
      }

      // A website whose menu names a page that is not there: what its build says of the whole site is on the site's
      // record, said and counted under its main file, each with its kind (website.md, "What a site says of itself").
      mkdirSync(join(dir, 'site'));
      writeFileSync(join(dir, 'site', 'site.emd'), '<meta type=website>\n<title | Otter notes>\n</meta>\n\n<nav>\n<item src="home" +homepage | Home>\n<item src="gone" | Gone>\n</nav>\n', 'utf8');
      writeFileSync(join(dir, 'site', 'home.emd'), '<meta>\n<title | Home>\n</meta>\n\nThe otters came back in May.\n', 'utf8');
      const site = onTheRun(['build', join(dir, 'site', 'site.emd'), '-o', join(dir, 'site-out')]);
      assert.equal(site.code, 0, site.err);
      assert.ok(site.err.includes('could not load "gone": file not found; its page says so')
        && /site\.emd: 2/.test(site.err) && /1 × page:not-read/.test(site.err) && /1 × page:failed/.test(site.err), `the site's record, counted:\n${site.err}`);
      assert.ok(!/enscribe build \(website\)/.test(site.err), 'no line of its own beside the record');
      console.log('PASS: diagnostics — a message is said in one way, to the run: a title given twice (its line), a picture that is not there (render, build, live, one file) and a website\'s build are counted, and a page\'s record holds them; nothing is printed beside the record');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  // ── Tier 2 (opportunistic): the recap script in a REAL browser console ───────
  {
    const driver = await detectDriver();
    const chromium = findChromium();
    if (!driver) {
      console.log('SKIP: diagnostics browser recap — no playwright/puppeteer driver importable.');
      console.log('      Human check: open a warns.emd render in a browser; the console must show');
      console.log('      "[enscribe] …warns.emd:5:12 — cite-resolution: no <library> in scope…".');
    } else {
      const dir = mkdtempSync(join(tmpdir(), 'enscribe-recap-'));
      let browser = null;
      try {
        const { out } = invoke(['render', WARNS]);
        const htmlPath = join(dir, 'warns.html');
        writeFileSync(htmlPath, out, 'utf8');
        browser = await openBrowser(driver, /-core$/.test(driver.name) ? chromium : undefined);
        const page = await browser.page(false);
        const seen = [];
        page.onConsole((type, text) => seen.push({ type, text }));
        await page.goto(pathToFileURL(htmlPath).href);
        const recaps = seen.filter((c) => c.text.startsWith('[enscribe]'));
        assert.equal(recaps.length, 2, 'both messages recap to the real browser console');
        assert.ok(recaps.every((c) => c.type === 'warning' || c.type === 'warn'), 'as console.warn');
        assert.ok(recaps[0].text.includes('warns.emd:5:12') && recaps[0].text.includes('no <library> in scope for "ghost2020"'),
          'the recap carries file:line:col provenance and the message');
        console.log('PASS: diagnostics — the emitted recap script prints to a REAL browser console (Tier 2)');
      } finally {
        if (browser) await browser.close();
        rmSync(dir, { recursive: true, force: true });
      }
    }
  }
}
