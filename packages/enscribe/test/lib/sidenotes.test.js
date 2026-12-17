// #33 (part 1) — sidenote render mode (numbered notes in the margin).
//
// A display-only HTML projection: notePosition='margin' (or <config
// note-position=margin>) copies each numbered note's content into a margin
// <span> beside its marker. Markers, numbering, the note tree, and JATS are
// unchanged; the bottom <note-list> stays as the below-breakpoint fallback.

import assert from 'node:assert';
import { JSDOM } from 'jsdom';
import { noteListItemHandler } from '../../src/interpreter/handlers/notes.js';
import { buildEnscribePipeline } from '../../src/interpreter/index.js';

const SRC =
  '# Doc\n\nFirst point <note | a footnote about the first point>. ' +
  'Second <note | another note here>.';

const html = (opts) => String(buildEnscribePipeline(opts).processSync(SRC));
const treeJson = (opts) => {
  const p = buildEnscribePipeline(opts);
  return JSON.stringify(p.runSync(p.parse(SRC)));
};
// Extract just the inline note markers, to compare numbering between modes.
const markersOf = (h) =>
  (h.match(/<sup id="noteref-\d+" data-note-id="[^"]+"><a href="#[^"]+">\d+<\/a><\/sup>/g) || []).join('|');

export async function run() {
  const bottom = html({});
  const margin = html({ notePosition: 'margin' });

  // #816: place the markers inside the real rendered paragraphs, without
  // turning the margin copy into blocks, and keep the inline-only fallback.
  const layoutSource = [
    '# Footnotes', '',
    'One<note | Short *note*> here. Two<note',
    '| Long first paragraph with *emphasis*.', '',
    'Second paragraph with [a link](https://example.org/).',
    '> here.', '',
    '| Item |',
    '| --- |',
    '| Cell<note>Table note</note> |',
  ].join('\n');
  const parsed = new JSDOM(String(buildEnscribePipeline({
    notePosition: 'margin',
  }).processSync(layoutSource))).window.document;
  const [single, multi, cell] = parsed.querySelectorAll('note-list > ol > li');
  assert.deepStrictEqual([...single.children].map((e) => e.tagName), ['P']);
  assert.equal(single.querySelector('p > sup:first-child').textContent, '1');
  assert.equal(single.querySelector('p > a.note-backref:last-child').getAttribute('href'), '#noteref-1');
  assert.equal(single.querySelector('i').textContent, 'note');
  assert.deepStrictEqual([...multi.children].map((e) => e.tagName), ['P', 'P']);
  assert.equal(multi.querySelector('p:first-child > sup:first-child').textContent, '2');
  assert.equal(multi.querySelector('p:last-child > a.note-backref:last-child').getAttribute('href'), '#noteref-2');
  assert.deepStrictEqual([...cell.children].map((e) => e.tagName), ['P']);
  assert.match(cell.textContent, /Table note/);
  const [singleCopy, multiCopy] = parsed.querySelectorAll('sidenote');
  assert.equal(singleCopy.querySelector('sup').textContent, '1');
  assert.equal(multiCopy.querySelector('sup').textContent, '2');
  assert.equal(multiCopy.querySelectorAll('br').length, 2);
  assert.equal(multiCopy.querySelector('a').getAttribute('href'), 'https://example.org/');
  assert.equal(parsed.querySelector('sidenote p, sidenote .note-backref, sidenote .note-number'), null);
  const inline = { type: 'text', value: 'Inline cell content' };
  const inlineItem = noteListItemHandler({ one: () => inline }, {
    id: 'note-cell',
    kwargs: { number: 4, refId: 'noteref-cell' },
    content: [inline],
  });
  assert.deepStrictEqual(inlineItem.children.map((child) => child.tagName ?? child.value),
    ['sup', ' ', 'Inline cell content', ' ', 'a']);
  console.log('PASS: note list paragraphs, inline-only fallback, and phrasing-only margin copy');

  // ── default (bottom) mode: no sidenote spans, no margin layout ──────────────
  assert.ok(!bottom.includes('<sidenote>'), 'default mode emits no sidenote spans');
  assert.ok(!bottom.includes('enscribe-layout--margin'), 'default mode emits no margin layout');
  console.log('PASS: default (bottom) note rendering is unchanged');

  // ── margin mode: content projected to the margin, marker + numbering intact ──
  assert.ok(margin.includes('class="enscribe-layout enscribe-layout--margin"'), 'margin mode marks the (shared) margin layout wrapper');
  assert.ok(margin.includes('.enscribe-layout--margin sidenote'), 'margin mode injects the scoped sidenote CSS');
  assert.ok(margin.includes('<sup id="noteref-1" data-note-id="note-1">'), 'inline marker 1 kept');
  assert.ok(margin.includes('<sup id="noteref-2" data-note-id="note-2">'), 'inline marker 2 kept');
  // The margin copy is PHRASING content (the parser-safety fix): the clone lives inside
  // the host <p>, so its copied <p> is unwrapped to inline children — a real HTML parser
  // force-closes a paragraph on a nested <p>, ejecting the note body into the main flow
  // (the margin-note regression). The number now runs into the text on one Tufte line.
  assert.ok(
    /<sidenote><sup>1<\/sup>\s*a footnote about the first point/.test(margin),
    'sidenote 1 carries its number + content into the margin (phrasing, no nested <p>)',
  );
  assert.ok(
    /<sidenote><sup>2<\/sup>\s*another note here/.test(margin),
    'sidenote 2 carries its number + content into the margin (phrasing, no nested <p>)',
  );
  assert.ok(
    !((margin.match(/<sidenote>[^]*?<\/sidenote>/g) ?? []).some((s) => /<p[\s>]/.test(s))),
    'no <p> inside any sidenote clone (a real parser would eject it from the host paragraph)',
  );
  console.log('PASS: margin mode projects note content into the margin, numbering intact');

  // ── mobile fallback: the bottom note-list is still present ──────────────────
  assert.ok(margin.includes('<note-list'), 'margin mode keeps the bottom note-list');
  assert.ok(
    margin.includes('id="note-1"') && margin.includes('class="note-backref"'),
    'the bottom note-list is intact (the below-breakpoint fallback)',
  );
  console.log('PASS: margin mode keeps the bottom note-list for the mobile fallback');

  // ── markers + numbering byte-identical between modes ─────────────────────────
  assert.strictEqual(markersOf(margin), markersOf(bottom), 'note markers + numbering identical between modes');
  console.log('PASS: note markers + numbering identical to the default rendering');

  // ── display-only: the mdast tree (→ JATS + numbering) is byte-identical ──────
  assert.strictEqual(
    treeJson({ notePosition: 'margin' }),
    treeJson({}),
    'note position never changes the mdast tree (so JATS export is identical)',
  );
  console.log('PASS: margin mode is display-only — mdast tree identical (JATS unchanged)');

  // ── the mode is also selectable via <config note-position=margin> ───────────
  const viaConfig = String(
    buildEnscribePipeline({}).processSync('<config note-position=margin />\n\n' + SRC),
  );
  assert.ok(viaConfig.includes('<sidenote>'), '<config note-position=margin> selects margin mode');
  // …and the explicit option wins over config.
  const optionWins = String(
    buildEnscribePipeline({ notePosition: 'bottom' }).processSync('<config note-position=margin />\n\n' + SRC),
  );
  assert.ok(!optionWins.includes('<sidenote>'), 'the notePosition option overrides the <config> setting');
  console.log('PASS: <config note-position=margin> selects the mode; the option overrides it');
}
