// What a list the author placed shows when it holds nothing (lib/empty-list.js; Ariel, 31 December 2026, review 5, Q5:
// "Yes, and yes to placeholder"). The list of references and the list of notes ask one place: each shows the
// placeholder where its tag stands, and the run says so once, at the tag's line. Every document below was written for
// this test.

import assert from 'node:assert/strict';
import { VFile } from 'vfile';
import { buildEnscribePipeline } from '../../src/interpreter/index.js';
import { emptyListChildren } from '../../src/interpreter/lib/empty-list.js';

function render(value) {
  const file = new VFile({ path: 'probe.emd', value });
  const html = String(buildEnscribePipeline({}).processSync(file));
  const said = file.messages.filter((m) => /holds no notes|resolved no citations/.test(m.reason)).map((m) => `${m.line} ${m.source}:${m.ruleId}`);
  return { html, said };
}
const lists = (html, tag) => [...html.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'g'))].map((m) => m[1].replace(/\s+/g, ''));
const LIBRARY = '<data>\n<library bibtex |\n@article{lee2020, author={Lee, Ann}, title={Cups}, journal={J}, year={2020}}\n>\n</data>\n';

export function run() {
  // The one place: one paragraph, its words in italics, for each list.
  {
    const words = (list) => emptyListChildren(list)[0].children[0].children[0].value;
    assert.deepEqual([emptyListChildren('endnotes')[0].tagName, emptyListChildren('endnotes')[0].children[0].tagName], ['p', 'em']);
    assert.equal(words('endnotes'), 'No notes.');
    assert.equal(words('bibliography'), 'No citations resolved.');
    console.log('PASS: empty list — one place gives each empty list its placeholder: a paragraph, its words in italics');
  }

  // Both lists, empty, in one article: each shows the placeholder where it stands, and each is said once, at its line.
  {
    const { html, said } = render('<meta>\n<title | Empty>\n</meta>\n\nWords, with no note and no citation.\n\n<endnotes />\n\n<bibliography />\n');
    assert.deepEqual(lists(html, 'note-list'), ['<p><em>Nonotes.</em></p>'], 'the list of notes shows its placeholder');
    assert.deepEqual(lists(html, 'bibliography'), ['<p><em>Nocitationsresolved.</em></p>'], 'the list of references shows its placeholder');
    assert.ok(html.indexOf('<note-list') < html.indexOf('<bibliography'), 'each stands where its tag stands, in order');
    assert.deepEqual(said, ['7 endnotes:empty', '9 bibliography:empty'], `each is said once, at its tag's line: ${said.join(' | ')}`);
    console.log('PASS: empty list — an empty list of notes and of references each show the placeholder and are said once, at their lines');
  }

  // A list with something in it shows no placeholder and says nothing.
  {
    const { html, said } = render(`<meta>\n<title | Full>\n</meta>\n\n${LIBRARY}\nA note.<note | Its words.> As <cite @lee2020> says.\n\n<endnotes />\n\n<bibliography />\n`);
    assert.ok(!html.includes('No notes.') && !html.includes('No citations resolved.'), 'no placeholder');
    assert.deepEqual(said, [], 'nothing said');
    console.log('PASS: empty list — a list that holds something shows no placeholder and says nothing');
  }

  // A book: a chapter's <endnotes> with no note in the chapter shows the placeholder; the chapter with a note lists it.
  {
    const { html, said } = render('<meta type=book>\n<title | Book>\n</meta>\n\n<chapter | One>\n\nWords.<note | A note.>\n\n<endnotes />\n\n<chapter | Two>\n\nNo notes here.\n\n<endnotes />\n');
    const found = lists(html, 'note-list');
    assert.equal(found.length, 2, `two lists: ${found.join(' | ')}`);
    assert.ok(found[0].includes('Anote.') && found[1] === '<p><em>Nonotes.</em></p>', 'chapter one lists its note; chapter two shows the placeholder');
    assert.deepEqual(said, ['15 endnotes:empty'], 'the empty one is said once, at its line');
    console.log('PASS: empty list — a chapter\'s <endnotes> with no note in the chapter shows the placeholder');
  }

  // Two <endnotes> in an article: the notes stand at the first; the second holds none, and shows the placeholder.
  {
    const { html, said } = render('<meta>\n<title | Two>\n</meta>\n\nWords.<note | A note.>\n\n<endnotes />\n\n<endnotes />\n');
    const found = lists(html, 'note-list');
    assert.ok(found.length === 2 && found[0].includes('Anote.') && found[1] === '<p><em>Nonotes.</em></p>', found.join(' | '));
    assert.deepEqual(said, ['9 endnotes:empty'], 'the second is said once, at its line');
    console.log('PASS: empty list — a second <endnotes> holds no note, and shows the placeholder');
  }
}
