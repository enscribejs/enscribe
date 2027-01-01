// A message about a chapter's or an included file names that file (#619; delivery-modes.md, "A message names its own
// file"; recursive-content-spec.md, "A place says its file").
//
// A book is written over several files, run as the command line runs it: the main file's path as given
// (`book/master.emd`), its chapters and an included file assembled into one tree, one run. Each message is held by the
// line the browser's console prints for it (formatDiagnostic), which names the file, the line and the column:
//   - a message about a chapter's text names the chapter's file, joined to the main file's folder, at every depth:
//     in a paragraph, in a figure's caption, in a note, in a table's cell, after an unclosed tag, in a file a chapter
//     includes from a folder of its own;
//   - a message about the main file's own text names the main file; a message with no place names it with no line;
//   - the duplicate-id message names the first declaration's file when it is another file, and only then;
//   - a tip is said once for each kind in each file: each chapter has its own, with its own count; the tip on an HTML
//     tag too;
//   - every text node read from a chapter says the chapter's file, and none read from the main file says one;
//   - a point made from another keeps everything the first says (the place module's functions).
//
// Every input below was written for this test.

import assert from 'node:assert/strict';
import { VFile } from 'vfile';
import { buildEnscribePipeline, assembleMasterDocument } from '../src/interpreter/index.js';
import { createIncrementalRebuilder } from '../src/master-document/live-book.js';
import { formatDiagnostic } from '../src/interpreter/lib/diagnostics-format.js';
import { joinPath, dirOf } from '../src/core/paths.js';
import { placeAt, endAt, placesWithin } from '../src/core/content-places.js';
import { placeFile, messageFile } from '../src/core/message-file.js';

const MAIN = 'book/master.emd';

const FILES = {
  [MAIN]: [
    '<meta type=book>',
    '<title | A probe>',
    '</meta>',
    '',
    '<chapter src=ch1.emd />',
    '',
    'Words of the main file, with <xref @fig:main-only>.',
    '',
    '<chapter src=parts/ch2.emd />',
    '',
  ].join('\n'),
  'book/ch1.emd': [
    '<meta>\n<title | One>\n</meta>',
    '',
    'A missing reference <xref @fig:nowhere>.',
    '',
    '<fig #fig:a src=a.png | A caption with <xref @tab:gone> inside.>',
    '',
    '<section #sec:twice | First>',
    '',
    'See [a site](https://example.com) and [another](https://example.net).',
    '',
    'A note.<^ The note holds <xref @eq:lost>.>',
    '',
    'A cup: <img src="a.png"> here.',
    '',
    '<section #sec:here | Here>',
    '',
    '<section #sec:here | Here again>',
    '',
    'An unclosed <b | bold words with <xref @fig:inside> here.',
    '',
  ].join('\n'),
  'book/parts/ch2.emd': [
    '<meta>\n<title | Two>\n</meta>',
    '',
    'Words.',
    '',
    '<section #sec:twice | Second>',
    '',
    'More [a third](https://example.org).',
    '',
    'A mug: <img src="b.png"> there.',
    '',
    '<table md |',
    '| a | b |',
    '|---|---|',
    '| <xref @tab:incell> | x |',
    '>',
    '',
    '<include src=inc.emd />',
    '',
  ].join('\n'),
  'book/parts/inc.emd': [
    'Included words.',
    '',
    'An included <xref @fig:faraway>.',
    '',
  ].join('\n'),
};

/** Run the book as the command line does: one file for the run, its path as given, the files assembled. */
function runBook(files = FILES, main = MAIN) {
  const proc = buildEnscribePipeline();
  const file = new VFile({ path: main, value: files[main] });
  const tree = assembleMasterDocument({
    source: files[main],
    readFile: (name) => {
      if (!Object.prototype.hasOwnProperty.call(files, name)) throw Object.assign(new Error(`ENOENT: ${name}`), { code: 'ENOENT' });
      return files[name];
    },
    resolve: (name) => joinPath(dirOf(main), name),
    parse: (source) => proc.parse(source),
    warn: (words) => file.message(words),
    selfSrc: main.slice(main.lastIndexOf('/') + 1),
  });
  const ran = proc.runSync(tree, file);
  file.value = String(proc.stringify(ran, file));
  return { file, tree: ran };
}

/** Where the first `needle` stands in `source`, as "line:column". */
function at(source, needle) {
  const offset = source.indexOf(needle);
  assert.ok(offset >= 0, `the input holds ${needle}`);
  const before = source.slice(0, offset);
  return `${before.split('\n').length}:${offset - before.lastIndexOf('\n')}`;
}

/** The console line of the one message whose words begin with `words`. */
function lineOf(file, words) {
  const found = file.messages.filter((m) => String(m.reason).startsWith(words));
  assert.equal(found.length, 1, `one message begins "${words}" (${found.length}): ${file.messages.map((m) => m.reason).join(' | ')}`);
  return formatDiagnostic(found[0]);
}

export async function run() {
  let failed = 0;
  const check = (name, fn) => {
    try { fn(); console.log(`PASS: message-file — ${name}`); } catch (err) { failed++; console.log(`FAIL: message-file — ${name}\n  ${err.message.split('\n').slice(0, 8).join('\n  ')}`); }
  };
  const { file, tree } = runBook();
  const ch1 = FILES['book/ch1.emd'];
  const ch2 = FILES['book/parts/ch2.emd'];
  const inc = FILES['book/parts/inc.emd'];

  check('a file named from / is named from the project\'s top where the command gives it, and as written where none is (#1061)', () => {
    const at = (file) => ({ start: { line: 3, column: 1, file }, end: { line: 3, column: 9, file } });
    assert.equal(placeFile(at('/parts/intro.emd'), 'paper/main.emd', 'paper'), 'paper/parts/intro.emd', 'joined to the top the command gave');
    assert.equal(placeFile(at('/parts/intro.emd'), 'site/birds/heron.emd', 'site'), 'site/parts/intro.emd', "a website's page: the site's folder, not the page's");
    assert.equal(placeFile(at('/parts/intro.emd'), '/tmp/w/paper/main.emd', '/tmp/w/paper'), '/tmp/w/paper/parts/intro.emd', 'a full path given');
    assert.equal(placeFile(at('/parts/intro.emd'), 'main.emd', ''), 'parts/intro.emd', 'the top is the folder the command runs in');
    assert.equal(placeFile(at('/parts/intro.emd'), 'paper/main.emd'), '/parts/intro.emd', 'no top given (the browser): as the document writes it');
    assert.equal(placeFile(at('parts/intro.emd'), 'paper/main.emd', 'paper'), 'paper/parts/intro.emd', 'a name from a folder: as before');
    assert.equal(messageFile({ file: 'paper/main.emd', place: at('/parts/intro.emd') }, 'paper'), 'paper/parts/intro.emd', 'a message, the same');
  });

  check('a reference in a chapter names the chapter\'s file, joined to the main file\'s folder', () => {
    assert.equal(lineOf(file, 'Reference target not found: fig:nowhere'),
      `[enscribe] book/ch1.emd:${at(ch1, '<xref @fig:nowhere>')} — Reference target not found: fig:nowhere [xref:target-not-found]`);
  });

  check('a reference in a caption, a note and a table\'s cell names its chapter\'s file', () => {
    assert.ok(lineOf(file, 'Reference target not found: tab:gone').startsWith(`[enscribe] book/ch1.emd:${at(ch1, '<xref @tab:gone>')} — `));
    assert.ok(lineOf(file, 'Reference target not found: eq:lost').startsWith(`[enscribe] book/ch1.emd:${at(ch1, '<xref @eq:lost>')} — `));
    assert.ok(lineOf(file, 'Reference target not found: tab:incell').startsWith(`[enscribe] book/parts/ch2.emd:${at(ch2, '<xref @tab:incell>')} — `));
  });

  check('a reference after an unclosed tag names its chapter\'s file', () => {
    assert.ok(lineOf(file, 'Reference target not found: fig:inside').startsWith(`[enscribe] book/ch1.emd:${at(ch1, '<xref @fig:inside>')} — `));
  });

  check('a reference in a file a chapter includes names that file, by its path from the main file\'s folder', () => {
    assert.ok(lineOf(file, 'Reference target not found: fig:faraway').startsWith(`[enscribe] book/parts/inc.emd:${at(inc, '<xref @fig:faraway>')} — `));
  });

  check('a reference in the main file\'s own text names the main file', () => {
    assert.ok(lineOf(file, 'Reference target not found: fig:main-only').startsWith(`[enscribe] book/master.emd:${at(FILES[MAIN], '<xref @fig:main-only>')} — `));
  });

  check('a message with no place names the main file, with no line', () => {
    const own = new VFile({ path: MAIN });
    assert.equal(formatDiagnostic(own.message('a message with no place')), '[enscribe] book/master.emd — a message with no place');
  });

  check('the duplicate id names the first declaration\'s file when it is another file', () => {
    assert.equal(lineOf(file, 'duplicate id "#sec:twice"'),
      `[enscribe] book/parts/ch2.emd:${at(ch2, '<section #sec:twice')} — duplicate id "#sec:twice" — first declared at book/ch1.emd:${at(ch1, '<section #sec:twice')}; the first stands, and this one is shown without it [ids:duplicate-id]`);
  });

  check('the duplicate id keeps the first place beside its words, which name the file by the document\'s name (#1074)', () => {
    const found = file.messages.filter((m) => String(m.reason).startsWith('duplicate id "#sec:twice"'));
    assert.equal(found.length, 1, 'one message');
    const [m] = found;
    assert.equal(m.words?.place?.start?.file, 'ch1.emd', `the first declaration's place is kept beside the words: ${JSON.stringify(m.words)}`);
    assert.match(String(m.reason), new RegExp(`first declared at ch1\\.emd:${at(ch1, '<section #sec:twice')};`),
      `the message's own words hold the document's name, with no folder the run was given: ${m.reason}`);
  });

  // A live book's run names its main file (comment 13 of #958): a place the main file holds, a duplicate id's first
  // declaration among them, is named by that file on the console, as the built page's record names it.
  check('a live book\'s run names its main file, so a first declaration there is named', () => {
    const book = '<meta type=book>\n<title | Live>\n</meta>\n\n<chapter | One>\n\n<section #sec:live | Here>\n\nWords.\n\n<chapter src=ch2.emd | Two>\n';
    const live = createIncrementalRebuilder({ masterSource: book, sources: new Map([['ch2.emd', '<section #sec:live | Again>\n\nWords.\n']]), proc: buildEnscribePipeline(), masterName: 'book.emd' }).rebuild();
    assert.equal(live.file.path, 'book.emd', 'the run file is named for the main file');
    assert.match(lineOf(live.file, 'duplicate id "#sec:live"'), /— first declared at book\.emd:7:1;/, 'the first declaration is named by its file');
  });
  check('the duplicate id in one file names no file before the first declaration\'s line', () => {
    assert.equal(lineOf(file, 'duplicate id "#sec:here"'),
      `[enscribe] book/ch1.emd:${at(ch1, '<section #sec:here | Here again>')} — duplicate id "#sec:here" — first declared at ${at(ch1, '<section #sec:here | Here>')}; the first stands, and this one is shown without it [ids:duplicate-id]`);
  });

  check('a Markdown form\'s tip is said once in each file, at its place, with that file\'s own count', () => {
    const tips = file.messages.filter((m) => m.ruleId === 'markdown-as-typed').map(formatDiagnostic);
    assert.deepEqual(tips, [
      `[enscribe] book/ch1.emd:${at(ch1, '[a site]')} — Enscribe does not read Markdown links, so [a site](https://example.com) shows as typed. Write <a https://example.com | a site>. (and 1 more in this file) [enscribe:markdown-as-typed]`,
      `[enscribe] book/parts/ch2.emd:${at(ch2, '[a third]')} — Enscribe does not read Markdown links, so [a third](https://example.org) shows as typed. Write <a https://example.org | a third>. [enscribe:markdown-as-typed]`,
    ]);
  });

  check('the tip on an HTML tag is said once in each file', () => {
    const tips = file.messages.filter((m) => m.ruleId === 'unknown-tag').map(formatDiagnostic);
    assert.equal(tips.length, 2, tips.join('\n'));
    assert.equal(tips[0], `[enscribe] book/ch1.emd:${at(ch1, '<img')} — unknown tag <img>. Enscribe's tag for a picture is <fig>: <fig src=a.png | …>. [enscribe:unknown-tag]`);
    // The second file's tip, at its place. The path it suggests is counted from the main file's folder (#972).
    assert.ok(tips[1].startsWith(`[enscribe] book/parts/ch2.emd:${at(ch2, '<img')} — unknown tag <img>. Enscribe's tag for a picture is <fig>: <fig src=`), tips[1]);
  });

  check('every text read from a chapter says the chapter\'s file; none read from the main file says one', () => {
    const sources = { 'ch1.emd': ch1, 'parts/ch2.emd': ch2, 'parts/inc.emd': inc };
    const wrong = [];
    let read = 0;
    const visit = (node) => {
      if (!node || typeof node !== 'object') return;
      const { start, end } = node.position ?? {};
      if (node.type === 'text' && node.value.trim() && start?.offset != null && end?.offset != null) {
        const from = Object.keys(sources).filter((name) => sources[name].slice(start.offset, end.offset) === node.value);
        const inMain = FILES[MAIN].slice(start.offset, end.offset) === node.value;
        if (from.length === 1 && !inMain) {
          read += 1;
          if (start.file !== from[0] || end.file !== from[0]) wrong.push(`${JSON.stringify(node.value)} says ${start.file}…${end.file}, not ${from[0]}`);
        } else if (inMain && from.length === 0 && (start.file || end.file)) {
          wrong.push(`${JSON.stringify(node.value)} of the main file says ${start.file}`);
        }
      }
      for (const child of [...(node.children ?? []), ...(Array.isArray(node.content) ? node.content : [])]) visit(child);
    };
    visit(tree);
    assert.ok(read >= 10, `texts read from the chapters are found (${read})`);
    assert.deepEqual(wrong, []);
  });

  check('a point made from another keeps everything the first says about where it is', () => {
    // The words "ab\ncd" of a block quotation: "ab" and its line ending on line 3 (offsets 40 to 42), and "cd" on line 4
    // after the quotation's "> ", so "c" stands at column 3, offset 45.
    const record = [{ at: 0, line: 3, column: 1, offset: 40, file: 'ch1.emd' }, { at: 3, line: 4, column: 3, offset: 45, file: 'ch1.emd' }];
    assert.deepEqual(placeAt(record, 1), { line: 3, column: 2, offset: 41, file: 'ch1.emd' });
    assert.deepEqual(endAt(record, 3), { line: 4, column: 1, offset: 43, file: 'ch1.emd' }, 'an end after a line ending');
    assert.deepEqual(endAt(record, 2), { line: 3, column: 3, offset: 42, file: 'ch1.emd' }, 'an end before the next character');
    // One line with a character taken out at offset 2.
    const taken = [{ at: 0, line: 1, column: 1, offset: 0, file: 'ch1.emd' }, { at: 2, line: 1, column: 4, offset: 3, file: 'ch1.emd' }];
    assert.deepEqual(endAt(taken, 2), { line: 1, column: 3, offset: 2, file: 'ch1.emd' }, 'an end before a character taken out');
    assert.ok(placesWithin([{ at: 0, offset: 0 }], record, 0, 6).every((entry) => entry.file === 'ch1.emd'), 'a record moved into another');
  });

  if (failed) throw new Error(`message-file: ${failed} check(s) failed`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  run().catch((err) => { console.error(err); process.exit(1); });
}
