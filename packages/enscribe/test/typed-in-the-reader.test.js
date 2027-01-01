// A tag with no meaning where it stands is shown as typed by the reader, and only there (design-typed-in-the-reader-1,
// accepted in reply 111 to session 42; shorthand-syntax.md, "What each place reads"). `<article>`, `<book>` and the regions
// Enscribe makes are read by no place (`source_position: none`), wherever they are written, with one sentence each, and
// the words after them are read where they stand; the closing tag of an opener the reader showed as typed says nothing of
// its own. A `<title>` stands only in a tag that names it, a `<meta>`, so one at the top of a file is not read, before a
// part's tag or after it; a `<book-part-title>` counts as a `<title>` in a `<meta>`, which holds one. And a `<book-part>`
// other than an appendix in an article is shown as typed and said, and the article is made as any article (reply 112).
// Every input is written for this test.

import assert from 'node:assert/strict';
import { buildEnscribePipeline } from '../src/interpreter/index.js';

const render = (src) => {
  const file = buildEnscribePipeline({}).processSync(src);
  return { html: String(file), messages: file.messages.map((m) => m.reason) };
};
const lines = (...rows) => rows.join('\n');
const sayingOf = (messages, pattern) => messages.filter((m) => pattern.test(m));

export async function run() {
  // ── <article> written around words, at the top of a file: both tags shown as typed, one sentence, the words read where
  //    they stand (a section there is the document's section) ──
  {
    const { html, messages } = render(lines('<meta article>', '<title | Tea>', '</meta>', '', '<article>', '', '# Brewing', '',
      'Steep it for three minutes.', '', '</article>', ''));
    assert.ok(html.includes('&#x3C;article>') && html.includes('&#x3C;/article>'), `both tags are shown as typed: ${html}`);
    assert.match(html, /<article-body>[\s\S]*<section[^>]*>[\s\S]*Brewing[\s\S]*Steep it/, `the section is the document's: ${html}`);
    assert.deepEqual(sayingOf(messages, /article/), ['article — not read; shown as typed. Write <meta article> instead.'],
      `one sentence, the opener's; the closer says nothing: ${messages}`);
    console.log('PASS: <article> around words: both tags shown as typed, said once, the words read where they stand');
  }

  // ── <article | Tea>, at the top, in a section written over lines, in a list item, in a line: one sentence each, the same ──
  {
    const cases = {
      top: lines('<meta article>', '<title | Leaves>', '</meta>', '', '<article | Tea>', '', 'Words.'),
      section: lines('<meta article>', '<title | Leaves>', '</meta>', '', '<section>', '<article | Tea>', '</section>', '', 'Words.'),
      item: lines('<meta article>', '<title | Leaves>', '</meta>', '', '- <article | Tea>', '', 'Words.'),
      line: lines('<meta article>', '<title | Leaves>', '</meta>', '', 'Before <article | Tea> after.'),
    };
    for (const [where, src] of Object.entries(cases)) {
      const { html, messages } = render(src);
      assert.ok(html.includes('&#x3C;article | Tea>'), `${where}: shown as typed, its words with it: ${html}`);
      assert.deepEqual(sayingOf(messages, /article/), ['article — not read; shown as typed. Write <meta article> instead.'], `${where}: ${messages}`);
      assert.match(html, /<h1[^>]*>Leaves/, `${where}: the title is the <meta>'s`);
    }
    console.log('PASS: <article | Tea> at the top, in a section, in a list item and in a line: the one sentence each');
  }

  // ── <book> around a chapter, in a book: the chapter is the book's ──
  {
    const { html, messages } = render(lines('<meta book>', '<title | Herons>', '</meta>', '', '<book>', '', '<chapter | Wading>', '',
      'Herons wade in the shallows.', '', '</book>', ''));
    assert.match(html, /<book-body>[\s\S]*<book-part book-part-type="chapter"[\s\S]*Wading[\s\S]*Herons wade/, `the chapter is the book's: ${html}`);
    assert.deepEqual(sayingOf(messages, /\bbook\b/), ['book — not read; shown as typed. Write <meta book> instead.'], `${messages}`);
    console.log('PASS: <book> around a chapter: the chapter is the book\'s, said once');
  }

  // ── a region an author writes: shown as typed, and Enscribe makes it ──
  {
    const { html, messages } = render(lines('<meta article>', '<title | Tea>', '</meta>', '', '<article-body>', '', 'Words of the body.', '',
      '</article-body>', ''));
    assert.ok(html.includes('&#x3C;article-body>') && html.includes('&#x3C;/article-body>'), `shown as typed: ${html}`);
    assert.ok(html.includes('Words of the body.'), 'its words are read');
    assert.deepEqual(sayingOf(messages, /article-body/), ['article-body — not read; shown as typed. Enscribe makes <article-body> itself.'], `${messages}`);
    console.log('PASS: a region an author writes is shown as typed, said once');
  }

  // ── a <title> at the top of a file, before a part and after one: not read, the reader's one sentence ──
  {
    const titleSentence = 'title — not read at the top of the file; shown as typed. A <title> stands only in a tag that holds it.';
    const before = render(lines('<meta article>', '</meta>', '', '<title | Tea>', '', 'Words.'));
    assert.ok(before.html.includes('&#x3C;title | Tea>'), `before a part: shown as typed: ${before.html}`);
    assert.deepEqual(sayingOf(before.messages, /title/), [titleSentence], `${before.messages}`);
    const after = render(lines('<meta book>', '<title | Herons>', '</meta>', '', '<chapter #ch:a />', '', '<title | Wading>', '', 'Herons wade.'));
    assert.ok(after.html.includes('&#x3C;title | Wading>'), `after a chapter's tag: shown as typed: ${after.html}`);
    assert.doesNotMatch(after.html, /<h2[^>]*>Wading/, 'it does not title the chapter');
    assert.deepEqual(sayingOf(after.messages, /title/), [titleSentence], `${after.messages}`);
    console.log('PASS: a <title> at the top of a file, before a part\'s tag and after one, is shown as typed with the reader\'s sentence');
  }

  // ── a <title> and a <book-part-title> in one <meta>: one title, the second shown as typed ──
  {
    const { html, messages } = render(lines('<meta article>', '<title | Tea>', '<book-part-title | Leaves>', '</meta>', '', 'Words.'));
    assert.match(html, /<h1[^>]*>Tea/, 'the first stands');
    assert.doesNotMatch(html, /<h[1-6][^>]*>Leaves/, `the second is no heading: ${html}`);
    assert.ok(html.includes('&#x3C;book-part-title | Leaves>'), 'it is shown as typed');
    assert.deepEqual(sayingOf(messages, /title/), ['book-part-title — a second <title> inside <meta>; shown as typed. A <meta> holds one <title>.'], `${messages}`);
    console.log('PASS: a <title> and a <book-part-title> in one <meta> are one title; the second is shown as typed');
  }

  // ── a second <meta> at the top of a file: shown as typed with its closer, one sentence ──
  {
    const { messages } = render(lines('<meta article>', '<title | Shores>', '</meta>', '', 'Opening words.', '', '<meta>', '<author | Ada Quill>', '</meta>', '',
      'More words.'));
    assert.deepEqual(sayingOf(messages, /meta/), ['meta — a second <meta> at the top of the file; shown as typed. A file holds one <meta>.'],
      `the closer says nothing of its own: ${messages}`);
    console.log('PASS: a second <meta> and its closer: shown as typed, said once');
  }

  // ── an <article> in a box: shown as typed; its sentence is lost with the box's own run, as every sentence the reader says
  //    in a box is (#958, its line for a box: a <config> or a <caption> there is not said either) ──
  {
    const { html, messages } = render(lines('<meta article>', '<title | Tea>', '</meta>', '', '<minipage>', '<article | Leaves>', '</minipage>', ''));
    assert.ok(html.includes('&#x3C;article | Leaves>'), `shown as typed in the box: ${html}`);
    assert.deepEqual(sayingOf(messages, /article/), [], `not said yet (#958): ${messages}`);
    console.log('PASS: an <article> in a box is shown as typed (its sentence waits for #958)');
  }

  // ── a <book-part> other than an appendix in an article: the article is made as any article, the part shown as typed and
  //    said where it stands (reply 112); an appendix part stands in the article's back, as before (#100) ──
  {
    const { html, messages } = render(lines('<meta article>', '<title | Shores>', '</meta>', '', 'Opening.', '', '<book-part type=chapter | K>', '', 'More.'));
    assert.match(html, /<article[\s>][\s\S]*<article-body>[\s\S]*Opening\.[\s\S]*&#x3C;book-part type=chapter \| K>[\s\S]*More\./, `the article is made, the part shown as typed: ${html}`);
    assert.doesNotMatch(html, /<book-part[\s>]/, 'no part is made');
    assert.deepEqual(sayingOf(messages, /book-part/), ['book-part — not read in an article; shown as typed. Only a book holds a chapter: <meta book>.'], `${messages}`);
    const appendix = render(lines('<meta article>', '<title | Shores>', '</meta>', '', 'Opening.', '', '<book-part type=appendix | K>', '', 'More.'));
    assert.match(appendix.html, /<article-back>[\s\S]*<book-part book-part-type="appendix"/, 'an appendix stands in the back');
    assert.deepEqual(sayingOf(appendix.messages, /book-part/), [], 'and nothing is said of it');
    console.log('PASS: a <book-part> other than an appendix in an article: the article is made, the part shown as typed and said');
  }
}
