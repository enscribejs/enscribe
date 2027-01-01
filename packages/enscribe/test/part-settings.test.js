// A part's own file holds no settings (master-document.md, §<config>; Ariel, 31 December 2026: a book is one document).
//
// A document's settings are its main file's. A `<config>` in a part's own file (a chapter's, a section's) has no meaning
// there: it is shown as typed where it stands, the run says so at its line (`assembly:config-in-a-part`), and none of
// its settings is read. A file an `<include>` brings in counts as typed where it stands: in the main file its settings
// are the main file's; in a part's file its <config> is shown as typed. Every document here is read as every way of
// building reads it (readPage), and the browser's reading gives the same.

import assert from 'node:assert/strict';
import { buildEnscribePipeline } from '../src/interpreter/index.js';
import { readPage } from '../src/master-document/read-page.js';
import { renderMasterAsync } from '../src/interpreter/browser.js';
import { placeName } from '../src/core/message-file.js';

// Read a document from files held in a map, as every way of building reads it: the page, and the run's messages.
function read(files, name = 'main.emd') {
  const proc = buildEnscribePipeline({});
  const reader = {
    readFile: (n) => { if (!(n in files)) throw new Error('file not found'); return files[n]; },
    ran: () => {},
  };
  const got = readPage(files[name], { name, here: '', path: name, reader, pipelineFor: () => proc });
  return { html: String(proc.stringify(got.tree, got.file)), messages: got.file.messages };
}

// Each heading's number, by its words: "A" → "1.1"; a heading with no number → null.
function numbers(html) {
  const found = {};
  for (const [, inner] of html.matchAll(/<h[1-6]>([\s\S]*?)<\/h[1-6]>/g)) {
    const number = inner.match(/<section-number>([^<]*)<\/section-number>/)?.[1] ?? null;
    found[inner.replace(/<[^>]+>[^<]*<\/section-number>/, '').replace(/<[^>]+>/g, '').trim()] = number;
  }
  return found;
}

const said = (messages, rule) => messages.filter((m) => `${m.source}:${m.ruleId}` === rule || m.ruleId === rule);

const BOOK = (config = '') => `<meta type=book>\n<title | Birds>\n</meta>\n\n${config ? `${config}\n\n` : ''}<chapter src=one.emd />\n<chapter src=two.emd />\n`;
const ONE = (config = '', more = '') => `<meta>\n<title | Herons>\n</meta>\n\n${config ? `${config}\n\n` : ''}<# Wading #>\n\nHerons wade.\n${more}`;
const TWO = (more = '') => `<meta>\n<title | Owls>\n</meta>\n\n<# Hunting #>\n\nOwls hunt at night.\n${more}`;

export async function run() {
  let passed = 0;
  const RULE = 'assembly:config-in-a-part';
  // The paragraph a <config> shown as typed makes on the page.
  const shown = (html) => [...html.matchAll(/<p>(&#x3C;config[^<]*)<\/p>/g)].map((m) => m[1].replace(/&#x3C;/g, '<'));

  // 1. A <config> at the top of a chapter's own file is shown as typed where it stands, with one run warning at its line,
  // and none of its settings is read.
  {
    const { html, messages } = read({ 'main.emd': BOOK(), 'one.emd': ONE('<config +number-sections toc-title="Inside" />'), 'two.emd': TWO() });
    assert.deepEqual(shown(html), ['<config +number-sections toc-title="Inside" />'], `shown as typed, its quotes straight: ${shown(html)}`);
    const told = said(messages, RULE);
    assert.deepEqual(told.map((m) => [placeName(m.place), m.line]), [['one.emd', 3]], `one warning, in one.emd at line 3: ${told.map(String)}`);
    assert.ok(told[0].reason.includes('main file'), 'it says where settings go');
    assert.deepEqual(Object.values(numbers(html)), [null, null, null, null, null], 'none of its settings is read');
    const [one] = html.split('Herons wade.');
    assert.ok(one.indexOf('&#x3C;config') > one.indexOf('<h2>Herons'), 'it stands where it was written, in chapter one');
    console.log("PASS: a <config> in a chapter's own file is shown as typed, said at its line, and not read");
    passed++;
  }

  // 2. The main file's settings hold for every chapter, whatever a chapter's own file writes.
  {
    const n = numbers(read({ 'main.emd': BOOK('<config +number-sections />'), 'one.emd': ONE('<config -number-sections />'), 'two.emd': TWO() }).html);
    assert.deepEqual([n.Herons, n.Wading, n.Owls, n.Hunting], ['1', '1.1', '2', '2.1'], `the main file's setting holds in chapter one too: ${JSON.stringify(n)}`);
    console.log("PASS: the main file's settings hold for every chapter");
    passed++;
  }

  // 3. An include in the main file is the main file's, as typed there: its settings are read, and nothing is shown. An
  // include in a chapter's own file is typed there: its <config> is shown as typed, said in the included file.
  {
    const inMain = read({
      'main.emd': '<meta type=book>\n<title | Birds>\n</meta>\n\n<include src=settings.emd />\n\n<chapter src=one.emd />\n<chapter src=two.emd />\n',
      'settings.emd': '<config +number-sections />\n', 'one.emd': ONE(), 'two.emd': TWO(),
    });
    assert.equal(numbers(inMain.html).Hunting, '2.1', 'an include in the main file sets the whole book');
    assert.deepEqual([shown(inMain.html), said(inMain.messages, RULE)], [[], []], 'nothing shown, nothing said');
    const inChapter = read({
      'main.emd': BOOK(), 'one.emd': '<meta>\n<title | Herons>\n</meta>\n\n<include src=one-settings.emd />\n\n<# Wading #>\n\nHerons wade.\n',
      'one-settings.emd': '<config +number-sections />\n', 'two.emd': TWO(),
    });
    assert.deepEqual(shown(inChapter.html), ['<config +number-sections />'], 'shown as typed');
    assert.deepEqual(said(inChapter.messages, RULE).map((m) => placeName(m.place)), ['one-settings.emd'], 'said in the file it is written in');
    assert.equal(numbers(inChapter.html).Wading, null, 'not read');
    console.log("PASS: an include is typed where it stands: the main file's settings in the main file, shown as typed in a chapter's");
    passed++;
  }

  // 4. A section's own file in an article is a part's own file too.
  {
    const { html, messages } = read({
      'main.emd': '<meta type=article>\n<title | Wetlands>\n</meta>\n\n<section src=s1.emd | Reeds>\n',
      's1.emd': '<config +number-sections />\n\n<## Roots ##>\n\nDeep.\n',
    });
    assert.deepEqual(shown(html), ['<config +number-sections />'], 'shown as typed');
    assert.equal(said(messages, RULE).length, 1, 'said once');
    assert.equal(numbers(html).Roots, null, 'not read');
    console.log("PASS: a section's own file in an article holds no settings either");
    passed++;
  }

  // 5. strict-mode in a chapter's own file: the <config> is shown as typed like any other, with one warning; the
  // document's register reads the chapter (Ariel, S4: strict mode is set once for the whole document).
  {
    const { html, messages } = read({ 'main.emd': BOOK(), 'one.emd': ONE('<config strict-mode=canonical />', '\nSome *stars*.\n'), 'two.emd': TWO() });
    assert.deepEqual(shown(html), ['<config strict-mode=canonical />'], 'shown as typed');
    assert.equal(messages.filter((m) => String(m.reason).includes('strict-mode') || `${m.source}:${m.ruleId}` === RULE).length, 1, 'one warning');
    assert.ok(/<i>stars<\/i>/.test(html), "the chapter is read in the document's register");
    assert.ok(!html.includes('enscribe-strict-override-error'), "no second mark: the tag shown as typed is the page's mark");
    console.log("PASS: strict-mode in a chapter's own file is shown as typed, with one warning, and not read");
    passed++;
  }

  // 6. strict-mode in a file an include of the main file brings in keeps #460's mark and warning, since the register is
  // settled before assembly; the include's other settings are the main file's.
  {
    const { html } = read({
      'main.emd': '<meta type=book>\n<title | Birds>\n</meta>\n\n<include src=settings.emd />\n\n<chapter src=one.emd />\n<chapter src=two.emd />\n',
      'settings.emd': '<config strict-mode=sigil +number-sections />\n', 'one.emd': ONE(), 'two.emd': TWO(),
    });
    assert.ok(html.includes('enscribe-strict-override-error'), "#460's mark");
    assert.equal(numbers(html).Wading, '1.1', 'its other setting is the main file\'s');
    console.log("PASS: strict-mode in an include of the main file keeps #460's mark; its other settings hold");
    passed++;
  }

  // 7. A file an include brings into two chapters is shown as typed at each place, and said at each.
  {
    const { html, messages } = read({
      'main.emd': BOOK(),
      'one.emd': '<meta>\n<title | Herons>\n</meta>\n\n<include src=shared.emd />\n\n<# Wading #>\n\nMud.\n',
      'two.emd': '<meta>\n<title | Owls>\n</meta>\n\n<include src=shared.emd />\n\n<# Hunting #>\n\nMice.\n',
      'shared.emd': '<config +number-sections />\n',
    });
    assert.equal(shown(html).length, 2, 'shown at each place');
    assert.equal(said(messages, RULE).length, 2, 'said at each place');
    console.log('PASS: one file brought into two chapters is shown as typed at each place');
    passed++;
  }

  // 8. A <config> written in the main file, under a chapter's heading, is the main file's: it holds for the whole book.
  {
    const n = numbers(read({ 'main.emd': '<meta type=book>\n<title | Birds>\n</meta>\n\n<chapter | Herons>\n\n<# Wading #>\n\nMud.\n\n<chapter | Owls>\n\n<config +number-sections />\n\n<# Hunting #>\n\nMice.\n' }).html);
    assert.deepEqual([n.Wading, n.Hunting], ['1.1', '2.1'], `the main file's setting, wherever it stands in it: ${JSON.stringify(n)}`);
    console.log("PASS: a <config> under a chapter's heading in the main file holds for the whole book");
    passed++;
  }

  // 9. The browser's reading shows the same page.
  {
    const files = { 'main.emd': BOOK('<config +number-sections />'), 'one.emd': ONE('<config -number-sections />'), 'two.emd': TWO() };
    const html = await renderMasterAsync(files['main.emd'], { masterName: 'main.emd', loadSource: async (src) => files[src] });
    assert.deepEqual([numbers(html), shown(html)], [numbers(read(files).html), shown(read(files).html)], 'the same numbers and the same tag shown, live and built');
    console.log("PASS: the browser's reading shows the same");
    passed++;
  }

  console.log(`part-settings: ${passed}/9 passed`);
  assert.equal(passed, 9, 'every case ran');
}
