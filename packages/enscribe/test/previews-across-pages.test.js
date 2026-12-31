// A chapter's page carries, hidden after the chapter, the entries of the book's lists for the works it cites and does not
// list itself (book-navigation.md, "What a chapter's page carries"; design-page-from-its-own-tree-1.md, step 3; #1107).
// So a citation's preview shows the work on every page, as Quarto's chapter page does, built, live and on a website. A
// chapter that cites nothing carries none, and the chapter's own words are unchanged: the entries stand after it.
//
// Every input below was written for this test.
import assert from 'node:assert/strict';
import { VFile } from 'vfile';
import {
  buildEnscribePipeline, publishBookPages, publishBookPageBodies, buildLiveBook, renderLiveChapterView,
} from '../src/interpreter/index.js';

const BOOK = `<meta type=book>
<title | A cited book>
</meta>

<chapter | Rivers>

Rivers run to the sea <cite @doe2020>.

<chapter | Plains>

Plains lie flat.

<minipage #mp:plain |
A box of mine cites <cite @roe2021>.
>

<chapter | Hills>

Hills stand still <cite @doe2020>.

<bibliography | References />

<data>
<library format=bibtex |
@book{doe2020, author={Doe, Jo}, title={A River Book}, publisher={P}, year={2020}}
@book{roe2021, author={Roe, Al}, title={A Plain Book}, publisher={P}, year={2021}}
>
</data>
`;

const ENTRY = 'data-csl-entry-id="doe2020"';
const BOXED = 'data-csl-entry-id="roe2021"';
const count = (text, part) => text.split(part).length - 1;
/** What a page holds from the hidden list it carries after its chapter on, or null when it carries none. */
const HIDDEN = '<div class="csl-bib-body enscribe-cited-here" hidden>';
const hiddenList = (html) => (html.includes(HIDDEN) ? html.slice(html.indexOf(HIDDEN)) : null);

function read(options = {}) {
  const proc = buildEnscribePipeline(options);
  const file = new VFile({ path: 'book.emd', value: BOOK });
  return { proc, file, numbered: proc.runSync(proc.parse(BOOK), file) };
}

export async function run() {
  // Built as pages.
  {
    const { proc, file, numbered } = read();
    const pages = publishBookPages({ numbered, file, proc, defaultCss: '' });
    const pageOf = (words) => [...pages.entries()].find(([, html]) => html.includes(words));
    const [riversName, rivers] = pageOf('Rivers run to the sea');
    const [plainsName, plains] = pageOf('Plains lie flat.');
    const [hillsName, hills] = pageOf('Hills stand still');
    assert.equal(count(rivers, ENTRY), 1, `${riversName}: the page carries the entry its citation names, once`);
    assert.ok(hiddenList(rivers)?.includes(ENTRY), `${riversName}: the entry stands in a hidden list after the chapter`);
    assert.ok(rivers.indexOf('</book-part>') < rivers.indexOf(ENTRY), `${riversName}: after the chapter, whose own words are unchanged`);
    assert.ok(hiddenList(rivers).includes('id="ref-doe2020"'), `${riversName}: with the id the citation names (data-refs)`);
    assert.equal(count(rivers, BOXED), 0, `${riversName}: it carries no entry of a work it does not cite`);
    assert.equal(count(plains, ENTRY), 0, `${plainsName}: a chapter that does not cite a work carries no entry of it`);
    assert.equal(count(plains, BOXED), 1, `${plainsName}: a citation in a box brings its entry, once`);
    assert.ok(hiddenList(plains)?.includes(BOXED), `${plainsName}: in the hidden list`);
    assert.equal(count(hills, ENTRY), 1, `${hillsName}: the chapter that cites a work its own list holds lists it once`);
    assert.equal(hiddenList(hills), null, `${hillsName}: and carries no hidden list`);
  }

  // Live.
  {
    const { proc, file, numbered } = read({ hoverPreviewMode: 'link' });
    const book = buildLiveBook({ numbered, file });
    const views = book.parts.map((part, i) => renderLiveChapterView(book, i, { proc, file }));
    const rivers = views.find((view) => view.includes('Rivers run to the sea'));
    const plains = views.find((view) => view.includes('Plains lie flat.'));
    assert.equal(count(rivers, ENTRY), 1, 'live, Rivers: the view carries the entry its citation names, once');
    assert.ok(hiddenList(rivers)?.includes(ENTRY), 'live, Rivers: in a hidden list');
    assert.equal(count(plains, ENTRY), 0, 'live, Plains: a chapter that does not cite a work carries no entry of it');
    assert.equal(count(plains, BOXED), 1, 'live, Plains: a citation in a box brings its entry, once');
  }

  // On a website.
  {
    const { proc, file, numbered } = read();
    const bodies = publishBookPageBodies({ numbered, file, proc });
    const bodyOf = (words) => [...bodies.values()].find((entry) => entry.body?.includes(words))?.body;
    assert.equal(count(bodyOf('Rivers run to the sea'), ENTRY), 1, 'website, Rivers: the page carries the entry its citation names, once');
    assert.equal(count(bodyOf('Plains lie flat.'), ENTRY), 0, 'website, Plains: a chapter that does not cite a work carries no entry of it');
  }
  console.log("PASS: #1107 — a chapter's page carries, hidden after the chapter, the entries its citations name from the book's lists, built, live and on a website; a citation in a box too; none of a work the chapter does not cite, and none on the chapter whose own list holds the work");
}
