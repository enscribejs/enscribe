// #562 — the parser's registers are stated once, and every parser Enscribe assembles uses it.
//
// micromark tries the constructs of an extension combined later before those of one combined
// earlier, so the order in which remark-math, remark-gfm and Enscribe's syntax are combined decides
// which construct a character reaches first. `enscribeParser()` (src/parser/index.js) is the one
// statement of that order: the Markdown extensions, then Enscribe's syntax. This test pins the
// statement, checks the order it produces in the outer pipeline, and holds every place `src/`
// assembles a parser to it — so that a seventh copy of the list cannot drift from the others.

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import remarkParse from 'remark-parse';
import remarkMath from 'remark-math';
import remarkGfm from 'remark-gfm';
import remarkEnscribe, { enscribeParser } from '../src/parser/index.js';
import { unified } from 'unified';
import { buildEnscribePipeline, enscribeInterpreter } from '../src/interpreter/index.js';
import { buildStrictOffProcessor } from '../src/interpreter/lib/strict-mode.js';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');

// ─── The statement ────────────────────────────────────────────────────────────────────────
{
  assert.deepEqual(enscribeParser().plugins, [remarkMath, remarkGfm, [remarkEnscribe, { sigils: true }]],
    'the registers: remark-math, remark-gfm, then Enscribe (last, so its constructs are tried first)');
  assert.deepEqual(enscribeParser({ sigils: false }).plugins, [remarkMath, remarkGfm, [remarkEnscribe, { sigils: false }]],
    'sigils: false reaches remarkEnscribe');
  assert.deepEqual(enscribeParser({ markdown: false, sigils: true }).plugins, [[remarkEnscribe, { sigils: true }]],
    'markdown: false leaves the Markdown extensions out');
  console.log('PASS: enscribeParser() states the registers in one order, Enscribe last');
}

// ─── The order it produces ────────────────────────────────────────────────────────────────
{
  const order = (proc) => {
    proc.freeze();
    return proc.attachers.map(([plugin]) => plugin);
  };
  const outer = order(buildEnscribePipeline({}));
  const at = (p) => outer.indexOf(p);
  assert.equal(outer.filter((p) => p === remarkEnscribe).length, 1, 'remarkEnscribe is attached once');
  assert.ok(at(remarkParse) === 0, 'remarkParse first');
  assert.ok(at(remarkMath) > 0 && at(remarkGfm) > at(remarkMath) && at(remarkEnscribe) > at(remarkGfm),
    `outer pipeline: math, then GFM, then Enscribe — got ${outer.map((p) => p.name).join(', ')}`);

  const strict = order(buildStrictOffProcessor('sigil'));
  assert.ok(strict.includes(remarkEnscribe) && !strict.includes(remarkMath) && !strict.includes(remarkGfm),
    'a strict-mode processor has Enscribe and no Markdown extension');
  console.log('PASS: the outer pipeline combines math, GFM, then Enscribe; strict mode has Enscribe alone');
}

// ─── Every assembly uses it ───────────────────────────────────────────────────────────────
//
// Every `.use(remarkParse)` chain in src/ continues with the statement — `.use(enscribeParser(…))`,
// or `.use(enscribeInterpreter, …)`, which registers it itself — and no file attaches remark-math,
// remark-gfm or remarkEnscribe on its own. The sites are named, so that a new one is added here on
// purpose.
{
  const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.js') ? [join(dir, e.name)] : []);
  const sites = {};
  for (const file of files(SRC)) {
    const code = readFileSync(file, 'utf8').replace(/^\s*(\/\/|\*).*$/gm, ''); // comments out
    const rel = relative(SRC, file).split('\\').join('/');
    for (const name of ['remarkMath', 'remarkGfm', 'remarkEnscribe']) {
      assert.ok(!new RegExp(`\\.use\\(\\s*${name}\\b`).test(code), `${rel}: attaches ${name} directly — use enscribeParser()`);
    }
    for (const m of code.matchAll(/\.use\(\s*remarkParse\s*\)\s*\.use\(\s*([A-Za-z]+)/g)) {
      assert.ok(m[1] === 'enscribeParser' || m[1] === 'enscribeInterpreter',
        `${rel}: a parser assembled with .use(remarkParse).use(${m[1]}…) — use enscribeParser()`);
      sites[rel] = (sites[rel] ?? 0) + 1;
    }
    for (const m of code.matchAll(/this\.use\(\s*enscribeParser\(/g)) sites[`${rel} (this.use)`] = (sites[`${rel} (this.use)`] ?? 0) + 1;
  }
  assert.deepEqual(sites, {
    // buildEnscribePipeline, the inner (recursive-content) processor, the recovery processor, and
    // registersOnParser (lift's first parse, and the gate's steps in canonicalizeTree)
    'interpreter/index.js': 4,
    // the interpreter's own registration on the outer processor
    'interpreter/index.js (this.use)': 1,
    // the table-cell parser and its inner processor
    'interpreter/lib/parse-inline.js': 2,
    // the strict modes' registers-off processor
    'interpreter/lib/strict-mode.js': 1,
  }, 'the parser assemblies in src/');
  console.log('PASS: every parser assembly in src/ uses enscribeParser() (7 sites, named)');
}

// ─── A caller's own remarkEnscribe is refused ─────────────────────────────────────────────
//
// The interpreter registers the parser itself. A caller who also registers remarkEnscribe — the way
// the package README showed before #562, ahead of the interpreter, or after it — has Enscribe's
// syntax combined before remark-math and remark-gfm, and gets a different page with no message.
// The interpreter refuses that setup with a plain message (ruled 2026-12-11).
{
  const src = '| A | <b | B |\n- item\nmore>\n';
  const refused = /remove remarkEnscribe from this processor/;
  assert.throws(() => unified().use(remarkParse).use(remarkEnscribe).use(enscribeInterpreter).processSync(src), refused,
    'the README\'s old setup, remarkEnscribe ahead of the interpreter, is refused at setup');
  assert.throws(() => unified().use(remarkParse).use(enscribeInterpreter).use(remarkEnscribe).processSync(src), refused,
    '…and remarkEnscribe after the interpreter, which combines it ahead of the Markdown registers too');
  assert.doesNotThrow(() => unified().use(remarkParse).use(enscribeInterpreter).processSync(src), 'the interpreter alone sets up');
  assert.doesNotThrow(() => buildEnscribePipeline({}).processSync(src), 'buildEnscribePipeline sets up');
  console.log('PASS: a caller\'s own remarkEnscribe, ahead of the Markdown registers, is refused at setup');
}
