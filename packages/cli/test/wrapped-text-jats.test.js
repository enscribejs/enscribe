// Text written between a structural tag and its closing tag, in the JATS export (#572, #621; interpreter.md, "When the
// own content is a title, and when it is text"). The export reads the tree the page reads, so what the closed form holds
// is the part's text in BITS too: no paragraph, figure or heading in a <title>.
//
// Five of the inputs of design-wrapped-text-1.md, section 1 (the page's are in packages/enscribe/test/wrapped-text.test.js).
// Every input below was written for this test.

import assert from 'node:assert';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { JSDOM } from 'jsdom';
import { run } from '../src/cli.js';

const BOOK = '<meta type=book>\n<title | Ponds>\n</meta>\n\n';
const INPUTS = {
  b: BOOK + '<chapter>\nFrogs sing at dusk.\n\nHerons wait at dawn.\n</chapter>\n',
  c: BOOK + '<chapter>\n<title | Frogs>\n\nFrogs sing at dusk.\n</chapter>\n',
  d: BOOK + '<chapter #ch:pond>\n<fig #fig:lily src=lily.png | A lily pad>\n</chapter>\n\nAfter the chapter.\n',
  e: BOOK + '<part #pt:water>\n<chapter #ch:frogs | Frogs>\nFrogs sing at dusk.\n</part>\n',
  i: BOOK + '<chapter #ch:a>\n<section #sec:reeds | Reeds>\nReeds grow tall.\n</chapter>\n\nAfter.\n',
};

function jatsOf(dir, name, source) {
  const path = join(dir, `${name}.emd`);
  writeFileSync(path, source);
  let text = '';
  const sink = { write(s) { text += s; } };
  run(['export-jats', path], { stdout: sink, stderr: { write() {} } });
  return new JSDOM(text, { contentType: 'text/xml' }).window.document;
}
const words = (el) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const near = (el, names) => { let at = el.parentNode; while (at && at.nodeType === 1 && !names.includes(at.localName)) at = at.parentNode; return at?.nodeType === 1 ? at : null; };
/** Each book part or section: its title's words, and the words of the paragraphs and figures that stand in it, not in a part or section inside it. */
function outline(doc) {
  const UNITS = ['book-part', 'sec'];
  return [...doc.getElementsByTagName('*')].filter((x) => UNITS.includes(x.localName)).map((unit) => {
    const title = [...unit.getElementsByTagName('title')].find((t) => near(t, UNITS) === unit && !near(t, ['fig', 'caption']));
    // In the document's order: one pass over every element (a selector list on an XML document does not keep it).
    const held = [...unit.getElementsByTagName('*')].filter((x) => x.localName === 'p' || x.localName === 'fig').filter((x) => near(x, UNITS) === unit && !near(x, ['title', 'caption']) && (x.localName === 'fig' || !near(x, ['fig'])));
    return `${unit.localName}${unit.getAttribute('id') ? ' #' + unit.getAttribute('id') : ''} "${words(title)}": ${held.map((x) => (x.localName === 'fig' ? `fig #${x.getAttribute('id')}` : `"${words(x)}"`)).join(', ')}`;
  });
}

export function run_tests() {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-wrapped-'));
  try {
    const got = Object.fromEntries(Object.entries(INPUTS).map(([k, src]) => [k, outline(jatsOf(dir, k, src))]));
    assert.deepEqual(got.b, ['book-part "": "Frogs sing at dusk.", "Herons wait at dawn."'], 'b: the chapter holds its two paragraphs; its title holds none');
    assert.deepEqual(got.c, ['book-part "Frogs": "Frogs sing at dusk."'], 'c: one title, Frogs, and the paragraph its text');
    assert.deepEqual(got.d, ['book-part #ch:pond "": fig #fig:lily, "After the chapter."'], 'd: the figure is in the chapter\'s text, not its title');
    assert.deepEqual(got.e, ['book-part #pt:water "": ', 'book-part #ch:frogs "Frogs": "Frogs sing at dusk."'], 'e: the part holds the chapter, and the chapter its text');
    assert.deepEqual(got.i, ['book-part #ch:a "": ', 'sec #sec:reeds "Reeds": "Reeds grow tall.", "After."'], 'i: the chapter holds the section, and the section its text');
    console.log('PASS: wrapped-text — in JATS, what a closed chapter, part or section holds is its text, never its title (#572, #621)');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
