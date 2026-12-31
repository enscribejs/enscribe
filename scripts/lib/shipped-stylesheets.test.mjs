// Tests of the token rule the token check holds every shipped stylesheet to (docs-source/theming, "The token
// reference"; #1106): defined tokens only, no fallback value, every colour through a token. Every input here is
// written for this test.

import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { tokenRuleFaults, shippedStylesheets, stylesheetsInScripts } from './shipped-stylesheets.mjs';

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

// A stylesheet kept as a string in a script is found, with its name; a script with none, and a string that is not a
// stylesheet, give nothing.
const scripts = mkdtempSync(join(tmpdir(), 'shipped-stylesheets-'));
writeFileSync(join(scripts, 'arrows.js'), 'export const ARROWS_CSS = `.a { color: var(--enscribe-bg); }`;\nexport const ARROWS_HTML = `<b>`;\n');
writeFileSync(join(scripts, 'plain.js'), 'export function plain() { return 1; }\n');
assert.deepEqual(
  stylesheetsInScripts([join(scripts, 'arrows.js'), join(scripts, 'plain.js')]).map((m) => m.replace(/^.*arrows\.js: /, 'arrows.js: ').replace(/;.*$/, '')),
  ['arrows.js: keeps the stylesheet ARROWS_CSS as a string'],
  'a stylesheet kept as a string in a script is found; a script with none, and another string, are not',
);

// The engine's stylesheets are its .css files: default.css, the themes and the page's parts; and no script keeps one.
const sheets = shippedStylesheets();
const labelled = (end) => sheets.find((s) => s.label.endsWith(end));
assert.equal(labelled('/interpreter/assets/default.css')?.kind, 'default', 'the check reads default.css');
assert.equal(labelled('/interpreter/assets/themes/tufte.css')?.kind, 'theme', 'the check reads the themes');
assert.ok(labelled('/interpreter/assets/page-parts/chapter-arrows.css')?.text.includes('.enscribe-chapter-arrow') && !labelled('/interpreter/assets/page-parts/chapter-arrows.css').kind,
  "the check reads the page's parts, as stylesheets of no kind");
assert.deepEqual(stylesheetsInScripts(), [], 'no script in the packages keeps a stylesheet as a string');

console.log('shipped-stylesheets: OK');
