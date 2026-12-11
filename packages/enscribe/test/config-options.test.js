// Global configuration options — verification that the live <config> counter
// suppressors and the hoverPreviewMode render option change output as
// documented (#15).
//
// Scope-related config (note-scope, counter-reset-scope) is exercised by the
// book fixtures (document-44/45/46: chapter-prefixed numbers and per-book-part
// footnote lists). This suite covers the on/off counter suppressors and the
// hover-preview switch, which previously had no direct coverage.

import assert from 'node:assert/strict';
import { VFile } from 'vfile';
import { buildEnscribePipeline } from '../src/interpreter/index.js';

function processHtml(source, options = {}) {
  return String(buildEnscribePipeline({ embedResources: false, ...options }).processSync(source));
}

const withConfig = (src, kw) => `${src}\n\n<config ${kw}>\n</config>`;

export function run() {
  // --- number-figures: default labels the figure; =false suppresses it ---
  {
    const figSrc = '<fig #f1 | A cat.>';
    const on = processHtml(figSrc);
    const off = processHtml(withConfig(figSrc, 'number-figures=false'));
    assert.ok(/Figure\s*1\./.test(on), 'number-figures default: "Figure 1." label present');
    assert.ok(!/Figure\s*1\./.test(off), 'number-figures=false: figure label suppressed');
    console.log('PASS: config: number-figures=false suppresses the figure label');
  }

  // --- number-minipages: default numbers the minipage; =false suppresses (#455) ---
  // Regression: `number-minipages` was READ by numbering but never DECLARED in
  // CONFIG_KWARGS, so the gate stripped it before the read and the suppression could
  // never fire. Declaring it makes the documented suppression work.
  {
    const mpSrc = '<minipage | A boxed preview.>';
    const on = processHtml(mpSrc);
    const off = processHtml(withConfig(mpSrc, 'number-minipages=false'));
    assert.ok(/Minipage\s*1/.test(on), 'number-minipages default on: "Minipage 1" label present');
    assert.ok(!/Minipage\s*1/.test(off), 'number-minipages=false: minipage label suppressed (the key survives the gate and is read)');
    console.log('PASS: config: number-minipages=false suppresses the minipage label (#455)');
  }

  // --- number-equations: default numbers the display equation; =false suppresses ---
  {
    const eqSrc = '<$$ #e1 | x = 1 $$>';
    const on = processHtml(eqSrc);
    const off = processHtml(withConfig(eqSrc, 'number-equations=false'));
    assert.ok(on !== off, 'number-equations=false changes the equation output');
    assert.ok(/eqn-number|equation-number|\(1\)/.test(on), 'number-equations default: equation numbered');
    assert.ok(!/eqn-number|equation-number|\(1\)/.test(off), 'number-equations=false: equation number suppressed');
    console.log('PASS: config: number-equations=false suppresses the equation number');
  }

  // --- hoverPreviewMode: ONE switch for footnote / ref / cite previews ---
  {
    const noteSrc = 'Body text.<note | The note body.>';
    const inline = processHtml(noteSrc, { hoverPreviewMode: 'inline' });
    const skip = processHtml(noteSrc, { hoverPreviewMode: 'skip' });
    assert.ok(/tippy|popper/i.test(inline), 'hoverPreviewMode inline: bundles Tippy/Popper assets');
    assert.ok(!/tippy|popper/i.test(skip), 'hoverPreviewMode skip: no Tippy/Popper assets');
    assert.ok(/note-list|noteref|note-id/i.test(skip), 'hoverPreviewMode skip: footnote list still rendered');
    console.log('PASS: config: hoverPreviewMode skip omits hover assets but keeps the footnote list');
  }

  // ── #499: number-*=labeled — number only what carries an id ──────────────────
  // The decision is one call (numbering.js → readBoolKwarg); everything downstream (the
  // "(N)" span, the <ref> text) only reads its result. So each case below checks the two
  // things an author sees: which equations carry a number, and what a <ref> reads.
  const numbersOf = (html) => html.match(/<equation-number>[^<]*<\/equation-number>/g) ?? [];
  const refTo = (html, id) => (html.match(new RegExp(`<a href="#${id}" class="ref">([^<]*)</a>`)) ?? [])[1];
  // The document of #499 §3: an unlabelled equation, then a labelled one, then a reference.
  const issueDoc = (configLine) => `${configLine}\n\n<$$ a = b $$>\n\n<$$ #eqn:x | c = d $$>\n\nSee <ref @eqn:x>.\n`;

  // --- the setting on: one number, (1), on the labelled equation; the ref reads "equation 1" ---
  {
    const file = new VFile({ value: issueDoc('<config number-equations=labeled />'), path: 'labeled.emd' });
    const html = String(buildEnscribePipeline({ embedResources: false }).processSync(file));
    assert.deepEqual(numbersOf(html), ['<equation-number>(1)</equation-number>'],
      'number-equations=labeled: only the labelled equation is numbered, and it is (1)');
    assert.ok(/id="eqn:x"[^]*?<equation-number>\(1\)/.test(html), 'the (1) is on eqn:x');
    assert.equal(refTo(html, 'eqn:x'), 'equation 1', '<ref @eqn:x> reads "equation 1"');
    assert.deepEqual(file.messages.filter((m) => m.ruleId === 'invalid-value').map((m) => m.reason), [],
      '`labeled` is a recognized value: no config:invalid-value warning');
    console.log('PASS: config: number-equations=labeled numbers only the labelled equation (#499 §3)');
  }

  // --- the standard spelling `labelled` does what `labeled` does, with no diagnostic (ruling on Q1) ---
  {
    const file = new VFile({ value: issueDoc('<config number-equations=labelled />'), path: 'labelled.emd' });
    const html = String(buildEnscribePipeline({ embedResources: false }).processSync(file));
    assert.deepEqual(numbersOf(html), ['<equation-number>(1)</equation-number>'],
      'number-equations=labelled: only the labelled equation is numbered, and it is (1)');
    assert.equal(refTo(html, 'eqn:x'), 'equation 1', '<ref @eqn:x> reads "equation 1"');
    assert.deepEqual(file.messages.map((m) => m.reason), [], '`labelled` is read silently: no diagnostic of any kind');
    console.log('PASS: config: number-equations=labelled is read as labeled, silently (#499, "Accept standard spellings")');
  }

  // --- local still wins, both directions (L3) ---
  {
    const plus = processHtml('<config number-equations=labeled />\n\n<$$ +numbered | a = b $$>\n\n<$$ #eqn:x | c = d $$>\n');
    assert.deepEqual(numbersOf(plus), ['<equation-number>(1)</equation-number>', '<equation-number>(2)</equation-number>'],
      'labeled + `+numbered` on an equation with no id: the flag wins, it is numbered');
    const minus = processHtml('<config number-equations=labeled />\n\n<$$ #eqn:x -numbered | c = d $$>\n\n<$$ #eqn:y | e = f $$>\n\nSee <ref @eqn:x>.\n');
    assert.deepEqual(numbersOf(minus), ['<equation-number>(1)</equation-number>'],
      'labeled + `-numbered` on a labelled equation: the flag wins, it is not numbered');
    assert.ok(/id="eqn:y"[^]*?<equation-number>\(1\)/.test(minus), 'the next labelled equation is (1)');
    assert.equal(refTo(minus, 'eqn:x'), 'x', 'a <ref> to the unnumbered labelled equation reads its label tail');
    // The same order holds for the other two values: the flag beats `false` and `true` too.
    assert.equal(numbersOf(processHtml('<config number-equations=false />\n\n<$$ +numbered | a = b $$>\n')).length, 1,
      'false + `+numbered`: numbered');
    assert.equal(numbersOf(processHtml('<config number-equations=true />\n\n<$$ #eqn:x -numbered | a = b $$>\n')).length, 0,
      'true + `-numbered`: not numbered');
    // Step 2 of the ladder — the kwarg form numbered=true / numbered=false — wins over `labeled`
    // too (both steps 1 and 2 come before the config step), on a default-on and a default-off kind.
    const kwTrue = processHtml('<config number-equations=labeled />\n\n<$$ numbered=true | a = b $$>\n');
    assert.equal(numbersOf(kwTrue).length, 1, 'labeled + numbered=true on an equation with no id: numbered');
    const kwFalse = processHtml('<config number-equations=labeled />\n\n<$$ #eqn:x numbered=false | a = b $$>\n');
    assert.equal(numbersOf(kwFalse).length, 0, 'labeled + numbered=false on a labelled equation: not numbered');
    const boxKw = processHtml('<config number-boxes=labeled />\n\n<aside numbered=true | One.>\n\n<aside #box:z numbered=false | Two.>\n');
    assert.deepEqual(boxKw.match(/<box-label>[^<]*/g) ?? [], ['<box-label>Box 1.'],
      'labeled + numbered=true numbers a box with no id; numbered=false leaves a labelled box unnumbered');
    console.log('PASS: config: the tag\'s own flag wins over number-equations=labeled, in both directions (L3)');
  }

  // --- an asset id adopted by <fig src=@id> counts as a label (asset resolution runs first) ---
  {
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const html = processHtml([
      '<config number-figures=labeled />', '',
      '<data>', `   <fig #fig:scatter png>${png}</fig>`, '</data>', '',
      '<fig src="@fig:scatter" | A placed asset: it answers to fig:scatter.>', '',
      '<fig src=chart.png | A figure with no id.>', '',
      'See <ref @fig:scatter>.',
    ].join('\n'));
    assert.deepEqual(html.match(/<figure-label>[^<]*/g) ?? [], ['<figure-label>Figure 1.'],
      'labeled: the placed asset figure is numbered (it adopted the asset id); the figure with no id is not');
    assert.equal(refTo(html, 'fig:scatter'), 'figure 1', '<ref @fig:scatter> reads "figure 1"');
    console.log('PASS: config: an asset id adopted by <fig src=@id> counts as a label under number-figures=labeled');
  }

  // --- off, on, bare and absent: numbers exactly as before #499 ---
  {
    for (const line of ['', '<config number-equations />', '<config number-equations=true />']) {
      const html = processHtml(issueDoc(line));
      assert.deepEqual(numbersOf(html),
        ['<equation-number>(1)</equation-number>', '<equation-number>(2)</equation-number>'],
        `${line || 'no <config>'}: every equation is numbered`);
      assert.equal(refTo(html, 'eqn:x'), 'equation 2', `${line || 'no <config>'}: <ref @eqn:x> reads "equation 2"`);
    }
    const off = processHtml(issueDoc('<config number-equations=false />'));
    assert.deepEqual(numbersOf(off), [], 'number-equations=false: no equation is numbered');
    assert.equal(refTo(off, 'eqn:x'), 'x', 'number-equations=false: <ref @eqn:x> reads its label tail');
    console.log('PASS: config: number-equations true / bare / false / absent number exactly as before (#499)');
  }

  // --- a kind whose default is OFF: boxes. `labeled` numbers the box with an id only ---
  {
    const boxes = '<aside #box:a title="One" | First.>\n\n<aside title="Two" | Second.>\n\n<aside #box:c title="Three" | Third.>\n\nSee <ref @box:c>.\n';
    const html = processHtml(`<config number-boxes=labeled />\n\n${boxes}`);
    assert.deepEqual(html.match(/<box-label>[^<]*/g) ?? [], ['<box-label>Box 1.', '<box-label>Box 2.'],
      'number-boxes=labeled: the two boxes with an id are numbered, the one without is not');
    assert.equal(refTo(html, 'box:c'), 'box 2', 'the second labelled box is box 2 (the unlabelled one takes no number)');
    assert.deepEqual(processHtml(boxes).match(/<box-label>[^<]*/g) ?? [], [],
      'no setting: boxes stay unnumbered (the default is unchanged)');
    console.log('PASS: config: number-boxes=labeled numbers only the labelled boxes (a kind whose default is off)');
  }
}
