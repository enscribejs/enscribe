// A book with no title shows none (book-navigation.md, "A book with no title"; reply 93): its cover has no title. Where a
// name is needed for it (title.md, "Names where they are needed"; reply 97, rule 2), it is its main file's name: the
// link back to the cover above the chapter list, the first chapter's "previous" link and arrow, the cover's tab. A
// chapter's page's tab names the chapter alone. A titled book is as before. Every input is written here.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { VFile } from 'vfile';
import { buildEnscribePipeline, publishBookPages, buildLiveBook, renderLiveCoverView, renderLiveChapterView } from '../src/interpreter/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DEFAULT_CSS = readFileSync(join(__dirname, '..', 'src', 'interpreter', 'assets', 'default.css'), 'utf8');
const BOOK = (meta, config = '') => `${meta}\n\n${config ? `<config ${config} />\n\n` : ''}<chapter | Steeping>\n\nWords of the first chapter.\n\n<chapter | Pouring>\n\nWords of the second.\n`;
const UNTITLED = '<meta type=book />';
const TITLED = '<meta type=book>\n<title | Tea Shelf>\n</meta>';

function read(source) {
  const proc = buildEnscribePipeline({});
  const file = new VFile({ value: source, path: 'shelf.emd' });
  return { proc, file, numbered: proc.runSync(proc.parse(file), file) };
}
const tabOf = (html) => html.match(/<title>([^<]*)<\/title>/)?.[1];
const MASTHEAD = 'book-home-title';

export function run() {
  // ── Separate pages, a book with no title ──
  {
    const s = read(BOOK(UNTITLED));
    const pages = publishBookPages({ numbered: s.numbered, file: s.file, proc: s.proc, defaultCss: DEFAULT_CSS });
    const cover = pages.get('index.html');
    assert.ok(!cover.includes('<book-title>'), 'the cover shows no title');
    assert.ok(!cover.includes(MASTHEAD), 'the cover\'s own chapter list has no link to itself, which would stand where a title stands');
    assert.ok(!/>\s*Book\s*</.test(cover), 'and no word stands in for it');
    assert.equal(tabOf(cover), 'shelf', 'the cover\'s tab is the main file\'s name');
    const chapter = pages.get('steeping.html');
    assert.match(chapter, /<book-home-title>shelf<\/book-home-title>/, 'a chapter\'s page: the link back to the cover, named by the book\'s file (#1130)');
    assert.match(chapter, /enscribe-chapter-prev[^>]*>(?:<[^>]+>)*[^<]*<\/[^>]+>(?:<[^>]+>)*shelf</, 'the first chapter\'s "previous" link names the cover by the book\'s file, not "Untitled"');
    assert.ok(!chapter.includes('Untitled'), 'no "Untitled" on the page');
    assert.equal(tabOf(chapter), 'Steeping', 'a chapter\'s tab names the chapter alone, with no " — " after it');
    const off = read(BOOK(UNTITLED, 'cover=false'));
    const offPages = publishBookPages({ numbered: off.numbered, file: off.file, proc: off.proc, defaultCss: DEFAULT_CSS });
    assert.match(offPages.get('index.html'), /http-equiv="refresh"/, 'cover off: index.html is the redirect to the first page');
    assert.equal(tabOf(offPages.get('index.html')), 'shelf', 'cover off: the book\'s opening page names the main file');
    console.log('PASS: a book with no title: its cover shows none; the link back to it and the first chapter\'s "previous" link name it by its file');
  }
  // ── The live book, a book with no title: read as the browser reads it, its run's file with no path, the book's
  //    main file given by name ──
  {
    const proc = buildEnscribePipeline({});
    const file = new VFile({ value: BOOK(UNTITLED) });
    const l = { proc, file, numbered: proc.runSync(proc.parse(file), file) };
    const model = buildLiveBook({ numbered: l.numbered, file: l.file, bookFile: 'shelf.emd' });
    const cover = renderLiveCoverView(model, { proc: l.proc, file: l.file });
    const coverHtml = typeof cover === 'string' ? cover : JSON.stringify(cover);
    assert.ok(!coverHtml.includes('<book-title>') && !coverHtml.includes(MASTHEAD), 'live: the cover shows no title, and no link to itself');
    const chapter = renderLiveChapterView(model, 0, { proc: l.proc, file: l.file });
    const chapterHtml = typeof chapter === 'string' ? chapter : JSON.stringify(chapter);
    assert.ok(/<book-home-title>shelf<\/book-home-title>/.test(chapterHtml), 'live: a chapter\'s rail links back to the cover, named by the book\'s file');
    console.log('PASS: the live book with no title: no title on its cover; its rail links back to it by the book\'s file');
  }
  // ── A titled book is as before ──
  {
    const s = read(BOOK(TITLED));
    const pages = publishBookPages({ numbered: s.numbered, file: s.file, proc: s.proc, defaultCss: DEFAULT_CSS });
    assert.ok(/<title-block\b[^>]*>\s*<book-title>\s*<h1>Tea Shelf<\/h1>\s*<\/book-title>/.test(pages.get('index.html')), 'the cover shows the book\'s title, in its title block');
    assert.equal(tabOf(pages.get('index.html')), 'Tea Shelf', 'the cover\'s tab is the book\'s title');
    assert.ok(/ — Tea Shelf$/.test(tabOf(pages.get('steeping.html'))), `a chapter's tab names the chapter, then the book: ${tabOf(pages.get('steeping.html'))}`);
    assert.ok(pages.get('steeping.html').includes(MASTHEAD), 'the rail links to the cover by the book\'s title');
    console.log('PASS: a titled book is as before: its title on its cover, in its rail and its tabs');
  }
  console.log('All book-without-title checks passed.');
}
