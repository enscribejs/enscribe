// Tests of the token rule the token check holds every shipped stylesheet to (docs-source/theming, "The token
// reference"; #1106): defined tokens only, no fallback value, every colour through a token. Every input here is
// written for this test.

import assert from 'node:assert/strict';
import { tokenRuleFaults, shippedStylesheets, exportedCss } from './shipped-stylesheets.mjs';

const DEFINES = { label: 'defines.css', text: ':root {\n  --enscribe-bg: #ffffff;\n  --enscribe-shadow: 0 1px 4px rgba(0, 0, 0, 0.12);\n}\n' };

// A stylesheet that keeps the rule: it reads defined tokens, mixes a colour from one, and writes its colours in the
// tokens' own declarations only.
const KEEPS = {
  label: 'KEEPS_CSS',
  text: `.box { background: var(--enscribe-bg); box-shadow: var(--enscribe-shadow); }
.box:focus { box-shadow: 0 0 0 3px color-mix(in srgb, var(--enscribe-bg) 35%, transparent); }
/* a comment may name #b00020 or white */`,
};
assert.deepEqual(tokenRuleFaults([DEFINES, KEEPS]), [], 'a stylesheet that keeps the rule has no fault');

// Each break is found, once, at its line.
const BREAKS = {
  label: 'BREAKS_CSS',
  text: `.a { color: var(--enscribe-bg, #fff); }
.b { color: var(--enscribe-nowhere); }
.c { border-color: #b00020; }
.d { box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1); }
.e { background: white; }`,
};
const faults = tokenRuleFaults([DEFINES, BREAKS]);
assert.ok(faults.includes('BREAKS_CSS:1: var(--enscribe-bg, …) has a fallback value'), 'a fallback value is a fault');
assert.ok(faults.includes('BREAKS_CSS:1: color: var(--enscribe-bg, #fff) writes a colour outside a token'), 'the fallback\'s colour is a fault too');
assert.ok(faults.includes('BREAKS_CSS:2: --enscribe-nowhere is defined in no shipped stylesheet (a theme does not count)'), 'an undefined token is a fault');
assert.ok(faults.includes('BREAKS_CSS:3: border-color: #b00020 writes a colour outside a token'), 'a hex colour is a fault');
assert.ok(faults.includes('BREAKS_CSS:4: box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1) writes a colour outside a token'), 'a shadow\'s colour is a fault');
assert.ok(faults.includes('BREAKS_CSS:5: background: white writes a colour outside a token'), 'a colour by name is a fault');
assert.equal(faults.length, 6, `six faults, one each: ${faults.join(' | ')}`);

// A token one stylesheet defines is defined for every other: a script's CSS reads default.css's tokens. A theme defines
// none: a page may load no theme.
assert.deepEqual(tokenRuleFaults([{ label: 'READS_CSS', text: '.r { color: var(--enscribe-bg); }' }, DEFINES]), []);
assert.deepEqual(
  tokenRuleFaults([DEFINES, { label: 'themes/own.css', text: ':root { --enscribe-own: #123456; }', theme: true }, { label: 'READS_CSS', text: '.r { color: var(--enscribe-own); }' }]),
  ['READS_CSS:1: --enscribe-own is defined in no shipped stylesheet (a theme does not count)'],
  'a token only a theme declares is undefined',
);

// The engine's list names every `…_CSS` string its modules export, and reads each one.
const { sheets, listed } = await shippedStylesheets();
assert.deepEqual(exportedCss().filter(({ name }) => !listed.has(name)), [], 'every exported …_CSS string is on the list');
assert.ok(sheets.some((s) => s.label === 'interpreter/assets/default.css'), 'the list reads default.css');
assert.ok(sheets.some((s) => s.label === 'CHAPTER_ARROWS_CSS' && s.text.includes('.enscribe-chapter-arrow')), 'the list reads the scripts\' CSS');

console.log('shipped-stylesheets: OK');
