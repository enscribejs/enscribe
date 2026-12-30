// Tests of the token rule the token check holds every shipped stylesheet to (docs-source/theming, "The token
// reference"; #1106): defined tokens only, no fallback value, every colour through a token. Every input here is
// written for this test.

import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tokenRuleFaults, shippedStylesheets, unlistedStylesheets } from './shipped-stylesheets.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const DEFINES = { label: 'default.css', kind: 'default', text: ':root {\n  --enscribe-bg: #ffffff;\n  --enscribe-shadow: 0 1px 4px rgba(0, 0, 0, 0.12);\n}\n'
  + '@media (prefers-color-scheme: dark) {\n  :root:not([data-theme-variant="light"]) {\n    --enscribe-bg: #191919;\n  }\n}\n' };

// A stylesheet that keeps the rule: it reads defined tokens, mixes a colour from one, and writes no colour itself. A
// colour named in a comment, a string or a url() is not written, and tan() is a function, not a colour.
const KEEPS = {
  label: 'KEEPS_CSS',
  text: `.box { background: var(--enscribe-bg); box-shadow: var(--enscribe-shadow); border-color: transparent; color: currentColor; }
.box:focus { box-shadow: 0 0 0 3px color-mix(in srgb, var(--enscribe-bg) 35%, transparent); }
.mark::before { content: "#1 red"; mask: url(#tan); }
.wide { width: calc(tan(45deg) * 2rem); }
/* a comment may name #b00020 or white */`,
};
assert.deepEqual(tokenRuleFaults([DEFINES, KEEPS]), [], 'a stylesheet that keeps the rule has no fault, and default.css gives its tokens colours in :root blocks');

// Each break is found, once, at its line.
const BREAKS = {
  label: 'BREAKS_CSS',
  text: `.a { color: var(--enscribe-bg, #fff); }
.b { color: var(--enscribe-nowhere); }
.c { border-color: #b00020; }
.d { box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1); }
.e { background: white; outline-color: Red; }
.f { color: oklch(0.6 0.1 250); }
.g { --enscribe-bg: #fff; }`,
};
const tail = 'writes a colour outside a token\'s value in a :root block of default.css or a theme';
assert.deepEqual(tokenRuleFaults([DEFINES, BREAKS]), [
  'BREAKS_CSS:1: var(--enscribe-bg, …) has a fallback value',
  'BREAKS_CSS:2: --enscribe-nowhere is defined in no shipped stylesheet (a theme does not count)',
  `BREAKS_CSS:1: color: var(--enscribe-bg, #fff) ${tail}`,
  `BREAKS_CSS:3: border-color: #b00020 ${tail}`,
  `BREAKS_CSS:4: box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1) ${tail}`,
  `BREAKS_CSS:5: background: white ${tail}`,
  `BREAKS_CSS:5: outline-color: Red ${tail}`,
  `BREAKS_CSS:6: color: oklch(0.6 0.1 250) ${tail}`,
  `BREAKS_CSS:7: --enscribe-bg: #fff ${tail}`,
], 'a fallback, an undefined token, a colour by hex, rgb(), name or oklch(), and a token given a colour outside default.css and the themes');

// default.css gives a token a colour only in a :root block: on an element it would hide the token from the dark blocks.
assert.deepEqual(
  tokenRuleFaults([{ ...DEFINES, text: DEFINES.text + '.arrow {\n  --enscribe-bg: #fff;\n}\n' }]),
  [`default.css:11: --enscribe-bg: #fff ${tail}`],
  'a token given a colour on an element, in default.css, is a fault',
);

// A token one stylesheet defines is defined for every other: a script's CSS reads default.css's tokens. A theme defines
// none: a page may load no theme.
assert.deepEqual(tokenRuleFaults([{ label: 'READS_CSS', text: '.r { color: var(--enscribe-bg); }' }, DEFINES]), []);
assert.deepEqual(
  tokenRuleFaults([DEFINES, { label: 'themes/own.css', text: ':root { --enscribe-own: #123456; }', kind: 'theme' }, { label: 'READS_CSS', text: '.r { color: var(--enscribe-own); }' }]),
  ['READS_CSS:1: --enscribe-own is defined in no shipped stylesheet (a theme does not count)'],
  'a token only a theme declares is undefined',
);

// A stylesheet in the source that the list does not name: a .css file outside the listed files and folders, and a
// …_CSS string the list does not hold.
const at = (p) => join(ROOT, 'packages/x/src', p);
const listed = { names: new Set(['ARROWS_CSS']), files: [at('default.css')], folders: [at('themes/')] };
assert.deepEqual(
  unlistedStylesheets([
    { file: at('default.css') }, { file: at('themes/dusk.css') }, { file: at('arrows.js'), name: 'ARROWS_CSS' },
    { file: at('print.css') }, { file: at('menu.js'), name: 'MENU_CSS' },
  ], listed).map((m) => m.replace(/ \(.*$/, '')),
  ['packages/x/src/print.css: is a stylesheet, which the list of shipped stylesheets does not name',
    'packages/x/src/menu.js: exports MENU_CSS, which the list of shipped stylesheets does not name'],
  'a stylesheet file and a CSS string the list does not name are found; a listed file, a file in a listed folder and a listed string are not',
);

// The engine's list reads its files and the scripts' CSS.
const { sheets } = await shippedStylesheets();
assert.ok(sheets.some((s) => s.label === 'interpreter/assets/default.css' && s.kind === 'default'), 'the list reads default.css');
assert.ok(sheets.some((s) => s.label === 'themes/tufte.css' && s.kind === 'theme'), 'the list reads the themes');
assert.ok(sheets.some((s) => s.label === 'CHAPTER_ARROWS_CSS' && s.text.includes('.enscribe-chapter-arrow')), 'the list reads the scripts\' CSS');

console.log('shipped-stylesheets: OK');
