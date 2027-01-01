// The cover of a book built as pages is written from the book's own front part, its <meta> with it, by the one compile of
// it (design-page-from-its-own-tree-1.md, step 6, row 6; book-navigation.md, "One maker of a book's pages, built and
// live"): it shows the book's title block as the book built as one page does (title, subtitle, authors), and the
// licence the <meta> gives, at its end. Built, live, and as a website's book page.
//
// Every input below was written for this test.
import assert from 'node:assert/strict';
import { VFile } from 'vfile';
import { buildEnscribePipeline, publishBookPages, publishBookPageBodies, buildLiveBook, renderLiveCoverView } from '../src/interpreter/index.js';

const BOOK = `<meta type=book>
<title | How the shop began>
<subtitle | A short history>
<author | Ann Doe>
<license | CC BY 4.0>
</meta>

Some words before the first chapter.

<chapter | The first boat>

The shop began with one boat.
`;

function read() {
  const proc = buildEnscribePipeline({});
  const file = new VFile({ path: 'book.emd', value: BOOK });
  return { proc, file, numbered: proc.runSync(proc.parse(BOOK), file) };
}

/** What a cover shows of the book's title block and licence, in the order it shows them. */
function shown(html) {
  const at = (words) => html.indexOf(words);
  return {
    titleBlock: /<title-block\b[^>]*>[\s\S]*<h1>How the shop began<\/h1>[\s\S]*<book-subtitle>A short history<\/book-subtitle>[\s\S]*<name>Ann Doe<\/name>[\s\S]*<\/title-block>/.test(html),
    licence: /<license>CC BY 4\.0<\/license>/.test(html),
    order: at('How the shop began</h1>') < at('Some words before the first chapter.') && at('Some words before the first chapter.') < at('CC BY 4.0'),
  };
}

export async function run() {
  const want = { titleBlock: true, licence: true, order: true };
  {
    const { proc, file, numbered } = read();
    const cover = publishBookPages({ numbered, file, proc, defaultCss: '' }).get('index.html');
    assert.deepEqual(shown(cover), want, 'built: the cover shows the title block, the words, then the licence');
  }
  {
    const { proc, file, numbered } = read();
    const cover = renderLiveCoverView(buildLiveBook({ numbered, file }), { proc, file });
    assert.deepEqual(shown(cover), want, 'live: the cover shows the title block, the words, then the licence');
  }
  {
    const { proc, file, numbered } = read();
    const cover = publishBookPageBodies({ numbered, file, proc }).get('index.html').body;
    assert.deepEqual(shown(cover), want, "a website's book: the cover shows the title block, the words, then the licence");
  }
  console.log("PASS: cover-title-block — a book's cover shows its title block (title, subtitle, author) and its licence, as the book built as one page does, built, live and on a website (row 6)");
}
