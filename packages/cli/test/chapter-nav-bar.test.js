// The paging view keeps each chapter's own foot links (notes/specs/book-navigation.md, "The opt-in paging view"; #996).
// In a real browser, on a numbered book of the test's own built as one page with --toc --chapter-nav: the chapter shown
// has one link to the previous chapter and one to the next, each naming its chapter as every list does (the number and
// the title in their own elements; a note in the title is no word of it), and following one shows that chapter. With
// page-navigation off, the paging view shows no such links; with the chapter rail off too, the page offers no way to a
// hidden chapter, so it is not paged. Skipped, by the one rule for a test with no browser (#874;
// delivery-browser.mjs, browserToUse).

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { browserToUse, openBrowser } from './delivery-browser.mjs';

const CLI = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'enscribe.js');
const BOOK = (config) => '<meta type=book>\n<title | Field book>\n</meta>\n\n'
  + `<config +number-sections ${config}/>\n\n`
  + '<chapter | Wells<note | Measured in spring.>>\n\nThe wells rise in spring.\n\n'
  + '<chapter | Rain>\n\nRain falls in autumn.\n\n'
  + '<chapter | Sand>\n\nSand dries in summer.\n';

/** The prev/next links the page shows, and the chapter it shows. */
const shown = () => ({
  links: [...document.querySelectorAll('a.enscribe-chapter-prev, a.enscribe-chapter-next')]
    .filter((a) => a.getClientRects().length)
    .map((a) => [a.classList.contains('enscribe-chapter-prev') ? 'prev' : 'next',
      a.querySelector('toc-num')?.textContent ?? null, a.querySelector('toc-title')?.textContent ?? a.textContent.trim()]),
  chapter: [...document.querySelectorAll('book-part')].filter((p) => p.getClientRects().length).map((p) => p.id),
});

export async function run_tests() {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-chapter-nav-bar-'));
  let browser = null;
  try {
    for (const [name, config] of [['book', ''], ['quiet', 'page-navigation=false '], ['bare', 'chapter-nav=false page-navigation=false ']]) {
      writeFileSync(join(dir, `${name}.emd`), BOOK(config));
      const r = spawnSync(process.execPath, [CLI, 'build', `${name}.emd`, '--toc', '--chapter-nav', '--single-page', '-o', `${name}.html`],
        { encoding: 'utf8', cwd: dir });
      assert.equal(r.status, 0, r.stderr);
    }
    const use = await browserToUse();
    if (!use) {
      console.log('SKIP: chapter-nav-bar in a real browser — no browser to run in (#874).');
      console.log('      Human check: a numbered book built with --toc --chapter-nav --single-page, at its second chapter, '
        + 'shows one "← 1 Wells" and one "3 Sand →".');
      return;
    }
    browser = await openBrowser(use.driver, use.executable);
    const at = async (name, hash) => {
      const p = await browser.page(false);
      await p.setViewport({ width: 1280, height: 900 });
      await p.goto(`${pathToFileURL(join(dir, `${name}.html`)).href}#${hash}`);
      return p;
    };
    const want = {
      'sec:wells': [['next', '2', 'Rain']],
      'sec:rain': [['prev', '1', 'Wells'], ['next', '3', 'Sand']],
      'sec:sand': [['prev', '2', 'Rain']],
    };
    for (const [hash, links] of Object.entries(want)) {
      const got = await (await at('book', hash)).eval(shown);
      assert.deepEqual(got.chapter, [hash], `the paging view at #${hash} shows that chapter alone: ${JSON.stringify(got.chapter)}`);
      assert.deepEqual(got.links, links, `the paging view at #${hash} shows its chapter's own links, each once: ${JSON.stringify(got.links)}`);
    }
    // Following the link to the next chapter shows it.
    const p = await at('book', 'sec:wells');
    await p.eval(() => [...document.querySelectorAll('a.enscribe-chapter-next')].find((a) => a.getClientRects().length).click());
    assert.deepEqual((await p.eval(shown)).chapter, ['sec:rain'], 'following the link to the next chapter shows it');
    assert.equal(await p.eval(() => location.hash), '#sec:rain', 'and the address names it');
    // page-navigation off: no prev/next links, as on every surface.
    const quiet = await (await at('quiet', 'sec:rain')).eval(shown);
    assert.deepEqual(quiet.links, [], `with page-navigation off the paging view shows no prev/next links: ${JSON.stringify(quiet.links)}`);
    assert.deepEqual(quiet.chapter, ['sec:rain'], 'and still pages, as the chapter rail leads to the others');
    // The chapter rail off too: no way to a hidden chapter, so the book is not paged.
    const bare = await (await at('bare', 'sec:rain')).eval(shown);
    assert.deepEqual(bare.chapter, ['sec:wells', 'sec:rain', 'sec:sand'], `with no rail and no foot links every chapter stays shown: ${JSON.stringify(bare.chapter)}`);
    console.log('PASS: chapter-nav-bar — the paging view shows each chapter\'s own prev/next links once, "1 Wells" with no note\'s number, they lead on, page-navigation off leaves none, and with no rail either the book is not paged (Tier 2, #996)');
  } finally {
    if (browser) await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
