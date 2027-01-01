// A list of references with a title of its own, <bibliography | Cited Works>: its title element, a section of its own,
// no number unless +numbered, listed unless -listed, a part of its own at a book's level; and a list written in a table's
// cell, which the run names (notes/specs/interpreter.md §3.12, "A titled list", "A list written in a table's cell";
// design-list-title-2.md, accepted in reply 39-92; list-title-titled, reply 39-96; #1090). Every input here was
// written for this test.

import assert from 'node:assert/strict';
import { VFile } from 'vfile';
import { buildEnscribePipeline, readHtmlDocument, buildRenderingPipeline } from '../src/interpreter/index.js';

const LIBRARY = `<data>
<library format=bibtex>
@book{otter2020, author = {Rivera, Ana}, title = {Otters at Night}, publisher = {River Press}, year = {2020}}
@book{heron2021, author = {Hale, Bo}, title = {Herons by Day}, publisher = {Marsh Press}, year = {2021}}
</library>
</data>`;
/** A document rendered: its page and its messages for one rule, as `source:rule`. */
function render(body) {
  const file = buildEnscribePipeline({ embedResources: false }).processSync(`${body}\n\n${LIBRARY}`);
  return { h: String(file), said: (rule) => file.messages.filter((m) => `${m.source}:${m.ruleId}` === rule).map((m) => String(m.reason)) };
}
const html = (body) => render(body).h;
const NUMBERED = '<config number-sections=true />\n\n';
const TOC = '<config toc=true />\n\n';

/** The document's outline: each section and each list, with its title (number included) and its heading's tag, and
 *  for a list the keys it holds, indented by how deep each stands. A list with no title shows `LIST keys`. */
function outline(h) {
  const start = Math.max(h.lastIndexOf('<article>'), h.lastIndexOf('<book>'));
  const doc = h.slice(start);
  const out = [];
  let depth = 0;
  const TITLE = /<(section|sub-section|sub-sub-section|bibliography|book-part)-title>\s*<(h\d)>([\s\S]*?)<\/h\d>/y;
  for (const m of doc.matchAll(/<(\/?)(section|sub-section|sub-sub-section|bibliography|book-part)(?=[\s>])[^>]*>/g)) {
    if (m[1]) { depth -= 1; continue; }
    const at = m.index + m[0].length;
    const rest = doc.slice(at).replace(/^\s+/, '');
    TITLE.lastIndex = 0;
    const t = TITLE.exec(rest);
    const title = t ? ` "${t[3].replace(/<\/section-number>/g, ' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()}" ${t[2]}` : '';
    if (m[2] === 'bibliography') {
      const end = doc.indexOf('</bibliography>', at);
      const keys = [...doc.slice(at, end).matchAll(/data-csl-entry-id="([^"]+)"/g)].map((k) => k[1]).join(',');
      out.push(`${'  '.repeat(depth)}LIST${title} ${keys}`);
    } else {
      const type = /book-part-type="([^"]+)"/.exec(m[0])?.[1];
      out.push(`${'  '.repeat(depth)}${m[2]}${type ? `[${type}]` : ''}${title}`);
    }
    depth += 1;
  }
  return out;
}
/** The words the page's contents list, in order. */
const contents = (h) => {
  const nav = /<nav class="enscribe-contents"[^>]*>([\s\S]*?)<\/nav>/.exec(h)?.[1] ?? '';
  return [...nav.matchAll(/<li>\s*<a [^>]*>([\s\S]*?)<\/a>/g)].map((a) => a[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
};

export function run() {
  {
    // The list's own content is its title: a section of its own, at the end of the article, with no number.
    const h = html(`${NUMBERED}<# Alpha #>\n\nOtters fish <cite @otter2020>.\n\n<bibliography | Cited Works>`);
    assert.deepEqual(outline(h), ['section "1 Alpha" h2', 'LIST "Cited Works" h2 otter2020'],
      `a titled list holds its title, at a section's level, with no number: ${JSON.stringify(outline(h))}`);
    assert.match(h, /<bibliography id="sec:cited-works">\s*<bibliography-title>\s*<h2>Cited Works<\/h2>/, 'the title element opens the list');
    console.log('PASS: a titled list holds its title element, at a section\'s level, with no number');
  }
  {
    // The long form is the same list.
    const pipe = outline(html('<# Alpha #>\n\nOtters fish <cite @otter2020>.\n\n<bibliography | Cited Works>'));
    const long = outline(html('<# Alpha #>\n\nOtters fish <cite @otter2020>.\n\n<bibliography>Cited Works</bibliography>'));
    assert.deepEqual(long, pipe, `the long form gives the same list: ${JSON.stringify(long)}`);
    console.log('PASS: a titled list written in the long form is the same list');
  }
  {
    // A titled list is a section of its own: it ends the section before it, and holds what follows up to the next
    // heading of its depth. Under a heading with no number, nothing is numbered.
    const h = html(`${NUMBERED}<# Alpha #>\n\nOtters fish <cite @otter2020>.\n\n<bibliography | Cited Works>\n\nA note on the works.\n\n<## Archives ##>\n\nKept in a river.\n\n<# Bravo #>\n\nEnd.`);
    assert.deepEqual(outline(h), ['section "1 Alpha" h2', 'LIST "Cited Works" h2 otter2020', '  sub-section "Archives" h3', 'section "2 Bravo" h2'],
      `the titled list stands beside Alpha and holds its subsection; Bravo is 2: ${JSON.stringify(outline(h))}`);
    const list = h.slice(h.indexOf('<bibliography '), h.indexOf('</bibliography>'));
    assert.ok(list.includes('A note on the works.') && list.indexOf('csl-entry') < list.indexOf('A note on the works.'),
      'what follows the list stands in it, after its works');
    console.log('PASS: a titled list is a section of its own: it holds what follows, and its subsection has no number');
  }
  {
    // +numbered: the title takes the next number, and what it holds is numbered under it.
    const h = html(`${NUMBERED}<# Alpha #>\n\nOtters fish <cite @otter2020>.\n\n<bibliography +numbered | Cited Works>\n\n<## Archives ##>\n\nKept.`);
    assert.deepEqual(outline(h), ['section "1 Alpha" h2', 'LIST "2 Cited Works" h2 otter2020', '  sub-section "2.1 Archives" h3'],
      `+numbered numbers the title and what it holds: ${JSON.stringify(outline(h))}`);
    console.log('PASS: +numbered gives a titled list the next number, and its subsection 2.1');
  }
  {
    // The contents list a titled list's title, unless -listed; a bare list is not a heading.
    const listed = contents(html(`${TOC}<# Alpha #>\n\nOtters fish <cite @otter2020>.\n\n<bibliography | Cited Works>`));
    const unlisted = contents(html(`${TOC}<# Alpha #>\n\nOtters fish <cite @otter2020>.\n\n<bibliography -listed | Cited Works>`));
    const bare = contents(html(`${TOC}<# Alpha #>\n\nOtters fish <cite @otter2020>.\n\n<bibliography />`));
    assert.deepEqual([listed, unlisted, bare], [['Alpha', 'Cited Works'], ['Alpha'], ['Alpha']],
      `the contents list a titled list, not one marked -listed, nor a bare one: ${JSON.stringify([listed, unlisted, bare])}`);
    console.log('PASS: the contents list a titled list\'s title, unless -listed; a bare list is not listed');
  }
  {
    // Its heading has an address made from its words, as any heading's.
    const h = html('<# Alpha #>\n\nOtters fish <cite @otter2020>.\n\n<bibliography | Cited Works>');
    assert.match(h, /<bibliography id="sec:cited-works">/, `the list takes an address from its title: ${(h.match(/<bibliography[^>]*>/) ?? [''])[0]}`);
    console.log('PASS: a titled list takes an address from its title, as a heading does');
  }
  {
    // In a chapter's own text, a titled list is a section of the chapter. (A list at the end of the book's last chapter
    // closes the book and is the book's list, a rule kept until the book's part of design-list-title-2.md.)
    const h = html('<meta type=book>\n<title | B>\n</meta>\n\n<chapter | One>\n\nOtters fish <cite @otter2020>.\n\n<bibliography | Cited Works>\n\n<chapter | Two>\n\nHerons fish.');
    const o = outline(h);
    assert.ok(o.includes('  LIST "Cited Works" h3 otter2020'), `in a chapter, a titled list is a section of the chapter: ${JSON.stringify(o)}`);
    console.log('PASS: a titled list in a chapter\'s own text is a section of the chapter');
  }
  {
    // At a book's own level (here before the first part), a titled list is a part of its own, of the type bibliography,
    // titled by the list. (After the last chapter of a book in one file, it is that chapter's text: a section of it.)
    const h = html('<meta type=book>\n<title | B>\n</meta>\n\n<bibliography | Cited Works>\n\nWords after the list.\n\n<chapter | One>\n\nOtters fish <cite @otter2020>.\n\n<chapter | Two>\n\nHerons fish <cite @heron2021>.');
    assert.match(h, /<book-part book-part-type="bibliography"[^>]*>\s*<title-block>\s*<book-part-title>\s*<h2>Cited Works<\/h2>/,
      `the book's list stands in a part of the type bibliography, titled Cited Works: ${(h.match(/<book-part book-part-type="[^"]*"[\s\S]{0,200}/) ?? [''])[0]}`);
    console.log('PASS: a titled list at a book\'s own level is a part of its own, of the type bibliography, titled by the list');
  }
  {
    // The eHTML form: the author's <emd-title> is the list's own title.
    const text = '<emd-article>\n<emd-section><emd-title>Alpha</emd-title>\n<p>Otters fish <emd-cite keys="otter2020"></emd-cite>.</p>\n</emd-section>\n<emd-bibliography><emd-title>Cited Works</emd-title></emd-bibliography>\n<emd-data><emd-library format="bibtex">@book{otter2020, author = {Rivera, Ana}, title = {Otters at Night}, publisher = {River Press}, year = {2020}}</emd-library></emd-data>\n</emd-article>\n';
    const file = new VFile({ path: 'titled.html', value: text });
    const { tree } = readHtmlDocument(text, { file });
    const proc = buildRenderingPipeline({});
    const h = String(proc.stringify(proc.runSync(tree, file), file));
    assert.match(h, /<bibliography-title>\s*<h2>Cited Works<\/h2>/, `an <emd-title> in <emd-bibliography> is the list's title: ${(h.match(/<bibliography[\s\S]{0,160}/) ?? [''])[0]}`);
    console.log('PASS: eHTML\'s <emd-bibliography><emd-title> is a titled list');
  }
  {
    // Review: +numbered on a titled list written at the end, which is back matter: the next number after the body's.
    const h = html(`${NUMBERED}<# Alpha #>\n\nOtters fish <cite @otter2020>.\n\n<bibliography +numbered | Cited Works>`);
    assert.deepEqual(outline(h), ['section "1 Alpha" h2', 'LIST "2 Cited Works" h2 otter2020'],
      `a titled list at the end takes the next number with +numbered: ${JSON.stringify(outline(h))}`);
    console.log('PASS: review — +numbered numbers a titled list at the end of an article, after the body\'s sections');
  }
  {
    // Review: a titled list in a line of text cannot open a section; its title is shown over its works, and the run says so.
    const { h, said } = render('<# Alpha #>\n\nOtters fish <cite @otter2020>, as listed <bibliography | Cited Works> above.');
    assert.equal(said('bibliography:title-in-line').length, 1, 'the run says once that the list is not a section');
    const list = h.slice(h.indexOf('<bibliography '), h.indexOf('</bibliography>'));
    assert.ok(/^<bibliography id="sec:cited-works">\s*<bibliography-title>\s*<h\d>Cited Works<\/h\d>/.test(list) && list.indexOf('Cited Works') < list.indexOf('csl-entry'),
      `the title stands over the works, with its address: ${list.slice(0, 200)}`);
    console.log('PASS: review — a titled list in a line of text shows its title over its works, and the run says it is not a section');
  }
  {
    // Review: a minipage removes every list, and keeps what a titled list holds after its works.
    const h = html('<minipage | Box words <cite @otter2020>.\n\n<bibliography | Works>\n\nA paragraph after.\n>\n\n<bibliography />');
    assert.ok(h.includes('A paragraph after.'), 'what the titled list held stays in the box');
    console.log('PASS: review — a minipage keeps what a titled list it removes held');
  }
  {
    // #1090: a list written in a table's cell is not filled, and the run says so; the no-list warning is not given.
    const { h, said } = render('Otters fish <cite @otter2020>.\n\n| What | Where |\n|---|---|\n| The works | <bibliography /> |');
    assert.equal(said('bibliography:in-a-cell').length, 1, 'the run says once that a list cannot stand in a cell');
    assert.match(said('bibliography:in-a-cell')[0], /^bibliography: A list of references cannot stand in a table's cell, so the cell shows none\. To show the list, write <bibliography \/> outside the table\.$/);
    assert.equal(said('bibliography:no-list').length, 0, 'the warning for a document with no list is not given');
    const body = h.slice(h.indexOf('<article-body'));
    const table = body.slice(body.indexOf('<table'), body.indexOf('</table>'));
    // The cell shows a page warning where the list was written, and no entry (both channels; comment 19 of #958).
    assert.ok(table.includes('??tag: &#x3C;bibliography /> — a list of references cannot stand in a table\'s cell') && !/csl-entry/.test(table), `the cell shows the mark and no entry: ${table.slice(0, 400)}`);
    console.log('PASS: #1090 — a list in a table cell is named once, and the no-list warning is not given');
  }
  {
    // The gone setting points at the list's own title.
    const { said } = render('<config bibliography-heading="Works cited" />\n\nOtters fish <cite @otter2020>.\n\n<bibliography />');
    assert.deepEqual(said('normalize-to-canonical:gone-config-kwarg'),
      ['The setting bibliography-heading is gone: a list of references has a heading only when you write its title on the list, such as <bibliography | References>.']);
    console.log('PASS: the gone setting bibliography-heading says to write the title on the list');
  }
}
