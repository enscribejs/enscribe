// Self-saving single-file document — pure unit test (#351).
//
// SAVE serializes the edited source back into the single-file vessel by reusing its EXACT structure:
// set ONLY the `<template id="enscribe-source">` content, in a copy of the page's tree as it was loaded, and
// touch nothing else (design-page-from-its-own-tree-1.md, step 7). The load-bearing property is proved here
// on the page as the browser holds it: since emitSingleFileShell embeds the source ONLY in that template,
// saving vessel-A with source B must give EXACTLY vessel-B as the browser holds it (`asWritten`) — i.e. the
// asset-delivery mode (inlined vs CDN), the chrome, and the bootstrap are all preserved untouched. (The in-browser
// snapshot + write path — File System Access / download + reopen self-render — is Tier-2 in
// packages/cli/test/delivery-browser.mjs, exercised in a real headless browser.)
//
// The status beside Save, and the question before an unsaved change is lost (#708), are tested on a
// mounted page in jsdom, with a stand-in editor and stand-ins for the browser's file picker: whether the
// page holds the browser's leave event is the whole rule. That a real browser then asks is the browser's.

import assert from 'node:assert';
import { JSDOM, VirtualConsole } from 'jsdom';
import { emitSingleFileShell } from '../src/interpreter/index.js';
import { escapeHtml } from '../src/core/escape-html.js';
import { serializeSavedFile, suggestedFileName } from '../src/master-document/save-single-file.js';
import { SAVE_STATUS } from '../src/master-document/live-edit-view.js';
import { mountLiveDocument } from '../src/interpreter/browser.js';

const SRC_A = '<meta type=article>\n<title | A>\n</meta>\n\n<section | Intro>\nHello, with math $E=mc^2$.\n';
const SRC_B = '<meta type=article>\n<title | A>\n</meta>\n\n<section | Intro>\nEdited body with a figure and $x^2$.\n';
// A source that stresses the carrier: entities, a literal </template>, a </script>, and markup.
const SRC_TRICKY = '<meta type=article />\nA & B < C > D; </template> </script> <fig #f png>iVBOR</fig>\n';

// Dummy inlined bytes (the shape emitSingleFileShell expects for inlined delivery). Content is opaque to
// the swap — the point is that whatever chrome the vessel carries is preserved verbatim across a save.
// CRUCIAL regression guard: the engine bytes here CONTAIN the literal `<template id="enscribe-source">`,
// exactly as the REAL bundle does (it carries emitSingleFileShell's own source). The inlined engine sits
// in a <script> AFTER the real template; those words are no element, and Save finds the template by its place
// in the tree. The assertions below compare the whole saved page, so they fail loudly if the swap ever hits the
// engine copy.
const INLINE = {
  engine: 'window.enscribe = {}; /* the bundle carries emitSingleFileShell: <template id="enscribe-source"> */',
  defaultCss: 'body{color:#111}',
  shellCss: '.enscribe-edit-save{}',
  displayHead: '<style>/* fonts + katex */</style>',
  editor: 'export const codeMirrorEditorFactory = () => ({});',
};

const wait = (ms = 5) => new Promise((r) => setTimeout(r, ms));

/**
 * A page with its editor open, as a reader has it: `oneFile` carries its source (so it has Save), else it does
 * not. `type(text)` edits; `save(picker)` presses Save with that stand-in for the browser's file picker
 * (undefined: a browser with none, which downloads); `held()` says whether the page asks before it is left.
 */
async function openEditView({ oneFile }) {
  const virtualConsole = new VirtualConsole();   // jsdom does not follow a download link, and says so
  const carried = oneFile ? `<template id="enscribe-source">${escapeHtml(SRC_A)}</template>` : '';
  const dom = new JSDOM(`<!DOCTYPE html><html><body><div id="root"></div>${carried}</body></html>`,
    { url: 'https://example.com/cups.html?edit', virtualConsole });
  const { window } = dom;
  const before = { window: global.window, document: global.document, location: Object.getOwnPropertyDescriptor(global, 'location') };
  global.window = window;
  global.document = window.document;
  Object.defineProperty(global, 'location', { value: window.location, configurable: true });
  let editor = null;
  await mountLiveDocument('#root', SRC_A, {
    edit: true, editDebounceMs: 0, editorFactory: () => ({ mount(el, given) { editor = given; return {}; } }),
  });
  const bar = () => window.document.querySelector('[data-edit-status]');
  return {
    type: (text) => editor.onChange(text),
    save: async (picker) => {
      window.showSaveFilePicker = picker;
      window.document.querySelector('[data-edit-save]').click();
      await wait();
    },
    status: () => bar().textContent,
    why: () => window.document.querySelector('[data-edit-why]').textContent,
    held: () => {
      const leaving = new window.Event('beforeunload', { cancelable: true });
      window.dispatchEvent(leaving);
      return leaving.defaultPrevented;
    },
    close: async () => {
      await wait();   // let the preview's last render finish on this page
      global.window = before.window;
      global.document = before.document;
      if (before.location) Object.defineProperty(global, 'location', before.location); else delete global.location;
    },
  };
}
/** The browser's file picker, where the reader picks `name`; `during` runs while the file is written. */
const pickerChoosing = (name, during = () => {}) => async () => ({
  name, createWritable: async () => ({ write: async () => { during(); }, close: async () => {} }),
});
const pickerCancelled = async () => { throw Object.assign(new Error('The user aborted a request.'), { name: 'AbortError' }); };

export async function run() {
  // ── #708 — the page asks before an unsaved change is lost, and only then ─────────────────────
  {
    const page = await openEditView({ oneFile: true });
    try {
      assert.strictEqual(page.held(), false, '#708: nothing is unsaved yet, so leaving the page is not questioned');
      page.type(SRC_B);
      assert.strictEqual(page.status(), 'unsaved', '#708: an edit is unsaved');
      assert.strictEqual(page.held(), true, '#708: an unsaved change must not be lost without a question: the page no longer asks before it is left (reload, close, a link)');
      page.type(SRC_A);
      assert.deepStrictEqual([page.status(), page.held()], ['saved', false], '#708: the edit taken back leaves nothing to lose');
      page.type(SRC_B);
      await page.save(pickerCancelled);
      assert.deepStrictEqual([page.status(), page.held()], ['unsaved', true], '#708: a cancelled save saved nothing, so the page still asks');
      await page.save(pickerChoosing('tea.html'));
      assert.deepStrictEqual([page.status(), page.held()], ['saved', false], '#708: a saved change is not asked about');
      assert.ok(page.why().includes('tea.html'), `#708: the sentence behind the status names the file the reader chose; got: ${page.why()}`);
      page.type(SRC_A);
      assert.deepStrictEqual([page.status(), page.held()], ['unsaved', true], '#708: the next edit is unsaved again, even back to the text the page opened with');
      console.log('PASS: #708 — an unsaved change is asked about before the page is left; a saved, undone or absent one is not');
    } finally { await page.close(); }
  }

  // ── #708 — an edit made while the file is being written is not in it ─────────────────────────
  {
    const page = await openEditView({ oneFile: true });
    try {
      page.type(SRC_B);
      await page.save(pickerChoosing('cups.html', () => page.type(`${SRC_B}One more sentence.\n`)));
      assert.deepStrictEqual([page.status(), page.held()], ['unsaved', true],
        '#708: what was typed while the file was written is not in the file, so it is unsaved and asked about');
      console.log('PASS: #708 — an edit made during a save stays unsaved');
    } finally { await page.close(); }
  }

  // ── #708 — a save that downloads says where the change went, and that this page is still old ──
  {
    const page = await openEditView({ oneFile: true });
    try {
      page.type(SRC_B);
      await page.save(undefined);   // Firefox and Safari have no file picker
      assert.strictEqual(page.status(), 'saved in the downloaded file', '#708: the status says where a downloaded change is');
      assert.ok(/load this page again and it shows the old text/i.test(page.why()), `#708: the sentence behind the status says this page's own file still holds the old text; got: ${page.why()}`);
      assert.strictEqual(page.held(), false, '#708: the change is in the downloaded file, so nothing is about to be lost');
      page.type(SRC_A);
      assert.deepStrictEqual([page.status(), page.held()], ['unsaved', true], '#708: an edit after the download is unsaved');
      console.log('PASS: #708 — a download says the change is in the downloaded file and this page holds the old text');
    } finally { await page.close(); }
  }

  // ── #708 — a download of a page with no edits holds the same text: nothing is old ────────────
  {
    const page = await openEditView({ oneFile: true });
    try {
      await page.save(undefined);
      assert.deepStrictEqual([page.status(), page.why()], ['saved', 'Nothing is unsaved.'],
        '#708: with nothing edited, the downloaded file and this page hold the same text, so the words do not call this page old');
    } finally { await page.close(); }
  }

  // ── #708, #1111 — a save that fails is said, and the next Save asks where to save ─────────────
  {
    const page = await openEditView({ oneFile: true });
    // The browser's file picker, counted, where the reader picks `name`, and whose file is written by `write`.
    let asked = 0;
    const picker = (name, write) => async () => {
      asked += 1;
      return { name, createWritable: async () => ({ write: async () => write(), close: async () => {} }) };
    };
    const full = () => { throw new Error('the disk is full.'); };
    const FAILED = (reason) => `The file could not be written: ${reason}.`;
    try {
      page.type(SRC_B);
      await page.save(picker('cups.html', full));
      assert.deepStrictEqual([page.status(), page.held()], ['unsaved · Save failed', true],
        '#1111: a save that failed is said beside "unsaved", and saved nothing, so the page still asks');
      assert.strictEqual(page.why(), `${SAVE_STATUS.unsaved.title} ${FAILED('the disk is full')}`, '#1111: the sentence behind it adds the reason');
      page.type(`${SRC_B}More.\n`);
      assert.strictEqual(page.status(), 'unsaved · Save failed', '#1111: an edit keeps the note of the failed save');
      page.type(SRC_A);
      assert.strictEqual(page.status(), 'saved · Save failed', '#1111: so does an edit back to the text last written: the note stays until a save works');
      await page.save(pickerCancelled);
      assert.strictEqual(page.status(), 'saved · Save failed', '#1111: closing the save picker is no save: the note stays');
      // A save that works, then the file is moved away: said, and the file is forgotten, so the next Save asks.
      let fault = null;   // what writing the kept file throws, as the browser throws it
      const kept = picker('tea.html', () => { if (fault) throw fault; });
      page.type(SRC_B);
      asked = 0;
      await page.save(kept);
      assert.deepStrictEqual([page.status(), page.why()], ['saved', 'Saved in tea.html, the file you chose.'], '#1111: the save works, and the note is gone');
      fault = Object.assign(new Error('A requested file or directory could not be found.'), { name: 'NotFoundError' });
      await page.save(kept);   // no edit since: the page says the text is saved, and that this save failed
      assert.deepStrictEqual([page.status(), asked], ['saved · Save failed', 1], '#1111: a save to the kept file, moved away, is said, with no new edit too, and asked nothing');
      assert.strictEqual(page.why(), `Saved in tea.html, the file you chose. ${FAILED('A requested file or directory could not be found')}`, '#1111: with the browser\'s reason');
      fault = null;
      await page.save(kept);
      assert.deepStrictEqual([page.status(), asked], ['saved', 2], '#1111: the file that could not be written is forgotten: the next Save asks where to save');
      // The browser's AbortError from writing the kept file, not from its picker, is a failure, not a cancel.
      page.type(SRC_A);
      fault = Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' });
      await page.save(kept);
      assert.deepStrictEqual([page.status(), asked], ['unsaved · Save failed', 2], '#1111: an AbortError from writing the kept file is a failure: said');
      console.log('PASS: #1111 — a save that fails is said beside the status with its reason until a save works, and the next Save asks where to save; only the picker\'s cancel is no failure');
    } finally { await page.close(); }
  }

  // ── #708 — a page with no Save never asks: there is nothing better to answer ─────────────────
  {
    const page = await openEditView({ oneFile: false });
    try {
      page.type(SRC_B);
      assert.strictEqual(page.held(), false, '#708: a page that cannot save (the playground, a served document) does not ask');
      console.log('PASS: #708 — a page with no Save leaves without a question');
    } finally { await page.close(); }
  }

  // What Save is given: the page's tree as the browser holds it once the page is loaded (its root element), before
  // anything is drawn in it; and what a page's file is, read the same way.
  const loaded = (html) => new JSDOM(html).window.document.documentElement;
  const asWritten = (html) => `<!DOCTYPE html>\n${loaded(html).outerHTML}`;
  const sourceIn = (html) => new JSDOM(html).window.document.getElementById('enscribe-source').content.textContent;

  // ── serializeSavedFile sets the source in a copy of the page's tree (CDN vessel, editable) ────────────────────
  {
    const vesselA = emitSingleFileShell({ source: SRC_A, title: 'Doc', editable: true });
    const vesselB = emitSingleFileShell({ source: SRC_B, title: 'Doc', editable: true });
    const page = loaded(vesselA);
    const saved = serializeSavedFile(page, SRC_B);
    assert.strictEqual(saved, asWritten(vesselB),
      'saving vessel-A with source B gives vessel-B as the browser holds it: only the embedded source changed');
    assert.ok(saved.includes(`<template id="enscribe-source">${escapeHtml(SRC_B)}</template>`),
      'the saved template carries the HTML-escaped edited source (the round-trip carrier)');
    assert.strictEqual(sourceIn(saved), SRC_B, 'reopened, the saved page reads the edited source back');
    assert.ok(!saved.includes(escapeHtml(SRC_A)), 'the old source is gone from the saved file');
    assert.strictEqual(sourceIn(`<!DOCTYPE html>\n${page.outerHTML}`), SRC_A, 'the page Save was given is left as it was');
    console.log('PASS: #351 — serializeSavedFile sets the source in a copy of the page\'s tree (CDN vessel, editable)');
  }

  // ── the INLINED (offline) vessel: the inlined chrome is preserved untouched ───
  {
    const vesselA = emitSingleFileShell({ source: SRC_A, title: 'Doc', editable: true, inline: INLINE });
    const vesselB = emitSingleFileShell({ source: SRC_B, title: 'Doc', editable: true, inline: INLINE });
    const saved = serializeSavedFile(loaded(vesselA), SRC_B);
    assert.strictEqual(saved, asWritten(vesselB), 'inlined vessel: the save preserves the inlined chrome, sets only the source');
    assert.ok(saved.includes(INLINE.engine) && saved.includes(INLINE.displayHead),
      'the inlined engine + display head survive the save (asset-delivery mode preserved: inlined stays inlined)');
    console.log('PASS: #351 — serializeSavedFile preserves the INLINED delivery mode (offline chrome intact)');
  }

  // ── the carrier is robust: entities / </template> / </script> / markup round-trip via escaping ─
  {
    const vesselA = emitSingleFileShell({ source: SRC_A, title: 'Doc', editable: true });
    const saved = serializeSavedFile(loaded(vesselA), SRC_TRICKY);
    assert.strictEqual(saved, asWritten(emitSingleFileShell({ source: SRC_TRICKY, title: 'Doc', editable: true })),
      'a source with </template>, entities, and markup is set exactly as emitSingleFileShell would embed it');
    // The literal </template> in the source must be escaped so it cannot terminate the carrier early.
    assert.ok(!saved.includes('</template> </script>'), 'the raw </template> from the source is neutralized (escaped)');
    assert.ok(saved.includes(escapeHtml(SRC_TRICKY)), 'the tricky source is present, HTML-escaped, in the template');
    assert.strictEqual(sourceIn(saved), SRC_TRICKY, 'reopened, the saved page reads the tricky source back');
    console.log('PASS: #351 — the embedded-source carrier is robust to </template>, </script>, and entities');
  }

  // ── the carrier is found by its place in the tree, also where a script stands before it ─
  // (design-page-from-its-own-tree-1.md, step 7: before, Save searched the page's text before its first <script>.)
  {
    const vesselA = emitSingleFileShell({ source: SRC_A, title: 'Doc', editable: true });
    const scripted = vesselA.replace('</head>', '<script>/* a script of the page\'s own, in its head */</script>\n</head>');
    const page = loaded(scripted);
    const firstScript = page.querySelector('script');
    const carrier = page.querySelector('template#enscribe-source');
    assert.ok(firstScript && carrier && (firstScript.compareDocumentPosition(carrier) & 4) !== 0,
      'the test\'s page holds a script before its template');
    assert.ok(scripted.indexOf('<script') < scripted.lastIndexOf('<template id="enscribe-source">'),
      'in its text too, the script stands before the template');
    const saved = serializeSavedFile(page, SRC_B);
    assert.strictEqual(sourceIn(saved), SRC_B, 'the edited source is saved in the template');
    const scriptedB = emitSingleFileShell({ source: SRC_B, title: 'Doc', editable: true })
      .replace('</head>', '<script>/* a script of the page\'s own, in its head */</script>\n</head>');
    assert.strictEqual(saved, asWritten(scriptedB), 'only the embedded source changed, the script in its head kept');
    assert.ok(saved.includes('a script of the page\'s own, in its head'), 'the page\'s own script stays');
    console.log('PASS: #351 — serializeSavedFile finds the template by its place, also behind a script in the head');
  }

  // ── a non-editable (render-only) single-file is still swappable structurally (guarded elsewhere) ─
  {
    const vesselA = emitSingleFileShell({ source: SRC_A, title: 'Doc', editable: false });
    assert.strictEqual(serializeSavedFile(loaded(vesselA), SRC_B),
      asWritten(emitSingleFileShell({ source: SRC_B, title: 'Doc', editable: false })),
      'the swap is structural — it does not depend on editability');
    console.log('PASS: #351 — serializeSavedFile swaps the source independent of the editability gate');
  }

  // ── a document with no embedded-source template is not a single-file vessel → a clear error ──
  {
    assert.throws(() => serializeSavedFile(loaded('<!DOCTYPE html><html><body>no template</body></html>'), SRC_B),
      /enscribe-source/, 'serializing a non-single-file document throws a clear error');
    console.log('PASS: #351 — serializeSavedFile rejects a document with no <template id="enscribe-source">');
  }

  // ── suggestedFileName: the title's name by the one rule of a page's name, .html (or a default) ────────────
  // (website.md, "What a slug keeps"; reply 39-80). A title is words, not a file name, so a title ending in `.html` is
  // words like any other. (A one-file page with no <title> takes its file's whole name, `paper.emd`, build-live.js, so
  // Save then suggests `paper-emd.html`, when its address holds no file name.)
  {
    assert.strictEqual(suggestedFileName('My Great Paper'), 'my-great-paper.html', 'spaces → dashes, lower case, .html');
    assert.strictEqual(suggestedFileName('a/b:c*?"'), 'a-b-c.html', 'unsafe characters are collapsed to dashes and trimmed');
    assert.strictEqual(suggestedFileName(''), 'enscribe-document.html', 'empty title → a sensible default');
    assert.strictEqual(suggestedFileName('already.html'), 'already-html.html', 'a title ending in .html is words, by the one rule');
    // A name made from a title is cut as every other one is (titleName, #1054; reply 127): back to its last whole word
    // within 80 characters. The 80th character of this title's name falls inside "windowsills", which is left out
    // whole.
    assert.strictEqual(suggestedFileName('Measurements of how quickly black tea cools in porcelain cups on winter windowsills across Scotland'),
      'measurements-of-how-quickly-black-tea-cools-in-porcelain-cups-on-winter.html', 'a long title gives the name cut at its last whole word within 80 characters');
    console.log('PASS: #351 — suggestedFileName yields a filesystem-safe .html name, by the one rule of a page\'s name');
  }

  // ── the words of the status never claim what the page cannot know (who has Save: page-modes.test.js) ──
  {
    const words = Object.values(SAVE_STATUS).map((w) => (typeof w === 'function' ? w('x.html') : w)).flatMap(({ text, title }) => [text, title]).join(' | ');
    assert.ok(!/written into this self-contained HTML file|in this page's own file/.test(words),
      '#708: no words say a change is in this page\'s own file, which the page cannot know');
    console.log('PASS: #708 — the words of the status claim nothing the page cannot know');
  }
}
