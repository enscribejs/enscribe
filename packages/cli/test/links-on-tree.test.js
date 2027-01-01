// A built website writes a link's address where the link is made, on the page's tree (design-page-from-its-own-tree-1.md,
// step 4; website.md, "One link layer, every surface"), not by a pattern over the written page. So words an author writes
// that look like a route, `href="?page=prices"` in a code span, are shown as written (the note's row 8), while a link to
// the page by its name leads to its address.
//
// Every input below was written for this test.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const CLI = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'enscribe.js');

export async function run_tests() {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-links-on-tree-'));
  try {
    writeFileSync(join(dir, 'site.emd'), '<meta type=website>\n<title | A shop>\n</meta>\n\n<nav>\n'
      + '<item src="home" +homepage | Home>\n<item src="prices" | Prices>\n</nav>\n', 'utf8');
    writeFileSync(join(dir, 'home.emd'), '<meta title="Home" />\n\nA link in a page\'s source is written `href="?page=prices"`; '
      + 'this one leads there: <a prices | the prices>.\n', 'utf8');
    writeFileSync(join(dir, 'prices.emd'), '<meta title="Prices" />\n\nTea costs a coin.\n', 'utf8');
    const r = spawnSync(process.execPath, [CLI, 'build', 'site.emd', '-o', 'out'], { cwd: dir, encoding: 'utf8' });
    assert.equal(r.status, 0, `build: ${r.stderr}`);
    const home = readFileSync(join(dir, 'out', 'index.html'), 'utf8');
    const code = home.match(/<code>([\s\S]*?)<\/code>/)?.[1];
    assert.equal(code, 'href="?page=prices"', `the code span shows the words as written (got ${JSON.stringify(code)})`);
    const link = home.match(/<a href="([^"]*)"[^>]*>the prices<\/a>/)?.[1];
    assert.equal(link, 'prices.html', `the link by name leads to the page's address (got ${JSON.stringify(link)})`);
    console.log('PASS: links-on-tree — a built website shows `href="?page=…"` in an author\'s code as written, and writes a link by name as its address (row 8)');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await run_tests();
