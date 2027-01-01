// A box keeps its children (notes/specs/shorthand-syntax.md, "A long form whose closer starts a later line": "What is
// read is kept"; recursive-content-spec.md, "A long form over lines is read once"; design-one-reading-1.md, (A),
// accepted in reply 99 to session 41). A long form over lines is read once, in the one reading of the file; the tag's
// content is the children that reading made, in their places, and no later step reads its words again from a string.
//
// - The parse: a box's content is its children, with their places in the file, and the tag carries no record of where
//   its words stand.
// - The page: the same as the words read in a line give (the paragraph rule, a tag inside read in turn).
// - A box left open is read again where it stands, as if its opener were not there: its flag, then its words.
// - A box left open keeps every character of its words (a typed opener's `>` on a line of its own is no quotation).
// - An unclosed tag inside a kept box is recovered where it stands.
//
// Every input here was written for this test.

import assert from 'node:assert/strict';
import { VFile } from 'vfile';
import { buildEnscribePipeline } from '../src/interpreter/index.js';

const page = (source) => {
  const proc = buildEnscribePipeline({});
  const file = new VFile({ path: 'box.emd', value: source });
  const html = String(proc.processSync(file));
  return { html: html.replace(/[\s\S]*<article-body>/, '').replace(/<\/article-body>[\s\S]*/, '').replace(/\s+/g, ' ').trim(), messages: file.messages };
};

export async function run() {
  let passed = 0;

  // ── the parse keeps the box's children ──
  {
    const proc = buildEnscribePipeline({});
    const tree = proc.parse('<aside>\nWords *here*.\n\nMore <b | bold> words.\n</aside>\n');
    const box = tree.children[0];
    assert.equal(box.tagname, 'aside');
    assert.ok(Array.isArray(box.content), `the box's content is its children: ${typeof box.content}`);
    assert.equal(box.contentPlaces, undefined, 'no record of where its words stand: each child stands where it is');
    assert.deepEqual(box.content.map((n) => n.type), ['paragraph', 'paragraph'], 'two paragraphs, read once');
    assert.equal(box.content[0].position.start.line, 2, 'in their places in the file');
    const b = box.content[1].children.find((n) => n.type === 'enscribeTag');
    assert.equal(b?.tagname, 'b', 'a tag inside is read as a tag');
    console.log("PASS: the parse keeps a box's children, read once, in their places");
    passed++;
  }

  // ── the page: the paragraph rule, and a tag inside read in turn ──
  {
    const { html } = page('<meta type=article title="T" />\n\n<aside>\nWords *here*.\n\nMore <b | bold> words.\n</aside>\n');
    assert.match(html, /<aside[^>]*> ?<p>Words <i>here<\/i>\.<\/p> ?<p>More <b>bold<\/b> words\.<\/p> ?<\/aside>/, html);
    const { html: one } = page('<meta type=article title="T" />\n\nBefore <b>\nbold words\n</b> after.\n');
    assert.match(one, /<b>\s*bold words\s*<\/b>/, `a tag in a line, held open over lines, keeps its words: ${one}`);
    console.log("PASS: a kept box's page: its paragraphs, and a tag inside read in turn");
    passed++;
  }

  // ── a box left open is read again where it stands (its lines were read inside it, while nothing knew its closer
  //    would never come) ──
  {
    const { html, messages } = page('<meta type=article title="T" />\n\n<aside>\nWords in the box.\n\nMore words.\n');
    assert.match(html, /aside — long-form tag has no closing tag/, 'the flag');
    assert.ok(html.indexOf('Words in the box.') > html.indexOf('no closing tag') && html.includes('More words.'), `its words after the flag: ${html}`);
    assert.equal(messages.filter((m) => /no closing tag/.test(m.reason)).length, 1, 'said once');
    assert.equal(messages.find((m) => /no closing tag/.test(m.reason)).line, 3, 'at its opener');
    console.log('PASS: a box left open: its flag, then its words, read where it stands');
    passed++;
  }

  // ── a box left open keeps every character of its words: a typed opener's `>` on a line of its own is not taken as a
  //    Markdown quotation's mark inside the box, whose lines are a tag's words (notes/archive/book_example.emd's shape) ──
  {
    const proc = buildEnscribePipeline({});
    const tree = proc.parse('<endnotes>\n\n<data>\n<library src="works.bib">\n</data>\n\n<config\n   theme="tufte"\n>\n');
    assert.equal(tree.children[0].type, 'enscribeTagError');
    assert.ok(tree.children[0].content.endsWith('>'), `its words end with the opener's > : ${JSON.stringify(tree.children[0].content)}`);
    console.log("PASS: a box left open keeps every character of its words, a typed opener's > on a line of its own included");
    passed++;
  }

  // ── an unclosed tag inside a kept box is recovered where it stands ──
  {
    const { html, messages } = page('<meta type=article title="T" />\n\n<aside>\n<note>\nA note left open.\n</aside>\n\nAfter.\n');
    assert.match(html, /note — long-form tag has no closing tag/, 'the inner flag');
    assert.match(html, /After\./, 'the words after the box');
    assert.ok(messages.some((m) => /no closing tag/.test(m.reason) && m.line === 4), `said at its line: ${messages.map(String).join(' | ')}`);
    console.log('PASS: an unclosed tag inside a kept box is recovered where it stands');
    passed++;
  }

  return passed;
}
