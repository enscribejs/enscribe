// A minipage's settings (notes/specs/minipage.md, the "Settings" row and "What a minipage takes on its tag"; Ariel,
// 1 January 2027, replies 39-120 and 39-121: "B2: Yes is fine", "B1: Agree no", "B2: Let's give a minipage the option to
// have it's own settings. By default it carries the page's."). End to end through the real pipeline: the box is read in
// a run of its own, so each rule is a property of the pipeline.
//
//   1. The document's settings reach the box (#585); the box's counters are still its own.
//   2. A numbering setting on the <minipage> tag wins over the document's for the box's contents, and reaches nothing
//      outside; a box in the box takes its outer box's.
//   3. A <config> in the box is shown as typed, and sets nothing. Its run warning is said in the box's own run, whose
//      messages are dropped today, as every warning made inside a box is (#958, its minipage line); the page shows the <config> as typed.
//   4. The box is read in the document's strict mode (#1085).
//   5. A setting of the whole document written on the tag is said and not used; a word the setting does not take is
//      said; neither is said as an unknown setting.
//   6. The run's settings win over the box's; a website's reach the box through its page.
//
// Every input below was written for this test.

import assert from 'node:assert/strict';
import { VFile } from 'vfile';
import { buildEnscribePipeline } from '../../src/interpreter/index.js';
import { ENSCRIBE_SITE_SETTINGS } from '../../src/core/file-data-keys.js';

const HEAD = '<meta>\n<title | Mosses>\n</meta>\n\n';
function render(body, options = {}, data = {}) {
  const file = buildEnscribePipeline(options).processSync(new VFile({ value: HEAD + body, data }));
  return { html: String(file), said: file.messages.map((m) => `${m.source}:${m.ruleId} ${String(m.reason)}`) };
}

/** The rendered element that starts at `<tag id="id"`, through its closing tag. */
function element(html, tag, id) {
  const start = html.indexOf(`<${tag} id="${id}"`);
  assert.ok(start >= 0, `<${tag} id="${id}"> is rendered`);
  return html.slice(start, html.indexOf(`</${tag}>`, start));
}
const equationNumber = (html, id) =>
  element(html, 'display-math', id).match(/<equation-number>([^<]*)<\/equation-number>/)?.[1] ?? null;
const figureLabel = (html, id) =>
  element(html, 'figure', id).match(/<figure-label>([^<]*)<\/figure-label>/)?.[1] ?? null;
const sectionNumbers = (html) => [...html.matchAll(/<section-number>([^<]*)<\/section-number>/g)].map((m) => m[1]);
const box = (html, id) => { const start = html.indexOf(`id="${id}"`); return html.slice(start, html.indexOf('Words after', start)); };

export function run() {
  // ── 1. The document's settings reach the box; its counters are its own ──────────
  {
    const { html } = render(`<config +number-sections number-equations=false />

<# Before the box #>

<display-math #eqn:out>a=b</display-math>

<minipage #mp:a |
<# Inside the box #>

<display-math #eqn:in>c=d</display-math>
>

Words after.
`);
    assert.deepEqual(sectionNumbers(box(html, 'mp:a')), ['1'], "the document's number-sections reaches the heading in the box, which counts from 1");
    assert.equal(equationNumber(html, 'eqn:out'), null, 'the document setting applies outside');
    assert.equal(equationNumber(html, 'mp-a-eqn:in'), null, 'and in the box');
    console.log("PASS: minipage settings — the document's settings reach the box, whose counters are its own (#585)");
  }

  // ── 2. A numbering setting on the tag wins for the box's contents, and reaches nothing outside ──
  {
    const { html, said } = render(`<config number-figures=false />

<fig #fig:out src="a.png" | Outside.>

<minipage #mp:b +number-figures |
<fig #fig:in src="b.png" | Inside.>

<minipage #mp:c |
<fig #fig:deep src="c.png" | Deeper.>
>
>

<fig #fig:after src="d.png" | After.>
`);
    assert.equal(figureLabel(html, 'fig:out'), null, "the document's setting applies before the box");
    assert.equal(figureLabel(html, 'mp-b-fig:in'), 'Figure 1.', "the box's own setting applies in the box");
    assert.equal(figureLabel(html, 'mp-b-mp-c-fig:deep'), 'Figure 1.', 'a box in the box takes its outer box\'s setting');
    assert.equal(figureLabel(html, 'fig:after'), null, "the box's setting reaches nothing after it");
    assert.deepEqual(said.filter((s) => /unknown|not used|not built/.test(s)), [], `nothing is said of the box's setting: ${JSON.stringify(said)}`);
    console.log("PASS: minipage settings — a numbering setting on the tag wins for the box's contents, and a box in it takes it");
  }

  // ── 3. A <config> in the box is shown as typed, and sets nothing ──
  {
    const { html } = render(`<minipage #mp:d |
<config number-figures=false />

<fig #fig:in src="b.png" | Inside.>
>

Words after.
`);
    assert.equal(figureLabel(html, 'mp-d-fig:in'), 'Figure 1.', 'the <config> in the box sets nothing: the figure keeps its number');
    assert.match(box(html, 'mp:d'), /&#x3C;config number-figures=false \/>|&lt;config number-figures=false \/>/, 'the <config> is shown as typed in the box');
    console.log('PASS: minipage settings — a <config> in the box is shown as typed, and sets nothing');
  }

  // ── 4. The box is read in the document's strict mode ──
  {
    const { html } = render('<config strict-mode=sigil />\n\nA *loose* word.\n\n<minipage #mp:e | A *plain* word.>\n\nWords after.\n');
    const inBox = box(html, 'mp:e');
    assert.ok(inBox.includes('*plain*') && !/<i>plain<\/i>|<em>plain<\/em>/.test(inBox), `the box reads no Markdown, as the document does not: ${inBox}`);
    const off = render('<minipage #mp:f | A *plain* word.>\n\nWords after.\n').html;
    assert.ok(/<i>plain<\/i>/.test(box(off, 'mp:f')), 'a document with Markdown on reads it in the box too');
    console.log("PASS: minipage settings — the box is read in the document's strict mode (#1085)");
  }

  // ── 5. A setting of the whole document on the tag is said and not used; a wrong word is said ──
  {
    const { html, said } = render('<minipage #mp:g theme=tufte strict-mode=sigil number-depth=deep | A *plain* word.>\n\nWords after.\n');
    const words = said.filter((s) => s.includes('<minipage')).sort();
    assert.deepEqual(words, [
      'minipage:box-setting `<minipage number-depth=deep>`: `number-depth` takes an integer ≥ 0, not `deep`, so this setting of the box is not used',
      'minipage:box-setting `<minipage strict-mode=sigil>`: `strict-mode` holds for the whole document, and is set in its `<config>`. This one is not used.',
      'minipage:box-setting `<minipage theme=tufte>`: `theme` holds for the whole document, and is set in its `<config>`. This one is not used.',
    ], `each is said once at the box: ${JSON.stringify(said)}`);
    assert.ok(/<i>plain<\/i>/.test(box(html, 'mp:g')), 'strict-mode on the tag is not used: the box reads Markdown, as the document does');
    assert.ok(!said.some((s) => /received unknown kwarg/.test(s)), 'no setting of a document is said as unknown on a minipage');
    console.log('PASS: minipage settings — a setting of the whole document on the tag, and a wrong word, are said and not used');
  }

  // ── 6. The run's settings win over the box's; a website's reach the box through its page ──
  {
    const doc = '<minipage #mp:h +number-figures |\n<fig #fig:in src="b.png" | Inside.>\n>\n\nWords after.\n';
    const { html } = render(doc, { settings: { 'number-figures': false } });
    assert.equal(figureLabel(html, 'mp-h-fig:in'), null, "the run's setting wins over the box's, as over every file");
    // A figure's own flag in the box comes after the run's setting too (master-document.md, "One order, the command
    // line first"; reply 39-126).
    const own = render('<minipage #mp:j +number-figures |\n<fig #fig:own src="b.png" +numbered | Inside.>\n>\n\nWords after.\n', { settings: { 'number-figures': false } });
    assert.equal(figureLabel(own.html, 'mp-j-fig:own'), null, "the run's setting wins over a figure's own +numbered in the box");
    assert.ok(figureLabel(render('<minipage #mp:k -number-figures |\n<fig #fig:own src="b.png" +numbered | Inside.>\n>\n\nWords after.\n').html, 'mp-k-fig:own'),
      "with no run setting, a figure's own +numbered wins over the box's");
    const site = render('<minipage #mp:i |\n<# A heading #>\n\nWords.\n>\n\nWords after.\n', {}, { [ENSCRIBE_SITE_SETTINGS]: new Map([['number-sections', true]]) });
    assert.deepEqual(sectionNumbers(box(site.html, 'mp:i')), ['1'], "on a website's page, the website's setting reaches the box");
    console.log("PASS: minipage settings — the run's settings win over the box's; a website's reach the box");
  }
}

if (import.meta.url === `file://${process.argv[1]}`) run();
