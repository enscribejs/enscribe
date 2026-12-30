// Each text is read again right after it is read, with its own characters (shorthand-syntax.md, "A tag that a blank
// line ends"; design-marked-reading-1.md, step 1; #1094, #1100, #1091): a flag in a document's main file keeps the parts
// put together after it, a flag in an included file is read again in that file, a tag left open in a book's main file
// keeps its chapters, and a flag in a box's words is read again in the box. Every input here is written for this test.

import assert from 'node:assert/strict';
import { buildEnscribePipeline } from '../src/interpreter/index.js';
import { readPage } from '../src/master-document/read-page.js';

const FENCE = '```\ncode\n\nmore\n```\n';

/** A reader of a folder of files in a map, which keeps the names it was asked for. */
const folder = (files, asked) => ({ readFile: (name) => { asked.push(name); if (!(name in files)) throw new Error('file not found'); return files[name]; }, ran: () => {}, lacks: () => false });

/** The page's words, its warnings, whether the code block of FENCE reads whole, the files asked for, and the run's tree. */
function read(source, files = {}) {
  const proc = buildEnscribePipeline({});
  const asked = [];
  const got = readPage(source, { name: 'main.emd', here: '', path: 'main.emd', reader: folder(files, asked), pipelineFor: () => proc });
  const page = String(proc.stringify(got.tree, got.file)).replace(/\s+/g, ' ').replace(/> </g, '><');
  return { page, asked, tree: got.tree, whole: /<pre><code>code more ?<\/code><\/pre>/.test(page), warnings: got.file.messages.map((m) => `${m.line}:${m.column} ${m.reason}`) };
}

export function run() {
  // A flag in the main file, before an include: the fence after it reads whole, and the included part is put together.
  {
    const { page, whole, warnings } = read(`Use $$ for a display:\n${FENCE}\n<include src=part.emd />\n\nAfter.\n`, { 'part.emd': 'The included words.\n' });
    assert.ok(whole, `the main file's fence reads whole — ${page}`);
    assert.ok(page.includes('The included words.'), `the included part is put together — ${page}`);
    assert.ok(!warnings.some((w) => /unknown tag/.test(w)), `no unknown tag — ${warnings}`);
    console.log('PASS: read-again-per-text — a $$ left open in a main file keeps the part included after it (#1094)');
  }
  // A flag in an included file: read again in that file.
  {
    const { page, whole } = read('Before.\n\n<include src=part.emd />\n\nAfter.\n', { 'part.emd': `Use $$ for a display:\n${FENCE}\nPart end.\n` });
    assert.ok(whole, `the included file's fence reads whole — ${page}`);
    assert.ok(page.includes('Part end.') && page.includes('After.'), `the words after it read — ${page}`);
    console.log('PASS: read-again-per-text — a $$ left open in an included file is read again in that file (#1100)');
  }
  // A tag left open in a book's main file, before its chapters: the chapters are put together.
  {
    const { asked, tree, warnings } = read('<meta type=book>\n<title | Birds>\n</meta>\n\nWords <b | left open\n\n<chapter src=one.emd | One>\n<chapter src=two.emd | Two>\n', { 'one.emd': 'The first chapter.\n', 'two.emd': 'The second chapter.\n' });
    assert.deepEqual(asked, ['one.emd', 'two.emd'], 'both chapters are read');
    const parts = [];
    (function walk(n) { if (n?.tagname === 'book-part') parts.push(n); for (const c of [...(n?.children ?? []), ...(Array.isArray(n?.content) ? n.content : [])]) walk(c); })(tree);
    assert.equal(parts.length, 2, `two chapters in the book (got ${parts.length})`);
    assert.match(JSON.stringify(parts), /The first chapter[\s\S]*The second chapter/, "each chapter holds its file's words");
    assert.ok(warnings.some((w) => /^5:7 <b \| — tag has no closing/.test(w)), `the tag left open is flagged at its place — ${warnings}`);
    console.log("PASS: read-again-per-text — a tag left open in a book's main file keeps its chapters (#1091)");
  }
  // An article standing alone, read as the live article reads it since copy-reads-as-built: through readPage, with its
  // run's data given before the run. A flag in it is read again with its own text.
  {
    const proc = buildEnscribePipeline({});
    const got = readPage(`Use $$ for a display:\n${FENCE}\nAfter.\n`, { name: 'alone.emd', here: '', reader: folder({}, []), pipelineFor: () => proc, data: { 'test:given': 1 } });
    const page = String(proc.stringify(got.tree, got.file)).replace(/\s+/g, ' ').replace(/> </g, '><');
    assert.ok(/<pre><code>code more ?<\/code><\/pre>/.test(page) && page.includes('<p>After.</p>'), `an article standing alone reads its fence whole — ${page}`);
    console.log('PASS: read-again-per-text — an article standing alone, read as the live article reads it, is read again with its own text');
  }
  // A flag in a box's words: read again in the box.
  {
    const { page, whole } = read(`<minipage | Use $$ for a display:\n${FENCE}>\n\nAfter.\n`);
    assert.ok(whole, `the box's fence reads whole — ${page}`);
    assert.ok(page.includes('<p>After.</p>'), `the words after the box read — ${page}`);
    console.log("PASS: read-again-per-text — a $$ left open in a box's words is read again in the box");
  }
}
