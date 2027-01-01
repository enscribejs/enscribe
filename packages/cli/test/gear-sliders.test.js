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
// (a theme picked in the editor's tier), a slider the reader takes hold of reads the page again before it moves.
// A slider's range takes in the page's own value and the reader's: three more pages set a text width outside the
// slider's 540–1000 px, 30rem (528 px, shown as 520 on a range from 520), 29.5rem (520 px, on a stop: a range from
// 520, not 500) and 70rem (1168 px, shown as 1160 on a range to 1180); on every page each slider runs exactly over
// the range expected there (the built one where the page's value is inside it); on the narrow page the reader steps
// right and back to 520; the 520 the reader set there shows on the home page; and a reader who set 600 on the home
// page finds the narrow page's range from 520 all the same. Skipped, by the one rule for a test with no browser
// (#874; delivery-browser.mjs, browserToUse). Every input below was written for this test.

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
  ['a document with text-width=30rem, narrower than the slider\'s range', 'narrow', '<config text-width=30rem />\n\n', { fontSize: '1', lineHeight: '1.65', width: '520' }],
  ['a document with text-width=29.5rem, on a stop below the slider\'s range', 'edge', '<config text-width=29.5rem />\n\n', { fontSize: '1', lineHeight: '1.65', width: '520' }],
  ['a document with text-width=70rem, wider than the slider\'s range', 'wide', '<config text-width=70rem />\n\n', { fontSize: '1', lineHeight: '1.65', width: '1160' }],
];
// Each slider's range as the panel is built (buildSettingsPanel's READER_KNOBS), and the width's range expected on the
// pages whose width lies outside it: grown to the first stop at or beyond the page's value, no further.
const BUILT = { fontSize: { min: 0.85, max: 1.3 }, lineHeight: { min: 1.3, max: 2 }, width: { min: 540, max: 1000 } };
const GROWN = { narrow: { width: { min: 520, max: 1000 } }, edge: { width: { min: 520, max: 1000 } }, wide: { width: { min: 540, max: 1180 } } };

export async function run_tests() {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-gear-sliders-'));
  let browser = null;
  try {
    for (const [, folder, config] of PAGES) {
      mkdirSync(join(dir, folder), { recursive: true });
      const title = folder === 'home' ? 'Home' : folder[0].toUpperCase() + folder.slice(1);
      writeFileSync(join(dir, folder, 'index.emd'), `<meta type=article>\n<title | ${title}>\n</meta>\n\n${config}Words of the ${folder} page, about the tide tables.\n`);
    }
    writeFileSync(join(dir, 'index.emd'), '<meta type=website>\n<title | Field Notes>\n</meta>\n\n<nav>\n'
      + '<item src="home" +homepage | Home>\n<item src="compact" | Compact>\n<item src="tufte" | Tufte>\n<item src="measure" | Measure>\n'
      + '<item src="narrow" | Narrow>\n<item src="edge" | Edge>\n<item src="wide" | Wide>\n</nav>\n');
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
      // Each slider runs over the range expected on this page, and holds the page's own value, measured here as the
      // page shows it.
      const ranges = await p.eval(() => {
        const root = document.documentElement;
        const probe = (css, where) => {
          const d = document.createElement('div');
          d.style.cssText = `position:absolute;visibility:hidden;${css}`;
          where.append(d);
          const r = { width: d.getBoundingClientRect().width, size: parseFloat(getComputedStyle(d).fontSize) };
          d.remove();
          return r;
        };
        const own = {
          width: probe('width:var(--enscribe-content-width)', document.body).width,
          fontSize: probe('font-size:var(--enscribe-text-base)', root).size / parseFloat(getComputedStyle(root).fontSize),
          lineHeight: parseFloat(getComputedStyle(root).getPropertyValue('--enscribe-line-height')),
        };
        const out = {};
        for (const inp of document.querySelectorAll('input[data-reader]')) {
          const k = inp.getAttribute('data-reader');
          out[k] = { min: +inp.min, max: +inp.max, step: +inp.step, own: own[k] };
        }
        return out;
      });
      for (const [k, r] of Object.entries(ranges)) {
        if (!(r.own >= r.min - 1e-6 && r.own <= r.max + 1e-6)) faults.push(`${what}: the slider ${k} runs ${r.min}–${r.max}, without the page's own ${+r.own.toFixed(4)}`);
        const expect = GROWN[folder]?.[k] ?? BUILT[k];
        if (Math.abs(r.min - expect.min) > 1e-6 || Math.abs(r.max - expect.max) > 1e-6) faults.push(`${what}: the slider ${k} runs ${r.min}–${r.max}, not ${expect.min}–${expect.max}`);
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
    // On the narrow page (528 px) the reader steps the width slider right and back with the arrows: back at the range's
    // first stop, 520. The range did not shrink to the reader's 540 between the two steps. The 520 the reader then
    // has shows on the home page too, whose own range is 540–1000.
    {
      const p = await browser.page(false);
      await p.setViewport({ width: 1280, height: 800 });
      const narrow = pathToFileURL(join(dir, 'out', 'narrow', 'index.html')).href;
      await p.goto(narrow);
      await p.eval(() => { try { localStorage.clear(); } catch { /* storage off */ } });
      await p.goto(narrow);
      const open = () => p.eval(async () => {
        document.querySelector('details.enscribe-shell-settings').open = true;
        await new Promise((r) => setTimeout(r, 50));
        return document.querySelector('input[data-reader="width"]').value;
      });
      await open();
      await p.focus('input[data-reader="width"]');
      await p.press('ArrowRight');
      const right = await p.eval(() => document.querySelector('input[data-reader="width"]').value);
      await p.press('ArrowLeft');
      const back = await p.eval(() => document.querySelector('input[data-reader="width"]').value);
      if (back !== '520') faults.push(`on a page 528 px wide, the width slider stepped right (to ${right}) and back shows ${back}, not 520`);
      await p.goto(pathToFileURL(join(dir, 'out', 'index.html')).href);
      const onHome = await open();
      if (onHome !== back) faults.push(`a width of ${back} px the reader set on the narrow page shows as ${onHome} on the home page`);
    }
    // A reader who set a width of 600 on the home page opens the narrow page: the slider shows the reader's 600, and its
    // range takes in the page's own 528 all the same, from 520, so the reader can slide back toward the page's width.
    {
      const p = await browser.page(false);
      await p.setViewport({ width: 1280, height: 800 });
      const home = pathToFileURL(join(dir, 'out', 'index.html')).href;
      await p.goto(home);
      await p.eval(() => { try { localStorage.clear(); } catch { /* storage off */ } });
      await p.goto(home);
      await p.eval(async () => {
        document.querySelector('details.enscribe-shell-settings').open = true;
        await new Promise((r) => setTimeout(r, 50));
        const inp = document.querySelector('input[data-reader="width"]');
        inp.value = '600';
        inp.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await p.goto(pathToFileURL(join(dir, 'out', 'narrow', 'index.html')).href);
      const seen = await p.eval(async () => {
        document.querySelector('details.enscribe-shell-settings').open = true;
        await new Promise((r) => setTimeout(r, 50));
        const inp = document.querySelector('input[data-reader="width"]');
        return { value: inp.value, min: inp.min, width: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--enscribe-content-width')) };
      });
      if (seen.value !== '600' || seen.width !== 600) faults.push(`a reader's 600 shows as ${seen.value} on the narrow page, its width ${seen.width}`);
      if (seen.min !== '520') faults.push(`with the reader's 600, the narrow page's width slider runs from ${seen.min}, not from 520 (the page's own 528)`);
    }
    assert.deepEqual(faults, [], `where the gear's sliders start:\n  ${faults.join('\n  ')}`);
    console.log('PASS: gear-sliders — on a page in the default theme, compact, tufte and with its own text-width, each of the gear\'s sliders starts at the page\'s own value, one step down in "Text size" makes the text smaller, a moved slider keeps its place beside the others, Reset puts the page and the sliders back, and a slider taken hold of after the look changed reads the page again; on pages 528, 520 and 1168 px wide each slider runs over the range expected there, grown to the first stop at or beyond the page\'s own value, the arrows step back to it, a value the reader set there shows on the home page, and a reader\'s value elsewhere leaves the page\'s own in the range (Tier 2)');
  } finally {
    if (browser) await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await run_tests();
