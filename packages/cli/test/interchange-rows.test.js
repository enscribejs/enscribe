// The guard of the disposition tables (#491; notes/specs/interchange.md, "The guard").
//
// Every row of every table whose converter exists is run, on the command line's own path: the
// row's example, in its frame, through `enscribe export-jats` or `enscribe import-jats --emd`,
// and, for an export row, back through `import-jats --emd` and `render` on both sides. The guard
// holds the result to the row, check by check, and fails naming each row that does not hold:
//
//   from        the example holds the construct `from` names: for an export row, in the
//               canonical tree the example reads as, or, for an element the pipeline makes
//               (article-title, note-list), in the eHTML the example renders to; for an import
//               row, in the example's XML;
//   converter   the command runs, or refuses the input, and refuses only a `none` row;
//   to          `to` is in the output more often than in the bare frame's output (or is in it
//               at all, for a construct the bare frame itself holds, or a row whose frame is
//               only its example: an empty document still exports a title); `to: text` keeps the
//               construct's words and wraps no element round exactly them; a `none` row's words
//               are not in the output (an output that is not XML holds nothing);
//   round trip  export rows: `round-trip: maps` needs the two documents to render byte for byte
//               the same; a `degrades` round trip that gives back the row's own element must
//               render differently; a `none` round trip gives the words back nowhere;
//   back        `back` is in what comes back, by the same counting as `to`;
//   choice      on a row that names a choice, the default's `writes` is in the output, by the same
//               counting as `to`, and no other option's is (more often than in the bare frame's).
//
// What running does not check (the spec says so): `message` and `report` are what a converter
// prints, and no converter prints from the table yet (#496, #513).
//
// A (row, check) that does not hold and is listed in interchange-rows.known-failures.js is a known
// failure, held to the rules of round-trip-law.js: the list only shrinks.

import assert from 'node:assert';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SaxesParser } from 'saxes';
import { VOCABULARY } from '@enscribejs/ehtml';
import { INTERCHANGE } from '@enscribejs/ehtml/interchange';
import { liftToCanonicalMdast } from '@enscribejs/enscribe';
import { run } from '../src/cli.js';
import { THREW, judgeRegistry } from './round-trip-law.js';
import { CLASSES, KNOWN_FAILURES } from './interchange-rows.known-failures.js';

// The converter of each format, by the commands that run it. A table with no converter here
// fails: its rows would be rows nothing runs.
const CONVERTERS = {
  jats: { exportCommand: 'export-jats', importCommand: 'import-jats', extension: 'xml' },
};

// The checks, in the order they run; every row reports each.
const CHECKS = ['from', 'converter', 'to', 'choice', 'round trip', 'back'];

// How the canonical tree writes four constructs as Markdown nodes, by design: a paragraph is a
// <p> (elements/p.md), a list and its items are <list> and <li> (notes/specs/lists.md: <list>
// lowers to a Markdown list at the gate), and a comment is an `html` node. Permanent.
const CANONICAL_MDAST = { paragraph: 'p', list: 'list', listItem: 'li', html: 'comment' };

// TEMPORARY: Markdown nodes the gate does not yet make into the element they stand for. Each
// entry names the issue that removes it, and a probe; the guard fails when the gate rewrites the
// probe's node, so the entry is deleted then (Ariel's ruling on the dispositions-table note).
const GATE_GAPS = [
  { type: 'code', element: 'code-block', issue: '#480', probe: 'Alpha.\n\n```python\nx = 1\n```\n\nBravo.\n' },
  { type: 'blockquote', element: 'blockquote', issue: '#480', probe: '> A quotation.\n' },
  { type: 'thematicBreak', element: 'hr', issue: '#480', probe: 'Alpha.\n\n---\n\nBravo.\n' },
  { type: 'break', element: 'br', issue: '#481', probe: 'Alpha  \nbravo.\n' },
];
const MDAST_ELEMENT = { ...CANONICAL_MDAST, ...Object.fromEntries(GATE_GAPS.map((g) => [g.type, g.element])) };

// THE GUARD'S PROMISE, TESTED: rows changed to something false must fail, each naming the row,
// in the check given. F1-F5 are the first review's (2026-12-11), one per check; S1-S4 are the
// false rows that review found the guard let pass, which the rulings on Q6 and Q7 close.
const sel = (name, attrs = []) => ({ name, classes: [], attrs });
const withRow = (fields, selectors = {}) => (table, row) => [table, { ...row, ...fields, selectors: { ...row.selectors, ...selectors } }];
const FALSE_ROWS = [
  { label: 'F1', format: 'jats', direction: 'export', id: 'i-type', check: 'from', what: '`from` names a type the example does not have',
    change: withRow({ from: 'i[type=foreign]' }, { from: sel('i', [{ name: 'type', op: '=', value: 'foreign' }]) }) },
  { label: 'F2', format: 'jats', direction: 'export', id: 'item', check: 'converter', what: 'a refused website element said to degrade',
    change: withRow({ disposition: 'degrades', to: 'text', message: 'x', 'round-trip': 'degrades', back: 'text' }) },
  { label: 'F3', format: 'jats', direction: 'export', id: 'sub', check: 'to', what: '`to: sup` for a subscript', change: withRow({ to: 'sup' }, { to: sel('sup') }) },
  { label: 'F4', format: 'jats', direction: 'export', id: 'inline-code-sigil', check: 'round trip', what: 'a false `round-trip: maps`', change: withRow({ 'round-trip': 'maps' }) },
  { label: 'F5', format: 'jats', direction: 'export', id: 'em', check: 'back', what: '`back: em`, where `<i>` comes back', change: withRow({ back: 'em' }, { back: sel('em') }) },
  { label: 'S4', format: 'jats', direction: 'export', id: 'note-margin', check: 'choice', what: 'the margin-notes default changed to `fn`',
    change: (table, row) => [{ ...table, choices: { ...table.choices, 'margin-notes': { ...table.choices['margin-notes'], default: 'fn' } } }, row] },
];

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

// ─── the command line ─────────────────────────────────────────────────────────

/** Run one command of the CLI in this process; its exit code and what it wrote. */
function cli(argv) {
  let stdout = '';
  let stderr = '';
  const code = run(argv, { stdout: { write: (s) => { stdout += s; } }, stderr: { write: (s) => { stderr += s; } } });
  assert.ok(typeof code === 'number', `${argv.join(' ')}: the command did not finish synchronously`);
  return { code, stdout, stderr };
}

/** The document element of a fragment render, as the jats-dispositions probes cut it. */
function documentPart(html) {
  const m = /\n<(article|book|website|main|div|nav)\b/.exec(html);
  return (m ? html.slice(m.index + 1) : html).replace(/<style[\s\S]*?<\/style>/g, '').replace(/<script[\s\S]*?<\/script>/g, '');
}

function render(path) {
  const r = cli(['render', path, '--fragment', '--no-embed', '--quiet']);
  return r.code === 0 ? documentPart(r.stdout) : null;
}

// ─── reading a source: its canonical tree, and (when asked) its render ────────

const norm = (s) => s.replace(/\s+/g, ' ').trim();

/** A source file: the canonical tree it reads as, and its eHTML render, made only when asked. */
function source(path) {
  let html;
  return {
    gate: liftToCanonicalMdast(readFileSync(path, 'utf8')),
    html: () => (html === undefined ? (html = render(path) ?? '') : html),
  };
}

/** The words a node holds, whatever its shape. */
function wordsOf(node) {
  if (node == null) return '';
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map(wordsOf).join(' ');
  if (['text', 'inlineCode', 'code', 'math', 'inlineMath'].includes(node.type)) return node.value ?? '';
  let out = typeof node.content === 'string' ? node.content : '';
  for (const key of ['children', 'content']) if (Array.isArray(node[key])) out += ' ' + node[key].map(wordsOf).join(' ');
  return out;
}

/** What a selector sees of a canonical tree node: its name, classes and attributes. */
function enscribeView(node) {
  if (node?.type === 'enscribeTag') {
    const attrs = new Map();
    for (const [k, v] of Object.entries(node.kwargs ?? {})) attrs.set(k, String(v));
    for (const [k, v] of Object.entries(node.booleans ?? {})) attrs.set(k, String(v));
    const names = (VOCABULARY[node.tagname]?.enscribe_attributes?.positional ?? []).map((p) => p.name);
    (node.positional ?? []).forEach((v, i) => { if (names[i]) attrs.set(names[i], String(v)); });
    if (node.id) attrs.set('id', String(node.id));
    return { name: node.tagname, classes: node.classes ?? [], attrs };
  }
  const name = MDAST_ELEMENT[node?.type];
  if (!name) return null;
  const attrs = new Map();
  for (const [k, v] of Object.entries(node)) if (['string', 'number', 'boolean'].includes(typeof v) && k !== 'type' && k !== 'value') attrs.set(k, String(v));
  return { name, classes: [], attrs };
}

/** Names match, counting an alias as its target (they share one vocabulary entry). */
function sameName(a, b) {
  return a === b || (VOCABULARY[a] !== undefined && VOCABULARY[a] === VOCABULARY[b]);
}

function matches(sel, view) {
  if (!view || !sameName(sel.name, view.name)) return false;
  if (!sel.classes.every((c) => view.classes.includes(c))) return false;
  return sel.attrs.every(({ name, op, value }) => {
    if (!view.attrs.has(name)) return false;
    const v = view.attrs.get(name);
    return op === 'present' || (op === '=' ? v === value : v.startsWith(value));
  });
}

function* walkTree(node) {
  if (!node || typeof node !== 'object') return;
  yield node;
  for (const key of ['children', 'content']) if (Array.isArray(node[key])) for (const c of node[key]) yield* walkTree(c);
}

/**
 * How often a source holds a construct: in its canonical tree; or, for a selector that is only a
 * name and is found nowhere in that tree, as an element of that name in its eHTML render (an
 * element the pipeline makes).
 */
function countIn(src, sel) {
  let n = 0;
  for (const x of walkTree(src.gate)) if (matches(sel, enscribeView(x))) n++;
  if (n > 0 || sel.classes.length > 0 || sel.attrs.length > 0) return n;
  const names = [sel.name, ...Object.keys(VOCABULARY).filter((k) => k !== sel.name && sameName(k, sel.name))];
  for (const name of names) n += (src.html().match(new RegExp(`<${name}[\\s>/]`, 'g')) ?? []).length;
  return n;
}

/** The node of the canonical tree a selector names, for its words (null where only the render has it). */
function findIn(src, sel) {
  for (const x of walkTree(src.gate)) if (matches(sel, enscribeView(x))) return x;
  return null;
}

/** No node of the tree holds exactly these words and nothing else: nothing wraps them. */
function wrapsExactly(tree, words, elementsOnly) {
  for (const n of walkTree(tree)) {
    if (elementsOnly && !(n.type === 'enscribeTag' || n.name)) continue;
    if (n.name === '#root' || ['text', 'root', 'paragraph'].includes(n.type)) continue;
    if (n.type === 'enscribeTag' && ['p', 'article', 'article-body', 'book', 'book-body'].includes(n.tagname)) continue;
    if (norm(n.text ?? wordsOf(n)) === words) return true;
  }
  return false;
}

// ─── the other format's XML ───────────────────────────────────────────────────

/** Parse XML into { name, attrs, children, text }, or null when it is not XML. */
function parseXml(xml) {
  const root = { name: '#root', attrs: new Map(), children: [], text: '' };
  const stack = [root];
  const parser = new SaxesParser({ xmlns: false });
  let failed = false;
  parser.on('error', () => { failed = true; });
  parser.on('opentag', (t) => {
    const el = { name: t.name, attrs: new Map(Object.entries(t.attributes)), children: [], text: '' };
    stack[stack.length - 1].children.push(el);
    stack.push(el);
  });
  parser.on('closetag', () => { stack.pop(); });
  const addText = (s) => { for (const el of stack) el.text += s; };
  parser.on('text', addText);
  parser.on('cdata', addText);
  try { parser.write(xml).close(); } catch { failed = true; }
  return failed ? null : root;
}
function* walkXml(el) { yield el; for (const c of el.children) yield* walkXml(c); }
const xmlView = (el) => ({ name: el.name, classes: (el.attrs.get('class') ?? '').split(/\s+/).filter(Boolean), attrs: el.attrs });
const xmlElements = (root, sel) => (root ? [...walkXml(root)].filter((el) => el.name !== '#root' && matches(sel, xmlView(el))) : []);

// ─── one row ──────────────────────────────────────────────────────────────────

/** The row's example in its frame: a frame of the row's own file (an inherited row keeps the
 *  frames of the file it comes from). A function replacer, so that `$$` in an example stays. */
function framed(table, direction, row, example = row.example) {
  const frames = (row.inherited ? INTERCHANGE[row.inherited] : table).frames;
  return frames[direction][row.frame].replace('{example}', () => example);
}

/** `to` (or `back`) holds against the bare frame: more often than there, or at all when the bare
 *  frame itself holds the row's construct. A bare frame with no output counts as zero. */
const enough = (n, base, inFrame) => (inFrame ? n > 0 : n > base);

/** The choice check: `count(selector, output)` and `count(selector, bare frame's output)`. */
function checkChoice(table, row, count, countBare, inFrame, broken) {
  if (!row.choice) return;
  const c = table.choices?.[row.choice];
  if (!c) { broken.choice.push(`the choice ${row.choice} is not in the table`); return; }
  for (const [key, o] of Object.entries(c.options)) {
    const n = count(o.selectors.writes);
    const base = countBare(o.selectors.writes);
    if (key === c.default) {
      if (!enough(n, base, inFrame)) broken.choice.push(`the default, ${key}, writes ${o.writes}, and there is none in the output`);
    } else if (n > base) {
      broken.choice.push(`${o.writes} is in the output: the option ${key} writes it, not the default (${c.default})`);
    }
  }
}

function checkExportRow(table, conv, row, dir, bare) {
  const broken = Object.fromEntries(CHECKS.map((c) => [c, []]));
  const probe = join(dir, 'probe.emd');
  writeFileSync(probe, framed(table, 'export', row));
  const src = source(probe);
  const frame = bare(row);

  // from
  const fromSel = row.selectors.from;
  if (countIn(src, fromSel) === 0) { broken.from.push(`the example holds no ${row.from}`); return broken; }
  const inFrame = frame.whole === true || (frame.src !== null && countIn(frame.src, fromSel) > 0);
  const words = norm(wordsOf(findIn(src, fromSel)));

  // converter
  const out = join(dir, `export.${conv.extension}`);
  const ex = cli([conv.exportCommand, probe, '-o', out, '--quiet']);
  if (ex.code !== 0) {
    if (row.disposition !== 'none') broken.converter.push(`${conv.exportCommand} refused it (${norm(ex.stderr).slice(0, 120)})`);
    return broken;
  }
  const root = parseXml(readFileSync(out, 'utf8'));

  // to
  if (row.disposition === 'none') {
    if (root && words && norm(root.text).includes(words)) broken.to.push(`a none row, and its words are in the output ("${words.slice(0, 60)}")`);
  } else if (row.to === 'text') {
    if (!words) broken.to.push('`to: text`, and the construct has no words');
    else if (!root || !norm(root.text).includes(words)) broken.to.push(`\`to: text\`, and its words are not in the output ("${words.slice(0, 60)}")`);
    else if (wrapsExactly(root, words, true)) broken.to.push(`\`to: text\`, and an element wraps exactly its words ("${words.slice(0, 60)}")`);
  } else if (!enough(xmlElements(root, row.selectors.to).length, xmlElements(frame.xml, row.selectors.to).length, inFrame)) {
    broken.to.push(`${row.to} is not in the output${root ? '' : ' (the output is not XML)'}`);
  }

  // choice
  checkChoice(table, row, (sel) => xmlElements(root, sel).length, (sel) => xmlElements(frame.xml, sel).length, inFrame, broken);

  // round trip and back
  const rt = row['round-trip'];
  if (rt === undefined) return broken;
  const backPath = join(dir, 'back.emd');
  const im = cli([conv.importCommand, out, '--emd', '-o', backPath, '--quiet']);
  if (im.code !== 0 || !existsSync(backPath)) {
    if (rt !== 'none') broken['round trip'].push(`${conv.importCommand} gave nothing back (exit ${im.code})`);
    return broken;
  }
  const back = source(backPath);
  const same = src.html() === back.html();
  const ownElement = row.selectors.back && sameName(row.selectors.back.name, fromSel.name);
  if (rt === 'maps' && !same) broken['round trip'].push('`maps`, and the two documents do not render the same');
  if (rt === 'degrades' && same && ownElement) broken['round trip'].push(`\`degrades\`, and ${row.back} comes back and the two documents render the same`);
  if (rt === 'none') {
    if (words && norm(wordsOf(back.gate)).includes(words)) broken['round trip'].push(`none, and its words came back ("${words.slice(0, 60)}")`);
  } else if (row.back === 'text') {
    if (words && !norm(wordsOf(back.gate)).includes(words)) broken.back.push('`text`, and its words did not come back');
    else if (words && wrapsExactly(back.gate, words, false)) broken.back.push('`text`, and a node wraps exactly its words');
  } else if (!enough(countIn(back, row.selectors.back), frame.back ? countIn(frame.back, row.selectors.back) : 0, inFrame)) {
    broken.back.push(`no ${row.back} came back`);
  }
  return broken;
}

function checkImportRow(table, conv, row, dir, bare) {
  const broken = Object.fromEntries(CHECKS.map((c) => [c, []]));
  const probe = join(dir, `probe.${conv.extension}`);
  const text = framed(table, 'import', row);
  writeFileSync(probe, text);
  const frame = bare(row);

  // from
  const fromEls = xmlElements(parseXml(text), row.selectors.from);
  if (fromEls.length === 0) { broken.from.push(`the example holds no ${row.from}`); return broken; }
  const inFrame = frame.whole === true || xmlElements(frame.xml, row.selectors.from).length > 0;
  const words = norm(fromEls[0].text);

  // converter
  const backPath = join(dir, 'back.emd');
  const im = cli([conv.importCommand, probe, '--emd', '-o', backPath, '--quiet']);
  if (im.code !== 0 || !existsSync(backPath)) {
    if (row.disposition !== 'none') broken.converter.push(`${conv.importCommand} refused it (${norm(im.stderr).slice(0, 120)})`);
    return broken;
  }
  const got = source(backPath);
  const gotWords = norm(wordsOf(got.gate));

  // to
  if (row.disposition === 'none') {
    if (words && gotWords.includes(words)) broken.to.push(`a none row, and its words are in the output ("${words.slice(0, 60)}")`);
  } else if (row.to === 'text') {
    if (!words) broken.to.push('`to: text`, and the shape has no words');
    else if (!gotWords.includes(words)) broken.to.push(`\`to: text\`, and its words are not in the output ("${words.slice(0, 60)}")`);
    else if (wrapsExactly(got.gate, words, false)) broken.to.push(`\`to: text\`, and a node wraps exactly its words ("${words.slice(0, 60)}")`);
  } else if (!enough(countIn(got, row.selectors.to), frame.src ? countIn(frame.src, row.selectors.to) : 0, inFrame)) {
    broken.to.push(`no ${row.to} in the output`);
  }

  // choice
  checkChoice(table, row, (sel) => countIn(got, sel), (sel) => (frame.src ? countIn(frame.src, sel) : 0), inFrame, broken);
  return broken;
}

// ─── the guard ────────────────────────────────────────────────────────────────

export function run_tests() {
  // A table must exist to be read: deleting the JATS table fails here.
  assert.ok(INTERCHANGE.jats?.export?.length > 0 && INTERCHANGE.jats?.import?.length > 0,
    'interchange rows: the JATS table, with an export list and an import list, is not in @enscribejs/ehtml/interchange');

  // The temporary map shrinks on its own: an entry whose node the gate now rewrites fails.
  for (const gap of GATE_GAPS) {
    const types = new Set([...walkTree(liftToCanonicalMdast(gap.probe))].map((n) => n.type));
    assert.ok(types.has(gap.type),
      `interchange rows: the gate now rewrites a Markdown ${gap.type} node; delete its GATE_GAPS entry (${gap.issue})`);
  }

  const work = mkdtempSync(join(tmpdir(), 'enscribe-interchange-'));
  const records = [];
  const counts = [];
  const falseRows = [];
  try {
    for (const [format, table] of Object.entries(INTERCHANGE)) {
      const conv = CONVERTERS[format];
      assert.ok(conv, `interchange rows: the ${format} table has no converter in this guard, so nothing runs its rows`);

      // The bare frame, run once per frame: an example of nothing. For an export frame: its
      // source, its XML, and what an import of that XML gives back. For an import frame: its XML
      // and what its import gives. A frame with no output (the empty `whole` frame) gives nulls.
      const bares = new Map();
      const bare = (direction) => (row) => {
        const key = `${direction} ${row.inherited ?? format}.${row.frame}`;
        if (bares.has(key)) return bares.get(key);
        if (framed(table, direction, row, '') === '') {
          // A frame that is only its example: there is nothing to compare against.
          bares.set(key, { whole: true, src: null, xml: null, back: null });
          return bares.get(key);
        }
        const dir = join(work, format, 'frames', key.replace(/[ .]/g, '-'));
        mkdirSync(dir, { recursive: true });
        let result;
        if (direction === 'export') {
          const probe = join(dir, 'probe.emd');
          writeFileSync(probe, framed(table, 'export', row, ''));
          const out = join(dir, `export.${conv.extension}`);
          const backPath = join(dir, 'back.emd');
          const ex = cli([conv.exportCommand, probe, '-o', out, '--quiet']);
          const im = ex.code === 0 ? cli([conv.importCommand, out, '--emd', '-o', backPath, '--quiet']) : { code: 1 };
          result = {
            src: source(probe),
            xml: ex.code === 0 ? parseXml(readFileSync(out, 'utf8')) : null,
            back: im.code === 0 && existsSync(backPath) ? source(backPath) : null,
          };
        } else {
          const probe = join(dir, `probe.${conv.extension}`);
          const text = framed(table, 'import', row, '');
          writeFileSync(probe, text);
          const backPath = join(dir, 'back.emd');
          const im = cli([conv.importCommand, probe, '--emd', '-o', backPath, '--quiet']);
          result = { xml: parseXml(text), src: im.code === 0 && existsSync(backPath) ? source(backPath) : null };
        }
        bares.set(key, result);
        return result;
      };

      for (const f of FALSE_ROWS.filter((x) => x.format === format)) {
        const row0 = (table[f.direction] ?? []).find((r) => r.id === f.id);
        assert.ok(row0, `interchange rows: the false row ${f.label} names a row that is gone (${f.direction} ${f.id})`);
        const [table2, row2] = f.change(table, row0);
        const dir = join(work, format, 'false-rows', f.label);
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, 'elephant.png'), PNG);
        let broken;
        try {
          broken = f.direction === 'export' ? checkExportRow(table2, conv, row2, dir, bare('export')) : checkImportRow(table2, conv, row2, dir, bare('import'));
        } catch (e) { broken = { [f.check]: [] }; }
        falseRows.push({ f, caught: broken[f.check] ?? [] });
      }

      for (const [direction, rows] of [['export', table.export ?? []], ['import', table.import ?? []]]) {
        for (const row of rows) {
          const dir = join(work, format, direction, row.id);
          mkdirSync(dir, { recursive: true });
          writeFileSync(join(dir, 'elephant.png'), PNG);
          let results;
          try {
            const broken = direction === 'export'
              ? checkExportRow(table, conv, row, dir, bare('export'))
              : checkImportRow(table, conv, row, dir, bare('import'));
            results = Object.fromEntries(Object.entries(broken).map(([check, list]) => [check, list.map((b) => `${check}: ${b}`)]));
          } catch (e) {
            results = { ...Object.fromEntries(CHECKS.map((c) => [c, []])), [THREW]: [`${THREW}: ${e?.message ?? e}`] };
          }
          records.push({ doc: `${format} ${direction} ${row.id}`, results });
        }
        counts.push(`${rows.length} ${format} ${direction} rows`);
      }
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }

  for (const { f, caught } of falseRows) {
    console.log(`  ${caught.length ? 'caught' : 'MISSED'} ${f.label}: ${f.format} ${f.direction} ${f.id}, ${f.what}${caught.length ? ` (${caught[0]})` : `: no failure in the ${f.check} check`}`);
  }
  judgeRegistry(records, {
    classes: CLASSES,
    knownFailures: KNOWN_FAILURES,
    words: {
      registry: 'interchange-rows.known-failures.js',
      law: 'a row of the disposition tables',
      pair: '(row, check)',
      thrower: 'the guard of the disposition tables',
      summary: ({ checks, failing }) => `interchange rows: ${counts.join(', ')}; ${checks} checks, ${checks - failing} hold, ${failing} registered failures`,
      pass: 'PASS: every row of the disposition tables holds when run, or is a registered failure',
    },
  });
  const missed = falseRows.filter((x) => x.caught.length === 0).map((x) => `${x.f.label} (${x.f.format} ${x.f.direction} ${x.f.id}: ${x.f.what})`);
  assert.ok(missed.length === 0, `interchange rows: a row changed to something false passes the guard: ${missed.join('; ')}`);
  console.log(`PASS: ${falseRows.length} rows changed to something false each fail the guard, naming the row`);
}
