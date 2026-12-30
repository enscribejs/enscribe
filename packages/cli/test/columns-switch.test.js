// Where a page becomes one column (notes/specs/page-columns.md, "When a page becomes one column"; reply 72). A page has
// its three columns only where its text keeps the smallest width, 66 characters of the default text; narrower than
// that, it is one column. So the width at which it switches follows from the margins it keeps, and from the room the
// page has. In a real browser, for a book with both lists, a book with no list, a book with margin notes, and articles
// with a contents list on the left, on the right, with margin notes and with a contents list and notes, each built on
// its own (a website's page without a sidebar is laid out the same: book-columns.test.js), at the widths reply 72 names
// and one pixel each side of the page's switch:
//
// - from the switch up, the text is as wide as the three columns leave it, never under the smallest width, and margin
//   notes stand in the margin;
// - below it, the page is one column: the text at its own width, the notes in the page's list.
//
// And four of them as the page of a website with a sidebar, built and live, at the same widths and one pixel each side
// of the window where the room beside the sidebar reaches the page's switch: there the page's room is not the window,
// and the same holds of the room (page-columns.md, "The page's room"; #987).
//
// Each page is opened with the browser's text size at its default, 16 px, and at 24 px, as a reader sets it in the
// browser's settings: every width written in rem, and every switch, grows with it (#855; page-columns.md).
//
// Skipped, by the one rule for a test with no browser (#874; delivery-browser.mjs, browserToUse).

import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { browserToUse, openBrowser } from './delivery-browser.mjs';

const CLI = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'enscribe.js');

// The default theme's sizes: the text width, in pixels as the theme writes it; and in rem, the page's padding (each
// side), a margin kept for a list and one for the notes (each with the gap beside the text), and the text's smallest
// width. The browser's text sizes each page is opened at, in pixels: a rem is that many pixels.
const TEXT = 760, PAD = 1.5, LIST = 14 + 3, NOTES = 18 + 3, MIN = 26.75;
const SIZES = [16, 24];

// Each kind of page: its source, the page to open, and the margins it keeps.
const words = (k) => 'Words of the page, enough to fill a line of text at any width. '.repeat(k);
const sections = ['First', 'Second', 'Third'].map((t) => `<# ${t} part #>\n\n${words(20)}\n`).join('\n');
const note = 'A note.<note | A note of the page, long enough to take two lines in the margin.>';
const book = (config) => `<meta type=book>\n<title | A book>\n</meta>\n\n${config ? `<config ${config} />\n\n` : ''}`
  + ['first', 'second', 'third'].map((n) => `<chapter | The ${n} chapter>\n\n${words(8)}${note}\n\n${sections}`).join('\n');
const article = (config) => `<meta type=article>\n<title | An article>\n</meta>\n\n<config ${config} />\n\n${words(8)}${note}\n\n${sections}`;
const KINDS = {
  'a book with both lists': { file: 'both.emd', source: book(''), page: 'both/the-second-chapter.html', left: LIST, right: LIST },
  'a book with no list': { file: 'none.emd', source: book('chapter-nav=false on-this-page=false'), page: 'none/the-second-chapter.html', left: LIST, right: LIST },
  'a book with margin notes': { file: 'with-notes.emd', source: book('note-position=margin'), page: 'with-notes/the-second-chapter.html', left: LIST, right: NOTES, notes: true },
  'an article with contents': { file: 'contents.emd', source: article('+toc toc-location=left'), page: 'contents.html', left: LIST, right: 0 },
  'an article with contents on the right': { file: 'contents-right.emd', source: article('+toc toc-location=right'), page: 'contents-right.html', left: 0, right: LIST },
  'an article with margin notes': { file: 'anotes.emd', source: article('note-position=margin'), page: 'anotes.html', left: 0, right: NOTES, notes: true },
  'an article with contents and margin notes': { file: 'both-a.emd', source: article('+toc toc-location=left note-position=margin'), page: 'both-a.html', left: LIST, right: NOTES, notes: true },
};
const WIDTHS = [1600, 1280, 1100, 950, 800];

// A website with a sidebar (`<config +sidebar />`; master-document.md): in a window 56.25em wide and up the sidebar
// stands beside the page, at the window's left edge, and its column (14rem) and the gap beside it (2rem) are not the
// page's; the frame that holds both is the whole window (reply 80: no 84rem limit). Below 56.25em the sidebar stands
// above the page. So the page's room, in pixels, at a window's width and the browser's text size. Each kind below is the page of a website of its own (every book is
// "A book" and every article "An article", which name their addresses): its address on the built site and in the
// live copy.
const SIDEBAR = 14 + 2, BESIDE = 56.25;
const roomBeside = (width, size) => (width >= BESIDE * size ? width - SIDEBAR * size : width);
const WIDE = 2400;   // wider than the old 84rem frame at 24 px too (2016 px)
const ON_A_SITE = {
  'a book with both lists': { built: 'a-book/the-second-chapter.html', live: '?page=a-book&chapter=the-second-chapter' },
  'a book with margin notes': { built: 'a-book/the-second-chapter.html', live: '?page=a-book&chapter=the-second-chapter' },
  'an article with contents': { built: 'an-article/index.html', live: '?page=an-article' },
  'an article with contents and margin notes': { built: 'an-article/index.html', live: '?page=an-article' },
};
const siteSource = (stem) => '<meta type=website>\n<title | A site>\n</meta>\n\n<config +sidebar />\n\n<nav>\n'
  + `<item src="home" +homepage | Home>\n<item src="${stem}" | The page>\n</nav>\n`;

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.emd': 'text/plain', '.json': 'application/json', '.svg': 'image/svg+xml' };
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

/** The text's box (a long paragraph of the text), whether a margin note stands in the margin, and a website's
 *  sidebar's left edge. */
const measure = () => {
  const para = [...document.querySelectorAll('.enscribe-body p')].find((p) => p.getClientRects().length && p.textContent.length > 200 && !p.closest('sidenote'));
  const b = para?.getBoundingClientRect();
  const notes = [...document.querySelectorAll('sidenote')].filter((n) => n.getClientRects().length && getComputedStyle(n).display !== 'none').length;
  const side = document.querySelector('.enscribe-site-sidebar');
  return { text: b ? { left: b.left, width: b.width } : null, notes, sidebar: side ? side.getBoundingClientRect().left : null };
};

export async function run_tests() {
  const use = await browserToUse();
  if (!use) {
    console.log('SKIP: columns-switch in a real browser — no browser to run in (#874).');
    console.log('      Human check: a book with both lists at 1019 and at 1020 px: one column at 1019, three at 1020.');
    return;
  }
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-columns-switch-'));
  let browser = null;
  let server = null;
  try {
    for (const k of Object.values(KINDS)) {
      writeFileSync(join(dir, k.file), k.source, 'utf8');
      const out = k.file.startsWith('both-a') || !k.page.includes('/') ? k.page : k.page.split('/')[0];
      const r = spawnSync(process.execPath, [CLI, 'build', k.file, '-o', out], { cwd: dir, encoding: 'utf8' });
      assert.equal(r.status, 0, `${k.file}: ${r.stderr}`);
    }
    for (const name of Object.keys(ON_A_SITE)) {
      const k = KINDS[name], stem = k.file.replace(/\.emd$/, ''), site = join(dir, `site-${stem}`);
      mkdirSync(site);
      writeFileSync(join(site, k.file), k.source, 'utf8');
      writeFileSync(join(site, 'home.emd'), '<meta title="home" />\n\nThe home page.\n', 'utf8');
      writeFileSync(join(site, 'site.emd'), siteSource(stem), 'utf8');
      for (const args of [['-o', 'out'], ['--live', '-o', 'live']]) {
        const r = spawnSync(process.execPath, [CLI, 'build', 'site.emd', ...args], { cwd: site, encoding: 'utf8' });
        assert.equal(r.status, 0, `the website of ${k.file}, ${args.join(' ')}: ${r.stderr}`);
      }
    }
    server = await serve(dir);
    const port = server.address().port;
    browser = await openBrowser(use.driver, use.executable);
    const p = await browser.page(false);
    const faults = [];
    const rows = [];

    /** Check a page against the rule in a room `room` px wide: three columns where the room holds its kept margins, a
     *  text of the smallest width and the padding, one column below that. */
    const check = (where, k, size, room, m) => {
      const pad = PAD * size, min = MIN * size, left = k.left * size, right = k.right * size;
      if (!m.text) { faults.push(`${where}: no text`); return; }
      const three = room >= left + right + min + 2 * pad;
      const want = three ? Math.min(TEXT, room - left - right) - 2 * pad : Math.min(TEXT, room) - 2 * pad;
      rows.push({ where, three, text: Math.round(m.text.width) });
      if (Math.abs(m.text.width - want) > 1) faults.push(`${where}: the text is ${Math.round(m.text.width)} px wide; ${three ? 'three columns' : 'one column'} give it ${want}`);
      if (three && m.text.width < min - 1) faults.push(`${where}: the text is ${Math.round(m.text.width)} px wide, under ${min}`);
      if (k.notes && (m.notes > 0) !== three) faults.push(`${where}: ${m.notes} note(s) in the margin ${three ? 'where the page has three columns' : 'in one column'}`);
    };
    /** Open a page; in a live copy, wait until its text stands. */
    const open = async (url, live) => {
      await p.goto(url);
      if (!live) return;
      await p.waitFor('.enscribe-body', 8000);
      await p.eval(async () => {
        for (let i = 0; i < 300; i++) {
          if ([...document.querySelectorAll('.enscribe-body p')].some((e) => e.textContent.length > 200)) return;
          await new Promise((r) => setTimeout(r, 20));
        }
      });
      await new Promise((r) => setTimeout(r, 100));
    };

    for (const size of SIZES) {
      await p.setDefaultFontSize(size);
      for (const [name, k] of Object.entries(KINDS)) {
        const at = (k.left + k.right + MIN + 2 * PAD) * size;
        for (const width of [...WIDTHS, at - 1, at]) {
          await p.setViewport({ width, height: 900 });
          await open(pathToFileURL(join(dir, k.page)).href, false);
          check(`${name}, the browser's text at ${size} px, ${width} px (its switch ${at} px)`, k, size, width, await p.eval(measure));
        }
      }
      // The same pages beside a website's sidebar: the room is the window less the sidebar's column and gap. The two
      // windows each side of the switch must have the sidebar beside the page, or they would not test the room.
      for (const [name, where] of Object.entries(ON_A_SITE)) {
        const k = KINDS[name], stem = k.file.replace(/\.emd$/, '');
        const at = (k.left + k.right + MIN + 2 * PAD) * size, beside = at + SIDEBAR * size;
        assert.ok(beside - 1 >= BESIDE * size, `${name}: the windows ${beside - 1} and ${beside} px have the sidebar beside the page`);
        for (const width of [...WIDTHS, WIDE, beside - 1, beside]) {
          await p.setViewport({ width, height: 900 });
          const room = roomBeside(width, size);
          for (const [surface, url, live] of [
            ['on a website with a sidebar', pathToFileURL(join(dir, `site-${stem}`, 'out', where.built)).href, false],
            ['on the live copy of a website with a sidebar', `http://127.0.0.1:${port}/site-${stem}/live/${where.live}`, true],
          ]) {
            await open(url, live);
            const m = await p.eval(measure);
            const here = `${name} ${surface}, the browser's text at ${size} px, ${width} px (room ${room} px, its switch ${at} px)`;
            check(here, k, size, room, m);
            if (width >= BESIDE * size && Math.abs(m.sidebar) > 1) faults.push(`${here}: the sidebar's left edge is at ${Math.round(m.sidebar)} px, not the window's`);
          }
        }
      }
    }
    assert.deepEqual(faults, [], `where each page becomes one column:\n  ${faults.join('\n  ')}`);
    console.log(`PASS: columns-switch — ${Object.keys(KINDS).length} kinds of page on their own and ${Object.keys(ON_A_SITE).length} `
      + `beside a website's sidebar, built and live, ${rows.length} windows, the browser's text at ${SIZES.join(' and ')} px: each `
      + `has its three columns from the room its kept margins and a ${MIN}rem text need, and is one column below it (Tier 2)`);
  } finally {
    if (browser) await browser.close();
    if (server) server.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await run_tests();
