// Text written between a structural tag and its closing tag is the tag's text (#572, #621; interpreter.md, "When the
// own content is a title, and when it is text"; Ariel, 2026-12-25: "It can be a warning---that the closure will be
// ignored. But doesn't need to break the document.").
//
// A chapter, a part or a section is not closed in the shorthand. Written closed around more than a phrase, its closing
// tag is ignored: a <title> written between the tags is its title, the rest is its text, with what follows up to the
// next tag of its level, and the run warns (structure:closed-in-shorthand). A phrase alone between the tags is the
// pipe's second spelling, with no warning. A glossary encloses its body, with no warning. The page shows no mark.
//
// The ten inputs of design-wrapped-text-1.md, section 1. Every input below was written for this test.

import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { VFile } from 'vfile';
import { VOCABULARY } from '@enscribejs/ehtml';
import { buildEnscribePipeline } from '../src/interpreter/index.js';

const OPTIONS = { embedResources: false, hoverPreviewMode: 'link', dslMode: 'live-link' };
const OUTLINE = new Set(['book-part', 'section', 'sub-section', 'sub-sub-section', 'glossary']);
const RULE = 'structure:closed-in-shorthand';

const BOOK = '<meta type=book>\n<title | Ponds>\n</meta>\n\n';
const ARTICLE = '<meta type=article>\n<title | Ponds>\n</meta>\n\n';
const INPUTS = {
  a: ARTICLE + '<section>\nFrogs sing at dusk.\n\nHerons wait at dawn.\n</section>\n',
  b: BOOK + '<chapter>\nFrogs sing at dusk.\n\nHerons wait at dawn.\n</chapter>\n',
  c: BOOK + '<chapter>\n<title | Frogs>\n\nFrogs sing at dusk.\n</chapter>\n',
  d: BOOK + '<chapter #ch:pond>\n<fig #fig:lily src=lily.png | A lily pad>\n</chapter>\n\nAfter the chapter.\n',
  e: BOOK + '<part #pt:water>\n<chapter #ch:frogs | Frogs>\nFrogs sing at dusk.\n</part>\n',
  f: BOOK + '<chapter>Frogs</chapter>\n\nFrogs sing at dusk.\n',
  g: BOOK + '<chapter | Frogs>\n\nText.\n\n<glossary>\n<glossary-entry #term:tad>\n<dt | Tadpole>\n<dd | A young frog.>\n</glossary-entry>\n</glossary>\n',
  h: BOOK + '<preface>\nA word first.\n\nThis book is about ponds.\n</preface>\n\n<chapter | Frogs>\n\nText.\n',
  i: BOOK + '<config +number-sections />\n\n<chapter #ch:a>\n<section #sec:reeds | Reeds>\nReeds grow tall.\n</chapter>\n\nAfter.\n',
  j: ARTICLE + '<section>Frogs</section>\n\nFrogs sing at dusk.\n',
  // From the review: metadata written between the tags is set aside before the phrase is asked about (as book
  // structuring sets it aside, interpreter.md §3.3.5), on a line of its own or several to a line.
  k: BOOK + '<chapter>\nOrigins\n<author | Ann Author>\n</chapter>\n\nChapter words.\n',
  l: ARTICLE + '<section>\nOrigins\n<!-- a note to self -->\n</section>\n\nText.\n',
  m: BOOK + '<chapter>\n<title | Origins> <author | Ann Author>\n\nChapter words.\n</chapter>\n',
  n: BOOK + '<chapter>\n<title | Origins>\n</chapter>\n\nChapter words.\n',
  o: BOOK + '<chapter | One>\n\nText.\n\n<glossary>\n<author | Ann Author>\n\nTerms\n</glossary>\n',
};
// The tag's HTML name, as the vocabulary gives it: a book part's kind by its own name, else the tag's.
const htmlName = (kind) => (VOCABULARY['book-part'].shorthand_expansions ?? []).find((e) => e.shorthand === kind)?.html_name ?? VOCABULARY[kind]?.html_name;

function pageOf(source) {
  const file = new VFile({ path: 'ponds.emd', value: source });
  const html = String(buildEnscribePipeline(OPTIONS).processSync(file));
  return { html, messages: file.messages };
}

const words = (el) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const ownerOf = (el) => { let at = el.parentElement; while (at && !OUTLINE.has(at.localName)) at = at.parentElement; return at; };
const depthOf = (el) => { let n = 0; for (let at = ownerOf(el); at; at = ownerOf(at)) n += 1; return n; };
/** The first heading an outline element holds that no outline element inside it holds: its own title's. */
function headingOf(part) {
  if (!part) return null;
  const h = [...part.querySelectorAll('h1, h2, h3, h4, h5, h6')].find((x) => ownerOf(x) === part);
  return h ? words(h) : '';
}
/** What a reader sees of the page: each heading at its depth, and each paragraph and figure under its heading. */
function readPage(html) {
  const doc = new JSDOM(`<!DOCTYPE html><body>${html}</body>`).window.document;
  const headings = [...doc.querySelectorAll('h1, h2, h3, h4, h5, h6')].filter((h) => !h.closest('figure'))
    .map((h) => `${depthOf(h)} ${h.localName} "${words(h)}"`);
  const under = [...doc.querySelectorAll('p, figure')].filter((x) => !x.closest('figure') || x.localName === 'figure')
    .filter((x) => !x.closest('h1, h2, h3, h4, h5, h6') || x.localName === 'figure')
    .map((x) => `${x.localName === 'figure' ? 'figure' : `"${words(x)}"`} under "${headingOf(ownerOf(x))}"`);
  const inHeading = [...doc.querySelectorAll('h1 figure, h2 figure, h3 figure, h4 figure, h5 figure, h6 figure')].length;
  const marks = doc.querySelectorAll('.enscribe-error, [class*="enscribe-tag-error"]').length;
  return { headings, under, inHeading, marks };
}
const warned = (messages) => messages.filter((m) => `${m.source}:${m.ruleId}` === RULE);

export function run() {
  let failed = 0;
  const check = (name, fn) => {
    try { fn(); console.log(`PASS: wrapped-text — ${name}`); } catch (err) { failed++; console.log(`FAIL: wrapped-text — ${name}\n  ${err.message.split('\n').slice(0, 10).join('\n  ')}`); }
  };
  const expectWarning = (messages, tag) => {
    const w = warned(messages);
    assert.equal(w.length, 1, `one warning: ${messages.map((m) => m.reason).join(' | ')}`);
    // Each by its own name (reply 39-78): that it is not closed in the shorthand, that its closing tag is ignored, how to
    // write it, and that the closed form is eHTML's, by the vocabulary's HTML name.
    for (const piece of [`${tag} is not closed in the shorthand`, 'its closing tag is ignored', 'a <title> there is its title', `<${tag} | Title>`, `<${htmlName(tag)}>`]) {
      assert.ok(w[0].reason.includes(piece), `the warning says ${piece}: ${w[0].reason}`);
    }
  };
  const noWarning = (messages) => assert.deepEqual(warned(messages).map((m) => m.reason), [], 'no warning');
  const noOtherWarning = (messages) => assert.deepEqual(messages.filter((m) => !warned(messages).includes(m)).map((m) => m.reason), [], 'no other message');

  check('a: a section closed around two paragraphs holds them as its text, untitled', () => {
    const { html, messages } = pageOf(INPUTS.a);
    const page = readPage(html);
    assert.deepEqual(page.headings, ['0 h1 "Ponds"', '1 h2 ""']);
    assert.deepEqual(page.under, ['"Frogs sing at dusk." under ""', '"Herons wait at dawn." under ""']);
    assert.equal(page.marks, 0, 'no mark on the page');
    expectWarning(messages, 'section'); noOtherWarning(messages);
  });
  check('b: a chapter closed around two paragraphs holds them as its text, untitled', () => {
    const { html, messages } = pageOf(INPUTS.b);
    const page = readPage(html);
    assert.deepEqual(page.headings, ['0 h1 "Ponds"', '1 h2 ""']);
    assert.deepEqual(page.under, ['"Frogs sing at dusk." under ""', '"Herons wait at dawn." under ""']);
    assert.equal(page.marks, 0, 'no mark on the page');
    expectWarning(messages, 'chapter'); noOtherWarning(messages);
  });
  check('c (#621): a <title> between a chapter\'s tags is its title, and the paragraph its text: one heading', () => {
    const { html, messages } = pageOf(INPUTS.c);
    const page = readPage(html);
    assert.deepEqual(page.headings, ['0 h1 "Ponds"', '1 h2 "Frogs"']);
    assert.deepEqual(page.under, ['"Frogs sing at dusk." under "Frogs"']);
    expectWarning(messages, 'chapter'); noOtherWarning(messages);
  });
  check('d: a figure between a chapter\'s tags is in its text, not in its heading, and so is what follows the closing tag', () => {
    const { html, messages } = pageOf(INPUTS.d);
    const page = readPage(html);
    assert.equal(page.inHeading, 0, 'no figure in a heading');
    assert.deepEqual(page.headings, ['0 h1 "Ponds"', '1 h2 ""']);
    assert.deepEqual(page.under, ['figure under ""', '"After the chapter." under ""']);
    expectWarning(messages, 'chapter');
  });
  check('e: a part closed around a chapter holds the chapter, and the chapter its text', () => {
    const { html, messages } = pageOf(INPUTS.e);
    const page = readPage(html);
    assert.deepEqual(page.headings, ['0 h1 "Ponds"', '1 h2 ""', '2 h3 "Frogs"']);
    assert.deepEqual(page.under, ['"Frogs sing at dusk." under "Frogs"']);
    assert.equal(page.marks, 0, 'no mark on the page');
    expectWarning(messages, 'part'); noOtherWarning(messages);
  });
  check('f: a phrase alone between a chapter\'s tags is its title, with no warning', () => {
    const { html, messages } = pageOf(INPUTS.f);
    const page = readPage(html);
    assert.deepEqual(page.headings, ['0 h1 "Ponds"', '1 h2 "Frogs"']);
    assert.deepEqual(page.under, ['"Frogs sing at dusk." under "Frogs"']);
    noWarning(messages);
  });
  check('g: a glossary holds its entries, with no warning', () => {
    const { html, messages } = pageOf(INPUTS.g);
    const doc = new JSDOM(`<!DOCTYPE html><body>${html}</body>`).window.document;
    const entry = doc.querySelector('glossary-entry');
    const text = [...doc.querySelectorAll('p')].find((x) => words(x) === 'Text.');
    assert.ok(entry && words(entry).includes('Tadpole') && words(entry).includes('A young frog.'), 'the entry is on the page');
    assert.ok(ownerOf(entry) && ownerOf(entry) !== ownerOf(text), 'it stands in a part of its own, the glossary, not in the chapter');
    noWarning(messages);
  });
  check('h: a preface closed around two paragraphs holds them as its text, untitled', () => {
    const { html, messages } = pageOf(INPUTS.h);
    const page = readPage(html);
    assert.deepEqual(page.headings, ['0 h1 "Ponds"', '1 h2 ""', '1 h2 "Frogs"']);
    assert.deepEqual(page.under, ['"A word first." under ""', '"This book is about ponds." under ""', '"Text." under "Frogs"']);
    expectWarning(messages, 'preface'); noOtherWarning(messages);
  });
  check('i: a section between a chapter\'s tags is a section of the chapter, numbered under it, and holds what follows', () => {
    const { html, messages } = pageOf(INPUTS.i);
    const page = readPage(html);
    assert.deepEqual(page.headings, ['0 h1 "Ponds"', '1 h2 "1"', '2 h3 "1.1Reeds"']);
    assert.deepEqual(page.under, ['"Reeds grow tall." under "1.1Reeds"', '"After." under "1.1Reeds"']);
    assert.equal(page.marks, 0, 'no mark on the page');
    expectWarning(messages, 'chapter'); noOtherWarning(messages);
  });
  check('j: a phrase alone between a section\'s tags is its title, with no warning', () => {
    const { html, messages } = pageOf(INPUTS.j);
    const page = readPage(html);
    assert.deepEqual(page.headings, ['0 h1 "Ponds"', '1 h2 "Frogs"']);
    assert.deepEqual(page.under, ['"Frogs sing at dusk." under "Frogs"']);
    noWarning(messages);
  });

  check('k: a phrase beside an author written on its own line is the chapter\'s title, as on main, with no warning', () => {
    const { html, messages } = pageOf(INPUTS.k);
    const page = readPage(html);
    assert.deepEqual(page.headings, ['0 h1 "Ponds"', '1 h2 "Origins"']);
    assert.deepEqual(page.under, ['"Chapter words." under "Origins"']);
    assert.ok(html.includes('Ann Author'), 'the author is on the page');
    noWarning(messages);
  });
  check('l: a phrase beside a comment is the section\'s title, with no warning', () => {
    const { html, messages } = pageOf(INPUTS.l);
    const page = readPage(html);
    assert.deepEqual(page.headings, ['0 h1 "Ponds"', '1 h2 "Origins"']);
    assert.deepEqual(page.under, ['"Text." under "Origins"']);
    noWarning(messages);
  });
  check('m: a <title> on one line with an author, then text: the title is the chapter\'s, the text its text', () => {
    const { html, messages } = pageOf(INPUTS.m);
    const page = readPage(html);
    assert.deepEqual(page.headings, ['0 h1 "Ponds"', '1 h2 "Origins"']);
    assert.deepEqual(page.under, ['"Chapter words." under "Origins"']);
    assert.ok(html.includes('Ann Author'), 'the author is on the page');
    expectWarning(messages, 'chapter'); noOtherWarning(messages);
  });
  check('n: a closed chapter that holds only its <title> is titled by it, with no warning: no text is closed in', () => {
    const { html, messages } = pageOf(INPUTS.n);
    const page = readPage(html);
    assert.deepEqual(page.headings, ['0 h1 "Ponds"', '1 h2 "Origins"']);
    assert.deepEqual(page.under, ['"Chapter words." under "Origins"']);
    noWarning(messages);
  });
  check('o: a glossary: a phrase beside its metadata is its title, by the same rule', () => {
    const { html, messages } = pageOf(INPUTS.o);
    const page = readPage(html);
    assert.deepEqual(page.headings, ['0 h1 "Ponds"', '1 h2 "One"', '1 h2 "Terms"']);
    noWarning(messages);
  });

  if (failed) throw new Error(`wrapped-text: ${failed} check(s) failed`);
}
