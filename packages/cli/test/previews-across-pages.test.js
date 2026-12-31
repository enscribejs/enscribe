// A chapter's previews show what the book built as one page shows, in a real browser (design-page-from-its-own-tree-1.md,
// step 3; book-navigation.md, "What a chapter's page carries"; interpreter.md §10.2, "A place on another page"; #1107):
// - a citation's preview shows the work, from the entries the page carries hidden;
// - a cross-reference to a place in another chapter shows the place, which the preview fetches from that chapter's
//   page the first time the reader points at it, on a served book; a page opened from the disk fetches nothing, so
//   there that preview shows nothing, and the citation's still shows.
//
// Every input below was written for this test. Skipped, by the one rule for a test with no browser (#874;
// delivery-browser.mjs, browserToUse).

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { browserToUse, openBrowser } from './delivery-browser.mjs';

const CLI = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'enscribe.js');

const BOOK = `<meta type=book>
<title | A cited book>
</meta>

<chapter | Rivers>

Rivers run to the sea <cite @doe2020>. A hill's height is in <xref @eqn:height>.

<chapter | Hills>

Hills stand still, as high as this:

<display-math #eqn:height>
h = 2071
</display-math>

<bibliography | References />

<data>
<library format=bibtex |
@book{doe2020, author={Doe, Jo}, title={A River Book}, publisher={P}, year={2020}}
>
</data>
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

/** Point at `selector`, and give the words of the preview that shows, or null when none shows. */
const pointAt = async (selector) => {
  const until = async (f, n = 150) => { for (let i = 0; i < n; i++) { const v = f(); if (v) return v; await new Promise((r) => setTimeout(r, 20)); } return null; };
  await until(() => window.tippy);
  for (const box of document.querySelectorAll('.tippy-box')) box.remove();
  const el = await until(() => document.querySelector(selector));
  if (!el) return null;
  el.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
  const box = await until(() => [...document.querySelectorAll('.tippy-box')].find((b) => b.textContent.trim().length > 1));
  el.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }));
  return box ? box.textContent : null;
};

export async function run_tests() {
  const use = await browserToUse();
  if (!use) {
    console.log('SKIP: previews-across-pages in a real browser — no browser to run in (#874).');
    console.log('      Human check: build a book whose first chapter cites a work and refers to an equation in the second, serve '
      + "it, open the first chapter's page, and point at both: the work and the equation show.");
    return;
  }
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-previews-across-'));
  let browser = null;
  let server = null;
  try {
    writeFileSync(join(dir, 'book.emd'), BOOK, 'utf8');
    const r = spawnSync(process.execPath, [CLI, 'build', 'book.emd', '-o', 'own'], { cwd: dir, encoding: 'utf8' });
    assert.equal(r.status, 0, `build: ${r.stderr}`);
    server = await serve(dir);
    const port = server.address().port;
    browser = await openBrowser(use.driver, use.executable);
    const faults = [];

    // Served: both previews show.
    {
      const p = await browser.page(false);
      await p.goto(`http://127.0.0.1:${port}/own/rivers.html`);
      const cite = await p.eval(pointAt, 'cite.cite');
      const xref = await p.eval(pointAt, 'a.xref');
      if (!(cite ?? '').includes('A River Book')) faults.push(`served: pointing at the citation shows no preview of the work (got ${JSON.stringify(cite)})`);
      if (!(xref ?? '').includes('2071')) faults.push(`served: pointing at the reference to the other chapter's equation shows no preview of it (got ${JSON.stringify(xref)})`);
    }
    // Opened from the disk: the citation's preview shows; the other chapter is no page the browser fetches.
    {
      const p = await browser.page(false);
      await p.goto(pathToFileURL(join(dir, 'own', 'rivers.html')).href);
      const cite = await p.eval(pointAt, 'cite.cite');
      const xref = await p.eval(pointAt, 'a.xref');
      if (!(cite ?? '').includes('A River Book')) faults.push(`from the disk: pointing at the citation shows no preview of the work (got ${JSON.stringify(cite)})`);
      if (xref !== null) faults.push(`from the disk: a reference to another chapter shows a preview, where the browser can read no other page (got ${JSON.stringify(xref)})`);
    }
    assert.deepEqual(faults, [], `a chapter's previews:\n  ${faults.join('\n  ')}`);
    console.log(`PASS: previews-across-pages — on a chapter page of a book built as pages, pointing at a citation shows the work, served and from the disk, and pointing at a reference to another chapter's equation shows it on a served book, in ${use.driver.name} (Tier 2)`);
  } finally {
    if (browser) await browser.close();
    if (server) server.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await run_tests();
