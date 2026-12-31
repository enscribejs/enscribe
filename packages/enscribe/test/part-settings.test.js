// A part's own file keeps its settings (master-document.md, §`<config>`; design-nearest-setting-wins, branch 1).
//
// A `<config>` holds for the file it is written in. A file a part names (a chapter's, a section's) is the part's own:
// the settings a part may set (`holdsFor: 'part'` in the list of settings) hold for what it holds, and win over the
// main file's. A file an `<include>` brings in is the including file's. Any other setting written in a part's own file
// is said at its line (`config:not-in-part`) and not used. Every document here is read as every way of building reads
// it (readPage), and the browser's reading gives the same. A file brought in at two places takes each place's settings.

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

const BOOK = (config = '') => `<meta type=book title="Birds" />\n\n${config ? `${config}\n\n` : ''}<chapter src=one.emd />\n<chapter src=two.emd />\n`;
const ONE = (config = '', more = '') => `<meta title="Herons" />\n\n${config ? `${config}\n\n` : ''}<# Wading #>\n\nHerons wade.\n${more}`;
const TWO = (more = '') => `<meta title="Owls" />\n\n<# Hunting #>\n\nOwls hunt at night.\n${more}`;

export async function run() {
  let passed = 0;

  // 1. A chapter's own file numbers its sections; the other chapter stays as the main file says (unnumbered).
  {
    const { html, messages } = read({ 'main.emd': BOOK(), 'one.emd': ONE('<config +number-sections />'), 'two.emd': TWO() });
    const n = numbers(html);
    assert.equal(n.Wading, '1.1', `chapter one's own file numbers its section: ${JSON.stringify(n)}`);
    assert.equal(n.Hunting, null, `chapter two keeps the main file's setting, no number: ${JSON.stringify(n)}`);
    assert.equal(n.Herons, null, "the chapter's own heading is numbered where it is named, by the main file");
    assert.deepEqual(said(messages, 'config:not-in-part'), [], 'number-sections is a setting a part may set: nothing is said');
    console.log("PASS: a chapter's own file numbers its own sections, and no other chapter's");
    passed++;
  }

  // 2. The main file numbers the sections; a chapter's own file turns its own off. Its own wins, for it alone.
  {
    const { html } = read({ 'main.emd': BOOK('<config +number-sections />'), 'one.emd': ONE('<config -number-sections />'), 'two.emd': TWO() });
    const n = numbers(html);
    assert.equal(n.Herons, '1', `the chapter's heading keeps the main file's number: ${JSON.stringify(n)}`);
    assert.equal(n.Wading, null, `chapter one's own setting wins over the main file's: ${JSON.stringify(n)}`);
    assert.equal(n.Owls, '2', 'chapter two is numbered by the main file');
    assert.equal(n.Hunting, '2.1', 'and so are its sections');
    console.log("PASS: a chapter's own setting wins over the main file's, for that chapter alone");
    passed++;
  }

  // 3. An included file is the file that includes it: in the main file, its settings hold for the whole document; in a
  // chapter's own file, for that chapter.
  {
    const inMain = read({
      'main.emd': `<meta type=book title="Birds" />\n\n<include src=settings.emd />\n\n<chapter src=one.emd />\n<chapter src=two.emd />\n`,
      'settings.emd': '<config +number-sections />\n', 'one.emd': ONE(), 'two.emd': TWO(),
    });
    assert.equal(numbers(inMain.html).Hunting, '2.1', `an include in the main file sets the whole book: ${JSON.stringify(numbers(inMain.html))}`);
    const inChapter = read({
      'main.emd': BOOK(), 'one.emd': `<meta title="Herons" />\n\n<include src=one-settings.emd />\n\n<# Wading #>\n\nHerons wade.\n`,
      'one-settings.emd': '<config +number-sections />\n', 'two.emd': TWO(),
    });
    const n = numbers(inChapter.html);
    assert.equal(n.Wading, '1.1', `an include in chapter one's file sets chapter one: ${JSON.stringify(n)}`);
    assert.equal(n.Hunting, null, 'and not chapter two');
    assert.deepEqual(said(inChapter.messages, 'config:not-in-part'), [], 'nothing is said');
    console.log('PASS: an included file is the file that includes it, in the main file and in a chapter\'s');
    passed++;
  }

  // 4. A section's own file, in an article: its setting holds for what it holds; the section's own heading is
  // numbered where it is named.
  {
    const { html } = read({
      'main.emd': '<meta type=article title="Wetlands" />\n\n<config +number-sections />\n\n<section src=s1.emd | Reeds>\n\n<section src=s2.emd | Mud>\n',
      's1.emd': '<## Roots ##>\n\nDeep.\n', 's2.emd': '<config -number-sections />\n\n<## Worms ##>\n\nMany.\n',
    });
    const n = numbers(html);
    assert.deepEqual([n.Reeds, n.Roots, n.Mud, n.Worms], ['1', '1.1', '2', null], `each file numbers what it holds: ${JSON.stringify(n)}`);
    console.log("PASS: a section's own file sets what it holds; its heading is numbered where it is named");
    passed++;
  }

  // 5. A setting that holds for the whole document, written in a chapter's own file: said once at its line, in that
  // file, and not used.
  {
    const { html, messages } = read({ 'main.emd': BOOK(), 'one.emd': ONE('<config +toc theme=tufte />'), 'two.emd': TWO() });
    const told = said(messages, 'config:not-in-part');
    assert.deepEqual(told.map((m) => placeName(m.place)), ['one.emd', 'one.emd'], `each setting is said once, in one.emd: ${told.map(String)}`);
    assert.ok(told.some((m) => m.reason.includes('`toc`')) && told.some((m) => m.reason.includes('`theme`')), 'each names its setting');
    assert.ok(!html.includes('class="enscribe-contents"'), 'toc is not used');
    assert.ok(!/\/\* Tufte theme/.test(html), 'theme is not used');
    console.log("PASS: a setting for the whole document, in a chapter's own file, is said at its line and not used");
    passed++;
  }

  // 6. strict-mode in a chapter's own file: the flag where it stood, and one message, not two.
  {
    const { html, messages } = read({ 'main.emd': BOOK(), 'one.emd': ONE('<config strict-mode=sigil +number-sections />'), 'two.emd': TWO() });
    assert.ok(html.includes('enscribe-strict-override-error'), 'the flag stands where the declaration stood');
    const aboutStrict = messages.filter((m) => String(m.reason).includes('strict-mode'));
    assert.equal(aboutStrict.length, 1, `one message about strict-mode, the assembler's (#460): ${aboutStrict.map((m) => m.reason)}`);
    assert.deepEqual(said(messages, 'config:not-in-part'), [], 'not said a second time');
    assert.equal(numbers(html).Wading, '1.1', "the same <config>'s other setting holds for the chapter");
    console.log("PASS: strict-mode in a chapter's own file: the flag, one message, and the <config>'s other settings hold");
    passed++;
  }

  // 7. quiet in a chapter's own file hushes what is said of that file alone.
  {
    const { messages } = read({ 'main.emd': BOOK(), 'one.emd': ONE('<config +quiet />', '\n<flooble | odd>\n'), 'two.emd': TWO('\n<flooble | odd>\n') });
    const unknown = messages.filter((m) => String(m.reason).includes('flooble'));
    assert.deepEqual(unknown.map((m) => placeName(m.place)), ['two.emd'], `only two.emd's unknown tag is said: ${unknown.map((m) => placeName(m.place))}`);
    console.log("PASS: quiet in a chapter's own file hushes that file alone");
    passed++;
  }

  // 8. show-source, parse-data-tables and number-figures in a chapter's own file hold for that chapter alone.
  {
    const DIAGRAM = '\n<diagram mermaid>\ngraph LR\n  A --> B\n</diagram>\n';
    const TABLE = '\n<table csv | a,b\n1,<b | bold>\n>\n';
    const FIGURE = (id) => `\n<fig #fig:${id} src=pic.svg alt="A bird" | A bird.>\n`;
    const { html } = read({
      'main.emd': BOOK(),
      'one.emd': ONE('<config +show-source +parse-data-tables -number-figures />', DIAGRAM + TABLE + FIGURE('heron')),
      'two.emd': TWO(DIAGRAM + TABLE + FIGURE('owl')),
    });
    const [one, two] = html.split('Owls hunt at night.');
    assert.equal((one.match(/<details class="enscribe-source">/g) ?? []).length, 1, 'chapter one shows its diagram\'s source');
    assert.equal((two.match(/<details class="enscribe-source">/g) ?? []).length, 0, 'chapter two does not');
    assert.ok(/<td><b>bold<\/b><\/td>/.test(one), "chapter one's table cell is read");
    assert.ok(!/<td><b>bold<\/b><\/td>/.test(two), "chapter two's is not");
    assert.ok(!/<figure-label>/.test(one), "chapter one's figure has no number");
    assert.ok(/<figure-label>/.test(two), "chapter two's labelled figure has its number");
    console.log("PASS: show-source, parse-data-tables and number-figures in a chapter's own file hold for it alone");
    passed++;
  }

  // 9. The browser's reading gives the same numbers as the command's.
  {
    const files = { 'main.emd': BOOK('<config +number-sections />'), 'one.emd': ONE('<config -number-sections />'), 'two.emd': TWO() };
    const html = await renderMasterAsync(files['main.emd'], { masterName: 'main.emd', loadSource: async (src) => files[src] });
    assert.deepEqual(numbers(html), numbers(read(files).html), 'the same numbers, live and built');
    console.log("PASS: the browser's reading numbers each chapter as the command does");
    passed++;
  }

  // 10. One file brought in by two chapters takes, at each place, the settings of the chapter it is brought into.
  {
    const { html } = read({
      'main.emd': BOOK('<config +number-sections />'),
      'one.emd': `<meta title="Herons" />\n\n<config -number-sections />\n\n<include src=shared.emd />\n`,
      'two.emd': `<meta title="Owls" />\n\n<include src=shared.emd />\n`,
      'shared.emd': '<# Feathers #>\n\nEvery bird has them.\n',
    });
    const found = [...html.matchAll(/<h3>([\s\S]*?)Feathers<\/h3>/g)].map((m) => m[1].match(/<section-number>([^<]*)</)?.[1] ?? null);
    assert.deepEqual(found, [null, '2.1'], `the shared section: unnumbered in chapter one, numbered in chapter two: ${JSON.stringify(found)}`);
    console.log('PASS: one file brought in by two chapters takes each chapter\'s settings');
    passed++;
  }

  // 11. A section made from a Markdown heading stands where the heading was written: its file's setting numbers it.
  {
    const on = numbers(read({ 'main.emd': BOOK(), 'one.emd': '<meta title="Herons" />\n\n<config +number-sections />\n\n# Wading\n\nHerons wade.\n', 'two.emd': TWO() }).html);
    assert.equal(on.Wading, '1.1', `a Markdown heading in chapter one's file is numbered by it: ${JSON.stringify(on)}`);
    const off = numbers(read({ 'main.emd': BOOK('<config +number-sections />'), 'one.emd': '<meta title="Herons" />\n\n<config -number-sections />\n\n# Wading\n\nHerons wade.\n', 'two.emd': TWO() }).html);
    assert.equal(off.Wading, null, `and left unnumbered by it: ${JSON.stringify(off)}`);
    console.log("PASS: a section made from a Markdown heading takes its own file's setting");
    passed++;
  }

  // 12. A section file named by a chapter file that sets nothing itself takes the chapter file's setting, two levels out.
  {
    const n = numbers(read({
      'main.emd': BOOK('<config +number-sections />'),
      'one.emd': '<meta title="Herons" />\n\n<config -number-sections />\n\n<section src=deep.emd | Deep>\n',
      'deep.emd': '<## Below ##>\n\nMud.\n', 'two.emd': TWO(),
    }).html);
    assert.deepEqual([n.Herons, n.Deep, n.Below, n.Hunting], ['1', null, null, '2.1'], `deep.emd takes one.emd's setting: ${JSON.stringify(n)}`);
    console.log("PASS: a part's file that sets nothing takes the setting of the file that names it, and so outward");
    passed++;
  }

  // 13. One part's file named by two chapters takes, at each place, the settings of the chapter that names it there.
  {
    const { html } = read({
      'main.emd': BOOK('<config +number-sections />'),
      'one.emd': '<meta title="Herons" />\n\n<config -number-sections />\n\n<section src=shared.emd | Shared>\n',
      'two.emd': '<meta title="Owls" />\n\n<section src=shared.emd | Shared>\n',
      'shared.emd': '<## Deep ##>\n\nDown.\n',
    });
    const deep = [...html.matchAll(/<h4>([\s\S]*?)Deep<\/h4>/g)].map((m) => m[1].match(/<section-number>([^<]*)</)?.[1] ?? null);
    assert.deepEqual(deep, [null, '2.1.1'], `the shared file: unnumbered in chapter one, numbered in chapter two: ${JSON.stringify(deep)}`);
    console.log("PASS: a part's file named by two chapters takes each chapter's settings");
    passed++;
  }

  // 14. number-depth in a chapter's own file: its own depth, for it alone.
  {
    const n = numbers(read({
      'main.emd': BOOK('<config +number-sections />'),
      'one.emd': '<meta title="Herons" />\n\n<config number-depth=2 />\n\n<# Wading #>\n\n<## Feeding ##>\n\nFish.\n',
      'two.emd': '<meta title="Owls" />\n\n<# Hunting #>\n\n<## Listening ##>\n\nMice.\n',
    }).html);
    assert.deepEqual([n.Wading, n.Feeding, n.Hunting, n.Listening], ['1.1', null, '2.1', '2.1.1'], `each chapter's own depth: ${JSON.stringify(n)}`);
    console.log("PASS: number-depth in a chapter's own file holds for it alone");
    passed++;
  }

  // 15. A section's own file numbers what it holds, though its own heading, named in the main file, is not numbered:
  // the heading counts in its level, as a chapter does.
  {
    const n = numbers(read({
      'main.emd': '<meta type=article title="Wetlands" />\n\n<section src=s1.emd | Reeds>\n\n<section src=s2.emd | Mud>\n',
      's1.emd': '<config +number-sections />\n\n<## Roots ##>\n\nDeep.\n', 's2.emd': '<## Worms ##>\n\nMany.\n',
    }).html);
    assert.deepEqual([n.Reeds, n.Roots, n.Mud, n.Worms], [null, '1.1', null, null], `s1.emd numbers what it holds: ${JSON.stringify(n)}`);
    console.log("PASS: a section's own file numbers what it holds under its unnumbered heading");
    passed++;
  }

  // 16. A box in a chapter's own file keeps its own <config>: the box is read in a run of its own, whose settings are its.
  {
    const { html, messages } = read({
      'main.emd': BOOK(),
      'one.emd': ONE('', '\n<fig #fig:heron src=pic.svg alt="A heron" | A heron.>\n\n<minipage #mp:c |\n<config xref-prefix-fig=Bird. />\nInside: <xref @fig:heron>.\n>\n'),
      'two.emd': TWO(),
    });
    assert.ok(/Inside: <a[^>]*>Bird\. 1</.test(html), `the box's own setting holds in the box: ${(html.match(/Inside: [^\n]{0,120}/) ?? [''])[0]}`);
    assert.deepEqual(said(messages, 'config:not-in-part'), [], 'nothing is said of it');
    console.log("PASS: a box in a chapter's own file keeps its own <config>");
    passed++;
  }

  console.log(`part-settings: ${passed}/16 passed`);
  assert.equal(passed, 16, 'every case ran');
}
