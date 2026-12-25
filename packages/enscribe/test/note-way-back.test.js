// #793 — a note's way back (↩) leads to its marker, on the page of the chapter that marks the note
// (spec-internal-links.md, "What is not a place"; sidenotes.md, "No note is hidden").
//
// With note-scope=document a book lists every note in one place: here, its Notes chapter. Cut into pages, that
// chapter's page lists notes that other chapters mark, so its arrows must lead to those chapters' pages; the live book
// sends them to those chapters' routes. Each chapter's own page lists the notes it marks too (#773), and there the
// arrows stay on the page.
//
// Every document below was written for this test.

import assert from 'node:assert/strict';
import { VFile } from 'vfile';
import { buildEnscribePipeline, publishBookPages, publishBookPageBodies, buildLiveBook, renderLiveChapterView, resolveRoute } from '../src/interpreter/index.js';

const OPTIONS = { embedResources: false, hoverPreviewMode: 'link', dslMode: 'live-link' };
const BOOK = '<meta type=book>\n<title | Field book>\n</meta>\n\n<config note-scope=document />\n\n'
  + '<chapter | Wells>\n\nThe wells rise in spring.<note | Measured at dawn.>\n\n'
  + '<chapter | Rain>\n\nRain falls in autumn.<note | Counted by hand.> It stops in winter.<note | Mostly.>\n\n'
  + '<chapter | Notes>\n\n<endnotes />\n';

/** The hrefs of a page's arrows back to the text. */
const arrows = (html) => [...String(html).matchAll(/<a href="([^"]*)" class="note-backref"/g)].map((m) => m[1]);
/** The ids of the markers a page holds. */
const markers = (html) => [...String(html).matchAll(/<sup id="(noteref-\d+)"/g)].map((m) => m[1]);

// A note marked before the first chapter stands on the cover.
const FRONT = BOOK.replace('<config note-scope=document />\n\n', '<config note-scope=document />\n\nA word first.<note | Before the chapters.>\n\n');

function numberedRun(source = BOOK) {
  const proc = buildEnscribePipeline(OPTIONS);
  const file = new VFile({ path: 'book.emd' });
  return { proc, file, numbered: proc.runSync(proc.parse(source), file) };
}

export function run() {
  // ── A book cut into pages ──
  {
    const { proc, file, numbered } = numberedRun();
    const pages = publishBookPages({ numbered, file, proc, defaultCss: '' });
    assert.deepEqual(arrows(pages.get('notes.html')), ['wells.html#noteref-1', 'rain.html#noteref-2', 'rain.html#noteref-3'],
      `the Notes page's arrows lead to the pages of the chapters that mark the notes: ${arrows(pages.get('notes.html'))}`);
    for (const href of arrows(pages.get('notes.html'))) {
      const [page, id] = href.split('#');
      assert.ok(markers(pages.get(page)).includes(id), `${href}: that page holds the marker`);
    }
    // A chapter's own page lists the notes it marks, and there the arrows stay on the page.
    assert.deepEqual(arrows(pages.get('wells.html')), ['#noteref-1'], 'on the Wells page, its own note\'s arrow stays on the page');
    assert.deepEqual(arrows(pages.get('rain.html')), ['#noteref-2', '#noteref-3'], 'on the Rain page, its own notes\' arrows stay on the page');
  }

  // ── The same pages inside a website (their bodies alone), and with note-scope=section ──
  {
    const { proc, file, numbered } = numberedRun();
    const bodies = publishBookPageBodies({ numbered, file, proc });
    assert.deepEqual(arrows(bodies.get('notes.html').body), ['wells.html#noteref-1', 'rain.html#noteref-2', 'rain.html#noteref-3'], 'a website\'s book: the Notes page\'s arrows lead to the chapters\' pages');
    const section = numberedRun(BOOK.replace('note-scope=document', 'note-scope=section'));
    const pages = publishBookPages({ ...section, defaultCss: '' });
    assert.deepEqual(arrows(pages.get('notes.html')), ['wells.html#noteref-1', 'rain.html#noteref-2', 'rain.html#noteref-3'], 'note-scope=section: the Notes page\'s arrows lead to the chapters\' pages');
  }

  // ── A note marked before the first chapter: the cover holds its marker ──
  {
    const { proc, file, numbered } = numberedRun(FRONT);
    const pages = publishBookPages({ numbered, file, proc, defaultCss: '' });
    assert.deepEqual(arrows(pages.get('notes.html'))[0], 'index.html#noteref-1', `the Notes page's arrow for a note on the cover leads to the cover: ${arrows(pages.get('notes.html'))}`);
    assert.ok(markers(pages.get('index.html')).includes('noteref-1'), 'the cover holds that marker');
    assert.deepEqual(arrows(pages.get('index.html')), ['#noteref-1'], 'on the cover, its own note\'s arrow stays on the page');
    const live = numberedRun(FRONT);
    const model = buildLiveBook({ numbered: live.numbered, file: live.file });
    assert.equal(resolveRoute(null, 'noteref-1', model)?.cover, true, 'live: a bare #noteref-1 for a note on the cover goes to the cover');
  }

  // ── The live book ──
  {
    const { proc, file, numbered } = numberedRun();
    const model = buildLiveBook({ numbered, file });
    const view = (stem) => renderLiveChapterView(model, model.parts.findIndex((p) => p.stem === stem), { proc, file });
    const html = (v) => (typeof v === 'string' ? v : v?.html ?? '');
    assert.deepEqual(arrows(html(view('notes'))), ['?chapter=wells#noteref-1', '?chapter=rain#noteref-2', '?chapter=rain#noteref-3'],
      `the live Notes chapter's arrows lead to the routes of the chapters that mark the notes: ${arrows(html(view('notes')))}`);
    assert.deepEqual(arrows(html(view('wells'))), ['#noteref-1'], 'in the live Wells chapter, its own note\'s arrow stays in the chapter');
    // A bare #noteref-1 with no chapter goes to the chapter that marks the note, not to the cover.
    const route = resolveRoute(null, 'noteref-1', model);
    assert.deepEqual({ cover: route?.cover, stem: model.parts[route?.index]?.stem, anchor: route?.anchor }, { cover: false, stem: 'wells', anchor: 'noteref-1' },
      `the router sends #noteref-1 to the Wells chapter, not to the cover: ${JSON.stringify(route)}`);
  }

  console.log('PASS: note-way-back — in a book cut into pages (alone or in a website, note-scope=document or section) and in the live book, the Notes chapter\'s arrows lead to the pages that hold the markers, the cover included; each page\'s own arrows stay on it (#793)');
}
