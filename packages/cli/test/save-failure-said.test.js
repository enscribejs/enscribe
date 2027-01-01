// A save that fails is said (#1111; delivery-modes.md, "The status beside Save says what happened"). In a real browser,
// an editable one-file page is edited and saved with the browser's file API stood in for, as the browser gives it:
// (A) the file the reader chose cannot be written; (B) a first save works, then the file is gone (moved away), so the
// page forgets it and the next Save asks where to save; (C) the reader closes the save picker, which is no failure;
// (D) the note of a failed save stays through an edit, until the next save. Skipped, by the one rule for a test with
// no browser (#874; delivery-browser.mjs, browserToUse).

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { browserToUse, openBrowser } from './delivery-browser.mjs';
import { buildSingleFile } from '../src/build-live.js';

const SOURCE = '<meta>\n<title | Tea>\n</meta>\n\nWords about tea.\n';

// The browser's file API, stood in for in the page. `plan` holds one entry for each time the save picker is opened:
// 'abort' (the reader closes it), 'cannot-write' (the file chosen cannot be written), or 'ok' (a file that is written
// until the test sets `window.__gone`; then writing it fails as writing a moved file does).
function standIn(plan) {
  window.__calls = { picker: 0, writes: 0 };
  const next = [...plan];
  Object.defineProperty(window, 'showSaveFilePicker', {
    configurable: true, writable: true,
    value: async () => {
      window.__calls.picker += 1;
      const what = next.shift() ?? 'ok';
      if (what === 'abort') throw new DOMException('The user aborted a request.', 'AbortError');
      return {
        name: 'tea.html',
        createWritable: async () => {
          if (what === 'cannot-write') throw new DOMException('The request is not allowed by the user agent.', 'NotAllowedError');
          if (window.__gone) throw new DOMException('A requested file or directory could not be found.', 'NotFoundError');
          return { write: async () => { window.__calls.writes += 1; }, close: async () => {} };
        },
      };
    },
  });
}

const statusOf = (page) => page.eval(() => ({
  text: document.querySelector('[data-edit-status]')?.textContent ?? null,
  why: document.querySelector('[data-edit-why]')?.textContent ?? null,
  calls: { ...window.__calls },
}));

// Save, and wait until the button can be pressed again: the save has ended.
async function save(page) {
  await page.click('[data-edit-save]');
  await page.eval(async () => {
    const btn = document.querySelector('[data-edit-save]');
    for (let i = 0; i < 100 && btn.disabled; i++) await new Promise((r) => setTimeout(r, 20));
    await new Promise((r) => setTimeout(r, 50));
  });
}

export async function run_tests() {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-save-failure-said-'));
  let browser = null;
  try {
    const src = join(dir, 'tea.emd');
    writeFileSync(src, SOURCE, 'utf8');
    const { html } = buildSingleFile({ master: src, delivery: 'inlined', edit: true });
    const file = join(dir, 'tea.html');
    writeFileSync(file, html, 'utf8');

    const use = await browserToUse();
    if (!use) {
      console.log('SKIP: save-failure-said in a real browser — no browser to run in (#874).');
      console.log('      Human check: in Chrome, open an editable one-file page, edit it, Save it, move the file away, '
        + 'edit and Save again: the status says "Save failed", and the next Save asks where to save.');
      return;
    }
    browser = await openBrowser(use.driver, use.executable);
    const opened = async (plan) => {
      const page = await browser.page(true);
      await page.goto(pathToFileURL(file).href);
      await page.waitFor('.cm-editor', 8000);
      await page.waitFor('.cm-content', 3000);
      await page.type('.cm-content', 'An edit. ');
      await page.eval(standIn, plan);
      return page;
    };
    const UNSAVED = 'Unsaved edits: click Save to keep them.';

    // (A) The file chosen cannot be written: said, with the browser's reason; the edits are still in the page.
    const a = await opened(['cannot-write']);
    await save(a);
    const failed = await statusOf(a);
    assert.equal(failed.text, 'unsaved · Save failed', `(A) the status says the save failed: ${JSON.stringify(failed)}`);
    assert.ok(failed.why.startsWith(`${UNSAVED} The file could not be written: The request is not allowed by the user agent.`),
      `(A) the sentence behind it gives the browser's reason: ${failed.why}`);
    assert.ok(failed.why.endsWith('Your edits are still in the page: click Save to try again.'), `(A) and says the edits are kept: ${failed.why}`);
    // (D) An edit after it: still unsaved, and the note of the failed save stays.
    await a.type('.cm-content', 'More. ');
    assert.equal((await statusOf(a)).text, 'unsaved · Save failed', '(D) an edit keeps the note of the failed save');
    console.log('PASS: save-failure-said — a file that cannot be written is said beside "unsaved", with the browser\'s reason, and the note stays through an edit');

    // (B) A first save works; then the file is moved away: said, and the next Save asks where to save.
    const b = await opened(['ok', 'ok']);
    await save(b);
    const saved = await statusOf(b);
    assert.equal(saved.text, 'saved', `(B) the first save works: ${JSON.stringify(saved)}`);
    await b.type('.cm-content', 'More. ');
    await b.eval(() => { window.__gone = true; });
    await save(b);
    const gone = await statusOf(b);
    assert.equal(gone.text, 'unsaved · Save failed', `(B) a save to a moved file is said: ${JSON.stringify(gone)}`);
    assert.match(gone.why, /The file could not be written: A requested file or directory could not be found\./, `(B) with its reason: ${gone.why}`);
    assert.equal(gone.calls.picker, 1, '(B) that save went to the file kept from the first, without asking');
    await b.eval(() => { window.__gone = false; });
    await save(b);
    const again = await statusOf(b);
    assert.equal(again.calls.picker, 2, `(B) the next Save asks where to save: ${JSON.stringify(again)}`);
    assert.equal(again.calls.writes, 2, '(B) and writes the file chosen');
    assert.equal(again.text, 'saved', `(B) the page is saved, and the note is gone: ${JSON.stringify(again)}`);
    assert.equal(again.why, 'Saved in tea.html, the file you chose.', '(B) the sentence names the file chosen');
    console.log('PASS: save-failure-said — a save to a file that was moved is said, the page forgets the file, and the next Save asks where to save');

    // (C) The reader closes the save picker: no failure, nothing more is said.
    const c = await opened(['abort']);
    await save(c);
    const closed = await statusOf(c);
    assert.equal(closed.text, 'unsaved', `(C) a closed save picker leaves the page unsaved, and says no more: ${JSON.stringify(closed)}`);
    assert.equal(closed.why, UNSAVED, '(C) its sentence is unsaved\'s alone');
    console.log('PASS: save-failure-said — closing the save picker is no failure: the page stays unsaved and says no more');
  } finally {
    if (browser) await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  run_tests().catch((err) => { console.error(err); process.exitCode = 1; });
}
