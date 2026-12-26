// A page's name keeps the letters and digits of every script (#588; Ariel, 2026-12-11: "Do what pandoc and quarto do").
//
// One rule makes a name from words (website.md, "What a slug keeps"): a book's chapter page, a website's page and group
// folder, and a heading's address, which is the same name after `sec:` (toc-and-numbering.md, "A heading's address").
// A link whose target is written as such a name is a link to that page (spec-internal-links.md, "Authoring form").
//
// Every input below was written for this test.

import assert from 'node:assert/strict';
import { VFile } from 'vfile';
import { buildEnscribePipeline, publishBookPages, buildLiveBook } from '../src/interpreter/index.js';
import { slugifyPage, headingAddress } from '../src/interpreter/lib/slugs.js';
import { pagePlaceOf } from '../src/interpreter/lib/places.js';

const OPTIONS = { embedResources: false, hoverPreviewMode: 'link', dslMode: 'live-link' };

const BOOK = '<meta type=book title="Rivers of the world" />\n\n'
  + '<chapter #ch:arxi | Αρχή του ποταμού>\n\nThe source.\n\n'
  + '<chapter | Введение в дельты>\n\nSee <xref @ch:arxi>.\n\n'
  + '<chapter | 河口>\n\nThe mouth.\n\n'
  + '<chapter | Résumé and Café>\n\nA pause.\n\n'
  + '<chapter | —>\n\nA rest.\n\n'
  + '<chapter #ch:pause | — · —>\n\nAnother rest.\n';

function runOf(source) {
  const proc = buildEnscribePipeline(OPTIONS);
  const file = new VFile({ path: 'rivers.emd' });
  return { proc, file, numbered: proc.runSync(proc.parse(source), file) };
}

export function run() {
  let failed = 0;
  const check = (name, fn) => {
    try { fn(); console.log(`PASS: page-names — ${name}`); } catch (err) { failed++; console.log(`FAIL: page-names — ${name}\n  ${err.message.split('\n').slice(0, 8).join('\n  ')}`); }
  };

  check('the rule keeps the letters and digits of every script, in lower case', () => {
    const names = ['Αρχή του ποταμού', 'Введение в дельты', '河口', 'Résumé and Café', 'Ölüdeniz', 'Foo_Bar', '—', 'Re\u0301sume\u0301 2'].map(slugifyPage);
    assert.deepEqual(names, ['αρχή-του-ποταμού', 'введение-в-дельты', '河口', 'résumé-and-café', 'ölüdeniz', 'foo-bar', '', 'résumé-2']);
  });

  // Reply 39-80: an invisible character is no word break, as in Pandoc, and the Turkish İ is i, its one lower-case letter,
  // as a Turkish author types it (Pandoc's default rule gives i too, by dropping every mark, which Enscribe does not). A
  // final Greek sigma stays ς, as a Greek author types it (Pandoc gives σ; not ruled, asked in the report).
  check('an invisible character joins its word, and the Turkish İ is i', () => {
    const names = ['می\u200cخواهم', 'Donau\u00addampf', 'İletişim', 'I\u0307letişim', 'word\u200djoined', 'ΟΔΟΣ'].map(slugifyPage);
    assert.deepEqual(names, ['میخواهم', 'donaudampf', 'iletişim', 'iletişim', 'wordjoined', 'οδος']);
    const html = String(buildEnscribePipeline(OPTIONS).processSync('<meta type=article>\n<title | T>\n</meta>\n\n<# İletişim #>\n\nText.\n'));
    assert.ok(html.includes('id="sec:iletişim"'), 'a heading\'s address moves with the rule');
  });

  // From the review: what shows nothing is every character Unicode calls default-ignorable (an emoji's variation
  // selector too), the result is in NFC whatever was dropped, and a link reads its target as the rule writes a name.
  check('every character that shows nothing is left out, and the name is in NFC', () => {
    const names = ['Hello \u2764\uFE0F', 'a\u034Fb', 'Cafe\u00AD\u0301', '\u0130\u0301x', 'I\u200D\u0307stanbul'].map(slugifyPage);
    // I, a joiner, a combining dot: the joiner left out, the I and its dot are İ, which is i.
    assert.deepEqual(names, ['hello', 'ab', 'caf\u00E9', '\u00EDx', 'istanbul']);
    for (const name of names) assert.equal(name, name.normalize('NFC'), `${JSON.stringify(name)} is in NFC`);
  });
  check('a link typed with a character that shows nothing leads to the page the rule names', () => {
    assert.deepEqual(pagePlaceOf('می\u200cخواهم'), { slug: 'میخواهم', place: null });
    assert.deepEqual(pagePlaceOf('donau\u00addampf#sec:x'), { slug: 'donaudampf', place: 'sec:x' });
  });
  check('a chapter whose title and id give no name is named from its type', () => {
    const { proc, file, numbered } = runOf('<meta type=book title="Rivers" />\n\n<chapter #_ | —>\n\nA rest.\n\n<chapter | \u200B>\n\nAnother.\n');
    const pages = publishBookPages({ numbered, file, proc, defaultCss: '' });
    assert.deepEqual([...pages.keys()].sort(), ['chapter-2.html', 'chapter.html', 'index.html']);
  });

  check('a heading\'s address is the same name after sec:', () => {
    for (const words of ['Αρχή του ποταμού', '河口', 'Résumé and Café', 'Results 2']) {
      assert.equal(headingAddress(words), `sec:${slugifyPage(words)}`, words);
    }
  });

  check('a book cut into pages: each chapter\'s page is named from its title, in its own letters', () => {
    const { proc, file, numbered } = runOf(BOOK);
    const pages = publishBookPages({ numbered, file, proc, defaultCss: '' });
    // A title with no letter and no digit names no page: the chapter is named from its id, else its type (reply 39-80).
    assert.deepEqual([...pages.keys()].sort(),
      ['chapter.html', 'ch-pause.html', 'index.html', 'résumé-and-café.html', 'αρχή-του-ποταμού.html', 'введение-в-дельты.html', '河口.html'].sort());
    const rail = [...pages.get('index.html').matchAll(/href="([^"#]*\.html)"/g)].map((m) => m[1]);
    for (const name of ['αρχή-του-ποταμού.html', 'введение-в-дельты.html', '河口.html']) assert.ok(rail.includes(name), `the cover links ${name}`);
    assert.ok(pages.get('введение-в-дельты.html').includes('href="αρχή-του-ποταμού.html#ch:arxi"'), 'a reference to another chapter leads to its page');
  });

  check('the live book: the same names, as the chapters\' routes', () => {
    const { file, numbered } = runOf(BOOK);
    const model = buildLiveBook({ numbered, file });
    assert.deepEqual(model.parts.map((p) => p.stem), ['αρχή-του-ποταμού', 'введение-в-дельты', '河口', 'résumé-and-café', 'chapter', 'ch-pause']);
  });

  check('a link whose target is written as a page\'s name leads to that page', () => {
    assert.deepEqual(pagePlaceOf('ελληνικά'), { slug: 'ελληνικά', place: null });
    assert.deepEqual(pagePlaceOf('河口#sec:河口'), { slug: '河口', place: 'sec:河口' });
    assert.equal(pagePlaceOf('Ελληνικά'), null, 'a capital letter: an ordinary address');
    assert.equal(pagePlaceOf('ελληνικά.html'), null, 'a dot: an ordinary address');
    // The name is compared as the rule writes it: an accent typed as a mark of its own (NFD) is the same letter.
    assert.deepEqual(pagePlaceOf('re\u0301sume\u0301'), { slug: 'r\u00e9sum\u00e9', place: null }, 'an accent typed apart');
    // Whatever the rule writes is a page's name, a title that begins with an accent mark too.
    for (const title of ['\u0301Arxi', '河口 2', 'Ölüdeniz']) assert.ok(pagePlaceOf(slugifyPage(title)), `the name of "${title}"`);
    const html = String(buildEnscribePipeline(OPTIONS).processSync('<meta type=article>\n<title | T>\n</meta>\n\nSee <a ελληνικά | the Greek page>.\n'));
    assert.ok(html.includes('data-page-slug="ελληνικά"'), 'the page marks the link for the website to resolve');
    const typedApart = String(buildEnscribePipeline(OPTIONS).processSync('<meta type=article>\n<title | T>\n</meta>\n\nSee <a re\u0301sume\u0301 | the summary>.\n'));
    assert.ok(typedApart.includes('data-page-slug="r\u00e9sum\u00e9"'), 'a link with an accent typed apart is marked with the page\'s name');
  });

  if (failed) throw new Error(`page-names: ${failed} check(s) failed`);
}
