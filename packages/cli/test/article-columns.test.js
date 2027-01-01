// The columns of an article (notes/specs/page-columns.md; #975). An article is laid out by the rule of every page:
// three columns, a margin, the text, a margin; each margin as wide as what stands in it, with the gap beside the text,
// and no width with nothing in it. In a real browser, for each article layout (one column; contents on the left, on
// the right; margin notes; contents and margin notes, on either side), on its own, as a page of a website and in a
// live folder, at 1600, 1100, 950, 800 and 390 px (a phone):
//
// - the text has the width and the left edge the rule gives (the default theme's sizes below);
// - a margin note stands a gap from the text, and a contents list a gap from the text on its side;
// - the same layout measures the same on the three surfaces.
//
// A plain article measures what it always has: one column at the text width, in the middle of the window.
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

// The default theme's sizes, in pixels: the text width, the layout's padding (on a phone, 480 px and below, the body's
// phone padding), the gap beside the text, a list's width, the notes' width, and the text's smallest width, below
// which a page is one column (page-columns.md, "When a page becomes one column").
const TEXT = 760, PAD = 24, PHONE = 480, PHONE_PAD = 16, GAP = 48, LIST = 224, NOTES = 288, MIN = 428;

// Each layout: its <config> words, and what stands in each margin.
const LAYOUTS = {
  'one column': { config: '', left: false, right: null },
  'contents left': { config: '+toc toc-location=left', left: true, right: null },
  'contents right': { config: '+toc toc-location=right', left: false, right: 'list' },
  'margin notes': { config: 'note-position=margin', left: false, right: 'notes' },
  'contents left and margin notes': { config: '+toc toc-location=left note-position=margin', left: true, right: 'notes' },
  'contents right and margin notes': { config: '+toc toc-location=right note-position=margin', left: false, right: 'notes' },
};
const WIDTHS = [1600, 1100, 950, 800, 390];

const words = (k) => 'Words of the article, enough to fill a line of text at any width. '.repeat(k);
const body = (notes) => `${words(10)}${notes ? 'A note.<note | A note of the article, long enough to take two lines in the margin.>' : ''}\n\n`
  + ['First', 'Second', 'Third'].map((t) => `<# ${t} part #>\n\n${words(25)}\n`).join('\n');

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.emd': 'text/plain', '.svg': 'image/svg+xml' };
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

/** The text (its first long paragraph), the contents list and the first margin note shown. */
const measure = () => {
  const box = (el) => { if (!el || !el.getClientRects().length) return null; const b = el.getBoundingClientRect(); return { left: b.left, right: b.right }; };
  const para = [...document.querySelectorAll('p')].find((p) => p.getClientRects().length && p.textContent.length > 200 && !p.closest('sidenote'));
  const note = [...document.querySelectorAll('sidenote')].find((n) => n.getClientRects().length && getComputedStyle(n).display !== 'none');
  return { text: box(para), contents: box(document.querySelector('nav.enscribe-toc')), note: box(note) };
};

/** Where the rule puts the text: its left edge and width, in a window `w` wide. */
function expected(layout, w) {
  const left = layout.left ? LIST + GAP : 0;
  const right = layout.right === 'notes' ? NOTES + GAP : layout.right === 'list' ? LIST + GAP : 0;
  if (!threeColumns(layout, w)) {
    const box = Math.min(TEXT, w);
    const pad = w <= PHONE ? PHONE_PAD : PAD;
    return { left: (w - box) / 2 + pad, width: box - 2 * pad };
  }
  const box = Math.min(left + TEXT + right, w);
  return { left: (w - box) / 2 + PAD + left, width: box - 2 * PAD - left - right };
}

/** Whether the page has its three columns in a window `w` wide: it keeps a margin, and the text keeps MIN. */
function threeColumns(layout, w) {
  const left = layout.left ? LIST + GAP : 0;
  const right = layout.right === 'notes' ? NOTES + GAP : layout.right === 'list' ? LIST + GAP : 0;
  return (left || right) > 0 && w >= left + MIN + right + 2 * PAD;
}

export async function run_tests() {
  const use = await browserToUse();
  if (!use) {
    console.log('SKIP: article-columns in a real browser — no browser to run in (#874).');
    console.log('      Human check: an article with note-position=margin, at 1600 px: its notes stand 48 px from the '
      + 'text; on a website at 800 px, its text keeps its margins.');
    return;
  }
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-article-columns-'));
  let browser = null;
  let server = null;
  try {
    const site = join(dir, 'site');
    mkdirSync(site);
    const pages = {};
    for (const [name, { config }] of Object.entries(LAYOUTS)) {
      const stem = name.replace(/[^a-z]+/g, '-');
      const article = `<meta type=article>\n<title | An article>\n</meta>\n\n${config ? `<config ${config} />\n\n` : ''}${body(config.includes('note-position'))}`;
      writeFileSync(join(dir, `${stem}.emd`), article, 'utf8');
      build(dir, [`${stem}.emd`, '-o', `${stem}.html`]);
      build(dir, [`${stem}.emd`, '--live', '-o', `${stem}-live`]);
      writeFileSync(join(site, `${stem}.emd`), `<meta>\n<title | ${name}>\n</meta>\n\n${config ? `<config ${config} />\n\n` : ''}${body(config.includes('note-position'))}`, 'utf8');
      pages[name] = stem;
    }
    writeFileSync(join(site, 'home.emd'), '<meta>\n<title | home>\n</meta>\n\nThe home page.\n', 'utf8');
    writeFileSync(join(site, 'site.emd'), '<meta type=website>\n<title | A site>\n</meta>\n\n<nav>\n<item src="home" +homepage | Home>\n'
      + Object.values(pages).map((stem) => `<item src="${stem}" | ${stem}>`).join('\n') + '\n</nav>\n', 'utf8');
    build(site, ['site.emd', '-o', 'out']);
    server = await serve(dir);
    const port = server.address().port;

    browser = await openBrowser(use.driver, use.executable);
    const p = await browser.page(false);
    const faults = [];
    let looked = 0;
    const near = (a, b) => Math.abs(a - b) <= 1;
    const px = (n) => Math.round(n);
    for (const width of WIDTHS) {
      await p.setViewport({ width, height: 900 });
      for (const [name, layout] of Object.entries(LAYOUTS)) {
        const stem = pages[name];
        const urls = {
          'on its own': pathToFileURL(join(dir, `${stem}.html`)).href,
          'website': pathToFileURL(join(site, 'out', `${stem}.html`)).href,
          'live folder': `http://127.0.0.1:${port}/${stem}-live/`,
        };
        const seen = {};
        for (const [surface, url] of Object.entries(urls)) {
          await p.goto(url);
          if (surface === 'live folder') {
            await p.eval(async () => {
              for (let i = 0; i < 300; i++) {
                if ([...document.querySelectorAll('p')].some((x) => x.textContent.length > 200)) return;
                await new Promise((r) => setTimeout(r, 20));
              }
            });
            await new Promise((r) => setTimeout(r, 200));
          }
          const m = await p.eval(measure);
          looked++;
          const where = `${name}, ${surface}, ${width} px`;
          seen[surface] = m;
          if (!m.text) { faults.push(`${where}: no text`); continue; }
          const want = expected(layout, width);
          const got = { left: m.text.left, width: m.text.right - m.text.left };
          if (!near(got.left, want.left) || !near(got.width, want.width)) {
            faults.push(`${where}: the text is at ${px(got.left)}, ${px(got.width)} px wide; the rule puts it at ${px(want.left)}, ${px(want.width)} px wide`);
          }
          if (threeColumns(layout, width)) {
            if (layout.right === 'notes') {
              if (!m.note) faults.push(`${where}: no margin note shown`);
              else if (!near(m.note.left - m.text.right, GAP)) faults.push(`${where}: the note stands ${px(m.note.left - m.text.right)} px from the text, not ${GAP}`);
            }
            if (layout.left && m.contents && !near(m.text.left - m.contents.right, GAP)) {
              faults.push(`${where}: the contents list stands ${px(m.text.left - m.contents.right)} px left of the text, not ${GAP}`);
            }
            if (!layout.left && name.includes('contents') && m.contents && !near(m.contents.left - m.text.right, GAP)) {
              faults.push(`${where}: the contents list stands ${px(m.contents.left - m.text.right)} px right of the text, not ${GAP}`);
            }
          }
        }
        // One place on every surface.
        const [first, ...rest] = Object.entries(seen);
        for (const [surface, m] of rest) {
          if (m.text && first[1].text && (!near(m.text.left, first[1].text.left) || !near(m.text.right, first[1].text.right))) {
            faults.push(`${name}, ${width} px: the text is at ${px(m.text.left)}–${px(m.text.right)} ${surface}, at ${px(first[1].text.left)}–${px(first[1].text.right)} ${first[0]}`);
          }
        }
      }
    }
    assert.deepEqual(faults, [], `an article's columns, in each of its layouts:\n  ${faults.join('\n  ')}`);
    console.log(`PASS: article-columns — in ${Object.keys(LAYOUTS).length} article layouts, on their own, on a website and in `
      + `a live folder, at ${WIDTHS.join(', ')} px (${looked} pages looked at), the text, the contents list and the notes stand `
      + 'where the rule of every page puts them, a plain article as it always has (Tier 2)');
  } finally {
    if (browser) await browser.close();
    if (server) server.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await run_tests();
