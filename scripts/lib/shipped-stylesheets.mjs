// Every stylesheet Enscribe writes, as the checks read it (docs-source/theming, "The token reference"; #1106).
//
// The list is the engine's own (packages/enscribe/src/interpreter/assets/stylesheets.js): its stylesheet files and
// the CSS its scripts carry. The token check (gen-theme-tokens.mjs --check) holds every one of them to the rule:
// defined tokens only, with no fallback value, and every colour through a token; and it fails when a package holds a
// stylesheet the list does not name. The dark check needs no list: the tokens it derives are default.css's and the
// themes', and every other stylesheet reads them.

import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ASSETS = join(ROOT, 'packages/enscribe/src/interpreter/assets');
const SRC = join(ROOT, 'packages/enscribe/src');
const PACKAGES = join(ROOT, 'packages');

/**
 * Every stylesheet on the list, `{ label, text, kind }`, and what the list names: the scripts' CSS by name, and the
 * files and folders by path. `kind` is `default` for default.css, `theme` for a theme (it retunes default.css's tokens
 * and defines none of its own, as a page may load no theme), and absent for any other stylesheet.
 */
export async function shippedStylesheets() {
  const { STYLESHEET_FILES, SCRIPT_CSS } = await import(pathToFileURL(join(ASSETS, 'stylesheets.js')).href);
  const sheets = [];
  const files = [], folders = [];
  for (const entry of STYLESHEET_FILES) {
    if (entry.endsWith('/')) {
      folders.push(join(ASSETS, entry));
      for (const f of readdirSync(join(ASSETS, entry)).filter((n) => n.endsWith('.css')).sort()) {
        sheets.push({ label: `${entry}${f}`, text: readFileSync(join(ASSETS, entry, f), 'utf8'), kind: 'theme' });
      }
    } else {
      files.push(join(ASSETS, entry));
      sheets.push({ label: relative(SRC, join(ASSETS, entry)), text: readFileSync(join(ASSETS, entry), 'utf8'), ...(entry === 'default.css' && { kind: 'default' }) });
    }
  }
  for (const [name, text] of Object.entries(SCRIPT_CSS)) sheets.push({ label: name, text });
  return { sheets, listed: { names: new Set(Object.keys(SCRIPT_CSS)), files, folders } };
}

/** Every stylesheet in the packages' source: each `.css` file, and each `export const …_CSS` string, as `{ file, name? }`. */
export function stylesheetsInSource() {
  const out = [];
  const walk = (dir) => {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, ent.name);
      if (ent.isDirectory()) { if (ent.name !== 'node_modules' && ent.name !== 'generated') walk(p); continue; }
      if (ent.name.endsWith('.css')) out.push({ file: p });
      if (!ent.name.endsWith('.js')) continue;
      for (const m of readFileSync(p, 'utf8').matchAll(/^export const ([A-Z][A-Z0-9_]*_CSS)\s*=\s*[`'"]/gm)) out.push({ file: p, name: m[1] });
    }
  };
  for (const pkg of readdirSync(PACKAGES, { withFileTypes: true })) {
    if (pkg.isDirectory()) { try { walk(join(PACKAGES, pkg.name, 'src')); } catch (e) { if (e.code !== 'ENOENT') throw e; } }
  }
  return out;
}

/**
 * The stylesheets found in the source that the list does not name, each as a message.
 *
 * @param {{ file: string, name?: string }[]} found - from stylesheetsInSource
 * @param {{ names: Set<string>, files: string[], folders: string[] }} listed - from shippedStylesheets
 * @returns {string[]}
 */
export function unlistedStylesheets(found, listed) {
  const LIST = 'packages/enscribe/src/interpreter/assets/stylesheets.js';
  return found.filter(({ file, name }) => (name
    ? !listed.names.has(name)
    : !listed.files.includes(file) && !listed.folders.some((f) => file.startsWith(f.endsWith(sep) ? f : f + sep))))
    .map(({ file, name }) => `${relative(ROOT, file)}: ${name ? `exports ${name}` : 'is a stylesheet'}, which the list of shipped stylesheets does not name (${LIST})`);
}

// A comment blanked character by character, so that a place in the text keeps its line.
const withoutComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
const lineAt = (text, index) => text.slice(0, index).split('\n').length;

// The colours CSS names (CSS Color 4), and what a colour written as itself looks like: one of them, a hex colour, or a
// colour function of numbers. `transparent` and `currentColor` are not a colour of their own. A quoted string and a
// url() are not looked in: `content: "#1"` and `url(#mark)` write no colour.
const NAMED = 'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood '
  + 'cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray '
  + 'darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen '
  + 'darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue '
  + 'firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew '
  + 'hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan '
  + 'lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray '
  + 'lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid '
  + 'mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream '
  + 'mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen '
  + 'paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown '
  + 'royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow '
  + 'springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen';
const LITERAL_COLOUR = new RegExp(
  '#[0-9a-f]{3,8}\\b'
  + '|\\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\\(\\s*[\\d.]'
  + '|\\bcolor\\(\\s*[a-z-]+\\s+[\\d.]'
  + `|(?<![\\w-])(?:${NAMED.split(' ').join('|')})(?![\\w(-])`,
  'i',
);
const writesColour = (value) => LITERAL_COLOUR.test(value.replace(/"[^"]*"|'[^']*'|url\([^)]*\)/g, ''));

// The selector of the block a place in the text stands in: the words between the block's `{` and what ends the text
// before them.
function selectorAt(css, index) {
  const open = css.lastIndexOf('{', index);
  const start = Math.max(css.lastIndexOf('}', open), css.lastIndexOf('{', open - 1), css.lastIndexOf(';', open));
  return css.slice(start + 1, open).trim();
}

/**
 * Where the stylesheets break the rule: a token read with a fallback value; a token that no stylesheet but a theme
 * defines; and a colour written as itself anywhere but as a token's value in a `:root` block of default.css or a theme,
 * the one place a colour belongs.
 *
 * @param {{ label: string, text: string, kind?: 'default'|'theme' }[]} sheets
 * @returns {string[]}
 */
export function tokenRuleFaults(sheets) {
  const defined = new Set();
  for (const s of sheets.filter((sheet) => sheet.kind !== 'theme')) {
    for (const m of withoutComments(s.text).matchAll(/--enscribe-([a-z0-9-]+)\s*:/g)) defined.add(m[1]);
  }
  const faults = [];
  for (const s of sheets) {
    const css = withoutComments(s.text);
    const at = (m, group = 0) => `${s.label}:${lineAt(css, m.indices ? m.indices[group][0] : m.index)}`;
    for (const m of css.matchAll(/var\(\s*--enscribe-([a-z0-9-]+)\s*,/g)) faults.push(`${at(m)}: var(--enscribe-${m[1]}, …) has a fallback value`);
    for (const m of css.matchAll(/var\(\s*--enscribe-([a-z0-9-]+)\s*[,)]/g)) {
      if (!defined.has(m[1])) faults.push(`${at(m)}: --enscribe-${m[1]} is defined in no shipped stylesheet (a theme does not count)`);
    }
    for (const m of css.matchAll(/(?:^|[;{])\s*(-?-?[a-zA-Z][\w-]*)\s*:\s*([^;{}]*)/dg)) {
      if (!writesColour(m[2])) continue;
      const tokenValue = m[1].startsWith('--enscribe-') && s.kind && /^:root\b/.test(selectorAt(css, m.index));
      if (!tokenValue) faults.push(`${at(m, 1)}: ${m[1]}: ${m[2].trim()} writes a colour outside a token's value in a :root block of default.css or a theme`);
    }
  }
  return faults;
}
