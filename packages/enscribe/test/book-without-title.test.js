// A book with no title shows none (book-navigation.md, "A book with no title"; reply 93): its cover has no title and its
// chapter list no link to the cover above the chapters, on its separate pages and in the live book; a chapter's page's
// tab names the chapter alone, and the cover's tab is the main file's name. A titled book is as before. Every input is
// written here.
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
const TITLED = '<meta type=book title="Tea Shelf" />';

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
    assert.ok(!/>\s*Book\s*</.test(cover), 'and no word stands in for it');
    assert.equal(tabOf(cover), 'shelf', 'the cover\'s tab is the main file\'s name');
    const chapter = pages.get('steeping.html');
    assert.ok(!chapter.includes(MASTHEAD), 'a chapter\'s page: no link to the cover above the chapters, which would have no words');
    assert.equal(tabOf(chapter), 'Steeping', 'a chapter\'s tab names the chapter alone, with no " — " after it');
    const off = read(BOOK(UNTITLED, 'cover=false'));
    const offPages = publishBookPages({ numbered: off.numbered, file: off.file, proc: off.proc, defaultCss: DEFAULT_CSS });
    assert.match(offPages.get('index.html'), /http-equiv="refresh"/, 'cover off: index.html is the redirect to the first page');
    assert.equal(tabOf(offPages.get('index.html')), 'shelf', 'cover off: the book\'s opening page names the main file');
    console.log('PASS: a book with no title: its cover shows none, its chapters\' list no empty link, its tabs no "Book"');
  }
  // ── The live book, a book with no title ──
  {
    const l = read(BOOK(UNTITLED));
    const model = buildLiveBook({ numbered: l.numbered, file: l.file });
    const cover = renderLiveCoverView(model, { proc: l.proc, file: l.file });
    const coverHtml = typeof cover === 'string' ? cover : JSON.stringify(cover);
    assert.ok(!coverHtml.includes('<book-title>') && !coverHtml.includes(MASTHEAD), 'live: the cover shows no title, and no link to it above the chapters');
    const chapter = renderLiveChapterView(model, 0, { proc: l.proc, file: l.file });
    const chapterHtml = typeof chapter === 'string' ? chapter : JSON.stringify(chapter);
    assert.ok(!chapterHtml.includes(MASTHEAD), 'live: a chapter\'s rail has no link to the cover above the chapters');
    console.log('PASS: the live book with no title: no title on its cover, no empty link in its rail');
  }
  // ── A titled book is as before ──
  {
    const s = read(BOOK(TITLED));
    const pages = publishBookPages({ numbered: s.numbered, file: s.file, proc: s.proc, defaultCss: DEFAULT_CSS });
    assert.ok(pages.get('index.html').includes('<book-title>Tea Shelf</book-title>'), 'the cover shows the book\'s title');
    assert.equal(tabOf(pages.get('index.html')), 'Tea Shelf', 'the cover\'s tab is the book\'s title');
    assert.ok(/ — Tea Shelf$/.test(tabOf(pages.get('steeping.html'))), `a chapter's tab names the chapter, then the book: ${tabOf(pages.get('steeping.html'))}`);
    assert.ok(pages.get('steeping.html').includes(MASTHEAD), 'the rail links to the cover by the book\'s title');
    console.log('PASS: a titled book is as before: its title on its cover, in its rail and its tabs');
  }
  console.log('All book-without-title checks passed.');
}
