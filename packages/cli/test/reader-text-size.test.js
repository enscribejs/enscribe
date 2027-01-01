// The browser's own text size is the base (#855; notes/specs/settings.md, the reader tier). A reader who sets a larger
// text size once, in the browser's settings, gets it on every page Enscribe makes: the page's root follows the
// browser's size, so does its text, and the gear's text size applies on top of it. A reader who keeps the default sees
// what they saw before.
//
// Tier 2, in a real browser (the delivery-browser pattern): a rendered article, one in the compact theme, and a page of
// a built website, each opened with the browser's default text size at 16px and at 24px, in a wide window and in a
// phone's (30em wide or narrower), where the text is a step smaller, the gear's too (#1044). Skipped, by the one rule for a test with no
// browser (#874; delivery-browser.mjs, browserToUse). Every input below was written for this test.

import assert from 'node:assert';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { run } from '../src/cli.js';
import { browserToUse, openBrowser } from './delivery-browser.mjs';

function invoke(argv) {
  const out = []; const err = [];
  const code = run(argv, { stdout: { write: (s) => out.push(s) }, stderr: { write: (s) => err.push(s) } });
  return { code, out: out.join(''), err: err.join('') };
}

export async function run_tests() {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-text-size-'));
  let browser = null;
  try {
    writeFileSync(join(dir, 'article.emd'), '<meta type=article>\n<title | Tide Tables>\n</meta>\n\n<# A section #>\n\nWords about the tide tables.\n');
    const rendered = invoke(['render', join(dir, 'article.emd')]);
    assert.equal(rendered.code, 0, rendered.err);
    writeFileSync(join(dir, 'article.html'), rendered.out);
    writeFileSync(join(dir, 'compact.emd'), '<meta type=article>\n<title | Tide Tables>\n</meta>\n\n<config theme=compact />\n\n<# A section #>\n\nWords about the tide tables.\n');
    const compact = invoke(['render', join(dir, 'compact.emd')]);
    assert.equal(compact.code, 0, compact.err);
    writeFileSync(join(dir, 'compact.html'), compact.out);
    const site = join(dir, 'site');
    mkdirSync(join(site, 'home'), { recursive: true });
    writeFileSync(join(site, 'index.emd'), '<meta type=website>\n<title | Field Notes>\n</meta>\n\n<nav>\n<item src="home" +homepage | Home>\n</nav>\n');
    writeFileSync(join(site, 'home', 'index.emd'), '<meta type=article>\n<title | Home>\n</meta>\n\nWords on the home page.\n');
    const built = invoke(['build', join(site, 'index.emd'), '-o', join(site, 'out')]);
    assert.equal(built.code, 0, built.err);

    const use = await browserToUse();
    if (!use) {
      console.log('SKIP: reader-text-size in a real browser — no browser to run in (#874).');
      console.log('      Human check: set the browser\'s text size to its largest, open a page Enscribe made: its text is larger.');
      return;
    }
    browser = await openBrowser(use.driver, use.executable);
    const faults = [];
    // Each page, and its text size as its theme sets it (compact's is 0.875rem). In a window 30em wide or narrower (a
    // phone), the text is 0.95 of the page's text size, the theme's or the gear's (settings.md; #1044).
    const pages = [['a rendered article', join(dir, 'article.html'), 1], ['a rendered article in compact', join(dir, 'compact.html'), 0.875],
      ['a page of a built website', join(site, 'out', 'index.html'), 1]];
    for (const [what, file, theme] of pages) {
      for (const size of [16, 24]) {
        // 640 px is a phone's window with the browser's text at 24 px (30em is 720 px), not at 16 (480 px): so the phone's
        // width is measured in em, as the browser's text size.
        const frames = [['a wide window', 1280, 1], ['a phone', size === 16 ? 400 : 640, 0.95]];
        if (size === 16) frames.push(['a window of 640 px, wider than a phone at 16 px', 640, 1]);
        for (const [frame, width, step] of frames) {
          const p = await browser.page(false);
          await p.setDefaultFontSize(size);
          await p.setViewport({ width, height: 800 });
          await p.goto(pathToFileURL(file).href);
          const got = await p.eval(() => {
            const px = (el) => parseFloat(getComputedStyle(el).fontSize);
            const words = [...document.querySelectorAll('p')].find((el) => /Words/.test(el.textContent));
            const root = px(document.documentElement);
            const text = px(words);
            // The gear's text size, as the reader tier writes it: an inline value on the root (settings.md).
            document.documentElement.style.setProperty('--enscribe-text-base', '1.2rem');
            const larger = px(words);
            return { root, text, larger };
          });
          const where = `${what}, the browser at ${size}px, ${frame} (${width}px)`;
          if (got.root !== size) faults.push(`${where}: the page's root is ${got.root}px`);
          if (Math.abs(got.text - size * theme * step) > 0.1) faults.push(`${where}: its text is ${got.text}px, not ${(size * theme * step).toFixed(2)}px`);
          if (Math.abs(got.larger - size * 1.2 * step) > 0.1) faults.push(`${where}: the gear's 1.2 gives ${got.larger}px, not ${(size * 1.2 * step).toFixed(2)}px`);
        }
      }
    }
    assert.deepEqual(faults, [], `the browser's own text size on a page Enscribe makes:\n  ${faults.join('\n  ')}`);
    console.log('PASS: reader-text-size — the browser\'s own text size is the base of a rendered article (default and compact) and a built website\'s page, and the gear\'s text size applies on top, in a wide window and on a phone, where the text is a step smaller (Tier 2)');
  } finally {
    if (browser) await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
