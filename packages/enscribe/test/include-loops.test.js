// #630 — include loops: one spelling of a path, and the master's own name at the head of the
// include chain on every surface (master-document.md §Path resolution "One spelling", §Recursion
// and cycles).
//
// Covers:
//   - the one spelling: `.` and empty segments dropped, `..` resolved against what precedes it, a
//     leading `..` / a leading `/` / a URL kept; the master's own entries spelled the same way
//   - three spellings of one file read under one name
//   - a file that includes itself, the master writing `./part.emd`: its text once, then the box
//   - a loop through the master is caught at its first return on every live surface, as on the
//     command line: renderMasterAsync, the live shell (book and article), the book editor's
//     preview, the article editor's preview, a live website's book page, and the single file
//   - #1060: a loop through another name of the master (a name from `/`, a `?…` tail) is caught at its
//     first return on every live surface, after an edit too; and two different files are never taken
//     for one (a web address keeps its `?…`)
//
// Every live case runs the real browser entry in jsdom, with each file served by its full URL
// path (never by its last segment), so a wrongly composed folder 404s.

import assert from 'node:assert/strict';
import { JSDOM, VirtualConsole } from 'jsdom';
import { buildEnscribePipeline, composeRel } from '../src/interpreter/index.js';
import { relative } from 'node:path';
import { pageAddressOf, pathFromTheTop, namesAFile, partNotRead } from '../src/core/paths.js';
import { fileAt, nameFromTheFolder } from '../src/interpreter/lib/file-at.js';
import { writePageAddresses } from '../src/interpreter/lib/page-addresses.js';
import { assembleMasterDocument } from '../src/master-document/assemble.js';
import { renderMasterAsync, mountLiveShell, mountLiveBook, mountLiveArticle } from '../src/interpreter/browser.js';
import { emitSingleFileShell } from '../src/shell/emit-shell.js';

const BASE = 'https://example.com/w/';

// The command line's shape: files in a map, read by their composed name, the chain seeded with
// the master's own name (render-document.js passes `basename(path)`).
function assembleCli(files, masterName, reads = [], warnings = []) {
  const proc = buildEnscribePipeline({});
  const tree = assembleMasterDocument({
    source: files[masterName],
    readFile: (p) => { reads.push(p); if (!(p in files)) throw new Error(`no such file: ${p}`); return files[p]; },
    resolve: (rel) => rel,
    parse: (s) => proc.parse(s),
    warn: (m) => warnings.push(m),
    selfSrc: masterName,
  });
  const file = { data: {} };
  return String(proc.stringify(proc.runSync(tree, file), file));
}

// A jsdom page at `${BASE}${query}`; fetch serves `files` by the URL's full path under BASE, and `web` by the whole
// web address, its `?…` included.
function installDom(files, query = '', web = {}) {
  const vc = new VirtualConsole();
  vc.on('jsdomError', (err) => { if (!/Not implemented/.test(err && err.message)) throw err; });
  const dom = new JSDOM('<!DOCTYPE html><html><body><div id="root"></div></body></html>', { url: BASE + query, virtualConsole: vc });
  const orig = { window: global.window, document: global.document, location: global.location, history: global.history, fetch: global.fetch, warn: console.warn };
  global.window = dom.window;
  global.document = dom.window.document;
  Object.defineProperty(global, 'location', { value: dom.window.location, configurable: true, writable: true });
  Object.defineProperty(global, 'history', { value: dom.window.history, configurable: true, writable: true });
  const fetched = [];
  global.fetch = async (url) => {
    const u = new URL(String(url), dom.window.location.href);
    const key = u.href.startsWith(BASE) ? decodeURIComponent(u.href.slice(BASE.length).replace(/[?#].*$/, '')) : null;
    fetched.push(key ?? u.href);
    if (Object.prototype.hasOwnProperty.call(web, u.href)) {
      return { ok: true, status: 200, statusText: 'OK', text: async () => web[u.href] };
    }
    if (key != null && Object.prototype.hasOwnProperty.call(files, key)) {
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
  return { dom, fetched, restore };
}

const tick = (ms = 10) => new Promise((r) => setTimeout(r, ms));
function fakeEditor() {
  const state = { value: null, onChange: null };
  return { state, editor: { mount(el, { value, onChange }) { state.value = value; state.onChange = onChange; return { destroy() {} }; } } };
}

// A book whose chapter file includes the master itself.
const LOOP_BOOK = {
  'book.emd': '<meta type=book>\n<title | B>\n</meta>\n\nBook lead.\n\n<chapter src=ch/one.emd />\n',
  'ch/one.emd': '<meta>\n<title | One>\n</meta>\n\nOne words.\n\n<include src=../book.emd />\n\nAfter.\n',
};
const BOOK_CHAIN = /include cycle: book\.emd → ch\/one\.emd → book\.emd/;

// The chapter's own body: what lies after its heading, up to the end of the book-part.
const chapterBody = (html) => {
  const at = html.indexOf('One words.');
  return at < 0 ? '' : html.slice(at);
};

export async function run() {
  let passed = 0;

  // ── the one spelling ────────────────────────────────────────────────────────────
  {
    const cases = [
      // [including file, written path, one spelling]
      ['', 'part.emd', 'part.emd'],
      ['', './part.emd', 'part.emd'],
      ['', 'a/./b//c.emd', 'a/b/c.emd'],
      ['', 'x/../part.emd', 'part.emd'],
      ['', '../outside.emd', '../outside.emd'],
      ['ch/one.emd', 'sub.emd', 'ch/sub.emd'],
      ['ch/one.emd', './sub.emd', 'ch/sub.emd'],
      ['ch/one.emd', '../book.emd', 'book.emd'],
      ['ch/one.emd', '../../outside.emd', '../outside.emd'],
      ['ch/deep/two.emd', '../../x/../y.emd', 'y.emd'],
      ['ch/one.emd', 'https://example.org/a/../b.emd', 'https://example.org/a/../b.emd'],
      ['ch/one.emd', '//cdn.example.org/a.png', '//cdn.example.org/a.png'],
      // beneath a file that was itself named by a URL: the plain join, not respelled
      ['https://example.org/d/a.emd', 'b.emd', 'https://example.org/d/b.emd'],
      // a name from `/` names a file from the project's top, and is kept as written, in whatever file it stands (#625;
      // master-document.md, "A name from `/`"): its meaning is given where it is read, fetched, placed or written
      ['', '/abs.emd', '/abs.emd'],
      ['ch/deep/two.emd', '/img/x.png', '/img/x.png'],
      ['ch/one.emd', '/home/me/zotero.bib', '/home/me/zotero.bib'],
      ['', '/a/../b.emd', '/a/../b.emd'],
      ['ch/one.emd', '/', '/'],
      // a name written in a file named from `/` is spelled from that file's folder and keeps its `/`; so is one in the
      // file a command was given, a path of this computer (core/message-file.js joins a message's file to it)
      ['/book/main.emd', 'parts/ch2.emd', '/book/parts/ch2.emd'],
      ['/book/parts/ch2.emd', '../x.emd', '/book/x.emd'],
      ['/a.emd', '../x.emd', '/../x.emd'],
      ['/srv/book/book.emd', 'parts/ch2.emd', '/srv/book/parts/ch2.emd'],
    ];
    for (const [base, written, want] of cases) {
      assert.equal(composeRel(base, written), want, `composeRel(${JSON.stringify(base)}, ${JSON.stringify(written)})`);
    }
    console.log('PASS: #630 #625 — one spelling: `.` and empty segments dropped, `..` resolved; leading `..`, URLs and a name from `/` kept');
    passed++;
  }

  // ── the page's address of a name: the fourth place (#625; master-document.md, "A name from `/`") ──────────
  {
    const CARRIED = { '/img/c.png': { mime: 'image/png', b64: 'AAA' }, 'pic.png': { mime: 'image/png', b64: 'BBB' } };
    const cases = [
      // [name, the page's place, address]
      ['/img/x.png', {}, 'img/x.png'],
      ['/img/x.png', { top: '../' }, '../img/x.png'],
      ['/img/x.png', { top: '../../', here: '' }, '../../img/x.png'],
      ['/', {}, './'],
      ['/', { top: '../' }, '../'],
      ['/#x', {}, './#x'],
      ['/notes.txt?v=2', { top: '../' }, '../notes.txt?v=2'],
      ['/../zotero.bib', {}, '../zotero.bib'],
      ['pic.png', {}, 'pic.png'],
      ['./pic.png', { top: '../' }, './pic.png'],
      ['pic.png', { here: 'birds/heron' }, 'birds/heron/pic.png'],
      ['/img/x.png', { here: 'birds/heron' }, 'img/x.png'],
      ['pic.png', { here: 'https://example.org/site/heron/', top: 'https://example.org/site/' }, 'https://example.org/site/heron/pic.png'],
      ['/img/x.png', { here: 'https://example.org/site/heron/', top: 'https://example.org/site/' }, 'https://example.org/site/img/x.png'],
      ['/img/c.png', { carried: CARRIED, top: '../' }, 'data:image/png;base64,AAA'],
      ['pic.png?v=1', { carried: CARRIED }, 'data:image/png;base64,BBB'],
      // a value that names no file is written as it stands
      ['https://example.org/a.png', { top: '../' }, 'https://example.org/a.png'],
      ['//cdn.example.org/a.png', { top: '../' }, '//cdn.example.org/a.png'],
      ['#sec:a', { here: 'birds' }, '#sec:a'],
      ['?page=guide', { here: 'birds' }, '?page=guide'],
      ['data:image/png;base64,CCC', { top: '../' }, 'data:image/png;base64,CCC'],
      ['', { top: '../' }, ''],
    ];
    for (const [name, place, want] of cases) {
      assert.equal(pageAddressOf(name, place), want,
        `pageAddressOf(${JSON.stringify(name)}, ${JSON.stringify(place)})`);
    }
    console.log('PASS: #625 — the page writes a name from `/` from its place to the top, any other name from its place to the name\'s folder, a carried file as its bytes');
    passed++;
  }

  // ── the page writer over HTML written as text: a drawing, a table written in HTML (#625, #352) ──────────
  {
    const page = (value) => ({ type: 'root', children: [{ type: 'raw', value }] });
    const cases = [
      // [HTML written as text, the page's place, as the page is written]
      ['<image\n  href=\'heron.png\' width="10"/>', { here: 'birds' }, '<image\n  href="birds/heron.png" width="10"/>'],
      ['<image HREF="/img/a.png"/>', { top: '../' }, '<image HREF="../img/a.png"/>'],
      ['<img src=pic.png alt="a src=\'no.png\'">', { here: 'b' }, '<img src="b/pic.png" alt="a src=\'no.png\'">'],
      ['<IMG SRC="/x.png">', {}, '<IMG SRC="x.png">'],
      ['<a href="#x">x</a> <a href="?page=p">p</a> <a href="https://e.org/a">a</a>', { here: 'b', top: '../' }, '<a href="#x">x</a> <a href="?page=p">p</a> <a href="https://e.org/a">a</a>'],
      ['<pre><img src="/x.png"></pre><code>src="/y.png"</code>', { top: '../' }, '<pre><img src="/x.png"></pre><code>src="/y.png"</code>'],
    ];
    for (const [html, place, want] of cases) {
      const tree = page(html);
      writePageAddresses(tree, place);
      assert.equal(tree.children[0].value, want, `writePageAddresses(${JSON.stringify(html)}, ${JSON.stringify(place)})`);
    }
    const listed = writePageAddresses(page('<image\n href=\'a.png\'/><img SRC=/b.png><a HREF="c.pdf">c</a>'));
    assert.deepEqual([listed.shown, listed.linked], [['/b.png'], ['a.png', 'c.pdf']], 'each name is listed, however its attribute is written');
    console.log('PASS: #625 — the page writer reads each attribute of HTML written as text as HTML spells it: any space before it, either quote or none, any case');
    passed++;
  }

  // ── reading a file on this computer: the first place (#625) ──────────────────────────────────────────────
  {
    const project = '/srv/site';
    const cases = [
      // [the folder a name is read in, name, the file]
      ['/srv/site/birds/heron', 'pic.png', '/srv/site/birds/heron/pic.png'],
      ['/srv/site/birds/heron', '/img/logo.png', '/srv/site/img/logo.png'],
      ['/srv/site/birds/heron', '/', '/srv/site/'],
      ['/srv/site/birds/heron', '/../zotero.bib', '/srv/zotero.bib'],
      ['/srv/site/birds/heron', '/home/me/zotero.bib', '/srv/site/home/me/zotero.bib'],
      ['/srv/site/birds/heron', '/my%20a.png?v=2#x', '/srv/site/my a.png'],
    ];
    for (const [folder, name, want] of cases) {
      assert.equal(fileAt(folder, name, project), want, `fileAt(${JSON.stringify(folder)}, ${JSON.stringify(name)}, ${JSON.stringify(project)})`);
    }
    console.log('PASS: #625 — a name from `/` is read in the project\'s folder, any other in its own');
    passed++;
  }

  // ── a name written in a folder, spelled from the project's top (reply 39-125: a name given on the command line is
  //    written in the folder the command runs in): fileAt reads the same file from both spellings ────────────────────
  {
    const project = '/srv/site';
    const cases = [
      // [the folder it is written in, name, the name from the top]
      ['/srv/site', 'styles/house.csl', '/styles/house.csl'],
      ['/srv/site/birds', '../styles/house.csl', '/styles/house.csl'],
      ['/srv', 'site/styles/house.csl', '/styles/house.csl'],
      ['/srv/shared', 'house.csl', '/../shared/house.csl'],
      ['/srv/site', 'my%20style.csl?v=2', '/my%20style.csl?v=2'],
      ['/srv/site', '/styles/house.csl', '/styles/house.csl'],
      ['/srv/site', 'https://example.org/house.csl', 'https://example.org/house.csl'],
    ];
    for (const [folder, name, want] of cases) {
      const got = nameFromTheFolder(folder, name, project);
      assert.equal(got, want, `nameFromTheFolder(${JSON.stringify(folder)}, ${JSON.stringify(name)}, ${JSON.stringify(project)})`);
      if (!/^https:/.test(name)) assert.equal(fileAt(project, got, project), fileAt(folder, name, project), `${name}: the same file from both spellings`);
    }
    console.log('PASS: reply 39-125 — a name written in a folder is spelled from the project\'s top, and names the same file');
    passed++;
  }

  // ── the path a name gives from the project's top, to compare two names (#1060): it reads a name as the first place
  //    does, so two names give one path exactly when the first place reads one file from both, and a name it reads no
  //    file from has a key that no path gives ─────────────────────────────────────────────────────────────────────
  {
    const project = '/srv/site';
    const names = [
      'x.emd', './x.emd', 'a/../x.emd', '../x.emd', '../../x.emd', '/x.emd', '/../x.emd', '/a/b.emd', '/',
      'x.emd?v=2', 'x.emd#k', 'my%20a.emd', 'my a.emd', 'not%65s.emd', 'nots.emd', '%E2%82%AC.emd', '€.emd',
      'fig%3Adata.emd', 'C%3A/x.emd', '/fig%3Adata.emd', 'a\\b.emd', 'a/b.emd', 'tab\tname.emd', 'tabname.emd',
      'a%2Fb.emd', 'x%C3.emd', '100%.emd', 'a%00.emd', '%2e%2e/x.emd',
      // A scheme with no `//` is no web address (web-address.js) and no file: the first place reads none.
      'fig:data.emd', 'mailto:me@example.org',
    ];
    let compared = 0;
    for (const here of ['', 'birds/heron']) {
      for (const name of names) {
        const key = pathFromTheTop(name, here);
        const at = fileAt(here ? `${project}/${here}` : project, name, project);
        // A name that names no file is the part's own answer (partNotRead, #1072): the assembler reads none, so it is not
        // compared either, though the first place reads `/` as the folder itself.
        if (at === null || partNotRead(name) !== null) {
          assert.ok(key.startsWith('\0'), `pathFromTheTop(${JSON.stringify(name)}, ${JSON.stringify(here)}): the first place reads no file, so the key is one no path gives (${JSON.stringify(key)})`);
        } else {
          assert.equal(key, relative(project, at), `pathFromTheTop(${JSON.stringify(name)}, ${JSON.stringify(here)}) is the path the first place reads`);
          compared++;
        }
      }
    }
    assert.ok(compared > 40, 'most names are read as files');
    assert.equal(pathFromTheTop('https://data.example.org/get?f=a.emd', ''), 'https://data.example.org/get?f=a.emd', 'a web address stays as written, its `?…` included');
    assert.ok(!namesAFile('https://data.example.org/get?f=a.emd'));
    // One "names no file" answer (#1072): a name with `@` is a part's file, and a spelling of nothing is none.
    assert.equal(pathFromTheTop('@intro.emd', ''), '@intro.emd', 'a name that begins with @ is a file of the project');
    assert.ok(pathFromTheTop('./#x', '').startsWith('\0') && pathFromTheTop('a/../?q', '').startsWith('\0'), 'a spelling of nothing has a key no path gives');
    console.log('PASS: #1060 — the path a name gives from the project\'s top is the path the first place reads; a name it reads no file from has a key no path gives');
    passed++;
  }

  // ── three spellings of one file, read under one name ───────────────────────────
  {
    const reads = [];
    const html = assembleCli({
      'master.emd': '<meta type=article>\n<title | T>\n</meta>\n\n<include src=./a.emd />\n\n<include src=a.emd />\n\n<include src=x/../a.emd />\n',
      'a.emd': 'A words.\n',
    }, 'master.emd', reads);
    assert.deepEqual(reads, ['a.emd', 'a.emd', 'a.emd'], 'every spelling reads the one name');
    assert.equal((html.match(/A words\./g) || []).length, 3, 'three sites, three splices (not a loop)');
    console.log('PASS: #630 — `./a.emd`, `a.emd` and `x/../a.emd` in the master are one file');
    passed++;
  }

  // ── a self-including file, the master writing `./part.emd` ─────────────────────
  {
    const warnings = [];
    const html = assembleCli({
      'master.emd': '<meta type=article>\n<title | T>\n</meta>\n\nBefore.\n\n<include src=./part.emd />\n\nAfter.\n',
      'part.emd': 'Part words.\n\n<include src=./part.emd />\n',
    }, 'master.emd', [], warnings);
    assert.equal((html.match(/Part words\./g) || []).length, 1, 'the self-including file is pasted once');
    assert.match(html, /include cycle: part\.emd → part\.emd/, 'then the loop box names the file');
    assert.ok(html.indexOf('Before.') < html.indexOf('Part words.') && html.indexOf('Part words.') < html.indexOf('After.'), 'the rest renders in order');
    assert.equal(warnings.filter((w) => w.includes('cycle')).length, 1, 'one cycle warning');
    console.log('PASS: #630 — a file that includes itself (written `./part.emd`) is pasted once, then flagged');
    passed++;
  }

  // ── a loop through the master: the command line ─────────────────────────────────
  {
    const html = assembleCli(LOOP_BOOK, 'book.emd');
    assert.match(html, BOOK_CHAIN, 'the command line catches the loop at its first return to the master');
    assert.ok(!chapterBody(html).includes('Book lead.'), 'the master is not pasted into its own chapter');
    console.log('PASS: #630 — a loop through the master, command line: caught at the first return');
    passed++;
  }

  // ── … the live page (renderMasterAsync, given the master's name) ────────────────
  {
    const { restore } = installDom(LOOP_BOOK);
    try {
      const html = await renderMasterAsync(LOOP_BOOK['book.emd'], { masterName: 'book.emd' });
      assert.match(html, BOOK_CHAIN, 'renderMasterAsync names the same loop as the command line');
      assert.ok(!chapterBody(html).includes('Book lead.'), 'live: the master is not pasted into its own chapter');
    } finally { restore(); }
    console.log('PASS: #630 — a loop through the master, live page: caught at the same step as the command line');
    passed++;
  }

  // ── … the live shell (it passes the name it fetched), read mode ─────────────────
  {
    const { restore } = installDom(LOOP_BOOK, '?chapter=one');
    try {
      const root = await mountLiveShell('#root', 'book.emd', {});
      await tick();
      const html = root.innerHTML;
      assert.match(html, BOOK_CHAIN, 'the live shell seeds the chain with the master it fetched');
      assert.ok(!chapterBody(html).includes('Book lead.'), 'live shell: the master is not pasted into its own chapter');
    } finally { restore(); }
    console.log('PASS: #630 — a loop through the master, live shell (book): caught at the first return');
    passed++;
  }

  // ── … the book editor's preview ─────────────────────────────────────────────────
  {
    const { dom, restore } = installDom(LOOP_BOOK);
    try {
      const { editor } = fakeEditor();
      const root = await mountLiveBook('#root', LOOP_BOOK['book.emd'], { editor, editDebounceMs: 0, masterName: 'book.emd' });
      dom.window.history.pushState(null, '', '?chapter=one');
      dom.window.dispatchEvent(new dom.window.Event('popstate'));
      await tick();
      const preview = root.querySelector('[data-edit-pane="preview"]').innerHTML;
      assert.match(preview, BOOK_CHAIN, 'the book editor\'s preview names the loop as read mode does');
      assert.ok(!chapterBody(preview).includes('Book lead.'), 'editor: the master is not pasted into its own chapter');
    } finally { restore(); }
    console.log('PASS: #630 — a loop through the master, book editor preview: caught at the first return');
    passed++;
  }

  // ── … the article (live shell, read and edit) ───────────────────────────────────
  {
    const files = {
      'article.emd': '<meta type=article>\n<title | A>\n</meta>\n\nArticle lead.\n\n<include src=p.emd />\n\nArticle end.\n',
      'p.emd': 'P words.\n\n<include src=article.emd />\n',
    };
    const chain = /include cycle: article\.emd → p\.emd → article\.emd/;
    for (const edit of [false, true]) {
      const { restore } = installDom(files);
      try {
        const { editor } = fakeEditor();
        const opts = edit ? { edit: true, editorFactory: async () => editor, editDebounceMs: 0 } : {};
        const root = await mountLiveShell('#root', 'article.emd', opts);
        await tick();
        const html = edit ? root.querySelector('[data-edit-pane="preview"]').innerHTML : root.innerHTML;
        assert.match(html, chain, `article ${edit ? 'editor preview' : 'read mode'}: the loop is named from the master`);
        assert.equal((html.match(/Article lead\./g) || []).length, 1, `article ${edit ? 'editor' : 'read'}: the master's text appears once`);
      } finally { restore(); }
    }
    // mountLiveArticle called directly with the name gives the same page.
    const { restore } = installDom(files);
    try {
      const root = await mountLiveArticle('#root', files['article.emd'], { masterName: 'article.emd' });
      assert.match(root.innerHTML, chain, 'mountLiveArticle honours masterName');
    } finally { restore(); }
    console.log('PASS: #630 — a loop through the master, article read and edit: caught at the first return');
    passed++;
  }

  // ── … a live website's book page (its page master is `<src>/index.emd`) ─────────
  {
    const files = {
      'site.emd': '<meta type=website>\n<title | S>\n</meta>\n\n<nav>\n<item src=home.emd | Home>\n<item src=bk | Book>\n</nav>\n',
      'home.emd/index.emd': '<meta>\n<title | Home>\n</meta>\n\nHome words.\n',
      'bk/index.emd': '<meta type=book>\n<title | Bk>\n</meta>\n\nBook lead.\n\n<chapter src=ch/one.emd />\n',
      'bk/ch/one.emd': '<meta>\n<title | One>\n</meta>\n\nOne words.\n\n<include src=../index.emd />\n\nAfter.\n',
    };
    const { restore } = installDom(files, '?page=bk&chapter=one');
    try {
      const root = await mountLiveShell('#root', 'site.emd', {});
      await tick(30);
      const html = root.innerHTML;
      assert.match(html, /include cycle: index\.emd → ch\/one\.emd → index\.emd/,
        'the page master is named by its file name in its own folder, as the static build names it');
      assert.ok(!chapterBody(html).includes('Book lead.'), 'website: the page master is not pasted into its own chapter');
    } finally { restore(); }
    console.log('PASS: #630 — a loop through a website book page\'s master, live: caught at the first return');
    passed++;
  }

  // ── … a live website page given as a FILE (`<item src=home.emd>`) ──────────────────
  // The static build names that page master `home.emd` (its file name); the live copy holds it at its own path,
  // `home.emd` (#1069), and the live page names it `home.emd` at the head of its chain, as the static build names it —
  // otherwise a loop back to the page is caught one step later live.
  {
    const files = {
      'site.emd': '<meta type=website>\n<title | S>\n</meta>\n\n<nav>\n<item src=home.emd | Home>\n</nav>\n',
      'home.emd': '<meta>\n<title | Home>\n</meta>\n\nHome lead.\n\n<include src=part.emd />\n\nHome end.\n',
      'part.emd': 'Part words.\n\n<include src=home.emd />\n\nPart end.\n',
    };
    const { restore } = installDom(files, '?page=home');
    try {
      const root = await mountLiveShell('#root', 'site.emd', {});
      await tick(30);
      const html = root.innerHTML;
      assert.match(html, /include cycle: home\.emd → part\.emd → home\.emd/, 'the file page is named by its file name, as the static build names it');
      assert.equal((html.match(/Home lead\./g) || []).length, 1, 'the page\'s text appears once');
    } finally { restore(); }
    console.log('PASS: #630 — a loop through a website page given as a file, live: named and caught as the static build does');
    passed++;
  }

  // ── #1060: a loop through another name of the master, a name from `/` or one with a `?…` tail, is caught at its first
  //    return on every live surface: the chain compares the path each name gives from the project's top
  //    (master-document.md §Recursion and cycles) ──────────────────────────────────────────────────────────────────
  {
    const atlas = {
      'atlas.emd': '<meta type=book>\n<title | Atlas>\n</meta>\n\nAtlas lead.\n\n<chapter src=maps/coast.emd />\n',
      'maps/coast.emd': '<meta>\n<title | Coast>\n</meta>\n\nCoast words.\n\n<include src=/atlas.emd />\n\nCoast end.\n',
    };
    const atlasChain = /include cycle: atlas\.emd → maps\/coast\.emd → \/atlas\.emd/;
    const coastBody = (html) => { const at = html.indexOf('Coast words.'); return at < 0 ? '' : html.slice(at); };
    {
      const { restore } = installDom(atlas);
      try {
        const html = await renderMasterAsync(atlas['atlas.emd'], { masterName: 'atlas.emd' });
        assert.match(html, atlasChain, 'renderMasterAsync: the loop through /atlas.emd is caught at its first return');
        assert.ok(!coastBody(html).includes('Atlas lead.'), 'renderMasterAsync: the book is not pasted into its chapter');
      } finally { restore(); }
    }
    {
      const { restore } = installDom(atlas, '?chapter=coast');
      try {
        const root = await mountLiveShell('#root', 'atlas.emd', {});
        await tick();
        assert.match(root.innerHTML, atlasChain, 'the live shell (book): caught at the first return');
        assert.ok(!coastBody(root.innerHTML).includes('Atlas lead.'), 'the live shell (book): the book is not pasted into its chapter');
      } finally { restore(); }
    }
    {
      const { dom, restore } = installDom(atlas);
      try {
        const { state, editor } = fakeEditor();
        const root = await mountLiveBook('#root', atlas['atlas.emd'], { editor, editDebounceMs: 0, masterName: 'atlas.emd' });
        dom.window.history.pushState(null, '', '?chapter=coast');
        dom.window.dispatchEvent(new dom.window.Event('popstate'));
        await tick();
        const preview = root.querySelector('[data-edit-pane="preview"]').innerHTML;
        assert.match(preview, atlasChain, 'the book editor\'s preview: caught at the first return');
        assert.ok(!coastBody(preview).includes('Atlas lead.'), 'the book editor: the book is not pasted into its chapter');
        // An edit builds the book again (createIncrementalRebuilder), and compares files as the first read did.
        state.onChange(`${state.value}\nTyped words.\n`);
        dom.window.document.querySelector('button[data-enscribe-mode="view"]').click();
        await tick();
        const edited = root.querySelector('[data-edit-pane="preview"]').innerHTML;
        assert.ok(edited.includes('Typed words.'), 'the book editor: the edit is drawn');
        assert.match(edited, atlasChain, 'the book editor, after an edit: caught at the first return');
        assert.ok(!coastBody(edited).includes('Atlas lead.'), 'the book editor, after an edit: the book is not pasted into its chapter');
      } finally { restore(); }
    }
    // Two web addresses that differ in their `?…` are two names, and neither is taken for a loop: since #1050 a part
    // named by a web address is not read at all, and each include shows the rule's own sentence.
    {
      const files = { 'feed.emd': '<meta type=article>\n<title | F>\n</meta>\n\nFeed lead.\n\n<include src="https://data.example.org/get?f=a.emd" />\n\n<include src="https://data.example.org/get?f=b.emd" />\n' };
      const web = {
        'https://data.example.org/get?f=a.emd': 'A words.\n',
        'https://data.example.org/get?f=b.emd': 'B words.\n',
      };
      const { fetched, restore } = installDom(files, '', web);
      try {
        const root = await mountLiveShell('#root', 'feed.emd', {});
        await tick();
        assert.equal((root.innerHTML.match(/a part of the document is a file of the project/g) || []).length, 2,
          'two web addresses that differ in their `?…`: each include is refused with the rule\'s sentence');
        assert.doesNotMatch(root.innerHTML, /include cycle/, 'two web addresses that differ in their `?…`: no loop is flagged');
        assert.ok(!fetched.some((f) => f.startsWith('https://data.example.org/')), 'and neither is fetched');
      } finally { restore(); }
    }
    // An article, read and edited, through a name from `/` and through a `?…` tail.
    for (const [back, written] of [['/notes.emd', '\\/notes\\.emd'], ['notes.emd?v=2', 'notes\\.emd\\?v=2']]) {
      const files = {
        'notes.emd': '<meta type=article>\n<title | N>\n</meta>\n\nNotes lead.\n\n<include src=q.emd />\n\nNotes end.\n',
        'q.emd': `Q words.\n\n<include src="${back}" />\n`,
      };
      const chain = new RegExp(`include cycle: notes\\.emd → q\\.emd → ${written}`);
      for (const edit of [false, true]) {
        const { dom, restore } = installDom(files);
        try {
          const { state, editor } = fakeEditor();
          const opts = edit ? { edit: true, editorFactory: async () => editor, editDebounceMs: 0 } : {};
          const root = await mountLiveShell('#root', 'notes.emd', opts);
          await tick();
          const html = edit ? root.querySelector('[data-edit-pane="preview"]').innerHTML : root.innerHTML;
          assert.match(html, chain, `article ${edit ? 'editor' : 'read mode'}, back through ${back}: caught at the first return`);
          assert.equal((html.match(/Notes lead\./g) || []).length, 1, `article ${edit ? 'editor' : 'read mode'}, back through ${back}: the text appears once`);
          if (!edit) continue;
          // An edit draws the article again from the files in hand (readPage), comparing files as the first draw did.
          state.onChange(`${state.value}\nTyped words.\n`);
          dom.window.document.querySelector('button[data-enscribe-mode="view"]').click();
          await tick();
          const edited = root.querySelector('[data-edit-pane="preview"]').innerHTML;
          assert.ok(edited.includes('Typed words.'), `article editor, back through ${back}: the edit is drawn`);
          assert.match(edited, chain, `article editor, back through ${back}, after an edit: caught at the first return`);
          assert.equal((edited.match(/Notes lead\./g) || []).length, 1, `article editor, back through ${back}, after an edit: the text appears once`);
        } finally { restore(); }
      }
    }
    // A live website's pages, whose page master is `<src>/index.emd`: from `/`, a book's is `/tide/index.emd` and an
    // article's `/reef/index.emd`. The page's reader does not fetch its master again for the loop.
    {
      const files = {
        'site.emd': '<meta type=website>\n<title | S>\n</meta>\n\n<nav>\n<item src=tide | Tide>\n<item src=reef | Reef>\n</nav>\n',
        'tide/index.emd': '<meta type=book>\n<title | Tide>\n</meta>\n\nTide lead.\n\n<chapter src=ch/ebb.emd />\n',
        'tide/ch/ebb.emd': '<meta>\n<title | Ebb>\n</meta>\n\nEbb words.\n\n<include src=/tide/index.emd />\n\nEbb end.\n',
        'reef/index.emd': '<meta type=article>\n<title | Reef>\n</meta>\n\nReef lead.\n\n<include src=part.emd />\n',
        'reef/part.emd': 'Part words.\n\n<include src=/reef/index.emd />\n',
      };
      {
        const { fetched, restore } = installDom(files, '?page=tide&chapter=ebb');
        try {
          const root = await mountLiveShell('#root', 'site.emd', {});
          await tick(30);
          const html = root.innerHTML;
          assert.match(html, /include cycle: index\.emd → ch\/ebb\.emd → \/tide\/index\.emd/, 'a website\'s book page: caught at the first return');
          const at = html.indexOf('Ebb words.');
          assert.ok(at >= 0 && !html.slice(at).includes('Tide lead.'), 'a website\'s book page: the page master is not pasted into its chapter');
          assert.deepEqual(['tide/index.emd', 'reef/index.emd'].map((f) => fetched.filter((x) => x === f).length), [1, 1],
            'each page master is fetched once: the loop does not fetch it again');
        } finally { restore(); }
      }
      // The book page edited: an edit builds the book again (createIncrementalRebuilder), comparing files as reading did.
      {
        const { dom, restore } = installDom(files, '?page=tide&chapter=ebb');
        try {
          const { state, editor } = fakeEditor();
          const root = await mountLiveShell('#root', 'site.emd', { edit: true, editorFactory: async () => editor, editDebounceMs: 0 });
          await tick(30);
          state.onChange(`${state.value}\nTyped words.\n`);
          dom.window.document.querySelector('button[data-enscribe-mode="view"]').click();
          await tick(30);
          const html = root.querySelector('[data-edit-pane="preview"]')?.innerHTML ?? root.innerHTML;
          assert.ok(html.includes('Typed words.'), 'a website\'s book page, edited: the edit is drawn');
          assert.match(html, /include cycle: index\.emd → ch\/ebb\.emd → \/tide\/index\.emd/, 'a website\'s book page, after an edit: caught at the first return');
          const at = html.indexOf('Ebb words.');
          assert.ok(at >= 0 && !html.slice(at).includes('Tide lead.'), 'a website\'s book page, after an edit: the page master is not pasted into its chapter');
        } finally { restore(); }
      }
      {
        const { restore } = installDom(files, '?page=reef');
        try {
          const root = await mountLiveShell('#root', 'site.emd', {});
          await tick(30);
          const html = root.innerHTML;
          assert.match(html, /include cycle: index\.emd → part\.emd → \/reef\/index\.emd/, 'a website\'s article page: caught at the first return');
          assert.equal((html.match(/Reef lead\./g) || []).length, 1, 'a website\'s article page: its text appears once');
        } finally { restore(); }
      }
    }
    console.log('PASS: #1060 — a loop through a name from `/` or a `?…` tail is caught at its first return: live page, live shell, book editor, article read and edit, a website\'s book and article pages');
    passed++;
  }

  // ── … the single file carries the master's name to its mount ────────────────────
  {
    const html = emitSingleFileShell({ source: LOOP_BOOK['book.emd'], title: 'B', master: 'book.emd' });
    assert.match(html, /opts\.masterName = "book\.emd";/, 'the single file hands its master\'s name to the mount');
    console.log('PASS: #630 — the single file hands the master\'s name to the mount');
    passed++;
  }

  // ── #1067: a file named two ways is one text in the book editor ──────────────────
  // An edit of a chapter's file shows wherever the book reads that file, by any of its names: here chapter two includes
  // chapter one's file from the project's top (master-document.md, "What keeping the name as written leaves").
  {
    const atlas = {
      'atlas.emd': '<meta type=book>\n<title | Atlas>\n</meta>\n\n<chapter src=one.emd />\n<chapter src=two.emd />\n',
      'one.emd': '<meta>\n<title | One>\n</meta>\n\nRiver words.\n',
      'two.emd': '<meta>\n<title | Two>\n</meta>\n\nSecond chapter.\n\n<include src=/one.emd />\n\n<include src=sub/one.emd />\n',
      'sub/one.emd': 'Another river.\n',
    };
    const { dom, restore } = installDom(atlas, '?chapter=one');
    try {
      const { state, editor } = fakeEditor();
      const root = await mountLiveBook('#root', atlas['atlas.emd'], { editor, editDebounceMs: 0, masterName: 'atlas.emd' });
      await tick();
      assert.ok(String(state.value).includes('River words.'), `the editor holds chapter one's file: ${state.value}`);
      state.onChange(String(state.value).replace('River words.', 'Edited river words.'));
      await tick();
      dom.window.history.pushState(null, '', '?chapter=two');
      dom.window.dispatchEvent(new dom.window.Event('popstate'));
      await tick();
      const two = root.querySelector('[data-edit-pane="preview"]')?.innerHTML ?? root.innerHTML;
      assert.ok(two.includes('Second chapter.'), `chapter two is shown: ${two.slice(0, 300)}`);
      assert.ok(two.includes('Edited river words.'), `#1067: chapter two, which includes /one.emd, shows the edit of one.emd: ${two.slice(0, 600)}`);
      // Another file of the same last name stays apart (a name that gives another path is another file).
      assert.ok(two.includes('Another river.'), `the file sub/one.emd keeps its own words: ${two.slice(0, 600)}`);
      assert.equal((two.match(/Edited river words\./g) ?? []).length, 1, 'the edit shows once in chapter two, where /one.emd stands');
    } finally { restore(); }
    console.log('PASS: #1067 — the book editor keeps one text for a file named two ways: an edit shows wherever the book reads it');
    passed++;
  }

  console.log(`include-loops (#630, #1060, #1067): ${passed}/18 passed`);
}
