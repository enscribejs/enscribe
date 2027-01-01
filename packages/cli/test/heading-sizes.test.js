// #1109: on a phone, every heading is smaller by one rule, so each level stays larger than the one below it and than the
// text. What the stylesheet holds: the rule of the phone sets the share of a heading's size above the text's that it
// keeps, and no heading's size of its own. In a real browser, at a phone's width and a wide one, in three themes: an
// article's and a book's headings each stand above the next level by a step, and the largest are smaller on a phone.
// Every input is written here.
//
// Tier 2 for the browser: skipped by the one rule for a test with no browser (#874; delivery-browser.mjs, browserToUse).

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { run } from '../src/cli.js';
import { browserToUse, openBrowser } from './delivery-browser.mjs';

const DEFAULT_CSS = join(dirname(fileURLToPath(import.meta.url)), '../../enscribe/src/interpreter/assets/default.css');

const ARTICLE = '<meta type=article>\n<title | Pond life>\n<subtitle | A short study>\n</meta>\n\n<section | Water>\n\nWords of the section.\n\n'
  + '<sub-section | Reeds>\n\nWords of the sub-section.\n\n<sub-sub-section | Roots>\n\nWords of the sub-sub-section.\n';
const BOOK = '<meta type=book>\n<title | A pond book>\n</meta>\n\n<chapter src=water.emd | Water>\n';
const CHAPTER = '<section | Reeds>\n\nWords of the section.\n\n<sub-section | Roots>\n\nWords of the sub-section.\n';

// Each page's headings, largest first; each must stand above the next by this share at least.
const LEVELS = {
  article: ['article-title', 'section-title', 'sub-section-title', 'sub-sub-section-title'],
  book: ['book-title', 'book-part-title', 'section-title', 'sub-section-title'],
};
const STEP = 1.05;
const PHONE = 390;
const WIDE = 1200;

function command(argv) {
  let err = '';
  const code = run(argv, { stdout: { write: () => {} }, stderr: { write: (s) => { err += s; } } });
  assert.equal(code, 0, `${argv.join(' ')}: ${err}`);
}

/** The rule of the phone in default.css: the words between its braces. */
function phoneRule(css) {
  const at = css.indexOf('@media (max-width: 30em)');
  assert.ok(at >= 0, 'default.css has the rule of the phone');
  let depth = 0;
  for (let i = css.indexOf('{', at); i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) return css.slice(css.indexOf('{', at) + 1, i);
  }
  throw new Error('the rule of the phone never closes');
}

export async function run_tests() {
  // ── What the stylesheet holds ──
  const css = readFileSync(DEFAULT_CSS, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const phone = phoneRule(css);
  const headings = /(?:^|[\s,}])((?:article|book|book-part)-(?:title|subtitle)|(?:sub-)*section-title)\s*[,{][^}]*?font-size/g;
  assert.deepEqual([...phone.matchAll(headings)].map((m) => m[1]), [], 'the rule of the phone gives no heading a size of its own');
  assert.match(phone, /--enscribe-heading-scale\s*:/, 'the rule of the phone sets the share each heading keeps');
  console.log('PASS: heading-sizes — the rule of the phone sets the share each heading keeps, and no heading\'s size');

  // ── In a browser ──
  const use = await browserToUse();
  if (!use) {
    console.log('SKIP: heading-sizes Tier 2 — no headless browser driver importable, or no browser for it.');
    return;
  }
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-heading-sizes-'));
  let browser = null;
  try {
    writeFileSync(join(dir, 'article.emd'), ARTICLE);
    mkdirSync(join(dir, 'book'));
    writeFileSync(join(dir, 'book', 'book.emd'), BOOK);
    writeFileSync(join(dir, 'book', 'water.emd'), CHAPTER);
    const pages = [];
    for (const theme of ['default', 'compact', 'tufte']) {
      const themed = theme === 'default' ? [] : [`--theme=${theme}`];
      for (const [kind, src] of [['article', join(dir, 'article.emd')], ['book', join(dir, 'book', 'book.emd')]]) {
        const out = join(dir, `${kind}-${theme}.html`);
        command(['render', src, '-o', out, '--quiet', ...themed]);
        pages.push({ kind, theme, file: out });
      }
    }
    browser = await openBrowser(use.driver, use.executable);
    const p = await browser.page(true);
    for (const page of pages) {
      const sizes = {};
      for (const width of [PHONE, WIDE]) {
        await p.setViewport({ width, height: 900 });
        await p.goto(pathToFileURL(page.file).href);
        await p.waitFor(LEVELS[page.kind][0], 8000);
        sizes[width] = await p.eval((names) => {
          const px = (el) => (el ? parseFloat(getComputedStyle(el).fontSize) : null);
          const out = {};
          for (const name of names) out[name] = px(document.querySelector(name));
          out.text = px(document.querySelector('section p'));
          return out;
        }, LEVELS[page.kind]);
      }
      const where = `${page.kind}, theme ${page.theme}`;
      for (const width of [PHONE, WIDE]) {
        const s = sizes[width];
        const names = LEVELS[page.kind];
        for (const name of [...names, 'text']) assert.ok(s[name] > 0, `${where}, ${width}px: ${name} is on the page`);
        for (let i = 0; i + 1 < names.length; i++) {
          assert.ok(s[names[i]] >= s[names[i + 1]] * STEP,
            `${where}, ${width}px: ${names[i]} (${s[names[i]]}px) stands above ${names[i + 1]} (${s[names[i + 1]]}px) by a step`);
        }
        assert.ok(s[names[names.length - 1]] > s.text, `${where}, ${width}px: the smallest heading (${s[names[names.length - 1]]}px) is larger than the text (${s.text}px)`);
      }
      for (const name of LEVELS[page.kind]) {
        assert.ok(sizes[PHONE][name] <= sizes[WIDE][name], `${where}: ${name} is no larger on a phone (${sizes[PHONE][name]}px) than wide (${sizes[WIDE][name]}px)`);
      }
      const top = LEVELS[page.kind].slice(0, 2);
      for (const name of top) {
        assert.ok(sizes[PHONE][name] < sizes[WIDE][name], `${where}: ${name} is smaller on a phone (${sizes[PHONE][name]}px) than wide (${sizes[WIDE][name]}px)`);
      }
    }
    console.log('PASS: heading-sizes — on a phone and wide, in three themes, an article\'s and a book\'s headings each stand a step above the next and above the text, and the largest are smaller on a phone (Tier 2)');
  } finally {
    if (browser) await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
