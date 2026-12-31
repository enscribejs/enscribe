// #292 — nested <nav-group> pairs in order.
//
// A <nav-group> nested inside another <nav-group> must BALANCE: the inner </nav-group> binds to
// the inner open, not the outer, so the inner group + every page inside it survive in the nav
// model. Before #292 the first </nav-group> closed the OUTER group and the inner group (with
// its pages) was orphaned into a tag-error and dropped — so the two-level nav path
// spec-internal-links.md specifies (`references/eHTML/export/`) was not expressible.
//
// #292 counted same-name openers for <list> and <nav-group> only. Since #895 every long form over lines
// is a container of lines that pairs its closing line in order (shorthand-syntax.md, "A long form whose
// closer starts a later line"; src/parser/long-form-container.js), every tag alike, with no count.

import assert from 'node:assert/strict';
import { VFile } from 'vfile';
import { buildEnscribePipeline } from '../src/interpreter/index.js';
import { ENSCRIBE_NAV_MODEL } from '../src/core/file-data-keys.js';

const META = '<meta type=website>\n</meta>\n';
function navEntries(navBody) {
  const proc = buildEnscribePipeline({});
  const file = new VFile({ path: 'site.emd', value: META + navBody });
  proc.runSync(proc.parse(META + navBody), file);
  return file.data[ENSCRIBE_NAV_MODEL].entries;
}
const render = (s) => String(buildEnscribePipeline({}).processSync(s));

export function run() {
  // ── #292: the spec's two-level path — group inside group (CONSECUTIVE openers, no item between) ──
  {
    const [refs] = navEntries(
      '<nav>\n<nav-group title="References">\n<nav-group title="eHTML">\n' +
      '<item src="export" | Export>\n</nav-group>\n</nav-group>\n</nav>',
    );
    assert.equal(refs.kind, 'group');
    assert.equal(refs.title, 'References');
    assert.equal(refs.children.length, 1, 'References nests the eHTML group (was dropped pre-#292)');
    const [layer1] = refs.children;
    assert.equal(layer1.kind, 'group');
    assert.equal(layer1.title, 'eHTML', 'the inner group survives — group-in-group with no item between');
    assert.deepEqual(layer1.children.map((c) => ({ t: c.title, s: c.slug })), [{ t: 'Export', s: 'export' }],
      'the deepest group keeps its page — the `references/eHTML/export/` path is now expressible');
    console.log('PASS: nested <nav-group> (group-in-group) pairs in order — references > eHTML > export (#292)');
  }

  // ── a nested group with an item BEFORE it, plus a sibling AFTER the nested groups ──
  {
    const entries = navEntries(
      '<nav>\n<item src="a" | A>\n<nav-group title="Outer">\n<item src="b" | B>\n' +
      '<nav-group title="Inner">\n<item src="c" | C>\n</nav-group>\n</nav-group>\n<item src="d" | D>\n</nav>',
    );
    assert.deepEqual(entries.map((e) => e.title), ['A', 'Outer', 'D'],
      'top level: A, Outer group, D — D after the nested groups is a sibling, not swallowed');
    const outer = entries[1];
    assert.deepEqual(outer.children.map((c) => c.title), ['B', 'Inner'], 'Outer nests item B AND the Inner group');
    assert.equal(outer.children[1].kind, 'group');
    assert.deepEqual(outer.children[1].children.map((c) => c.title), ['C'], 'Inner keeps page C');
    console.log('PASS: nested <nav-group> with an item before it + a sibling after — both survive');
  }

  // ── three-level nesting behaves sanely (all consecutive) ──
  {
    const [l1] = navEntries(
      '<nav>\n<nav-group title="L1">\n<nav-group title="L2">\n<nav-group title="L3">\n' +
      '<item src="deep" | Deep>\n</nav-group>\n</nav-group>\n</nav-group>\n</nav>',
    );
    const l2 = l1.children[0];
    const l3 = l2.children[0];
    assert.equal(l1.title, 'L1');
    assert.equal(l2.kind, 'group'); assert.equal(l2.title, 'L2');
    assert.equal(l3.kind, 'group'); assert.equal(l3.title, 'L3');
    assert.deepEqual(l3.children.map((c) => c.title), ['Deep'], 'the depth-3 group holds its page');
    console.log('PASS: three-level <nav-group> nests sanely (L1 > L2 > L3 > Deep)');
  }

  // ── every tag pairs in order: the inner closing line is the inner tag's ──
  {
    // The first </aside> closes the INNER aside; the outer has no closer of its own, so it runs to the end of the file
    // and is flagged as left open, holding TRAIL.
    const html = render('<aside>\nOUTER\n<aside>\nINNER\n</aside>\nTRAIL\n');
    assert.match(html, /long-form tag has no closing tag/, 'the outer aside, with no closer of its own, is flagged as left open');
    assert.match(html, /<p>INNER<\/p>[\s\S]*<\/aside>[\s\S]*<p>TRAIL<\/p>/, 'the inner aside closes at the first </aside>; TRAIL follows it');
    console.log('PASS: every tag pairs in order — the first </aside> is the inner aside\'s');
  }

  // ── a nested <list> (item between) balances ──
  {
    assert.equal((render('<list>\n<li> a\n<list>\n<li> b\n</list>\n<li> c\n</list>').match(/<ul>/g) || []).length, 2,
      'a nested <list> pairs in order → two <ul> (outer + inner)');
    console.log('PASS: a nested <list> pairs in order');
  }
}
