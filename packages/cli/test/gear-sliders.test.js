// Where the gear's sliders start (notes/specs/settings.md, the reader tier, "Where each slider starts"; #1055). Each of
// the three (text size, line spacing, text width) starts at the page's own value, as its theme gives it, not at the
// default theme's; one step down in "Text size" makes the text smaller, in `compact` too; and Reset puts each slider
// back at the page's own value and the page back as it was.
//
// Tier 2, in a real browser (the delivery-browser pattern): a built website with a page in the default theme, one in
// `compact`, one in `tufte` and one whose document sets `text-width=40rem` (a width the page writes as a sum, 688 px).
// Each slider shows its value at its nearest step (a range input rounds to its steps): compact's 0.875rem shows as
// 0.9, tufte's 1.72 as 1.7 and its 42rem (672 px) as 680, and 688 px as 680. Also: a slider the reader moved keeps
// its place while the others show the page's own values; and when the page's look changes while the panel is open
// (a theme picked in the editor's tier), a slider the reader takes hold of reads the page again before it moves. Skipped, by the one rule for a
// test with no browser (#874; delivery-browser.mjs, browserToUse). Every input below was written for this test.

import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { run } from '../src/cli.js';
import { browserToUse, openBrowser } from './delivery-browser.mjs';

function invoke(argv) {
  const out = []; const err = [];
  const code = run(argv, { stdout: { write: (s) => out.push(s) }, stderr: { write: (s) => err.push(s) } });
  return { code, out: out.join(''), err: err.join('') };
}

// Each page: its folder, its theme's settings line, and what each slider shows there (text size, line spacing, width).
const PAGES = [
  ['the default theme', 'home', '', { fontSize: '1', lineHeight: '1.65', width: '760' }],
  ['compact', 'compact', '<config theme=compact />\n\n', { fontSize: '0.9', lineHeight: '1.45', width: '640' }],
  ['tufte', 'tufte', '<config theme=tufte />\n\n', { fontSize: '1', lineHeight: '1.7', width: '680' }],
  ['a document with text-width=40rem', 'measure', '<config text-width=40rem />\n\n', { fontSize: '1', lineHeight: '1.65', width: '680' }],
];

export async function run_tests() {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-gear-sliders-'));
  let browser = null;
  try {
    for (const [, folder, config] of PAGES) {
      mkdirSync(join(dir, folder), { recursive: true });
      const title = folder === 'home' ? 'Home' : folder[0].toUpperCase() + folder.slice(1);
      writeFileSync(join(dir, folder, 'index.emd'), `<meta type=article title="${title}" />\n\n${config}Words of the ${folder} page, about the tide tables.\n`);
    }
    writeFileSync(join(dir, 'index.emd'), '<meta type=website>\n<title | Field Notes>\n</meta>\n\n<nav>\n'
      + '<item src="home" +homepage | Home>\n<item src="compact" | Compact>\n<item src="tufte" | Tufte>\n<item src="measure" | Measure>\n</nav>\n');
    const built = invoke(['build', join(dir, 'index.emd'), '-o', join(dir, 'out')]);
    assert.equal(built.code, 0, built.err);

    const use = await browserToUse();
    if (!use) {
      console.log('SKIP: gear-sliders in a real browser — no browser to run in (#874).');
      console.log('      Human check: open a page in the compact theme, open the gear: "Text size" stands below the middle,');
      console.log('      and one step down makes the text smaller.');
      return;
    }
    browser = await openBrowser(use.driver, use.executable);
    const faults = [];
    for (const [what, folder, , want] of PAGES) {
      const p = await browser.page(false);
      await p.setViewport({ width: 1280, height: 800 });
      const url = pathToFileURL(join(dir, 'out', folder === 'home' ? '' : folder, 'index.html')).href;
      // Nothing saved from another page (the pages share one origin): cleared, then the page loaded afresh.
      await p.goto(url);
      await p.eval(() => { try { localStorage.clear(); } catch { /* storage off */ } });
      await p.goto(url);
      const sliders = () => p.eval(async () => {
        const d = document.querySelector('details.enscribe-shell-settings');
        d.open = true;
        await new Promise((r) => setTimeout(r, 50));   // the panel's toggle has run
        const out = {};
        for (const inp of d.querySelectorAll('input[data-reader]')) out[inp.getAttribute('data-reader')] = inp.value;
        return out;
      });
      const textPx = () => p.eval(() => parseFloat(getComputedStyle([...document.querySelectorAll('main p')].find((e) => /Words/.test(e.textContent))).fontSize));
      const shown = await sliders();
      for (const k of Object.keys(want)) {
        if (shown[k] !== want[k]) faults.push(`${what}: the slider ${k} starts at ${shown[k]}, not at the page's own ${want[k]}`);
      }
      // One step down in "Text size" makes the text smaller.
      const before = await textPx();
      await p.eval(() => {
        const inp = document.querySelector('input[data-reader="fontSize"]');
        inp.value = String(+(parseFloat(inp.value) - parseFloat(inp.step)).toFixed(2));
        inp.dispatchEvent(new Event('input', { bubbles: true }));
      });
      const after = await textPx();
      if (!(after < before)) faults.push(`${what}: one step down in "Text size" takes the text from ${before}px to ${after}px`);
      // The moved slider keeps its place, and the others still show the page's own values, when the panel opens again.
      const moved = await p.eval(() => document.querySelector('input[data-reader="fontSize"]').value);
      await p.eval(() => { document.querySelector('details.enscribe-shell-settings').open = false; });
      const reopened = await sliders();
      if (reopened.fontSize !== moved) faults.push(`${what}: the moved text size slider shows ${reopened.fontSize} when the panel opens again, not ${moved}`);
      for (const k of ['lineHeight', 'width']) {
        if (reopened[k] !== want[k]) faults.push(`${what}: beside a moved slider, the slider ${k} shows ${reopened[k]}, not the page's own ${want[k]}`);
      }
      // Reset: each slider back at the page's own value, the text back at its size.
      await p.eval(() => document.querySelector('[data-reader="reset"]').click());
      const again = await sliders();
      for (const k of Object.keys(want)) {
        if (again[k] !== want[k]) faults.push(`${what}: after Reset the slider ${k} shows ${again[k]}, not the page's own ${want[k]}`);
      }
      const reset = await textPx();
      if (Math.abs(reset - before) > 0.05) faults.push(`${what}: after Reset the text is ${reset}px, not ${before}px as the page gives it`);
    }
    // The page's look changes while the panel is open (as when a theme is picked in the editor's tier, which stands in the
    // same panel): the text size becomes 0.875rem. The reader then takes hold of "Text size" and presses the left arrow:
    // the text gets smaller than the page's new size, as the slider reads the page again before it moves.
    {
      const p = await browser.page(false);
      await p.setViewport({ width: 1280, height: 800 });
      const url = pathToFileURL(join(dir, 'out', 'index.html')).href;
      await p.goto(url);
      await p.eval(() => { try { localStorage.clear(); } catch { /* storage off */ } });
      await p.goto(url);
      await p.eval(async () => {
        document.querySelector('details.enscribe-shell-settings').open = true;
        await new Promise((r) => setTimeout(r, 50));
        const style = document.createElement('style');
        style.textContent = 'html:root { --enscribe-text-base: 0.875rem; }';
        document.head.append(style);
      });
      const textPx = () => p.eval(() => parseFloat(getComputedStyle([...document.querySelectorAll('main p')].find((e) => /Words/.test(e.textContent))).fontSize));
      const changed = await textPx();
      await p.focus('input[data-reader="fontSize"]');
      await p.press('ArrowLeft');
      const stepped = await textPx();
      if (!(stepped < changed)) faults.push(`the look changed while the panel was open (text ${changed}px): the left arrow on "Text size" takes it to ${stepped}px`);
    }
    assert.deepEqual(faults, [], `where the gear's sliders start:\n  ${faults.join('\n  ')}`);
    console.log('PASS: gear-sliders — on a page in the default theme, compact, tufte and with its own text-width, each of the gear\'s sliders starts at the page\'s own value, one step down in "Text size" makes the text smaller, a moved slider keeps its place beside the others, Reset puts the page and the sliders back, and a slider taken hold of after the look changed reads the page again (Tier 2)');
  } finally {
    if (browser) await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await run_tests();
