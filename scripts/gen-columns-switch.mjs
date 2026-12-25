// Where a page has its three columns (notes/specs/page-columns.md, "When a page becomes one column"; reply 72).
//
// A page has its three columns only where its text keeps the smallest width; narrower than that it is one column. So
// the width at which a page switches is the margins it keeps, the text's smallest width and the page's padding on each
// side. A stylesheet cannot add up custom properties in a media query, so this script does it, from default.css itself:
//   - the widths: the page's padding and gap (`:root`), and in the `.enscribe-layout--columns` rule a list's width, the
//     notes' width and the text's smallest width;
//   - the margins a page keeps: the rules `.enscribe-layout--columns<condition>` that set `--enscribe-keep-left` or
//     `--enscribe-keep-right`, applied in their order, for every mix of their conditions;
//   - the values of three columns: each `--enscribe-three-<name>` of the `.enscribe-layout--columns` rule, which the
//     page takes as `--enscribe-<name>` from its switch up.
// It writes one media query for each switch width, in em, between two marker lines in default.css. A media query
// measures em in the browser's own text size, and the page's root follows that size (`html { font-size: 100% }`;
// settings.md, "The browser's own text size is the base"; #855), so a media query's em is the page's rem: the width is
// the sum as the stylesheet writes it, and it grows with the text. The script stops if the root does not follow the
// browser, as the sum would then be wrong.
//
//   node scripts/gen-columns-switch.mjs            # write the block
//   node scripts/gen-columns-switch.mjs --check    # the gate: the block is the one default.css gives (root `check:columns`)

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeMarkedLists } from './lib/marked-lists.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_CSS = join(ROOT, 'packages/enscribe/src/interpreter/assets/default.css');
const COLUMNS = '.enscribe-layout--columns';
const BEGIN = '/* ── BEGIN generated: where a page has its three columns (scripts/gen-columns-switch.mjs) — do not edit; made from the widths, the kept margins and the values of three columns above. ── */';
const END = '/* ── END generated: where a page has its three columns ── */';
const fail = (why) => { console.error(`gen-columns-switch: ${why}`); process.exit(1); };

const css = readFileSync(DEFAULT_CSS, 'utf8');
const source = css.slice(0, css.indexOf(BEGIN) < 0 ? css.length : css.indexOf(BEGIN)).replace(/\/\*[\s\S]*?\*\//g, '');

/** Every rule before the generated block: its selector and its declarations, in order. */
const rules = [...source.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
  selector: m[1].trim(),
  declarations: [...m[2].matchAll(/(--[\w-]+|[\w-]+)\s*:\s*([^;]+);/g)].map((d) => [d[1], d[2].trim()]),
}));
const ruleOf = (selector) => rules.find((r) => r.selector === selector) ?? fail(`default.css holds no rule ${selector}`);
const declared = (rule, name) => rule.declarations.find(([n]) => n === name)?.[1];

if (declared(ruleOf('html'), 'font-size') !== '100%') {
  fail('the rule html does not set font-size: 100%: a switch is written in em, which is the page\'s rem only while the '
    + 'page\'s root follows the browser\'s text size (#855)');
}
const root = ruleOf(':root');
const columns = ruleOf(COLUMNS);

/** A length in rem from a custom property of :root or the columns rule, or a sum of them in calc(var() + var()). */
function rem(value) {
  const sum = /^calc\((.+)\)$/.exec(value);
  if (sum) return sum[1].split('+').reduce((total, term) => total + rem(term.trim()), 0);
  const ref = /^var\((--[\w-]+)\)$/.exec(value);
  if (ref) {
    const v = declared(columns, ref[1]) ?? declared(root, ref[1]);
    return v === undefined ? fail(`${ref[1]} is declared neither on :root nor on ${COLUMNS}`) : rem(v);
  }
  const length = /^([0-9.]+)rem$/.exec(value);
  if (length) return Number(length[1]);
  if (value === '0px' || value === '0') return 0;
  return fail(`a width default.css gives as ${value}, which this script reads only in rem or as a sum of them`);
}

// The margins a page keeps: each rule COLUMNS<condition> that sets a kept margin, in its order.
const keepRules = rules.filter((r) => r.selector.startsWith(COLUMNS) && r.selector !== COLUMNS
  && r.declarations.some(([n]) => n === '--enscribe-keep-left' || n === '--enscribe-keep-right'));
if (!keepRules.length) fail(`default.css holds no rule that keeps a margin (${COLUMNS}<condition> setting --enscribe-keep-left or -right)`);
const conditions = [...new Set(keepRules.map((r) => r.selector.slice(COLUMNS.length)))];
const kept = (has) => {
  const k = { left: rem(declared(columns, '--enscribe-keep-left') ?? '0px'), right: rem(declared(columns, '--enscribe-keep-right') ?? '0px') };
  for (const r of keepRules) {
    if (!has.has(r.selector.slice(COLUMNS.length))) continue;
    for (const [n, v] of r.declarations) {
      if (n === '--enscribe-keep-left') k.left = rem(v);
      if (n === '--enscribe-keep-right') k.right = rem(v);
    }
  }
  return k;
};

// The values of three columns, as the stylesheet writes them.
const three = columns.declarations.filter(([n]) => n.startsWith('--enscribe-three-'));
if (!three.length) fail(`the ${COLUMNS} rule declares no --enscribe-three-<name> value`);
const smallest = rem(declared(columns, '--enscribe-text-min-width') ?? fail(`the ${COLUMNS} rule declares no --enscribe-text-min-width`));
const padding = rem(declared(root, '--enscribe-content-padding') ?? fail(':root declares no --enscribe-content-padding'));

// Every mix of the conditions: the margins it keeps, and its switch width (none when it keeps no margin).
const byWidth = new Map();
for (let mask = 0; mask < 2 ** conditions.length; mask++) {
  const has = new Set(conditions.filter((_, i) => mask & (1 << i)));
  const { left, right } = kept(has);
  if (left === 0 && right === 0) continue;
  const width = +(left + smallest + right + 2 * padding).toFixed(4);
  const selector = conditions.map((c) => (has.has(c) ? c : `:not(${c})`)).join('');
  byWidth.set(width, [...(byWidth.get(width) ?? []), selector]);
}

// One media query for each switch width, narrowest first; `:is()` forgives a selector a browser cannot read (:has()).
const block = [...byWidth.entries()].sort(([a], [b]) => a - b).map(([width, selectors]) => [
  `@media (min-width: ${width}em) {`,
  `  ${COLUMNS}:is(`,
  selectors.map((s) => `    ${s}`).join(',\n'),
  '  ) {',
  ...three.map(([n]) => `    --enscribe-${n.slice('--enscribe-three-'.length)}: var(${n});`),
  '  }',
  '}',
].join('\n')).join('\n');

writeMarkedLists({
  who: 'gen-columns-switch',
  path: DEFAULT_CSS,
  rules: [{ what: 'columns switch', names: [block], begin: BEGIN, end: END }],
  check: process.argv.includes('--check'),
  stale: () => 'the switches in default.css are not the ones its widths, kept margins and values of three columns give. Run `node scripts/gen-columns-switch.mjs`.',
  fresh: () => {
    const widths = [...byWidth.keys()].sort((a, b) => a - b);
    return `${byWidth.size} switches, at ${widths.map((w) => `${w}em`).join(', ')} (${widths.map((w) => +(w * 16).toFixed(2)).join(', ')} px at `
      + `the browser's default text size), from ${keepRules.length} rules that keep a margin and a smallest text of ${smallest}rem`;
  },
});
