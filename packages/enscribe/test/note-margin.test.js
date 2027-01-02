// #333 — margin notes: `<note position=margin>` (the collapse of the former
// `<marginnote>` element). A margin note is one note type positioned in the margin:
// numbered and collected like any note, with its content ALSO projected into the
// margin column (a `<sidenote>` element) beside its marker — per-note,
// independent of the document note-position default. Numbering is independent of
// position. (JATS `<boxed-text content-type=marginnote>` round-trip: cli JATS suite.)

import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { VFile } from 'vfile';
import { buildEnscribePipeline } from '../src/interpreter/index.js';
import { isMarginBook } from '../src/master-document/render-chapter.js';

const DEFAULT_CSS = readFileSync(new URL('../src/interpreter/assets/default.css', import.meta.url), 'utf8');

const html = (src, opts = {}) => String(buildEnscribePipeline(opts).processSync(src));
const noteNums = (h) => (h.match(/<sup id="noteref-\d+"[^>]*><a[^>]*>(\d+)<\/a>/g) || []).length;

export async function run() {
  // ── A note that says its own place keeps it in a document whose notes go in the margin: a tag's own setting wins over
  //    its document's (master-document.md, §<config>; note.md, "Document-level note-position"; reply 39-114) ──
  {
    const doc = (note) => `<config note-position=margin />\n\nA claim.${note} More.`;
    const copies = (h) => (h.match(/<sidenote>/g) || []).length;
    assert.equal(copies(html(doc('<note | It follows the document.>'))), 1, 'a note with no position of its own follows the document: the margin');
    assert.equal(copies(html(doc('<note position=foot | A footnote.>'))), 0, 'position=foot keeps its place at the foot');
    assert.equal(copies(html(doc('<note position=end | An endnote.>'))), 0, 'position=end keeps its place at the end');
    assert.equal(copies(html(doc('<note placement=foot | A footnote.>'))), 0, 'so does placement=foot, a retired spelling read as position=foot');
    assert.equal(copies(html(doc('<note position=top | A note.>'))), 1, 'a word that names no place sets nothing: the note follows the document');
    assert.equal(copies(html(doc('<note position=margin | In the margin.>'))), 1, 'position=margin stands in the margin');
    const mixed = html(doc('<note position=foot | A footnote.> And.<note | A margin note.>'));
    assert.equal(copies(mixed), 1, 'in one document, the footnote keeps its place and the other note goes to the margin');
    assert.ok(mixed.includes('enscribe-layout--margin'), 'the page keeps its margin for the note that is there');
    assert.equal(copies(html('<config note-position=margin />\n\nA claim.<note position=foot | A footnote.>')), 0, 'a page whose only note keeps its place moves nothing to the margin');
    // A book's pages ask the same rule (isMarginBook): a book whose only note keeps its place has no margin for notes.
    const book = (note) => `<meta type=book>\n<title | A book>\n</meta>\n\n<config note-position=margin />\n\n<chapter | One>\n\nA claim.${note}\n`;
    const margin = (src) => { const proc = buildEnscribePipeline(); const file = new VFile({ value: src }); return isMarginBook(proc.runSync(proc.parse(src), file), file); };
    assert.equal(margin(book('<note | A note.>')), true, 'a book whose note follows the document has its margin');
    assert.equal(margin(book('<note position=foot | A footnote.>')), false, 'a book whose only note keeps its place at the foot has none');
    console.log('PASS: a note that says its own place keeps it where the document puts notes in the margin, on a page and in a book');
  }

  // ── The command line comes before a note's own place (master-document.md, "One order, the command line first"; reply
  //    39-126): `--note-position=margin` puts every note in the margin for that build, and `--note-position=bottom` none ──
  {
    const copies = (h) => (h.match(/<sidenote>/g) || []).length;
    const margin = { settings: { 'note-position': 'margin' } };
    const bottom = { settings: { 'note-position': 'bottom' } };
    assert.equal(copies(html('A claim.<note position=foot | A footnote.> More.', margin)), 1, 'position=foot goes to the margin under the run\'s margin');
    assert.equal(copies(html('A claim.<note position=end | An endnote.> More.', margin)), 1, 'so does position=end');
    assert.equal(copies(html('<config note-position=margin />\n\nA claim.<note position=foot | A footnote.> More.', margin)), 1,
      'and in a document whose own margin the note keeps its place from');
    const kept = html('A claim.<note position=margin | A margin note.> More.', bottom);
    assert.equal(copies(kept), 0, 'a note whose own place is the margin stays out of it under the run\'s bottom');
    assert.ok(!kept.includes('enscribe-layout--margin'), 'and the page has no margin for notes');
    assert.ok(kept.includes('A margin note.') && kept.includes('<note-list'), 'its words are in the list at the end');
    assert.equal(copies(html('<config note-position=margin />\n\nA claim.<note | A note.> More.', bottom)), 0, 'the run\'s bottom wins over the document\'s margin');
    // With no run setting, the order is the one before: the note's own over the document's (the test above), and a note
    // with no place follows the document.
    assert.equal(copies(html('A claim.<note position=foot | A footnote.> More.')), 0, 'with no run setting, position=foot stays at the foot');
    // A book's pages ask the one rule with the run's settings on the file.
    const book = (note) => `<meta type=book>\n<title | A book>\n</meta>\n\n<chapter | One>\n\nA claim.${note}\n`;
    const marginBook = (src, opts) => { const proc = buildEnscribePipeline(opts); const file = new VFile({ value: src }); return isMarginBook(proc.runSync(proc.parse(src), file), file); };
    assert.equal(marginBook(book('<note position=foot | A footnote.>'), margin), true, 'a book whose only note says foot has its margin under the run\'s margin');
    assert.equal(marginBook(book('<note position=margin | A margin note.>'), bottom), false, 'a book whose only note says margin has none under the run\'s bottom');
    console.log('PASS: the command line\'s note-position comes before a note\'s own place, on a page and in a book');
  }

  // ── renders like a note, projected into the margin; establishes the margin ──
  {
    const h = html('A claim.<note position=margin | A caveat in the margin.> More.');
    assert.ok(h.includes('<sidenote>'), 'a margin note projects its content into the margin (enscribe-sidenote)');
    assert.ok(/<sup id="noteref-\d+"/.test(h), 'a margin note carries a numbered marker (renders like a note)');
    assert.ok(h.includes('<note-list'), 'a margin note is also collected into the bottom note-list (the fallback)');
    assert.ok(h.includes('enscribe-layout--margin'), 'a per-note margin note establishes the margin layout (note-position default bottom)');
    assert.ok(h.includes('sidenote { display: none'), 'the margin CSS is injected');
    assert.ok(!h.includes('enscribe-marginnote'), 'no legacy <marginnote> aside is produced (the special case is gone)');
    console.log('PASS: #333 — <note position=margin> renders like a note, projected into the margin');
  }

  // ── #790: the space after a margin note's marker stays in the text ─────────
  {
    for (const [src, what] of [
      ['Three seasons.<note position=margin | A note.> Each count.', 'a margin note'],
      ['<config note-position=margin />\n\nThree seasons.<note | A note.> Each count.', 'note-position=margin'],
      ['Three seasons.<note position=margin | See *this note*.> Each count.', 'a margin note ending in emphasis'],
    ]) {
      const h = html(src);
      const copy = h.match(/<sidenote>[\s\S]{0,80}/)?.[0];
      assert.ok(/<\/sidenote>\s+Each count/.test(h), `${what}: the text after the copy keeps its space: ${copy}`);
      assert.ok(/(A note|<\/i>)\.<\/sidenote>/.test(h),
        `${what}: the copy ends with the note's words, not the space before the way back: ${copy}`);
    }
    console.log('PASS: #790 — the space after a margin note stays in the text, and the copy ends with the note\'s words');
  }

  // ── `side` is a legacy alias for `margin` ───────────────────────────────────
  {
    const h = html('A<note placement=side | s>.');
    assert.ok(h.includes('<sidenote>') && h.includes('sidenote-fallback'),
      'placement=side, a retired spelling, is read as position=margin');
    console.log('PASS: #333 — placement=side, a retired spelling, is read as margin');
  }

  // ── numbered and counted (numbering independent of position) ────────────────
  {
    const withMargin = html('A <note | one>. B <note position=margin | m>. C <note | two>.');
    assert.strictEqual(noteNums(withMargin), 3, 'a margin note is numbered like any note — three notes numbered 1, 2, 3');
    console.log('PASS: #333 — a margin note is numbered (numbering is independent of position)');
  }

  // ── margin note + foot note coexist ─────────────────────────────────────────
  {
    const h = html('A <note position=foot | f>. B <note position=margin | m>.');
    assert.ok(h.includes('<sidenote>'), 'the margin note is projected into the margin');
    assert.ok(h.includes('<note-list'), 'the foot note still collects into a note-list');
    console.log('PASS: #333 — a margin note and a foot note coexist');
  }

  // ── doc-level note-position=margin still relocates ALL notes ────────────────
  {
    const h = html('A <note | relocated>.', { settings: { 'note-position': 'margin' } });
    assert.ok(h.includes('<sidenote>'), 'note-position=margin relocates every numbered note to the margin');
    assert.ok(h.includes('enscribe-layout--margin'), 'the margin layout is established');
    console.log('PASS: #333 — doc-level note-position=margin relocates every note');
  }

  // ── toc + margin combined: both classes co-mark the wrapper; CSS resolves ───
  {
    const doc = '<config +toc toc-location=left />\n\n# A\n\nx<note position=margin | n>.\n\n# B\n\ny\n\n# C\n\nz\n\n# D\n\nw';
    const h = html(doc);
    assert.ok(/enscribe-layout--toc[\s\S]{0,40}enscribe-layout--margin/.test(h),
      'a ToC + margin-note doc co-marks --toc and --margin on one wrapper');
    // One layout for every page (page-columns.md): the notes widen the right margin, and no grid of its own is needed.
    assert.ok(h.includes('.enscribe-layout--margin sidenote {') && DEFAULT_CSS.includes('.enscribe-layout--columns.enscribe-layout--margin {')
      && !h.includes('.enscribe-layout--toc.enscribe-layout--margin'),
      'the notes\' float CSS is present, their margin\'s width is default.css\'s, and there is no toc+margin grid of its own');
    console.log('PASS: #333 — toc + margin combined layout marking + CSS');
  }

  // ── additive: a document without margin notes is untouched ──────────────────
  {
    const h = html('# H\n\nJust prose.');
    assert.ok(!h.includes('enscribe-layout--margin') && !h.includes('enscribe-sidenote'),
      'a plain document adds no margin layout or CSS');
    console.log('PASS: #333 — plain documents are byte-identical (margin is opt-in)');
  }

  // ── B1 (#401 residual): an unrecognized per-note placement VALUE warns, and sets nothing ──
  // #401 validated the <config> KEY half but not per-note placement VALUES; a typo like
  // `<note position=margn>` silently fell back. It now warns through the seam, and the note goes where the document's
  // notes go (always-renders; reply 39-121: the warning says what happens).
  {
    const file = buildEnscribePipeline({}).processSync('A claim<note position=margn | typo>. More.');
    const h = String(file);
    const invalid = file.messages.filter((m) => `${m.source}:${m.ruleId}` === 'note:invalid-placement');
    assert.strictEqual(invalid.length, 1, 'B1: a typo placement value emits exactly one note:invalid-placement');
    assert.match(invalid[0].reason, /margn/, 'B1: the diagnostic names the offending value');
    assert.match(invalid[0].reason, /end, foot, margin/, 'B1: the diagnostic names the accepted set');
    assert.match(invalid[0].reason, /sets nothing: the note goes where the document's notes go/, 'B1: the diagnostic says what happens');
    assert.ok(/<sup id="noteref-\d+"/.test(h) && h.includes('<note-list'),
      'B1: the note renders where the document\'s notes go, here at the end (always-renders)');
    assert.ok(!h.includes('<sidenote>'), 'B1: the typo did not silently become a margin note');
    const inMargin = buildEnscribePipeline({}).processSync('<config note-position=margin />\n\nA claim<note position=margn | typo>. More.');
    assert.ok(String(inMargin).includes('<sidenote>'), 'B1: in a document whose notes go to the margin, the note goes there too, as the warning says');
    console.log('PASS: B1 (#401) — an unrecognized per-note placement warns (note:invalid-placement), and the note goes where the document\'s notes go');
  }

  // ── B1: valid placement values (incl. the legacy `side` alias) and an absent placement do NOT warn ──
  {
    for (const v of ['end', 'foot', 'margin', 'side']) {
      const file = buildEnscribePipeline({}).processSync(`A<note position=${v} | ok>.`);
      assert.strictEqual(file.messages.filter((m) => `${m.source}:${m.ruleId}` === 'note:invalid-placement').length, 0,
        `B1: valid placement "${v}" emits no note:invalid-placement`);
    }
    const plain = buildEnscribePipeline({}).processSync('A<note | plain>.');
    assert.strictEqual(plain.messages.filter((m) => `${m.source}:${m.ruleId}` === 'note:invalid-placement').length, 0,
      'B1: an absent placement is silent (no warning on the default path), like an absent <meta type>');
    console.log('PASS: B1 (#401) — valid placements (end/foot/margin/side) and an absent placement do not warn');
  }
}
