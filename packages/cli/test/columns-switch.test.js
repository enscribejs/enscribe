// Where a page becomes one column (notes/specs/page-columns.md, "When a page becomes one column"; reply 72). A page has
// its three columns only where its text keeps the smallest width, 66 characters of the default text; narrower than
// that, it is one column. So the width at which it switches follows from the margins it keeps. In a real browser, for
// a book with both lists, a book with no list, a book with margin notes, and articles with a contents list on the
// left, on the right, with margin notes and with a contents list and notes, each built on its own (a website's page is
// laid out the same: book-columns.test.js), at the widths reply 72 names and one pixel each side of the page's switch:
//
// - from the switch up, the text is as wide as the three columns leave it, never under the smallest width, and margin
//   notes stand in the margin;
// - below it, the page is one column: the text at its own width, the notes in the page's list.
//
// Each page is opened with the browser's text size at its default, 16 px, and at 24 px, as a reader sets it in the
// browser's settings: every width written in rem, and every switch, grows with it (#855; page-columns.md).
//
// Skipped, by the one rule for a test with no browser (#874; delivery-browser.mjs, browserToUse).

import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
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
  'an article with contents': { file: 'contents.emd', source: article('toc toc-location=left'), page: 'contents.html', left: LIST, right: 0 },
  'an article with contents on the right': { file: 'contents-right.emd', source: article('toc toc-location=right'), page: 'contents-right.html', left: 0, right: LIST },
  'an article with margin notes': { file: 'anotes.emd', source: article('note-position=margin'), page: 'anotes.html', left: 0, right: NOTES, notes: true },
  'an article with contents and margin notes': { file: 'both-a.emd', source: article('toc toc-location=left note-position=margin'), page: 'both-a.html', left: LIST, right: NOTES, notes: true },
};
const WIDTHS = [1600, 1280, 1100, 950, 800];

/** The text's box (a long paragraph of the text) and whether a margin note stands in the margin. */
const measure = () => {
  const para = [...document.querySelectorAll('.enscribe-body p')].find((p) => p.getClientRects().length && p.textContent.length > 200 && !p.closest('sidenote'));
  const b = para?.getBoundingClientRect();
  const notes = [...document.querySelectorAll('sidenote')].filter((n) => n.getClientRects().length && getComputedStyle(n).display !== 'none').length;
  return { text: b ? { left: b.left, width: b.width } : null, notes };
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
  try {
    for (const k of Object.values(KINDS)) {
      writeFileSync(join(dir, k.file), k.source, 'utf8');
      const out = k.file.startsWith('both-a') || !k.page.includes('/') ? k.page : k.page.split('/')[0];
      const r = spawnSync(process.execPath, [CLI, 'build', k.file, '-o', out], { cwd: dir, encoding: 'utf8' });
      assert.equal(r.status, 0, `${k.file}: ${r.stderr}`);
    }
    browser = await openBrowser(use.driver, use.executable);
    const p = await browser.page(false);
    const faults = [];
    const rows = [];
    for (const size of SIZES) {
      await p.setDefaultFontSize(size);
      const pad = PAD * size, min = MIN * size;
      for (const [name, k] of Object.entries(KINDS)) {
        const left = k.left * size, right = k.right * size;
        const at = left + right + min + 2 * pad;
        for (const width of [...WIDTHS, at - 1, at]) {
          await p.setViewport({ width, height: 900 });
          await p.goto(pathToFileURL(join(dir, k.page)).href);
          const m = await p.eval(measure);
          const where = `${name}, the browser's text at ${size} px, ${width} px (its switch ${at} px)`;
          if (!m.text) { faults.push(`${where}: no text`); continue; }
          const three = width >= at;
          const want = three ? Math.min(TEXT, width - left - right) - 2 * pad : Math.min(TEXT, width) - 2 * pad;
          rows.push({ name, size, width, three, text: Math.round(m.text.width) });
          if (Math.abs(m.text.width - want) > 1) faults.push(`${where}: the text is ${Math.round(m.text.width)} px wide; ${three ? 'three columns' : 'one column'} give it ${want}`);
          if (three && m.text.width < min - 1) faults.push(`${where}: the text is ${Math.round(m.text.width)} px wide, under ${min}`);
          if (k.notes && (m.notes > 0) !== three) faults.push(`${where}: ${m.notes} note(s) in the margin ${three ? 'where the page has three columns' : 'in one column'}`);
        }
      }
    }
    assert.deepEqual(faults, [], `where each page becomes one column:\n  ${faults.join('\n  ')}`);
    console.log(`PASS: columns-switch — ${Object.keys(KINDS).length} kinds of page, ${rows.length} windows, the browser's text at `
      + `${SIZES.join(' and ')} px: each has its three columns from the width its kept margins and a ${MIN}rem text need, and is `
      + 'one column below it (Tier 2)');
  } finally {
    if (browser) await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await run_tests();
