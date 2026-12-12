// The case-transform check (#511): no stylesheet Enscribe ships changes the case of text an
// author wrote.
//
// The rule is stated on the theming page (docs-source/theming/index.emd, "The selector
// surface"; Ariel, 2026-12-09 on #498 and 2026-12-11 on #511): a case transform may style a
// label the stylesheet or the compiler generates, never text the author wrote, because case can
// carry meaning (`mW` is not `MW`, `z` is not `Z`). This check is how the suite holds to it:
//
//   node scripts/check-case-transform.mjs     # quiet when clean; non-zero + one line per fault
//
// WHAT IT READS. Every file under packages/*/src/ (skipping binaries such as the fonts) whose
// text holds `text-transform` or `textTransform`: the stylesheets (default.css, the themes,
// hover-preview.css, the shell's CSS) and the CSS strings that scripts inject (the settings
// panel, the book and website nav, …). Files are found by the property, not from a list of
// names, so a stylesheet added later is read whatever its name, and whether its CSS sits in a
// .css file or in a script. Third-party CSS the engine injects (KaTeX, Tippy) is not Enscribe's
// to edit, and is not read.
//
// HOW IT READS CSS: the house way, as the sibling stylesheet checks do, not with a parser of
// its own. Comments are stripped as scripts/gen-dark-variants.mjs strips them (blanked here, so
// line numbers hold; in .css files only, since stripping `/* … */` from a script could swallow
// code), and rules are split with the predicate harness's `([^{}]+)\{([^{}]*)\}`
// (packages/enscribe/test/coverage/predicate-harness.mjs). In a script, the text before a
// selector back to a backtick, a `;` or a comment's end is not part of the selector.
//
// WHAT FAILS:
//   - a case transform in a rule whose selector is not on ALLOWED (a selector list counts as
//     one selector, so `note-list::before, th` is not covered by `note-list::before`);
//   - a case transform outside any rule: a `style=` attribute, or `el.style.textTransform` set
//     from a script, whose reach the check cannot see;
//   - an ALLOWED entry that no shipped rule uses: it is stale, and is removed. So the list
//     always equals the stylesheets and never becomes a second statement of them.
// `text-transform: none` changes nothing, and passes anywhere.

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
      if (/text-transform|textTransform/.test(text)) out.push({ path: relative(root, p), text });
    }
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

/** Comments blanked to spaces (newlines kept), so offsets and line numbers still hold. */
const blankComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));

/** A rule's selector text, without what a script puts before it, whitespace collapsed. */
function cleanSelector(raw) {
  let start = 0;
  for (const cut of ['`', ';', '*/']) {
    const i = raw.lastIndexOf(cut);
    if (i >= 0) start = Math.max(start, i + cut.length);
  }
  return raw.slice(start).replace(/\s+/g, ' ').trim();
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
    const css = path.endsWith('.css') ? blankComments(text) : text;
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
      selector: cleanSelector(m[1]),
      bodyStart: m.index + m[1].length + 1,
      bodyEnd: m.index + m[0].length - 1,
    }));
    for (const m of css.matchAll(/text-transform\s*:\s*([^;{}]*)|textTransform/g)) {
      const where = `${path}:${lineOf(css, m.index)}`;
      if (m[1] === undefined) {
        faults.push(`${where}: a case transform set from a script (\`textTransform\`), outside any stylesheet rule; the check cannot see what text it reaches`);
        continue;
      }
      if (m[1].replace(/!important/i, '').trim() === 'none') continue;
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
    console.error('[case-transform] A case transform may style a label Enscribe generates, never text an author wrote');
    console.error('[case-transform] (docs-source/theming/index.emd, "The selector surface"). For a new generated label,');
    console.error('[case-transform] add its selector to ALLOWED with the label it styles; for authored text, remove the transform.');
    process.exit(1);
  }
  // clean: quiet success (house guard style)
}

if (import.meta.url === `file://${process.argv[1]}`) runCheck();
