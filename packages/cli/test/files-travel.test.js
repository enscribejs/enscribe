// #626 — what travels with a document (delivery-modes.md §"What travels with a document"), through
// the command line a reader types: `enscribe build … --live` and `enscribe build … --single-file`.
//
// Covers:
//   - a live folder holds every file the paper reads, shows and links to, and the served page is whole
//   - a one-file page carries the source exactly as written, and beside it the files the paper reads
//     and shows; not a file it only links to; the page is whole from what it carries
//   - the run's words: the files carried or copied, each file not there once, each linked file not
//     carried once; never "self-contained", never "load from the web"
//   - a paper kept in several files is carried whole and opens read-only, and the run says so
//   - a book written in one file opens read-only too, and places its notes where it puts them (#783)
//   - a book's chapter, with its own library and table beside it, travels in the live folder
//   - a name is a web address (#625): `%20` is a space and a `?…` or `#…` tail is no part of the file, on every
//     surface; a name that starts with `/` is read from the project's root, at any depth: an article's folder, a
//     website's folder, and a website's page writes it from its own place in the built site; and so in a link in
//     its short form, a picture declared in `<data>`, a box, and a one-file copy of a website's page (reply 57)
//   - a loop back through a name from `/` or a `?…` tail is caught at its first return, as the file the name
//     addresses: an article and its one-file page, a book, a website's page, built and live (#1060)
//
// The live pages are mounted with the real browser entry in jsdom; files are served by their full
// path, so a file the folder lacks is a 404.

import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, statSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { JSDOM, VirtualConsole } from 'jsdom';
import { mountLiveShell, mountLiveDocument } from '../../enscribe/src/interpreter/browser.js';

const CLI = join(import.meta.dirname, '..', 'bin', 'enscribe.js');
const BASE = 'https://example.com/live/';
const BIB = '@book{k1, author={Doe, Jo}, title={A Title}, publisher={P}, year={2020}}\n';
const CSV = 'minute,temperature\n0,82\n5,71\n';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

const PAPER = [
  '<meta type=article>', '<title | T>', '</meta>', '',
  'Cites <cite @k1>. See <a href=supp.pdf | the supplement>.', '',
  '<fig #fig:p src=pic.png | A picture.>', '',
  '<fig #fig:gone src=missing.png | A picture that is not there.>', '',
  '<table #tab:t csv src=data.csv caption="Readings." />', '',
  '<data>', '<library src=refs.bib />', '</data>', '',
].join('\n');

const MULTI = [
  '<meta type=article>', '<title | M>', '</meta>', '',
  'Main words.', '',
  '<include src=parts/app.emd />', '',
].join('\n');

// #625: each file named by a web address — a `#…` tail, a `?…` tail, a `%20` for a space.
const ADDRESSED = [
  '<meta type=article>', '<title | A>', '</meta>', '',
  '<section src="sec.emd#part" | One>', '',
  '<include src="inc.emd?v=2" />', '',
  '<section src="my%20file.emd" | Three>', '',
  '<fig #fig:a src="my%20pic.png" | A spaced picture.>', '',
  '<fig #fig:b src="pic.png?v=1" | A picture with a tail.>', '',
  '<table #tab:t csv src="my%20data.csv" caption="Readings." />', '',
  'Cites <cite @k1>.', '',
  '<data>', '<library src="my%20refs.bib" />', '</data>', '',
].join('\n');

function writeTree(dir, files) {
  for (const [name, bytes] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), bytes);
  }
}

function paperDir() {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-travel-'));
  writeTree(dir, {
    'paper.emd': PAPER, 'refs.bib': BIB, 'data.csv': CSV, 'pic.png': PNG, 'supp.pdf': '%PDF-1.4 a supplement\n',
    'multi.emd': MULTI, 'parts/app.emd': 'Appendix words.\n\n<fig #fig:plot src=plot.png | A plot.>\n', 'parts/plot.png': PNG,
  });
  return dir;
}

/** Run the command line in `cwd`; return its exit code and everything it printed. */
function enscribe(cwd, args) {
  const r = spawnSync('node', [CLI, ...args], { cwd, encoding: 'utf8' });
  return { code: r.status, said: `${r.stdout}${r.stderr}` };
}

const count = (hay, needle) => hay.split(needle).length - 1;

// The globals the browser entry needs, on a jsdom page at `at` (BASE unless given); fetch serves `serve(rel)`.
async function withPage(serve, fn, at = BASE) {
  const vc = new VirtualConsole();
  vc.on('jsdomError', (err) => { if (!/Not implemented/.test(err && err.message)) throw err; });
  const dom = new JSDOM('<!DOCTYPE html><html><body><div id="enscribe-book-root"></div></body></html>', { url: at, virtualConsole: vc });
  const orig = { window: global.window, document: global.document, location: global.location, history: global.history, fetch: global.fetch, warn: console.warn };
  global.window = dom.window;
  global.document = dom.window.document;
  Object.defineProperty(global, 'location', { value: dom.window.location, configurable: true, writable: true });
  Object.defineProperty(global, 'history', { value: dom.window.history, configurable: true, writable: true });
  const missed = [];
  global.fetch = async (url) => {
    const u = new URL(String(url), dom.window.location.href);
    const rel = u.href.startsWith(BASE) ? decodeURIComponent(u.href.slice(BASE.length).replace(/[?#].*$/, '')) : u.href;
    const body = serve(rel);
    if (body != null) return { ok: true, status: 200, statusText: 'OK', headers: new Headers(), text: async () => body };
    missed.push(rel);
    return { ok: false, status: 404, statusText: 'Not Found', text: async () => '' };
  };
  console.warn = () => {};
  try {
    await fn(document.getElementById('enscribe-book-root'));
    await new Promise((r) => setTimeout(r, 30));
    return { missed, root: document.getElementById('enscribe-book-root') };
  } finally {
    global.window = orig.window;
    global.document = orig.document;
    Object.defineProperty(global, 'location', { value: orig.location, configurable: true, writable: true });
    Object.defineProperty(global, 'history', { value: orig.history, configurable: true, writable: true });
    global.fetch = orig.fetch;
    console.warn = orig.warn;
  }
}

const serveFolder = (out) => (rel) => {
  const p = join(out, rel);
  return p.startsWith(out) && existsSync(p) && statSync(p).isFile() ? readFileSync(p, 'utf8') : null;
};

/** The source and the carried files of a one-file page, as its shell reads them. */
function readOneFilePage(html) {
  const doc = new JSDOM(html).window.document;
  const source = doc.getElementById('enscribe-source')?.content?.textContent ?? null;
  const block = doc.getElementById('enscribe-files');
  return { source, files: block ? JSON.parse(block.textContent) : null, html };
}

const page = (root) => root.textContent.replace(/\s+/g, ' ');

export async function run_tests() {
  let passed = 0;
  const failures = [];
  const cases = [];
  const kase = (name, fn) => cases.push([name, fn]);

  kase('a live folder holds every file the paper reads, shows and links to', async () => {
    const dir = paperDir();
    const { code, said } = enscribe(dir, ['build', 'paper.emd', '--live', '--assets', 'cdn', '-o', 'live']);
    assert.equal(code, 0, said);
    for (const f of ['refs.bib', 'data.csv', 'pic.png', 'supp.pdf']) assert.ok(existsSync(join(dir, 'live', f)), `the folder holds ${f}`);
    const { missed, root } = await withPage(serveFolder(join(dir, 'live')), () => mountLiveShell('#enscribe-book-root', 'paper.emd', {}));
    assert.deepEqual(missed, [], 'the page reads nothing the folder lacks');
    assert.match(page(root), /Doe/, 'the citation resolves');
    assert.match(root.innerHTML, /<td>82<\/td>/, 'the table shows its rows');
    for (const f of ['refs.bib', 'data.csv', 'pic.png', 'supp.pdf']) assert.ok(said.includes(f), `the run names ${f}:\n${said}`);
    assert.equal(count(said, 'missing.png'), 1, `the run names the file that is not there, once:\n${said}`);
    assert.doesNotMatch(said, /self-contained/, 'the run does not call the folder self-contained');
  });

  kase('a one-file page carries the source as written and the files it reads and shows', async () => {
    const dir = paperDir();
    const { code, said } = enscribe(dir, ['build', 'paper.emd', '--single-file', '--assets', 'cdn', '-o', 'paper.html']);
    assert.equal(code, 0, said);
    const { source, files } = readOneFilePage(readFileSync(join(dir, 'paper.html'), 'utf8'));
    assert.equal(source, PAPER, 'the source is the paper, byte for byte');
    assert.ok(files, 'the page carries a block of files');
    assert.deepEqual(Object.keys(files).sort(), ['data.csv', 'pic.png', 'refs.bib'], 'it carries what the paper reads and shows, not what it only links to');
    const { missed, root } = await withPage(() => null, (el) => mountLiveDocument(el, source, { masterName: 'paper.emd', files }));
    assert.deepEqual(missed, [], 'the page fetches nothing');
    assert.match(page(root), /Doe/, 'the citation resolves from the carried library');
    assert.match(root.innerHTML, /<td>82<\/td>/, 'the table shows the carried rows');
    assert.ok([...root.querySelectorAll('img')].some((i) => i.getAttribute('src').startsWith('data:image/png;base64,')), 'the carried picture is shown');
    for (const f of ['refs.bib', 'data.csv', 'pic.png']) assert.ok(said.includes(f), `the run names ${f}:\n${said}`);
    assert.equal(count(said, 'supp.pdf'), 1, `the run names the linked file it did not carry, once:\n${said}`);
    assert.equal(count(said, 'missing.png'), 1, `the run names the file that is not there, once:\n${said}`);
    assert.doesNotMatch(said, /self-contained|load from the web/, `the run says neither "self-contained" nor "load from the web":\n${said}`);
  });

  kase('a paper kept in several files is carried whole and opens read-only', async () => {
    const dir = paperDir();
    const { code, said } = enscribe(dir, ['build', 'multi.emd', '--single-file', '--assets', 'cdn', '-o', 'multi.html']);
    assert.equal(code, 0, said);
    const { source, files, html } = readOneFilePage(readFileSync(join(dir, 'multi.html'), 'utf8'));
    assert.equal(source, MULTI, 'the source is the paper, byte for byte');
    assert.deepEqual(Object.keys(files ?? {}).sort(), ['parts/app.emd', 'parts/plot.png'], 'the included file and its picture are carried');
    assert.doesNotMatch(html, /editorFactory/, 'no editor is wired: the page opens read-only');
    assert.match(said, /read-only/, `the run says the page opens read-only:\n${said}`);
    assert.doesNotMatch(said, /self-contained|load from the web/, `the run says neither "self-contained" nor "load from the web":\n${said}`);
    const { missed, root } = await withPage(() => null, (el) => mountLiveDocument(el, source, { masterName: 'multi.emd', files }));
    assert.deepEqual(missed, [], 'the page fetches nothing');
    assert.match(page(root), /Appendix words\./, 'the included text is on the page');
    assert.ok([...root.querySelectorAll('img')].some((i) => i.getAttribute('src').startsWith('data:image/png;base64,')), 'the included file\'s picture is shown');
  });

  kase('a book written in one file opens read-only, and its notes stand where it puts them', async () => {
    // #783: a book written in one file has no chapter file to edit, so its one-file page opens read-only, and the run
    // says so; read as it is, not through assembly, its <endnotes /> places the notes there, built as live.
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-travel-'));
    writeFileSync(join(dir, 'book.emd'), '<meta type=book>\n<title | A Book of Tides>\n</meta>\n\n<chapter | Spring Tides>\n\n'
      + 'Words about spring tides.<^ A note on the spring tides.>\n\n<endnotes />\n\nMore words after the notes.\n\n<chapter | Neap Tides>\n\nWords about neap tides.\n');
    const one = enscribe(dir, ['build', 'book.emd', '--single-file', '--assets', 'cdn', '-o', 'book.html']);
    assert.equal(one.code, 0, one.said);
    assert.doesNotMatch(readOneFilePage(readFileSync(join(dir, 'book.html'), 'utf8')).html, /editorFactory/, 'no editor is wired: the page opens read-only');
    assert.match(one.said, /book written in one file[^\n]*read-only/, `the run says the page opens read-only:\n${one.said}`);
    assert.doesNotMatch(one.said, /can be edited/, `the run does not say it can be edited:\n${one.said}`);
    const built = enscribe(dir, ['build', 'book.emd', '-o', 'out']);
    assert.equal(built.code, 0, built.said);
    const chapter = readFileSync(join(dir, 'out', 'spring-tides.html'), 'utf8');
    assert.doesNotMatch(chapter, /placement in a multi-file/, 'no placeholder of a deferred marker in the built chapter');
    const note = chapter.indexOf('A note on the spring tides.');
    assert.ok(note > 0 && note < chapter.indexOf('More words after the notes.'), 'the built chapter places its notes where <endnotes /> stands');
  });

  kase('a book\'s chapter, with its own library and table, travels in the live folder', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-travel-'));
    writeTree(dir, {
      'book.emd': '<meta type=book>\n<title | B>\n</meta>\n\n<chapter src=ch/one.emd | One>\n',
      'ch/one.emd': 'Chapter one cites <cite @k1>.\n\n<table csv src=data.csv />\n\n<data>\n<library src=refs.bib />\n</data>\n',
      'ch/refs.bib': BIB, 'ch/data.csv': CSV,
    });
    const { code, said } = enscribe(dir, ['build', 'book.emd', '--live', '--assets', 'cdn', '-o', 'live']);
    assert.equal(code, 0, said);
    for (const f of ['ch/one.emd', 'ch/refs.bib', 'ch/data.csv']) assert.ok(existsSync(join(dir, 'live', f)), `the folder holds ${f}`);
  });

  kase('a file outside the document\'s folder is read where it is: carried in a one-file page, said and not copied by a live folder', async () => {
    const root = mkdtempSync(join(tmpdir(), 'enscribe-travel-'));
    writeTree(root, {
      'shared/zotero.bib': BIB, 'shared/up.png': PNG,
      'doc/paper.emd': `<meta type=article>\n<title | O>\n</meta>\n\nCites <cite @k1>.\n\n<fig #fig:u src=../shared/up.png | Above.>\n\nSee <a href=nowhere.pdf | a file>.\n\n<data>\n<library src=../shared/zotero.bib />\n</data>\n`,
    });
    const doc = join(root, 'doc');
    const live = enscribe(doc, ['build', 'paper.emd', '--live', '--assets', 'cdn', '-o', 'live']);
    assert.equal(live.code, 0, live.said);
    assert.ok(!existsSync(join(doc, 'shared')), 'nothing is written outside the live folder');
    assert.match(live.said, /names \.\.\/shared\/up\.png, which is outside its folder/, `the live folder says what it does not hold:\n${live.said}`);
    assert.match(live.said, /links to nowhere\.pdf: file not found/, `a link that is not there is said as a link:\n${live.said}`);
    const one = enscribe(doc, ['build', 'paper.emd', '--single-file', '--assets', 'cdn', '-o', 'paper.html']);
    assert.equal(one.code, 0, one.said);
    const { source, files } = readOneFilePage(readFileSync(join(doc, 'paper.html'), 'utf8'));
    // A file outside the project is named by climbing out of its folder; a full path is looked for inside it (#625).
    assert.ok(files && files['../shared/up.png'] && files['../shared/zotero.bib'], 'the one-file page carries both, by their names');
    const { missed, root: el } = await withPage(() => null, (mount) => mountLiveDocument(mount, source, { masterName: 'paper.emd', files }));
    assert.deepEqual(missed, [], 'the page fetches nothing');
    assert.match(page(el), /Doe/, 'the citation resolves from the carried library');
  });

  kase('a name that climbs out of the folder however it is written is outside it: the live folder writes nothing beside itself', async () => {
    const root = mkdtempSync(join(tmpdir(), 'enscribe-travel-'));
    writeTree(root, {
      'x.png': PNG, 'y.png': PNG, 'elsewhere/index.emd': 'Words from elsewhere.\n',
      'site/a.emd': '<meta type=article>\n<title | A>\n</meta>\n\n<fig src=./../x.png | One.>\n\n<fig src=img/../../y.png | Two.>\n',
      'site/index.emd': '<meta type=website>\n<title | S>\n</meta>\n\n<nav>\n<item src="home.emd" | Home>\n<item src="../elsewhere" | Elsewhere>\n</nav>\n',
      'site/home.emd': 'Welcome.\n',
    });
    const site = join(root, 'site');
    const article = enscribe(site, ['build', 'a.emd', '--live', '--assets', 'cdn', '-o', join(root, 'build', 'article')]);
    assert.equal(article.code, 0, article.said);
    const website = enscribe(site, ['build', 'index.emd', '--live', '--assets', 'cdn', '-o', join(root, 'build', 'site')]);
    assert.equal(website.code, 0, website.said);
    assert.deepEqual(readdirSync(join(root, 'build')).sort(), ['article', 'site'], 'nothing is written beside the live folders');
    for (const name of ['./../x.png', 'img/../../y.png']) {
      assert.ok(article.said.includes(`names ${name}, which is outside its folder`), `the live folder says it does not hold ${name}:\n${article.said}`);
    }
    assert.match(website.said, /\.\.\/elsewhere, which is outside its folder/, `the website's live folder says it does not hold the page:\n${website.said}`);
  });

  // #625: a name is a web address (delivery-modes.md, "A name is a web address"). Every surface reads the file the
  // address names, as the live page does.
  kase('a name is a web address: %20 is a space, and a ?… or #… tail is no part of the file (#625)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-travel-'));
    writeTree(dir, {
      'a.emd': ADDRESSED,
      'sec.emd': 'Section words.\n', 'inc.emd': 'Included words.\n', 'my file.emd': 'Spaced words.\n',
      'my pic.png': PNG, 'pic.png': PNG, 'my data.csv': CSV, 'my refs.bib': BIB,
    });
    const WORDS = ['Section words.', 'Included words.', 'Spaced words.', 'Doe'];
    // The command line reads each file.
    const render = enscribe(dir, ['render', 'a.emd', '--fragment', '--no-embed']);
    assert.equal(render.code, 0, render.said);
    for (const words of WORDS) assert.ok(render.said.includes(words), `render shows "${words}":\n${render.said}`);
    assert.match(render.said, /<td>82<\/td>/, 'render shows the table\'s rows');
    assert.doesNotMatch(render.said, /could not load|not found/, `render reads every file:\n${render.said}`);
    // A live folder holds each file at the name a server finds it by: the page reads nothing the folder lacks.
    const live = enscribe(dir, ['build', 'a.emd', '--live', '--assets', 'cdn', '-o', 'live']);
    assert.equal(live.code, 0, live.said);
    assert.doesNotMatch(live.said, /not found/, `the live folder finds every file:\n${live.said}`);
    for (const f of ['sec.emd', 'inc.emd', 'my file.emd', 'my pic.png', 'pic.png', 'my data.csv', 'my refs.bib']) {
      assert.ok(existsSync(join(dir, 'live', f)), `the live folder holds ${f}`);
    }
    const shell = await withPage(serveFolder(join(dir, 'live')), () => mountLiveShell('#enscribe-book-root', 'a.emd', {}));
    assert.deepEqual(shell.missed, [], 'the live page reads nothing the folder lacks');
    for (const words of WORDS) assert.ok(page(shell.root).includes(words), `the live page shows "${words}"`);
    assert.match(shell.root.innerHTML, /<td>82<\/td>/, 'the live page shows the table\'s rows');
    // A one-file page carries each file the page reads and shows, and fetches nothing.
    const one = enscribe(dir, ['build', 'a.emd', '--single-file', '--assets', 'cdn', '-o', 'a.html']);
    assert.equal(one.code, 0, one.said);
    assert.doesNotMatch(one.said, /not found/, `the one-file page finds every file:\n${one.said}`);
    const { source, files } = readOneFilePage(readFileSync(join(dir, 'a.html'), 'utf8'));
    const carried = await withPage(() => null, (el) => mountLiveDocument(el, source, { masterName: 'a.emd', files }));
    assert.deepEqual(carried.missed, [], 'the one-file page fetches nothing');
    for (const words of WORDS) assert.ok(page(carried.root).includes(words), `the one-file page shows "${words}"`);
    assert.equal([...carried.root.querySelectorAll('img')].filter((i) => i.getAttribute('src').startsWith('data:image/png;base64,')).length, 2,
      'the one-file page shows both carried pictures');
    // A page built into another folder has each picture it shows beside it, at the name a browser asks for.
    mkdirSync(join(dir, 'out'));
    const built = enscribe(dir, ['build', 'a.emd', '-o', join('out', 'a.html')]);
    assert.equal(built.code, 0, built.said);
    for (const f of ['my pic.png', 'pic.png']) assert.ok(existsSync(join(dir, 'out', f)), `the built page has ${f} beside it`);
    assert.ok(readFileSync(join(dir, 'out', 'a.html'), 'utf8').includes('Spaced words.'), 'the built page holds the section\'s words');
  });

  kase('a name that starts with / is read from the project\'s root, at any depth, on every surface (#625)', async () => {
    const root = mkdtempSync(join(tmpdir(), 'enscribe-travel-'));
    const full = join(root, 'shared', 'full.emd');
    writeTree(root, {
      'shared/full.emd': 'Full-path words.\n',
      'paper/main.emd': `<meta type=article>\n<title | S>\n</meta>\n\n<include src=/parts/intro.emd />\n\n<include src=${full} />\n\nCites <cite @k1>. See <a href=/notes.txt | the notes>.\n\n<fig #fig:p src=/img/plot.png | From the top.>\n\n<data>\n<library src=/refs.bib />\n</data>\n`,
      'paper/parts/intro.emd': 'Introduction words.\n\n<fig #fig:i src=/img/plot.png | From the top, in parts.>\n',
      'paper/img/plot.png': PNG, 'paper/refs.bib': BIB, 'paper/notes.txt': 'Notes.\n',
    });
    const paper = join(root, 'paper');
    const render = enscribe(paper, ['render', 'main.emd', '--fragment', '--no-embed']);
    assert.equal(render.code, 0, render.said);
    assert.ok(render.said.includes('Introduction words.'), `an include from / is read from the article's folder:\n${render.said}`);
    assert.match(render.said, /Doe/, 'a library from / is read from the article\'s folder');
    assert.deepEqual([...render.said.matchAll(/<img src="([^"]+)"/g)].map((m) => m[1]), ['img/plot.png', 'img/plot.png'],
      'a picture from / is written from the page, in the article and in a file of a folder below it');
    assert.ok(render.said.includes('href="notes.txt"'), `a link from / is written from the page:\n${render.said}`);
    assert.ok(!render.said.includes('Full-path words.'), 'a full path of the computer is not read');
    assert.ok(render.said.includes(`could not load <include src=${full}>: file not found`), `the full path is said not found, where it was looked for:\n${render.said}`);
    assert.match(render.said, /a name that starts with \/ is looked for in the project's folder/, `the run says where it looked:\n${render.said}`);
    assert.match(render.said, /copy the file into the project, or name it by climbing out of the folder with \.\.\//, `and both ways:\n${render.said}`);
    const out = join(root, 'build', 'live');
    const live = enscribe(paper, ['build', 'main.emd', '--live', '--assets', 'cdn', '-o', out]);
    assert.equal(live.code, 0, live.said);
    for (const f of ['parts/intro.emd', 'img/plot.png', 'refs.bib', 'notes.txt']) assert.ok(existsSync(join(out, f)), `the live folder holds ${f}:\n${live.said}`);
    assert.doesNotMatch(live.said, /outside/, `the live folder finds every name from / inside the article's folder:\n${live.said}`);
    assert.deepEqual(live.said.split('\n').filter((line) => /file not found/.test(line)).map((line) => line.includes('full.emd')), [true], `only the full path is not found:\n${live.said}`);
    assert.ok(live.said.includes('the 4 files it names (/parts/intro.emd, /refs.bib, /img/plot.png, /notes.txt)'), `the run names each file as the document writes it:\n${live.said}`);
    assert.deepEqual(readdirSync(join(root, 'build')), ['live'], 'nothing is written beside the live folder');
    const { missed, root: shown } = await withPage(serveFolder(out), (el) => mountLiveShell(el, 'main.emd', {}));
    assert.deepEqual(missed.filter((m) => !m.includes('full.emd')), [], 'the live page finds every name from / in the live folder');
    assert.match(page(shown), /Introduction words\./, 'the live page shows the include');
    assert.ok([...shown.querySelectorAll('img')].every((img) => img.getAttribute('src') === 'img/plot.png'), 'and asks for the picture from the live folder\'s top');
  });

  kase('a website\'s page reads a name from / from the site\'s folder, and writes it from its own place in the built site (#625)', async () => {
    const root = mkdtempSync(join(tmpdir(), 'enscribe-travel-'));
    writeTree(root, {
      'site/index.emd': '<meta type=website>\n<title | S>\n</meta>\n\n<nav>\n<item src="home.emd" +homepage | Home>\n<item src="birds/heron" | Heron>\n</nav>\n',
      'site/home.emd': '<meta type=article>\n<title | H>\n</meta>\n\nHome words.\n\n<fig #fig:h src=/img/logo.png | The logo.>\n',
      'site/birds/heron/index.emd': '<meta type=article>\n<title | Heron>\n</meta>\n\n<include src=/shared.emd />\n\nBack to <a href=/ | the top>.\n\n<fig #fig:l src=/img/logo.png | The logo.>\n',
      'site/shared.emd': 'Shared words.\n', 'site/img/logo.png': PNG,
    });
    const site = join(root, 'site');
    const built = enscribe(site, ['build', 'index.emd', '-o', join(root, 'out')]);
    assert.equal(built.code, 0, built.said);
    assert.doesNotMatch(built.said, /not found|outside|will 404/, `the website build finds every name from /:\n${built.said}`);
    assert.ok(existsSync(join(root, 'out', 'img', 'logo.png')), 'the built site holds the logo at its name from the top');
    // The page stands where its file stands, two folders down (#939).
    const heron = readFileSync(join(root, 'out', 'birds', 'heron', 'index.html'), 'utf8');
    assert.ok(heron.includes('Shared words.'), 'the page two folders deep reads the include from the site\'s folder');
    assert.ok(heron.includes('src="../../img/logo.png"'), `and writes the logo from its place in the built site:\n${heron.match(/<img[^>]*>/)?.[0]}`);
    assert.ok(heron.includes('href="../../"'), 'and its link to the top');
    assert.ok(readFileSync(join(root, 'out', 'index.html'), 'utf8').includes('src="img/logo.png"'), 'the home page writes the logo from the top');
    const live = enscribe(site, ['build', 'index.emd', '--live', '--assets', 'cdn', '-o', join(root, 'live')]);
    assert.equal(live.code, 0, live.said);
    assert.doesNotMatch(live.said, /not found|outside/, `the live website finds every name from /:\n${live.said}`);
    for (const f of ['img/logo.png', 'shared.emd']) assert.ok(existsSync(join(root, 'live', f)), `the live website holds ${f}`);
  });

  // #1060: the include chain compares the path each name gives from the project's top (pathFromTheTop), so a loop back
  // through a name from `/` or a `?…` tail is caught at its first return (master-document.md §Recursion and cycles).
  kase('a loop back through a name from / or a ?… tail is caught at its first return: an article and its one-file page, a book, a website\'s page (#1060)', async () => {
    const root = mkdtempSync(join(tmpdir(), 'enscribe-travel-'));
    for (const [folder, back] of [['top', '/notes.emd'], ['tail', 'notes.emd?v=2']]) {
      writeTree(join(root, folder), {
        'notes.emd': '<meta type=article>\n<title | N>\n</meta>\n\nNotes lead.\n\n<include src=q.emd />\n\nNotes end.\n',
        'q.emd': `Q words.\n\n<include src="${back}" />\n`,
      });
      const r = enscribe(join(root, folder), ['render', 'notes.emd', '--fragment', '--no-embed']);
      assert.equal(r.code, 0, r.said);
      assert.equal(count(r.said, 'Notes lead.'), 1, `an article, back through ${back}: its text appears once:\n${r.said}`);
      assert.ok(r.said.includes(`cycle detected — the splice is skipped: notes.emd → q.emd → ${back}`), `the run names the loop as the document writes it:\n${r.said}`);
      // Its one-file page carries what the run read, and catches the loop at the same step, from what it carries.
      const one = enscribe(join(root, folder), ['build', 'notes.emd', '--single-file', '--assets', 'cdn', '-o', 'notes.html']);
      assert.equal(one.code, 0, one.said);
      const { source, files } = readOneFilePage(readFileSync(join(root, folder, 'notes.html'), 'utf8'));
      assert.deepEqual(Object.keys(files), ['q.emd'], `the one-file page carries the file the run read, not the loop's name:\n${one.said}`);
      const { missed, root: shown } = await withPage(() => null, (el) => mountLiveDocument(el, source, { masterName: 'notes.emd', files }));
      assert.deepEqual(missed, [], 'the one-file page fetches nothing');
      assert.equal(count(page(shown), 'Notes lead.'), 1, `the one-file page, back through ${back}: its text appears once`);
      assert.ok(shown.innerHTML.includes(`include cycle: notes.emd → q.emd → ${back}`), `the one-file page names the loop as the run does:\n${page(shown)}`);
    }
    // Two different files are never one (#1060): `x.emd` and the `x.emd` one folder up stay two, on the command line and
    // in a one-file page, also one published at a host's root, where a web address cannot climb above the top.
    writeTree(join(root, 'two'), {
      'proj/main.emd': '<meta type=article>\n<title | M>\n</meta>\n\nMain words.\n\n<include src=x.emd />\n',
      'proj/x.emd': 'Inner x words.\n\n<include src=../x.emd />\n',
      'x.emd': 'Outer x words.\n',
    });
    const proj = join(root, 'two', 'proj');
    const two = enscribe(proj, ['render', 'main.emd', '--fragment', '--no-embed']);
    assert.equal(two.code, 0, two.said);
    assert.ok(two.said.includes('Inner x words.') && two.said.includes('Outer x words.') && !two.said.includes('include cycle'),
      `x.emd and ../x.emd are two files on the command line:\n${two.said}`);
    const twoOne = enscribe(proj, ['build', 'main.emd', '--single-file', '--assets', 'cdn', '-o', 'main.html']);
    assert.equal(twoOne.code, 0, twoOne.said);
    const carriedTwo = readOneFilePage(readFileSync(join(proj, 'main.html'), 'utf8'));
    for (const at of ['https://host.example/main.html', 'https://host.example/a/b/main.html']) {
      const { root: shown } = await withPage(() => null, (el) => mountLiveDocument(el, carriedTwo.source, { masterName: 'main.emd', files: carriedTwo.files }), at);
      assert.ok(page(shown).includes('Inner x words.') && page(shown).includes('Outer x words.') && !shown.innerHTML.includes('include cycle'),
        `the one-file page at ${at}: x.emd and ../x.emd are two files:\n${page(shown)}`);
    }
    writeTree(join(root, 'book'), {
      'atlas.emd': '<meta type=book>\n<title | Atlas>\n</meta>\n\nAtlas lead.\n\n<chapter src=maps/coast.emd />\n',
      'maps/coast.emd': '<meta>\n<title | Coast>\n</meta>\n\nCoast words.\n\n<include src=/atlas.emd />\n\nCoast end.\n',
    });
    const book = enscribe(join(root, 'book'), ['build', 'atlas.emd', '-o', join(root, 'book-out')]);
    assert.equal(book.code, 0, book.said);
    assert.deepEqual(readdirSync(join(root, 'book-out')).sort(), ['coast.html', 'index.html'],
      'a book, back through /atlas.emd: one chapter page; the book is not pasted into its chapter as a second chapter');
    assert.ok(book.said.includes('cycle detected — the splice is skipped: atlas.emd → maps/coast.emd → /atlas.emd'), `the run names the loop:\n${book.said}`);
    writeTree(join(root, 'site'), {
      'index.emd': '<meta type=website>\n<title | S>\n</meta>\n\n<nav>\n<item src="home.emd" +homepage | Home>\n<item src="birds/heron" | Heron>\n</nav>\n',
      'home.emd': '<meta type=article>\n<title | H>\n</meta>\n\nHome words.\n',
      'birds/heron/index.emd': '<meta type=article>\n<title | Heron>\n</meta>\n\nHeron lead.\n\n<include src=part.emd />\n\n<include src=x.emd />\n\n<include src=fig%3Adata.emd />\n',
      'birds/heron/part.emd': 'Part words.\n\n<include src=/birds/heron/index.emd />\n',
      // The page's x.emd and the site's /x.emd are two files: the page's folder, not the site's top, is where it stands.
      'birds/heron/x.emd': 'Heron x words.\n\n<include src=/x.emd />\n',
      'x.emd': 'Top x words.\n',
      // A `:` written `%3A`, as a name with a `:` must be (a web address of another kind, else): the page's file and the
      // site's are two files.
      'birds/heron/fig:data.emd': 'Heron colon words.\n\n<include src=/fig%3Adata.emd />\n',
      'fig:data.emd': 'Top colon words.\n',
    });
    const site = enscribe(join(root, 'site'), ['build', 'index.emd', '-o', join(root, 'site-out'), '--site-url', 'https://example.org/site/', '--one-file', 'heron']);
    assert.equal(site.code, 0, site.said);
    const heron = readFileSync(join(root, 'site-out', 'birds', 'heron', 'index.html'), 'utf8');
    const heronMain = heron.match(/<main[\s\S]*?<\/main>/)?.[0] ?? '';
    assert.equal(count(heronMain, 'Heron lead.'), 1,
      'a website\'s page two folders deep, back through /birds/heron/index.emd: its text appears once');
    assert.ok(heronMain.includes('Heron x words.') && heronMain.includes('Top x words.'), 'the page\'s x.emd and the site\'s /x.emd are two files');
    assert.ok(heronMain.includes('Heron colon words.') && heronMain.includes('Top colon words.'), 'the page\'s fig%3Adata.emd and the site\'s /fig%3Adata.emd are two files');
    assert.ok(site.said.includes('cycle detected — the splice is skipped: index.emd → part.emd → /birds/heron/index.emd'), `the run names the loop:\n${site.said}`);
    // Its one-file copy reads what it carries, from the page's folder in the site, which the build writes in it.
    const copyHtml = readFileSync(join(root, 'site-out', 'birds', 'heron', 'heron.html'), 'utf8');
    const copy = readOneFilePage(copyHtml);
    const copySite = JSON.parse(new JSDOM(copyHtml).window.document.getElementById('enscribe-site').textContent);
    const copyMaster = JSON.parse(copyHtml.match(/opts\.masterName = ("[^"]*");/)[1]);
    const { root: copied } = await withPage(() => null, (el) => mountLiveDocument(el, copy.source, { masterName: copyMaster, files: copy.files, site: copySite }),
      'https://example.org/site/birds/heron/heron.html');
    assert.ok(page(copied).includes('Heron x words.') && page(copied).includes('Top x words.'), 'the copy keeps x.emd and /x.emd apart');
    assert.equal(count(page(copied), 'Heron lead.'), 1, `the copy: the page's text appears once:\n${page(copied)}`);
    assert.ok(copied.innerHTML.includes('include cycle: index.emd → part.emd → /birds/heron/index.emd'), `the copy names the loop as the site does:\n${page(copied)}`);
  });

  // #1060: a live website's page catches a loop back through its own file, named from `/`, at its first return, as the
  // built site does: a page given as `<item src=home>` that is the file `home.emd`, and one given as `<item src=home.emd>`.
  // The live build tells the live page each page's file (the shell's `enscribe-pages` block), and its own reading of a
  // page begins its chain with the page's name, so it copies no second name of the page.
  kase('a live website\'s page catches a loop back through its own file from / at its first return, as the built site does (#1060)', async () => {
    const root = mkdtempSync(join(tmpdir(), 'enscribe-travel-'));
    for (const item of ['home', 'home.emd']) {
      const site = join(root, item.replace('.', '-'));
      writeTree(site, {
        'index.emd': `<meta type=website>\n<title | S>\n</meta>\n\n<nav>\n<item src="${item}" | Home>\n</nav>\n`,
        'home.emd': '<meta type=article>\n<title | H>\n</meta>\n\nHome lead.\n\n<include src=part.emd />\n',
        'part.emd': 'Part words.\n\n<include src=/home.emd />\n',
      });
      const chain = 'include cycle: home.emd → part.emd → /home.emd';
      const built = enscribe(site, ['build', 'index.emd', '-o', join(site, 'out')]);
      assert.equal(built.code, 0, built.said);
      const home = readFileSync(join(site, 'out', 'index.html'), 'utf8');
      assert.equal(count(home.match(/<main[\s\S]*?<\/main>/)?.[0] ?? '', 'Home lead.'), 1, `src=${item}, built: the page's words show once`);
      assert.ok(home.includes(chain), `src=${item}, built: the loop is caught at its first return`);
      const live = enscribe(site, ['build', 'index.emd', '--live', '--assets', 'cdn', '-o', join(site, 'live')]);
      assert.equal(live.code, 0, `src=${item}: the live build ends:\n${live.said}`);
      const shellHtml = readFileSync(join(site, 'live', 'index.html'), 'utf8');
      const block = new JSDOM(shellHtml).window.document.getElementById('enscribe-pages');
      assert.ok(block && shellHtml.includes("opts.pages = JSON.parse(document.getElementById('enscribe-pages').textContent);"),
        `src=${item}: the live shell carries each page's main file and folder, and its script hands them to the mount`);
      assert.deepEqual(JSON.parse(block.textContent), { [item]: { main: 'home.emd', folder: '' } }, `src=${item}: the page is the file home.emd, read at the site's top`);
      const opts = { pages: JSON.parse(block.textContent) };
      const { root: shown } = await withPage(serveFolder(join(site, 'live')), (el) => mountLiveShell(el, 'index.emd', opts));
      assert.equal(count(page(shown), 'Home lead.'), 1, `src=${item}, live: the page's words show once:\n${page(shown)}`);
      assert.ok(shown.innerHTML.includes(chain), `src=${item}, live: the loop is caught at its first return, as built:\n${page(shown)}`);
    }
    // A page given as `<item src=sub/page>` that is the file `sub/page.emd` reads its names from its own file's folder
    // (#1068; master-document.md §Path resolution, "A website's page reads from its own file's folder"): its x.emd is
    // sub/x.emd, not the site's, and a loop back to the page through /sub/page.emd is caught at its first return, live
    // as built.
    const sub = join(root, 'sub');
    writeTree(sub, {
      'index.emd': '<meta type=website>\n<title | S>\n</meta>\n\n<nav>\n<item src="sub/page" | Page>\n</nav>\n',
      'sub/page.emd': '<meta type=article>\n<title | P>\n</meta>\n\nPage lead.\n\n<include src=x.emd />\n',
      'x.emd': 'Top x words.\n',
      'sub/x.emd': 'Sub x words.\n\n<include src=/sub/page.emd />\n',
    });
    const subChain = 'include cycle: page.emd → x.emd → /sub/page.emd';
    const subBuilt = enscribe(sub, ['build', 'index.emd', '-o', join(sub, 'out')]);
    assert.equal(subBuilt.code, 0, subBuilt.said);
    const subMain = readFileSync(join(sub, 'out', 'index.html'), 'utf8').match(/<main[\s\S]*?<\/main>/)?.[0] ?? '';
    assert.ok(subMain.includes('Sub x words.') && !subMain.includes('Top x words.'), 'src=sub/page, built: the page reads the x.emd beside its file');
    assert.equal(count(subMain, 'Page lead.'), 1, 'src=sub/page, built: the page\'s words show once');
    assert.ok(subMain.includes(subChain), 'src=sub/page, built: the loop is caught at its first return');
    const subLive = enscribe(sub, ['build', 'index.emd', '--live', '--assets', 'cdn', '-o', join(sub, 'live')]);
    assert.equal(subLive.code, 0, subLive.said);
    const subBlock = new JSDOM(readFileSync(join(sub, 'live', 'index.html'), 'utf8')).window.document.getElementById('enscribe-pages');
    assert.deepEqual(JSON.parse(subBlock.textContent), { 'sub/page': { main: 'page.emd', folder: 'sub' } }, 'src=sub/page: the page is the file page.emd, read in sub');
    const { root: subShown } = await withPage(serveFolder(join(sub, 'live')), (el) => mountLiveShell(el, 'index.emd', { pages: JSON.parse(subBlock.textContent) }));
    assert.ok(page(subShown).includes('Sub x words.') && !page(subShown).includes('Top x words.'), `src=sub/page, live: the page reads the x.emd beside its file, as built:\n${page(subShown)}`);
    assert.equal(count(page(subShown), 'Page lead.'), 1, `src=sub/page, live: the page's words show once:\n${page(subShown)}`);
    assert.ok(subShown.innerHTML.includes(subChain), `src=sub/page, live: the loop is caught at its first return, as built:\n${page(subShown)}`);
  });

  // Reply 57: a name from `/` stays as written in the tree, and four places give it its meaning. These are the places
  // a name reached by another way than the one spelling: a link in its short form, a picture declared in `<data>` (the
  // page's own and an included file's), a box's own run, and a one-file copy of a website's page.
  kase('a name from / in a short link, a picture declared in <data>, a box and a one-file copy of a page (#625)', async () => {
    const root = mkdtempSync(join(tmpdir(), 'enscribe-travel-'));
    const HERON = [
      '<meta type=article slug=heron>', '<title | Heron>', '</meta>', '',
      'See <a /notes.txt | the notes>.', '',
      '<fig #fig:d src=@logo | Declared in data.>', '',
      '<include src=part.emd />', '',
      '<minipage #mp:box>', '<fig #fig:b src=/img/box.png | In a box.>', '', 'Box notes: <a /notes.txt | in the box>.', '',
      '<table #tab:b csv src=/data/t.csv caption="Read in a box." />', '</minipage>', '',
      '<data>', '<fig #logo src=/img/logo.png />', '</data>', '',
    ].join('\n');
    writeTree(root, {
      'site/index.emd': '<meta type=website>\n<title | S>\n</meta>\n\n<nav>\n<item src="home.emd" +homepage | Home>\n<item src="birds/heron" | Heron>\n</nav>\n',
      'site/home.emd': '<meta type=article>\n<title | H>\n</meta>\n\nHome words.\n',
      'site/birds/heron/index.emd': HERON,
      'site/birds/heron/part.emd': 'Part words.\n\n<fig #fig:m src=@mark | Declared in an included file.>\n\n<data>\n<fig #mark src=/img/mark.png />\n</data>\n',
      'site/img/logo.png': PNG, 'site/img/mark.png': PNG, 'site/img/box.png': PNG, 'site/notes.txt': 'Notes.\n', 'site/data/t.csv': CSV,
    });
    const site = join(root, 'site');
    const SITE = 'https://example.org/site/';
    const built = enscribe(site, ['build', 'index.emd', '-o', join(root, 'out'), '--site-url', SITE, '--one-file', 'heron']);
    assert.equal(built.code, 0, built.said);
    assert.doesNotMatch(built.said, /not found|outside|will 404/, `the website build finds every name from /:\n${built.said}`);
    // The page is built at birds/heron/, where its file stands, two folders below the top (#939): each name from / is
    // written from there.
    const heron = readFileSync(join(root, 'out', 'birds', 'heron', 'index.html'), 'utf8');
    const srcs = [...heron.matchAll(/<img [^>]*src="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(srcs.sort(), ['../../img/box.png', '../../img/logo.png', '../../img/mark.png'],
      `a picture declared in the page's <data>, in an included file's <data>, and one in a box are written from the page's place:\n${srcs.join('\n')}`);
    assert.equal(count(heron, 'href="../../notes.txt"'), 2, `a link in its short form, outside a box and in it, is written from the page's place:\n${heron.match(/<a [^>]*notes[^>]*>/g)}`);
    assert.match(heron, /<td>82<\/td>/, 'a box reads a table\'s data named from / from the site\'s folder');
    for (const f of ['img/logo.png', 'img/mark.png', 'img/box.png']) assert.ok(existsSync(join(root, 'out', f)), `the built site holds ${f} at its name from the top`);
    // The one-file copy of the page carries the pictures it shows, and leads to the site for what it links to.
    const copy = readFileSync(join(root, 'out', 'birds', 'heron', 'heron.html'), 'utf8');
    const { source, files } = readOneFilePage(copy);
    assert.deepEqual(Object.keys(files ?? {}).filter((n) => n.endsWith('.png')).sort(), ['/img/box.png', '/img/logo.png', '/img/mark.png'], 'the copy carries each picture by the name the page writes');
    const siteOf = JSON.parse(new JSDOM(copy).window.document.getElementById('enscribe-site').textContent);
    const drawn = await withPage(() => null, (el) => mountLiveDocument(el, source, { masterName: 'index.emd', files, site: siteOf }));
    assert.deepEqual(drawn.missed, [], 'the copy fetches nothing');
    const shownSrcs = [...drawn.root.querySelectorAll('img')].map((img) => img.getAttribute('src'));
    assert.equal(shownSrcs.length, 3, 'the copy shows three pictures');
    assert.ok(shownSrcs.every((s) => s.startsWith('data:image/png;base64,')), `each from the bytes it carries:\n${shownSrcs.map((s) => s.slice(0, 40)).join('\n')}`);
    assert.deepEqual([...drawn.root.querySelectorAll('a')].filter((a) => /notes/.test(a.getAttribute('href'))).map((a) => a.getAttribute('href')),
      [`${SITE}notes.txt`, `${SITE}notes.txt`], 'a link from / leads to the site\'s top, where the file is');
    // A one-file page of an article carries a picture named from / and shows it from its bytes.
    writeTree(root, { 'paper/a.emd': '<meta type=article>\n<title | A>\n</meta>\n\n<fig #fig:p src=/img/plot.png | From the top.>\n', 'paper/img/plot.png': PNG });
    const one = enscribe(join(root, 'paper'), ['build', 'a.emd', '--single-file', '--assets', 'cdn', '-o', 'a.html']);
    assert.equal(one.code, 0, one.said);
    const article = readOneFilePage(readFileSync(join(root, 'paper', 'a.html'), 'utf8'));
    assert.deepEqual(Object.keys(article.files ?? {}), ['/img/plot.png'], 'the one-file page carries the picture by its name');
    const shown = await withPage(() => null, (el) => mountLiveDocument(el, article.source, { masterName: 'a.emd', files: article.files }));
    assert.ok(shown.root.querySelector('img').getAttribute('src').startsWith('data:image/png;base64,'), 'and shows it from its bytes');
  });

  kase("a one-file copy of a page built from its own file, and of a home page kept in a folder, links each file it names where the published site holds it (#939, review)", async () => {
    const root = mkdtempSync(join(tmpdir(), 'enscribe-travel-'));
    const SITE = 'https://example.org/s/';
    writeTree(root, {
      'site/index.emd': '<meta type=website>\n<title | S>\n</meta>\n\n<nav>\n<item src="home" +homepage | Home>\n<item src="field/intro.emd" | Intro>\n</nav>\n',
      'site/home/index.emd': '<meta type=article>\n<title | Home>\n</meta>\n\nSee <a notes.pdf | the home notes>.\n',
      'site/home/notes.pdf': '%PDF-1.4\n',
      'site/field/intro.emd': '<meta type=article>\n<title | Intro>\n</meta>\n\nSee <a notes.txt | the notes>.\n',
      'site/field/notes.txt': 'notes\n',
    });
    const built = enscribe(join(root, 'site'), ['build', 'index.emd', '-o', join(root, 'out'), '--site-url', SITE, '--one-file', 'intro', '--one-file', 'home']);
    assert.equal(built.code, 0, built.said);
    // The link with these words in a copy, as the copy draws it.
    const linkIn = async (path, words) => {
      const html = readFileSync(join(root, 'out', path), 'utf8');
      const { source, files } = readOneFilePage(html);
      const site = JSON.parse(new JSDOM(html).window.document.getElementById('enscribe-site').textContent);
      const masterName = JSON.parse(html.match(/opts\.masterName = ("[^"]*");/)[1]);
      const drawn = await withPage(() => null, (el) => mountLiveDocument(el, source, { masterName, files, site }));
      return [...drawn.root.querySelectorAll('a')].find((a) => a.textContent.trim() === words)?.getAttribute('href');
    };
    assert.equal(await linkIn('field/intro.one-file.html', 'the notes'), `${SITE}field/notes.txt`, 'the copy of a page built from its own file');
    assert.equal(await linkIn('home.html', 'the home notes'), `${SITE}home/notes.pdf`, 'the copy of the home page kept in a folder');
  });

  kase('a name that addresses no file on this computer is not found; a link to the folder itself is a folder (#625)', async () => {
    const root = mkdtempSync(join(tmpdir(), 'enscribe-travel-'));
    writeTree(root, {
      'doc/a.emd': '<meta type=article>\n<title | A>\n</meta>\n\n<include src="a%00b.emd" />\n\n<include src="a%2Fb.emd" />\n\nSee <a href="./" | the folder>.\n',
      'doc/a/b.emd': 'Under words.\n',
      'site/index.emd': '<meta type=website>\n<title | S>\n</meta>\n\n<nav>\n<item src="home.emd" | Home>\n</nav>\n',
      'site/home.emd': '<meta type=article>\n<title | H>\n</meta>\n\nWords.\n\n<include src="https://example.invalid/x.emd" />\n',
    });
    const render = enscribe(join(root, 'doc'), ['render', 'a.emd', '--fragment', '--no-embed']);
    assert.equal(render.code, 0, render.said);
    for (const name of ['a%00b.emd', 'a%2Fb.emd']) assert.ok(render.said.includes(`could not load <include src=${name}>: file not found`), `${name} is not found, in those words:\n${render.said}`);
    assert.ok(!render.said.includes('Under words.'), 'an escaped / is no folder');
    const live = enscribe(join(root, 'doc'), ['build', 'a.emd', '--live', '--assets', 'cdn', '-o', join(root, 'live')]);
    assert.equal(live.code, 0, live.said);
    assert.match(live.said, /links to \.\/, a folder: the live folder does not copy it/, `a link to the folder itself is said as a folder:\n${live.said}`);
    // A live website leaves a page's include by URL to the live page, which fetches it, as an article's live folder does.
    const site = enscribe(join(root, 'site'), ['build', 'index.emd', '--live', '--assets', 'cdn', '-o', join(root, 'site-live')]);
    assert.equal(site.code, 0, site.said);
    assert.doesNotMatch(site.said, /example\.invalid/, `the live website says nothing of the URL:\n${site.said}`);
  });

  kase('a website\'s page reads and shows files by their web addresses (#625)', async () => {
    const root = mkdtempSync(join(tmpdir(), 'enscribe-travel-'));
    writeTree(root, {
      'site/index.emd': '<meta type=website>\n<title | S>\n</meta>\n\n<config +editable />\n\n<nav>\n<item src="home.emd" | Home>\n<item src="birds" | Birds>\n</nav>\n',
      'site/home.emd': '<meta type=article>\n<title | H>\n</meta>\n\n<include src="inc.emd?v=2" />\n\n<fig #fig:s src="my%20pic.png" | Spaced.>\n',
      'site/inc.emd': 'Included words.\n', 'site/my pic.png': PNG,
      'site/birds/index.emd': '<meta type=article>\n<title | B>\n</meta>\n\n<section src="my%20file.emd" | Part>\n\n<fig #fig:h src="my%20heron.png" | Heron.>\n',
      'site/birds/my file.emd': 'Spaced words.\n', 'site/birds/my heron.png': PNG,
    });
    const site = join(root, 'site');
    const built = enscribe(site, ['build', 'index.emd', '-o', join(root, 'out')]);
    assert.equal(built.code, 0, built.said);
    assert.doesNotMatch(built.said, /not found|will 404/, `the website build finds every file:\n${built.said}`);
    assert.ok(existsSync(join(root, 'out', 'my pic.png')), 'the site holds the home page\'s picture at the name a browser asks for');
    assert.ok(existsSync(join(root, 'out', 'birds', 'my heron.png')), 'and the bird page\'s, beside that page');
    assert.ok(readFileSync(join(root, 'out', 'index.html'), 'utf8').includes('Included words.'), 'the home page holds the included words');
    assert.ok(readFileSync(join(root, 'out', 'birds', 'index.html'), 'utf8').includes('Spaced words.'), 'the bird page holds the section\'s words');
    const edited = JSON.parse(readFileSync(join(root, 'out', 'birds', 'enscribe-source.json'), 'utf8'));
    assert.equal(edited.files['my%20file.emd'], 'Spaced words.\n', `the page's editor is given the section's file:\n${JSON.stringify(edited).slice(0, 400)}`);
    const live = enscribe(site, ['build', 'index.emd', '--live', '--assets', 'cdn', '-o', join(root, 'live')]);
    assert.equal(live.code, 0, live.said);
    assert.doesNotMatch(live.said, /not found|outside/, `the live website finds every file:\n${live.said}`);
    // Each file at its own path (#1069): the home page's included file and its picture beside it, at the site's top.
    for (const f of ['inc.emd', 'birds/my file.emd']) assert.ok(existsSync(join(root, 'live', f)), `the live website holds ${f}`);
    // A page written as one file beside the main file has the picture it shows beside it in the live site (#1022).
    assert.ok(existsSync(join(root, 'live', 'my pic.png')), 'the live website holds home.emd\'s picture where its page asks for it');
  });

  for (const [name, fn] of cases) {
    try { await fn(); passed++; console.log(`PASS: #626 — ${name}`); } catch (err) { failures.push(`${name}: ${(err && err.message ? err.message : String(err)).split('\n')[0]}`); }
  }
  console.log(`files-travel (#626): ${passed}/${cases.length} passed`);
  if (failures.length) throw new Error(`files-travel (#626): ${failures.length} failed:\n  ${failures.join('\n  ')}`);
}
