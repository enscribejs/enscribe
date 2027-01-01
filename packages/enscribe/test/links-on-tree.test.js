// A link to a place on another page is written on the tree, by the place's owner, as the compile writes a link to a page
// by its name (design-page-from-its-own-tree-1.md, step 4; spec-internal-links.md, "A link to a place"): not by a pattern
// over the written page, which reads a place's id as the page writes it. So a cross-reference to `fig:r&d` in another
// chapter leads to that chapter's page, built, live and on a website (the note's row 7), as one to `fig:plain` does.
//
// Every input below was written for this test.
import assert from 'node:assert/strict';
import { VFile } from 'vfile';
import { buildEnscribePipeline, publishBookPages, publishBookPageBodies, buildLiveBook, renderLiveChapterView } from '../src/interpreter/index.js';

const BOOK = `<meta type=book>
<title | R and D>
</meta>

<chapter | One>

See <xref @fig:r&d> and <xref @fig:plain>.

<chapter | Two>

<fig #fig:r&d src=x.svg | Research and development.>

<fig #fig:plain src=y.svg | A plain one.>
`;

/** The addresses of a page's cross-references, as written. */
const xrefs = (html) => [...html.matchAll(/<a href="([^"]*)" class="xref"/g)].map((m) => m[1]);

function read() {
  const proc = buildEnscribePipeline({});
  const file = new VFile({ path: 'book.emd', value: BOOK });
  return { proc, file, numbered: proc.runSync(proc.parse(BOOK), file) };
}

export async function run() {
  {
    const { proc, file, numbered } = read();
    const pages = publishBookPages({ numbered, file, proc, defaultCss: '' });
    assert.deepEqual(xrefs(pages.get('one.html')), ['two.html#fig:r&#x26;d', 'two.html#fig:plain'],
      'built: both references lead to the other chapter\'s page, the one whose id holds an & too');
  }
  {
    const { proc, file, numbered } = read();
    const book = buildLiveBook({ numbered, file });
    const one = renderLiveChapterView(book, 0, { proc, file });
    assert.deepEqual(xrefs(one), ['?chapter=two#fig:r&#x26;d', '?chapter=two#fig:plain'],
      'live: both references lead to the other chapter, the one whose id holds an & too');
  }
  {
    const { proc, file, numbered } = read();
    const bodies = publishBookPageBodies({ numbered, file, proc });
    assert.deepEqual(xrefs(bodies.get('one.html').body), ['two.html#fig:r&#x26;d', 'two.html#fig:plain'],
      'on a website: both references lead to the other chapter\'s page');
  }
  console.log("PASS: links-on-tree — a reference to a place in another chapter leads to its page, built, live and on a website, also when the place's id holds an & (row 7)");
}
