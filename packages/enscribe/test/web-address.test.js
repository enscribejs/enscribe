// A file named by a web address (#1050; delivery-modes.md, "A file named by a web address"; master-document.md, "A part
// is a file of the project"). One rule, by what the file is to the document: a part is not read from the web, a file the
// document uses is fetched, a file the page shows or links to keeps its address. What a file is comes from the
// vocabulary (`file:` on each attribute that names a file) and, for the setting citation-style, from the list of
// settings. One function answers, for the command line and the browser alike (core/web-address.js). What comes back
// must be the file: a web page answered for a name whose ending says another kind of file is not read.
//
// Every input is my own. The web addresses are under example.org; nothing here reaches the network: the live page's
// fetch is a stub that records each request.

import assert from 'node:assert/strict';
import { JSDOM, VirtualConsole } from 'jsdom';
import { buildEnscribePipeline } from '../src/interpreter/index.js';
import { assembleMasterDocument } from '../src/master-document/assemble.js';
import { mountLiveDocument, mountLiveWebsite, mountLiveShell } from '../src/interpreter/browser.js';
import { ENSCRIBE_PAGE_NAMES, ENSCRIBE_NAV_MODEL } from '../src/core/file-data-keys.js';
import { pageAddressOf } from '../src/core/paths.js';
import { writePageAddresses } from '../src/interpreter/lib/page-addresses.js';
import { emitLiveShell } from '../src/shell/emit-shell.js';
import { readNamedFile } from '../src/interpreter/lib/named-files.js';
import { CONFIG_OPTIONS_DOC } from '../src/interpreter/lib/config-options-doc.js';
import { fileRole, webAddressAnswer, notTheFile, PART_NOT_READ, WEB_PAGE_NOT_FILE } from '../src/core/web-address.js';
import { footerNotShown } from '../src/master-document/site-footer.js';

const BASE = 'https://example.com/w/';
const WEB = 'https://example.org/shared/';

// A jsdom page at BASE; fetch answers each address from `answers` (`{ type, text }`), else 404, and records it.
function installDom(answers, query = '') {
  const vc = new VirtualConsole();
  vc.on('jsdomError', (err) => { if (!/Not implemented/.test(err && err.message)) throw err; });
  const dom = new JSDOM('<!DOCTYPE html><html><body><div id="root"></div></body></html>', { url: BASE + query, virtualConsole: vc });
  const orig = { window: global.window, document: global.document, location: global.location, history: global.history, fetch: global.fetch, warn: console.warn };
  global.window = dom.window;
  global.document = dom.window.document;
  Object.defineProperty(global, 'location', { value: dom.window.location, configurable: true, writable: true });
  Object.defineProperty(global, 'history', { value: dom.window.history, configurable: true, writable: true });
  const requests = [];
  global.fetch = async (url) => {
    const href = new URL(String(url), dom.window.location.href).href;
    requests.push(href);
    const got = answers[href];
    if (!got) return { ok: false, status: 404, statusText: 'Not Found', headers: { get: () => null }, text: async () => '' };
    return { ok: true, status: 200, statusText: 'OK', headers: { get: (n) => (n.toLowerCase() === 'content-type' ? got.type : null) }, text: async () => got.text };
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
const text = (el) => el.textContent.replace(/\s+/g, ' ').replace(/[’]/g, "'");

export async function run() {
  let passed = 0;
  const failures = [];
  const cases = [];
  const kase = (name, fn) => cases.push([name, fn]);

  kase('what a file is comes from the vocabulary, and one function answers', () => {
    assert.equal(fileRole('item', 'src'), 'part', "a website's page is a part");
    for (const [tag, attr] of [['library', 'src'], ['dataset', 'src'], ['table', 'src']]) assert.equal(fileRole(tag, attr), 'used', `<${tag} ${attr}> names a file the document uses`);
    assert.equal(fileRole('fig', 'src'), 'shown', 'a picture is shown');
    assert.equal(fileRole('meta', 'icon'), 'shown', "a website's icon is shown");
    assert.equal(fileRole('a', 'href'), 'linked', 'a link is linked');
    assert.equal(fileRole('fig', 'caption'), null, 'an attribute that names no file has no role');
    assert.equal(CONFIG_OPTIONS_DOC.find((o) => o.key === 'citation-style')?.file, 'used', "the setting citation-style names a file the document uses");
    assert.deepEqual(['part', 'used', 'shown', 'linked'].map(webAddressAnswer), ['refused', 'fetched', 'kept', 'kept'], 'a part is refused, a used file fetched, a shown or linked one kept');
    console.log('PASS: #1050 — what a file is comes from the vocabulary and the list of settings; one function answers for each role');
  });

  kase('what comes back must be the file', () => {
    const page = '\n\n<!DOCTYPE html>\n<html lang="en">\n<body>About yields.csv</body>\n</html>\n';
    assert.equal(notTheFile(`${WEB}yields.csv`, 'text/html; charset=utf-8', page), WEB_PAGE_NOT_FILE, 'a web page that begins as one is not the file');
    assert.equal(notTheFile('https://github.example/x/blob/main/refs.bib?plain=1', 'TEXT/HTML', ' \t<HTML lang="en"><body>refs</body></HTML>'), WEB_PAGE_NOT_FILE,
      'after white space, `<html`, in any case and type in any case');
    assert.equal(notTheFile('//example.org/shared/yields.csv', 'text/html', '<!doctype html><p>x</p>'), WEB_PAGE_NOT_FILE, 'an address with `//` and a host is judged too');
    assert.equal(notTheFile('https://data.example.org', 'text/html', '<!DOCTYPE html>'), WEB_PAGE_NOT_FILE, 'a host alone that answers with a web page');
    assert.equal(notTheFile(`${WEB}export.php?format=bibtex`, 'text/html', '@article{k1, title={A}, year={2001}}\n'), null,
      'a server program that sends data and calls it a web page: what came back is not one, so it is read (reply 42-63)');
    assert.equal(notTheFile(`${WEB}yields.csv`, 'text/plain', page), null, 'the server did not say it sent a web page');
    assert.equal(notTheFile(`${WEB}yields.csv`, null, page), null, 'no type said: read as it comes');
    assert.equal(notTheFile('yields.csv', 'text/html', page), null, "a name of the page's own folder is not judged");
    assert.match(WEB_PAGE_NOT_FILE, /gave a web page, not the file/, `the reason, in plain words: ${WEB_PAGE_NOT_FILE}`);
    console.log('PASS: #1050 — a web page that a web address answers with, and that begins as one, is not the file');
  });

  kase('a web page that begins with comments or a byte-order mark begins as a web page (reply 42-64)', () => {
    const doc = '<!DOCTYPE html>\n<html lang="en"><body>About yields.csv</body></html>\n';
    assert.equal(notTheFile(`${WEB}yields.csv`, 'text/html', `<!-- Served by a site of my own -->\n${doc}`), WEB_PAGE_NOT_FILE, 'a comment before the doctype');
    assert.equal(notTheFile(`${WEB}yields.csv`, 'text/html', `\uFEFF  <!-- one -->\n<!--two-->\n<html><body>x</body></html>`), WEB_PAGE_NOT_FILE,
      'a byte-order mark, white space and two comments before `<html`');
    assert.equal(notTheFile(`${WEB}yields.csv`, 'text/html', `\uFEFF${doc}`), WEB_PAGE_NOT_FILE, 'a byte-order mark alone');
    assert.equal(notTheFile(`${WEB}refs.bib`, 'text/html', '<!-- exported -->\n@article{k1, title={A}, year={2001}}\n'), null,
      'data after a comment is not a web page, so it is read');
    assert.equal(notTheFile(`${WEB}yields.csv`, 'text/html', '<!-- a comment that never ends <html>'), null, 'a comment that never ends holds what follows it');
    assert.equal(notTheFile(`${WEB}yields.csv`, 'text/plain', `<!-- c -->\n${doc}`), null, 'the server did not say it sent a web page');
    // A comment ends where HTML's parser ends it: `<!-->` and `<!--->` are whole comments, and `--!>` ends one (review).
    assert.equal(notTheFile(`${WEB}yields.csv`, 'text/html', `<!--><!DOCTYPE html>\n<html><body>x</body></html>`), WEB_PAGE_NOT_FILE, '`<!-->` is a whole comment');
    assert.equal(notTheFile(`${WEB}yields.csv`, 'text/html', `<!--->\n<html><body><!-- foot --></body></html>`), WEB_PAGE_NOT_FILE, '`<!--->` is a whole comment');
    assert.equal(notTheFile(`${WEB}yields.csv`, 'text/html', `<!-- a --!><!doctype html>`), WEB_PAGE_NOT_FILE, '`--!>` ends a comment');
    assert.equal(notTheFile(`${WEB}yields.csv`, 'text/html', `<!-->\nid,v\n1,2\n<!-- x -->\n<html>`), null, 'data after `<!-->` is data, as HTML reads it');
    // A long run of white space is read through, not a stack too deep (review).
    assert.equal(notTheFile(`${WEB}yields.csv`, 'text/html', `${' '.repeat(10_000_000)}<html>`), WEB_PAGE_NOT_FILE, 'ten million spaces, then `<html>`');
    console.log('PASS: reply 42-64 — a web page that begins with comments or a byte-order mark is not the file; data after a comment is');
  });

  kase('an XHTML page that begins with an XML declaration is a web page; a CSL style is read (reply 42-66)', () => {
    const xhtml = '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Strict//EN" "xhtml1-strict.dtd">\n<html xmlns="http://www.w3.org/1999/xhtml"><body>About yields.csv</body></html>\n';
    assert.equal(notTheFile(`${WEB}yields.csv`, 'text/html', xhtml), WEB_PAGE_NOT_FILE, 'an XML declaration, then the doctype');
    assert.equal(notTheFile(`${WEB}yields.csv`, 'text/html', '<?xml version="1.0"?>\n<!-- made by a site of my own -->\n<html><body>x</body></html>'), WEB_PAGE_NOT_FILE,
      'an XML declaration, a comment, then `<html`');
    const csl = '<?xml version="1.0" encoding="utf-8"?>\n<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0"><info><title>Mine</title></info></style>\n';
    assert.equal(notTheFile(`${WEB}square.csl`, 'text/html', csl), null, 'a CSL style begins with one and then `<style`: it is read');
    assert.equal(notTheFile(`${WEB}yields.csv`, 'text/html', '<?xml version="1.0" never ends <html>'), null, '`<html` inside a declaration is not where the page starts');
    assert.equal(notTheFile(`${WEB}yields.csv`, 'text/html', '<?xml version="1.0" <html'), null, 'a declaration that never ends holds what follows it');
    // HTML ends `<?…>` at its first `>`, not at `?>` as XML would (review).
    assert.equal(notTheFile(`${WEB}yields.csv`, 'text/html', '<?xml-stylesheet href="a>b"?><html>'), null, 'it ends at the `>` inside the quotes, so `"?><html>` is not where the page starts');
    assert.equal(notTheFile(`${WEB}yields.csv`, 'text/html', '<?a > <html>'), WEB_PAGE_NOT_FILE, 'it ends at the first `>`, with no `?` before it');
    assert.equal(notTheFile(`${WEB}yields.csv`, 'text/html', '\uFEFF<?xml version="1.0"?>\n<?xml-stylesheet href="s.xsl"?>\n<!-- c -->\n<!DOCTYPE html>'), WEB_PAGE_NOT_FILE,
      'a byte-order mark, two declarations and a comment, then the doctype');
    console.log('PASS: reply 42-66 — an XHTML page after an XML declaration is not the file; a CSL style still is');
  });

  kase('the assembler does not read a part named by a web address', () => {
    const files = { 'main.emd': `Opening words.\n\n<include src=${WEB}part.emd />\n\n<section src=${WEB}sec.emd | From the web>\n\n<include src=//example.org/shared/p2.emd />\n\nClosing words.\n` };
    const reads = [];
    const warnings = [];
    const proc = buildEnscribePipeline({});
    const tree = assembleMasterDocument({
      source: files['main.emd'],
      readFile: (p) => { reads.push(p); throw Object.assign(new Error(`ENOENT: ${p}`), { code: 'ENOENT' }); },
      resolve: (rel) => rel,
      parse: (s) => proc.parse(s),
      warn: (m) => warnings.push(m),
      selfSrc: 'main.emd',
    });
    const file = { data: {} };
    const html = String(proc.stringify(proc.runSync(tree, file), file));
    assert.deepEqual(reads, [], 'neither part is read: not from the disk, not from the web');
    assert.equal(warnings.length, 3, `one line for each part, the one named with \`//\` and a host too: ${JSON.stringify(warnings)}`);
    assert.ok(warnings.every((w) => w.includes(PART_NOT_READ) && !/file not found/.test(w)), `each says the rule's sentence, not "file not found": ${JSON.stringify(warnings)}`);
    assert.ok(warnings[0].includes(`<include src=${WEB}part.emd>`) && warnings[1].includes(`<section src=${WEB}sec.emd>`), `each names its tag as written: ${JSON.stringify(warnings)}`);
    assert.match(html, /Opening words\.[\s\S]*Closing words\./, 'the rest of the document is there');
    assert.match(html, /From the web/, "the section still opens with its title");
    assert.ok(html.includes(PART_NOT_READ.slice(0, 40)), 'the page shows the box with the sentence');
    console.log('PASS: #1050 — the assembler reads no part named by a web address, and says the rule, not "file not found"');
  });

  kase('the assembler does not read a part whose name names no file (#1072)', () => {
    const files = { 'main.emd': 'Opening words.\n\n<include src="#x" />\n\n<include src="?q" />\n\nClosing words.\n' };
    const reads = [];
    const warnings = [];
    const proc = buildEnscribePipeline({});
    const tree = assembleMasterDocument({
      source: files['main.emd'],
      readFile: (p) => { reads.push(p); throw Object.assign(new Error(`EISDIR: ${p}`), { code: 'EISDIR' }); },
      resolve: (rel) => rel,
      parse: (s) => proc.parse(s),
      warn: (m) => warnings.push(m),
      selfSrc: 'main.emd',
    });
    const file = { data: {} };
    const html = String(proc.stringify(proc.runSync(tree, file), file));
    assert.deepEqual(reads, [], `neither part is read: ${JSON.stringify(reads)}`);
    assert.equal(warnings.length, 2, `one line for each part: ${JSON.stringify(warnings)}`);
    assert.ok(warnings[0].includes('could not load <include src=#x>: the name names no file') && warnings[1].includes('<include src=?q>: the name names no file'),
      `each says the name names no file: ${JSON.stringify(warnings)}`);
    assert.match(html, /Opening words\.[\s\S]*Closing words\./, 'the rest of the document is there');
    assert.ok(html.includes('the name names no file'), 'the page shows the box with the sentence');
    console.log('PASS: #1072 — the assembler reads no part whose name names no file, and says so');
  });

  kase('a part\'s name is judged as it is read: its spellings of nothing are refused, a name with @ or a tail is read (#1072, review)', () => {
    const nothing = ['./#x', '.', './', 'a/../?q', '/', '/#x', ' #x'];
    const files = { 'main.emd': `Opening words.\n\n${nothing.map((n) => `<include src="${n}" />`).join('\n\n')}\n\n<include src="@intro.emd" />\n\n<include src="ch.emd#sec" />\n\nClosing words.\n`,
      '@intro.emd': 'The intro.\n', 'ch.emd': 'The chapter.\n' };
    const reads = [];
    const warnings = [];
    const proc = buildEnscribePipeline({});
    const tree = assembleMasterDocument({
      source: files['main.emd'],
      readFile: (p) => { reads.push(p); const at = p.replace(/[?#].*$/, ''); if (!(at in files)) throw Object.assign(new Error(`EISDIR: ${p}`), { code: 'EISDIR' }); return files[at]; },
      resolve: (rel) => rel,
      parse: (s) => proc.parse(s),
      warn: (m) => warnings.push(m),
      selfSrc: 'main.emd',
    });
    const file = { data: {} };
    const html = String(proc.stringify(proc.runSync(tree, file), file));
    assert.deepEqual(reads, ['@intro.emd', 'ch.emd#sec'], `only the two names of files are read: ${JSON.stringify(reads)}`);
    assert.equal(warnings.filter((w) => w.includes('the name names no file')).length, nothing.length, `each spelling of nothing says so: ${JSON.stringify(warnings)}`);
    assert.match(html, /The intro\.[\s\S]*The chapter\./, 'a name that begins with @, and one with a file before its tail, are read');
    // A website's page named so is refused too, and a page named by a file is not.
    const site = '<meta type=website>\n<title | S>\n</meta>\n\n<nav>\n<item src="home.emd" +homepage | Home>\n<item src="./#x" | Nothing>\n<item src="/" | Top>\n</nav>\n';
    const run = { data: {} };
    proc.runSync(proc.parse(site), run);
    const pages = run.data[ENSCRIBE_NAV_MODEL].entries.flatMap(function flat(e) { return [e, ...(e.children ?? []).flatMap(flat)]; }).filter((e) => e.src !== undefined);
    const refused = Object.fromEntries(pages.map((e) => [e.src, e.refused ?? null]));
    assert.equal(refused['home.emd'], null, 'the page named by a file is read');
    assert.ok(/the name names no file/.test(refused['./#x'] ?? '') && /the name names no file/.test(refused['/'] ?? ''), `the pages named by nothing are refused: ${JSON.stringify(refused)}`);
    console.log('PASS: #1072 — a part\'s name is judged as it is read: ./#x, ., /, a/../?q are refused; @intro.emd and ch.emd#sec are read');
  });

  kase('the reader of the files a document uses fetches a web address only for such a file', () => {
    assert.deepEqual(readNamedFile(`${WEB}refs.bib`, { file: { data: {} }, role: 'used' }), { missing: true, url: true }, 'a library is fetched by the run');
    assert.throws(() => readNamedFile(`${WEB}part.emd`, { file: { data: {} }, role: 'part' }), /reads a file the document uses/, "a part given to it is the caller's mistake");
    assert.throws(() => readNamedFile(`${WEB}refs.bib`, { file: { data: {} } }), /reads a file the document uses/, 'and so is no role');
    console.log('PASS: #1050 — the reader of the files a document uses fetches a web address only for such a file');
  });

  kase("a live website reads neither a page nor a footer named by a web address", async () => {
    const master = ['<meta type=website>', '<title | Web site>', '</meta>', '', '<nav>', '<item src="home.emd" +homepage | Home>',
      `<item src="${WEB}page.emd" | From the web>`, '</nav>', '', `<footer src="${WEB}footer.emd" />`].join('\n');
    const { dom, requests, restore } = installDom({ [`${BASE}home.emd/index.emd`]: { type: 'text/plain', text: 'The home page.\n' },
      [`${WEB}page.emd`]: { type: 'text/plain', text: 'A page from the web.\n' }, [`${WEB}footer.emd`]: { type: 'text/plain', text: 'A footer from the web.\n' } }, '?page=from-the-web');
    const warned = [];
    console.warn = (...a) => warned.push(a.join(' '));
    try {
      const root = await mountLiveWebsite('#root', master);
      await tick(50);
      assert.deepEqual(requests.filter((r) => r.startsWith(WEB)), [], `the site asks the web for nothing: ${JSON.stringify(requests)}`);
      assert.match(text(root), /a part of the document is a file of the project/, `the page's failed view says the rule:\n${text(root).slice(0, 500)}`);
      assert.doesNotMatch(text(root), /from the web\./i, 'neither the page nor the footer is shown');
      assert.ok(root.querySelector('.enscribe-footer-error'), 'the footer shows that it could not be loaded');
      assert.ok(warned.some((w) => w.includes(footerNotShown(`${WEB}footer.emd`, PART_NOT_READ))), `the console says why for the footer, in the one sentence: ${JSON.stringify(warned)}`);
      assert.ok(warned.some((w) => /website page "from-the-web" failed to load: could not load <item src=/.test(w)), `and for the page: ${JSON.stringify(warned)}`);
    } finally { restore(); }
    console.log('PASS: #1050 — a live website reads neither a page nor a footer named by a web address, and says the rule for each');
  });

  kase('the page writer lists apart the pictures a page shows by a web address, and no link', () => {
    const proc = buildEnscribePipeline({});
    const file = { data: {} };
    proc.stringify(proc.runSync(proc.parse(`<fig src=${WEB}heron.png | A heron.>\n\nSee <a href=${WEB}notes.pdf | the notes>.\n\n<fig src=pic.png | A local one.>\n`), file), file);
    const names = file.data[ENSCRIBE_PAGE_NAMES];
    assert.deepEqual([...names.web], [`${WEB}heron.png`], `the picture shown by a web address is listed apart: ${JSON.stringify([...names.web])}`);
    assert.deepEqual([...names.shown], ['pic.png'], 'the files of the project stay where they were');
    assert.ok(![...names.linked].some((n) => n.startsWith(WEB)), 'a link to a web address is not listed');
    // HTML written in a document's text (a drawing, a table written in HTML) reaches the page writer as raw nodes.
    const raw = { type: 'root', children: [{ type: 'raw', value: `<img src="${WEB}owl.png" alt="An owl"><video src="${WEB}talk.mp4" controls></video><iframe src="${WEB}embed/x"></iframe><script src="${WEB}x.js"></script>` }] };
    const written = writePageAddresses(raw);
    assert.deepEqual([...written.web], [`${WEB}owl.png`], `in HTML written in the text, an <img> is listed, and no video, frame or script: ${JSON.stringify([...written.web])}`);
    console.log('PASS: #1050 — the page writer lists apart the pictures a page shows by a web address, and no link, video or frame');
  });

  kase('a one-file page draws a carried picture from its bytes', async () => {
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
    const name = `${WEB}heron.png?raw=true`;
    const { dom, requests, restore } = installDom({});
    try {
      const root = dom.window.document.getElementById('root');
      await mountLiveDocument(root, `A heron:\n\n<fig src=${name} | A heron.>\n`, { masterName: 'paper.emd', files: { [name]: { mime: 'image/png', b64: png } } });
      await tick(50);
      assert.equal(root.querySelector('img')?.getAttribute('src'), `data:image/png;base64,${png}`, 'the picture is drawn from its bytes, found by its address with its tail');
      assert.deepEqual(requests.filter((r) => r.startsWith(WEB)), [], 'the page asks the web for nothing');
    } finally { restore(); }
    assert.equal(pageAddressOf('//example.org/shared/owl.png', { carried: { '//example.org/shared/owl.png': { mime: 'image/png', b64: 'AA' } } }), 'data:image/png;base64,AA', 'an address with `//` and a host too');
    assert.equal(pageAddressOf(`${WEB}owl.png`, {}), `${WEB}owl.png`, 'one not carried keeps its address');
    console.log('PASS: #1050 — a one-file page draws a carried picture from its bytes, found by its address as written');
  });

  kase("a live folder's shell reads its held block into the page's options", () => {
    const held = { [`${WEB}refs.bib`]: { mime: 'text/plain', b64: 'QQ==' } };
    for (const delivery of [{}, { inline: { engine: '', defaultCss: '', shellCss: '', displayHead: '' } }]) {
      const html = emitLiveShell({ master: 'paper.emd', held, ...delivery });
      assert.match(html, /<script type="application\/json" id="enscribe-held">/, 'the block');
      assert.match(html, /opts\.held = JSON\.parse\(held\.textContent\)/, 'the line that reads it');
    }
    assert.doesNotMatch(emitLiveShell({ master: 'paper.emd' }), /enscribe-held/, 'a folder that holds nothing writes neither');
    console.log("PASS: #1050 — a live folder's shell reads its held block into the page's options, and writes none when it holds nothing");
  });

  kase('a live folder\'s page reads a held file before it fetches it', async () => {
    const bib = '@article{k1, author={Doe, Jo}, title={Held Words}, journal={J}, year={2001}}\n';
    const { dom, requests, restore } = installDom({ [`${BASE}paper.emd`]: { type: 'text/plain', text: `Cites <cite @k1>.\n\n<bibliography />\n\n<data>\n<library src=${WEB}refs.bib />\n</data>\n` } });
    try {
      const root = dom.window.document.getElementById('root');
      await mountLiveShell(root, 'paper.emd', { held: { [`${WEB}refs.bib`]: { mime: 'text/plain', b64: Buffer.from(bib).toString('base64') } } });
      await tick(50);
      assert.deepEqual(requests.filter((r) => r.startsWith(WEB)), [], `the page asks the web for nothing it holds: ${JSON.stringify(requests)}`);
      assert.match(text(root), /Held Words/, `the library comes from the held block:\n${text(root).slice(0, 400)}`);
      assert.ok(requests.includes(`${BASE}paper.emd`), 'a file of the folder is still fetched from the folder');
    } finally { restore(); }
    console.log("PASS: #1050 — a live folder's page reads a held file before it fetches it, and fetches the folder's own");
  });

  kase("a live website's page reads a held file before it fetches it (#1066)", async () => {
    const bib = '@article{k1, author={Doe, Jo}, title={Held Words}, journal={J}, year={2001}}\n';
    const master = ['<meta type=website>', '<title | Web site>', '</meta>', '', '<nav>', '<item src="home.emd" +homepage | Home>', '</nav>', ''].join('\n');
    const page = `Cites <cite @k1>.\n\n<bibliography />\n\n<data>\n<library src=${WEB}refs.bib />\n</data>\n`;
    const { dom, requests, restore } = installDom({ [`${BASE}site.emd`]: { type: 'text/plain', text: master }, [`${BASE}home.emd`]: { type: 'text/plain', text: page } });
    try {
      const root = dom.window.document.getElementById('root');
      await mountLiveShell(root, 'site.emd', { held: { [`${WEB}refs.bib`]: { mime: 'text/plain', b64: Buffer.from(bib).toString('base64') } } });
      await tick(50);
      assert.deepEqual(requests.filter((r) => r.startsWith(WEB)), [], `the site asks the web for nothing it holds: ${JSON.stringify(requests)}`);
      assert.match(text(root), /Held Words/, `the page's library comes from the held block:\n${text(root).slice(0, 400)}`);
      assert.ok(requests.includes(`${BASE}home.emd`), "the page's own file is still fetched from the folder");
    } finally { restore(); }
    console.log("PASS: #1066 — a live website's page reads a held file before it fetches it, and fetches the folder's own");
  });

  kase("a live website's footer reads a held file before it fetches it (#1066, review)", async () => {
    const bib = '@article{k1, author={Doe, Jo}, title={Footer Words}, journal={J}, year={2001}}\n';
    const master = ['<meta type=website>', '<title | Web site>', '</meta>', '', '<footer src="footer.emd" />', '', '<nav>', '<item src="home.emd" +homepage | Home>', '</nav>', ''].join('\n');
    const footer = `The footer cites <cite @k1>.\n\n<data>\n<library src=${WEB}refs.bib />\n</data>\n`;
    const { dom, requests, restore } = installDom({ [`${BASE}site.emd`]: { type: 'text/plain', text: master }, [`${BASE}home.emd`]: { type: 'text/plain', text: 'Home.\n' }, [`${BASE}footer.emd`]: { type: 'text/plain', text: footer } });
    try {
      const root = dom.window.document.getElementById('root');
      await mountLiveShell(root, 'site.emd', { held: { [`${WEB}refs.bib`]: { mime: 'text/plain', b64: Buffer.from(bib).toString('base64') } } });
      await tick(50);
      assert.deepEqual(requests.filter((r) => r.startsWith(WEB)), [], `the footer asks the web for nothing the folder holds: ${JSON.stringify(requests)}`);
      assert.match(text(dom.window.document.querySelector('.enscribe-site-footer') ?? root), /Doe/, 'the footer cites from the held library');
    } finally { restore(); }
    console.log("PASS: #1066 — a live website's footer reads a held file before it fetches it");
  });

  kase('a live page fetches no part whose name names no file (#1072)', async () => {
    const source = 'The words before.\n\n<include src="#x" />\n\nThe words after.\n';
    const { dom, requests, restore } = installDom({ [`${BASE}paper.emd`]: { type: 'text/plain', text: source } });
    try {
      const root = dom.window.document.getElementById('root');
      await mountLiveDocument(root, source, { masterName: 'paper.emd' });
      await tick(50);
      assert.deepEqual(requests.filter((r) => r.startsWith(BASE)), [], `the page asks for nothing, not itself: ${JSON.stringify(requests)}`);
      assert.equal((text(root).match(/The words before\./g) ?? []).length, 1, `the page is not read as the part:\n${text(root).slice(0, 400)}`);
      assert.match(text(root), /the name names no file/, `the page says why:\n${text(root).slice(0, 400)}`);
    } finally { restore(); }
    console.log('PASS: #1072 — a live page fetches no part whose name names no file, and says so');
  });

  kase('a live page fetches no part named by a web address', async () => {
    const { dom, requests, restore } = installDom({ [`${WEB}part.emd`]: { type: 'text/plain', text: 'Words from the web.\n' } });
    try {
      const root = dom.window.document.getElementById('root');
      await mountLiveDocument(root, `Opening words.\n\n<include src=${WEB}part.emd />\n`, { masterName: 'paper.emd' });
      await tick(50);
      assert.deepEqual(requests.filter((r) => r.startsWith(WEB)), [], `the page asks the web for nothing: ${JSON.stringify(requests)}`);
      assert.doesNotMatch(text(root), /Words from the web/, 'the part is not on the page');
      assert.match(text(root), /a part of the document is a file of the project/, `the page says the rule:\n${text(root).slice(0, 400)}`);
    } finally { restore(); }
    console.log('PASS: #1050 — a live page fetches no part named by a web address, and says the rule');
  });

  kase("a live page does not read a web page as a table's data", async () => {
    const page = '<!DOCTYPE html>\n<html lang="en">\n<body><p>About yields.csv</p></body>\n</html>\n';
    const { dom, restore } = installDom({ [`${WEB}yields.csv`]: { type: 'text/html; charset=utf-8', text: page } });
    try {
      const root = dom.window.document.getElementById('root');
      await mountLiveDocument(root, `The yields:\n\n<table csv src=${WEB}yields.csv />\n`, { masterName: 'paper.emd' });
      await tick(50);
      assert.doesNotMatch(root.innerHTML, /DOCTYPE|lang=/, 'no piece of the web page stands in a cell');
      assert.match(text(root), /gave a web page, not the file/, `the page says why:\n${text(root).slice(0, 400)}`);
    } finally { restore(); }
    console.log("PASS: #1050 — a live page does not read a web page as a table's data, and says why");
  });

  for (const [name, fn] of cases) {
    try { await fn(); passed++; } catch (err) { failures.push(`${name}: ${err.message}`); console.log(`FAIL: ${name}\n${err.message}`); }
  }
  console.log(`web-address (#1050): ${passed}/${cases.length} passed`);
  if (failures.length) throw new Error(`web-address: ${failures.length} case(s) failed:\n${failures.join('\n')}`);
}

if (import.meta.url === `file://${process.argv[1]}`) run().catch((e) => { console.error(e.message); process.exit(1); });
