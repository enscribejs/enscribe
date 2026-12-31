// Every stylesheet Enscribe writes, as the checks read it (docs-source/theming, "The token reference"; #1106).
//
// A stylesheet is a `.css` file in a package's source: default.css, the themes, the hover preview's, the shell's, and the
// page's parts (packages/enscribe/src/interpreter/assets/page-parts/). The token check (gen-theme-tokens.mjs --check)
// reads every one of them, with no list to keep, and holds each to the rule: defined tokens only, with no fallback value,
// and every colour through a token. It also fails when a script keeps a stylesheet as a string (an exported `…_CSS`),
// which no check would read as CSS. The dark check needs no list: the tokens it derives are default.css's and the
// themes', and every other stylesheet reads them.

import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ASSETS = join(ROOT, 'packages/enscribe/src/interpreter/assets');
const DEFAULT_CSS = join(ASSETS, 'default.css');
const THEMES = join(ASSETS, 'themes');
const PACKAGES = join(ROOT, 'packages');

// Every file in the packages' source, by its path, for a name that passes `keep`.
function sourceFiles(keep) {
  const out = [];
  const walk = (dir) => {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, ent.name);
      if (ent.isDirectory()) { if (ent.name !== 'node_modules' && ent.name !== 'generated') walk(p); continue; }
      if (keep(ent.name)) out.push(p);
    }
  };
  for (const pkg of readdirSync(PACKAGES, { withFileTypes: true })) {
    if (pkg.isDirectory()) { try { walk(join(PACKAGES, pkg.name, 'src')); } catch (e) { if (e.code !== 'ENOENT') throw e; } }
  }
  return out.sort();
}

/**
 * Every stylesheet the packages ship, `{ label, text, kind }`: each `.css` file in a package's source, labelled by its
 * path from the repository's top. `kind` is `default` for default.css, `theme` for a theme (it retunes default.css's
 * tokens and defines none of its own, as a page may load no theme), and absent for any other stylesheet.
 */
export function shippedStylesheets() {
  return sourceFiles((name) => name.endsWith('.css')).map((file) => ({
    label: relative(ROOT, file),
    text: readFileSync(file, 'utf8'),
    ...(file === DEFAULT_CSS ? { kind: 'default' } : dirname(file) === THEMES ? { kind: 'theme' } : {}),
  }));
}

/**
 * The stylesheets a script keeps as a string, each as a message: an exported `…_CSS` string in a `.js` file of a
 * package's source.
 *
 * @param {string[]} [files] - the scripts to read; every `.js` file in a package's source when not given
 * @returns {string[]}
 */
export function stylesheetsInScripts(files = sourceFiles((name) => name.endsWith('.js'))) {
  const out = [];
  for (const file of files) {
    for (const m of readFileSync(file, 'utf8').matchAll(/^export const ([A-Z][A-Z0-9_]*_CSS)\s*=\s*[`'"]/gm)) {
      out.push(`${relative(ROOT, file)}: keeps the stylesheet ${m[1]} as a string; a stylesheet is a .css file, which the checks read (a page's part goes in packages/enscribe/src/interpreter/assets/page-parts/)`);
    }
  }
  return out;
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
