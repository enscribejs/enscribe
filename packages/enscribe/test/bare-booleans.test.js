// Bare names and signed flags, read the same way on every tag (#219, #977, #270, #554; restated for the rule of
// shorthand-syntax.md, "Boolean argument naming", Ariel, 29 December 2026).
//
// An on/off setting is `name=true` or `name=false`, and `+name` / `-name` are its short spellings. A BARE name (no
// `=value`, no sign) is never the setting: a bare name that is one of the tag's flags sets nothing, and is said
// (flags-one-way.test.js holds the warning); a bare name that is not one stays a word. The sign wins over the same
// name written with `=`. It is a PARSE-level reading (in the shared gate), so static and live see the same flags.

import assert from 'node:assert';
import { buildEnscribePipeline, liftToCanonicalMdast } from '../src/interpreter/index.js';
import { render } from '../src/interpreter/browser.js';

const BROWSER_DEFAULTS = { embedResources: false, hoverPreviewMode: 'link', dslMode: 'live-link' };
const staticRender = (src) => String(buildEnscribePipeline(BROWSER_DEFAULTS).processSync(src));
const liveRender = (src) => render(src);
const R = (src) => String(buildEnscribePipeline({}).processSync(src));

const META = '<meta type=article>\n<title | T>\n</meta>\n\n';
const eq = (a, b, msg) => assert.strictEqual(R(a), R(b), msg);

export async function run() {
  // ── A bare <config> flag sets nothing: the page is the page without it ──────────────────────────
  {
    const SX = '\n\n<section | A>\n\nx.\n\n<sub-section | B>\n\ny.';
    eq(META + '<config toc />' + SX, META + '<config />' + SX, '<config toc> sets nothing: ≡ <config>');
    eq(META + '<config number-sections />' + SX, META + '<config />' + SX, '<config number-sections> sets nothing');
    eq(META + '<config toc +number-sections />' + SX, META + '<config +number-sections />' + SX,
      'a bare flag beside a signed one: only the signed one is set');
    console.log('PASS: #219 — a bare <config> flag sets nothing');
  }

  // ── #977: on <config>, the sign is the setting: +flag ≡ =true, -flag ≡ =false, as on every tag ──
  {
    const SX = '\n\n<section | A>\n\nx.\n\n<sub-section | B>\n\ny.';
    const messagesOf = (src) => buildEnscribePipeline({}).processSync(src).messages.map((m) => String(m.reason));
    eq(META + '<config +toc />' + SX, META + '<config toc=true />' + SX, '<config +toc> ≡ <config toc=true>');
    eq(META + '<config +number-sections />' + SX, META + '<config number-sections=true />' + SX,
      '<config +number-sections> ≡ <config number-sections=true>');
    eq(META + '<config +toc />\n\n<config -toc />' + SX, META + '<config +toc />\n\n<config toc=false />' + SX,
      'a later <config -toc> ≡ a later <config toc=false>');
    // A setting written twice: the first stands (master-document.md, §<config>), whichever form the later one takes.
    assert.ok(/enscribe-contents/.test(R(META + '<config +toc />\n\n<config -toc />' + SX)), 'a later -toc does not turn the first +toc off');
    // One reading on every tag: a signed flag wins over the same name written with `=`, and a bare name, which sets
    // nothing, leaves the `=` form standing.
    eq(META + '<config +toc toc=false />' + SX, META + '<config +toc />' + SX, 'a signed flag wins over the same setting written with =');
    eq(META + '<config toc toc=false />' + SX, META + '<config toc=false />' + SX, 'a bare name sets nothing: the = form stands');
    eq(META + '<config -toc toc />' + SX, META + '<config toc=false />' + SX, 'a bare name sets nothing: the signed flag stands');
    eq('<details +open open=false | S\n\nBody.>', '<details +open | S\n\nBody.>', 'on an element too, the flag wins over =');
    // A signed name that is not one of <config>'s flags stays as written and sets nothing, as a bare such word does.
    eq(META + '<config +flooble />' + SX, META + '<config />' + SX, 'a signed unknown name sets nothing');
    const titled = R(META + '<config +toc +toc-title />' + SX);
    assert.ok(!/>true</.test(titled) && titled.includes('Contents'), 'a sign on a setting that takes words sets no words ("true")');
    const prefixed = R(META + '<config +xref-prefix-eqn />\n\n<$$ #eqn:x | a = b $$>\n\nSee <xref @eqn:x>.');
    assert.ok(!/See true/.test(prefixed), 'a sign on an xref prefix sets no prefix ("true")');
    assert.ok(!messagesOf(META + '<config +toc +toc-depth />' + SX).some((m) => /toc-depth="true"/.test(m)),
      'a sign on a setting that takes a number is no value of it');
    console.log('PASS: #977 — a <config> flag written with its sign is the setting, read as on every tag');
  }

  // ── An element's flags: a bare one sets nothing, as on <config> ───────────────────────────────
  {
    // #230: listed / numbered default ON, so the page cannot tell a bare one from none; the tree the gate leaves can
    // (the #554 block below). A flag that changes the page when bare is set is <details open> (the #270 block).
    eq('<section listed | A>', '<section | A>', '<section listed> sets nothing: ≡ <section>');
    const N = META + '<config number-sections=true />\n\n';
    eq(N + '<section numbered | A>\n\nx.\n\n<section | B>\n\ny.',
       N + '<section | A>\n\nx.\n\n<section | B>\n\ny.',
       '<section numbered> sets nothing: ≡ <section>');
    console.log('PASS: #219 — a bare element flag sets nothing');
  }

  // ── Opt-out behavior: -listed keeps a section out of the listing ──────────────────────────────
  {
    // #230: listed defaults ON; the opt-out is the -flag. -listed keeps a section out of the contents listing; a
    // default (listed) section stays in.
    const base = META + '<config toc=true toc-location=body />\n\n';
    const h = R(base + `<section -listed | Secret>\n\nx.\n\n<section | Public>\n\ny.`);
    const nav = (h.match(/<nav class="enscribe-contents"[\s\S]*?<\/nav>/) || [''])[0];
    assert.ok(!nav.includes('Secret') && nav.includes('Public'),
      '-listed keeps the section out of the listing; a default (listed) section stays in');
    eq(META + '<config toc=true />\n\n<section | A>\n\nx.', META + '<config +toc />\n\n<section | A>\n\nx.',
      'the config =true form and the sign are one setting');
    console.log('PASS: #230 — -listed opts out of the listing; the config + and = forms are one setting');
  }

  // ── Negative: a bare UNKNOWN name is not turned true (no phantom flag) ─────────────────────────
  {
    const SX = '\n\n<section | A>\n\nx.';
    // a stray unknown bare word on <config> is inert (== an empty <config>, not a flag).
    eq(META + '<config flooble />' + SX, META + '<config />' + SX, 'bare unknown <config flooble> is inert (not a flag)');
    // and it specifically does NOT enable toc (no listing appears).
    assert.ok(!/enscribe-contents|enscribe-layout--toc/.test(R(META + '<config flooble />' + SX)),
      'a bare unknown does not turn on a feature');
    // a bare unknown on an element drops exactly as before (== the element without it).
    eq('<section flooble | A>', '<section | A>', 'bare unknown <section flooble> ≡ <section> (dropped, not a flag)');
    console.log('PASS: #219 — a bare unknown name stays unrecognized (no phantom flag)');
  }

  // ── Negative: a bare VALUED kwarg does not become a spurious flag ─────────────────────────────
  {
    const SX = '\n\n<section | A>\n\nx.';
    eq(META + '<config toc=true toc-depth />' + SX, META + '<config toc=true />' + SX,
      'a bare valued kwarg <config toc-depth> is inert (valued kwargs need =value)');
    console.log('PASS: #219 — a bare VALUED kwarg is not made a flag');
  }

  // ── static ≡ live: a parse-level reading → both paths see the same flags ─────────────────────
  {
    const body = '\n\n<section -listed | Colophon>\n\nx.\n\n<section -numbered | Note>\n\ny.\n\n<section | Methods>\n\nz.';
    const signed = META + '<config +toc +number-sections />' + body;
    assert.ok(staticRender(signed).includes('enscribe-contents'), 'the signed document renders the listing');
    assert.strictEqual(staticRender(signed), liveRender(signed), 'static ≡ live for the signed forms');
    const bare = META + '<config toc number-sections />' + body;
    assert.ok(!staticRender(bare).includes('enscribe-contents'), 'the bare document renders no listing');
    assert.strictEqual(staticRender(bare), liveRender(bare), 'static ≡ live for the bare forms (parse-level, in the shared gate)');
    console.log('PASS: #219 — signed and bare forms parse identically under static AND live render');
  }

  // ── #270: <details>'s `open` maps for +open / =true; a bare open sets nothing ─────────────────
  {
    const D = '\n<summary | More>\nBody.\n</details>';
    const hasOpen = (form) => /<details[^>]*\bopen/.test(R(`<details ${form}>${D}`));
    assert.ok(hasOpen('+open'), '<details +open> renders the open attribute');
    assert.ok(!hasOpen('open'), 'a bare <details open> sets nothing (HTML\'s own tags get no exception in the shorthand)');
    assert.ok(hasOpen('open=true'), '<details open=true> renders the open attribute');
    assert.ok(!/<details[^>]*\bopen/.test(R(`<details -open>${D}`)), '<details -open> is collapsed (open absent)');
    assert.ok(!/<details[^>]*\bopen/.test(R(`<details>${D}`)), 'plain <details> is collapsed (open absent)');
    eq(`<details open>${D}`, `<details>${D}`, 'bare <details open> ≡ <details>');
    console.log('PASS: #270 — <details> open maps for +open / =true; a bare open sets nothing');
  }

  // ── #554: a heading's sign is a spelling of its element, so its words are read as in the named tag ──
  {
    // The page cannot show it (listed and numbered default on), so the tree the gate leaves is compared.
    const tag = (src) => liftToCanonicalMdast(src).children.find((n) => n.type === 'enscribeTag');
    const fields = (n) => ({ tagname: n.tagname, booleans: n.booleans, positional: n.positional });
    for (const [sign, named] of [
      ['<# +numbered | T #>', '<section +numbered | T>'],
      ['<## -listed | U ##>', '<sub-section -listed | U>'],
      ['<### +listed -numbered | V ###>', '<sub-sub-section +listed -numbered | V>'],
      ['<## listed | U ##>', '<sub-section listed | U>'],   // a bare flag sets nothing, in both
      ['<## spare | W ##>', '<sub-section spare | W>'],     // a bare unknown word stays a word, in both
    ]) {
      assert.deepStrictEqual(fields(tag(sign)), fields(tag(named)), `${sign} reads as ${named}`);
    }
    assert.deepStrictEqual(tag('<## -listed | U ##>').booleans, { listed: false }, 'the sign\'s -listed is the flag');
    assert.ok(!Object.hasOwn(tag('<## listed | U ##>').booleans ?? {}, 'listed'), 'the sign\'s bare listed is no flag');
    assert.deepStrictEqual(tag('<## spare | W ##>').positional, ['spare'], 'a bare unknown word is no flag');
    console.log('PASS: #554 — a heading\'s sign reads its words as the named tag does');
  }

  console.log('All bare-name and signed-flag checks passed.');
}
