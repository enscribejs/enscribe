// Page-scoped authoring-warning suppression via <config +quiet> (#281).
//
// Teaching/demo pages deliberately show warnings-worthy markup (raw HTML, stray
// apparatus tags) and so emit many vfile authoring warnings on file.messages. A
// document carrying `<config +quiet />` suppresses ITS OWN authoring warnings from
// build/console output — the final enscribeQuietSuppression pipeline step clears
// that document's file.messages. It gates EMISSION only: the tree (and so the
// rendered HTML) is byte-identical, and the inline error markers the always-render
// guarantee relies on are tree content, not vfile messages, so they are untouched.
//
// `quiet` is a config BOOLEAN (apparatus-allowlists.js CONFIG_KWARGS), authored in
// the self-closing config form `<config +quiet />` (bare boolean → quiet=true, #219);
// `quiet=true` / `quiet=false` are also accepted. The suppression is per-document:
// a quiet page hushes while other pages still warn.

import assert from 'node:assert/strict';
import { buildEnscribePipeline } from '../src/interpreter/index.js';

let pass = 0;
let fail = 0;
function check(label, cond) {
  if (cond) { pass++; console.log(`PASS: ${label}`); }
  else { fail++; console.log(`FAIL: ${label}`); }
}

// Render a source and return { html, messages }. The body carries two closing tags
// with no opening tag, in prose — warnings-worthy markup that the reader shows as
// typed, each with the warning `no-opening-tag` on file.messages
// (shorthand-syntax.md, "What each place reads").
const BODY = 'Intro paragraph.\n\nA mention of </code> and a literal </section> in prose.\n\nClosing text.\n';
function run(source) {
  const file = buildEnscribePipeline({}).processSync(source);
  return { html: String(file), messages: file.messages.slice() };
}
const ruleIds = (msgs) => msgs.map((m) => m.ruleId);
const bodyRenders = (html) => /code|section/.test(html) && !/tag-error/.test(html);

// ── 1. The noise exists: a plain doc emits the authoring warnings ────────────
const plain = run(BODY);
check('plain doc warns of each closing tag with no opening tag',
  plain.messages.length >= 2 && ruleIds(plain.messages).every((r) => r === 'no-opening-tag'));
check('plain doc renders the warnings-worthy markup inline', bodyRenders(plain.html));

// ── 2. <config +quiet /> suppresses THIS doc's messages ───────────────────────
const quiet = run('<config +quiet />\n\n' + BODY);
check('<config +quiet /> → file.messages is empty (suppressed)', quiet.messages.length === 0);
check('<config +quiet /> → content still renders inline (rendering untouched)', bodyRenders(quiet.html));

// bare boolean and explicit =true both suppress
const quietTrue = run('<config quiet=true />\n\n' + BODY);
check('<config quiet=true /> → suppressed', quietTrue.messages.length === 0);

// ── 3. A doc WITHOUT quiet still warns ───────────────────────────────────────
const quietFalse = run('<config quiet=false />\n\n' + BODY);
check('<config quiet=false /> → still warns (not suppressed)', quietFalse.messages.length >= 2);

// keyed on `quiet`, NOT on the mere presence of a <config> block
const otherConfig = run('<config +show-source />\n\n' + BODY);
check('<config +show-source /> (no quiet) → still warns', otherConfig.messages.length >= 2);

// ── 4. Rendering is untouched: gate emission, not output ─────────────────────
// `<config +quiet />` and `<config quiet=false />` render byte-identical HTML
// (config produces no output; only the message stream differs). Proves the
// suppression step never touches the tree.
check('quiet vs non-quiet HTML is byte-identical (emission gated, not rendering)',
  quiet.html === quietFalse.html);

// ── 5. Per-document scope: a quiet page does not silence another page ─────────
// Each document is rendered independently; quieting one must not affect another.
const pageA = run('<config +quiet />\n\n' + BODY);   // quiet
const pageB = run(BODY);                            // not quiet
check('multi-page: quiet page A is silent', pageA.messages.length === 0);
check('multi-page: non-quiet page B still warns (sibling unaffected)', pageB.messages.length >= 2);

// ── 6. #450: COMPILE-stage producers are suppressed too ──────────────────────
// The BODY warnings above are all TRANSFORM-stage (raw-html-passthrough), so they
// never exercised the gap: producers that emit during the COMPILE phase, AFTER
// the transform-tail clear. The tag handler's unknown-tag warning (#412) is the
// clearest such producer. Before the fix, quiet cleared only the transform stream
// and this leaked through. The fix clears the whole stream again at the compiler
// tail (a producer-agnostic choke point that also covers the sidenote
// block-content warning and any future compile-stage producer by construction).
const UNKNOWN = 'Intro.\n\n<nosuchtag | hello />\n';
const loudUnknown = run('<config quiet=false />\n\n' + UNKNOWN);
check('#450: unknown-tag warns at compile stage without quiet',
  loudUnknown.messages.some((m) => m.ruleId === 'unknown-tag'));
const quietUnknown = run('<config +quiet />\n\n' + UNKNOWN);
check('#450: <config +quiet /> suppresses the compile-stage unknown-tag warning',
  quietUnknown.messages.length === 0);
// Emission gated, not rendering: quiet vs quiet=false differ only in the config
// boolean (both carry a <config> block), so identical HTML proves the tree/output
// is untouched — the unknown tag still renders inline in both.
check('#450: quiet leaves the unknown-tag rendered inline (emission gated, not output)',
  loudUnknown.html === quietUnknown.html);

console.log(`\n${pass}/${pass + fail} config-quiet (#281) tests passed`);
if (fail > 0) process.exit(1);
