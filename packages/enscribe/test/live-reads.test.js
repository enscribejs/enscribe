// #626 — what travels with a document (delivery-modes.md §"What travels with a document").
//
// Covers:
//   - the one reader: a library and a table's data are read through it, in the global pass, and the
//     run keeps a record of each name it was asked for
//   - the live page reads what it is missing: a chapter's own library and table load live, as built
//     (the read view, and a book's chapter rendered as the reader opens it)
//   - a one-file page renders from the files it carries, and fetches nothing
//   - every read of the live page asks the server (an ordinary reload shows an edited file)
//   - Save suggests the page's own file name
//   - a document of several files, shown live, prints the warnings of its run, each naming its file (#973)
//
// Every live case runs the real browser entry in jsdom, with each file served by its full URL
// path (never by its last segment), from an empty map of what the page may read, so nothing is read
// from this machine's disk behind the page's back.

import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';
import { buildEnscribePipeline } from '../src/interpreter/index.js';
import * as KEYS from '../src/core/file-data-keys.js';
import { renderMasterAsync, mountLiveBook, mountLiveDocument, mountLiveShell } from '../src/interpreter/browser.js';
import { suggestedFileName } from '../src/master-document/save-single-file.js';

const BASE = 'https://example.com/w/';
const BIB = '@book{k1, author={Doe, Jo}, title={A Title}, publisher={P}, year={2020}}\n';
const CSV = 'minute,temperature\n0,82\n5,71\n';
const PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const b64 = (text) => Buffer.from(text, 'utf8').toString('base64');

const ARTICLE = [
  '<meta type=article>', '<title | T>', '</meta>', '',
  'Cites <cite @k1>.', '',
  '<fig #fig:p src=pic.png | A picture.>', '',
  '<table #tab:t csv src=data.csv caption="Readings." />', '',
  '<include src=inc.emd />', '',
  '<data>', '<library src=refs.bib />', '</data>', '',
].join('\n');

// A book whose chapter file has its own library and table, beside it in `ch/`.
const BOOK = {
  'book.emd': '<meta type=book>\n<title | B>\n</meta>\n\n<chapter src=ch/one.emd | One>\n<chapter src=two.emd | Two>\n',
  'ch/one.emd': 'Chapter one cites <cite @k1>.\n\n<table csv src=data.csv />\n\n<data>\n<library src=refs.bib />\n</data>\n',
  'ch/refs.bib': BIB,
  'ch/data.csv': CSV,
  'two.emd': 'Chapter two.\n',
};

// A jsdom page at `${BASE}${query}`; fetch serves `files` by the URL's full path under BASE and
// records each request with the options it was made with.
function installDom(files, query = '') {
  const vc = new VirtualConsole();
  vc.on('jsdomError', (err) => { if (!/Not implemented/.test(err && err.message)) throw err; });
  const dom = new JSDOM('<!DOCTYPE html><html><body><div id="root"></div></body></html>', { url: BASE + query, virtualConsole: vc });
  const orig = { window: global.window, document: global.document, location: global.location, history: global.history, fetch: global.fetch, warn: console.warn };
  global.window = dom.window;
  global.document = dom.window.document;
  Object.defineProperty(global, 'location', { value: dom.window.location, configurable: true, writable: true });
  Object.defineProperty(global, 'history', { value: dom.window.history, configurable: true, writable: true });
  const requests = [];
  global.fetch = async (url, init) => {
    const u = new URL(String(url), dom.window.location.href);
    const key = u.href.startsWith(BASE) ? decodeURIComponent(u.href.slice(BASE.length).replace(/[?#].*$/, '')) : u.href;
    requests.push({ key, cache: init?.cache });
    if (Object.prototype.hasOwnProperty.call(files, key)) {
      return { ok: true, status: 200, statusText: 'OK', headers: new Headers(), text: async () => files[key] };
    }
    return { ok: false, status: 404, statusText: 'Not Found', text: async () => '' };
  };
  console.warn = () => {};
  const restore = () => {
    global.window = orig.window;
    global.document = orig.document;
    Object.defineProperty(global, 'location', { value: orig.location, configurable: true, writable: true });
    Object.defineProperty(global, 'history', { value: orig.history, configurable: true, writable: true });
    global.fetch = orig.fetch;
    console.warn = orig.warn;
  };
  return { dom, requests, restore };
}

const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const text = (el) => el.textContent.replace(/\s+/g, ' ');

// Each case runs even when an earlier one fails, and the run reports every failure.
export async function run() {
  let passed = 0;
  const failures = [];
  const cases = [];
  const kase = (name, fn) => cases.push([name, fn]);

  // ── the one reader keeps a record; a table's data is read in the global pass ────
  kase('the one reader keeps a record', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-live-reads-'));
    writeFileSync(join(dir, 'refs.bib'), BIB);
    writeFileSync(join(dir, 'data.csv'), CSV);
    writeFileSync(join(dir, 'inc.emd'), 'Included words.\n');
    const proc = buildEnscribePipeline({ assetsDir: dir });
    const file = { data: {} };
    proc.runSync(proc.parse(ARTICLE), file);
    const record = file.data[KEYS.ENSCRIBE_FILES_READ];
    assert.ok(record instanceof Map, 'the run keeps a record of the files it read');
    assert.deepEqual([...record.keys()].sort(), ['data.csv', 'refs.bib'], 'the library and the table\'s data are on it, read in the global pass');
    assert.equal(record.get('refs.bib').content, BIB, 'the record holds what was read');
    console.log('PASS: #626 — the one reader keeps a record of the files a run read; a table\'s data is read in the global pass');
  });

  // ── a chapter's own library and table load on the live page, as built ───────────
  kase("a chapter's own files on the live page", async () => {
    const { requests, restore } = installDom(BOOK);
    try {
      const html = await renderMasterAsync(BOOK['book.emd'], { masterName: 'book.emd' });
      assert.match(html, /Doe/, 'the chapter\'s citation resolves from its own library');
      assert.match(html, /<td>82<\/td>/, 'the chapter\'s table shows its rows');
      assert.doesNotMatch(html, /could not load|not pre-loaded|\?\?cite/, 'nothing is flagged missing');
      assert.ok(requests.some((r) => r.key === 'ch/refs.bib') && requests.some((r) => r.key === 'ch/data.csv'),
        'the chapter\'s files are fetched by their one name');
    } finally { restore(); }
    console.log('PASS: #626 — a chapter\'s own library and table load on the live page, as on the built one');
  });
  kase("a live book's chapter as it is opened", async () => {
    const { dom, restore } = installDom(BOOK);
    try {
      const root = document.getElementById('root');
      await mountLiveBook(root, BOOK['book.emd'], { masterName: 'book.emd' });
      dom.window.history.pushState(null, '', '?chapter=one');
      dom.window.dispatchEvent(new dom.window.Event('popstate'));
      await tick();
      assert.match(text(root), /Doe/, 'the opened chapter\'s citation resolves');
      assert.match(root.innerHTML, /<td>82<\/td>/, 'the opened chapter\'s table shows its rows');
    } finally { restore(); }
    console.log('PASS: #626 — a live book\'s chapter, rendered as it is opened, has its own library and table');
  });

  // ── #973: a document of several files, shown live, prints its warnings ───────────
  // delivery-modes.md, "Live surfaces": the render façades print the run's messages, a document of several files as
  // one of a single file, each naming its own file (#619); a live book prints the messages of the run that loads it
  // once, and not again when a chapter is opened (the routers are not wired, #402).
  kase('a document of several files shown live prints its warnings', async () => {
    const nowhere = 'A reference to a figure nobody drew: <xref @fig:nowhere>.\n';
    const files = {
      'article.emd': '<meta type=article title="Tide Tables" />\n\nWords about the tables.\n\n<include src=part.emd />\n',
      'part.emd': nowhere,
      'tides.emd': '<meta type=book>\n<title | A Book of Tides>\n</meta>\n\n<chapter src=ch/spring.emd | Spring Tides>\n',
      'ch/spring.emd': nowhere,
    };
    const { dom, restore } = installDom(files);
    const said = [];
    console.warn = (...parts) => said.push(parts.join(' '));
    const missing = (lines) => lines.filter((line) => /Reference target not found: fig:nowhere/.test(line));
    try {
      await renderMasterAsync(files['article.emd'], { masterName: 'article.emd' });
      const split = missing(said.splice(0));
      assert.equal(split.length, 1, `a split article prints its warning once: ${JSON.stringify(split)}`);
      assert.match(split[0], /part\.emd/, 'naming the included file');
      await renderMasterAsync(files['tides.emd'], { masterName: 'tides.emd' });
      const book = missing(said.splice(0));
      assert.equal(book.length, 1, `a book prints its warning once: ${JSON.stringify(book)}`);
      assert.match(book[0], /ch\/spring\.emd/, "naming the chapter's file");
      const root = document.getElementById('root');
      await mountLiveBook(root, files['tides.emd'], { masterName: 'tides.emd' });
      assert.equal(missing(said).length, 1, `a live book prints its warning as it loads: ${JSON.stringify(said)}`);
      assert.match(missing(said)[0], /ch\/spring\.emd/, "naming the chapter's file");
      dom.window.history.pushState(null, '', '?chapter=spring-tides');
      dom.window.dispatchEvent(new dom.window.Event('popstate'));
      await tick();
      assert.match(text(root), /figure nobody drew/, 'the chapter is shown');
      assert.equal(missing(said).length, 1, 'and not again when a chapter is opened');
    } finally { restore(); }
    console.log('PASS: #973 — a book and a split article, shown live, print their warnings, each naming its file; a live book once, as it loads');
  });

  // ── a one-file page renders from the files it carries, and fetches nothing ──────
  kase('a one-file page from the files it carries', async () => {
    const files = {
      'refs.bib': { mime: 'text/plain', b64: b64(BIB) },
      'data.csv': { mime: 'text/csv', b64: b64(CSV) },
      'inc.emd': { mime: 'text/plain', b64: b64('Included words.\n') },
      'pic.png': { mime: 'image/png', b64: PNG_B64 },
    };
    const { requests, restore } = installDom({});
    try {
      const root = document.getElementById('root');
      await mountLiveDocument(root, ARTICLE, { masterName: 'paper.emd', files });
      await tick();
      assert.deepEqual(requests.map((r) => r.key), [], 'the page fetches nothing');
      assert.match(text(root), /Doe/, 'the citation resolves from the carried library');
      assert.match(root.innerHTML, /<td>82<\/td>/, 'the table shows the carried rows');
      assert.match(text(root), /Included words\./, 'the carried included file is on the page');
      const img = root.querySelector('img');
      assert.ok(img && img.getAttribute('src').startsWith('data:image/png;base64,'), 'the carried picture is shown from its bytes');
    } finally { restore(); }
    console.log('PASS: #626 — a one-file page renders from the files it carries, and fetches nothing');
  });

  // ── a library named from the project's root; a full path of the computer is not read (#625) ──────
  kase("a library named from the project's root, and not by a full path", async () => {
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-live-reads-'));
    writeFileSync(join(dir, 'zotero.bib'), BIB);
    const proc = buildEnscribePipeline({ assetsDir: dir });
    const run = (src) => { const file = { data: {} }; return String(proc.stringify(proc.runSync(proc.parse(`Cites <cite @k1>.\n\n<data>\n<library src=${src} />\n</data>\n`), file), file)); };
    assert.match(run('/zotero.bib'), /Doe/, 'the citation resolves from the library named from the project\'s root');
    const full = run(join(dir, 'zotero.bib'));
    assert.doesNotMatch(full, /Doe/, 'a full path of the computer is looked for in the project, and not found there');
    assert.match(full, /a name that starts with \/ is looked for in the project['’]s folder/, `the page says where it looked (its typography curls the apostrophe):\n${full.slice(0, 600)}`);
  });

  // ── a table inside a minipage loads on the live page ────────────────────────────
  kase('a table inside a minipage on the live page', async () => {
    const files = { 'box.emd': '<meta type=article>\n<title | Q>\n</meta>\n\nIn a box:\n\n<minipage>\n<table csv src=data.csv />\n</minipage>\n\n<include src=inc.emd />\n', 'data.csv': CSV, 'inc.emd': 'Included.\n' };
    const { restore } = installDom(files);
    try {
      const html = await renderMasterAsync(files['box.emd'], { masterName: 'box.emd' });
      assert.match(html, /<td>82<\/td>/, 'the boxed table shows its rows, read through the document\'s record');
    } finally { restore(); }
  });

  // ── every read of the live page asks the server ─────────────────────────────────
  kase('every live read asks the server', async () => {
    const { requests, restore } = installDom({ 'paper.emd': ARTICLE, 'refs.bib': BIB, 'data.csv': CSV, 'inc.emd': 'Included words.\n' });
    try {
      await mountLiveShell('#root', 'paper.emd', {});
      await tick();
      const reads = requests.filter((r) => /\.(emd|bib|csv)$/.test(r.key));
      assert.ok(reads.length >= 4, `the page read its four files (${reads.map((r) => r.key).join(', ')})`);
      for (const r of reads) assert.equal(r.cache, 'no-cache', `the read of ${r.key} asks the server whether it changed`);
    } finally { restore(); }
    console.log('PASS: #626 — every read of the live page asks the server, so an ordinary reload shows an edited file');
  });

  // ── Save suggests the page's own file name ──────────────────────────────────────
  kase("Save suggests the page's own name", async () => {
    assert.equal(suggestedFileName('How fast tea cools', 'file:///home/u/papers/paper.html'), 'paper.html', 'the page\'s own name, from its address');
    assert.equal(suggestedFileName('How fast tea cools', 'https://example.com/papers/paper.html?edit'), 'paper.html', 'the query is not part of the name');
    // No file name in the address: the title, named by the one rule of a page's name (website.md, "What a slug keeps";
    // reply 39-80): lower case, the letters of every script kept.
    assert.equal(suggestedFileName('How fast tea cools', 'https://example.com/papers/'), 'how-fast-tea-cools.html', 'no file name in the address: the title');
    assert.equal(suggestedFileName('Αρχή του ποταμού', 'https://example.com/papers/'), 'αρχή-του-ποταμού.html', 'a title in Greek keeps its letters');
    assert.equal(suggestedFileName('Résumé and Café', 'https://example.com/papers/'), 'résumé-and-café.html', 'and one with accents');
    // A name made from a title is cut as every other one is (titleName, #1054; reply 127): a whole word at most 80
    // characters in, so a long title gives a name a file system can hold.
    assert.equal(suggestedFileName('How quickly a cup of black tea cools on a cold windowsill, measured every minute for one whole hour', 'https://example.com/papers/'),
      'how-quickly-a-cup-of-black-tea-cools-on-a-cold-windowsill-measured-every-minute.html', 'a long title gives the name cut at its last whole word within 80 characters');
    assert.equal(suggestedFileName('—', 'https://example.com/papers/'), 'enscribe-document.html', 'a title that gives no name: the default');
    console.log('PASS: #626 — Save suggests the page\'s own file name, the title when the address has none');
  });

  for (const [name, fn] of cases) {
    try { await fn(); passed++; } catch (err) { failures.push(`${name}: ${(err && err.message ? err.message : String(err)).split('\n')[0]}`); }
  }
  console.log(`live-reads (#626): ${passed}/${cases.length} passed`);
  if (failures.length) throw new Error(`live-reads (#626): ${failures.length} failed:\n  ${failures.join('\n  ')}`);
}
