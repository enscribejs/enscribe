// test/id-scoping.test.js — #267: scope-qualified ids inside sealed minipages.
//
// A <minipage> is a sealed sub-run with its OWN private registry, so auto ids
// (note-N / noteref-N) and author colon-ids restart per box. Two minipages — or the
// same example repeated down an assembled book — therefore collide on id="note-1" /
// id="fig:x" in the rendered document (invalid HTML; an in-page anchor resolves to the
// wrong target, first-match-wins). The sub-run scope-qualifies every id emitted inside a
// box with the box's unique slug (minipageScopeSlug + qualifyScopeIds), on the RESOLVED
// MDAST at the sub-run tail — before the body is converted to hast. These regressions
// assert the emitted ids stay UNIQUE and the box's references stay matched, while the
// one-way seal (outbound cross-references to document labels) is preserved.

import assert from 'node:assert/strict';
import { buildEnscribePipeline } from '../src/interpreter/index.js';
import { qualifyScopeIds, minipageScopeSlug } from '../src/interpreter/lib/minipage.js';

const render = (s) => String(buildEnscribePipeline({}).processSync(s));
// Real `id=` attributes only — the leading \s excludes data-*-id substrings (e.g. data-note-id).
const idsOf = (h) => [...h.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);

function assertNoDuplicateIds(html, label) {
  const seen = new Set();
  const dup = [];
  for (const id of idsOf(html)) { if (seen.has(id)) dup.push(id); else seen.add(id); }
  assert.deepEqual(dup, [], `${label}: duplicate id(s): ${dup.join(', ')}`);
}

export function run() {
  // 1) THE #267 regression: a DOCUMENT footnote and a MINIPAGE footnote both want
  //    "note-1"; the box's is scope-qualified so they don't collide.
  {
    const html = render('Doc<note | A document footnote.>.\n\n<minipage #mp:demo |\nBox<note | A box footnote.>.\n>');
    assertNoDuplicateIds(html, 'doc-footnote + minipage-footnote');
    assert.ok(html.includes('id="note-1"'), 'the document footnote keeps its bare id');
    assert.ok(html.includes('id="mp-demo-note-1"'), 'the box footnote is scope-qualified by the box slug');
    assert.ok(html.includes('id="mp-demo-noteref-1"') && html.includes('href="#mp-demo-note-1"'),
      'the box note marker↔list links are qualified in lockstep');
  }

  // 2) A two-section article with a note in each — global note numbering keeps the ids
  //    unique (note-1, note-2); a guard against a future per-section reset of the id.
  {
    const html = render('<# Intro #>\nA<note | First.>.\n\n<# Methods #>\nB<note | Second.>.');
    assertNoDuplicateIds(html, 'two-section article, a note in each');
  }

  // 3) The assembled-book pattern: the SAME minipage example repeated. Each box restarts
  //    its private note + colon-id counters, so both want note-1 / fig:ex — qualification
  //    keeps them distinct.
  {
    const box = (n) => `<minipage #mp:${n} |\n<fig #fig:ex src=x.png | A figure.>\nNote<note | n.>.\n>`;
    const html = render(box('a') + '\n\n' + box('b'));
    assertNoDuplicateIds(html, 'two identical minipage examples');
  }

  // 4) The one-way seal is preserved: an in-box <xref> to a box-local id resolves
  //    (qualified in lockstep with the id); an OUTBOUND <xref> to a document label is left
  //    as the document anchor, NOT qualified.
  {
    const html = render('<section #sec:m | Methods>\nBody.\n\n<minipage #mp:r |\n<fig #fig:y src=x.png | Local.>\nSee <xref @fig:y> and <xref @sec:m>.\n>');
    assertNoDuplicateIds(html, 'minipage in-box + outbound refs');
    assert.ok(html.includes('href="#mp-r-fig:y"'), 'in-box cross-reference is qualified to the box-local id');
    assert.ok(html.includes('href="#sec:m"'), 'outbound cross-reference keeps the document anchor (seal preserved)');
  }

  // 5) Bare (id-less) minipages still get unique scope slugs (source-position fallback).
  {
    const html = render('<minipage |\n<note | a.>\n>\n\n<minipage |\n<note | b.>\n>');
    assertNoDuplicateIds(html, 'two bare minipages');
  }

  // 6) Unit: qualifyScopeIds acts on the RESOLVED MDAST. A colon-id'd element is qualified on
  //    node.id (so a <table>/<csv> handler later bakes the qualified id straight into its raw
  //    HTML — no regex over the serialized string); an in-box reference (here a __xref-marker's
  //    kwargs.targetId) is rewritten in lockstep; and a node's STRING content (an <svg> body,
  //    opaque DSL) is NOT descended, so an SVG-internal id is left intact — the documented
  //    boundary (SVG marker/clip ids are referenced by url(#id) we don't track).
  {
    const body = [
      { type: 'enscribeTag', tagname: 'table', id: 'tbl:x', kwargs: {}, content: '' },
      { type: 'enscribeTag', tagname: '__xref-marker', kwargs: { targetId: 'tbl:x', text: 'Table 1' } },
      { type: 'enscribeTag', tagname: 'svg', id: 'fig:s', content: '<marker id="arrow"></marker>' },
    ];
    qualifyScopeIds(body, 'box');
    assert.equal(body[0].id, 'box-tbl:x', "a colon-id'd element is scope-qualified on node.id");
    assert.equal(body[1].kwargs.targetId, 'box-tbl:x', 'an in-box cross-reference (kwargs.targetId) is rewritten in lockstep');
    assert.equal(body[2].id, 'box-fig:s', "the <svg> wrapper's own id is qualified");
    assert.ok(body[2].content.includes('id="arrow"'), 'an <svg>-internal id (in string content) is left intact (documented boundary)');
  }

  // 7) Nesting composes: an inner box's ids pick up BOTH the inner and the outer prefix, so the
  //    same nested example repeated down an assembled book stays unique. The inner box's own id
  //    also gets the outer prefix (two outer boxes each holding an <minipage #mp:i> won't collide).
  {
    const html = render('<minipage #mp:o |\nOuter<note | o.>.\n\n<minipage #mp:i |\n<fig #fig:z src=x.png | inner.>\nInner<note | i.>.\nSee <xref @fig:z>.\n>\n>');
    assertNoDuplicateIds(html, 'nested minipages');
    assert.ok(html.includes('id="mp-o-mp-i-note-1"'), 'an inner-box id is double-prefixed (outer-inner)');
    assert.ok(html.includes('id="mp-o-mp:i"'), "the inner box's own id gets the outer prefix");
    assert.ok(html.includes('href="#mp-o-mp-i-fig:z"'), 'an inner in-box cross-reference is qualified in lockstep with the double prefix');
  }

  // 8) End-to-end raw-HTML path: a colon-id'd data table inside a box emits its id INSIDE the
  //    <table>/<csv> raw-HTML escape hatch. Qualifying node.id before conversion (case 6) lands
  //    the box-unique id in that raw string, and an in-box <xref> to it resolves to the same id.
  {
    const html = render('<minipage #mp:t |\n<table #tab:x csv | a,b\n1,2>\nSee <xref @tab:x>.\n>');
    assertNoDuplicateIds(html, 'colon-id table inside a box');
    assert.ok(/\sid="mp-t-tab:x"/.test(html), "the raw-HTML table id is scope-qualified");
    assert.ok(html.includes('href="#mp-t-tab:x"'), 'an in-box cross-reference into the raw table id is rewritten in lockstep');
  }

  // 9) #1053: the slug keeps the letters and digits of every script in the box's id (minipage.md, "DOM id
  //    namespace"). Two boxes whose ids differ only in letters outside a to z get two prefixes, so their notes and
  //    their labels do not share an id, and each box's reference leads into its own box.
  {
    const twoBoxes = (a, b, body) => `<minipage #mp:${a} |\n${body('one')}\n>\n\n<minipage #mp:${b} |\n${body('two')}\n>`;
    const noted = (w) => `Box ${w}.<note | The note of box ${w}.>`;
    for (const [a, b, what] of [
      ['начало', 'конец', 'Cyrillic ids'],
      ['čaj', 'ćaj', 'Latin ids that differ only in an accent'],
      ['कि', 'की', 'Devanagari ids that differ only in a vowel sign'],
    ]) {
      const html = render(twoBoxes(a, b, noted));
      assertNoDuplicateIds(html, `two boxes with ${what}`);
      for (const id of [a, b]) {
        assert.ok(html.includes(`id="mp-${id}-note-1"`), `${what}: the note of #mp:${id} has the id mp-${id}-note-1`);
        assert.ok(html.includes(`href="#mp-${id}-note-1"`), `${what}: the note mark of #mp:${id} leads to its own note`);
      }
    }
    // The same table label in two boxes, as a sealed box allows: each reference leads to its own box's table.
    const tabled = (w) => `<table #tbl:итог md caption="Totals of box ${w}">\n| a | b |\n|---|---|\n| 1 | 2 |\n</table>\n\nSee <xref @tbl:итог>.`;
    const html = render(twoBoxes('ящик', 'коробка', tabled));
    assertNoDuplicateIds(html, 'the same table label in two boxes with Cyrillic ids');
    for (const id of ['ящик', 'коробка']) {
      assert.ok(html.includes(`id="mp-${id}-tbl:итог"`), `the table of #mp:${id} has the id mp-${id}-tbl:итог`);
      assert.ok(html.includes(`href="#mp-${id}-tbl:итог"`), `the reference in #mp:${id} leads to its own table`);
    }
  }

  // 10) What the slug keeps, unit by unit, and what it must not change: an id in a to z keeps its case (two boxes
  //     that differ only in case stay two), a run of anything but a letter or a digit is one hyphen, a vowel sign or
  //     an accent written as its own mark stays with its letter, and a bare box keeps its position.
  {
    assert.equal(minipageScopeSlug({ id: 'mp:начало' }), 'mp-начало', 'Cyrillic letters are kept');
    assert.equal(minipageScopeSlug({ id: 'mp:Alpha' }), 'mp-Alpha', 'an id keeps its case');
    assert.equal(minipageScopeSlug({ id: 'mp:alpha' }), 'mp-alpha', 'an id keeps its case (lower)');
    assert.equal(minipageScopeSlug({ id: 'mp:a_b..c2' }), 'mp-a-b-c2', 'a run of signs is one hyphen; digits are kept');
    assert.equal(minipageScopeSlug({ id: 'mp:e\u0301te\u0301' }), 'mp-e\u0301te\u0301', 'an accent written as its own mark stays');
    assert.equal(minipageScopeSlug({ id: 'mp:٣' }), 'mp-٣', 'a digit of another script is kept');
    assert.equal(minipageScopeSlug({ position: { start: { line: 4, column: 1 } } }), 'mp-l4c1', 'a bare box keeps its position');
    const html = render('<minipage #mp:Box |\nUpper<note | u.>.\n>\n\n<minipage #mp:box |\nLower<note | l.>.\n>');
    assertNoDuplicateIds(html, 'two boxes whose ids differ only in case');
    assert.ok(html.includes('id="mp-Box-note-1"') && html.includes('id="mp-box-note-1"'), 'each keeps its own case');
  }

  // 11) No two boxes share a slug (reply 126): two ids that still fold to one slug, because they differ only in what is not
  //     a letter, a mark or a digit, get two; the later box gets `-2`, by the rule of a heading's address (uniqueId). Each
  //     box's note mark still leads to its own note.
  {
    const box = (id, w) => `<minipage #${id} |\nBox ${w}.<note | The note of box ${w}.>\n>`;
    for (const [a, b, slug] of [['mp:x', 'mp-x', 'mp-x'], ['mp:x', 'mp:x!', 'mp-x'], ['mp:🙂', 'mp:🙃', 'mp']]) {
      const html = render(`${box(a, 'one')}\n\n${box(b, 'two')}`);
      assertNoDuplicateIds(html, `two boxes #${a} and #${b}`);
      assert.ok(html.includes(`id="${slug}-note-1"`) && html.includes(`id="${slug}-2-note-1"`), `#${a} and #${b}: ${slug} for the first box, ${slug}-2 for the later one`);
      assert.ok(html.includes(`href="#${slug}-2-note-1"`) && html.includes(`href="#${slug}-note-1"`), `#${a} and #${b}: each note mark leads to its own box's note`);
    }
    // A third box whose own id is the second one's slug is told apart from it too.
    const three = render(`${box('mp:x', 'one')}\n\n${box('mp-x', 'two')}\n\n${box('mp:x-2', 'three')}`);
    assertNoDuplicateIds(three, 'three boxes #mp:x, #mp-x and #mp:x-2');
    assert.ok(three.includes('id="mp-x-2-2-note-1"'), 'the third box, whose slug was taken, gets -2 on its own: mp-x-2-2');
  }

  console.log('PASS: id-scoping — minipage member ids are scope-qualified; ids stay unique and box references resolve (#267, #1053, reply 126)');
}
