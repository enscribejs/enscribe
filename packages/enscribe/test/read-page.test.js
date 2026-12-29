// One reading of a page (website.md, "One reading of a page"; design-website-builds-1.md, branch 1): `readPage` reads a
// page once — its main file parsed, the page put together through its reader, the menu's text added, one run with the
// data it is given — and `readFetching` is the one loop that fetches what a read missed and reads again.
//
// Covers:
//   - an article: its included file read through the reader and recorded, the menu's text at its end, the data given
//     before the run on the run's file
//   - a book: its chapters read through the reader, the menu's text in its last chapter
//   - two reads of one page share no tree, and the menu's text is copied into each (the invariant of the two phases)
//   - a page of one file is read as it is: its reader is asked for nothing
//   - what the run asked for and did not have is told to the reader
//   - the loop: a read that missed a file is read again once the file is fetched; a read that missed nothing is done at
//     once, not as a Promise; a reader with no `load` fetches nothing

import assert from 'node:assert/strict';
import { buildEnscribePipeline } from '../src/interpreter/index.js';
import { readPage, readFetching } from '../src/master-document/read-page.js';
import { missedReads } from '../src/interpreter/lib/named-files.js';
import { ENSCRIBE_FILES_READ } from '../src/core/file-data-keys.js';

const ARTICLE = '<meta type=article>\n<title | Herons>\n</meta>\n\nBefore the part.\n\n<include src=part.emd />\n\nAfter the part.\n';
const BOOK = '<meta type=book>\n<title | Birds>\n</meta>\n\n<chapter src=one.emd | One>\n<chapter src=two.emd | Two>\n';
const FILES = {
  'part.emd': 'The included words.\n',
  'one.emd': 'The first chapter.\n',
  'two.emd': 'The second chapter.\n',
};

/** A reader of a folder of files in a map: what a built site's reader is, with the disk. */
function folderReader(files = FILES) {
  const asked = [];
  const missed = [];
  return {
    asked, missed,
    readFile: (name) => { asked.push(name); if (!(name in files)) throw new Error('file not found'); return files[name]; },
    ran: (file) => { missed.push(...missedReads(file)); },
    lacks: () => false,
  };
}

const textOf = (proc, got) => String(proc.stringify(got.tree, got.file)).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

export async function run() {
  let passed = 0;
  const failures = [];
  const cases = [];
  const test = (name, fn) => cases.push([name, fn]);

  test('an article: its part read through the reader, the menu text at its end, the data given before the run', () => {
    const proc = buildEnscribePipeline({});
    const reader = folderReader();
    const trailing = proc.parse('The words after its item in the menu.\n').children;
    const got = readPage(ARTICLE, { name: 'herons.emd', here: '', path: 'herons.emd', reader, pipelineFor: () => proc, trailing, data: { 'test:given': 7 } });
    assert.equal(got.isBook, false);
    assert.deepEqual(reader.asked, ['part.emd'], 'the part is read through the page reader');
    assert.equal(got.file.data['test:given'], 7, 'the data given is on the run file');
    assert.ok(got.file.data[ENSCRIBE_FILES_READ]?.has('part.emd'), "the run's record holds the part it read");
    assert.match(textOf(proc, got), /Before the part\. The included words\. After the part\. The words after its item in the menu\./);
  });

  test('a book: its chapters read through the reader, the menu text in its last chapter', () => {
    const proc = buildEnscribePipeline({});
    const reader = folderReader();
    const trailing = proc.parse('The words after the book in the menu.\n').children;
    const got = readPage(BOOK, { name: 'birds.emd', here: '', path: 'birds.emd', reader, pipelineFor: () => proc, trailing });
    assert.equal(got.isBook, true);
    assert.deepEqual(reader.asked, ['one.emd', 'two.emd']);
    // The run makes each chapter a book part, in the book's body.
    const parts = [];
    (function walk(n) { if (n?.tagname === 'book-part') parts.push(n); for (const c of [...(n?.children ?? []), ...(Array.isArray(n?.content) ? n.content : [])]) walk(c); })(got.tree);
    assert.equal(parts.length, 2, `two chapters (got ${parts.length})`);
    assert.match(JSON.stringify(parts[1]), /The second chapter[\s\S]*The words after the book in the menu/, 'the menu text is in the last chapter, after its own words');
    assert.doesNotMatch(JSON.stringify(parts[0]), /The words after the book in the menu/, 'and not in the first');
  });

  test('two reads of one page share no tree, and the menu text is copied into each', () => {
    const proc = buildEnscribePipeline({});
    const trailing = proc.parse('The menu words.\n').children;
    const before = JSON.stringify(trailing);
    const first = readPage(ARTICLE, { name: 'herons.emd', here: '', path: 'herons.emd', reader: folderReader(), pipelineFor: () => proc, trailing });
    const second = readPage(ARTICLE, { name: 'herons.emd', here: '', path: 'herons.emd', reader: folderReader(), pipelineFor: () => proc, trailing });
    assert.notEqual(first.tree, second.tree);
    assert.equal(JSON.stringify(trailing), before, 'the menu text given is not changed by a read');
    assert.equal(textOf(proc, first), textOf(proc, second));
  });

  test('a page of one file is read as it is: its reader is asked for nothing', () => {
    const proc = buildEnscribePipeline({});
    const reader = folderReader();
    const got = readPage('<meta type=article>\n<title | Egrets>\n</meta>\n\nOne file.\n', { name: 'egrets.emd', here: '', path: 'egrets.emd', reader, pipelineFor: () => proc });
    assert.deepEqual(reader.asked, []);
    assert.match(textOf(proc, got), /One file\./);
  });

  test('what the run asked for and did not have is told to the reader', () => {
    const proc = buildEnscribePipeline({});
    const reader = folderReader();
    const page = '<meta type=article>\n<title | T>\n</meta>\n\nBody.\n\n<data>\n<library src="https://example.com/birds.bib" />\n</data>\n';
    readPage(page, { name: 'p.emd', here: '', path: 'p.emd', reader, pipelineFor: () => proc });
    assert.deepEqual(reader.missed, ['https://example.com/birds.bib']);
  });

  test('the loop: a read that missed a file is read again once the file is fetched', async () => {
    const loaded = {};
    const fetched = [];
    let reads = 0;
    const got = readFetching({
      loaded,
      load: async (name) => { fetched.push(name); return `text of ${name}`; },
      read: (reader) => {
        reads++;
        if (!('a.bib' in loaded)) reader.ran({ data: { [ENSCRIBE_FILES_READ]: new Map([['a.bib', { missing: true }]]) } });
        return reads;
      },
      done: (n) => `done after ${n} reads`,
    });
    assert.equal(typeof got?.then, 'function', 'a read that fetches is done later');
    assert.equal(await got, 'done after 2 reads');
    assert.deepEqual(fetched, ['a.bib']);
    assert.deepEqual(loaded['a.bib'], { content: 'text of a.bib' });
  });

  test('the loop: a read that missed nothing is done at once; with no load nothing is fetched', () => {
    assert.equal(readFetching({ loaded: {}, load: async () => 'x', read: () => 1, done: (n) => n + 1 }), 2);
    const missedOne = (reader) => { reader.ran({ data: { [ENSCRIBE_FILES_READ]: new Map([['a.bib', { missing: true }]]) } }); return 'read'; };
    assert.equal(readFetching({ loaded: {}, read: missedOne, done: (r) => r }), 'read');
  });

  for (const [name, fn] of cases) {
    try { await fn(); passed++; console.log(`PASS: ${name}`); } catch (err) { failures.push(`${name}: ${err.message}`); console.log(`FAIL: ${name}\n${err.message}`); }
  }
  console.log(`read-page: ${passed}/${cases.length} passed`);
  if (failures.length) throw new Error(`read-page: ${failures.length} case(s) failed:\n${failures.join('\n')}`);
}

if (import.meta.url === `file://${process.argv[1]}`) run().catch((e) => { console.error(e.message); process.exit(1); });
