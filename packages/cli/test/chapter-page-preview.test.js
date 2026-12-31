// A chapter's page shows a note's preview when the reader points at the note's number, as the book built as one page
// does, in a real browser: on the book built as one page per chapter, in its live folder, and on a website
// (design-page-from-its-own-tree-1.md, step 2; book-navigation.md, "What a chapter's page carries"). The chapter's
// page carries the preview's files because the compile of the chapter put them on its page; a chapter that holds no
// note brings none.
//
// Every input below was written for this test. Skipped, by the one rule for a test with no browser (#874;
// delivery-browser.mjs, browserToUse).

import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { browserToUse, openBrowser } from './delivery-browser.mjs';

const CLI = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'enscribe.js');

const BOOK = `<meta type=book>
<title | A book of mine>
</meta>

<chapter | Rivers>

Rivers run<note | A note of mine about rivers.> to the sea.

<chapter | Hills>

Hills stand still.
`;

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.emd': 'text/plain' };
const serve = async (root) => {
  const server = createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '');
    let p = join(root, rel);
    if (p.startsWith(root) && existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
    if (!p.startsWith(root) || !existsSync(p) || !statSync(p).isFile()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[extname(p)] ?? 'application/octet-stream' });
    res.end(readFileSync(p));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return server;
};

const build = (cwd, args) => {
  const r = spawnSync(process.execPath, [CLI, 'build', ...args], { cwd, encoding: 'utf8' });
  assert.equal(r.status, 0, `build ${args.join(' ')} in ${cwd}: ${r.stderr}`);
};

/** Point at the note's number, and give the preview's words, or null when none shows; and whether the page has the
 *  preview's library at all. */
const pointAtTheNote = async () => {
  const until = async (f) => { for (let i = 0; i < 150; i++) { const v = f(); if (v) return v; await new Promise((r) => setTimeout(r, 20)); } return null; };
  const marker = await until(() => document.querySelector('sup[data-note-id]'));
  const library = Boolean(await until(() => window.tippy));
  marker?.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
  const box = await until(() => document.querySelector('.tippy-box'));
  return { marker: Boolean(marker), library, preview: box ? box.textContent : null };
};

export async function run_tests() {
  const use = await browserToUse();
  if (!use) {
    console.log("SKIP: chapter-page-preview in a real browser — no browser to run in (#874).");
    console.log('      Human check: build a book with a note in a chapter, open the chapter\'s page, point at the note\'s '
      + 'number: its words show beside it.');
    return;
  }
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-chapter-preview-'));
  let browser = null;
  let server = null;
  try {
    writeFileSync(join(dir, 'book.emd'), BOOK, 'utf8');
    build(dir, ['book.emd', '-o', 'own']);
    build(dir, ['book.emd', '--live', '-o', 'live']);
    const site = join(dir, 'site');
    mkdirSync(site);
    writeFileSync(join(site, 'book.emd'), BOOK, 'utf8');
    writeFileSync(join(site, 'home.emd'), '<meta title="home" />\n\nThe home page.\n', 'utf8');
    writeFileSync(join(site, 'site.emd'), '<meta type=website>\n<title | A site>\n</meta>\n\n<nav>\n'
      + '<item src="home" +homepage | Home>\n<item src="book" | The book>\n</nav>\n', 'utf8');
    build(site, ['site.emd', '-o', 'out']);
    server = await serve(dir);
    const port = server.address().port;

    browser = await openBrowser(use.driver, use.executable);
    const faults = [];
    const surfaces = {
      'its own pages': (stem) => pathToFileURL(join(dir, 'own', `${stem}.html`)).href,
      'its live folder': (stem) => `http://127.0.0.1:${port}/live/?chapter=${stem}`,
      'a website': (stem) => pathToFileURL(join(site, 'out', `${stem}.html`)).href,
    };
    for (const [surface, url] of Object.entries(surfaces)) {
      const p = await browser.page(false);
      await p.goto(url('rivers'));
      const rivers = await p.eval(pointAtTheNote);
      if (!rivers.marker) faults.push(`${surface}: the chapter shows no note's number`);
      else if (!(rivers.preview ?? '').includes('A note of mine about rivers.')) {
        faults.push(`${surface}: pointing at the note's number shows no preview of it (got ${JSON.stringify(rivers.preview)})`);
      }
      const q = await browser.page(false);
      await q.goto(url('hills'));
      const hills = await q.eval(async () => {
        // A live folder draws the chapter after the page has loaded.
        for (let i = 0; i < 150 && !document.body.textContent.includes('Hills stand still.'); i++) await new Promise((r) => setTimeout(r, 20));
        return { shown: document.body.textContent.includes('Hills stand still.'), tippy: [...document.querySelectorAll('script')].some((s) => /tippy/i.test(s.src || s.textContent.slice(0, 2000))) };
      });
      if (!hills.shown) faults.push(`${surface}: the chapter with no note shows no words`);
      // In the live folder the engine itself holds the preview's library; a page there brings nothing of its own for it.
      if (surface !== 'its live folder' && hills.tippy) faults.push(`${surface}: the chapter with no note brings the preview's library`);
    }
    assert.deepEqual(faults, [], `a chapter's note, previewed:\n  ${faults.join('\n  ')}`);
    console.log(`PASS: chapter-page-preview — on a book built as one page per chapter, in its live folder and on a website, `
      + `pointing at a chapter's note number shows its preview in ${use.driver.name}, and a chapter with no note brings `
      + 'no preview (Tier 2)');
  } finally {
    if (browser) await browser.close();
    if (server) server.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await run_tests();
