// #155 — a list of references holds the works cited where it stands; `references-from=library` asks for every work.
//
// What must hold (packages/ehtml/elements/bibliography.md; notes/specs/interpreter.md §3.12):
//   - a work in a library that the document does not cite is in no list, wherever the cited ones are cited;
//   - the list in a chapter, the list of a book and the list of an article follow the one rule;
//   - `references-from=library` lists every work of the libraries, with no citation needed, and says so on the page;
//   - a `type=` there is none of shows the cited works, and the run says the setting is not one the list takes.
//
// Every input is written here.

import assert from 'node:assert/strict';
import { buildEnscribePipeline } from '../src/interpreter/index.js';

const book = (key, name) => `@book{${key}, author = {${name}, A}, title = {The ${name}}, year = {2001}}\n`;
const library = (...keys) => `<data>\n<library bibtex |\n${keys.map((k) => book(k, k[0].toUpperCase() + k.slice(1))).join('')}>\n</data>\n`;

/** A document rendered: its page, its messages, and the keys of each list of references, in order. */
function render(source) {
  const file = buildEnscribePipeline({ embedResources: false }).processSync(source);
  const page = String(file);
  const lists = [...page.matchAll(/<bibliography[^>]*>[\s\S]*?<\/bibliography>/g)].map((m) => [...m[0].matchAll(/data-csl-entry-id="([^"]+)"/g)].map((k) => k[1]));
  return { page, lists, messages: file.messages.map((m) => String(m.reason)) };
}
const article = (body) => `<meta type=article>\n<title | One>\n</meta>\n\n${body}\n`;

export function run() {
  // ── 1. The list holds the cited works, wherever they are cited ──
  {
    const { lists, messages } = render(article(`<abstract | Abstract <cite @ash>.>

Text <cite @birch>.<note | Note <cite @cedar>.>

<table md +parse-text |
<caption | T>
| A |
|---|
| <cite @elm> |
>

<aside | Aside <cite @fir>.>

<theorem | <name | N> Theorem <cite @gorse>.>

<minipage | Box <cite @ivy>.>

<bibliography />

${library('ash', 'birch', 'cedar', 'elm', 'fir', 'gorse', 'ivy', 'yew')}`));
    assert.deepEqual(lists, [['ash', 'birch', 'cedar', 'elm', 'fir', 'gorse', 'ivy']], 'every cited work, and `yew`, cited nowhere, in no list');
    assert.deepEqual(messages, [], 'nothing is said of a work no one cites');
    console.log('PASS: #155 — the list holds the works cited in text, an abstract, a note, a cell, an aside, a theorem and a box; a work cited nowhere is not in it');
  }

  // ── 2. The same where the author places the list ──
  {
    const { lists, page } = render(article(`Text <cite @birch>.\n\n<bibliography #works />\n\n${library('ash', 'birch')}`));
    assert.deepEqual(lists, [['birch']]);
    assert.ok(page.includes('<bibliography id="works">'), 'the list keeps its id, and says nothing of a type');
    console.log('PASS: #155 — a list the author places holds the cited works alone');
  }

  // ── 3. A book: its list holds what the book cites, a chapter's what the chapter cites ──
  {
    // The author writes the book's list: Enscribe adds none (reply 39-87).
    const { lists } = render(`<meta type=book>\n<title | B>\n</meta>\n\n<chapter | One>\n\nText <cite @ash>.\n\n<chapter | Two>\n\nText <cite @birch>.\n\n<bibliography />\n\n${library('ash', 'birch', 'yew')}`);
    assert.deepEqual(lists, [['ash', 'birch']]);
    console.log("PASS: #155 — a book's list holds the works the book cites");
  }

  // ── 4. references-from=library: every work, the cited ones and the rest ──
  {
    const { lists, page, messages } = render(article(`Text <cite @birch>.\n\n<bibliography references-from=library />\n\n${library('ash', 'birch', 'yew')}`));
    assert.deepEqual([...lists[0]].sort(), ['ash', 'birch', 'yew']);
    assert.ok(/<bibliography data-bibliography-type="full"[\s>]/.test(page), 'the page says what the list is');
    assert.deepEqual(messages, []);
    console.log('PASS: #155 — `references-from=library` lists every work of the libraries');
  }

  // ── 5. references-from=library with no citation: a reading list ──
  {
    const { lists, messages } = render(article(`Read these.\n\n<bibliography references-from=library />\n\n${library('ash', 'yew')}`));
    assert.deepEqual([...lists[0]].sort(), ['ash', 'yew']);
    assert.deepEqual(messages, []);
    console.log('PASS: #155 — a `references-from=library` list needs no citation');
  }

  // ── 6. No citation and no request: nothing is added, and a list the author places is empty, and says so ──
  {
    assert.deepEqual(render(article(`Text.\n\n${library('ash')}`)).lists, []);
    const placed = render(article(`Text.\n\n<bibliography />\n\n${library('ash')}`));
    assert.deepEqual(placed.lists, [[]]);
    assert.ok(placed.page.includes('No citations resolved.') && placed.messages.some((m) => m.startsWith('bibliography:')));
    const none = render(article('Text.\n\n<bibliography references-from=library />'));
    assert.ok(none.page.includes('No citations resolved.'), 'a full list of no library is empty too');
    console.log('PASS: #155 — a list that holds no work is the placeholder it was');
  }

  // ── 7. A marker the page does not fill (one inside a box): an example, and no list is added (reply 39-87) ──
  {
    const second = render(article(`Text <cite @birch>.\n\n<bibliography />\n\n<bibliography references-from=library />\n\n${library('ash', 'birch')}`));
    assert.deepEqual(second.lists[0], ['birch'], 'the first marker is the list');
    const boxed = render(article(`Text <cite @birch>.\n\n<aside>\n<bibliography references-from=library />\n</aside>\n\n${library('ash', 'birch')}`));
    assert.deepEqual(boxed.lists, [[]], 'the box\'s list is an example, empty, and no list is added');
    assert.ok(boxed.messages.some((m) => /A list of references in a box is shown as an example/.test(m)), 'and the run says so');
    console.log('PASS: #155 — a marker in a box is an example, and no list is added for it');
  }

  // ── 8. A type there is none of yet: the cited works, and a message ──
  for (const type of ['hybrid', 'everything']) {
    const { lists, page, messages } = render(article(`Text <cite @birch>.\n\n<bibliography type=${type} />\n\n${library('ash', 'birch')}`));
    assert.deepEqual(lists, [['birch']]);
    assert.ok(!page.includes('data-bibliography-type'), 'the page does not claim a type it does not show');
    assert.ok(messages.some((m) => m.startsWith("<bibliography> received unknown kwarg 'type'")), `said: ${type}`);
  }
  {
    const { lists, messages } = render(article(`Text <cite @birch>.\n\n<bibliography references-from=anywhere />\n\n${library('ash', 'birch')}`));
    assert.deepEqual([lists, messages], [[['birch']], []]);
  }
  console.log('PASS: #155 — `type=hybrid`, which is gone, and a type that is none list the cited works and say so; `anywhere` is the default by name');
}
