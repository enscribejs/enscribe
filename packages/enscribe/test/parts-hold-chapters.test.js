// A part holds the chapters after it, as LaTeX's book class does (#684, the first half of #572, the third point of
// #560; Ariel, 2026-12-24: "As latex does."; design-parts-hold-chapters-1.md, accepted in reply 69 to session 39).
//
// One place decides which chapters a part holds (book-structuring.js, assembleBookPartContents), and every surface
// reads the tree it makes. This suite measures one book of the shape of #684's (an introduction, then parts holding
// chapters) on each surface: the tree, the numbers, the one page with its contents, the separate pages with their
// chapter list and their "previous" and "next" links, the live book, and a website's book pages
// (publishBookPageBodies, which the website build hosts). Then the same book written across files, a part's file
// built alone, a part marked -listed, and the depth settings.
//
// Every input below was written for this test.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { VFile } from 'vfile';
import {
  buildEnscribePipeline, publishBookPages, publishBookPageBodies, buildLiveBook, renderLiveCoverView, renderLiveChapterView,
} from '../src/interpreter/index.js';
import { assembleMasterDocument } from '../src/master-document/assemble.js';
import { isEnscribeTag } from '../src/interpreter/lib/ast-helpers.js';
import { titleTextOf } from '../src/interpreter/lib/section-kinds.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DEFAULT_CSS = readFileSync(join(__dirname, '..', 'src', 'interpreter', 'assets', 'default.css'), 'utf8');

const CONFIG = '<config +number-sections +toc />';
const BOOK = (config = CONFIG, interlude = '<part -numbered | Interlude>') => '<meta type=book>\n<title | Waters and Heights>\n</meta>\n\n'
  + `${config}\n\n`
  + '<preface | A Word First>\n\nWhy the book was written.\n\n'
  + '<introduction | Opening>\n\nText before any part.\n\n'
  + '<part #part:rivers | Rivers>\n\nWords the part holds before its first chapter.\n\n<figure #fig:map | A map of the rivers.>\n\n'
  + '<chapter #chapter:sources | Sources>\n\n<figure #fig:spring | A spring.>\n\n<section | Springs>\n\nText.\n\n'
  + '<chapter | Deltas>\n\nText.\n\n'
  + `${interlude}\n\n<chapter | Between>\n\nText.\n\n`
  + '<part | Mountains>\n\n<chapter | Ridges>\n\n<figure #fig:ridge | A ridge.>\n\n'
  + 'See <xref @part:rivers>, <xref @chapter:sources> and <xref @fig:ridge>.\n\n'
  + '<conclusion | Closing>\n\nText.\n\n'
  + '<appendix | Tables>\n\nText.\n';

const HEADINGS = ['A Word First', '1 Opening', 'Part I Rivers', '2 Sources', '3 Deltas', 'Interlude', '4 Between',
  'Part II Mountains', '5 Ridges', '6 Closing', 'A Tables'];
// The chapter list: a part's chapters under its entry.
const CHAPTER_LIST = ['A Word First', '1 Opening', 'Part I Rivers', '  2 Sources', '  3 Deltas', 'Interlude', '  4 Between',
  'Part II Mountains', '  5 Ridges', '  6 Closing', 'A Tables'];
// The contents: the same, with the sections under their chapter.
const CONTENTS = ['A Word First', '1 Opening', 'Part I Rivers', '  2 Sources', '    2.1 Springs', '  3 Deltas', 'Interlude',
  '  4 Between', 'Part II Mountains', '  5 Ridges', '  6 Closing', 'A Tables'];
const PAGE_ORDER = ['index.html', 'a-word-first.html', 'opening.html', 'rivers.html', 'sources.html', 'deltas.html',
  'interlude.html', 'between.html', 'mountains.html', 'ridges.html', 'closing.html', 'tables.html'];

function run1(source, path = 'waters.emd') {
  const proc = buildEnscribePipeline({});
  const file = new VFile({ value: source, path });
  return { proc, file, numbered: proc.runSync(proc.parse(file), file) };
}
const pageOf = (source) => String(buildEnscribePipeline({}).processSync(new VFile({ value: source, path: 'waters.emd' })));

const words = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#xa0;/g, ' ').replace(/\s+/g, ' ').trim();
const headingsOf = (html) => [...html.matchAll(/<book-part-title>([\s\S]*?)<\/book-part-title>/g)].map((m) => words(m[1]));
const levelOf = (html, title) => Number(new RegExp(`<h(\\d)>(?:<section-number>[^<]*</section-number>)?${title}</h\\d>`).exec(html)?.[1] ?? 0);
const figuresOf = (html) => [...html.matchAll(/<figure-label>([\s\S]*?)<\/figure-label>/g)].map((m) => words(m[1]));
const referencesOf = (html) => [...html.matchAll(/<a [^>]*class="xref"[^>]*>([^<]*)<\/a>/g)].map((m) => words(m[1]));
const navOf = (html, cls) => new RegExp(`<nav[^>]*class="[^"]*\\b${cls}\\b[^"]*"[^>]*>([\\s\\S]*?)</nav>`).exec(html)?.[1] ?? '';
// A list's entries, two spaces of indent for each level a `<ul>` holds it in; links outside every list (a masthead) are
// left out.
function listOf(navHtml) {
  const lines = [];
  let depth = -1;
  for (const m of navHtml.matchAll(/<ul\b[^>]*>|<\/ul>|<a\b[^>]*>([\s\S]*?)<\/a>/g)) {
    if (m[0].startsWith('</ul')) depth -= 1;
    else if (m[0].startsWith('<ul')) depth += 1;
    else if (depth >= 0) lines.push(`${'  '.repeat(depth)}${words(m[1])}`);
  }
  return lines;
}
const nextOf = (html) => /<a class="enscribe-chapter-next" href="([^"]*)" rel="next"/.exec(html)?.[1] ?? null;
const linkWords = (html, dir) => words(new RegExp(`<a class="enscribe-chapter-${dir}"[^>]*>([\\s\\S]*?)</a>`).exec(html)?.[1] ?? '');
// The book parts directly in a node, by title.
const partsIn = (node) => (Array.isArray(node?.content) ? node.content : []).filter((c) => isEnscribeTag(c, 'book-part'));
const regionOf = (numbered, tagname) => numbered.children.find((c) => isEnscribeTag(c, 'book')).content.find((c) => isEnscribeTag(c, tagname));
const outline = (parts) => parts.map((p) => {
  const inner = partsIn(p);
  return inner.length ? `${titleTextOf(p)} [${inner.map((c) => titleTextOf(c)).join(', ')}]` : titleTextOf(p);
});

export async function run() {
  let failed = 0;
  const check = (name, fn) => {
    try { fn(); console.log(`PASS: parts-hold-chapters — ${name}`); } catch (err) { failed++; console.log(`FAIL: parts-hold-chapters — ${name}\n  ${err.message.split('\n').slice(0, 8).join('\n  ')}`); }
  };

  check('the tree: each part holds the chapters after it, until the next part or the back matter', () => {
    const { numbered } = run1(BOOK());
    assert.deepEqual(outline(partsIn(regionOf(numbered, 'book-body'))),
      ['Opening', 'Rivers [Sources, Deltas]', 'Interlude [Between]', 'Mountains [Ridges, Closing]']);
    assert.deepEqual(outline(partsIn(regionOf(numbered, 'book-back'))), ['Tables'], 'an appendix ends the last part');
    const rivers = partsIn(regionOf(numbered, 'book-body'))[1];
    const own = rivers.content.filter((c) => !isEnscribeTag(c, 'book-part') && !isEnscribeTag(c, 'meta'));
    assert.deepEqual(own.map((c) => (c.type === 'paragraph' ? 'p' : c.id)), ['p', 'fig:map'], 'the part\'s own text, before its first chapter');
  });

  check('the numbers: a part on its own count in Roman numerals, the chapters straight through', () => {
    const html = pageOf(BOOK());
    assert.deepEqual(headingsOf(html), HEADINGS);
    assert.deepEqual(figuresOf(html), ['Figure 1.1.', 'Figure 2.1.', 'Figure 5.1.'], 'the part\'s own figure counts on with the chapter before it');
    assert.deepEqual(referencesOf(html), ['part I', 'chapter 2', 'figure 5.1']);
  });

  check('one page: a part\'s chapters stand one heading level under it, and the contents show them under it', () => {
    const html = pageOf(BOOK());
    assert.deepEqual([levelOf(html, 'Opening'), levelOf(html, 'Rivers'), levelOf(html, 'Sources'), levelOf(html, 'Springs')], [2, 2, 3, 4]);
    assert.deepEqual(listOf(navOf(html, 'enscribe-contents')), CONTENTS);
  });

  check('separate pages: one page for each part and chapter; a part\'s page shows its heading and its own text', () => {
    const s = run1(BOOK());
    const pages = publishBookPages({ numbered: s.numbered, file: s.file, proc: s.proc, defaultCss: DEFAULT_CSS });
    assert.deepEqual([...pages.keys()].sort(), [...PAGE_ORDER].sort());
    const rivers = pages.get('rivers.html');
    assert.deepEqual(headingsOf(rivers), ['Part I Rivers'], 'its chapters are not on its page');
    assert.ok(rivers.includes('Words the part holds before its first chapter.'), 'its own text');
    assert.deepEqual(figuresOf(rivers), ['Figure 1.1.']);
    assert.deepEqual(headingsOf(pages.get('sources.html')), ['2 Sources']);
    assert.deepEqual(listOf(navOf(pages.get('sources.html'), 'enscribe-chapter-rail')), CHAPTER_LIST, 'the chapter list');
    assert.deepEqual(listOf(navOf(pages.get('index.html'), 'enscribe-contents')), CONTENTS, 'the cover\'s contents');
  });

  check('separate pages: "next" leads through every page in the book\'s order, a part\'s page among them', () => {
    const s = run1(BOOK());
    const pages = publishBookPages({ numbered: s.numbered, file: s.file, proc: s.proc, defaultCss: DEFAULT_CSS });
    const order = ['index.html'];
    while (order.length <= pages.size && nextOf(pages.get(order.at(-1)))) order.push(nextOf(pages.get(order.at(-1))));
    assert.deepEqual(order, PAGE_ORDER);
    assert.equal(linkWords(pages.get('opening.html'), 'next'), 'Part I Rivers →');
    assert.equal(linkWords(pages.get('sources.html'), 'prev'), '← Part I Rivers');
  });

  check('the live book: the same pages, chapter list and order', () => {
    const s = run1(BOOK());
    const model = buildLiveBook({ numbered: s.numbered, file: s.file });
    assert.deepEqual(model.parts.map((p) => [p.number, p.clean].filter(Boolean).join(' ')), HEADINGS);
    const ctx = { proc: s.proc, file: s.file };
    const rivers = renderLiveChapterView(model, model.parts.findIndex((p) => p.clean === 'Rivers'), ctx);
    assert.deepEqual(headingsOf(rivers), ['Part I Rivers']);
    assert.deepEqual(listOf(navOf(rivers, 'enscribe-chapter-rail')), CHAPTER_LIST);
    assert.deepEqual(listOf(navOf(renderLiveCoverView(model, ctx), 'enscribe-contents')), CONTENTS);
  });

  check('a website\'s book pages: the same pages', () => {
    const s = run1(BOOK());
    const bodies = publishBookPageBodies({ numbered: s.numbered, file: s.file, proc: s.proc });
    assert.deepEqual([...bodies.keys()].sort(), [...PAGE_ORDER].sort());
    assert.deepEqual(headingsOf(bodies.get('rivers.html').body), ['Part I Rivers']);
    assert.deepEqual(listOf(navOf(bodies.get('deltas.html').body, 'enscribe-chapter-rail')), CHAPTER_LIST);
  });

  check('a book across files: a part\'s file holds its chapters, and so does a chapter the master names after it', () => {
    const files = {
      'opening.emd': '<meta type=book-part book-part-type=introduction>\n<title | Opening>\n</meta>\n\nText before any part.\n',
      'rivers.emd': '<meta type=book-part book-part-type=part>\n<title | Rivers>\n</meta>\n\nWords the part holds.\n\n<chapter | Sources>\n\nText one.\n\n<chapter | Deltas>\n\nText two.\n',
      'ridges.emd': '<meta type=book-part>\n<title | Ridges>\n</meta>\n\nText three.\n',
    };
    const master = '<meta type=book>\n<title | Waters and Heights>\n</meta>\n\n<config +number-sections />\n\n'
      + '<introduction src=opening.emd />\n\n<part src=rivers.emd />\n\n<chapter src=ridges.emd />\n';
    const proc = buildEnscribePipeline({});
    const file = new VFile({ path: 'master.emd' });
    const tree = assembleMasterDocument({ source: master, readFile: (p) => files[p], resolve: (r) => r, parse: (src) => proc.parse(src) });
    const numbered = proc.runSync(tree, file);
    assert.deepEqual(outline(partsIn(regionOf(numbered, 'book-body'))), ['Opening', 'Rivers [Sources, Deltas, Ridges]']);
    assert.deepEqual(headingsOf(String(proc.stringify(numbered, file))), ['1 Opening', 'Part I Rivers', '2 Sources', '3 Deltas', '4 Ridges']);
  });

  check('a part\'s file built alone: each chapter holds the text after it', () => {
    const { numbered } = run1('<meta type=book-part book-part-type=part>\n<title | Rivers>\n</meta>\n\nWords the part holds.\n\n'
      + '<chapter | Sources>\n\nText one.\n\n<chapter | Deltas>\n\nText two.\n', 'rivers.emd');
    const part = numbered.children.find((c) => isEnscribeTag(c, 'book-part'));
    const text = (node) => (node.content ?? []).filter((c) => c.type === 'paragraph').map((c) => c.children.map((t) => t.value).join(''));
    assert.deepEqual(text(part), ['Words the part holds.'], 'the part\'s own text');
    assert.deepEqual(partsIn(part).map((c) => [titleTextOf(c), ...text(c)]), [['Sources', 'Text one.'], ['Deltas', 'Text two.']]);
  });

  check('a part marked -listed leaves the contents with its chapters, the one rule of -listed', () => {
    const html = pageOf(BOOK(CONFIG, '<part -numbered -listed | Interlude>'));
    assert.deepEqual(listOf(navOf(html, 'enscribe-contents')), CONTENTS.filter((l) => !/Interlude|Between/.test(l)));
    assert.deepEqual(headingsOf(html), HEADINGS, 'its numbers are as before');
  });

  check('the depths count from the chapter: a part stands above them', () => {
    const html = pageOf(BOOK('<config +number-sections +toc toc-depth=1 number-depth=1 />'));
    assert.deepEqual(listOf(navOf(html, 'enscribe-contents')), CHAPTER_LIST, 'toc-depth=1: the parts and the chapters');
    assert.deepEqual(headingsOf(html), HEADINGS, 'number-depth=1: the parts and the chapters are numbered');
    assert.ok(/<h4>Springs<\/h4>/.test(html), 'number-depth=1: a section is not');
    const s = run1(BOOK('<config +number-sections chapter-nav-depth=2 />'));
    const pages = publishBookPages({ numbered: s.numbered, file: s.file, proc: s.proc, defaultCss: DEFAULT_CSS });
    const rail = listOf(navOf(pages.get('deltas.html'), 'enscribe-chapter-rail'));
    assert.deepEqual(rail.slice(2, 5), ['Part I Rivers', '  2 Sources', '    2.1 Springs'], 'chapter-nav-depth=2: a chapter\'s sections under it');
  });

  // The review of the branch: what else reads a book part as a unit.
  check('a section in a part\'s own text ends where the part\'s first chapter begins', () => {
    const source = '<meta type=book>\n<title | Waters>\n</meta>\n\n<config +number-sections />\n\n<part | Rivers>\n\n<section | Overview>\n\nWords.\n\n'
      + '<chapter | Sources>\n\nText.\n\n<chapter | Deltas>\n\nText.\n';
    const s = run1(source);
    const rivers = partsIn(regionOf(s.numbered, 'book-body'))[0];
    assert.deepEqual(rivers.content.filter((c) => isEnscribeTag(c, 'section') || isEnscribeTag(c, 'book-part')).map((c) => `${c.tagname} ${titleTextOf(c)}`),
      ['section Overview', 'book-part Sources', 'book-part Deltas']);
    assert.deepEqual(headingsOf(pageOf(source)), ['Part I Rivers', '1 Sources', '2 Deltas']);
    const pages = publishBookPages({ numbered: s.numbered, file: s.file, proc: s.proc, defaultCss: DEFAULT_CSS });
    assert.ok(pages.has('sources.html') && pages.has('deltas.html'), [...pages.keys()].join(', '));
  });

  check('each chapter of a part collects its own notes, and the part its own', () => {
    const source = '<meta type=book>\n<title | Waters>\n</meta>\n\n<part | Rivers>\n\nPart words.<^ A note of the part.>\n\n'
      + '<chapter | One>\n\nText one.<^ Note one.>\n\n<chapter | Two>\n\nText two.<^ Note two.>\n';
    const s = run1(source);
    const rivers = partsIn(regionOf(s.numbered, 'book-body'))[0];
    const listsIn = (node) => node.content.filter((c) => isEnscribeTag(c, '__note-list')).length;
    assert.deepEqual([listsIn(rivers), ...partsIn(rivers).map(listsIn)], [1, 1, 1], 'one list each: the part\'s, One\'s, Two\'s');
    assert.ok(rivers.content.findIndex((c) => isEnscribeTag(c, '__note-list')) < rivers.content.findIndex((c) => isEnscribeTag(c, 'book-part')),
      'the part\'s list ends its own text');
    const pages = publishBookPages({ numbered: s.numbered, file: s.file, proc: s.proc, defaultCss: DEFAULT_CSS });
    const rp = pages.get('rivers.html');
    assert.ok(rp.includes('A note of the part.') && !rp.includes('Note one.') && !rp.includes('Note two.'), 'the part\'s page lists its own note alone');
    assert.ok(pages.get('one.html').includes('Note one.') && !pages.get('one.html').includes('Note two.'));
  });

  // With a note's way back (#793, #999): the page that marks a note is the innermost part's, the part's own or a chapter's.
  check('with the notes in one chapter, a note leads back to the page of the part or chapter that marks it', () => {
    const source = '<meta type=book>\n<title | Waters>\n</meta>\n\n<config note-scope=document />\n\n<chapter | Opening>\n\nSee <xref @note:count>.\n\n'
      + '<part | Rivers>\n\nPart words.<note | A note of the part.>\n\n<chapter | One>\n\nText one.<note | Note one.>\n\n'
      + '<chapter | Two>\n\nText two.<note #note:count | Note two.>\n\n<chapter | Notes>\n\n<endnotes />\n';
    const arrows = (html) => [...String(html).matchAll(/<a href="([^"]*)" class="note-backref"/g)].map((m) => m[1]);
    const s = run1(source);
    const pages = publishBookPages({ numbered: s.numbered, file: s.file, proc: s.proc, defaultCss: DEFAULT_CSS });
    assert.deepEqual(arrows(pages.get('notes.html')), ['rivers.html#noteref-1', 'one.html#noteref-2', 'two.html#noteref-3'], 'the pages');
    assert.ok(/<a\b[^>]*href="two\.html#note:count"/.test(pages.get('opening.html')), 'a reference to the note leads to the page of the chapter that marks it');
    const live = run1(source);
    const model = buildLiveBook({ numbered: live.numbered, file: live.file });
    const view = renderLiveChapterView(model, model.parts.findIndex((p) => p.stem === 'notes'), { proc: live.proc, file: live.file });
    assert.deepEqual(arrows(typeof view === 'string' ? view : view?.html), ['?chapter=rivers#noteref-1', '?chapter=one#noteref-2', '?chapter=two#noteref-3'], 'the live book');
  });

  // A chapter's list of its own works names the chapter (references-from=@label; interpreter.md §3.12, "What a list
  // holds"; reply 39-100), labelled on its tag in the main file.
  check('each chapter of a part keeps its own list of references, naming the chapter', () => {
    const library = '<data>\n<library bibtex>\n'
      + '@book{ash2001, author={Ash, Ana}, title={Rivers}, publisher={P}, year={2001}}\n'
      + '@book{birch2002, author={Birch, Bo}, title={Deltas}, publisher={P}, year={2002}}\n'
      + '@book{cedar2003, author={Cedar, Cy}, title={Springs}, publisher={P}, year={2003}}\n'
      + '</library>\n</data>\n';
    const files = {
      'c1.emd': '<meta type=book-part>\n<title | One>\n</meta>\n\nCites <cite @ash2001> and <cite @cedar2003>.\n\n<bibliography references-from=@ch:one />\n',
      'c2.emd': '<meta type=book-part>\n<title | Two>\n</meta>\n\nCites <cite @birch2002>.\n\n<bibliography references-from=@ch:two />\n',
    };
    const master = `<meta type=book>\n<title | Waters>\n</meta>\n\n<config citation-style=vancouver />\n\n<part | Rivers>\n\n<chapter #ch:one src=c1.emd />\n<chapter #ch:two src=c2.emd />\n\n${library}`;
    const proc = buildEnscribePipeline({});
    const file = new VFile({ path: 'master.emd' });
    const tree = assembleMasterDocument({ source: master, readFile: (p) => files[p], resolve: (r) => r, parse: (src) => proc.parse(src) });
    const html = String(proc.stringify(proc.runSync(tree, file), file));
    const chapters = html.split(/<book-part[ >]/).slice(2);   // the part, then One, then Two
    const listOfWorks = (h) => words(/<bibliography[\s\S]*?<\/bibliography>/.exec(h)?.[0] ?? '').match(/\b(Ash|Birch|Cedar)\b/g) ?? [];
    const citesOf = (h) => [...h.matchAll(/<cite class="cite"[^>]*>([\s\S]*?)<\/cite>/g)].map((m) => words(m[1]));
    assert.deepEqual(listOfWorks(chapters[0]), ['Ash', 'Cedar'], 'One\'s list');
    assert.deepEqual(listOfWorks(chapters[1]), ['Birch'], 'Two\'s list');
    assert.deepEqual([citesOf(chapters[0]), citesOf(chapters[1])], [['(1)', '(2)'], ['(1)']], 'each chapter numbers its own works');
  });

  // The merge of main's lists of references (#989, reply 29-112) with parts that hold their chapters.
  const LIBRARY = '<data>\n<library bibtex>\n'
    + '@book{ash2001, author={Ash, Ana}, title={Rivers}, publisher={P}, year={2001}}\n'
    + '@book{birch2002, author={Birch, Bo}, title={Deltas}, publisher={P}, year={2002}}\n'
    + '@book{cedar2003, author={Cedar, Cy}, title={Springs}, publisher={P}, year={2003}}\n'
    + '</library>\n</data>\n';
  const worksIn = (h) => [...h.matchAll(/<bibliography[\s\S]*?<\/bibliography>/g)].map((m) => words(m[0]).match(/\b(Ash|Birch|Cedar)\b/g) ?? []);

  check('a list naming a part holds the works its own text and its chapters cite; a chapter with no list gets none', () => {
    const book = '<meta type=book>\n<title | Waters>\n</meta>\n\n<config citation-style=apa />\n\n<part #part:rivers | Rivers>\n\nThe part cites <cite @ash2001>.\n\n'
      + '<bibliography references-from=@part:rivers />\n\n<chapter #ch:one | One>\n\nOne cites <cite @birch2002>.\n\n<bibliography references-from=@ch:one />\n\n<chapter | Two>\n\nTwo cites <cite @cedar2003>.\n\n' + LIBRARY;
    const html = pageOf(book);
    const [, part, one, two] = html.split(/<book-part[ >]/);
    assert.deepEqual(worksIn(part), [['Ash', 'Birch', 'Cedar']], 'the part\'s list: its own text and its chapters');
    assert.deepEqual(worksIn(one), [['Birch']], 'One\'s own list');
    assert.deepEqual(worksIn(two), [], 'Two writes no list, and none is added');
    const { file } = run1(book);
    assert.deepEqual(file.messages.filter((m) => m.source === 'bibliography').map((m) => String(m.reason)), [], 'the list step says nothing');
  });

  check('a chapter\'s list has no heading, in a part or outside every part (reply 39-85); the chapters keep their levels', () => {
    const html = pageOf('<meta type=book>\n<title | Waters>\n</meta>\n\n<config citation-style=apa />\n\n<chapter | Opening>\n\nIt cites <cite @ash2001>.\n\n<bibliography />\n\n'
      + '<part | Rivers>\n\n<chapter | One>\n\nOne cites <cite @birch2002>.\n\n<bibliography />\n\n<chapter | Two>\n\nTwo cites <cite @cedar2003>.\n\n' + LIBRARY);
    const [, opening, , one, two] = html.split(/<book-part[ >]/);
    const listLevel = (h) => Number(/<bibliography[^>]*>\s*<h(\d)/.exec(h)?.[1] ?? 0);
    assert.deepEqual([levelOf(opening, 'Opening'), listLevel(opening)], [2, 0], 'a chapter outside every part, and its list, with no heading');
    assert.deepEqual([levelOf(one, 'One'), listLevel(one)], [3, 0], 'a chapter in a part, and its own list, with no heading');
    assert.deepEqual([levelOf(two, 'Two'), listLevel(two)], [3, 0], 'a chapter in a part, which writes no list and gets none');
  });

  // With the lists of every work (#982): a part's own text and a chapter it holds are each worded against their own lists.
  check('a part\'s list of every work gives its years to the part\'s own citations, not to those of a chapter it holds', () => {
    const library = '<data>\n<library bibtex>\n'
      + '@book{quill2020a, author={Quill, John}, title={Floods}, publisher={P}, year={2020}}\n'
      + '@book{quill2020b, author={Quill, John}, title={Rains}, publisher={P}, year={2020}}\n'
      + '</library>\n</data>\n';
    const html = pageOf('<meta type=book>\n<title | Waters>\n</meta>\n\n<config citation-style=apa />\n\n<part | Rivers>\n\nThe part cites <cite @quill2020a>.\n\n'
      + '<bibliography references-from=library />\n\n<chapter #ch:one | One>\n\nOne cites <cite @quill2020a>.\n\n<bibliography references-from=@ch:one />\n\n' + library);
    const [, part, one] = html.split(/<book-part[ >]/);
    const citesOf = (h) => [...h.matchAll(/<cite class="cite"[^>]*>([\s\S]*?)<\/cite>/g)].map((m) => words(m[1]));
    const yearsIn = (h) => words(/<bibliography[\s\S]*?<\/bibliography>/.exec(h)?.[0] ?? '').match(/\(2020[a-z]?\)/g) ?? [];
    assert.deepEqual([citesOf(part), yearsIn(part)], [['(Quill, 2020a)'], ['(2020a)', '(2020b)']], 'the part: its list holds both works');
    assert.deepEqual([citesOf(one), yearsIn(one)], [['(Quill, 2020)'], ['(2020)']], 'One: its list holds the one work it cites');
  });

  check('a list on the last line of a part\'s last chapter stands in that chapter and holds every work the book cites', () => {
    const html = pageOf('<meta type=book>\n<title | Waters>\n</meta>\n\n<config citation-style=apa />\n\n<chapter | Opening>\n\nIt cites <cite @ash2001>.\n\n'
      + '<part | Rivers>\n\n<chapter | One>\n\nOne cites <cite @birch2002>.\n\n<bibliography />\n\n' + LIBRARY);
    const one = html.slice(html.lastIndexOf('<book-part '));
    assert.deepEqual(worksIn(one), [['Ash', 'Birch']], 'the list, in chapter One, holds every work');
    assert.ok(!/<book-back>[\s\S]*<bibliography/.test(html), 'nothing moves it to the back');
  });

  check('in a part\'s file built alone, a chapter keeps the list written in it, and the text after the list', () => {
    const { numbered } = run1('<meta type=book-part book-part-type=part>\n<title | Rivers>\n</meta>\n\nWords the part holds.\n\n'
      + '<chapter | Sources>\n\nText one.\n\n<bibliography />\n\nText after the list.\n\n<chapter | Deltas>\n\nText two.\n\n' + LIBRARY, 'rivers.emd');
    const part = numbered.children.find((c) => isEnscribeTag(c, 'book-part'));
    const [sources] = partsIn(part);
    const text = (node) => (node.content ?? []).filter((c) => c.type === 'paragraph').map((c) => c.children.map((t) => t.value).join(''));
    assert.deepEqual(text(sources), ['Text one.', 'Text after the list.'], 'the chapter goes on after its list');
    assert.ok((sources.content ?? []).some((c) => isEnscribeTag(c, '__bibliography')), 'the list stands in the chapter');
  });

  if (failed) throw new Error(`parts-hold-chapters: ${failed} check(s) failed`);
}
