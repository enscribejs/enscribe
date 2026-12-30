// Every stylesheet Enscribe ships, as the checks read it (docs-source/theming, "The token reference"; #1106).
//
// The list is the engine's own (packages/enscribe/src/interpreter/assets/stylesheets.js): its stylesheet files and
// the CSS its scripts carry. The token check (gen-theme-tokens.mjs --check) holds every one of them to the rule:
// defined tokens only, with no fallback value, and every colour through a token. The dark check needs no list: the
// tokens it derives are default.css's and the themes', and every other stylesheet reads them.

import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ASSETS = join(ROOT, 'packages/enscribe/src/interpreter/assets');
const SRC = join(ROOT, 'packages/enscribe/src');

/** Every shipped stylesheet, `{ label, text, theme }`, and the names of the scripts' CSS the list holds. `theme` marks a
 *  theme: it retunes default.css's tokens and defines none of its own, as a page may load no theme. */
export async function shippedStylesheets() {
  const { STYLESHEET_FILES, SCRIPT_CSS } = await import(pathToFileURL(join(ASSETS, 'stylesheets.js')).href);
  const sheets = [];
  for (const entry of STYLESHEET_FILES) {
    if (entry.endsWith('/')) {
      for (const f of readdirSync(join(ASSETS, entry)).filter((n) => n.endsWith('.css')).sort()) {
        sheets.push({ label: `${entry}${f}`, text: readFileSync(join(ASSETS, entry, f), 'utf8'), theme: true });
      }
    } else {
      sheets.push({ label: relative(SRC, join(ASSETS, entry)), text: readFileSync(join(ASSETS, entry), 'utf8') });
    }
  }
  for (const [name, text] of Object.entries(SCRIPT_CSS)) sheets.push({ label: name, text });
  return { sheets, listed: new Set(Object.keys(SCRIPT_CSS)) };
}

/** Every `export const …_CSS` string in the engine's source, as `{ name, file }`. */
export function exportedCss() {
  const out = [];
  const walk = (dir) => {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, ent.name);
      if (ent.isDirectory()) { if (ent.name !== 'generated') walk(p); continue; }
      if (!ent.name.endsWith('.js')) continue;
      for (const m of readFileSync(p, 'utf8').matchAll(/^export const ([A-Z][A-Z0-9_]*_CSS)\s*=\s*[`'"]/gm)) out.push({ name: m[1], file: relative(ROOT, p) });
    }
  };
  walk(SRC);
  return out;
}

// A comment blanked character by character, so that a place in the text keeps its line.
const withoutComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
const lineAt = (text, index) => text.slice(0, index).split('\n').length;

// A colour written as itself: a hex colour, an rgb()/hsl() of numbers, or white and black by name.
const LITERAL_COLOUR = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(\s*\d|\b(?:white|black)\b/;

/**
 * Where the stylesheets break the rule: a token read with a fallback value, a token no shipped stylesheet but a theme
 * defines, and a colour written as itself outside a token's own declaration (`--enscribe-…: #fff` is where a colour
 * belongs).
 *
 * @param {{ label: string, text: string, theme?: boolean }[]} sheets
 * @returns {string[]}
 */
export function tokenRuleFaults(sheets) {
  const defined = new Set();
  for (const s of sheets.filter((sheet) => !sheet.theme)) {
    for (const m of withoutComments(s.text).matchAll(/--enscribe-([a-z0-9-]+)\s*:/g)) defined.add(m[1]);
  }
  const faults = [];
  for (const s of sheets) {
    const css = withoutComments(s.text);
    const at = (m) => `${s.label}:${lineAt(css, m.index)}`;
    for (const m of css.matchAll(/var\(\s*--enscribe-([a-z0-9-]+)\s*,/g)) faults.push(`${at(m)}: var(--enscribe-${m[1]}, …) has a fallback value`);
    for (const m of css.matchAll(/var\(\s*--enscribe-([a-z0-9-]+)\s*[,)]/g)) {
      if (!defined.has(m[1])) faults.push(`${at(m)}: --enscribe-${m[1]} is defined in no shipped stylesheet (a theme does not count)`);
    }
    for (const m of css.matchAll(/(?:^|[;{])\s*(-?-?[a-zA-Z][\w-]*)\s*:\s*([^;{}]*)/g)) {
      if (m[1].startsWith('--enscribe-')) continue;
      if (LITERAL_COLOUR.test(m[2])) faults.push(`${at(m)}: ${m[1]}: ${m[2].trim()} writes a colour outside a token`);
    }
  }
  return faults;
}
