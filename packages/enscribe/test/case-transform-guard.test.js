// #511 — the case-transform check (scripts/check-case-transform.mjs).
//
// The rule is stated on the theming page (docs-source/theming/index.emd, "The selector surface").
// The check reads every stylesheet Enscribe ships and fails when a case transform sits on a
// selector that is not on its list, or when a list entry is no longer used. This exercises the
// check's pure function on the real shipped sources and on copies of them with one rule added
// (the check-docs-clean pattern, #427).

import assert from 'node:assert/strict';
import { findViolations, shippedSources, ALLOWED } from '../../../scripts/check-case-transform.mjs';

const DEFAULT_CSS = 'packages/enscribe/src/interpreter/assets/default.css';
const SETTINGS_PANEL = 'packages/enscribe/src/interpreter/assets/page-parts/settings-panel.css';

export function run() {
  const real = shippedSources();
  /** The real sources, with `extra` appended to the file at `path`. */
  const withExtra = (path, extra) => real.map((f) => (f.path === path ? { ...f, text: f.text + extra } : f));

  // ── The check finds the shipped CSS by search: default.css and a page's part (the CSS a script holds is tried below) ──
  {
    const paths = real.map((f) => f.path);
    assert.ok(paths.includes(DEFAULT_CSS), 'default.css is read');
    assert.ok(paths.includes(SETTINGS_PANEL), "the settings panel's stylesheet is read");
    console.log("PASS: #511 — the check reads the default stylesheet and the settings panel's");
  }

  // ── The real tree passes ──
  {
    assert.deepEqual(findViolations(real), [], 'no shipped stylesheet changes the case of authored text');
    console.log('PASS: #511 — the real tree passes: every case transform is on a listed generated label');
  }

  // ── A case transform on a table header cell fails, naming the file and the selector ──
  {
    const v = findViolations(withExtra(DEFAULT_CSS, '\nth {\n  text-transform: uppercase;\n}\n'));
    assert.equal(v.length, 1, 'exactly one violation');
    assert.match(v[0], /packages\/enscribe\/src\/interpreter\/assets\/default\.css:\d+/, 'the message names the file and line');
    assert.match(v[0], /`th`/, 'the message names the selector');
    console.log('PASS: #511 — `th { text-transform: uppercase }` in a copy of default.css fails, naming the file and `th`');
  }

  // ── A stale entry in the list fails ──
  {
    const v = findViolations(real, { ...ALLOWED, '.enscribe-gone-label': 'a label no stylesheet styles any more' });
    assert.equal(v.length, 1, 'exactly one violation');
    assert.match(v[0], /stale/, 'the message says the entry is stale');
    assert.match(v[0], /`\.enscribe-gone-label`/, 'the message names the entry');
    console.log('PASS: #511 — a list entry no shipped rule uses fails as stale');
  }

  // ── `text-transform: none` changes nothing, so it passes ──
  {
    assert.deepEqual(findViolations(withExtra(DEFAULT_CSS, '\nth { text-transform: none; }\n')), [],
      '`text-transform: none` on authored text passes');
    console.log('PASS: #511 — `th { text-transform: none }` passes (it changes nothing)');
  }

  // ── A case transform in the CSS a script injects is read the same way ──
  {
    const script = {
      path: 'packages/enscribe/src/interpreter/assets/caption-css.js',
      text: 'export const CAPTION_CSS = `\n.enscribe-caption-title { font-weight: 700; text-transform: capitalize; }\n`;\n',
    };
    const v = findViolations([...real, script]);
    assert.equal(v.length, 1, 'exactly one violation');
    assert.match(v[0], /caption-css\.js:2/, 'the message names the script and line');
    assert.match(v[0], /`\.enscribe-caption-title`/, 'the message names the selector, without the script around it');
    console.log("PASS: #511 — a case transform in a script's CSS string fails, naming the script and the selector");
  }

  // ── A case transform set from a script, outside any rule, fails ──
  {
    const script = { path: 'packages/enscribe/src/interpreter/assets/x.js', text: "node.style.textTransform = 'uppercase';\n" };
    const v = findViolations([...real, script]);
    assert.equal(v.length, 1, 'exactly one violation');
    assert.match(v[0], /x\.js:1/, 'the message names the script and line');
    console.log('PASS: #511 — a case transform set from a script (outside any rule) fails');
  }

  // ── Found by the slice's review: forms of the property the first version did not see ──
  {
    // CSS property names are case-insensitive.
    const v = findViolations(withExtra(DEFAULT_CSS, '\nth { TEXT-TRANSFORM: uppercase; }\n'));
    assert.equal(v.length, 1, 'an upper-case property name is read');
    assert.match(v[0], /`th`/, 'and its selector is named');
    console.log('PASS: #511 — `TEXT-TRANSFORM` (any case) is read like `text-transform`');
  }
  {
    // Named without a colon after it, in a script: setProperty, bracket access, a quoted object key.
    for (const text of [
      "node.style.setProperty('text-transform', 'uppercase');\n",
      "node.style['text-transform'] = 'uppercase';\n",
    ]) {
      const v = findViolations([...real, { path: 'packages/enscribe/src/interpreter/assets/x.js', text }]);
      assert.equal(v.length, 1, `a case transform set from a script fails: ${text.trim()}`);
      assert.match(v[0], /x\.js:1/, 'the message names the script and line');
    }
    const theme = { path: 'packages/enscribe/src/shell/x-theme.js', text: "export const T = { 'th': { 'text-transform': 'uppercase' } };\n" };
    assert.equal(findViolations([...real, theme]).length, 1, "a quoted object key ('text-transform': …) fails");
    console.log('PASS: #511 — setProperty, bracket access and a quoted object key are read');
  }
  {
    // A comment inside a selector list, in a script, does not hide the selector before it.
    const script = {
      path: 'packages/enscribe/src/interpreter/assets/x-css.js',
      text: 'export const X_CSS = `\nth, /* the label */ note-list::before { text-transform: uppercase; }\n`;\n',
    };
    const v = findViolations([...real, script]);
    assert.equal(v.length, 1, 'exactly one violation');
    assert.match(v[0], /`th, note-list::before`/, 'the whole selector list is named, the comment removed');
    console.log('PASS: #511 — a comment inside a selector list in a script does not hide the selector before it');
  }

  console.log('case-transform-guard (#511): 10/10 passed');
}

if (import.meta.url === `file://${process.argv[1]}`) run();
