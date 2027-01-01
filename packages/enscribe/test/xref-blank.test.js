// #843 — a reference with no words of its own, to a target that has a label but no title and no number, is a blank
// link (xref.md, "Labeled element that is not numbered"; Ariel, 2026-12-25: "A simple rule would be that the object
// doesn't have a name, but can have a link." and "If an author gives no words, then there is a blank space with an
// underline showing its a link.").
//
// The words are made in one place, `computeXrefText` (xref-resolution.js). These tests render whole documents through
// the real pipeline:
//   1. every kind a reference can point at with its number turned off, by `-numbered` or by the document's setting:
//      the link holds a blank, six no-break spaces the page underlines, and its spoken name is the kind's word;
//   2. the document's word for a kind names it, and a prefix with no word is named by the id;
//   3. a target with no number that has a name: what it is called, an exhibit's title, a statement's name (#1123);
//   4. what does not change: a heading's title, the author's own words, a numbered target;
//   5. no warning, and the space written after the reference stays;
//   6. the stylesheet draws the blank: a line under it, in the link's colour, for every theme;
//   7. a name that holds a reference is said whole: its words are read where the reference uses them, once the references
//      in the name are resolved (#1138), on the page and in what other pages read (the harvest).
// Every input here was written for this test.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { VFile } from 'vfile';
import { buildEnscribePipeline, harvestXrefRegistry } from '../src/interpreter/index.js';

const PICTURE = 'data:image/png;base64,iVBORw0KGgo=';
const render = (body) => {
  const file = buildEnscribePipeline({ embedResources: false }).processSync(`<meta type=article>\n<title | A>\n</meta>\n\n${body}\n`);
  return { html: String(file), messages: file.messages };
};
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The link to `id` the page writes, whole. */
const linkTo = (html, id) => (html.match(new RegExp(`<a href="#${escapeRe(id)}"[^>]*>[\\s\\S]*?</a>`)) ?? [null])[0];
/** The blank link the page writes: its six no-break spaces, however the page spells them, underlined by its class. */
const blankLink = (id, name) => new RegExp(`^<a href="#${escapeRe(id)}" class="xref xref-blank" aria-label="${escapeRe(name)}">(?:\u00a0|&#xA0;|&nbsp;|&#160;){6}</a>$`);

const failures = [];
function check(name, fn) {
  try { fn(); console.log(`  ${name}`); } catch (e) { failures.push(name); console.log(`  FAILED: ${name}\n    ${e.message.split('\n')[0]}`); }
}

export function run() {
  // 1. Every kind, its number turned off.
  const KINDS = [
    ['a figure written -numbered', `<fig #fig:off src="${PICTURE}" -numbered | A cup on a table.>`, 'fig:off', 'figure'],
    ['a table written -numbered', '<table #tab:off -numbered caption="Counts by river.">\n| a | b |\n|---|---|\n| 1 | 2 |\n</table>', 'tab:off', 'table'],
    ['a formula written -numbered', '<display-math #eqn:off -numbered>E = mc^2</display-math>', 'eqn:off', 'equation'],
    ['a statement written -numbered', '<theorem #thm:off -numbered | Every river reaches the sea.>', 'thm:off', 'theorem'],
    ['a box written -numbered', '<aside #box:off -numbered>\nWords in the box.\n</aside>', 'box:off', 'box'],
    ['a code listing', '<code-block #code:off js>\nlet x = 1;\n</code-block>', 'code:off', 'listing'],
    ['a figure in a document that turns the figures\' numbers off', `<config number-figures=false />\n\n<fig #fig:plain src="${PICTURE}" | A heron.>`, 'fig:plain', 'figure'],
  ];
  for (const [label, target, id, word] of KINDS) {
    check(`#843: ${label}: a reference with no words is a blank link, named "${word}"`, () => {
      const { html } = render(`${target}\n\nSee <xref @${id}>.`);
      assert.match(linkTo(html, id) ?? '', blankLink(id, word));
    });
  }

  // 2. The spoken name: the document's word for the kind; an id where the prefix has none.
  check('#843: the document\'s word for a kind is the blank link\'s spoken name', () => {
    const { html } = render('<config xref-prefix-eqn="Eq." />\n\n<display-math #eqn:off -numbered>E = mc^2</display-math>\n\nSee <xref @eqn:off>.');
    assert.match(linkTo(html, 'eqn:off') ?? '', blankLink('eqn:off', 'Eq.'));
  });
  check('#843: a target whose prefix has no word is named by its id', () => {
    const { html } = render(`<fig #pic:cup src="${PICTURE}" -numbered | A cup.>\n\nSee <xref @pic:cup>.`);
    assert.match(linkTo(html, 'pic:cup') ?? '', blankLink('pic:cup', 'pic:cup'));
  });
  check('#843: the space written after a blank reference stays', () => {
    const { html } = render(`<fig #fig:off src="${PICTURE}" -numbered | A cup.>\n\nSee <xref @fig:off> for the rule.`);
    assert.match(html, /See <a [^>]*xref-blank[^>]*>[^<]*<\/a> for the rule\./);
  });

  // 3. A target with no number that has a name shows what it is called (#1123; Ariel, 31 December 2026, question 3:
  //    "Should a tag with no words always show what its target is called, where the target has a name?" "Yes"): an
  //    exhibit's title, a statement's name. A caption is no name.
  const NAMED = [
    ['a figure with a title', `<fig #fig:cup src="${PICTURE}" title="The cup" -numbered | A cup of tea.>`, 'fig:cup', 'The cup'],
    ['a box with a title', '<aside #box:note -numbered title="A side note">\nWords in the box.\n</aside>', 'box:note', 'A side note'],
    ['a table with a title', '<table #tab:rivers -numbered title="Rivers" caption="Counts by river.">\n| a | b |\n|---|---|\n| 1 | 2 |\n</table>', 'tab:rivers', 'Rivers'],
    ['a statement with a name', '<remark #rem:unique -numbered name="Uniqueness" | There is one such river.>', 'rem:unique', 'Uniqueness'],
  ];
  for (const [label, target, id, words] of NAMED) {
    check(`#1123: ${label}: a reference with no words says what it is called, "${words}"`, () => {
      const { html } = render(`${target}\n\nSee <xref @${id}>.`);
      assert.equal(linkTo(html, id), `<a href="#${id}" class="xref">${words}</a>`);
    });
  }
  check('#1123: a numbered target with a title keeps its word and number', () => {
    const { html } = render(`<fig #fig:on src="${PICTURE}" title="The cup" | A cup.>\n\nSee <xref @fig:on>.`);
    assert.equal(linkTo(html, 'fig:on'), '<a href="#fig:on" class="xref">figure 1</a>');
  });

  // 4. What does not change.
  check('#843: a heading with no number keeps its title', () => {
    const { html } = render('<section #sec:methods | Methods>\n\nWords.\n\n<section | Results>\n\nSee <xref @sec:methods>.');
    assert.equal(linkTo(html, 'sec:methods'), '<a href="#sec:methods" class="xref">Methods</a>');
  });
  check('#843: the author\'s own words are the link\'s words', () => {
    const { html } = render(`<fig #fig:off src="${PICTURE}" -numbered | A cup.>\n\nSee <xref @fig:off | the cup>.`);
    assert.equal(linkTo(html, 'fig:off'), '<a href="#fig:off" class="xref">the cup</a>');
  });
  check('#843: a numbered target keeps its word and number', () => {
    const { html } = render(`<fig #fig:on src="${PICTURE}" | A cup.>\n\nSee <xref @fig:on>.`);
    assert.equal(linkTo(html, 'fig:on'), '<a href="#fig:on" class="xref">figure 1</a>');
  });

  // 5. No warning (#958 lists it).
  check('#843: the run says nothing about a blank reference', () => {
    const { messages } = render(`<fig #fig:off src="${PICTURE}" -numbered | A cup.>\n\nSee <xref @fig:off>.`);
    assert.deepEqual(messages.filter((m) => /xref/.test(`${m.source}:${m.ruleId}`)).map((m) => m.reason), []);
  });

  // 6. The stylesheet draws the blank, with no value of a theme.
  check('#843: the stylesheet draws a line under the blank\'s spaces', () => {
    const css = readFileSync(new URL('../src/interpreter/assets/default.css', import.meta.url), 'utf8');
    const rule = (css.match(/a\.xref-blank\s*\{[^}]*\}/) ?? [''])[0];
    assert.ok(/text-decoration:\s*underline/.test(rule), `a rule for a.xref-blank: ${rule}`);
    assert.ok(!/var\(--/.test(rule), 'it uses no value of a theme');
  });

  // 7. A name that holds a reference is said whole (#1138): the reference reads the name's words once the references in it
  //    are resolved, wherever it stands, before the target or after it.
  const FIGURE = `<fig #fig:a src="${PICTURE}" | A dot.>`;
  check('#1138: a reference after a heading whose title holds a reference says the title whole', () => {
    const { html } = render(`${FIGURE}\n\n<section #sec:b | After <xref @fig:a>>\n\nSee <xref @sec:b>.`);
    assert.equal(linkTo(html, 'sec:b'), '<a href="#sec:b" class="xref">After figure 1</a>');
  });
  check('#1138: a reference before that heading says it whole too', () => {
    const { html } = render(`See <xref @sec:b>.\n\n${FIGURE}\n\n<section #sec:b | After <xref @fig:a>>\n\nWords.`);
    assert.equal(linkTo(html, 'sec:b'), '<a href="#sec:b" class="xref">After figure 1</a>');
  });
  check('#1138: an exhibit\'s title that holds a reference is said whole', () => {
    const { html } = render(`${FIGURE}\n\n<aside #box:b -numbered title="After <xref @fig:a>">\nWords in the box.\n</aside>\n\nSee <xref @box:b>.`);
    assert.equal(linkTo(html, 'box:b'), '<a href="#box:b" class="xref">After figure 1</a>');
  });
  check('#1138: a title that refers to a heading whose own title holds a reference is said whole', () => {
    const { html } = render(`See <xref @sec:c>.\n\n${FIGURE}\n\n<section #sec:b | After <xref @fig:a>>\n\nWords.\n\n<section #sec:c | On <xref @sec:b>>\n\nWords.`);
    assert.equal(linkTo(html, 'sec:c'), '<a href="#sec:c" class="xref">On After figure 1</a>');
  });
  check('#1138: a title that refers to its own heading ends: the reference in it says the title without itself', () => {
    const { html } = render('<section #sec:self | About <xref @sec:self>>\n\nSee <xref @sec:self>.');
    assert.match(html, /<h2>About <a href="#sec:self" class="xref">About<\/a><\/h2>/);
    assert.match(html, /See <a href="#sec:self" class="xref">About About<\/a>\./, 'the reference outside says what the heading shows');
  });
  check('#1138: a title that holds a citation is said whole', () => {
    const library = '<data>\n<library bibtex |\n@book{reed2015, author={Reed, Ola}, title={Maps of Moor}, publisher={Fen Press}, year={2015}}\n>\n</data>';
    const { html } = render(`See <xref @sec:maps>.\n\n<section #sec:maps | Maps after <cite @reed2015>>\n\nWords.\n\n${library}`);
    assert.equal(linkTo(html, 'sec:maps'), '<a href="#sec:maps" class="xref">Maps after (Reed, 2015)</a>');
  });
  check('#1138: what other pages read of a target (the harvest, after the run) is its name said whole', () => {
    const proc = buildEnscribePipeline({ embedResources: false });
    const file = new VFile({ path: 'r.emd', value: `<meta type=article title=A />\n\n${FIGURE}\n\n<section #sec:b | After <xref @fig:a>>\n\nWords.\n` });
    const numbered = proc.runSync(proc.parse(file), file);
    assert.equal(harvestXrefRegistry(numbered, file).get('sec:b')?.title, 'After figure 1');
  });

  assert.equal(failures.length, 0, `xref-blank: ${failures.length} case(s) failed`);
  console.log('PASS: xref-blank — a reference with no words to a target with no title and no number is a blank link, named by its kind (#843)');
}
