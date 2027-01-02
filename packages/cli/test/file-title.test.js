// A file's own title, and a website page's fixed name, are its title block's: the `<meta>` at the top of the file
// (title.md, "Semantic intent"; website.md, "Page identity"; design-file-title-one-reader-1.md; #1117, #1118), through
// the commands an author types.
//
// Covers:
//   - a file with no title of its own, holding a box with a title, a box whose `<title>` is written inside it and a
//     figure with a title, is named by its file on its page's tab, rendered alone and built live (#1117)
//   - a website's page with no title of its own, holding a box with a title, is named by its menu label (#1117), and a
//     page that shows `<meta slug=…>` in a code block and in a code span keeps its own name (#1118)
//   - a Quarto file with no title, holding a callout with a title, is named by its file when imported (#1117; needs
//     Pandoc, skipped and named without it)
//   - the title block's title is read wherever it is written in the `<meta>`: on a line with an `<author>`, as `title=`,
//     or as a part's own `<book-part-title>`, which the page already shows as its heading; on a line with a `<date>`, the
//     page shows it too, and so does a chapter whose file writes it so
//   - the title block's `slug` is the page's name, and a quoted one with a space is read whole
//   - a title is written in the `<meta>` and only there (Ariel, 31 December 2026; reply 42-105): a `<title>` outside
//     it, at the top of the file, lower down at the top level, at the top of a book, or brought there by an include, is
//     shown as typed and said, and the tab does not repeat it; `<article | …>` and `<book | …>` give no title, and every
//     `<article>` and `<book>` an author writes is shown as typed, said once (reply 42-106); a part titled by its entry
//     and by its own file's `<meta>` keeps the entry's, and its file's is shown as typed and said; a second `<title>` in
//     the `<meta>` is shown as typed and said (session 41's `once`)
//   - with no title the tab says the file's name without its ending, rendered alone, built live and on a built site; with
//     no file, `Enscribe Document`; a website with no title shows no title in its bar, built and live
//
// Every input is written here.

import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { settlePageNames, buildEnscribePipeline } from '@enscribejs/enscribe';
import { VFile } from 'vfile';
import { pandocVersion } from '../src/pandoc-import.js';

const CLI = join(import.meta.dirname, '..', 'bin', 'enscribe.js');

function folderOf(files) {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-file-title-'));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}

const enscribe = (...args) => {
  const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' } });
  return { code: r.status, out: r.stdout, err: r.stderr };
};

// The `href` of the link with these words.
const hrefOf = (html, words) => html.match(new RegExp(`<a [^>]*href="([^"]*)"[^>]*>${words}</a>`))?.[1];
// The page's tab: the words of its `<title>` in the head.
const tabOf = (html) => html.match(/<title>([^<]*)<\/title>/)?.[1];

// A file with no title of its own: a box with a title, a box with its `<title>` written inside it, and a figure with a
// title (#1117's input). A picture file stands beside it.
const BIRDS = [
  'Words before the boxes.', '',
  '<aside title="A box of herons" | Words in a box.>', '',
  '<aside>', '<title | A box with its own title>', '', 'Words in the second box.', '</aside>', '',
  '<figure #fig:heron src=heron.png title="A grey heron" | A heron at the shore.>', '',
  'Words after.', '',
].join('\n');
const PNG = 'not a picture, only a file that is there';

export async function run_tests() {
  let passed = 0;
  const failures = [];
  const skipped = [];
  const block = async (name, body) => {
    try { await body(); passed++; } catch (e) { failures.push(`${name}: ${e?.message ?? e}`); }
  };

  await block('A file with no title of its own is named by its file, not by a box\'s or a figure\'s title (#1117)', () => {
    const dir = folderOf({ 'birds.emd': BIRDS, 'heron.png': PNG });
    try {
      const page = enscribe('render', join(dir, 'birds.emd'), '-o', join(dir, 'birds.html'));
      assert.equal(page.code, 0, `render exits 0: ${page.err}`);
      assert.equal(tabOf(readFileSync(join(dir, 'birds.html'), 'utf8')), 'birds', 'rendered alone, the tab is the file\'s name');
      const live = enscribe('build', join(dir, 'birds.emd'), '--live', '-o', join(dir, 'live'));
      assert.equal(live.code, 0, `build --live exits 0: ${live.err}`);
      assert.equal(tabOf(readFileSync(join(dir, 'live', 'index.html'), 'utf8')), 'birds', 'built live, the tab is the main file\'s name without its ending, as rendered alone');
      console.log('PASS: #1117 — a file with no title of its own is named by its file, rendered alone and built live; a box\'s and a figure\'s titles are theirs');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  await block('The title block\'s title is read wherever the <meta> writes it', () => {
    const dir = folderOf({
      'line.emd': '<meta type=article>\n<title | Origins> <author | Ann>\n</meta>\n\n<aside title="A box" | Words.>\n',
      'kw.emd': '<meta type=article>\n<title | Kept as a setting>\n</meta>\n\n<aside title="A box" | Words.>\n',
      'part.emd': '<meta>\n<book-part-title | Its Own Title>\n</meta>\n\nWords of the chapter.\n',
      'mixed.emd': '<meta type=article>\n<title | Origins> <date | 2024>\n<author | Ann>\n</meta>\n\nWords.\n',
    });
    try {
      const tab = (name) => {
        const r = enscribe('render', join(dir, `${name}.emd`), '-o', join(dir, `${name}.html`));
        assert.equal(r.code, 0, `render ${name} exits 0: ${r.err}`);
        return readFileSync(join(dir, `${name}.html`), 'utf8');
      };
      assert.equal(tabOf(tab('line')), 'Origins', 'a <title> written on one line with an <author>');
      assert.equal(tabOf(tab('kw')), 'Kept as a setting', 'the <meta>\'s title=');
      const part = tab('part');
      assert.match(part, /<h1>Its Own Title<\/h1>/, 'the page shows a <book-part-title> in its <meta> as its heading');
      assert.equal(tabOf(part), 'Its Own Title', 'and its tab says the same');
      const mixed = tab('mixed');
      assert.match(mixed, /<h1>Origins<\/h1>/, 'the page shows a <title> written on one line with a <date>, beside another line');
      assert.equal(tabOf(mixed), 'Origins', 'and its tab says the same');
      console.log('PASS: the title block\'s title on a line with an <author>, as title=, as a <book-part-title>, on a line with a <date>: the page shows it and the tab repeats it');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  await block('A <title> outside <meta> is shown as typed and said; the tab does not repeat it (reply 42-105)', () => {
    const dir = folderOf({
      'top.emd': '<title | Field Notes>\n\nWords.\n',
      'lower.emd': 'Words before.\n\n<title | Written lower down>\n\nWords after.\n',
      'second.emd': '<meta type=article>\n<title | First Title>\n</meta>\n\nWords.\n\n<title | Second Title>\n\nMore words.\n',
      'twice.emd': '<meta type=article>\n<title | First Title>\n<title | Second Title>\n</meta>\n\nWords.\n',
      'book.emd': '<meta type=book>\n</meta>\n\n<title | A Book Title>\n\n<chapter | One>\n\nWords.\n',
      'kept.emd': '<meta type=book>\n<title | Kept Book>\n</meta>\n\n<chapter src=mixed-chapter.emd />\n',
      'mixed-chapter.emd': '<meta>\n<title | Origins> <date | 2024>\n</meta>\n\nWords of the chapter.\n',
    });
    try {
      const page = (name) => {
        const r = enscribe('render', join(dir, `${name}.emd`), '-o', join(dir, `${name}.html`));
        assert.equal(r.code, 0, `render ${name} exits 0: ${r.err}`);
        return { html: readFileSync(join(dir, `${name}.html`), 'utf8'), said: r.err };
      };
      const headings = (html) => [...html.matchAll(/<h1>([^<]*)<\/h1>/g)].map((m) => m[1]);
      const secondSaid = (said) => said.match(/second <title>/g)?.length ?? 0;
      // The reader says it, as it reads the file (design-typed-in-the-reader-1): a <title> at the top of a file is not read.
      const outsideSaid = (said) => said.match(/title — not read at the top of the file; shown as typed/g)?.length ?? 0;
      const typed = (html, words) => html.includes(`&#x3C;title | ${words}>`);
      const top = page('top');
      assert.deepEqual(headings(top.html), [], 'a <title> at the top of the file, outside any <meta>: no title');
      assert.ok(typed(top.html, 'Field Notes'), `it is shown as typed: ${top.html.match(/<p>[^]*?<\/p>/)?.[0]}`);
      assert.equal(tabOf(top.html), 'top', 'the tab is the file\'s name');
      assert.equal(outsideSaid(top.said), 1, `the run says it once: ${top.said}`);
      const lower = page('lower');
      assert.deepEqual(headings(lower.html), [], 'a <title> lower down at the top level: no title');
      assert.ok(typed(lower.html, 'Written lower down'), 'it is shown as typed');
      assert.equal(tabOf(lower.html), 'lower', 'the tab is the file\'s name');
      const second = page('second');
      assert.deepEqual(headings(second.html), ['First Title'], 'the <meta>\'s title is the title');
      assert.ok(typed(second.html, 'Second Title'), 'the <title> outside the <meta> is shown as typed');
      assert.equal(tabOf(second.html), 'First Title', 'the tab repeats the title');
      assert.equal(outsideSaid(second.said), 1, `the run says it once: ${second.said}`);
      assert.equal(secondSaid(second.said), 0, 'it is no second title');
      const twice = page('twice');
      // A <meta> holds one <title> (the vocabulary's `occurs: once`; Ariel, 31 December 2026, 21:15, "YEs"; reply 93 to
      // session 41): the second in it is shown as typed, its words on the page, and the run says so at its line.
      assert.deepEqual(headings(twice.html), ['First Title'], 'two titles in the <meta>: the first is the title');
      assert.ok(twice.html.includes('&#x3C;title | Second Title>'), 'the second is shown as typed: its words are on the page');
      assert.match(twice.said, /title — a second <title> inside <meta>; shown as typed\. A <meta> holds one <title>\./, `and the run says so: ${twice.said}`);
      const book = page('book');
      assert.deepEqual(headings(book.html), [], 'a <title> at the top of a book, outside its <meta>: no title');
      assert.ok(typed(book.html, 'A Book Title'), 'it is shown as typed');
      assert.equal(tabOf(book.html), 'book', 'the tab is the file\'s name');
      const kept = enscribe('render', join(dir, 'kept.emd'), '--fragment', '--no-embed');
      assert.match(kept.out, /<h2>Origins<\/h2>/, `a chapter whose file writes its <title> on a line with a <date> is headed by it: ${kept.out.match(/<h2>[^<]*<\/h2>/g)}`);
      console.log('PASS: a <title> outside <meta> (at the top, lower down, at the top of a book) is shown as typed and said; a chapter file\'s <meta> title on a line with a <date> heads it; a second <title> in the <meta> is shown as typed and said');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  await block('A title in one place: a part titled by its entry and by its own file (reply 42-105)', () => {
    const dir = folderOf({
      'titled-twice.emd': '<meta type=book>\n<title | A Book>\n</meta>\n\n<chapter src=one.emd | One>\n\n<chapter src=two.emd />\n\n<chapter src=three.emd | Three>\n\n<chapter src=four.emd />\n',
      // A chapter's file that titles itself with title= (which goes, accepted till then), and one whose include brings a
      // <title> to its top (the review's M1).
      'three.emd': '<meta title="Tres" />\n\nWords of the third chapter.\n',
      'four.emd': '<include src=head.emd />\n\nWords of the fourth chapter.\n',
      'head.emd': '<title | Cuatro>\n',
      'one.emd': '<meta>\n<title | Uno>\n</meta>\n\nWords of the first chapter.\n',
      'two.emd': '<meta>\n<title | Dos>\n</meta>\n\nWords of the second chapter.\n',
    });
    try {
      const twice = enscribe('render', join(dir, 'titled-twice.emd'), '--fragment', '--no-embed');
      assert.equal(twice.code, 0, `render exits 0: ${twice.err}`);
      const heads = [...twice.out.replace(/\n\s*/g, '').matchAll(/<h2>([^<]*)<\/h2>/g)].map((m) => m[1]);
      assert.deepEqual(heads, ['One', 'Dos', 'Three', ''], 'the entry\'s title stands; a part whose entry gives none takes its file\'s; one whose include brings a <title> has none');
      assert.ok(twice.out.includes('&#x3C;title | Uno>'), 'the title its own file gives too is shown as typed');
      assert.equal((twice.err.match(/this part's title is "One", from its entry, so the title its own file gives is shown as typed/g) ?? []).length, 1,
        `and the run says so once: ${twice.err}`);
      assert.match(twice.err, /one\.emd\n\s*1:1[^\n]*this part's title is "One"/, `at the file's <meta>, its first line: ${twice.err}`);
      assert.ok(twice.out.includes('&#x3C;meta title="Tres" />'), 'a file that titles itself with title= shows its <meta> as typed');
      assert.match(twice.err, /this part's title is "Three"/, 'and it is said');
      assert.ok(twice.out.includes('&#x3C;title | Cuatro>') && /title — not read at the top of the file/.test(twice.err),
        'a <title> an include brings to the top of a chapter\'s file is no title: shown as typed, and said');
      console.log('PASS: a part titled in two places keeps its entry\'s title, its file\'s shown as typed and said');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  // Every <article> and <book> an author writes is shown as typed, with one sentence that the kind is the <meta>'s
  // (reply 42-106, from Ariel's ruling of 31 December, 18:47: there are no <article> or <book> blocks).
  await block('Every <article> and <book> an author writes is shown as typed, and the kind is said to be the <meta>\'s (reply 42-106)', () => {
    const dir = folderOf({
      'article-bar.emd': '<article | Tea>\n\nWords about tea.\n',
      'book-bar.emd': '<meta type=book>\n</meta>\n\n<book | Leaves>\n\n<chapter | One>\n\nWords.\n',
      'article-wrap.emd': '<meta>\n<title | Tea>\n</meta>\n\n<article>\nWords inside the article.\n</article>\n\nWords after.\n',
      // An opener alone, with an id and a setting: the reader leaves it open, as it leaves every opener whose closer
      // never comes; its closer was never to come.
      'opener.emd': '<article #my-paper numbering-style=roman>\n<meta>\n<title | Tea>\n</meta>\n\nWords about tea.\n',
      'book-alone.emd': '<meta>\n<title | Tea>\n</meta>\n\n<book>\n\nWords about tea.\n',
      // A <book /> in an article kept the article from being structured.
      'book-slash.emd': '<meta>\n<title | Tea>\n</meta>\n\n<book />\n\nWords about tea.\n',
      // An <article> written around words inside a box (the review's M2): the words stay.
      'box.emd': '<meta>\n<title | Boxes>\n</meta>\n\n<minipage #mp:one -numbered>\n<article>\nWords inside the box.\n</article>\n</minipage>\n',
      // At the top of a chapter's own file and of a section's own file: the file's words are spliced in first.
      'in-parts.emd': '<meta book>\n<title | Leaves>\n</meta>\n\n<chapter src=ch.emd | One>\n',
      'ch.emd': '<article | Chapter words>\n\nWords of the chapter.\n',
      'in-section.emd': '<meta>\n<title | Tea>\n</meta>\n\n<section src=sec.emd | Brewing>\n',
      'sec.emd': '<book #b>\n\nWords of the section.\n',
      // One written in the words of one written: each is the author's.
      'nested.emd': '<meta>\n<title | Tea>\n</meta>\n\n<article>\n<article | Inner>\n\nWords.\n</article>\n',
      // A <book> written around a book's chapters, with the kind in the <meta>: its words stay, read where they stand, so
      // its chapter is the book's.
      'book-wrap.emd': '<meta book>\n<title | Leaves>\n</meta>\n\n<book>\n<chapter | One>\n\nWords of one.\n</book>\n',
    });
    // The reader says it, in one sentence wherever the tag stands: no place reads it (source_position: none), and the
    // author writes the kind in the <meta> (design-typed-in-the-reader-1, accepted in reply 111).
    const KIND = (tag) => new RegExp(`${tag} — not read; shown as typed\\. Write <meta ${tag}> instead\\.`);
    const saidOnce = (r, tag, what) => {
      assert.equal((r.err.match(new RegExp(KIND(tag).source, 'g')) ?? []).length, 1, `${what}: the run says the kind once: ${r.err}`);
      assert.match(r.err, /1 × enscribe:not-read/, `${what}: counted once, of the reader's kind: ${r.err}`);
      assert.doesNotMatch(r.err, /no closing tag|closing tag with no opening tag|title-outside|kind-outside|not the document's title/, `${what}: and says nothing else of the tag: ${r.err}`);
    };
    try {
      const article = enscribe('render', join(dir, 'article-bar.emd'), '-o', join(dir, 'article-bar.html'));
      const html = readFileSync(join(dir, 'article-bar.html'), 'utf8');
      assert.ok(!/<h1>/.test(html), '<article | Tea> gives no title');
      assert.ok(html.includes('&#x3C;article | Tea>'), 'it is shown as typed');
      assert.equal(tabOf(html), 'article-bar', 'the tab is the file\'s name');
      saidOnce(article, 'article', '<article | Tea>');
      const book = enscribe('render', join(dir, 'book-bar.emd'), '-o', join(dir, 'book-bar.html'));
      assert.ok(readFileSync(join(dir, 'book-bar.html'), 'utf8').includes('&#x3C;book | Leaves>'), '<book | Leaves> is shown as typed');
      saidOnce(book, 'book', '<book | Leaves>');
      // Written around words, <article> kept them as its title, lost where the <meta> gave one: they stay, shown as typed.
      const wrap = enscribe('render', join(dir, 'article-wrap.emd'), '--fragment', '--no-embed');
      assert.ok(wrap.out.includes('Words inside the article.') && wrap.out.includes('Words after.'), `the words inside <article> stay: ${wrap.out}`);
      assert.ok(wrap.out.includes('&#x3C;article>') && wrap.out.includes('&#x3C;/article>'), `the tag and its closer are shown: ${wrap.out}`);
      saidOnce(wrap, 'article', '<article> around words');
      const opener = enscribe('render', join(dir, 'opener.emd'), '--fragment', '--no-embed');
      assert.ok(opener.out.includes('&#x3C;article #my-paper numbering-style=roman>'), `an opener alone is shown as typed: ${opener.out}`);
      assert.match(opener.out, /<h1>Tea<\/h1>/, 'the <meta> after it titles the document');
      assert.ok(opener.out.includes('Words about tea.') && !/id="my-paper"/.test(opener.out), 'its words follow; its id is not read');
      assert.match(opener.err, /1:1-1:\d+ +warning +article — not read/, `said at the tag's line: ${opener.err}`);
      saidOnce(opener, 'article', 'an opener alone');
      for (const [name, typed] of [['book-alone', '&#x3C;book>'], ['book-slash', '&#x3C;book />']]) {
        const r = enscribe('render', join(dir, `${name}.emd`), '--fragment', '--no-embed');
        assert.ok(r.out.includes(typed), `${name}: shown as typed (${typed}): ${r.out}`);
        assert.match(r.out, /<article-body>/, `${name}: the article is structured, with its body: ${r.out}`);
        saidOnce(r, 'book', name);
      }
      const box = enscribe('render', join(dir, 'box.emd'), '--fragment', '--no-embed');
      assert.ok(box.out.includes('Words inside the box.') && box.out.includes('&#x3C;article>'), `an <article> with words in a box keeps them, shown as typed: ${box.out.slice(0, 300)}`);
      // A box's words are read in a run of their own, whose warnings are lost (#958, the minipage line): the page shows
      // the tag as typed, and the run does not say it. When #958 is mended this is `saidOnce`.
      assert.doesNotMatch(box.err, KIND('article'), `in a box: the box's run loses its warning (#958): ${box.err}`);
      const inParts = enscribe('render', join(dir, 'in-parts.emd'), '--fragment', '--no-embed');
      assert.ok(inParts.out.includes('&#x3C;article | Chapter words>') && inParts.out.includes('Words of the chapter.'),
        `at the top of a chapter's own file: shown as typed: ${inParts.out.slice(0, 400)}`);
      saidOnce(inParts, 'article', 'at the top of a chapter\'s own file');
      const inSection = enscribe('render', join(dir, 'in-section.emd'), '--fragment', '--no-embed');
      assert.ok(inSection.out.includes('&#x3C;book #b>') && inSection.out.includes('Words of the section.'),
        `at the top of a section's own file: shown as typed: ${inSection.out.slice(0, 400)}`);
      saidOnce(inSection, 'book', 'at the top of a section\'s own file');
      const nested = enscribe('render', join(dir, 'nested.emd'), '--fragment', '--no-embed');
      assert.ok(nested.out.includes('&#x3C;article | Inner>') && nested.out.includes('Words.'), `the inner one is shown as typed: ${nested.out}`);
      assert.equal((nested.err.match(new RegExp(KIND('article').source, 'g')) ?? []).length, 2, `each is said once: ${nested.err}`);
      const bookWrap = enscribe('render', join(dir, 'book-wrap.emd'), '--fragment', '--no-embed');
      assert.ok(bookWrap.out.includes('&#x3C;book>') && bookWrap.out.includes('&#x3C;/book>') && bookWrap.out.includes('Words of one.'),
        `a <book> around chapters is shown as typed, its words kept: ${bookWrap.out.slice(0, 400)}`);
      assert.match(bookWrap.out.replace(/\n\s*/g, ''), /<book-body>.*<h2>One<\/h2>/, `and its chapter is the book's: ${bookWrap.out.slice(0, 600)}`);
      saidOnce(bookWrap, 'book', 'a <book> around chapters');
      console.log('PASS: every <article> and <book> an author writes is shown as typed, and the run says once that the kind is the <meta>\'s');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  await block('The kind as <meta>\'s first word: <meta book> is <meta type=book> (reply 42-105)', () => {
    const dir = folderOf({
      'a-book.emd': '<meta book>\n<title | Leaves>\n</meta>\n\n<chapter | One>\n\nWords of the first chapter.\n',
      'a-site.emd': '<meta website>\n<title | Shore>\n</meta>\n\n<nav>\n<item src="home.emd" | Home>\n</nav>\n',
      'home.emd': '<meta article>\n<title | Home>\n</meta>\n\nWords of the home page.\n',
    });
    try {
      const book = enscribe('render', join(dir, 'a-book.emd'), '--fragment', '--no-embed');
      assert.equal(book.code, 0, `render exits 0: ${book.err}`);
      assert.match(book.out, /<book[\s>]/, `<meta book> makes a book: ${book.out.slice(0, 200)}`);
      assert.match(book.out, /<h2>One<\/h2>/, 'with its chapter');
      assert.doesNotMatch(book.err, /unknown document type/i, `nothing is said of the kind: ${book.err}`);
      const site = enscribe('build', join(dir, 'a-site.emd'), '-o', join(dir, 'out'));
      assert.equal(site.code, 0, `build exits 0: ${site.err}`);
      assert.match(readFileSync(join(dir, 'out', 'index.html'), 'utf8'), /Words of the home page\./, '<meta website> makes a website; <meta article> an article');
      const lifted = enscribe('lift', join(dir, 'a-book.emd'));
      assert.match(lifted.out, /<meta type=book>/, `lift writes the kind as type=:\n${lifted.out}`);
      console.log('PASS: <meta book>, <meta website> and <meta article> mean type=; lift writes type=');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  await block('The rule is each file\'s: a section\'s file, a table\'s cell, lower, a <book-part-title> (the review)', () => {
    const dir = folderOf({
      'main.emd': '<meta type=article>\n<title | Main Title>\n</meta>\n\n<section src=intro.emd />\n\n<section src=intro.emd | Pipe Title>\n',
      'intro.emd': '<title | Introduction>\n\nIntro words.\n',
      'cell.emd': '<meta type=article>\n<title | Doc>\n</meta>\n\n<table csv +parse-text |\na,b\n<title | One>,3\n>\n',
      'authors.emd': '<meta type=article>\n<title | Origins>\n<author | Ann> <author | Bob>\n</meta>\n\nWords.\n',
      'part-title.emd': '<meta>\n<book-part-title | Own Part Title>\n</meta>\n\nWords.\n\n<title | Lower Title>\n\nMore.\n',
    });
    try {
      const main = enscribe('render', join(dir, 'main.emd'), '--fragment', '--no-embed');
      assert.equal(main.code, 0, `render exits 0: ${main.err}`);
      const heads = [...main.out.replace(/\n\s*/g, '').matchAll(/<h([12])>([^<]*)<\/h\1>/g)].map((m) => `h${m[1]} ${m[2]}`);
      assert.deepEqual(heads, ['h1 Main Title', 'h2 ', 'h2 Pipe Title'],
        'a <title> at the top of a section\'s file is no title of the section: the section is untitled, as one with no title is, and the pipe title heads the other');
      assert.ok(main.out.includes('&#x3C;title | Introduction>'), 'it is shown as typed in the section');
      assert.match(main.err, /title — not read at the top of the file; shown as typed/, `and said: ${main.err}`);
      const cell = enscribe('render', join(dir, 'cell.emd'), '--fragment', '--no-embed');
      assert.ok(!/<td>[^]*<title-block/.test(cell.out.replace(/\n\s*/g, '')), 'a <title> in a table\'s cell is no document\'s title block');
      assert.ok(!/second <title>/.test(cell.err), `nothing is said of a second title: ${cell.err}`);
      const lowered = enscribe('lower', join(dir, 'authors.emd'));
      assert.match(lowered.out, /<author \| Ann> <author \| Bob>/, `lower keeps a line of the <meta> that holds no title as written:\n${lowered.out}`);
      const part = enscribe('render', join(dir, 'part-title.emd'), '-o', join(dir, 'part-title.html'));
      const html = readFileSync(join(dir, 'part-title.html'), 'utf8');
      assert.equal(tabOf(html), 'Own Part Title', 'a <book-part-title> in the <meta> stays the first title');
      assert.match(part.err, /title — not read at the top of the file/, `a <title> after it, outside the <meta>, is shown as typed and said: ${part.err}`);
      console.log('PASS: a section\'s file titles it in its <meta> only; a cell is no document; lower keeps a line with no title; a <book-part-title> counts as the title');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  await block('The tab asks the run that shows the page, not a second reading of the file (title-from-the-reading)', () => {
    const dir = folderOf({
      'with-include.emd': '<meta type=article>\n</meta>\n\n<include src=intro.emd />\n\nWords after.\n',
      'intro.emd': '<title | Introduction>\n\nIntro words.\n',
      // Review 4's site: its main file opens an HTML comment and never closes it. The run reads on after it.
      'site.emd': '<!-- the main file of the site, a draft\n\n<meta type=website>\n<title | Shore>\n</meta>\n\n<nav>\n<item src="home.emd" | Home>\n<item src="birds.emd" | Birds>\n<item src="fish.emd" | Fish of the lake>\n</nav>\n',
      'home.emd': 'Home.\n',
      // A page whose title an include brings in (the review's example), and a page with no title.
      'birds.emd': '<include src=head.emd />\n\nBirds.\n',
      'head.emd': '<title | Shore Birds>\n',
      'fish.emd': 'Fish of the lake.\n',
    });
    try {
      const page = enscribe('render', join(dir, 'with-include.emd'), '-o', join(dir, 'with-include.html'));
      assert.equal(page.code, 0, `render exits 0: ${page.err}`);
      const html = readFileSync(join(dir, 'with-include.html'), 'utf8');
      assert.ok(!/<h1>Introduction<\/h1>/.test(html) && html.includes('&#x3C;title | Introduction>'), 'a <title> an include brings to the top is no title: it is shown as typed');
      assert.equal(tabOf(html), 'with-include', 'rendered alone, the tab is the file\'s name');
      const built = enscribe('build', join(dir, 'with-include.emd'), '-o', join(dir, 'built.html'));
      assert.equal(built.code, 0, `build exits 0: ${built.err}`);
      assert.equal(tabOf(readFileSync(join(dir, 'built.html'), 'utf8')), 'with-include', 'built, the same');
      const live = enscribe('build', join(dir, 'with-include.emd'), '--live', '-o', join(dir, 'live'));
      assert.equal(live.code, 0, `build --live exits 0: ${live.err}`);
      assert.equal(tabOf(readFileSync(join(dir, 'live', 'index.html'), 'utf8')), 'with-include', 'built live, the same');
      const site = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
      assert.equal(site.code, 0, `build exits 0: ${site.err}`);
      const home = readFileSync(join(dir, 'out', 'index.html'), 'utf8');
      assert.match(home, /<a class="enscribe-site-brand"[^>]*>Shore<\/a>/, 'the site with the comment left open: its bar shows its title, read by the run that reads its menu');
      assert.equal(tabOf(home), 'Shore', 'and its home page\'s tab');
      assert.equal(tabOf(readFileSync(join(dir, 'out', 'birds.html'), 'utf8')), 'Birds — Shore', 'a page whose include brings a <title> to its top has no title: its tab is its menu label');
      // With no title of its own, a page's tab takes its menu label (rule 2, step 3; title.md, "Names where they are needed").
      assert.equal(tabOf(readFileSync(join(dir, 'out', 'fish.html'), 'utf8')), 'Fish of the lake — Shore', 'a page with no title: its menu label, as before');
      // Not built live here: `build --live` tells the site's kind from a reading with no recovery, so it takes this site
      // for an article (review 4, shape 7; "Seen and left" of title-from-the-reading-1).
      console.log('PASS: the tab and the site\'s name come from the run that shows the page: a title after a comment left open; a <title> an include brings in is no title');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  await block('With no title the tab says the file\'s name, and with no file "Enscribe Document" (reply 91)', async () => {
    const { tabTitle, emitSingleFileShell } = await import('@enscribejs/enscribe');
    assert.equal(tabTitle('Field Notes', 'field/field-notes.emd'), 'Field Notes', 'the title the page shows');
    assert.equal(tabTitle('', 'field/field-notes.emd'), 'field-notes', 'no title: the file\'s name without its ending');
    assert.equal(tabTitle('', undefined), 'Enscribe Document', 'no file: Enscribe Document');
    assert.equal(tabOf(emitSingleFileShell({ source: 'Words.\n' })), 'Enscribe Document', 'a one-file copy with no file behind it');
    console.log('PASS: the tab: the title the page shows, else the file\'s name without its ending, else "Enscribe Document"');
  });

  await block('A website\'s page is named by its title block, not by a box or a code example (#1117, #1118)', () => {
    const dir = folderOf({
      'site.emd': [
        '<meta type=website>', '<title | Shore>', '</meta>', '',
        '<nav>', '<item src="home.emd" | Home>', '<item src="notes.emd" | Notes>', '<item src="birds.emd" | Birds>', '<item src="fixed.emd" | Fixed>', '<item src="fish.emd" | Fish>', '</nav>', '',
      ].join('\n'),
      'home.emd': 'Home. See <a notes | the notes>, <a birds | the birds> and <a pinned-name | the fixed page>.\n',
      'notes.emd': [
        'Notes on writing a page.', '',
        'To give a page a fixed name, write this at its top:', '',
        '```', '<meta slug=renamed>', '```', '',
        'Or write `<meta slug=other>` at its top.', '',
      ].join('\n'),
      'birds.emd': BIRDS,
      'heron.png': PNG,
      'fixed.emd': '<meta slug=pinned-name>\n<title | A fixed page>\n</meta>\n\nWords.\n',
      'fish.emd': '<meta>\n<title | Fish In Meta>\n</meta>\n\nWords.\n',
    });
    try {
      const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
      assert.equal(r.code, 0, `build exits 0: ${r.err}`);
      // A built page stands at its file's place (#939); its name is what a link `<a name>` reaches.
      const home = readFileSync(join(dir, 'out', 'index.html'), 'utf8');
      assert.equal(hrefOf(home, 'the notes'), 'notes.html', `<a notes> reaches the page that shows <meta slug=…> as an example: ${r.err}`);
      assert.equal(hrefOf(home, 'the birds'), 'birds.html', `<a birds> reaches the page whose box has a title: ${r.err}`);
      assert.equal(hrefOf(home, 'the fixed page'), 'fixed.html', 'the title block\'s slug names its page');
      assert.ok(!/no page of the site has that name/.test(r.err), `every link of the home page reaches its page: ${r.err}`);
      assert.equal(tabOf(readFileSync(join(dir, 'out', 'birds.html'), 'utf8')), 'Birds — Shore', 'the page with no title of its own takes its menu label');
      assert.equal(tabOf(readFileSync(join(dir, 'out', 'fish.html'), 'utf8')), 'Fish In Meta — Shore', 'a page with a title of its own: its tab repeats it, not its menu label');
      console.log('PASS: #1117 #1118 — a website\'s page is named by its title block\'s slug, else its title, else its menu label; never by a code example or a box');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  await block('A list names a part with no number and no title by its own file, never by the file it is written in', () => {
    const dir = folderOf({
      'book.emd': '<meta type=book>\n<title | Probe>\n</meta>\n\n<chapter | Opening>\n\nOpen.\n\n<part src=notes.emd />\n',
      'notes.emd': '<chapter />\n\nWords of one.\n\n<chapter />\n\nWords of two.\n',
      'listed.emd': '<meta type=book>\n<title | Probe>\n</meta>\n\n<config toc=true />\n\n<chapter src=thefile.emd />\n\n<chapter | Second>\n\nMore.\n',
      'thefile.emd': 'Words of a chapter kept in its own file.\n',
      'article.emd': '<meta type=article>\n<title | Probe Article>\n</meta>\n\n<section src=thefile.emd />\n\n<section | Second>\n\nMore.\n',
    });
    try {
      // A book shows its lists with no option; an article's list is the contents list, `--toc=true`.
      const listed = (name, ...words) => {
        const r = enscribe('render', join(dir, name), '--fragment', '--no-embed', ...words);
        assert.equal(r.code, 0, `render ${name} exits 0: ${r.err}`);
        return r.out;
      };
      const book = listed('book.emd');
      assert.match(book, />notes</, 'the part kept in notes.emd is listed by its file');
      assert.match(book, />Untitled</, 'they have no file of their own: "Untitled"');
      assert.match(listed('listed.emd'), /<nav class="enscribe-contents"[\s\S]*>thefile</, 'the contents list <config toc> makes names it by its file too');
      assert.match(listed('article.emd', '--toc=true'), />thefile</, 'a section of an article kept in its own file is listed by its file');
      console.log('PASS: a list names a part with no number and no title by its own file: a part, a <config toc> list, an article\'s section; not a chapter written inside a part\'s file');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  await block('A name where a name is needed: a website\'s tabs and menu entries (reply 97, rule 2)', async () => {
    const pond = (title) => folderOf({
      'index.emd': `<meta type=website>\n${title}</meta>\n\n<nav>\n<item src="home.emd" | Home>\n<item src="birds.emd">\n<item src="fish.emd">\n<item src="frogs.emd" | Frogs of the pond>\n<item src="missing.emd">\n<nav-group>\n<item src="toads.emd" | Toads>\n</nav-group>\n</nav>\n`,
      'home.emd': 'Home.\n',
      'birds.emd': '<meta>\n<title | All the birds>\n</meta>\n\nBirds.\n',
      'fish.emd': 'Fish.\n',
      'frogs.emd': 'Frogs.\n',
      'toads.emd': 'Toads.\n',
    });
    const menu = (html) => [...html.matchAll(/<a class="enscribe-site-nav-link"[^>]*>([^<]*)<\/a>/g)].map((m) => m[1]);
    const titled = pond('<title | Pond>\n');
    try {
      const r = enscribe('build', join(titled, 'index.emd'), '-o', join(titled, 'out'));
      assert.equal(r.code, 0, `build exits 0: ${r.err}`);
      const homeHtml = readFileSync(join(titled, 'out', 'index.html'), 'utf8');
      assert.deepEqual(menu(homeHtml), ['Home', 'All the birds', 'fish', 'Frogs of the pond', 'missing'],
        'a menu entry: its label, else the page\'s title, else its file\'s name; never an empty link');
      assert.match(homeHtml, /<summary class="enscribe-site-dropdown-toggle">Untitled<\/summary>/, 'a group with no title: its dropdown, which needs words to be opened, says "Untitled"');
      const tab = (page) => tabOf(readFileSync(join(titled, 'out', `${page}.html`), 'utf8'));
      assert.equal(tab('birds'), 'All the birds — Pond', 'a page\'s tab: its title');
      assert.equal(tab('fish'), 'fish — Pond', 'with no title and no label: its own file\'s name, and no stray dash');
      assert.equal(tab('frogs'), 'Frogs of the pond — Pond', 'with no title: its label');
      assert.equal(tab('missing'), 'missing — Pond', 'a page that cannot be read: its file\'s name');
    } finally { rmSync(titled, { recursive: true, force: true }); }
    const bare = pond('');
    try {
      const r = enscribe('build', join(bare, 'index.emd'), '-o', join(bare, 'out'));
      assert.equal(r.code, 0, `build exits 0: ${r.err}`);
      assert.equal(tabOf(readFileSync(join(bare, 'out', 'fish.html'), 'utf8')), 'fish', 'a site with no title: the page\'s own file\'s name, not the main file\'s');
    } finally { rmSync(bare, { recursive: true, force: true }); }
    // The live site builds its bar with the same builder, from the same model.
    const { buildWebsiteTopBar, buildWebsiteSidebar } = await import('@enscribejs/enscribe');
    const group = { kind: 'group', title: '', children: [{ kind: 'page', slug: 'toads', title: 'Toads', src: 'toads.emd' }] };
    assert.match(buildWebsiteSidebar([group]), /<nav-label><\/nav-label>/, 'a group with no title: its label in the sidebar, which no one clicks, shows no title it was not given');
    const bar = buildWebsiteTopBar({ title: 'Pond', icon: null, homeSlug: 'home' }, [
      { kind: 'page', slug: 'birds', title: '', ownTitle: 'All the birds', src: 'birds.emd' },
      { kind: 'page', slug: 'fish', title: '', ownTitle: '', src: 'fish.emd' },
    ]);
    assert.deepEqual(menu(bar), ['All the birds', 'fish'], 'the bar\'s builder, which both sites ask, names each entry so');
    console.log('PASS: rule 2 on a website: a menu entry is its label, else the page\'s title, else its file\'s name; a page\'s tab its title, else its label, else its own file\'s name');
  });

  await block('A website with no title shows no title in its bar, built and live (reply 92)', async () => {
    const dir = folderOf({
      'site.emd': '<meta type=website>\n</meta>\n\n<nav>\n<item src="home.emd" | Home>\n<item src="birds.emd" | Birds>\n</nav>\n',
      'home.emd': '<meta>\n<title | Welcome>\n</meta>\n\nHome.\n',
      'birds.emd': 'Birds.\n',
    });
    try {
      const built = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
      assert.equal(built.code, 0, `build exits 0: ${built.err}`);
      const home = readFileSync(join(dir, 'out', 'index.html'), 'utf8');
      assert.ok(!/<a class="enscribe-site-brand"/.test(home) && /<span class="enscribe-site-brand"><\/span>/.test(home), 'built: the bar shows no title, and no empty link');
      assert.equal(tabOf(home), 'Welcome', 'built: the home page\'s tab is its own title');
      assert.equal(tabOf(readFileSync(join(dir, 'out', 'birds.html'), 'utf8')), 'Birds', 'built: a page with no title of its own: its menu label, which the menu shows');
      const { buildWebsiteTopBar } = await import('@enscribejs/enscribe');
      assert.ok(!/<a class="enscribe-site-brand"/.test(buildWebsiteTopBar({ title: '', icon: null, homeSlug: 'home' }, [])),
        'live: the bar the live site builds holds no empty link either');
      const live = enscribe('build', join(dir, 'site.emd'), '--live', '-o', join(dir, 'live'));
      assert.equal(live.code, 0, `build --live exits 0: ${live.err}`);
      assert.equal(tabOf(readFileSync(join(dir, 'live', 'index.html'), 'utf8')), 'site', 'live: the tab is the main file\'s name');
      console.log('PASS: a website with no title: no title and no empty link in its bar; a page\'s tab is its own title; live, the main file\'s name');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  await block('A book with no title on a website: its cover\'s tab is as an untitled page\'s (book-without-title)', () => {
    const dir = folderOf({
      'site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<nav>\n<item src="home.emd" | Home>\n<item src="thesis.emd" | Thesis>\n</nav>\n',
      'home.emd': 'Home.\n',
      'thesis.emd': '<meta type=book />\n\n<chapter | Steeping>\n\nWords.\n\n<chapter | Pouring>\n\nMore.\n',
    });
    try {
      const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
      assert.equal(r.code, 0, `build exits 0: ${r.err}`);
      const cover = readFileSync(join(dir, 'out', 'thesis.html'), 'utf8');
      assert.ok(!cover.includes('<book-title>'), 'the cover shows no title');
      // As an article page with no title: its menu label (static-website.js, pageTabName).
      assert.equal(tabOf(cover), 'Thesis — Shore', 'its tab takes its menu label, as an untitled page\'s does');
      console.log('PASS: a book with no title on a website: its cover shows none, and its tab takes its menu label, as an untitled page\'s');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  await block('A page is named from its run, which reads the title block', () => {
    // The run records the page's fixed name beside its title (pipeline-contract.md, row 1.6), and the site's namer reads
    // them there (settlePageNames; website.md, "Page identity"): no page is read again for its name.
    const run = (source) => {
      const proc = buildEnscribePipeline({});
      const file = new VFile({ value: source, path: 'page.emd' });
      proc.runSync(proc.parse(file), file);
      return file;
    };
    const name = (source, label, src = 'page.emd') => {
      const entry = { kind: 'page', title: label, src };
      const [named] = settlePageNames([{ entry, run: run(source), file: src }]);
      return { ...named, ownTitle: entry.ownTitle };
    };
    assert.deepEqual(name('Show `<meta slug=intro>` in a code span.\n', 'Notes'), { slug: 'notes', pinned: false, title: 'Notes', ownTitle: '' },
      'a code span is the page\'s words');
    assert.equal(name('```\n<meta slug=intro>\n```\n', 'Notes').slug, 'notes', 'a code block is the page\'s words');
    assert.deepEqual(name('<meta slug=intro />\n\nWords.\n', 'Notes'), { slug: 'intro', pinned: true, title: 'Notes', ownTitle: '' },
      'the title block\'s slug pins the name');
    assert.equal(name('<meta slug="My Page" />\n\nWords.\n', 'Notes').slug, 'my-page', 'a quoted slug is read whole, as the reader reads it');
    assert.equal(name('Words.\n\n<aside title="A box title" | In a box.>\n', 'Notes').slug, 'notes', 'a box\'s title is not the page\'s');
    assert.deepEqual(name('<meta>\n<title | Its Title> <author | Ann>\n</meta>\n\nWords.\n', 'Notes'), { slug: 'its-title', pinned: false, title: 'Its Title', ownTitle: 'Its Title' },
      'the title block\'s title');
    assert.equal(name('<title | At The Top>\n\nWords.\n', 'Notes').slug, 'notes', 'a title written at the top, outside <meta>, is no title: the page is named by its label');
    assert.equal(name('Words.\n', '', 'field-notes.emd').slug, 'field-notes', 'a page with no title and no label is named by its file');
    console.log('PASS: #1117 #1118 — a page is named from its run: the title block\'s slug and title, not a code example or a box');
  });

  const version = pandocVersion();
  if (!version) skipped.push('#1117 — an imported Quarto file with no title is named by its file, not by a callout (needs Pandoc)');
  else {
    await block('An imported Quarto file with no title is named by its file, not by a callout\'s title (#1117)', () => {
      const text = (title) => ['Words before.', '', `::: {.callout-note${title}}`, 'Words in the callout.', ':::', '', 'Words after.', ''].join('\n');
      const dir = folderOf({ 'shore.qmd': text(' title="A callout title"'), 'plain/shore.qmd': text('') });
      try {
        const titled = enscribe('import', join(dir, 'shore.qmd'), '-o', join(dir, 'shore.html'));
        assert.equal(titled.code, 0, `import exits 0: ${titled.err}`);
        const plain = enscribe('import', join(dir, 'plain', 'shore.qmd'), '-o', join(dir, 'plain', 'shore.html'));
        assert.equal(plain.code, 0, `import exits 0: ${plain.err}`);
        const tab = tabOf(readFileSync(join(dir, 'shore.html'), 'utf8'));
        assert.notEqual(tab, 'A callout title', 'the callout\'s title is the callout\'s');
        assert.equal(tab, 'shore', 'the tab is the file\'s name');
        assert.equal(tabOf(readFileSync(join(dir, 'plain', 'shore.html'), 'utf8')), 'shore', 'as for the same file whose callout has no title');
        console.log(`PASS: #1117 — an imported Quarto file with no title is named by its file (${tab}), not by a callout's title`);
      } finally { rmSync(dir, { recursive: true, force: true }); }
    });
    // The export writes a tag shown as typed as the page shows it (pandoc-export.js, typedEcho): a <title> outside <meta>
    // and <article | Tea> are written as typed, where before they went as a box's title and a paragraph of words; so is an
    // <article> opener alone (reply 42-106).
    await block('An export writes a tag shown as typed as the page shows it (reply 42-105)', () => {
      const dir = folderOf({ 'top.emd': '<title | Field Notes>\n\nWords of the notes.\n', 'bar.emd': '<article | Tea>\n\nWords about tea.\n',
        'opener.emd': '<article #my-paper numbering-style=roman>\n<meta>\n<title | Tea>\n</meta>\n\nWords about tea.\n' });
      try {
        for (const [name, typed] of [['top', '\\<title \\| Field Notes\\>'], ['bar', '\\<article \\| Tea\\>'],
          ['opener', '\\<article #my-paper numbering-style=roman\\>']]) {
          const r = enscribe('export', join(dir, `${name}.emd`), '--to', 'quarto', '-o', join(dir, `${name}.qmd`));
          assert.equal(r.code, 0, `export exits 0: ${r.err}`);
          const qmd = readFileSync(join(dir, `${name}.qmd`), 'utf8');
          assert.ok(qmd.includes(typed), `${name}: written as typed (${typed}):\n${qmd}`);
          // No row of the export's table speaks for a tag so marked (pandoc-export.js, typedEcho): the run said why.
          assert.doesNotMatch(r.err, /in a mark|never closed/, `${name}: the export says nothing of its own of it: ${r.err}`);
        }
        console.log('PASS: the export writes a <title> outside <meta>, <article | Tea> and an <article> opener alone as typed, as the page shows them');
      } finally { rmSync(dir, { recursive: true, force: true }); }
    });
  }

  for (const s of skipped) console.log(`SKIP: ${s}`);
  if (failures.length) {
    for (const f of failures) console.log(`FAIL: ${f}`);
    throw new Error(`file-title: ${failures.length} block(s) failed:\n  ${failures.join('\n  ')}`);
  }
  console.log(`file-title (#1117, #1118): ${passed}/${passed} blocks passed`);
}
