// The case-transform check (#511). The rule it holds the shipped stylesheets to is stated on the
// theming page, docs-source/theming/index.emd, "The selector surface"; it is not restated here.
//
//   node scripts/check-case-transform.mjs     # quiet when clean; non-zero + one line per fault
//
// WHAT IT READS. Every file under packages/*/src/ (skipping binaries such as the fonts) whose
// text names the property in any case (`text-transform`, `textTransform`): the stylesheets
// (default.css, the themes, hover-preview.css, the shell's CSS, and the page's parts in
// interpreter/assets/page-parts/: the settings panel, the book and website nav, …). Files are found by the property, not
// from a list of names, so a stylesheet added later is read whatever its name, and whether its
// CSS sits in a .css file or in a script. Third-party CSS the engine injects (KaTeX, Tippy) is
// not Enscribe's to edit, and is not read.
//
// HOW IT READS CSS: the house way, as the sibling stylesheet checks do, not with a parser of
// its own. Comments are stripped as scripts/gen-dark-variants.mjs strips them (blanked here, so
// line numbers hold; in .css files only, since stripping `/* … */` from a script could swallow
// code), and rules are split with the predicate harness's `([^{}]+)\{([^{}]*)\}`
// (packages/enscribe/test/coverage/predicate-harness.mjs). In a script, a comment inside a
// selector is removed, and the text before the selector back to a backtick, a `;` or the end of
// an earlier comment is not part of it.
//
// WHAT FAILS. Every place a file names the property must be a declaration (`text-transform: …`,
// or the quoted key `'text-transform': …` of a CSS-in-JS object) inside a rule, and then:
//   - the rule's selector must be on ALLOWED (a selector list counts as one selector, so
//     `note-list::before, th` is not covered by `note-list::before`);
//   - anything else fails: `el.style.textTransform`, `setProperty('text-transform', …)`, a
//     `style=` attribute, or a mere mention in a script's comment, since the check cannot see
//     what text it reaches (reword such a comment);
//   - an ALLOWED entry that no shipped rule uses fails as stale. So the list always equals the
//     stylesheets and never becomes a second statement of them.
// `text-transform: none` changes nothing, and passes anywhere.
//
// LIMITS, known and accepted (none occurs today): a selector a script assembles at run time
// from parts (`A + \`note-list::before {…}\``, or text interpolated just before it) is read only
// from its last part; a property name written with CSS escapes is not seen; only packages/*/src
// is walked; an @import in a shipped sheet is not followed; and other properties that blur case
// (`font-variant: all-small-caps`, `font-feature-settings: "c2sc"`) are not covered by the rule.

import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/** The generated labels a case transform may style: each selector, exactly as the stylesheet
 *  writes it (whitespace collapsed), with the label it styles. Every entry must be in use. */
export const ALLOWED = {
  '.enscribe-source > summary': '"See source", the disclosure the engine adds under a rendered diagram',
  'note-list::before': '"Notes", the heading the stylesheet writes above the collected notes',
  '.enscribe-chapter-showall': '"Show whole book" / "Read by chapter", the button the paging script adds to the contents',
  '.enscribe-settings-tier-label': '"Reading — just for you" / "Document — saved in the source", the settings panel\'s two tier labels',
};

function* walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else yield p;
  }
}

/** The property, as CSS (`text-transform`, any case: CSS property names are case-insensitive)
 *  or as a DOM style property (`textTransform`). */
const PROPERTY = /text-transform|texttransform/i;

/** Every shipped source file that mentions a case transform, as { path (repo-relative), text }. */
export function shippedSources(root = ROOT) {
  const out = [];
  for (const pkg of readdirSync(join(root, 'packages')).sort()) {
    const src = join(root, 'packages', pkg, 'src');
    if (!existsSync(src)) continue;
    for (const p of walk(src)) {
      const bytes = readFileSync(p);
      if (bytes.includes(0)) continue; // a binary (a font): no CSS in it
      const text = bytes.toString('utf8');
      if (PROPERTY.test(text)) out.push({ path: relative(root, p), text });
    }
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

/** Comments blanked to spaces (newlines kept), so offsets and line numbers still hold. */
const blankComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));

/** A rule's selector text, without what a script puts before it, whitespace collapsed. A comment
 *  inside the selector is removed; a comment that began before it (its `*` `/` end alone) is cut. */
function cleanSelector(raw) {
  const text = raw.replace(/\/\*[\s\S]*?\*\//g, ' ');
  let start = 0;
  for (const cut of ['`', ';', '*/']) {
    const i = text.lastIndexOf(cut);
    if (i >= 0) start = Math.max(start, i + cut.length);
  }
  return text.slice(start).replace(/\s+/g, ' ').trim();
}

const lineOf = (text, offset) => text.slice(0, offset).split('\n').length;

/**
 * The faults in `files` against `allowed`, one line each; [] when the rule holds.
 * @param {{ path: string, text: string }[]} files
 * @param {Record<string, string>} [allowed]
 */
export function findViolations(files, allowed = ALLOWED) {
  const faults = [];
  const used = new Set();
  for (const { path, text } of files) {
    const css = /\.css$/i.test(path) ? blankComments(text) : text;
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
      selector: cleanSelector(m[1]),
      bodyStart: m.index + m[1].length + 1,
      bodyEnd: m.index + m[0].length - 1,
    }));
    for (const m of css.matchAll(new RegExp(PROPERTY.source, 'gi'))) {
      const where = `${path}:${lineOf(css, m.index)}`;
      // A declaration: the CSS name, an optional closing quote (a CSS-in-JS key), a colon, a value.
      const decl = m[0].includes('-') ? /^['"]?\s*:\s*([^;{}]*)/.exec(css.slice(m.index + m[0].length)) : null;
      if (!decl) {
        faults.push(`${where}: \`${m[0]}\` is named outside a stylesheet declaration (set from a script, a setProperty call, or a mention in a comment); the check cannot see what text it reaches`);
        continue;
      }
      if (decl[1].replace(/!important/i, '').replace(/['"`]/g, '').trim().toLowerCase() === 'none') continue;
      const rule = rules.find((r) => m.index >= r.bodyStart && m.index < r.bodyEnd);
      if (!rule) {
        faults.push(`${where}: a case transform outside any stylesheet rule (a style attribute?); the check cannot see what text it reaches`);
      } else if (Object.hasOwn(allowed, rule.selector)) {
        used.add(rule.selector);
      } else {
        faults.push(`${where}: \`${rule.selector}\` gets a case transform, but it is not one of the generated labels this check lists; text an author wrote may reach it`);
      }
    }
  }
  for (const [selector, label] of Object.entries(allowed)) {
    if (!used.has(selector)) {
      faults.push(`stale entry \`${selector}\` (${label}): no shipped stylesheet gives it a case transform; remove it from ALLOWED in scripts/check-case-transform.mjs`);
    }
  }
  return faults;
}

function runCheck() {
  const faults = findViolations(shippedSources());
  if (faults.length) {
    console.error(`[case-transform] ✗ ${faults.length} fault(s):`);
    for (const f of faults) console.error(`  ✗ ${f}`);
    console.error('[case-transform] The rule: docs-source/theming/index.emd, "The selector surface". For a new label Enscribe');
    console.error('[case-transform] generates, add its selector to ALLOWED with the label it styles; otherwise remove the transform.');
    process.exit(1);
  }
  // clean: quiet success (house guard style)
}

if (import.meta.url === `file://${process.argv[1]}`) runCheck();
