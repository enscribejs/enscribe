// Every command reads a file named by a web address (#944; delivery-modes.md, "Every command reads a file named by a
// web address"; design-build-fetch-1.md, accepted in reply 27 to session 41). A library's `src` and a citation style's
// file can be web addresses; `render`, `build`, `export` and `export-jats` each fetch them, once each, and say so.
//
// Reply 27's conditions: each command's fetch is held with a server of the test's own, on this machine, and its
// failure with an address nothing listens on. No test reaches the network.
//
// Every input here is written for this test.

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run } from '../src/cli.js';
import { hasPandoc } from '../src/pandoc-import.js';
import { pathToFileURL } from 'node:url';
import { findChromium, detectDriver, openBrowser } from './delivery-browser.mjs';

const BIB = '@article{ash2001, author={Ash, Ann}, title={Leaves of the Ash}, journal={Journal of Trees}, year={2001}}\n' +
  '@article{birch2002, author={Birch, Bo}, title={Bark of the Birch}, journal={Journal of Trees}, year={2002}}\n';
// A numbered style of this test's own: a citation reads [1].
const CSL = '<?xml version="1.0" encoding="utf-8"?>\n<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">' +
  '<info><title>Square</title><id>http://example.org/styles/square</id><category citation-format="numeric"/><updated>2026-12-23T00:00:00+00:00</updated></info>' +
  '<citation><layout prefix="[" suffix="]" delimiter=","><text variable="citation-number"/></layout></citation>' +
  '<bibliography><layout><text variable="citation-number" prefix="[" suffix="] "/><text variable="title"/></layout></bibliography></style>';

// A web page about a data file, as a file's page on GitHub is (#1050).
const WEB_PAGE = '<!DOCTYPE html>\n<html lang="en" data-color-mode="auto">\n<body><p>About yields.csv</p></body>\n</html>\n';
const PART_NOT_READ = 'a part of the document is a file of the project, and is not read from the web';
// A picture of one pixel, my own.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
/** The carried or held block of a page (`enscribe-files`, `enscribe-held`), as an object, or null. */
const blockOf = (html, id) => {
  const m = html.match(new RegExp(`<script type="application/json" id="${id}">([\\s\\S]*?)</script>`));
  return m ? JSON.parse(m[1]) : null;
};
/** A command whose lines go to console.warn too (a one-file page's and a live folder's builds). */
async function cliHeard(argv) {
  const warned = [];
  const warn = console.warn;
  console.warn = (m) => warned.push(String(m));
  try { const r = await cli(argv); return { ...r, said: [r.err, r.out, ...warned].join('\n') }; } finally { console.warn = warn; }
}

/** A server of the test's own, on this machine: it serves the two files and counts each request by path. */
async function startServer() {
  const hits = new Map();
  const server = createServer((q, s) => {
    hits.set(q.url, (hits.get(q.url) ?? 0) + 1);
    // #1050: a part (`/part.emd`, `/page.emd`) is there to be asked for, which it must not be; `/yields.csv` answers with a
    // web page about the file, as a file's page on GitHub does, which must not be read as the table.
    if (q.url === '/yields.csv') { s.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); s.end(WEB_PAGE); return; }
    // A picture shown by a web address, and a web page at a picture's address (#1050: a one-file page carries the one).
    if (q.url === '/heron.png') { s.writeHead(200, { 'content-type': 'image/png' }); s.end(PNG); return; }
    if (q.url === '/page.png') { s.writeHead(200, { 'content-type': 'text/html' }); s.end(WEB_PAGE); return; }
    // A web page at a picture's address whose comment before its first tag runs past 512 bytes (reply 42-64, review).
    if (q.url === '/long.png') { s.writeHead(200, { 'content-type': 'text/html' }); s.end(`<!-- ${'a long note of my own. '.repeat(40)}-->\n${WEB_PAGE}`); return; }
    // A picture a server sends as text (a raw file on GitHub comes so), and a picture in PDF (#1050).
    if (q.url === '/raw.png') { s.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }); s.end(PNG); return; }
    if (q.url === '/plot.pdf') { s.writeHead(200, { 'content-type': 'application/pdf' }); s.end('%PDF-1.4\n%my own\n'); return; }
    // A server program that sends BibTeX and calls it a web page, as PHP does by default (reply 42-63).
    if (q.url === '/export.php?format=bibtex') { s.writeHead(200, { 'content-type': 'text/html; charset=UTF-8' }); s.end(BIB); return; }
    // A CSL style a server calls a web page, and an XHTML page at a table's address, each after an XML declaration (reply 42-66).
    if (q.url === '/html-typed.csl') { s.writeHead(200, { 'content-type': 'text/html' }); s.end(CSL); return; }   // CSL begins with its XML declaration
    if (q.url === '/xhtml.csv') { s.writeHead(200, { 'content-type': 'text/html' }); s.end(`<?xml version="1.0" encoding="UTF-8"?>\n${WEB_PAGE}`); return; }
    const body = q.url === '/refs.bib' ? BIB : q.url === '/square.csl' ? CSL : q.url === '/part.emd' ? 'Words from the web.\n'
      : q.url === '/page.emd' ? 'A page from the web.\n' : null;
    if (body == null) { s.writeHead(404); s.end('not here'); return; }
    s.writeHead(200, { 'content-type': 'text/plain' });
    s.end(body);
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return { base: `http://127.0.0.1:${server.address().port}`, hits, close: () => new Promise((done) => server.close(done)) };
}

/** An address nothing listens on: a port a server held and let go. */
async function deadAddress() {
  const server = createServer();
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address();
  await new Promise((done) => server.close(done));
  return `http://127.0.0.1:${port}`;
}

function sink() {
  let text = '';
  return { write(s) { text += s; }, get text() { return text; } };
}

/** Run one command, as the program does: wait for it when it returns a Promise. */
async function cli(argv) {
  const out = sink(); const err = sink();
  const result = run(argv, { stdout: out, stderr: err, env: {} });
  const promised = typeof result?.then === 'function';
  const code = promised ? await result : result;
  return { code, out: out.text, err: err.text, promised };
}

const ARTICLE = (base) => `<meta type=article>\n<title | Trees>\n</meta>\n\n<config citation-style=${base}/square.csl />\n\n` +
  `First <cite @birch2002>, then <cite @ash2001>.\n\n<bibliography />\n\n<data>\n<library src="${base}/refs.bib" />\n</data>\n`;
const fetchedNotes = (err) => err.split('\n').filter((l) => /fetched from the web/.test(l));
const citesOf = (html) => [...html.matchAll(/<cite class="cite"[^>]*>([\s\S]*?)<\/cite>/g)].map((m) => m[1].replace(/<[^>]+>/g, '').trim());

const CASES = [];
const test = (name, fn) => CASES.push([name, fn]);
let server;

test('render fetches the library and the style it names, once each, and says so', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  writeFileSync(join(dir, 'doc.emd'), ARTICLE(server.base));
  server.hits.clear();
  const r = await cli(['render', join(dir, 'doc.emd'), '-o', join(dir, 'doc.html')]);
  assert.equal(r.code, 0, r.err);
  const html = readFileSync(join(dir, 'doc.html'), 'utf8');
  assert.deepEqual(citesOf(html.slice(html.indexOf('<article-body'), html.indexOf('</article-body>'))), ['[1]', '[2]'], 'the style file and the library, fetched');
  assert.deepEqual(fetchedNotes(r.err).length, 2, `one note for each address:\n${r.err}`);
  assert.match(r.err, new RegExp(`fetched from the web: ${server.base}/refs\\.bib`));
  assert.deepEqual([server.hits.get('/refs.bib'), server.hits.get('/square.csl')], [1, 1], 'each address fetched once');
});

test('build of an article fetches them too, and writes the page with them', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  writeFileSync(join(dir, 'doc.emd'), ARTICLE(server.base));
  server.hits.clear();
  const r = await cli(['build', join(dir, 'doc.emd'), '-o', join(dir, 'doc.html')]);
  assert.equal(r.code, 0, r.err);
  const html = readFileSync(join(dir, 'doc.html'), 'utf8');
  assert.deepEqual(citesOf(html.slice(html.indexOf('<article-body'), html.indexOf('</article-body>'))), ['[1]', '[2]'], r.err);
  assert.match(html, /Bark of the Birch/);
  assert.equal(fetchedNotes(r.err).length, 2, r.err);
  assert.deepEqual([server.hits.get('/refs.bib'), server.hits.get('/square.csl')], [1, 1]);
});

test('build of a book fetches the master\'s library, on one page and cut into pages', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  writeFileSync(join(dir, 'one.emd'), '<meta type=book-part title="One" />\n\nCites <cite @ash2001>.\n');
  writeFileSync(join(dir, 'two.emd'), '<meta type=book-part title="Two" />\n\nCites <cite @birch2002>.\n');
  // The book writes its list, titled, so that it is a part of its own: Enscribe adds none (reply 39-87; reply 39-100).
  writeFileSync(join(dir, 'book.emd'), `<meta type=book title=Trees />\n\n<chapter src=one.emd />\n<chapter src=two.emd />\n\n<bibliography | References>\n\n<data>\n<library src="${server.base}/refs.bib" />\n</data>\n`);
  const single = await cli(['build', join(dir, 'book.emd'), '--single-page', '-o', join(dir, 'book.html')]);
  assert.equal(single.code, 0, single.err);
  const html = readFileSync(join(dir, 'book.html'), 'utf8');
  assert.match(html, /Leaves of the Ash/, 'the list holds the fetched works');
  assert.doesNotMatch(html, /\?\?cite/, 'no citation is missing');
  assert.equal(fetchedNotes(single.err).length, 1, single.err);
  const pages = await cli(['build', join(dir, 'book.emd'), '-o', join(dir, 'pages')]);
  assert.equal(pages.code, 0, pages.err);
  const written = readdirSync(join(dir, 'pages'), { recursive: true }).filter((f) => String(f).endsWith('.html'));
  const all = written.map((f) => readFileSync(join(dir, 'pages', String(f)), 'utf8')).join('\n');
  assert.doesNotMatch(all, /\?\?cite/, 'no chapter page shows a citation as missing');
  assert.match(all, /Ash, 2001/);
  assert.match(all, /Birch, 2002/);
  // The book's list is a page of its own (#764; book-navigation.md, "Pagination"), which holds the fetched works.
  assert.match(readFileSync(join(dir, 'pages', 'references.html'), 'utf8'), /Leaves of the Ash/, `pages: ${written.join(', ')}`);
});

test('export to LaTeX fetches the library, and writes its works beside the file', async () => {
  if (!hasPandoc()) throw new Error('Pandoc is needed for export: run the suite under Pandoc 3.10');
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  writeFileSync(join(dir, 'doc.emd'), ARTICLE(server.base));
  server.hits.clear();
  const r = await cli(['export', join(dir, 'doc.emd'), '--to', 'latex', '-o', join(dir, 'doc.tex')]);
  assert.equal(r.code, 0, r.err);
  assert.ok(existsSync(join(dir, 'doc.bib')), 'the library is written beside the file');
  assert.match(readFileSync(join(dir, 'doc.bib'), 'utf8'), /ash2001/);
  assert.match(readFileSync(join(dir, 'doc.tex'), 'utf8'), /style=vancouver/, 'the numbered style file, fetched, is exported as its form');
  assert.equal(fetchedNotes(r.err).length, 2, r.err);
});

test('export to JATS fetches the library, and writes its works as references (#611)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  writeFileSync(join(dir, 'doc.emd'), ARTICLE(server.base));
  const r = await cli(['export-jats', join(dir, 'doc.emd'), '-o', join(dir, 'doc.xml')]);
  assert.equal(r.code, 0, r.err);
  const xml = readFileSync(join(dir, 'doc.xml'), 'utf8');
  assert.match(xml, /Leaves of the Ash|Ash/, xml.slice(0, 400));
  assert.match(xml, /<ref\b/, 'the works are references');
  assert.equal(fetchedNotes(r.err).length, 2, r.err);
});

test('an address nothing listens on: the file is said once, the page is written, and the command ends with 0', async () => {
  const dead = await deadAddress();
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  writeFileSync(join(dir, 'doc.emd'), ARTICLE(dead));
  const r = await cli(['build', join(dir, 'doc.emd'), '-o', join(dir, 'doc.html')]);
  assert.equal(r.code, 0, r.err);
  assert.ok(existsSync(join(dir, 'doc.html')), 'the page is written');
  assert.equal(fetchedNotes(r.err).length, 0, 'nothing was fetched');
  assert.match(r.err, new RegExp(`could not load library source "${dead}/refs\\.bib": fetch failed`), r.err);
  assert.match(r.err, new RegExp(`citation-style="${dead}/square\\.csl": the file could not be read: fetch failed; the default, apa, applies`), r.err);
});

test('a part named by a web address is not read, and the run says the rule, not "file not found" (#1050)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  writeFileSync(join(dir, 'doc.emd'), `Opening words.\n\n<include src=${server.base}/part.emd />\n\n<section src=${server.base}/part.emd | From the web>\n\nClosing words.\n`);
  server.hits.clear();
  for (const argv of [['render', join(dir, 'doc.emd'), '-o', join(dir, 'doc.html')], ['build', join(dir, 'doc.emd'), '--live', '-o', join(dir, 'live')]]) {
    // A live folder's build says its lines with console.warn.
    const warned = [];
    const warn = console.warn;
    console.warn = (m) => warned.push(String(m));
    let r;
    try { r = await cli(argv); } finally { console.warn = warn; }
    const said = [r.err, ...warned].join('\n');
    assert.equal(r.code, 0, `${argv[0]}: ${said}`);
    assert.equal(server.hits.get('/part.emd') ?? 0, 0, `${argv.join(' ')}: the part is not asked for`);
    assert.doesNotMatch(said, /file not found/, `${argv.join(' ')}: not "file not found": ${said}`);
  }
  const r = await cli(['render', join(dir, 'doc.emd'), '-o', join(dir, 'doc.html')]);
  assert.equal(r.err.split('\n').filter((l) => l.includes(PART_NOT_READ)).length, 2, `the rule, once for each part: ${r.err}`);
  const html = readFileSync(join(dir, 'doc.html'), 'utf8');
  assert.doesNotMatch(html, /Words from the web/, 'the part is not on the page');
  assert.match(html, /Opening words\.[\s\S]*Closing words\./, 'the rest of the page is');
});

test('a website\'s page named by a web address shows the failed page with the rule, on both builds (#1050)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  writeFileSync(join(dir, 'index.emd'), `<meta type=website>\n<title | Trees>\n</meta>\n\n<nav>\n<item src="home.emd" +homepage | Home>\n<item src="${server.base}/page.emd" | From the web>\n</nav>\n`);
  writeFileSync(join(dir, 'home.emd'), 'The home page.\n');
  server.hits.clear();
  const built = await cli(['build', join(dir, 'index.emd'), '-o', join(dir, 'site')]);
  assert.equal(built.code, 0, built.err);
  assert.equal(server.hits.get('/page.emd') ?? 0, 0, 'the page is not asked for');
  const failed = readFileSync(join(dir, 'site', 'from-the-web', 'index.html'), 'utf8');
  assert.match(failed, new RegExp(PART_NOT_READ), `the failed page says the rule:\n${failed.slice(0, 400)}`);
  assert.doesNotMatch(built.err, /file not found/, built.err);
  // A live folder's build says its lines with console.warn, as it says a file that is not there.
  const warned = [];
  const warn = console.warn;
  console.warn = (m) => warned.push(String(m));
  let live;
  try { live = await cli(['build', join(dir, 'index.emd'), '--live', '-o', join(dir, 'live')]); } finally { console.warn = warn; }
  const said = [live.err, ...warned].join('\n');
  assert.equal(live.code, 0, said);
  assert.equal(server.hits.get('/page.emd') ?? 0, 0, 'the live copy does not ask for it either');
  assert.match(said, new RegExp(PART_NOT_READ), `the live copy says the rule: ${said}`);
  assert.doesNotMatch(said, /file not found/, said);
});

test('a web page that answers a name ending in .csv is not read as the table, and the run says why (#1050)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  writeFileSync(join(dir, 'doc.emd'), `The yields:\n\n<table csv src=${server.base}/yields.csv />\n`);
  const r = await cli(['render', join(dir, 'doc.emd'), '-o', join(dir, 'doc.html')]);
  assert.equal(r.code, 0, r.err);
  const html = readFileSync(join(dir, 'doc.html'), 'utf8');
  assert.doesNotMatch(html, /<td>[^<]*(DOCTYPE|lang=)/, 'no piece of the web page stands in a cell');
  assert.match(r.err, /gave a web page, not the file/, `the run says why: ${r.err}`);
});

test('a one-file page carries a picture it shows by a web address, and needs no network (#1050)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  writeFileSync(join(dir, 'doc.emd'), `A heron:\n\n<fig src="${server.base}/heron.png" | A heron.>\n`);
  server.hits.clear();
  const r = await cliHeard(['build', join(dir, 'doc.emd'), '--single-file', '--assets', 'inlined', '-o', join(dir, 'one.html')]);
  assert.equal(r.code, 0, r.said);
  assert.equal(server.hits.get('/heron.png'), 1, 'the picture is fetched once');
  const carried = blockOf(readFileSync(join(dir, 'one.html'), 'utf8'), 'enscribe-files') ?? {};
  assert.equal(carried[`${server.base}/heron.png`]?.b64, PNG.toString('base64'), `the page carries the picture under its address: ${Object.keys(carried)}`);
  assert.match(r.said, /It needs no network\./, r.said);
});

test('a picture whose address answers with a web page is not carried, and the build says the page needs the network for it (#1050)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  writeFileSync(join(dir, 'doc.emd'), `A picture:\n\n<fig src="${server.base}/page.png" | Not a picture.>\n\n<fig src="${server.base}/long.png" | Nor this.>\n`);
  const r = await cliHeard(['build', join(dir, 'doc.emd'), '--single-file', '--assets', 'inlined', '-o', join(dir, 'one.html')]);
  assert.equal(r.code, 0, r.said);
  const carried = blockOf(readFileSync(join(dir, 'one.html'), 'utf8'), 'enscribe-files') ?? {};
  assert.equal(carried[`${server.base}/page.png`], undefined, 'not carried');
  // The check reads the whole answer: a comment before the page's first tag that runs past 512 bytes (reply 42-64).
  assert.equal(carried[`${server.base}/long.png`], undefined, `a page with a long comment first is not carried either: ${Object.keys(carried)}`);
  assert.match(r.said, new RegExp(`It needs the network for the 2 files it names on the web and does not hold: ${server.base}/page\\.png, ${server.base}/long\\.png`), r.said);
  assert.doesNotMatch(r.said, /It needs no network/, r.said);
});

test('a live folder holds each file its build fetched, and says it fetched them (#1050)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  writeFileSync(join(dir, 'doc.emd'), ARTICLE(server.base));
  server.hits.clear();
  const r = await cliHeard(['build', join(dir, 'doc.emd'), '--live', '-o', join(dir, 'live')]);
  assert.equal(r.code, 0, r.said);
  const held = blockOf(readFileSync(join(dir, 'live', 'index.html'), 'utf8'), 'enscribe-held') ?? {};
  assert.deepEqual(Object.keys(held).sort(), [`${server.base}/refs.bib`, `${server.base}/square.csl`], `the page holds both: ${Object.keys(held)}`);
  assert.equal(Buffer.from(held[`${server.base}/refs.bib`].b64, 'base64').toString('utf8'), BIB, 'as fetched');
  assert.equal(fetchedNotes(r.err).length, 2, `the build notes each address it fetched, once: ${r.err}`);
  assert.match(r.out, /the 2 files it fetched from the web \(in index\.html\)/, `its words say the folder holds them: ${r.out}`);
  assert.equal(server.hits.get('/refs.bib'), 1, 'fetched once');
});

test('a one-file page of a document whose only part is named by a web address is editable (#1050)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  writeFileSync(join(dir, 'doc.emd'), `Words.\n\n<include src=${server.base}/part.emd />\n`);
  const r = await cliHeard(['build', join(dir, 'doc.emd'), '--single-file', '-o', join(dir, 'one.html')]);
  assert.equal(r.code, 0, r.said);
  assert.doesNotMatch(r.said, /read-only|kept in \d+ files?/, `the part holds nothing, so the page is one file: ${r.said}`);
});

test('a command does not fetch an address with no scheme, and says why in the reader\'s words (reply 42-64)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  const bare = server.base.replace(/^https?:/, '');   // `//127.0.0.1:…`: `//` and a host, with no scheme
  writeFileSync(join(dir, 'doc.emd'), `First <cite @birch2002>.\n\n<bibliography />\n\n<fig src="${bare}/heron.png" | A heron.>\n\n<data>\n<library src="${bare}/refs.bib" />\n</data>\n`);
  server.hits.clear();
  const r = await cli(['render', join(dir, 'doc.emd'), '-o', join(dir, 'doc.html')]);
  assert.equal(r.code, 0, r.err);
  assert.match(r.err, new RegExp(`could not load library source "${bare}/refs\\.bib": a command cannot fetch an address without its scheme: write it with one, as https://`), `the library's line says why: ${r.err}`);
  assert.doesNotMatch(r.err, /Failed to parse URL/, `not Node's words: ${r.err}`);
  const one = await cliHeard(['build', join(dir, 'doc.emd'), '--single-file', '--assets', 'inlined', '-o', join(dir, 'one.html')]);
  assert.match(one.said, new RegExp(`${bare}/heron\\.png[^\\n]*a command cannot fetch an address without its scheme`), `the picture's line says why: ${one.said}`);
  assert.equal(server.hits.get('/refs.bib') ?? 0, 0, 'nothing is asked of the server');
  assert.equal(server.hits.get('/heron.png') ?? 0, 0, 'nor for the picture');
});

test('an XML declaration is skipped: a CSL style called a web page is read, an XHTML page at a table\'s address is not (reply 42-66)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  writeFileSync(join(dir, 'doc.emd'), `<config citation-style=${server.base}/html-typed.csl />\n\nFirst <cite @birch2002>.\n\n<bibliography />\n\n<table csv src="${server.base}/xhtml.csv" />\n\n<data>\n<library src="${server.base}/refs.bib" />\n</data>\n`);
  const r = await cli(['render', join(dir, 'doc.emd'), '-o', join(dir, 'doc.html')]);
  assert.equal(r.code, 0, r.err);
  const html = readFileSync(join(dir, 'doc.html'), 'utf8');
  assert.deepEqual(citesOf(html.slice(html.indexOf('<article-body'), html.indexOf('</article-body>'))), ['[1]'], `the style is read, though its server calls it a web page: ${r.err}`);
  assert.match(r.err, new RegExp(`${server.base}/xhtml\\.csv[^\\n]*the address gave a web page, not the file`), `the XHTML page is not read as the table: ${r.err}`);
  assert.ok(!html.includes('About yields.csv'), 'no piece of the page lands in a table cell');
});

test('a server program that sends a library and calls it a web page has it read (reply 42-63)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  writeFileSync(join(dir, 'doc.emd'), `First <cite @birch2002>.\n\n<bibliography />\n\n<data>\n<library src="${server.base}/export.php?format=bibtex" />\n</data>\n`);
  const r = await cli(['render', join(dir, 'doc.emd'), '-o', join(dir, 'doc.html')]);
  assert.equal(r.code, 0, r.err);
  assert.doesNotMatch(r.err, /gave a web page/, `what came back is not a web page: ${r.err}`);
  assert.match(readFileSync(join(dir, 'doc.html'), 'utf8'), /Bark of the Birch/, 'the library is read');
});

test('a document that names no web address is read once, as before, and nothing is fetched', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  writeFileSync(join(dir, 'doc.emd'), '<meta type=article>\n<title | Plain>\n</meta>\n\nNo web here.\n');
  server.hits.clear();
  const r = await cli(['build', join(dir, 'doc.emd'), '-o', join(dir, 'doc.html')]);
  assert.equal(r.code, 0, r.err);
  assert.equal(r.promised, false, 'the command ends without waiting for any fetch');
  assert.equal(server.hits.size, 0);
});

// ── What the review of the branch found (review 1) ──────────────────────────────────────────────

// ── The second part (#761, the second part of #944) ──────────────────────────────────────────────

/** A website of two pages, each citing from the library at `base`; its main file names no library. */
function website(dir, base, { editable = false } = {}) {
  writeFileSync(join(dir, 'index.emd'), `<meta type=website>\n<title|Trees online>\n</meta>\n\n${editable ? '<config editable />\n\n' : ''}`
    + '<nav>\n<item src="ash" +homepage | Ash>\n<item src="birch" | Birch>\n</nav>\n');
  for (const [name, key] of [['ash', 'ash2001'], ['birch', 'birch2002']]) {
    writeFileSync(join(dir, `${name}.emd`), `<meta type=article slug=${name}>\n<title|${name}>\n</meta>\n\nAs <cite @${key}> shows.\n\n`
      + `<data>\n<library src="${base}/refs.bib" />\n</data>\n`);
  }
}
const pageCites = (html) => citesOf(html.slice(html.indexOf('<article-body'), html.indexOf('</article-body>')));
/** The files a one-file page carries, by name, as text. */
const carriedOf = (html) => {
  const block = /<script type="application\/json" id="enscribe-files">([\s\S]*?)<\/script>/.exec(html);
  return block ? Object.fromEntries(Object.entries(JSON.parse(block[1])).map(([name, f]) => [name, Buffer.from(f.b64, 'base64').toString('utf8')])) : {};
};

test('a website\'s build fetches for every page, each address once for the whole site, and says so once (#761)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  website(dir, server.base);
  server.hits.clear();
  const r = await cli(['build', join(dir, 'index.emd'), '-o', join(dir, 'out')]);
  assert.equal(r.code, 0, r.err);
  assert.equal(r.promised, true, 'the build waits for its fetch');
  assert.deepEqual(pageCites(readFileSync(join(dir, 'out', 'index.html'), 'utf8')), ['(Ash, 2001)'], `the home page's citation, from the fetched library\n${r.err}`);
  assert.deepEqual(pageCites(readFileSync(join(dir, 'out', 'birch', 'index.html'), 'utf8')), ['(Birch, 2002)'], 'the second page\'s too');
  assert.equal(server.hits.get('/refs.bib'), 1, 'one fetch for the two pages');
  assert.equal(fetchedNotes(r.err).length, 1, `one note for the address, for the whole site:\n${r.err}`);
  assert.doesNotMatch(r.err, /async render|could not load/, 'no page says the library could not be loaded');
});

test('a website whose main file names the library: its run is given the text too, and says only that it was fetched (review)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  website(dir, server.base);
  writeFileSync(join(dir, 'index.emd'), `${readFileSync(join(dir, 'index.emd'), 'utf8')}\n<data>\n<library src="${server.base}/refs.bib" />\n</data>\n`);
  server.hits.clear();
  const r = await cli(['build', join(dir, 'index.emd'), '-o', join(dir, 'out')]);
  assert.equal(r.code, 0, r.err);
  assert.equal(server.hits.get('/refs.bib'), 1, 'one fetch for the main file and the pages');
  assert.equal(fetchedNotes(r.err).length, 1, `one note:\n${r.err}`);
  assert.doesNotMatch(r.err, /could not load|does not fetch/, `no run says it could not load the file:\n${r.err}`);
});

test('a website page\'s own list shows the note, on the page that first read the address (review)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  website(dir, server.base);
  const r = await cli(['build', join(dir, 'index.emd'), '-o', join(dir, 'out')]);
  assert.equal(r.code, 0, r.err);
  const listOf = (path) => (readFileSync(path, 'utf8').match(/<script data-enscribe-diagnostics>[\s\S]*?<\/script>/) ?? [''])[0];
  assert.match(listOf(join(dir, 'out', 'index.html')), /"kind":"read:fetched","info":true/, 'the home page, which read it first, lists the note');
  assert.doesNotMatch(listOf(join(dir, 'out', 'birch', 'index.html')), /read:fetched/, 'the second page does not: the note is said once for the site');
});

test('a website whose first page keeps quiet: the note is said on the next page that read the address (review)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  website(dir, server.base);
  writeFileSync(join(dir, 'ash.emd'), readFileSync(join(dir, 'ash.emd'), 'utf8').replace('</meta>\n', '</meta>\n\n<config quiet />\n'));
  const r = await cli(['build', join(dir, 'index.emd'), '-o', join(dir, 'out')]);
  assert.equal(r.code, 0, r.err);
  assert.equal(fetchedNotes(r.err).length, 1, `the note, once, from the page that does not keep quiet:\n${r.err}`);
  assert.match(r.err, /birch\.emd/, r.err);
});

test('a website\'s build with no web address reads once, and nothing waits', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  writeFileSync(join(dir, 'index.emd'), '<meta type=website>\n<title|S>\n</meta>\n\n<nav>\n<item src="page" +homepage | Page>\n</nav>\n');
  writeFileSync(join(dir, 'page.emd'), '<meta type=article>\n<title|Page>\n</meta>\n\nWords.\n');
  server.hits.clear();
  const r = await cli(['build', join(dir, 'index.emd'), '-o', join(dir, 'out')]);
  assert.equal(r.code, 0, r.err);
  assert.equal(r.promised, false, 'nothing waits');
  assert.equal(server.hits.size, 0, 'nothing is fetched');
});

test('an editable website publishes the fetched text with each page\'s other files', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  website(dir, server.base, { editable: true });
  const r = await cli(['build', join(dir, 'index.emd'), '-o', join(dir, 'out')]);
  assert.equal(r.code, 0, r.err);
  const published = JSON.parse(readFileSync(join(dir, 'out', 'birch', 'enscribe-source.json'), 'utf8'));
  assert.equal(published.files[`${server.base}/refs.bib`], BIB, 'the page\'s published files hold the fetched text, by its address');
});

test('a one-file page carries the fetched text under its address, and the build says it fetched it', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  writeFileSync(join(dir, 'doc.emd'), ARTICLE(server.base));
  server.hits.clear();
  const r = await cli(['build', join(dir, 'doc.emd'), '--single-file', '-o', join(dir, 'one.html')]);
  assert.equal(r.code, 0, r.err);
  const carried = carriedOf(readFileSync(join(dir, 'one.html'), 'utf8'));
  assert.equal(carried[`${server.base}/refs.bib`], BIB, 'the library, carried by its address');
  assert.equal(carried[`${server.base}/square.csl`], CSL, 'the style file, carried by its address');
  assert.deepEqual([server.hits.get('/refs.bib'), server.hits.get('/square.csl')], [1, 1], 'each fetched once');
  assert.equal(fetchedNotes(r.err).length, 2, `one note for each address:\n${r.err}`);
});

test('a one-file page that carries a fetched library shows its citations with the network blocked (Tier 2)', async () => {
  const driver = await detectDriver();
  const chromium = driver && /-core$/.test(driver.name) ? findChromium() : undefined;
  if (!driver || (/-core$/.test(driver.name) && !chromium)) {
    console.log('  SKIP (no browser): left for a human: open a one-file page built from a document whose library is on the web, with the network off, and check that its citations show');
    return;
  }
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  writeFileSync(join(dir, 'doc.emd'), ARTICLE(server.base));
  const r = await cli(['build', join(dir, 'doc.emd'), '--single-file', '--assets', 'inlined', '-o', join(dir, 'one.html')]);
  assert.equal(r.code, 0, r.err);
  const browser = await openBrowser(driver, chromium);
  try {
    const page = await browser.page(/* offline */ true);
    await page.goto(pathToFileURL(join(dir, 'one.html')).href);
    await page.waitFor('cite.cite, cite.cite-error', 10000);
    const shown = await page.eval(() => [...document.querySelectorAll('article-body cite')].map((c) => `${c.className}: ${c.textContent.trim()}`));
    assert.deepEqual(shown, ['cite: [1]', 'cite: [2]'], 'offline, the citations come from the carried style and library');
  } finally {
    await browser.close();
  }
});

test('a one-file page whose fetch fails says so once, and carries nothing for it (review)', async () => {
  const dead = await deadAddress();
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  writeFileSync(join(dir, 'doc.emd'), ARTICLE(dead));
  // A one-file build says its warnings with console.warn, as it says a file that is not there.
  const warned = [];
  const consoleWarn = console.warn;
  console.warn = (m) => warned.push(String(m));
  let r;
  try { r = await cli(['build', join(dir, 'doc.emd'), '--single-file', '-o', join(dir, 'one.html')]); } finally { console.warn = consoleWarn; }
  assert.equal(r.code, 0, r.err);
  for (const name of ['refs.bib', 'square.csl']) {
    const said = warned.filter((l) => l.includes(`${dead}/${name}`) && /fetch failed/.test(l));
    assert.equal(said.length, 1, `${name}: said once, with the reader's reason:\n${warned.join('\n')}`);
  }
  assert.deepEqual(Object.keys(carriedOf(readFileSync(join(dir, 'one.html'), 'utf8'))), [], 'nothing is carried for an address it could not fetch');
});

test('a website\'s live folder holds the fetched text, fetched once for the site, which every page reads first (#1066)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  website(dir, server.base);
  server.hits.clear();
  const r = await cli(['build', join(dir, 'index.emd'), '--live', '-o', join(dir, 'live')]);
  assert.equal(r.code, 0, r.err);
  const shell = readFileSync(join(dir, 'live', 'index.html'), 'utf8');
  const block = /<script type="application\/json" id="enscribe-held">([\s\S]*?)<\/script>/.exec(shell);
  assert.ok(block, `the folder's page has a block of held files:\n${shell.slice(0, 300)}`);
  const held = Object.fromEntries(Object.entries(JSON.parse(block[1])).map(([name, f]) => [name, Buffer.from(f.b64, 'base64').toString('utf8')]));
  assert.equal(held[`${server.base}/refs.bib`], BIB, 'it holds the library its pages fetched, under the address they name');
  assert.equal(server.hits.get('/refs.bib'), 1, 'one fetch for the two pages');
  assert.equal(fetchedNotes(r.err).length, 1, `one note for the address, for the whole site:\n${r.err}`);
});

test('a website\'s live folder holds what a page written in the menu, and the menu\'s text after an item, fetch (#1066, review)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  writeFileSync(join(dir, 'index.emd'), '<meta type=website>\n<title|Trees online>\n</meta>\n\n<nav>\n<item src="ash" +homepage | Ash>\n\n'
    + `The ash page, from the menu.\n\n<table csv src="${server.base}/rows.csv" />\n\n`
    + `<item | Notes>\n\nNotes cite <cite @ash2001>.\n\n<data>\n<library src="${server.base}/refs.bib" />\n</data>\n</nav>\n`);
  writeFileSync(join(dir, 'ash.emd'), '<meta type=article slug=ash>\n<title|Ash>\n</meta>\n\nThe ash page.\n');
  const r = await cliHeard(['build', join(dir, 'index.emd'), '--live', '-o', join(dir, 'live')]);
  assert.equal(r.code, 0, r.said);
  const block = /<script type="application\/json" id="enscribe-held">([\s\S]*?)<\/script>/.exec(readFileSync(join(dir, 'live', 'index.html'), 'utf8'));
  const held = block ? Object.keys(JSON.parse(block[1])) : [];
  assert.ok(held.includes(`${server.base}/refs.bib`), `the library a page written in the menu names is held (${held.join(', ')})`);
  assert.match(r.said, new RegExp(`ash\\.emd names ${server.base.replace(/[.]/g, '\\.')}/rows\\.csv: .*the folder does not hold it`), `the table the menu's text after the item names, which no server has, is said once with the page that reads it:\n${r.said}`);
});

test('a website\'s one-file copy carries the fetched text too, fetched once for the site and the copy', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  website(dir, server.base);
  server.hits.clear();
  const r = await cli(['build', join(dir, 'index.emd'), '-o', join(dir, 'out'), '--site-url', 'https://trees.example', '--one-file', 'birch']);
  assert.equal(r.code, 0, r.err);
  const copy = readdirSync(join(dir, 'out'), { recursive: true }).find((p) => /birch.*\.html$/.test(p) && !/index\.html$/.test(p));
  assert.ok(copy, `the copy is written: ${readdirSync(join(dir, 'out'), { recursive: true }).join(', ')}`);
  assert.equal(carriedOf(readFileSync(join(dir, 'out', copy), 'utf8'))[`${server.base}/refs.bib`], BIB, 'the copy carries the library');
  assert.equal(server.hits.get('/refs.bib'), 1, 'one fetch for the site and its copy');
});

test('a website\'s one-file copy carries a picture its page shows by a web address, fetched once (#1050)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  writeFileSync(join(dir, 'index.emd'), '<meta type=website>\n<title|Herons online>\n</meta>\n\n<nav>\n<item src="home" +homepage | Home>\n<item src="heron" | Heron>\n</nav>\n');
  writeFileSync(join(dir, 'home.emd'), '<meta type=article slug=home>\n<title|home>\n</meta>\n\nThe home page.\n');
  writeFileSync(join(dir, 'heron.emd'), `<meta type=article slug=heron>\n<title|heron>\n</meta>\n\nA heron:\n\n<fig src="${server.base}/heron.png" | A heron.>\n`);
  server.hits.clear();
  const r = await cliHeard(['build', join(dir, 'index.emd'), '-o', join(dir, 'out'), '--site-url', 'https://herons.example', '--one-file', 'heron']);
  assert.equal(r.code, 0, r.said);
  const copy = readdirSync(join(dir, 'out'), { recursive: true }).find((p) => /heron.*\.html$/.test(p) && !/index\.html$/.test(p));
  assert.ok(copy, `the copy is written: ${readdirSync(join(dir, 'out'), { recursive: true }).join(', ')}`);
  const carried = blockOf(readFileSync(join(dir, 'out', copy), 'utf8'), 'enscribe-files') ?? {};
  assert.equal(carried[`${server.base}/heron.png`]?.b64, PNG.toString('base64'), `the copy carries the picture: ${Object.keys(carried)}`);
  assert.equal(server.hits.get('/heron.png'), 1, 'fetched once');
  assert.equal(fetchedNotes(r.err).length, 1, `the build notes it fetched it: ${r.err}`);
});

test('a website\'s one-file copies say their lines once, and are not made again for their pictures (#1050, review)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  writeFileSync(join(dir, 'index.emd'), '<meta type=website>\n<title|Herons online>\n</meta>\n\n<nav>\n<item src="home" +homepage | Home>\n<item src="heron" | Heron>\n</nav>\n');
  writeFileSync(join(dir, 'home.emd'), '<meta type=article slug=home>\n<title|home>\n</meta>\n\nThe home page.\n');
  writeFileSync(join(dir, 'heron.emd'), `<meta type=article slug=heron>\n<title|heron>\n</meta>\n\n<fig src="${server.base}/heron.png" | A heron.>\n\n<fig src="gone.png" | Not there.>\n`);
  const r = await cliHeard(['build', join(dir, 'index.emd'), '-o', join(dir, 'out'), '--site-url', 'https://herons.example', '--one-file', 'heron']);
  assert.equal(r.code, 0, r.said);
  const gone = r.said.split('\n').filter((l) => /names gone\.png/.test(l));
  assert.equal(gone.length, 1, `the copy's line of a missing picture, once:\n${r.said}`);
});

test('a picture a server sends as text is carried as a picture; a picture in PDF is not carried, and the build says why (#1050, review)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  writeFileSync(join(dir, 'doc.emd'), `<fig src="${server.base}/raw.png" | Sent as text.>\n\n<fig src="${server.base}/plot.pdf" | A plot in PDF.>\n`);
  const r = await cliHeard(['build', join(dir, 'doc.emd'), '--single-file', '--assets', 'inlined', '-o', join(dir, 'one.html')]);
  assert.equal(r.code, 0, r.said);
  const carried = blockOf(readFileSync(join(dir, 'one.html'), 'utf8'), 'enscribe-files') ?? {};
  assert.equal(carried[`${server.base}/raw.png`]?.mime, 'image/png', `typed by its ending: ${JSON.stringify(carried[`${server.base}/raw.png`]?.mime)}`);
  assert.equal(carried[`${server.base}/plot.pdf`], undefined, 'a picture in PDF is not carried: no browser shows it as a picture');
  assert.match(r.said, new RegExp(`${server.base}/plot\\.pdf: .*not a picture`), `the build says why: ${r.said}`);
  assert.match(r.said, new RegExp(`It needs the network for the 1 file it names on the web and does not hold: ${server.base}/plot\\.pdf`), r.said);
});

test('a live folder says each file it could not fetch, and its words name it (#1050, review)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  writeFileSync(join(dir, 'doc.emd'), `Cites <cite @ash2001>.\n\n<data>\n<library src="${server.base}/gone.bib" />\n</data>\n`);
  const r = await cliHeard(['build', join(dir, 'doc.emd'), '--live', '--assets', 'inlined', '-o', join(dir, 'live')]);
  assert.equal(r.code, 0, r.said);
  assert.equal(r.said.split('\n').filter((l) => l.includes(`${server.base}/gone.bib`) && /file not found/.test(l)).length, 1, `said once, in the reader's words:\n${r.said}`);
  assert.match(r.said, new RegExp(`it needs the network for the 1 file it names on the web and does not hold: ${server.base}/gone\\.bib`), r.said);
});

test('a picture\'s note follows the document\'s <config quiet> (#1050, review)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  writeFileSync(join(dir, 'doc.emd'), `<config quiet />\n\n<fig src="${server.base}/heron.png" | A heron.>\n`);
  const r = await cliHeard(['build', join(dir, 'doc.emd'), '--single-file', '-o', join(dir, 'one.html')]);
  assert.equal(r.code, 0, r.said);
  assert.equal(fetchedNotes(r.err).length, 0, `a quiet document's build notes nothing: ${r.err}`);
});

test('the note follows the document\'s <config quiet>, in every command (review 3)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  writeFileSync(join(dir, 'doc.emd'), ARTICLE(server.base).replace('<config citation-style=', '<config quiet />\n\n<config citation-style='));
  for (const argv of [['render', join(dir, 'doc.emd'), '-o', join(dir, 'r.html')], ['build', join(dir, 'doc.emd'), '-o', join(dir, 'b.html')],
    ['export-jats', join(dir, 'doc.emd'), '-o', join(dir, 'j.xml')]]) {
    const r = await cli(argv);
    assert.equal(r.code, 0, `${argv[0]}: ${r.err}`);
    assert.equal(r.err, '', `${argv[0]}: a quiet document says nothing, the note included (got ${JSON.stringify(r.err)})`);
  }
});

test('the page\'s own list shows the note as a note, with console.info (review 3)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  writeFileSync(join(dir, 'doc.emd'), ARTICLE(server.base));
  const r = await cli(['render', join(dir, 'doc.emd'), '-o', join(dir, 'doc.html')]);
  assert.equal(r.code, 0, r.err);
  const script = (readFileSync(join(dir, 'doc.html'), 'utf8').match(/<script data-enscribe-diagnostics>[\s\S]*?<\/script>/) ?? [''])[0];
  assert.match(script, /"message":"fetched from the web: [^"]+"(,"file":"[^"]*")?,"kind":"read:fetched","info":true/, script.slice(0, 600));
  assert.match(script, /console\.info/, 'the page\'s script has a channel for a note');
});

test('every command that reads a document with no web address reads it once, and nothing waits (review 7)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  writeFileSync(join(dir, 'doc.emd'), '<meta type=article>\n<title | Plain>\n</meta>\n\nNo web here.\n');
  const commands = [['render', join(dir, 'doc.emd'), '-o', join(dir, 'r.html')], ['export-jats', join(dir, 'doc.emd'), '-o', join(dir, 'j.xml')],
    ['export-jats', join(dir, 'doc.emd'), '--package', '-o', join(dir, 'pkg')]];
  if (hasPandoc()) commands.push(['export', join(dir, 'doc.emd'), '--to', 'quarto', '-o', join(dir, 'q.qmd')]);
  for (const argv of commands) {
    const r = await cli(argv);
    assert.equal(r.code, 0, `${argv.join(' ')}: ${r.err}`);
    assert.equal(r.promised, false, `${argv[0]}: nothing waits`);
  }
});

test('export to Quarto and the JATS package fetch too, and --quiet says nothing on the waiting path (review 7)', async () => {
  if (!hasPandoc()) throw new Error('Pandoc is needed for export: run the suite under Pandoc 3.10');
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-fetch-'));
  writeFileSync(join(dir, 'doc.emd'), ARTICLE(server.base));
  const quarto = await cli(['export', join(dir, 'doc.emd'), '--to', 'quarto', '-o', join(dir, 'doc.qmd')]);
  assert.equal(quarto.code, 0, quarto.err);
  assert.match(readFileSync(join(dir, 'doc.bib'), 'utf8'), /birch2002/, 'the fetched works, beside the Quarto file');
  const pkg = await cli(['export-jats', join(dir, 'doc.emd'), '--package', '-o', join(dir, 'pkg')]);
  assert.equal(pkg.code, 0, pkg.err);
  assert.match(readFileSync(join(dir, 'pkg', 'doc.xml'), 'utf8'), /<ref\b/);
  assert.equal(fetchedNotes(pkg.err).length, 2, pkg.err);
  const quiet = await cli(['build', join(dir, 'doc.emd'), '--quiet', '-o', join(dir, 'q.html')]);
  assert.equal(quiet.code, 0);
  assert.equal(quiet.err, '', `--quiet: ${JSON.stringify(quiet.err)}`);
  assert.match(readFileSync(join(dir, 'q.html'), 'utf8'), /Bark of the Birch/);
});

export async function run_tests() {
  server = await startServer();
  const failed = [];
  try {
    for (const [name, fn] of CASES) {
      try { await fn(); console.log(`PASS: ${name}`); }
      catch (err) { failed.push(name); console.log(`FAIL: ${name}\n  ${String(err.message).split('\n').join('\n  ')}`); }
    }
  } finally {
    await server.close();
  }
  if (failed.length) throw new Error(`build-fetch: ${failed.length} of ${CASES.length} cases failed`);
}
