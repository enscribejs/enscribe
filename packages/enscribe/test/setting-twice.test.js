// A setting written twice: the first stands (Ariel, 31 December 2026, 16:35: "Where only one is allowed, the first one
// stands. A later one is not used, and the author is told." — "Yes. That's the new rule."; master-document.md, §<config>).
//
// For the author, in one sentence: a file holds one `<config>`, and a setting keeps the first value it is given. So a
// second `<config>` in a file is shown as typed, and none of its settings is used (the reader's run warning,
// `allowed-once`; tag-allowed-once.test.js). A setting written twice in one `<config>` keeps the first (the gate's run
// warning, `written-twice`). A file the main file brings in holds no settings (part-settings.test.js), so two `<config>`
// tags meet in one document only on a page of a website: its own file's, and one in the menu's text after its item,
// which joins the page. There the first setting of a name stands; a later one is not used, and a run warning
// (`config:set-twice`) says so at its tag, naming the setting and the value that stands. A value that is no setting (a word the setting does not take, a retired word) sets
// nothing, so it neither stands nor is said twice.

import assert from 'node:assert/strict';
import { buildEnscribePipeline } from '../src/interpreter/index.js';
import { readPage } from '../src/master-document/read-page.js';
import { ENSCRIBE_CONFIG } from '../src/core/file-data-keys.js';

function read(files, name = 'main.emd', menuText = null) {
  const proc = buildEnscribePipeline({});
  const reader = { readFile: (n) => { if (!(n in files)) throw new Error('file not found'); return files[n]; }, ran: () => {} };
  // A website's page is read with the menu's text after its item, which joins it (website.md, "One reading of a page").
  const trailing = menuText === null ? undefined : proc.parse(menuText).children;
  const got = readPage(files[name], { name, here: '', path: name, reader, pipelineFor: () => proc, trailing });
  return { html: String(proc.stringify(got.tree, got.file)), messages: got.file.messages, settings: got.file.data[ENSCRIBE_CONFIG] };
}
const twice = (messages) => messages.filter((m) => `${m.source}:${m.ruleId}` === 'config:set-twice');
const byRule = (messages, rule) => messages.filter((m) => m.ruleId === rule);
const BODY = '<# Reeds #>\n\nWords.\n';

export async function run() {
  let passed = 0;

  // 1. A switch set in a second <config> of the file: that <config> is shown as typed, so the first stands, and the reader
  //    says so at its line; no setting is said as set twice.
  {
    const { html, messages, settings } = read({ 'main.emd': `<meta type=article>\n<title | T>\n</meta>\n\n<config +toc />\n\n<config -toc />\n\n${BODY}` });
    assert.equal(settings.get('toc'), true, 'the first stands');
    assert.ok(html.includes('class="enscribe-contents"'), 'the contents list is shown');
    assert.equal(twice(messages).length, 0, `no setting is said as set twice: ${messages.map(String)}`);
    assert.deepEqual(byRule(messages, 'allowed-once').map((m) => m.line), [7], 'the second <config> is said, at its line');
    console.log('PASS: a switch set in a second <config> of the file: that <config> is shown as typed, and the first stands');
    passed++;
  }

  // 2. A setting with a value, written twice in one <config>: the first value stands, and the gate says so.
  {
    const { settings, messages } = read({ 'main.emd': `<meta type=article>\n<title | T>\n</meta>\n\n<config toc-title="Inside" toc-title="Within" />\n\n${BODY}` });
    assert.equal(settings.get('toc-title'), 'Inside');
    assert.equal(byRule(messages, 'written-twice').length, 1);
    assert.equal(twice(messages).length, 0);
    console.log('PASS: a value written twice in one <config>: the first stands');
    passed++;
  }

  // 3. A website's page whose menu text, after its item, repeats a setting of the page's own file: the first stands,
  //    and the menu's is said.
  {
    const { settings, messages } = read({ 'main.emd': `<meta type=article>\n<title | T>\n</meta>\n\n<config +number-sections />\n\n${BODY}` }, 'main.emd', '<config -number-sections />\n');
    assert.equal(settings.get('number-sections'), true);
    assert.equal(twice(messages).length, 1, `said once: ${messages.map(String)}`);
    console.log("PASS: a website's menu text repeating a setting of its page: the first stands, and the later is said");
    passed++;
  }

  // 4. A value that is no setting sets nothing: a later good value, in the menu's text, stands, and an earlier good one
  //    is not unset.
  {
    const bad = read({ 'main.emd': `<meta type=article>\n<title | T>\n</meta>\n\n<config toc=yes />\n\n${BODY}` }, 'main.emd', '<config +toc />\n');
    assert.equal(bad.settings.get('toc'), true, 'the first setting is the later, good one');
    assert.equal(twice(bad.messages).length, 0, 'a bad value is not said as set twice');
    assert.equal(bad.messages.filter((m) => `${m.source}:${m.ruleId}` === 'config:invalid-value').length, 1, 'it is said as bad');
    const kept = read({ 'main.emd': `<meta type=article>\n<title | T>\n</meta>\n\n<config +toc />\n\n${BODY}` }, 'main.emd', '<config toc=yes />\n');
    assert.equal(kept.settings.get('toc'), true, 'a later bad value does not unset the first');
    console.log('PASS: a value that is no setting sets nothing, and unsets nothing');
    passed++;
  }

  // 5. A setting written once is not said: one in the page's own <config>, another in the menu's text.
  {
    const { messages, settings } = read({ 'main.emd': `<meta type=article>\n<title | T>\n</meta>\n\n<config +toc />\n\n${BODY}` }, 'main.emd', '<config +number-sections />\n');
    assert.equal(settings.get('number-sections'), true, "the menu's text adds its setting");
    assert.equal(twice(messages).length, 0, 'two settings, each once: nothing said');
    console.log('PASS: settings each written once are not said');
    passed++;
  }

  // 6. strict-mode, which chooses how the source is read (read from the parse tree before the run): the first mode
  // stands too, since a second <config> of the file is shown as typed, and a word that is no mode sets nothing.
  {
    const sigilThenCanonical = read({ 'main.emd': `<meta type=article>\n<title | T>\n</meta>\n\n<config strict-mode=sigil />\n\n<config strict-mode=canonical />\n\n${BODY}` });
    assert.ok(/<h2>Reeds<\/h2>/.test(sigilThenCanonical.html), 'read in sigil: the sign heading is a heading (canonical would show it as typed)');
    assert.equal(sigilThenCanonical.settings.get('strict-mode'), 'sigil', 'and the map agrees');
    const thenBad = read({ 'main.emd': `<meta type=article>\n<title | T>\n</meta>\n\n<config strict-mode=sigil />\n\n<config strict-mode=Sigil />\n\nSome *stars*.\n` });
    assert.ok(!/<i>stars<\/i>/.test(thenBad.html), 'a later word that is no mode leaves sigil standing: the stars are not read');
    console.log('PASS: strict-mode set twice: the first mode stands, in the reading and in the settings');
    passed++;
  }

  // 7. A <config> inside <meta> is no place for settings (reply 39-116; master-document.md, §<config>): the reading shows
  //    it as typed, with a run warning, and reads none of it, so the <config> after the <meta> is the first, and stands.
  {
    const { html, settings, messages } = read({ 'main.emd': `<meta type=article>\n<title | T>\n<config +number-sections />\n</meta>\n\n<config -number-sections />\n\n${BODY}` });
    assert.equal(settings.get('number-sections'), false, 'the <config> after the <meta> stands');
    assert.equal(twice(messages).length, 0, 'it is the first: nothing is said twice');
    assert.ok(messages.some((m) => m.line === 3 && /not read inside <meta>/.test(m.reason)), 'the <meta>\'s is said at its line');
    assert.ok(html.includes('&#x3C;config +number-sections /&#x3E;') || html.includes('&#x3C;config +number-sections />'), 'and shown as typed');
    console.log('PASS: a <config> inside <meta> is shown as typed; the one after the <meta> stands');
    passed++;
  }

  console.log(`setting-twice: ${passed}/7 passed`);
  assert.equal(passed, 7, 'every case ran');
}
