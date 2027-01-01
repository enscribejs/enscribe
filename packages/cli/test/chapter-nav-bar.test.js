// A book built as one file shows one chapter at a time, by default (notes/specs/book-navigation.md, "A book built as one
// file"; #996; replies 39-122 and 39-123). In a real browser, on a numbered book of the test's own built as one page
// with no option: the chapter shown has one link to the previous chapter and one to the next, each naming its chapter
// as every list does (the number and the title in their own elements; a note in the title is no word of it), and its
// two arrows, and following a link shows that chapter. No words are lost: find-in-page finds a hidden chapter's words
// and shows it, printing prints every chapter, and with scripts off the book is one scroll. `-one-chapter-at-a-time`
// gives one scroll. With page-navigation off, the paging view shows no such links; with the chapter rail off too, the
// page offers no way to a hidden chapter, so it is not paged. Skipped, by the one rule for a test with no browser (#874;
// delivery-browser.mjs, browserToUse).

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { browserToUse, openBrowser } from './delivery-browser.mjs';
import { render } from '../../enscribe/src/interpreter/browser.js';

const CLI = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'enscribe.js');
const BOOK = (config) => '<meta type=book>\n<title | Field book>\n</meta>\n\n'
  + `<config +number-sections ${config}/>\n\n`
  + '<chapter | Wells<note | Measured in spring.>>\n\nThe wells rise in spring.\n\n'
  + '<chapter | Rain>\n\nRain falls in autumn.\n\n'
  + '<chapter | Sand>\n\nSand dries in summer.\n';

/** The prev/next links the page shows, and the chapter it shows. */
// What the reader sees: an element the page draws (a part hidden until found keeps a box of no height, and what it holds
// is not drawn).
const shown = () => ({
  links: [...document.querySelectorAll('a.enscribe-chapter-prev, a.enscribe-chapter-next')]
    .filter((a) => a.checkVisibility() && a.getClientRects().length)
    .map((a) => [a.classList.contains('enscribe-chapter-prev') ? 'prev' : 'next',
      a.querySelector('toc-num')?.textContent ?? null, a.querySelector('toc-title')?.textContent ?? a.textContent.trim()]),
  chapter: [...document.querySelectorAll('book-part')].filter((p) => p.checkVisibility() && p.getBoundingClientRect().height > 0).map((p) => p.id),
  arrows: [...document.querySelectorAll('a.enscribe-chapter-arrow')].filter((a) => a.checkVisibility() && a.getClientRects().length).map((a) => a.getAttribute('aria-label')),
  whole: [...document.querySelectorAll('.enscribe-chapter-showall')].filter((b) => b.checkVisibility() && b.getClientRects().length).map((b) => b.textContent),
});

export async function run_tests() {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-chapter-nav-bar-'));
  let browser = null;
  try {
    // A part that holds chapters (#684), as LaTeX's \part does.
    const PARTED = '<meta type=book>\n<title | Field book>\n</meta>\n\n<chapter #ch:wells | Wells>\n\nThe wells rise in spring.\n\n'
      + '<part #pt:weather | Weather>\n\nWords of the part.\n\n<chapter #ch:rain | Rain>\n\nRain falls in autumn.\n\n<chapter #ch:sand | Sand>\n\nSand dries in summer.\n';
    writeFileSync(join(dir, 'parted.emd'), PARTED);
    const parted = spawnSync(process.execPath, [CLI, 'build', 'parted.emd', '--single-page', '-o', 'parted.html'], { encoding: 'utf8', cwd: dir });
    assert.equal(parted.status, 0, parted.stderr);
    for (const [name, config, words] of [['book', '', []], ['scroll', '', ['--one-chapter-at-a-time=false']], ['quiet', 'page-navigation=false ', []], ['bare', 'chapter-nav=false page-navigation=false ', []]]) {
      writeFileSync(join(dir, `${name}.emd`), BOOK(config));
      const r = spawnSync(process.execPath, [CLI, 'build', `${name}.emd`, '--single-page', ...words, '-o', `${name}.html`],
        { encoding: 'utf8', cwd: dir });
      assert.equal(r.status, 0, r.stderr);
    }
    // A page holds nothing its settings say it does not show (reply 39-127): a book set to one scroll has no arrows
    // written, nor their stylesheet; a paged book has both.
    const body = (name) => { const html = readFileSync(join(dir, `${name}.html`), 'utf8'); return html.slice(html.indexOf('<body')); };
    const arrowsIn = (html) => (html.match(/<nav class="enscribe-chapter-arrows"/g) ?? []).length;
    assert.equal(arrowsIn(body('book')), 3, 'a paged book writes each chapter\'s arrows');
    assert.equal(arrowsIn(body('scroll')), 0, 'a book set to one scroll writes no arrows');
    // The arrows' stylesheet (page-parts/chapter-arrows.css) is the one that draws an arrow's chevron.
    const ARROWS_CSS = '.enscribe-chapter-arrow-glyph {';
    assert.ok(readFileSync(join(dir, 'book.html'), 'utf8').includes(ARROWS_CSS), 'a paged book carries the arrows\' stylesheet');
    assert.ok(!readFileSync(join(dir, 'scroll.html'), 'utf8').includes(ARROWS_CSS), 'a book set to one scroll does not');
    // A book in another page (book-navigation.md, "A book in another page"; reply 39-127): written by the library's
    // render or with --fragment, it is one scroll with its lists, with no paging script and no arrows.
    const PAGING = 'enscribe-chapter-showall';   // the paging script's "Show whole book", which no other part names
    const paged = readFileSync(join(dir, 'book.html'), 'utf8');
    assert.ok(paged.includes(PAGING), 'a book built as one file carries the paging script');
    const library = render(BOOK(''));
    assert.ok(library.includes('enscribe-chapter-rail'), 'the library\'s render writes the book\'s lists');
    assert.ok(!library.includes(PAGING) && arrowsIn(library) === 0, 'and no paging script and no arrows');
    const frag = spawnSync(process.execPath, [CLI, 'render', 'book.emd', '--fragment'], { encoding: 'utf8', cwd: dir });
    assert.equal(frag.status, 0, frag.stderr);
    assert.ok(frag.stdout.includes('enscribe-chapter-rail') && !frag.stdout.includes(PAGING) && arrowsIn(frag.stdout) === 0,
      '--fragment writes the lists, with no paging script and no arrows');
    const asked = spawnSync(process.execPath, [CLI, 'render', 'book.emd', '--fragment', '--one-chapter-at-a-time=true'], { encoding: 'utf8', cwd: dir });
    assert.match(asked.stderr, /`one-chapter-at-a-time` is not used: this document is written into another page/, `asking for paging in a fragment is said: ${asked.stderr}`);
    assert.ok(!asked.stdout.includes(PAGING), 'and not done');
    const use = await browserToUse();
    if (!use) {
      console.log('SKIP: chapter-nav-bar in a real browser — no browser to run in (#874).');
      console.log('      Human check: a numbered book built with --single-page, at its second chapter, '
        + 'shows one "← 1 Wells" and one "3 Sand →", and its two arrows.');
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
      assert.deepEqual(got.arrows, links.map(([dir, n, title]) => `${dir === 'prev' ? 'Previous' : 'Next'} chapter: ${n} ${title}`),
        `and its own arrows, drawn as on a book's pages: ${JSON.stringify(got.arrows)}`);
    }
    // The chapter list marks the chapter shown, not one the paging hides: each chapter is short, so a hidden chapter's
    // place lies above the line where the list marks the last chapter it counts as shown. The list marks a first chapter
    // before the paging script runs; it is read once it has settled, or after three seconds.
    const marked = await at('book', 'sec:rain');
    const current = await marked.eval(async () => {
      const now = () => document.querySelector('.enscribe-chapter-rail a[aria-current="location"]')?.getAttribute('href') ?? null;
      for (let i = 0; i < 150 && now() !== '#sec:rain'; i++) await new Promise((r) => setTimeout(r, 20));
      return now();
    });
    assert.equal(current, '#sec:rain', `the chapter list marks the chapter shown: ${current}`);
    // Opened with no address: the first chapter, with "Show whole book", which shows every chapter.
    const opened = await at('book', '');
    assert.deepEqual((await opened.eval(shown)).chapter, ['sec:wells'], 'the file opens on its first chapter');
    assert.deepEqual((await opened.eval(shown)).whole, ['Show whole book'], 'beside the chapter list, "Show whole book"');
    await opened.click('.enscribe-chapter-showall');
    assert.deepEqual((await opened.eval(shown)).chapter, ['sec:wells', 'sec:rain', 'sec:sand'], '"Show whole book" shows every chapter');
    assert.deepEqual((await opened.eval(shown)).arrows, [], 'and the arrows go: on one scroll each chapter\'s would stand under the one before');
    // No words are lost: find-in-page finds a hidden chapter's words and shows that chapter (a text fragment asks it as
    // the browser's find does); printing prints every chapter; with scripts off the book is one scroll.
    const found = await at('book', 'sec:wells:~:text=Sand%20dries');
    // The browser looks for a text fragment after the page has loaded: wait for it, up to five seconds.
    await found.eval(async () => {
      const drawn = () => { const p = document.getElementById('sec:sand'); return !!p && p.checkVisibility() && p.getBoundingClientRect().height > 0; };
      for (let i = 0; i < 250 && !drawn(); i++) await new Promise((r) => setTimeout(r, 20));
    });
    assert.deepEqual((await found.eval(shown)).chapter, ['sec:sand'], 'finding "Sand dries" shows the chapter that holds it');
    const printed = await at('book', 'sec:rain');
    await printed.emulatePrint(true);
    assert.deepEqual((await printed.eval(shown)).chapter, ['sec:wells', 'sec:rain', 'sec:sand'], 'printing prints every chapter');
    const off = await browser.page(false, { script: false });
    await off.setViewport({ width: 1280, height: 900 });
    await off.goto(pathToFileURL(join(dir, 'book.html')).href);
    assert.deepEqual((await off.eval(shown)).chapter, ['sec:wells', 'sec:rain', 'sec:sand'], 'with scripts off the book is one scroll');
    // A part that holds the shown chapter stays, its own words hidden: its heading is not drawn, and takes no room above
    // the chapter; printing prints the part's words and every chapter.
    const inPart = await at('parted', 'ch:rain');
    const part = () => ({
      chapters: [...document.querySelectorAll('book-part')].filter((p) => p.checkVisibility() && p.getBoundingClientRect().height > 0).map((p) => p.id),
      heading: !!document.querySelector('#pt\\:weather h2')?.checkVisibility(),
      words: [...document.querySelectorAll('#pt\\:weather > p')].some((p) => p.checkVisibility()),
    });
    assert.deepEqual(await inPart.eval(part), { chapters: ['pt:weather', 'ch:rain'], heading: false, words: false }, 'a part around the shown chapter: its own heading and words hidden');
    await inPart.emulatePrint(true);
    assert.deepEqual(await inPart.eval(part), { chapters: ['ch:wells', 'pt:weather', 'ch:rain', 'ch:sand'], heading: true, words: true }, 'printing prints the part\'s words and every chapter');
    // -one-chapter-at-a-time: one scroll, with no "Show whole book".
    const scroll = await (await at('scroll', '')).eval(shown);
    assert.deepEqual([scroll.chapter, scroll.whole, scroll.arrows], [['sec:wells', 'sec:rain', 'sec:sand'], [], []], `--one-chapter-at-a-time=false gives one scroll, with no arrows: ${JSON.stringify(scroll)}`);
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
    console.log('PASS: chapter-nav-bar — a book built as one file shows one chapter at a time by default, with its own links and arrows, "1 Wells" with no note\'s number; no words are lost (find, print, scripts off); -one-chapter-at-a-time is one scroll; page-navigation off leaves no links, and with no rail either the book is not paged (Tier 2, #996)');
  } finally {
    if (browser) await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
