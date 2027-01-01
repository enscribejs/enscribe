// A tag allowed once (notes/specs/shorthand-syntax.md, "What each place reads", "A tag allowed once"; shape-tokens.md,
// "How many a place holds: `occurs`"): Ariel, 31 December 2026, "Where only one is allowed, the first one stands. A
// later one is not used, and the author is told.", and the list of such tags, 21:15, "YEs" (reply 93 to session 41).
// And a setting written twice in one opener (shorthand-syntax.md, "Attribute forms"): the first stands, and the run
// says so.
//
// - A second <meta>, <config> or <abstract> at the top of a file is shown as typed, with a run warning; the first
//   stands. A second <config>'s settings are not used.
// - A second <title> or <subtitle> in a <meta>, <caption> in a figure (on lines of their own, or in a line of words),
//   <summary> in a <details> and <name> in a statement: the same, each inside the tag that holds it.
// - One of each in each of two places is read, and nothing is said: a caption in each of two figures.
// - A website's menu: a <config> after each page's item is that page's, so each is read.
// - A setting written twice in one opener keeps the first: twice as a keyword, as a switch, in both spellings; so does
//   an id given twice.
//
// Every input here was written for this test.

import assert from 'node:assert/strict';
import { VFile } from 'vfile';
import { buildEnscribePipeline } from '../src/interpreter/index.js';
import { readPage } from '../src/master-document/read-page.js';
import { ENSCRIBE_CONFIG } from '../src/core/file-data-keys.js';

function read(files, name = 'main.emd') {
  const proc = buildEnscribePipeline({});
  const reader = { readFile: (n) => { if (!(n in files)) throw new Error('file not found'); return files[n]; }, ran: () => {} };
  const got = readPage(files[name], { name, here: '', path: name, reader, pipelineFor: () => proc });
  return { html: String(proc.stringify(got.tree, got.file)), messages: got.file.messages, settings: got.file.data[ENSCRIBE_CONFIG] };
}
const said = (messages, rule) => messages.filter((m) => m.ruleId === rule).map((m) => `${m.line}:${m.column} ${m.reason}`);
const count = (hay, needle) => hay.split(needle).length - 1;
const BODY = '<# Reeds #>\n\nWords.\n';

export async function run() {
  let passed = 0;

  // ── at the top of a file ──
  {
    const { html, messages } = read({ 'main.emd': '<meta type=article>\n<title | The first>\n</meta>\n\nWords.\n\n<meta type=article>\n<title | The second>\n</meta>\n' });
    assert.match(html, /<h1>The first<\/h1>/, 'the first <meta> stands: its title is the title');
    assert.ok(html.includes('&#x3C;meta type=article>'), `the second is shown as typed\n${html}`);
    assert.deepEqual(said(messages, 'allowed-once'), ['7:1 meta — a second <meta> at the top of the file; shown as typed. A file holds one <meta>.'],
      `said once, at its line: ${messages.map(String).join(' | ')}`);
    console.log('PASS: a second <meta> at the top of a file is shown as typed, with its run warning; the first stands');
    passed++;
  }
  {
    const { html, messages, settings } = read({ 'main.emd': `<meta type=article>\n<title | T>\n</meta>\n\n<config +toc />\n\n<config +number-sections />\n\n${BODY}` });
    assert.equal(settings.get('toc'), true, "the first <config>'s setting stands");
    assert.equal(settings.has('number-sections'), false, "the second <config>'s settings are not used");
    assert.ok(html.includes('&#x3C;config +number-sections />'), 'it is shown as typed');
    assert.deepEqual(said(messages, 'allowed-once'), ['7:1 config — a second <config> at the top of the file; shown as typed. A file holds one <config>.']);
    assert.deepEqual(said(messages, 'set-twice'), [], 'no setting is said as given twice: the second tag is not read');
    console.log("PASS: a second <config> is shown as typed, and none of its settings is used");
    passed++;
  }
  {
    const { html, messages } = read({ 'main.emd': '<meta type=article>\n<title | T>\n</meta>\n\n<abstract | One.>\n\n<abstract | Two.>\n\nWords.\n' });
    assert.equal(count(html, 'One.'), 1);
    assert.ok(html.includes('&#x3C;abstract | Two.>'), 'the second abstract is shown as typed');
    assert.deepEqual(said(messages, 'allowed-once'), ['7:1 abstract — a second <abstract> at the top of the file; shown as typed. A file holds one <abstract>.']);
    console.log('PASS: a second <abstract> at the top of a file is shown as typed');
    passed++;
  }

  // ── inside the tag that holds it ──
  {
    const cases = [
      ['title', '<meta type=article>\n<title | One>\n<title | Two>\n</meta>\n\nWords.\n', '3:1 title — a second <title> inside <meta>; shown as typed. A <meta> holds one <title>.', '&#x3C;title | Two>'],
      ['subtitle', '<meta type=article>\n<title | T>\n<subtitle | One>\n<subtitle | Two>\n</meta>\n\nWords.\n', '4:1 subtitle — a second <subtitle> inside <meta>; shown as typed. A <meta> holds one <subtitle>.', '&#x3C;subtitle | Two>'],
      ['caption', '<meta type=article>\n<title | T>\n</meta>\n\n<fig src=a.png>\n<caption | One>\n<caption | Two>\n</fig>\n', '7:1 caption — a second <caption> inside <fig>; shown as typed. A <fig> holds one <caption>.', '&#x3C;caption | Two>'],
      ['caption in a line', '<meta type=article>\n<title | T>\n</meta>\n\n<fig src=a.png>\nWords <caption | One> and <caption | Two>.\n</fig>\n', '6:27 caption — a second <caption> inside <fig>; shown as typed. A <fig> holds one <caption>.', '&#x3C;caption | Two>'],
      ['summary', '<meta type=article>\n<title | T>\n</meta>\n\n<details>\n<summary | One>\n<summary | Two>\n\nWords.\n</details>\n', '7:1 summary — a second <summary> inside <details>; shown as typed. A <details> holds one <summary>.', '&#x3C;summary | Two>'],
      ['name', '<meta type=article>\n<title | T>\n</meta>\n\n<theorem>\n<name | One>\n<name | Two>\n\nWords.\n</theorem>\n', '7:1 name — a second <name> inside <theorem>; shown as typed. A <theorem> holds one <name>.', '&#x3C;name | Two>'],
    ];
    for (const [what, source, warning, typed] of cases) {
      const { html, messages } = read({ 'main.emd': source });
      assert.ok(html.includes('One'), `${what}: the first stands`);
      assert.ok(html.includes(typed), `${what}: the second is shown as typed\n${html}`);
      assert.deepEqual(said(messages, 'allowed-once'), [warning], `${what}: said once, at its place: ${messages.map(String).join(' | ')}`);
    }
    console.log('PASS: a second <title>, <subtitle>, <caption> (on its own line or in a line), <summary> and <name> inside the tag that holds it is shown as typed');
    passed++;
  }

  // ── at the top of a file, each part of the outline is a place for the tags it names ──
  {
    const book = '<meta type=book>\n<title | A book>\n</meta>\n\n<chapter #ch:one />\n\n<meta>\n<title | One>\n</meta>\n\nWords.\n\n<chapter #ch:two />\n\n<meta>\n<title | Two>\n</meta>\n\nMore.\n';
    const each = read({ 'main.emd': book });
    assert.deepEqual(said(each.messages, 'allowed-once'), [], `a book's <meta> and each chapter's own: nothing said: ${each.messages.map(String).join(' | ')}`);
    assert.ok(each.html.includes('One') && each.html.includes('Two') && !each.html.includes('&#x3C;meta'), 'each chapter has its own title; none is typed');
    const again = read({ 'main.emd': book.replace('<meta>\n<title | Two>\n</meta>\n', '<meta>\n<title | Two>\n</meta>\n\n<meta>\n<title | Three>\n</meta>\n') });
    assert.deepEqual(said(again.messages, 'allowed-once'), ['19:1 meta — a second <meta> in this <chapter>; shown as typed. A <chapter> holds one <meta>.'],
      `a second <meta> after one chapter's tag: shown as typed: ${again.messages.map(String).join(' | ')}`);
    const config = read({ 'main.emd': '<meta type=book>\n<title | B>\n</meta>\n\n<config +toc />\n\n<chapter #ch:one />\n\n<config +number-sections />\n\nWords.\n' });
    assert.deepEqual(said(config.messages, 'allowed-once'), ['9:1 config — a second <config> at the top of the file; shown as typed. A file holds one <config>.'],
      'a <config> after a chapter\'s tag is still the file\'s second: no part names a <config>');
    console.log("PASS: at the top of a file, each chapter's own <meta> is its own; a second after one chapter, and a second <config>, are shown as typed");
    passed++;
  }

  // ── one in each of two places ──
  {
    const { messages } = read({ 'main.emd': '<meta type=article>\n<title | T>\n</meta>\n\n<fig src=a.png>\n<caption | One>\n</fig>\n\n<fig src=b.png>\n<caption | Two>\n</fig>\n' });
    assert.deepEqual(said(messages, 'allowed-once'), [], 'a caption in each of two figures: nothing said');
    console.log('PASS: one of a tag in each of two places is read, and nothing is said');
    passed++;
  }

  // ── a website's menu: each page's text is a place of its own ──
  {
    const proc = buildEnscribePipeline({});
    const menu = (page2) => '<meta type=website>\n<title | A site>\n</meta>\n\n<nav>\n<item src="home.emd" +homepage | Home>\n<config theme=tufte />\n<item src="about.emd" | About>\n' + page2 + '<nav-group title="More">\n<item src="one.emd" | One>\n<config +toc />\n<item src="two.emd" | Two>\n<config +toc />\n</nav-group>\n</nav>\n';
    const run = (source) => { const file = new VFile({ path: 'site.emd', value: source }); const html = String(proc.stringify(proc.runSync(proc.parse(source), file), file)); return { html, messages: file.messages }; };
    const each = run(menu('<config theme=default />\n'));
    assert.deepEqual(said(each.messages, 'allowed-once'), [], 'a <config> after each page\'s item, in a group too: nothing is said');
    assert.ok(!each.html.includes('&#x3C;config'), 'and none is shown as typed');
    const two = run(menu('<config theme=default />\n<config +toc />\n'));
    assert.deepEqual(said(two.messages, 'allowed-once'), ['10:1 config — a second <config> in a page written in the menu; shown as typed. A page holds one <config>.'],
      `two in one page: the second is shown as typed: ${two.messages.map(String).join(' | ')}`);
    console.log("PASS: a website's menu: the <config> after each page's item is read, in a group too; a second in one page is shown as typed");
    passed++;
  }

  // ── a setting written twice in one opener: the first stands ──
  {
    const cases = [
      ['a keyword twice', '<config toc=true toc=false />', true, '5:1 config — `toc` is written twice in this tag; the first, `true`, stands, and this one is not used.'],
      ['a switch twice', '<config +toc -toc />', true, '5:1 config — `toc` is written twice in this tag; the first, `true`, stands, and this one is not used.'],
      ['a switch, then a keyword', '<config +toc toc=false />', true, '5:1 config — `toc` is written twice in this tag; the first, `true`, stands, and this one is not used.'],
    ];
    for (const [what, line, value, warning] of cases) {
      const { settings, messages } = read({ 'main.emd': `<meta type=article>\n<title | T>\n</meta>\n\n${line}\n\n${BODY}` });
      assert.equal(settings.get('toc'), value, `${what}: the first stands`);
      assert.deepEqual(said(messages, 'written-twice'), [warning], `${what}: said once: ${messages.map(String).join(' | ')}`);
    }
    const { html, messages } = read({ 'main.emd': '<meta type=article>\n<title | T>\n</meta>\n\n<fig #fig:one #fig:two src=a.png | A picture.>\n\nSee <xref @fig:one>.\n' });
    assert.ok(html.includes('id="fig:one"') && !html.includes('id="fig:two"'), 'an id given twice: the first stands');
    assert.deepEqual(said(messages, 'written-twice'), ['5:1 fig — an id is written twice in this tag; the first, `fig:one`, stands, and this one is not used.']);
    console.log('PASS: a setting written twice in one opener keeps the first, in either spelling, and so does an id; the run says so once');
    passed++;
  }

  return passed;
}
