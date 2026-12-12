// The call to Pandoc (#538): notes/specs/interchange.md, "The call to Pandoc".
//
// One function in src/pandoc-import.js starts Pandoc, always under a time and a memory limit, in
// the input's folder, and Pandoc's warnings reach the run's report. These cases hold that:
//
//   one place     no other line in the repository starts Pandoc; that one passes the memory limit on
//                 Pandoc's command line and the time limit to Node, and refuses a limit that is not
//                 one (needs no Pandoc);
//   flags         --pandoc-time and --pandoc-memory refuse a bad value with one line (needs no Pandoc);
//   memory        a looping input under small limits ends inside them with one line: the memory
//                 limit on a Pandoc that hits it, Pandoc's own report on one that catches the loop;
//   time          an input that loops slowly ends at the time limit, with one line;
//   unreadable    a document Pandoc cannot read: one line, Pandoc's reason in it once (also when
//                 Pandoc's error points at a blank line);
//   folder        `\input{sections/intro}` resolves against the input's folder, not this process's;
//   reader        a custom reader named by a relative path is read from the caller's folder, and
//                 Pandoc is given it relative to the input's folder; Pandoc's words name it as the
//                 caller typed it, wherever the input is and wherever Pandoc found it, so no home
//                 path reaches a page; a reader that is a symlink keeps its name;
//   warning       Pandoc's warning about a missing include is in the run's report and its summary.
//   warning, then stopped   a warning Pandoc gave before it stopped is reported, then the one line;
//   repeated      a warning Pandoc repeats without end is one message with a count, and the run ends
//                 at its limit (or Pandoc's own report of the loop) with the one line;
//   bounded       a run that did not finish lists the first 20 different warnings, then how many
//                 more; a run that finished lists every different warning;
//   cut line      a line a kill cut in the middle is not reported as a warning (a stand-in Pandoc,
//                 which cuts a line every time; it needs no Pandoc);
//   continued     a warning of several lines stays one message, on a run that failed as on one
//                 that finished, and the one line holds only the error.
//
// Each case drives `enscribe import` in process (run(), as cli.test.js does). The inputs are under
// test/pandoc-call/, not test/fixtures/: the import guard asks every importable file under
// fixtures/ for a stored Pandoc tree, and a looping input cannot have one.
//
// Every case runs, and the failures are reported together, so a red run shows each case's state.
// With no Pandoc on PATH the cases that need it are skipped, and one line says how many.
import assert from 'node:assert';
import { fileURLToPath } from 'node:url';
import { delimiter, dirname, isAbsolute, join, relative, sep } from 'node:path';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { run } from '../src/cli.js';
import * as pandocImport from '../src/pandoc-import.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const INPUTS = join(__dirname, 'pandoc-call');
const REPO_ROOT = join(__dirname, '..', '..', '..');

function sink() {
  return { text: '', write(s) { this.text += s; return true; } };
}

/** `enscribe <argv>` in process: exit code, stdout, stderr's non-empty lines, seconds taken. */
function invoke(argv) {
  const out = sink(), err = sink();
  const t0 = Date.now();
  const code = run(argv, { stdout: out, stderr: err });
  return { code, out: out.text, err: err.text, lines: err.text.split('\n').filter((l) => l.trim() !== ''), secs: (Date.now() - t0) / 1000 };
}

// The two failures' lines, as interchange.md states them.
const LIMIT_TAIL = 'and was stopped. Pandoc reads some inputs without end; in LaTeX, a macro that names itself after \\@ifnextchar is one. Simplify such a definition, or raise the limit.';
const memoryLine = (input, size) => `enscribe: Pandoc did not finish reading ${input}: it reached its memory limit (--pandoc-memory ${size}) ${LIMIT_TAIL}`;
const timeLine = (input, seconds) => `enscribe: Pandoc did not finish reading ${input}: it ran for its time limit (--pandoc-time ${seconds}) ${LIMIT_TAIL}`;
const STOPPED_TAIL = '. Change the source there, or try a newer Pandoc.';
const stoppedPrefix = (input) => `enscribe: Pandoc could not read ${input}: `;

/**
 * One line, and it is a limit's line or Pandoc's own report of the loop. Returns which. Pandoc's
 * reason names the file, so the inputs' names hold no "loop": only Pandoc's own report can match.
 */
function endedInsideLimits(r, input, limitLine) {
  assert.equal(r.code, 1, `exits 1 (got ${r.code}); stderr:\n${r.err}`);
  assert.equal(r.out, '', 'writes nothing to stdout');
  assert.equal(r.lines.length, 1, `exactly one line on stderr (got ${r.lines.length}):\n${r.err}`);
  const [line] = r.lines;
  if (line === limitLine) return 'the limit';
  const reason = line.startsWith(stoppedPrefix(input)) && line.endsWith(STOPPED_TAIL)
    ? line.slice(stoppedPrefix(input).length, -STOPPED_TAIL.length) : '';
  assert.ok(/loop/i.test(reason), `the line is the limit's, or Pandoc reporting the loop itself; got:\n${line}`);
  return 'Pandoc reporting the loop';
}

// Not searched: dependencies, git and editor folders, the notes' archived bundles, and build output.
const NOT_SOURCE = new Set(['node_modules', 'notes', 'site', 'dist']);

/** Every JavaScript source file under `dir`, except bundles and the folders above. */
function sourceFiles(dir) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (NOT_SOURCE.has(e.name) || e.name.startsWith('.')) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...sourceFiles(p));
    else if (/\.(c|m)?js$/.test(e.name) && !e.name.endsWith('.global.js')) out.push(p);
  }
  return out;
}

export function run_tests() {
  const version = pandocImport.pandocVersion?.() ?? (pandocImport.hasPandoc() ? 'unknown version' : null);
  const failures = [];
  const passed = [];
  let skipped = 0;
  const check = (name, needsPandoc, body) => {
    if (needsPandoc && !version) { skipped++; return; }
    try {
      const note = body();
      passed.push(note ? `${name} (${note})` : name);
    } catch (e) {
      failures.push(`${name}: ${e?.message ?? e}`);
    }
  };

  check('one place starts Pandoc, with the memory limit on its command line', false, () => {
    const starts = [];
    for (const file of sourceFiles(REPO_ROOT)) {
      const src = readFileSync(file, 'utf8');
      for (const m of src.matchAll(/\b(?:spawnSync|spawn|execFileSync|execFile|execSync|exec)\(\s*(['"`])pandoc\b[^\n]*/g)) {
        starts.push({ file: relative(REPO_ROOT, file).split(sep).join('/'), call: m[0] });
      }
    }
    assert.equal(starts.length, 1, `exactly one line starts Pandoc; found ${starts.length}:\n${starts.map((s) => `  ${s.file}: ${s.call}`).join('\n')}`);
    assert.equal(starts[0].file, 'packages/cli/src/pandoc-import.js', `the one start is in pandoc-import.js (got ${starts[0].file})`);
    assert.match(starts[0].call, /\[\s*'\+RTS',\s*`-M\$\{/, `the one start passes +RTS -M<memory> first: ${starts[0].call}`);
    const src = readFileSync(join(REPO_ROOT, starts[0].file), 'utf8');
    const start = src.slice(src.indexOf('function startPandoc('), src.indexOf('\n}\n', src.indexOf('function startPandoc(')));
    assert.ok(start.includes('timeout: limits.seconds * 1000') && start.includes("killSignal: 'SIGKILL'"), `the one start passes the time limit and SIGKILL:\n${start}`);
  });

  check('the one place refuses a limit that would leave Pandoc unbounded', false, () => {
    const input = join(INPUTS, 'unreadable.tex');
    for (const limits of [{ seconds: 0, memory: '2g' }, { seconds: null, memory: '2g' }, { seconds: '', memory: '2g' }, { memory: '2g' },
      { seconds: 1.5, memory: '2g' }, { seconds: 120, memory: '' }, { seconds: 120, memory: 'undefined' }, { seconds: 120 }]) {
      // A TypeError, before any start: not a tree, not PandocMissingError, not PandocError.
      assert.throws(() => pandocImport.runPandoc(input, 'latex', { limits }), TypeError, `runPandoc refuses ${JSON.stringify(limits)}`);
      assert.throws(() => pandocImport.pandocVersion(limits), TypeError, `pandocVersion refuses ${JSON.stringify(limits)}`);
    }
  });

  check('a bad limit is refused with one line', false, () => {
    const time = invoke(['import', join(INPUTS, 'unreadable.tex'), '--pandoc-time', '2x']);
    assert.equal(time.code, 1);
    assert.deepEqual(time.lines, ['enscribe: --pandoc-time takes a whole number of seconds (got 2x)']);
    const memory = invoke(['import', join(INPUTS, 'unreadable.tex'), '--pandoc-memory', '4GB']);
    assert.equal(memory.code, 1);
    assert.deepEqual(memory.lines, ['enscribe: --pandoc-memory takes a size such as 512m or 4g (got 4GB)']);
    const none = invoke(['import', join(INPUTS, 'unreadable.tex'), '--pandoc-time']);
    assert.deepEqual(none.lines, ['enscribe: --pandoc-time needs a number of seconds']);
  });

  check('a looping input ends inside its memory limit, with one line', true, () => {
    const input = join(INPUTS, 'endless-macro.tex');
    const r = invoke(['import', input, '--emd', '--pandoc-memory', '64m', '--pandoc-time', '20']);
    const how = endedInsideLimits(r, input, memoryLine(input, '64m'));
    assert.ok(r.secs < 20, `ends before the time limit (took ${r.secs} s)`);
    return `Pandoc ${version}: ${how}, ${r.secs.toFixed(1)} s`;
  });

  check('an input that loops slowly ends at its time limit, with one line', true, () => {
    const input = join(INPUTS, 'endless-macro-slow.tex');
    const r = invoke(['import', input, '--emd', '--pandoc-time', '2', '--pandoc-memory', '256m']);
    const how = endedInsideLimits(r, input, timeLine(input, '2'));
    assert.ok(r.secs < 10, `ends soon after the 2 s limit (took ${r.secs} s)`);
    return `Pandoc ${version}: ${how}, ${r.secs.toFixed(1)} s`;
  });

  check('a document Pandoc cannot read: one line, its reason once', true, () => {
    const input = join(INPUTS, 'unreadable.tex');
    const r = invoke(['import', input, '--emd']);
    assert.equal(r.code, 1, `exits 1 (got ${r.code})`);
    assert.equal(r.lines.length, 1, `exactly one line on stderr (got ${r.lines.length}):\n${r.err}`);
    const [line] = r.lines;
    assert.ok(line.startsWith(stoppedPrefix(input)), `names the input: ${line}`);
    assert.ok(line.endsWith(STOPPED_TAIL), `says what the author can do: ${line}`);
    assert.match(line, /\(line 3, column \d+\)/, `carries Pandoc's line and column: ${line}`);
    assert.ok(!line.includes('^') && !line.includes('Command failed'), `no caret, no Node wrapper: ${line}`);
  });

  check('an error at a blank line keeps Pandoc\'s reason', true, () => {
    const input = join(INPUTS, 'unreadable-at-blank.tex');
    const r = invoke(['import', input, '--emd']);
    assert.equal(r.lines.length, 1, `exactly one line on stderr (got ${r.lines.length}):\n${r.err}`);
    const [line] = r.lines;
    assert.ok(line.startsWith(stoppedPrefix(input)) && line.endsWith(STOPPED_TAIL), `Pandoc's stop: ${line}`);
    assert.match(line, /\(line 4, column 1\): \S/, `the reason follows the line and column: ${line}`);
  });

  check('\\input resolves against the input\'s folder', true, () => {
    const input = join(INPUTS, 'include', 'main.tex');
    assert.notEqual(process.cwd(), dirname(input), 'this test runs from another folder than the input\'s');
    const r = invoke(['import', input, '--emd']);
    assert.equal(r.code, 0, `exits 0; stderr:\n${r.err}`);
    assert.equal(r.err, '', `nothing on stderr:\n${r.err}`);
    assert.ok(r.out.includes('Opening') && r.out.includes('A line of opening text.'), `the included section is in the output:\n${r.out}`);
  });

  check('a custom reader named by a relative path is read from the caller\'s folder', true, () => {
    const reader = relative(process.cwd(), join(INPUTS, 'reader', 'lines-reader.lua'));
    const input = join(INPUTS, 'reader', 'text', 'two-lines.txt');
    assert.ok(!isAbsolute(reader) && !existsSync(join(dirname(input), reader)), `the reader's path means nothing from the input's folder: ${reader}`);
    const r = invoke(['import', input, '--emd', '--from', reader]);
    assert.equal(r.code, 0, `exits 0; stderr:\n${r.err}`);
    // Pandoc's Markdown reader would make the two lines one paragraph; this reader makes each its own.
    assert.match(r.out, /first line\n\nsecond line/, `the custom reader read the input, two paragraphs:\n${r.out}`);
  });

  check('a custom reader is read through a symlinked input folder, and named as typed', true, () => {
    const reader = relative(process.cwd(), join(INPUTS, 'reader', 'warn-then-read.lua'));
    const named = (r) => r.lines.filter((l) => /^\s*warning\s/.test(l)).map((w) => /Scripting warning at (\S+) line/.exec(w)?.[1]);
    const r = invoke(['import', join(INPUTS, 'reader', 'text', 'two-lines.txt'), '--emd', '--from', reader]);
    assert.equal(r.code, 0, `exits 0:\n${r.err}`);
    assert.deepEqual([...new Set(named(r))], [reader], `the reader as Pandoc's words name it:\n${r.err}`);
    // Through a symlinked folder: the path is computed between real folders, so Pandoc, which runs in
    // the folder's real path, still finds the reader.
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-pandoc-call-'));
    try {
      symlinkSync(join(INPUTS, 'reader', 'text'), join(dir, 'linked'));
      const viaLink = invoke(['import', join(dir, 'linked', 'two-lines.txt'), '--emd', '--from', reader]);
      assert.equal(viaLink.code, 0, `through a symlinked folder, exits 0:\n${viaLink.err}`);
      assert.deepEqual([...new Set(named(viaLink))], [reader], `the same name:\n${viaLink.err}`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  check('Pandoc\'s words name a custom reader as the caller typed it, wherever it was found', true, () => {
    const named = (r) => [...new Set(r.lines.filter((l) => /^\s*warning\s/.test(l)).map((w) => /Scripting warning at (\S+) line/.exec(w)?.[1]))];
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-pandoc-call-'));
    const savedHome = process.env.HOME, savedData = process.env.XDG_DATA_HOME;
    try {
      // An input outside the reader's folders: the path Pandoc is given climbs to the top and back down.
      copyFileSync(join(INPUTS, 'reader', 'text', 'two-lines.txt'), join(dir, 'doc.txt'));
      const typed = relative(process.cwd(), join(INPUTS, 'reader', 'warn-then-read.lua'));
      const page = join(dir, 'page.html');
      const r = invoke(['import', join(dir, 'doc.txt'), '--from', typed, '-o', page]);
      assert.equal(r.code, 0, `exits 0:\n${r.err}`);
      assert.deepEqual(named(r), [typed], `the warnings name the reader as typed:\n${r.err}`);
      const html = readFileSync(page, 'utf8');
      assert.ok(html.includes('warn-then-read.lua') && html.split('warn-then-read.lua').length === html.split(typed).length,
        'every mention of the reader in the page is the path as typed');
      // A reader Pandoc finds in its data folder (custom/), named by a bare name.
      mkdirSync(join(dir, 'data', 'pandoc', 'custom'), { recursive: true });
      copyFileSync(join(INPUTS, 'reader', 'warn-then-read.lua'), join(dir, 'data', 'pandoc', 'custom', 'installed-reader.lua'));
      process.env.HOME = dir;
      process.env.XDG_DATA_HOME = join(dir, 'data');
      const d = invoke(['import', join(dir, 'doc.txt'), '--emd', '--from', 'installed-reader.lua']);
      assert.equal(d.code, 0, `the data folder's reader is read:\n${d.err}`);
      assert.deepEqual(named(d), ['installed-reader.lua'], `and named as typed:\n${d.err}`);
    } finally {
      if (savedHome === undefined) delete process.env.HOME; else process.env.HOME = savedHome;
      if (savedData === undefined) delete process.env.XDG_DATA_HOME; else process.env.XDG_DATA_HOME = savedData;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  check('a custom reader that is a symlink keeps the name it was given', true, () => {
    // Pandoc's rule reads the `.lua` of the name; a link named `x.lua` to a file without it still names a reader.
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-pandoc-call-'));
    try {
      copyFileSync(join(INPUTS, 'reader', 'lines-reader.lua'), join(dir, 'reader-without-suffix'));
      symlinkSync(join(dir, 'reader-without-suffix'), join(dir, 'linked-reader.lua'));
      const r = invoke(['import', join(INPUTS, 'reader', 'text', 'two-lines.txt'), '--emd', '--from', relative(process.cwd(), join(dir, 'linked-reader.lua'))]);
      assert.equal(r.code, 0, `exits 0:\n${r.err}`);
      assert.match(r.out, /first line\n\nsecond line/, `the reader read the input:\n${r.out}`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  check('Pandoc\'s warning is in the run\'s report and its summary', true, () => {
    const input = join(INPUTS, 'warning', 'main.tex');
    const r = invoke(['import', input, '--emd']);
    assert.equal(r.code, 0, `exits 0; stderr:\n${r.err}`);
    assert.ok(r.out.includes('Before the part.') && r.out.includes('After the part.'), 'the rest of the document is written');
    assert.ok(!r.err.includes('[WARNING]'), `Pandoc's raw stderr does not reach the terminal:\n${r.err}`);
    assert.equal(r.err.split('Could not load include file missing-part.tex').length - 1, 1, `the warning is reported once:\n${r.err}`);
    assert.match(r.err, /pandoc-warning\s+pandoc-import/, `under its rule id, as the reporter prints it:\n${r.err}`);
    assert.match(r.err, /1 × pandoc-import:pandoc-warning/, `and counted in the summary:\n${r.err}`);
  });

  check('a warning Pandoc gave before it stopped is reported, then the one line', true, () => {
    const input = join(INPUTS, 'warning', 'stopped-after.tex');
    const r = invoke(['import', input, '--emd']);
    assert.equal(r.code, 1, `exits 1 (got ${r.code}); stderr:\n${r.err}`);
    const warning = r.err.indexOf('Could not load include file absent-part.tex');
    const line = r.lines.filter((l) => l.startsWith('enscribe: '));
    assert.ok(warning >= 0 && /pandoc-warning\s+pandoc-import/.test(r.err), `the warning is reported, under its rule id:\n${r.err}`);
    assert.equal(line.length, 1, `one enscribe line:\n${r.err}`);
    assert.ok(line[0].startsWith(stoppedPrefix(input)) && line[0].endsWith(STOPPED_TAIL), `it is Pandoc's stop:\n${line[0]}`);
    assert.ok(warning < r.err.indexOf(line[0]), `the warning comes first:\n${r.err}`);
  });

  check('a warning Pandoc repeats without end is one message with a count', true, () => {
    const input = join(INPUTS, 'endless-include.tex');
    const r = invoke(['import', input, '--emd', '--pandoc-time', '2', '--pandoc-memory', '256m']);
    const head = `${r.lines.length} lines on stderr, the first:\n${r.lines.slice(0, 6).join('\n')}`;
    assert.equal(r.code, 1, `exits 1 (got ${r.code}); ${head}`);
    const said = r.lines.filter((l) => l.includes('Could not load include file'));
    assert.equal(said.length, 1, `one message, the cut last line dropped; ${head}`);
    const count = /nowhere-to-be-found\.tex .*\((\d[\d,]*) times\)/.exec(said[0]);
    assert.ok(count && Number(count[1].replace(/,/g, '')) > 1, `with a count above one: ${said[0]}`);
    const end = r.lines.filter((l) => l.startsWith('enscribe: '));
    assert.equal(end.length, 1, `then one line; ${head}`);
    const how = end[0] === timeLine(input, '2') ? 'the limit' : 'Pandoc reporting the loop';
    if (how !== 'the limit') {
      assert.ok(end[0].startsWith(stoppedPrefix(input)) && /loop/i.test(end[0].slice(stoppedPrefix(input).length)), `the time limit's line, or Pandoc's own report of the loop: ${end[0]}`);
    }
    return `Pandoc ${version}: ${how}, ${count[1]} times`;
  });

  check('a run that did not finish lists the first 20 different warnings, then how many more', true, () => {
    const input = join(INPUTS, 'growing-include.tex');
    const r = invoke(['import', input, '--emd', '--pandoc-time', '2', '--pandoc-memory', '256m']);
    const head = `${r.lines.length} lines on stderr, the first:\n${r.lines.slice(0, 4).join('\n').slice(0, 600)}`;
    assert.equal(r.code, 1, `exits 1 (got ${r.code}); ${head}`);
    // 20 is the spec's number for a run that did not finish (interchange.md, "What Pandoc says").
    assert.equal(r.lines.filter((l) => l.includes('Could not load include file')).length, 20, `20 different warnings listed; ${head}`);
    const more = r.lines.filter((l) => /Pandoc: \d[\d,]* more different warnings?, not listed/.test(l));
    assert.equal(more.length, 1, `then one message saying how many more; ${head}`);
    const last = r.lines[r.lines.length - 1];
    assert.ok(last === timeLine(input, '2') || (last.startsWith(stoppedPrefix(input)) && /loop/i.test(last.slice(stoppedPrefix(input).length))),
      `and the one line last: ${last.slice(0, 300)}`);
    return `Pandoc ${version}: ${/(\d[\d,]*) more/.exec(more[0])[1]} more`;
  });

  check('a run that finished lists every different warning', true, () => {
    const input = join(INPUTS, 'many-missing.tex');
    const r = invoke(['import', input, '--emd']);
    assert.equal(r.code, 0, `exits 0; stderr:\n${r.err}`);
    assert.equal(r.lines.filter((l) => /Could not load include file missing-part-\d\d\.tex/.test(l)).length, 25, `all 25 listed:\n${r.err}`);
    assert.ok(!/more different warning/.test(r.err), `none left out:\n${r.err}`);
    assert.match(r.err, /25 × pandoc-import:pandoc-warning/, `and counted in the summary:\n${r.err}`);
  });

  // A stand-in Pandoc (a few lines of shell in test/pandoc-call/stand-in/) prints what Pandoc prints
  // when a kill cuts a line, every time. The real Pandoc does it only when the kill lands mid-line,
  // which depends on the machine's load (at +RTS -M16m: 4 runs of 12 on a quiet machine, none on a busy
  // one). The stand-ins need a POSIX shell, and no Pandoc.
  const withStandIn = (dir, argv) => {
    const saved = process.env.PATH;
    process.env.PATH = `${join(INPUTS, 'stand-in', dir)}${delimiter}${saved}`;
    try { return invoke(argv); } finally { process.env.PATH = saved; }
  };
  const warningsOf = (r) => r.lines.filter((l) => /^\s*warning\s/.test(l));
  if (process.platform === 'win32') skipped++;
  else check('a line a kill cut in the middle is not reported (a stand-in Pandoc)', false, () => {
    const input = join(INPUTS, 'include', 'main.tex');
    // At the memory limit, the runtime's own text lands on the cut line, which then ends with a line ending.
    const heap = withStandIn('heap-cut', ['import', input, '--emd', '--pandoc-memory', '16m']);
    assert.equal(heap.code, 1, `exits 1:\n${heap.err}`);
    const hw = warningsOf(heap);
    assert.ok(hw.length === 1 && /part\.tex at doc\.tex line 4 column 1 \(2 times\)/.test(hw[0]), `only the whole warning, counted:\n${hw.join('\n')}`);
    assert.equal(heap.lines[heap.lines.length - 1], memoryLine(input, '16m'), 'then the memory limit\'s line');
    // A last line with no line ending is dropped whatever the ending: here a run that finished.
    const finished = withStandIn('cut-at-end', ['import', input, '--emd']);
    assert.equal(finished.code, 0, `exits 0:\n${finished.err}`);
    const fw = warningsOf(finished);
    assert.ok(fw.length === 1 && /part\.tex at doc\.tex line 4 column 1/.test(fw[0]) && !/Could not lo\b/.test(fw[0]), `only the whole warning:\n${fw.join('\n')}`);
  });

  check('a warning of several lines stays one message, on a run that failed as on one that finished', true, () => {
    const input = join(INPUTS, 'reader', 'text', 'two-lines.txt');
    // Each reader warns twenty times, `first line` then an indented `second A` or `second B`.
    const twoKinds = (r) => {
      const warnings = r.lines.filter((l) => /^\s*warning\s/.test(l));
      assert.equal(warnings.length, 2, `two different warnings:\n${warnings.join('\n')}`);
      for (const kind of ['A', 'B']) {
        assert.ok(warnings.some((w) => new RegExp(`first line second ${kind} \\(10 times\\)`).test(w)), `"second ${kind}" ten times:\n${warnings.join('\n')}`);
      }
    };
    const failed = invoke(['import', input, '--emd', '--pandoc-time', '20', '--pandoc-memory', '256m',
      '--from', relative(process.cwd(), join(INPUTS, 'reader', 'warn-then-fail.lua'))]);
    assert.equal(failed.code, 1, `the failing reader exits 1:\n${failed.err}`);
    twoKinds(failed);
    const [line] = failed.lines.filter((l) => l.startsWith('enscribe: '));
    assert.ok(line.startsWith(stoppedPrefix(input)) && line.includes('the reader stops here') && !line.includes('second'), `the one line holds only the error: ${line}`);
    const finished = invoke(['import', input, '--emd', '--pandoc-time', '20', '--pandoc-memory', '256m',
      '--from', relative(process.cwd(), join(INPUTS, 'reader', 'warn-then-read.lua'))]);
    assert.equal(finished.code, 0, `the reading reader exits 0:\n${finished.err}`);
    twoKinds(finished);
  });

  for (const name of passed) console.log(`PASS: pandoc-call — ${name}`);
  if (skipped) console.log(`SKIP: pandoc-call — ${skipped} cases skipped (no Pandoc on PATH)`);
  assert.equal(failures.length, 0, `pandoc-call: ${failures.length} case(s) failed:\n${failures.map((f) => `  - ${f}`).join('\n')}`);
}
