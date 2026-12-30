// #633 — a live folder holds every file its live page reads (master-document.md §"The files assembly
// reads"): the folder's copy list and the live page's reads both come from assembly, so the page asks
// the folder for nothing it lacks — apart from a file the document names that is not there.
//
// Each case builds a live folder with the command line's builder, then mounts it with the real browser
// entry in jsdom, each file served by its full path under the folder (never by its last segment), and
// lists what the page asked for and did not get.
//
// Covers:
//   - a book whose chapter file includes a file beside it and names a section file; a chapter whose
//     file is not there (the one miss, flagged on the page)
//   - a website whose page is given by a bare name and includes a file that leads back to the page:
//     the live build tells the live page the page's file (the shell's `enscribe-pages`, #1060), so both
//     catch the loop at its first return, and the folder holds every file the page reads
//   - #1068, #969: a website's page named in a folder without its ending (`<item src="sub/page">`) reads the names it
//     writes from its own file's folder, built and live: its included file and its picture beside it, and a book's
//     chapter beside the book's main file; a file of the same name at the site's top is not read
//   - #1069: a website's live folder holds each file at its own path: a page that includes another page's file from `/`
//     builds and reads it; a page's file and a page's folder of one name (`home.emd`, `home/`) stand apart; a picture
//     beside a page in a folder stands beside it and the live page shows it there

import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';
import { buildLiveFolder } from '../src/build-live.js';
import { buildStaticWebsite } from '../src/static-website.js';
import { mountLiveShell } from '../../enscribe/src/interpreter/browser.js';

const BASE = 'https://example.com/live/';

function writeTree(dir, files) {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
}

// Mount the live folder `out` at BASE (and `query`, a website's page), with what its shell gives the mount (a website's page
// files, #1060); return every path under BASE the page asked for and did not get.
async function mountFolder(out, masterName, query = '') {
  const pages = new JSDOM(readFileSync(join(out, 'index.html'), 'utf8')).window.document.getElementById('enscribe-pages');
  const opts = pages ? { pages: JSON.parse(pages.textContent) } : {};
  const vc = new VirtualConsole();
  vc.on('jsdomError', (err) => { if (!/Not implemented/.test(err && err.message)) throw err; });
  const dom = new JSDOM('<!DOCTYPE html><html><body><div id="enscribe-book-root"></div></body></html>', { url: BASE + query, virtualConsole: vc });
  const orig = { window: global.window, document: global.document, location: global.location, history: global.history, fetch: global.fetch, warn: console.warn };
  global.window = dom.window;
  global.document = dom.window.document;
  Object.defineProperty(global, 'location', { value: dom.window.location, configurable: true, writable: true });
  Object.defineProperty(global, 'history', { value: dom.window.history, configurable: true, writable: true });
  const missed = [];
  global.fetch = async (url) => {
    const u = new URL(String(url), dom.window.location.href);
    const rel = u.href.startsWith(BASE) ? decodeURIComponent(u.href.slice(BASE.length).replace(/[?#].*$/, '')) : null;
    const p = rel != null ? join(out, rel) : null;
    if (p && p.startsWith(out) && existsSync(p) && statSync(p).isFile()) {
      return { ok: true, status: 200, statusText: 'OK', headers: new Headers(), text: async () => readFileSync(p, 'utf8') };
    }
    missed.push(rel ?? u.href);
    return { ok: false, status: 404, statusText: 'Not Found', text: async () => '' };
  };
  console.warn = () => {};
  try {
    await mountLiveShell('#enscribe-book-root', masterName, opts);
    await new Promise((r) => setTimeout(r, 30));
    return { missed, html: document.getElementById('enscribe-book-root').innerHTML };
  } finally {
    global.window = orig.window;
    global.document = orig.document;
    Object.defineProperty(global, 'location', { value: orig.location, configurable: true, writable: true });
    Object.defineProperty(global, 'history', { value: orig.history, configurable: true, writable: true });
    global.fetch = orig.fetch;
    console.warn = orig.warn;
  }
}

export async function run_tests() {
  let passed = 0;
  const quiet = console.warn;

  // ── a book with nested files and a chapter whose file is not there ──────────────
  {
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-live-reads-'));
    writeTree(dir, {
      'book.emd': '<meta type=book>\n<title | B>\n</meta>\n\n<chapter src=ch/a.emd | A>\n<chapter src=gone.emd | Gone>\n<chapter src=b.emd | B>\n',
      'ch/a.emd': 'Chapter A.\n\n<include src=parts/x.emd />\n\n<section src=s.emd | S>\n',
      'ch/parts/x.emd': 'X words.\n',
      'ch/s.emd': 'Section words.\n',
      'b.emd': 'Chapter B.\n',
    });
    const out = join(dir, 'live');
    console.warn = () => {};
    try { buildLiveFolder({ master: join(dir, 'book.emd'), outDir: out, delivery: 'cdn' }); } finally { console.warn = quiet; }
    const { missed } = await mountFolder(out, 'book.emd');
    assert.deepEqual(missed, ['gone.emd'], 'the live page asks the folder for nothing it lacks, apart from the missing chapter');
    console.log('PASS: #633 — a book\'s live folder holds every file its live page reads, at every depth');
    passed++;
  }

  // ── a website page given by a bare name, whose included file leads back to the page ──
  {
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-live-reads-'));
    writeTree(dir, {
      'site.emd': '<meta type=website title="S" />\n\n<nav>\n<item src=about | About>\n</nav>\n',
      'about.emd': '<meta title="About" />\n\nAbout words.\n\n<include src=part.emd />\n',
      'part.emd': 'Part words.\n\n<include src=about.emd />\n',
    });
    const out = join(dir, 'live');
    console.warn = () => {};
    try { buildLiveFolder({ master: join(dir, 'site.emd'), outDir: out, delivery: 'cdn' }); } finally { console.warn = quiet; }
    const { missed, html } = await mountFolder(out, 'site.emd');
    assert.deepEqual(missed.filter((m) => !/favicon/.test(m)), [], 'the live page asks the folder for nothing it lacks');
    assert.ok(html.includes('include cycle: about.emd → part.emd → about.emd'), 'and catches the loop back to the page at its first return');
    console.log('PASS: #633 — a website\'s live folder holds every file its live page reads, a loop back to a bare-name page included');
    passed++;
  }

  // ── #1068, #969: a page named in a folder without its ending reads from its own folder ──
  {
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-live-reads-'));
    writeTree(dir, {
      'index.emd': '<meta type=website>\n<title | S>\n</meta>\n\n<nav>\n<item src="home" +homepage | Home>\n<item src="sub/page" | Page>\n<item src="a-book/master" | A book>\n</nav>\n',
      'home.emd': 'Home words.\n',
      'sub/page.emd': 'Sub page lead.\n\n<include src=part.emd />\n\nA picture: <fig src=pic.png />.\n',
      'sub/part.emd': 'Words beside the page.\n',
      'sub/pic.png': 'not a real picture',
      'part.emd': 'Words at the top.\n',
      'a-book/master.emd': '<meta type=book>\n<title | A book>\n</meta>\n\n<chapter src=ch1.emd />\n',
      'a-book/ch1.emd': '<meta title="One" />\n\nChapter one words.\n',
    });
    // Built.
    const { pages, warnings } = buildStaticWebsite({ masterSource: readFileSync(join(dir, 'index.emd'), 'utf8'), masterDir: dir, defaultCss: '' });
    const page = pages.get('sub/page.html') ?? '';   // it stands where its file stands (#939)
    assert.ok(page.includes('Words beside the page.'), `#1068: the built page reads the file beside its own file (warnings: ${warnings.join(' | ')})`);
    assert.ok(!page.includes('Words at the top.'), '#1068: … not the one at the site\'s top');
    const book = [...pages].filter(([name]) => name.startsWith('a-book/')).map(([, html]) => html).join('');
    assert.ok(book.includes('Chapter one words.'), `#969: the built book reads its chapter beside its main file (warnings: ${warnings.join(' | ')})`);
    assert.deepEqual(warnings.filter((w) => /could not load|not found/.test(w)), [], 'the built site finds every file its pages name');
    // Live.
    const out = join(dir, 'live');
    console.warn = () => {};
    try { buildLiveFolder({ master: join(dir, 'index.emd'), outDir: out, delivery: 'cdn' }); } finally { console.warn = quiet; }
    const live = await mountFolder(out, 'index.emd', '?page=page');
    assert.ok(live.html.includes('Words beside the page.'), '#1068: the live page reads the file beside its own file');
    assert.ok(!live.html.includes('Words at the top.'), '#1068: … not the one at the site\'s top, live');
    assert.deepEqual(live.missed.filter((m) => !/favicon/.test(m)), [], 'the live page asks the folder for nothing it lacks');
    const liveBook = await mountFolder(out, 'index.emd', '?page=a-book&chapter=one');   // the chapter's own address
    assert.ok(liveBook.html.includes('Chapter one words.'), '#969: the live book reads its chapter beside its main file');
    assert.deepEqual(liveBook.missed.filter((m) => !/favicon/.test(m)), [], 'the live book asks the folder for nothing it lacks');
    console.log('PASS: #1068, #969 — a page named in a folder without its ending reads from its own file\'s folder, built and live');
    passed++;
  }

  // ── #1069: a live copy holds each file at its own path ──
  {
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-live-reads-'));
    writeTree(dir, {
      'index.emd': '<meta type=website>\n<title | S>\n</meta>\n\n<nav>\n<item src="home.emd" +homepage | Home>\n<item src="about.emd" | About>\n<item src="home" | Home folder>\n<item src="sub/page" | Page>\n</nav>\n',
      'home.emd': 'Home words.\n',
      'about.emd': 'About words.\n\n<include src=/home.emd />\n',
      'home/index.emd': '<meta title="Home folder" />\n\nWords of the folder home.\n',
      'sub/page.emd': '<meta title="Page" />\n\nA picture: <fig src=pic.png />.\n',
      'sub/pic.png': 'not a real picture',
    });
    const out = join(dir, 'live');
    console.warn = () => {};
    try { buildLiveFolder({ master: join(dir, 'index.emd'), outDir: out, delivery: 'cdn' }); } finally { console.warn = quiet; }
    for (const file of ['home.emd', 'about.emd', 'home/index.emd', 'sub/page.emd', 'sub/pic.png']) {
      assert.ok(existsSync(join(out, file)) && statSync(join(out, file)).isFile(), `the live folder holds ${file} at its own path`);
    }
    const about = await mountFolder(out, 'index.emd', '?page=about');
    assert.ok(about.html.includes('About words.') && about.html.includes('Home words.'), 'a page that includes another page\'s file from / reads it');
    assert.deepEqual(about.missed.filter((m) => !/favicon/.test(m)), [], 'the live page asks the folder for nothing it lacks');
    const folder = await mountFolder(out, 'index.emd', '?page=home-folder');
    assert.ok(folder.html.includes('Words of the folder home.') && !folder.html.includes('Home words.'), 'the page home/ and the page home.emd stand apart');
    const sub = await mountFolder(out, 'index.emd', '?page=page');
    assert.ok(sub.html.includes('src="sub/pic.png"'), `the live page shows the picture beside its file where the folder holds it:\n${sub.html.match(/<img[^>]*>/)?.[0]}`);
    assert.deepEqual(sub.missed.filter((m) => !/favicon/.test(m)), [], 'the live page asks the folder for nothing it lacks');
    console.log('PASS: #1069 — a website\'s live folder holds each file at its own path, and the live page reads it there');
    passed++;
  }

  console.log(`live-folder-reads (#633): ${passed}/4 passed`);
}
