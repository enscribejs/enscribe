// Authoring directives (notes/specs/shorthand-syntax.md, "Authoring directives"; reply 90 to session 41, (B)): a tag that
// tells Enscribe to bring in a file, `<include>` and a website's `<footer src>`. One table says, for each, where it
// stands, that it holds nothing, and the setting that names its file (`core/directives.js`); the finder, the reader's
// states, assembly, the website's footer and the editor's list of known tags each ask it.
//
// - The table: each row stands at the top of a file, holds nothing and names its file; no directive is a vocabulary
//   entry, whose entries are eHTML's elements.
// - An include written without its slash brings in its file, as one with it does (#1119): between paragraphs, two on
//   lines one after the other, on the file's last line, and with a paragraph on the next line. Nothing is flagged.
// - The same open include in a box is shown as typed, with the reader's run warning, and its file is not read.
// - A website's `<footer src>` written without its slash is its footer: the main file's footer is found.
// - The reader's facts and the editor's known tags hold both directives, from the table.
//
// Every input here was written for this test.

import assert from 'node:assert/strict';
import { VOCABULARY } from '@enscribejs/ehtml';
import { buildEnscribePipeline } from '../src/interpreter/index.js';
import { readPage } from '../src/master-document/read-page.js';
import { siteFooterSource } from '../src/master-document/site-footer.js';
import { READER_PLACES } from '../src/interpreter/lib/content-model.js';
import { isKnownTag } from '../src/interpreter/lib/known-tags.js';
import { DIRECTIVES } from '../src/core/directives.js';

// Read a page as every way of building reads it (readPage), with its files in a map: its page, its file and the names
// its reader was asked for.
function readThrough(files, name = 'master.emd') {
  const proc = buildEnscribePipeline({});
  const asked = [];
  const reader = {
    readFile: (n) => { asked.push(n); if (!(n in files)) throw new Error('file not found'); return files[n]; },
    ran: () => {},
  };
  const got = readPage(files[name], { name, here: '', path: name, reader, pipelineFor: () => proc });
  return { html: String(proc.stringify(got.tree, got.file)), file: got.file, asked };
}

const count = (hay, needle) => hay.split(needle).length - 1;
const page = (body) => `<meta type=article>\n<title | Directives>\n</meta>\n\n${body}`;

export async function run() {
  let passed = 0;

  // ── the table ──
  {
    assert.deepEqual(Object.keys(DIRECTIVES).sort(), ['footer', 'include'], 'two directives: include and footer');
    for (const [name, row] of Object.entries(DIRECTIVES)) {
      assert.equal(row.place, 'top', `${name} stands at the top of a file`);
      assert.equal(row.holds, 'nothing', `${name} holds nothing`);
      assert.equal(row.file, 'src', `${name} names its file with src`);
      assert.equal(VOCABULARY[name], undefined, `${name} is no vocabulary entry: the vocabulary's entries are eHTML's elements`);
    }
    console.log('PASS: the table of directives: include and footer, each at the top of a file, holding nothing, naming its file with src; neither is a vocabulary entry');
    passed++;
  }

  // ── #1119: an include without its slash brings in its file ──
  {
    const cases = [
      ['between paragraphs', page('Before.\n\n<include src=part.emd>\n\nAfter.\n'), 1],
      ['two on lines one after the other', page('Before.\n\n<include src=part.emd>\n<include src=part.emd>\n\nAfter.\n'), 2],
      ["on the file's last line", page('Before.\n\n<include src=part.emd>'), 1],
      ['with a paragraph on the next line', page('Before.\n\n<include src=part.emd>\nAfter.\n'), 1],
    ];
    for (const [where, source, times] of cases) {
      const slashed = source.replaceAll('<include src=part.emd>', '<include src=part.emd />');
      const open = readThrough({ 'master.emd': source, 'part.emd': 'INCLUDED_WORDS\n' });
      const closed = readThrough({ 'master.emd': slashed, 'part.emd': 'INCLUDED_WORDS\n' });
      assert.equal(count(open.html, 'INCLUDED_WORDS'), times, `${where}: its file's words stand on the page ${times} time(s)\n${open.html}`);
      assert.equal(open.html, closed.html, `${where}: the page is the one the include with its slash gives`);
      assert.ok(!/tag-error|no closing tag/.test(open.html), `${where}: nothing is flagged on the page`);
      assert.deepEqual(open.file.messages.map(String), [], `${where}: the run says nothing`);
      if (where !== "on the file's last line") assert.match(open.html, /After\./, `${where}: the words after it stay`);
    }
    console.log('PASS: #1119 — an include written without its slash brings in its file, as one with it does: between paragraphs, two in a row, on the last line, before a paragraph; nothing is flagged');
    passed++;
  }

  // ── the same open include in a box: shown as typed, with the reader's run warning; its file is not read ──
  {
    const { html, file, asked } = readThrough({
      'master.emd': page('Lead.\n\n<aside>\nIn a box.\n\n<include src=part.emd>\n</aside>\n\nEnd.\n'),
      'part.emd': 'INCLUDED_WORDS\n',
    });
    assert.deepEqual(asked, [], 'its file is not read');
    assert.ok(!html.includes('INCLUDED_WORDS'), 'its words are not on the page');
    assert.ok(html.includes('&#x3C;include src=part.emd>'), `the include is shown as typed\n${html}`);
    assert.ok(!/enscribe-include-error|tag-error/.test(html), 'no box and no flag: the reader does not read it there');
    const said = file.messages.map((m) => `${m.line}:${m.column} ${m.reason}`);
    assert.deepEqual(said, ['10:1 include — not read inside <aside>; shown as typed. An <include> stands at the top of a file.'],
      `the reader's run warning, once, at its line: ${JSON.stringify(said)}`);
    console.log("PASS: an open include in a box is shown as typed, with the reader's run warning at its line; its file is not read");
    passed++;
  }

  // ── a website's footer written without its slash is its footer ──
  {
    const proc = buildEnscribePipeline({});
    const main = (footer) => `<meta type=website>\n<title | A site>\n</meta>\n\n<nav>\n<item src="home" +homepage | Home>\n</nav>\n\n${footer}\n`;
    for (const footer of ['<footer src="footer.emd">', '<footer src="footer.emd" />']) {
      const source = main(footer);
      const tree = proc.parse(source);
      proc.data('enscribeRecoverText')(tree, source);
      assert.equal(siteFooterSource(tree.children), 'footer.emd', `${footer}: the main file's footer is found`);
    }
    console.log("PASS: a website's <footer src> written without its slash is its footer, as one with it is");
    passed++;
  }

  // ── the reader's facts and the editor's known tags hold both directives, from the table ──
  {
    for (const name of Object.keys(DIRECTIVES)) {
      assert.equal(READER_PLACES.entry(name), name, `the reader knows ${name}`);
      assert.equal(READER_PLACES.place(name), 'top', `the reader places ${name} at the top of a file`);
      assert.equal(isKnownTag(name), true, `the editor knows ${name}`);
    }
    console.log("PASS: the reader's facts and the editor's known tags hold include and footer, from the table");
    passed++;
  }

  return passed;
}
