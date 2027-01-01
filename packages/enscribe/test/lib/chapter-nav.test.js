// One chapter at a time: a book written as one file shows one part at a time, by the book's setting
// `one-chapter-at-a-time`, on by default (book-navigation.md, "A book built as one file"; replies 39-122, 39-123).
// This test pins the gate: a book written whole pages unless the setting is off; an article never does; a page of a
// book built as pages (its builder marks the run) gets no lists and no paging; and the script is valid JS.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { VFile } from 'vfile';
import { buildEnscribePipeline } from '../../src/interpreter/index.js';
import { ENSCRIBE_BOOK_PAGE } from '../../src/core/file-data-keys.js';
import { chapterNavJs } from '../../src/interpreter/assets/chapter-nav-asset.js';
const CHAPTER_NAV_JS = chapterNavJs();
import { JSDOM } from 'jsdom';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');
const render = (src, opts = {}) =>
  String(buildEnscribePipeline({ embedResources: false, ...opts }).processSync(src));
// A unique marker of the injected PAGING script (its "show whole book" toggle).
const hasPaging = (html) => html.includes("'Show whole book'") && html.includes('enscribe-chapter-showall');

const ARTICLE = `<# A #>\n\nx\n\n<# B #>\n\ny\n\n<# C #>\n\nz\n\n<# D #>\n\nw`;

export async function run() {
  const book = readFileSync(join(FIXTURES, 'document-44-cross-feature-monograph.emd'), 'utf8');

  // ── gating: a book written whole shows one chapter at a time, unless its setting is off ─
  assert.ok(hasPaging(render(book)), 'a book written as one file pages by default');
  assert.ok(!hasPaging(render('<config -one-chapter-at-a-time />\n\n' + book)), '<config -one-chapter-at-a-time /> gives one scroll');
  assert.ok(!hasPaging(render(book, { settings: { 'one-chapter-at-a-time': false } })), 'so does the run\'s setting');
  assert.ok(!hasPaging(render(ARTICLE)), 'an article never gets the paging view');
  console.log('PASS: a book written as one file shows one chapter at a time by default; -one-chapter-at-a-time gives one scroll');

  // ── the book's lists by its settings; a page of a book built as pages gets none from the compiler ─────
  {
    const def = render(book);
    assert.ok(/enscribe-layout--book/.test(def), 'a book written as one file renders the reading-interface layout, with no option');
    assert.ok(!def.includes('class="chapter-hidden"'), 'no chapter-hidden in the built output: the script hides a part as it runs');
    const page = String(buildEnscribePipeline({ embedResources: false }).processSync(new VFile({ value: book, data: { [ENSCRIBE_BOOK_PAGE]: true } })));
    assert.ok(!/enscribe-layout--book|enscribe-chapter-rail/.test(page) && !hasPaging(page), 'a run marked as one page of a book built as pages gets no lists and no paging: its frame has them');
    console.log('PASS: a book written as one file shows its lists; a page of a book built as pages gets them from its frame');
  }

  // ── the paging script is valid JavaScript ────────────────────────────────────
  {
    assert.doesNotThrow(() => new Function(CHAPTER_NAV_JS), 'paging script parses');
    assert.ok(/DOMContentLoaded/.test(CHAPTER_NAV_JS) && /querySelectorAll\('book-part'\)/.test(CHAPTER_NAV_JS),
      'script defers to DOM-ready and operates on book-part elements');
    // Slice C: the paging script no longer writes its own ToC highlight (scroll-spy
    // is the sole highlighter) — the competing `.active` write is gone.
    assert.ok(!/classList\.toggle\('active'/.test(CHAPTER_NAV_JS), 'paging script no longer competes for the ToC active class (scroll-spy is sole)');
    console.log('PASS: the paging script is valid, DOM-ready-guarded, and no longer competes for the highlight');
  }

  // ── #1110: the paging script takes a plain click on an in-page link only ───────
  {
    const src = '<meta type=book>\n<title | Paged>\n</meta>\n\n<chapter | One>\n\nSee <xref @sec:far>.\n\n<chapter | Two>\n\n<# #sec:far | Far #>\n\nWords.\n';
    // An address of its own: the script writes the chapter shown into the address (history.replaceState).
    const open = () => new JSDOM(render(src), { runScripts: 'dangerously', url: 'http://localhost/paged.html' });
    // Hidden as the script hides a part: until found, where the page can search it (jsdom can), else by the class.
    const hidden = (dom) => { const p = dom.window.document.querySelectorAll('book-part')[1]; return p.getAttribute('hidden') === 'until-found' || p.classList.contains('chapter-hidden'); };
    for (const [what, init, takes] of [['a plain click', {}, true], ['Ctrl', { ctrlKey: true }, false], ['Cmd', { metaKey: true }, false], ['Shift', { shiftKey: true }, false], ['Alt', { altKey: true }, false]]) {
      const dom = open();
      // The script starts when the page has loaded, which jsdom does after the constructor returns.
      await new Promise((resolve) => (dom.window.document.readyState === 'complete' ? resolve() : dom.window.addEventListener('load', resolve)));
      assert.ok(hidden(dom), 'the paging view shows one chapter: the second is hidden');
      const link = dom.window.document.querySelector('book-part a.xref[href="#sec:far"]');
      assert.ok(link, 'chapter one holds a link to a section of chapter two');
      let taken = null;
      const record = (e) => { taken = e.defaultPrevented; e.preventDefault(); };
      dom.window.addEventListener('click', record);
      link.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true, ...init }));
      assert.strictEqual(taken, takes, `${what}: ${takes ? 'the script takes it' : 'the browser keeps it'}`);
      assert.strictEqual(hidden(dom), !takes, `${what}: chapter two is ${takes ? 'shown' : 'left hidden'}`);
      dom.window.close();
    }
    console.log('PASS: #1110 — the paging script takes a plain click on an in-page link, and leaves a click with a key held to the browser');
  }
  console.log('All chapter-nav (one chapter at a time) tests passed.');

}
