// A part of a book says its kind at the entry that brings it in, never in its own file (Ariel, 1 January 2027, X9: "The
// file doesn't need to say what kind of part it is. It just needs to be valid .emd."; design-part-file-says-no-kind-1).
// Built alone, a file is an article: `book-part` is no kind of <meta> and `book-part-type` no setting of it, and each,
// written, is said by the check of an unknown kind or setting. Before, a single-file <meta type=book-part> was one part
// (#176, #100, #618). The kinds of a <book-part> tag, and their short names, are still read in a book (below).

import assert from 'node:assert/strict';
import { buildEnscribePipeline } from '../src/interpreter/index.js';
import { VOCABULARY } from '@enscribejs/ehtml';

const render = (src) => {
  const file = buildEnscribePipeline({}).processSync(src);
  return { html: String(file), messages: file.messages.map((m) => m.reason) };
};

const doc = (metaOpen) =>
  [metaOpen, '<title | T>', '</meta>', '', '# Section', '', 'Body.'].join('\n');

export async function run() {
  // ── a file that says it is a part of a book, built alone: an article, and the kind and the setting are said ─────────
  {
    const { html, messages } = render(doc('<meta type=book-part book-part-type=appendix>'));
    assert.ok(/<article[\s>]/.test(html), `built alone, the file is an article: ${html.slice(0, 200)}`);
    assert.ok(!/book-part-type=/.test(html), 'no part is made of it');
    assert.ok(messages.some((m) => /<meta type="book-part">: unknown document type — expected one of: article, book, website\./.test(m)),
      `the kind is said as an unknown kind: ${messages}`);
    assert.ok(messages.some((m) => /unknown kwarg 'book-part-type'/.test(m)), `the setting is said as an unknown setting: ${messages}`);
    const word = render(doc('<meta book-part>'));
    assert.ok(/<article[\s>]/.test(word.html) && word.messages.some((m) => /unknown document type/.test(m)),
      `<meta book-part>, the kind as a first word, is said too: ${word.messages}`);
    console.log('PASS: a file that says it is a part of a book is an article built alone, and the kind and the setting are said');
  }

  // ── membership pin (#243): the validator's accepted set is DERIVED from the vocab
  //    `book-part` `type.values` (book-structuring.js, mirroring doc-type's META_TYPE).
  //    Pin the expected 13 so a future vocab `type.values` edit is a deliberate, caught
  //    change — not a silent validator drift — and confirm the derived validator accepts
  //    every one (no diagnostic). The 13th, `bibliography`, is the part of a book's list (#994). ──
  {
    const expected = [
      'afterword', 'appendix', 'bibliography', 'chapter', 'colophon', 'conclusion', 'dedication',
      'foreword', 'glossary', 'introduction', 'other', 'part', 'preface',
    ];
    const actual = [...(VOCABULARY['book-part']?.enscribe_attributes?.kwargs?.type?.values ?? [])].sort();
    assert.deepEqual(actual, expected,
      `book-part type.values drifted from the pinned 13: {${actual.join(', ')}}`);
    for (const t of expected) {
      const { html, messages } = render(['<meta type=book>', '<title | B>', '</meta>', '', `<book-part type=${t} | A ${t}>`, '', 'Words.'].join('\n'));
      assert.ok(html.includes(`book-part-type="${t}"`), `a <book-part type=${t}> in a book is a part of that kind`);
      assert.deepEqual(messages, [], `and the run says nothing of it (#618): ${messages}`);
    }
    console.log('PASS: #243 — a <book-part> tag in a book takes exactly the 13 vocab type.values');
  }

  // ── each kind's short name in a book (ehtml-spelling.md, "A book's parts"): the gate reads the names from
  //    `book-part.md`'s `shorthand_expansions`, so every name there, colophon included, makes a book part of its
  //    kind. ──
  {
    const names = (VOCABULARY['book-part'].shorthand_expansions ?? []).map((e) => e.shorthand);
    assert.ok(names.includes('colophon'), 'colophon has a short name');
    for (const name of names) {
      const src = ['<meta type=book>', '<title | B>', '</meta>', '', `<${name} | A ${name}>`, '', 'Set in Georgia.'].join('\n');
      const { html, messages } = render(src);
      assert.ok(html.includes(`book-part-type="${name}"`), `<${name} | …> in a book makes a book part of type ${name}`);
      assert.ok(!messages.some((m) => /unknown tag/.test(m)), `<${name}> is not an unknown tag in a book`);
    }
    console.log(`PASS: each of the ${names.length} short names of a book part's kinds makes a book part of its kind (colophon included)`);
  }
}
