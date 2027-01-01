// The citations of a document are formatted together, in the document's order (#763; interpreter.md,
// enscribeCiteResolution, "The citations are formatted together"; reply 16 to session 41: "format the citations
// together, in citing order, using citation-js's own way; build no counter beside it"). In a numbered style each work's
// number is the place where the document first cites it, as the list of references orders it. A box's citations count
// where the box stands (minipage.md, "Citations"). A book whose chapters keep lists of their own numbers each apart.
//
// Every input here is written for this test.

import assert from 'node:assert/strict';
import { VFile } from 'vfile';
import { buildEnscribePipeline, assembleMasterDocument } from '../src/interpreter/index.js';
import { plugins } from '../src/interpreter/lib/citation-js.js';

const LIBRARY = '<data>\n<library bibtex>\n' +
  '@article{a2001, author={Ash, Ann}, title={Ash}, journal={J}, year={2001}}\n' +
  '@article{never1, author={Birch, Bo}, title={Birch}, journal={J}, year={2002}}\n' +
  '@article{c2003, author={Cedar, Cy}, title={Cedar}, journal={J}, year={2003}}\n' +
  '</library>\n</data>\n';

const words = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const citesOf = (html) => [...html.matchAll(/<cite class="cite"[^>]*>([\s\S]*?)<\/cite>/g)].map((m) => words(m[1]));
// The authors in a list, in its order: "Ash A." (vancouver) or "Ash, A." (apa); a title is the same word, followed by another.
const listOf = (html) => [...html.matchAll(/<bibliography[\s\S]*?<\/bibliography>/g)].map((m) => [...words(m[0]).matchAll(/\b(Ash|Birch|Cedar),? [ABC]\b/g)].map((w) => w[1]));

// The author writes the list: Enscribe adds none (reply 39-87; interpreter.md, "Placement").
function render(body, style = 'vancouver') {
  const src = `<meta type=article>\n<title | Numbers>\n</meta>\n\n<config citation-style=${style} />\n\n${body}\n\n<bibliography />\n\n${LIBRARY}`;
  const html = String(buildEnscribePipeline({ embedResources: false }).processSync(src));
  return { cites: citesOf(html.slice(html.indexOf('<article-body'), html.indexOf('</article-body>'))), lists: listOf(html) };
}

const CASES = [];
const test = (name, fn) => CASES.push([name, fn]);

test('in a numbered style, each citation shows its work\'s number: the place where the document first cites it', () => {
  const r = render('First <cite @c2003>, then <cite @a2001>, then both <cite @a2001; @c2003>.');
  assert.deepEqual(r.cites, ['(1)', '(2)', '(1,2)']);
  assert.deepEqual(r.lists, [['Cedar', 'Ash']], 'the list holds the works in the same order');
});

test('a citation in a box counts where the box stands, in the numbers and in the list', () => {
  const r = render('First <cite @c2003>.\n\n<minipage #mp:box>\nIn the box <cite @never1>.\n</minipage>\n\nThen <cite @a2001>, and the box\'s again <cite @never1>.');
  assert.deepEqual(r.cites, ['(1)', '(2)', '(3)', '(2)']);
  assert.deepEqual(r.lists, [['Cedar', 'Birch', 'Ash']]);
});

test('an author-date style is as before: no number, the list by name', () => {
  const r = render('First <cite @c2003>, then <cite @a2001>.', 'apa');
  assert.deepEqual(r.cites, ['(Cedar, 2003)', '(Ash, 2001)']);
  assert.deepEqual(r.lists, [['Ash', 'Cedar']]);
});

/** A book from its chapter files, rendered; the master's words stand before its chapters. */
function renderBook(children, { before = '', config = '' } = {}) {
  // Each chapter is labelled by its file's name (`#ch:c1`), so that a list can name it (references-from=@ch:c1).
  const chapters = Object.keys(children).map((name) => `<chapter #ch:${name.replace(/\.emd$/, '')} src=${name} />`).join('\n');
  const master = `<meta type=book>\n<title | B>\n</meta>\n\n<config citation-style=vancouver ${config}/>\n\n${before}${chapters}\n\n${LIBRARY}`;
  const proc = buildEnscribePipeline({ embedResources: false });
  const file = new VFile({ path: 'master.emd' });
  const tree = assembleMasterDocument({ source: master, readFile: (p) => children[p], resolve: (r) => r, parse: (src) => proc.parse(src) });
  const html = String(proc.stringify(proc.runSync(tree, file), file));
  const back = html.indexOf('<book-back');
  // The book's list stands in a part of its own, where it is written (#994): one the master writes before the chapters
  // stands in the front (reply 29-121, (b)). `parts` are the chapters; `back` is the book's back and that part.
  const isList = (c) => c.startsWith('book-part-type="bibliography"');
  const chunks = (back === -1 ? html : html.slice(0, back)).split(/<book-part[ >]/).slice(1);
  return { parts: chunks.filter((c) => !isList(c)), back: (back === -1 ? '' : html.slice(back)) + (chunks.find(isList) ?? '') };
}

test('a book whose chapters keep lists of their own, each naming its chapter, numbers each chapter\'s works apart', () => {
  const children = {
    'c1.emd': '<meta type=book-part>\n<title | One>\n</meta>\n\nCites <cite @a2001> and <cite @c2003>.\n\n<bibliography references-from=@ch:one />\n',
    'c2.emd': '<meta type=book-part>\n<title | Two>\n</meta>\n\nCites <cite @c2003> and <cite @never1>.\n\n<bibliography references-from=@ch:two />\n',
  };
  const master = `<meta type=book>\n<title | B>\n</meta>\n\n<config citation-style=vancouver />\n\n<chapter #ch:one src=c1.emd />\n<chapter #ch:two src=c2.emd />\n\n${LIBRARY}`;
  const proc = buildEnscribePipeline({ embedResources: false });
  const file = new VFile({ path: 'master.emd' });
  const tree = assembleMasterDocument({ source: master, readFile: (p) => children[p], resolve: (r) => r, parse: (s) => proc.parse(s) });
  const html = String(proc.stringify(proc.runSync(tree, file), file));
  const parts = html.split(/<book-part[ >]/).slice(1);
  assert.equal(parts.length, 2, html.slice(0, 400));
  assert.deepEqual(citesOf(parts[0]), ['(1)', '(2)'], 'chapter one');
  assert.deepEqual(citesOf(parts[1]), ['(1)', '(2)'], 'chapter two starts again with its own list');
  assert.deepEqual(listOf(parts[1]), [['Cedar', 'Birch']]);
});

// ── What the review of the branch found (review 1): one order, recorded by the citation step, for the numbers and
// the lists alike; the citations are worded where the lists are made, after the notes move. ─────────────────────

test('a citation in a footnote counts where the note is marked, in its chapter\'s list too (review 1)', () => {
  const { parts } = renderBook({ 'c1.emd': '<meta type=book-part>\n<title | One>\n</meta>\n\nText<note | see <cite @never1>> then <cite @a2001>.\n\n<bibliography />\n' });
  // The body's citation comes first in the page, the note's at the chapter's end.
  assert.deepEqual(citesOf(parts[0]), ['(2)', '(1)'], 'Birch, cited in the note, is the first work cited');
  assert.deepEqual(listOf(parts[0]), [['Birch', 'Ash']]);
});

test('a note the page collects at the book\'s end counts in the chapter where its mark stands (reply 29-169; review 1 counted it in the book\'s)', () => {
  const { parts, back } = renderBook(
    { 'c1.emd': '<meta type=book-part>\n<title | One>\n</meta>\n\nText<note | see <cite @never1>> then <cite @a2001>.\n\n<bibliography references-from=@ch:c1 />\n' },
    { before: '<bibliography | Works>\n\n', config: 'note-scope=document ' });
  assert.deepEqual(listOf(parts[0]), [['Birch', 'Ash']], 'the chapter\'s list holds the note\'s work, first, where the note is marked');
  assert.deepEqual(citesOf(parts[0]), ['(2)'], 'Ash is the second work of its chapter\'s list');
  assert.deepEqual(citesOf(back).slice(0, 1), ['(1)'], 'the note\'s citation, at the book\'s end, is numbered by its chapter\'s list');
  assert.deepEqual(listOf(back), [['Birch', 'Ash']]);
});

test('beside a chapter\'s own list, a chapter that cites and holds no list gets none, and takes its numbers from the book\'s list (reply 39-100)', () => {
  const { parts, back } = renderBook({
    'c1.emd': '<meta type=book-part>\n<title | One>\n</meta>\n\nCites <cite @a2001> and <cite @never1>.\n\n<bibliography references-from=@ch:c1 />\n',
    'c2.emd': '<meta type=book-part>\n<title | Two>\n</meta>\n\nCites <cite @c2003> and <cite @a2001>.\n',
  }, { before: '<bibliography | Works>\n\n' });
  assert.deepEqual(citesOf(parts[0]), ['(1)', '(2)'], 'chapter one, by its own list');
  // The book's list numbers every work in the book's citing order: Ash 1, Birch 2, Cedar 3.
  assert.deepEqual(citesOf(parts[1]), ['(3)', '(1)'], 'chapter two, by the book\'s list');
  assert.deepEqual(listOf(parts[1]), [], 'no list is added to chapter two');
  assert.deepEqual(listOf(back), [['Ash', 'Birch', 'Cedar']], 'the book\'s list, which the master writes, holds every work');
});

test('a citation outside every named place takes its number from the book\'s list (reply 39-100)', () => {
  // Both notes stand at the book's end, each counted where its mark stands (reply 29-169). Chapter one names no place:
  // its note's citation is outside every named place, so the book's list numbers it. Chapter two's list numbers its
  // own note's citation.
  const { parts, back } = renderBook({
    'c1.emd': '<meta type=book-part>\n<title | One>\n</meta>\n\nCites text<note | see <cite @c2003>>.\n',
    'c2.emd': '<meta type=book-part>\n<title | Two>\n</meta>\n\nCites <cite @a2001> then text<note | see <cite @never1>>.\n\n<bibliography references-from=@ch:c2 />\n',
  }, { before: '<bibliography | Works>\n\n', config: 'note-scope=document ' });
  assert.deepEqual(listOf(parts[0]), [], 'chapter one has no list');
  assert.deepEqual(citesOf(parts[1]), ['(1)'], 'Ash, by chapter two\'s list');
  assert.deepEqual(listOf(parts[1]), [['Ash', 'Birch']], 'chapter two\'s list holds its note\'s work');
  assert.deepEqual(listOf(back), [['Cedar', 'Ash', 'Birch']], 'the book\'s list holds every work, in the book\'s citing order');
  assert.deepEqual(citesOf(back), ['(1)', '(2)'], 'chapter one\'s note by the book\'s list (Cedar 1); chapter two\'s by its chapter\'s (Birch 2, the book\'s 3)');
});

test('a citation in a box\'s note counts where the note is marked (review 4)', () => {
  const r = render('First <cite @c2003>.\n\n<minipage #mp:box>\nIn the box<note | see <cite @a2001>> then <cite @never1>.\n</minipage>\n\nAfter <cite @a2001>.');
  // In the page: Cedar, the box's Birch, the box's note (Ash, at the box's foot), the last citation (Ash).
  assert.deepEqual(r.cites, ['(1)', '(3)', '(2)', '(2)']);
  assert.deepEqual(r.lists, [['Cedar', 'Ash', 'Birch']]);
});

const SMITHS = '<data>\n<library bibtex>\n' +
  '@article{sa, author={Smith, John}, title={First}, journal={J}, year={2020}}\n' +
  '@article{sb, author={Smith, John}, title={Second}, journal={J}, year={2020}}\n' +
  '@article{sc, author={Smith, Anne}, title={Third}, journal={J}, year={2019}}\n' +
  '</library>\n</data>\n';

test('an author-date style tells two works of one author and year apart in the citations, as the list does (review 5)', () => {
  const src = `<meta type=article>\n<title | Years>\n</meta>\n\nOne <cite @sa>, two <cite @sb>, three <cite @sc>.\n\n<bibliography />\n\n${SMITHS}`;
  const html = String(buildEnscribePipeline({ embedResources: false }).processSync(src));
  const cites = citesOf(html.slice(html.indexOf('<article-body'), html.indexOf('</article-body>')));
  assert.match(cites[0], /2020a/, cites.join(' | '));
  assert.match(cites[1], /2020b/, cites.join(' | '));
  const list = words(html.slice(html.indexOf('<bibliography'), html.indexOf('</bibliography>')));
  assert.match(list, /2020a\)?\.? First/, list);
  assert.match(list, /2020b\)?\.? Second/, list);
});

test('the citations are formatted over the data citation-js gives its other outputs, so a date reads as in the list (review 3)', () => {
  const lib = '<data>\n<library csl-json |\n[{"id": "flat", "type": "book", "title": "Flat", "author": [{"family": "Flat", "given": "Fe"}], "issued": {"date-parts": [2014, 3]}},\n' +
    ' {"id": "nul", "type": "book", "title": "Nul", "author": [{"family": "Nul", "given": "Ne"}], "issued": null},\n' +
    ' {"id": "oak", "type": "book", "title": "Oak", "author": [{"family": "Oak", "given": "Ob"}], "issued": {"date-parts": [[2010]]}}]\n>\n</data>\n';
  const src = `<meta type=article>\n<title | Dates>\n</meta>\n\nA <cite @oak>. B <cite @flat>. C <cite @nul>.\n\n${lib}`;
  const html = String(buildEnscribePipeline({ embedResources: false }).processSync(src));
  const cites = citesOf(html.slice(html.indexOf('<article-body'), html.indexOf('</article-body>')));
  assert.deepEqual(cites, ['(Oak, 2010)', '(Flat, 2014)', '(Nul, n.d.)']);
});

// #982: a list that holds every work (`references-from=library`) gives its other works to the citations' formatting too, so a citation
// tells two works of one author and year apart as the list does.
const TWINS = '<data>\n<library bibtex>\n' +
  '@book{smith2020a, author={Smith, John}, title={First book}, publisher={P}, year={2020}}\n' +
  '@book{smith2020b, author={Smith, John}, title={Second book}, publisher={P}, year={2020}}\n' +
  '@book{ash2001, author={Ash, Ana}, title={Rivers}, publisher={P}, year={2001}}\n' +
  '</library>\n</data>\n';
const twins = (body, style = 'apa') => {
  const src = `<meta type=article>\n<title | Twins>\n</meta>\n\n<config citation-style=${style} />\n\n${body}\n\n${TWINS}`;
  const html = String(buildEnscribePipeline({ embedResources: false }).processSync(src));
  const list = [...html.matchAll(/<bibliography[\s\S]*?<\/bibliography>/g)].map((m) => words(m[0])).join(' ');
  return { cites: citesOf(html.slice(html.indexOf('<article-body'), html.indexOf('</article-body>'))), list };
};

test('with a list of every work, a citation of one of two works of one author and year reads as the list does', () => {
  const r = twins('A <cite @smith2020a>.\n\n<bibliography references-from=library />');
  assert.ok(/Smith, J\. \(2020a\)\. First book/.test(r.list) && /Smith, J\. \(2020b\)\. Second book/.test(r.list), `the list: ${r.list}`);
  assert.deepEqual(r.cites, ['(Smith, 2020a)'], 'the citation names the same year as its work in the list');
});

test('with a list of the cited works, the one work of that year needs no letter', () => {
  const r = twins('A <cite @smith2020a>.\n\n<bibliography />');
  assert.deepEqual(r.cites, ['(Smith, 2020)']);
  assert.ok(/Smith, J\. \(2020\)\. First book/.test(r.list) && !/2020b/.test(r.list), `the list: ${r.list}`);
});

test('in a book, a list of every work gives letters to the citations outside every named place, and a chapter\'s list of its cited works none', () => {
  const children = {
    'c1.emd': '<meta type=book-part>\n<title | One>\n</meta>\n\nCites <cite @smith2020a>.\n\n<bibliography references-from=library />\n',
    'c2.emd': '<meta type=book-part>\n<title | Two>\n</meta>\n\nCites <cite @smith2020b>.\n\n<bibliography references-from=@ch:two />\n',
    'c3.emd': '<meta type=book-part>\n<title | Three>\n</meta>\n\nCites <cite @smith2020a>.\n',
  };
  const master = `<meta type=book>\n<title | B>\n</meta>\n\n<config citation-style=apa />\n\n<chapter src=c1.emd />\n<chapter #ch:two src=c2.emd />\n<chapter src=c3.emd />\n\n${TWINS}`;
  const proc = buildEnscribePipeline({ embedResources: false });
  const file = new VFile({ path: 'master.emd' });
  const tree = assembleMasterDocument({ source: master, readFile: (p) => children[p], resolve: (r) => r, parse: (src) => proc.parse(src) });
  const parts = String(proc.stringify(proc.runSync(tree, file), file)).split(/<book-part[ >]/).slice(1);
  assert.deepEqual(citesOf(parts[0]), ['(Smith, 2020a)'], 'chapter one, whose list holds both works');
  assert.deepEqual(citesOf(parts[1]), ['(Smith, 2020)'], 'chapter two, whose list holds its one work');
  assert.deepEqual(citesOf(parts[2]), ['(Smith, 2020a)'], 'chapter three, in no named place, worded against the list of every work');
});

test('a marker the page does not fill (in a box) adds no list, and the citation is worded against none', () => {
  // A list in a box is an example, and no list is added (reply 39-87): no list holds the second work, so the citation
  // needs no letter.
  const r = twins('A <cite @smith2020a>.\n\n<aside>\n<bibliography references-from=library />\n</aside>');
  assert.equal(r.list, '', `no list holds a work: ${r.list}`);
  assert.deepEqual(r.cites, ['(Smith, 2020)'], 'the citation names its year, with no letter');
});

const NAMESAKES = '<data>\n<library bibtex>\n' +
  '@book{smith2019j, author={Smith, Jane}, title={Tides}, publisher={P}, year={2019}}\n' +
  '@book{smith2019a, author={Smith, Alice}, title={Dunes}, publisher={P}, year={2019}}\n' +
  '</library>\n</data>\n';
/** The words of each citation of a document that cites as `cite` says, beside the list `list`, in `style`. */
const namesakes = (cite, list, style = 'apa') => {
  const src = `<meta type=article>\n<title | Namesakes>\n</meta>\n\n<config citation-style=${style} />\n\nA ${cite}.\n\n${list}\n\n${NAMESAKES}`;
  const html = String(buildEnscribePipeline({ embedResources: false }).processSync(src));
  return citesOf(html.slice(html.indexOf('<article-body'), html.indexOf('</article-body>')));
};

test('with a list of every work, a citation tells two authors of one name apart as the list does', () => {
  assert.deepEqual(namesakes('<cite @smith2019j>', '<bibliography references-from=library />'), ['(J. Smith, 2019)'], 'the list holds both Smiths');
  assert.deepEqual(namesakes('<cite @smith2019j>', '<bibliography />'), ['(Smith, 2019)'], 'the list holds one Smith');
});

// #863 words a narrative citation's authors in a numbered style by a second run, in the default style (narrative-numbered
// .test.js). That run sees the list's other works too, so the names read as apa reads them in a document with that list.
test('in a numbered style, a narrative citation tells two authors of one name apart as a list of every work does', () => {
  assert.deepEqual(namesakes('<cite style=narrative @smith2019j>', '<bibliography references-from=library />', 'vancouver'), ['J. Smith (1)'], 'the list holds both Smiths');
  assert.deepEqual(namesakes('<cite style=narrative @smith2019j>', '<bibliography />', 'vancouver'), ['Smith (1)'], 'the list holds one Smith');
});

test('in a book, a list of every work at the book\'s level gives letters to the citations outside the chapters, and each chapter\'s own list of its cited works none', () => {
  const children = { 'c1.emd': '<meta type=book-part>\n<title | One>\n</meta>\n\nCites <cite @smith2020a>.\n\n<bibliography references-from=@ch:one />\n' };
  const master = `<meta type=book>\n<title | B>\n</meta>\n\n<config citation-style=apa />\n\nOn the cover, <cite @smith2020b>.\n\n<chapter #ch:one src=c1.emd />\n\n<bibliography references-from=library />\n\n${TWINS}`;
  const proc = buildEnscribePipeline({ embedResources: false });
  const file = new VFile({ path: 'master.emd' });
  const tree = assembleMasterDocument({ source: master, readFile: (p) => children[p], resolve: (r) => r, parse: (src) => proc.parse(src) });
  // The page without its scripts: the hover preview's comments name a citation's tag.
  const html = String(proc.stringify(proc.runSync(tree, file), file)).replace(/<script[\s\S]*?<\/script>/g, '');
  const [cover, chapter] = html.split(/<book-part[ >]/);
  assert.deepEqual(citesOf(cover), ['(Smith, 2020b)'], 'the cover, worded against the book\'s list of every work');
  assert.deepEqual(citesOf(chapter), ['(Smith, 2020)'], 'the chapter, worded against its own list, which holds its one work');
});

// citation-js keeps one engine for each style, and the next run is given it with that run's data (interpreter.md, "A
// format error"). Here the engine fails once, made to for this test, when the bibliography step words a group.
test('when citeproc fails for a group, each citation shows its keys, and the next document is worded as before', () => {
  const engine = plugins.config.get('@csl').engine([], 'apa', 'en-US', 'html');
  const own = Object.getPrototypeOf(engine).rebuildProcessorState;
  engine.rebuildProcessorState = function (clusters, ...rest) {
    if (clusters.some((c) => String(c.citationID).startsWith('citation-'))) throw new Error('a fault made for the test');
    return own.call(this, clusters, ...rest);
  };
  let failed;
  try {
    failed = twins('A <cite @smith2020a>.\n\n<bibliography references-from=library />');
  } finally {
    delete engine.rebuildProcessorState;
  }
  assert.deepEqual(failed.cites, ['??cite-error: smith2020a??'], 'the failed group shows its keys');
  // The next document's library holds none of the first one's works: the engine must hold none of them either.
  assert.deepEqual(namesakes('<cite @smith2019j>', '<bibliography />'), ['(Smith, 2019)'], 'the next document');
});

test('in a numbered style, a list of every work leaves the cited works their numbers', () => {
  const r = twins('A <cite @ash2001>, then <cite @smith2020b>.\n\n<bibliography references-from=library />', 'vancouver');
  assert.deepEqual(r.cites, ['(1)', '(2)']);
});

export function run() {
  const failed = [];
  for (const [name, fn] of CASES) {
    try { fn(); console.log(`PASS: ${name}`); }
    catch (err) { failed.push(name); console.log(`FAIL: ${name}\n  ${String(err.message).split('\n').join('\n  ')}`); }
  }
  if (failed.length) throw new Error(`citation-numbering: ${failed.length} of ${CASES.length} cases failed`);
}
