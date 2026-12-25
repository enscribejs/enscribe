// Where a page has its three columns (notes/specs/page-columns.md, "When a page becomes one column"; reply 72).
//
// A page has its three columns only where its text keeps the smallest width; narrower than that it is one column. So
// the width at which a page switches is the margins it keeps, the text's smallest width and the page's padding on each
// side. A stylesheet cannot add up custom properties in a media query, so this script does it, from the values the
// stylesheet holds, and writes one media query for each width a combination of kept margins gives, between two marker
// lines in default.css. Each sets, for the pages that keep those margins, the values of three columns; the values of
// one column, and the rules that read them, stay written in the stylesheet ("The page's columns").
//
//   node scripts/gen-columns-switch.mjs            # write the block
//   node scripts/gen-columns-switch.mjs --check    # the gate: the block is the one the values give (root `check:columns`)

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeMarkedLists } from './lib/marked-lists.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_CSS = join(ROOT, 'packages/enscribe/src/interpreter/assets/default.css');

/** A length in rem, declared once in the first rule of `selector` in the stylesheet. */
function rem(css, selector, name) {
  const at = css.indexOf(`${selector} {`);
  if (at < 0) throw new Error(`gen-columns-switch: default.css holds no rule ${selector}`);
  const rule = css.slice(at, css.indexOf('}', at));
  const m = new RegExp(`${name}:\\s*([0-9.]+)rem;`).exec(rule);
  if (!m) throw new Error(`gen-columns-switch: the rule ${selector} declares no ${name} in rem`);
  return Number(m[1]);
}

const css = readFileSync(DEFAULT_CSS, 'utf8');
const COLUMNS = '.enscribe-layout--columns';
const gap = rem(css, ':root', '--enscribe-space-12');
const padding = rem(css, ':root', '--enscribe-content-padding');
const list = rem(css, COLUMNS, '--enscribe-list-width') + gap;
const notes = rem(css, COLUMNS, '--enscribe-margin-notes-width') + gap;
const smallest = rem(css, COLUMNS, '--enscribe-text-min-width');

// Each combination of kept margins, as default.css keeps them ("The margins a page keeps"): a book keeps both, margin
// notes keep the right one the notes' width, and a box keeps its side a list's width. A page that keeps none is one
// column at every width, and has no switch.
const BOOK = '.enscribe-layout--book';
const NOTES = '.enscribe-layout--margin';
const LEFT = ':has(> .enscribe-margin-box--left)';
const RIGHT = ':has(> .enscribe-margin-box--right)';
const KEPT = [
  { selector: `${BOOK}:not(${NOTES})`, left: list, right: list },
  { selector: `${BOOK}${NOTES}`, left: list, right: notes },
  { selector: `:not(${BOOK})${NOTES}${LEFT}`, left: list, right: notes },
  { selector: `:not(${BOOK})${NOTES}:not(${LEFT})`, left: 0, right: notes },
  { selector: `:not(${BOOK}):not(${NOTES})${LEFT}${RIGHT}`, left: list, right: list },
  { selector: `:not(${BOOK}):not(${NOTES})${LEFT}:not(${RIGHT})`, left: list, right: 0 },
  { selector: `:not(${BOOK}):not(${NOTES}):not(${LEFT})${RIGHT}`, left: 0, right: list },
];

// The values of three columns: the margins kept are the margins in force, the parts stand side by side, a box stays in
// place beside the text, the notes stand in the margin and leave the list, and the chapter arrows are drawn.
const THREE_COLUMNS = [
  '--enscribe-margin-left: var(--enscribe-keep-left);',
  '--enscribe-margin-right: var(--enscribe-keep-right);',
  '--enscribe-areas: "left-margin text right-margin";',
  '--enscribe-box-position: sticky;',
  '--enscribe-box-gap: var(--enscribe-space-12);',
  '--enscribe-box-max-height: calc(100vh - var(--enscribe-box-top) - var(--enscribe-box-bottom));',
  '--enscribe-box-overflow: auto;',
  '--enscribe-list-summary: none;',
  '--enscribe-note-display: block;',
  '--enscribe-note-entry-display: none;',
  '--enscribe-note-list-display: none;',
  '--enscribe-arrows-display: flex;',
];

// One media query for each switch width, narrowest first; `:is()` forgives a selector a browser cannot read (:has()), so
// a book's own switch holds where :has() does not.
const byWidth = new Map();
for (const kept of KEPT) {
  const width = +(kept.left + smallest + kept.right + 2 * padding).toFixed(4);
  byWidth.set(width, [...(byWidth.get(width) ?? []), kept.selector]);
}
const block = [...byWidth.entries()].sort(([a], [b]) => a - b).map(([width, selectors]) => [
  `@media (min-width: ${width}rem) {`,
  `  ${COLUMNS}:is(`,
  selectors.map((s) => `    ${s}`).join(',\n'),
  '  ) {',
  ...THREE_COLUMNS.map((d) => `    ${d}`),
  '  }',
  '}',
].join('\n')).join('\n');

writeMarkedLists({
  who: 'gen-columns-switch',
  path: DEFAULT_CSS,
  rules: [{
    what: 'columns switch',
    names: [block],
    begin: '/* ── BEGIN generated: where a page has its three columns (scripts/gen-columns-switch.mjs) — do not edit; made from the widths above and the page\'s padding. ── */',
    end: '/* ── END generated: where a page has its three columns ── */',
  }],
  check: process.argv.includes('--check'),
  stale: () => 'the switches in default.css are not the ones its widths give. Run `node scripts/gen-columns-switch.mjs`.',
  fresh: () => `${byWidth.size} switches, at ${[...byWidth.keys()].sort((a, b) => a - b).map((w) => `${w}rem`).join(', ')}, from a smallest text of ${smallest}rem`,
});
