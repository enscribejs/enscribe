// Slice A — enscribeDocTypeResolve: resolve <meta type> once, validate, warn on
// an explicit unknown type (the audit gap: `<meta type=slides>` used to render as a
// silent article). Declared types pass through unchanged; absent type → silent article.

import assert from 'node:assert/strict';
import { enscribeDocTypeResolve } from '../../src/interpreter/index.js';
import { makeTag } from '../../src/core/tag.js';
import { ENSCRIBE_DOC_TYPE } from '../../src/core/file-data-keys.js';

const metaTag = (type) => makeTag('meta', [], { kwargs: type != null ? { type } : {} });

function resolve(metaType, { hasMeta = true } = {}) {
  const children = hasMeta ? [metaTag(metaType)] : [{ type: 'paragraph', children: [] }];
  const tree = { type: 'root', children };
  const messages = [];
  const file = {
    data: {},
    message: (reason, _place, ruleId) => {
      messages.push({ reason, ruleId });
      return { reason };
    },
  };
  enscribeDocTypeResolve()(tree, file);
  return { docType: file.data[ENSCRIBE_DOC_TYPE], messages };
}

export function run() {
  // Declared types pass through unchanged, no warning.
  for (const t of ['article', 'book', 'website']) {
    const { docType, messages } = resolve(t);
    assert.equal(docType, t, `<meta type=${t}> resolves to ${t}`);
    assert.equal(messages.length, 0, `<meta type=${t}> does not warn`);
  }
  console.log('PASS: doc-type — declared types (article/book/website) resolve unchanged, no warning');

  // A part of a book kept in its own file says no kind (meta.md; Ariel, 1 January 2027, X9): `book-part` is an unknown
  // kind, said, and the document is an article.
  {
    const { docType, messages } = resolve('book-part');
    assert.equal(docType, 'article', '<meta type=book-part> is read as an article');
    assert.equal(messages.length, 1, 'and said once, as an unknown kind');
    console.log('PASS: doc-type — type=book-part is no kind: an article, said once');
  }

  // Explicit unknown → warn + fall back to article (the audit gap).
  {
    const { docType, messages } = resolve('slides');
    assert.equal(docType, 'article', 'unknown explicit type falls back to article');
    assert.equal(messages.length, 1, 'unknown type emits exactly one diagnostic');
    assert.ok(/unknown document type/i.test(messages[0].reason), 'diagnostic names the problem');
    assert.equal(messages[0].ruleId, 'doc-type-resolve:unknown-type', 'diagnostic carries the rule id');
  }
  console.log('PASS: doc-type — explicit unknown type warns and falls back to article (the audit gap)');

  // Absent <meta type> (and no <meta> at all) → silent article, no warning.
  {
    const a = resolve(undefined); // <meta> with no type kwarg
    assert.equal(a.docType, 'article', 'absent type → article');
    assert.equal(a.messages.length, 0, 'absent type does not warn');
    const b = resolve(undefined, { hasMeta: false }); // no <meta> at all
    assert.equal(b.docType, 'article', 'no <meta> → article');
    assert.equal(b.messages.length, 0, 'no <meta> does not warn');
  }
  console.log('PASS: doc-type — absent type / no <meta> → silent article (no warning)');

  // The kind as <meta>'s first word (meta.md; Ariel, 31 December 2026): <meta book> is <meta type=book>; a word written
  // wins over type=, as for <table csv>; a first word that is no kind is said as an unknown type= is.
  {
    const word = (positional, kwargs = {}) => {
      const tree = { type: 'root', children: [makeTag('meta', [], { positional, kwargs })] };
      const messages = [];
      const file = { data: {}, message: (reason, _place, ruleId) => { messages.push({ reason, ruleId }); return { reason }; } };
      enscribeDocTypeResolve()(tree, file);
      return { docType: file.data[ENSCRIBE_DOC_TYPE], messages };
    };
    for (const t of ['article', 'book', 'website']) {
      const { docType, messages } = word([t]);
      assert.equal(docType, t, `<meta ${t}> resolves to ${t}`);
      assert.equal(messages.length, 0, `<meta ${t}> does not warn`);
    }
    const part = word(['book-part']);
    assert.ok(part.docType === 'article' && part.messages.length === 1, '<meta book-part> is no kind since X9: an article, said once');
    assert.equal(word(['book'], { type: 'article' }).docType, 'book', 'a word written wins over type=');
    assert.equal(word(['draft'], { type: 'book' }).docType, 'book', 'a word that is no kind does not win over type=');
    const slides = word(['slides']);
    assert.equal(slides.docType, 'article', '<meta slides> falls back to article');
    assert.equal(slides.messages.length, 1, 'and is said once, as an unknown type= is');
    assert.match(slides.messages[0].reason, /^<meta slides>: unknown document type/, `quoted as written: ${slides.messages[0].reason}`);
  }
  console.log('PASS: doc-type — the kind as <meta>\'s first word: <meta book> is <meta type=book>; a word wins; an unknown word is said');
}
