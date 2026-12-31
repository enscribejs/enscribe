// A book's chapter page is written from the chapter's place in the tree the compiler wrote its page from, not cut out
// of the page's text (design-page-from-its-own-tree-1.md, step 1; #1128). So a `book-part` tag written as raw text in a
// chapter's words no longer ends, or empties, its page: the page holds every word of the chapter, as the book built as
// one page does.
//
// (A browser still reads such a raw tag as a tag, so on the page the words after it stand outside the chapter's element.
// That is how a raw tag of the vocabulary is passed through, which is its own matter; here the words are kept.)
//
// Every input below was written for this test.
import assert from 'node:assert/strict';
import { VFile } from 'vfile';
import { buildEnscribePipeline, publishBookPages } from '../src/interpreter/index.js';

const BOOK = `<meta type=book>
<title | A book of mine>
</meta>

<chapter | Rivers>

Words about rivers.

<chapter | Stray>

My words hold a stray closing tag </book-part> written as raw text, and go on after it.

These words come after the stray tag.

<chapter | Drawing>

A drawing of mine:

<svg | <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><desc>an opening <book-part> in a drawing's words</desc></svg>>

Words after the drawing.
`;

export async function run() {
  const proc = buildEnscribePipeline({ toc: true });
  const file = new VFile({ path: 'book.emd' });
  const numbered = proc.runSync(proc.parse(BOOK), file);
  const pages = publishBookPages({ numbered, file, proc, defaultCss: '' });
  const pageOf = (words) => [...pages.entries()].find(([name, html]) => name !== 'index.html' && html.includes(words));

  // The stray closing tag: the page of the chapter that holds it holds its words after it, and its last paragraph.
  {
    const page = pageOf('My words hold a stray closing tag');
    assert.ok(page, 'a page holds the chapter with the stray tag');
    assert.ok(page[1].includes('and go on after it.'), `${page[0]}: the words after the stray tag are on the page`);
    assert.ok(page[1].includes('These words come after the stray tag.'), `${page[0]}: the paragraph after it is on the page`);
  }
  // The opening tag in a drawing's words: the page of that chapter is not empty, and holds its words after the drawing.
  {
    const page = pageOf('A drawing of mine:');
    assert.ok(page, 'a page holds the chapter with the drawing (it is not empty)');
    assert.ok(page[1].includes('Words after the drawing.'), `${page[0]}: the words after the drawing are on the page`);
  }
  console.log("PASS: #1128 — a chapter's page is written from its place in the tree: a raw book-part tag in its words neither ends nor empties it");
}
