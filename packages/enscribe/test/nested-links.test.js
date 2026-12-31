// #502 — a link inside a link (render-quality.md §0.5, "A link inside a link").
//
// HTML's parser ends a link where another link starts. A note's mark in a link's words is a link too, and the page
// writes the outer link in pieces around it (Ariel, 2026-12-24: "Try to follow the author's instructions, whatever they
// are"). A link or a cross-reference inside a link or a cross-reference is not read at all: Ariel, 2026-12-31, "Yes to
// the link & xref bar" (shape-tokens.md, "Tags a tag may never hold: excludes"); the reader shows it as typed, and says
// so (shorthand-syntax.md, "What each place reads"). Each case is read back as a browser reads the page
// (hast-util-from-html), and the browser's tree must be the tree Enscribe wrote: no link inside a link.
//
// Every document below was written for this test.

import assert from 'node:assert/strict';
import { fromHtml } from 'hast-util-from-html';
import { VFile } from 'vfile';
import { buildEnscribePipeline, readHtmlDocument, buildRenderingPipeline, ENSCRIBE_PAGE_TREE } from '../src/interpreter/index.js';
import { compartmentsOf } from '../src/elements/compartments.js';

const render = (src) => {
  const file = buildEnscribePipeline({ embedResources: false }).processSync(src);
  return { html: String(file), messages: file.messages };
};
/** The page's first paragraph, as a browser reads it: each link's href and words, in order, and any link in a link. */
function linksAsRead(html) {
  const p = /<p>[\s\S]*?<\/p>/.exec(html.slice(html.indexOf('<article-body')))[0];
  const tree = fromHtml(p, { fragment: true });
  const links = [];
  let nested = 0;
  const words = (n) => (n.type === 'text' ? n.value : (n.children ?? []).map(words).join(''));
  const walk = (n, inLink) => {
    if (n.type === 'element' && n.tagName === 'a') {
      if (inLink) nested++;
      links.push([n.properties.href, words(n)]);
      for (const c of n.children ?? []) walk(c, true);
      return;
    }
    for (const c of n.children ?? []) walk(c, inLink);
  };
  walk(tree, false);
  return { links, nested, paragraph: p };
}

const SECTIONS = '<section #sec:soil | Soil>\n\nWords.\n\n<section #sec:yield | Yield>\n\n';

export async function run() {
  // ── a plain link whose words hold a note ─────────────────────────────────────────────────────────────────
  {
    const { html } = render('A <a https://example.com | the <note | a note> site> here.\n');
    const { links, nested, paragraph } = linksAsRead(html);
    assert.equal(nested, 0, `no link inside a link, as a browser reads the page\n${paragraph}`);
    // The space before a note's mark is not kept (note-marker-space, #613): "the" ends where the mark begins.
    assert.deepEqual(links, [['https://example.com', 'the'], ['#note-1', '1'], ['https://example.com', ' site']],
      `"the" and " site" both lead to the outer address, and the note's mark between them leads to the note\n${paragraph}`);
  }
  console.log('PASS: nested links — a plain link whose words hold a note is written in pieces around the note\'s mark');

  // ── emphasis across the whole link, with a second link inside: the second is not read ────────────────────
  {
    const { html, messages } = render('A <a https://example.com | *the <a https://other.example | other> site*> here.\n');
    const { links, nested, paragraph } = linksAsRead(html);
    assert.equal(nested, 0, paragraph);
    assert.deepEqual(links, [['https://example.com', 'the <a https://other.example | other> site']], `one link, the inner one shown as typed\n${paragraph}`);
    assert.ok(/<a href="https:\/\/example\.com"><i>the &#x3C;a https:\/\/other\.example \| other> site<\/i><\/a>/.test(paragraph), `the emphasis holds the words\n${paragraph}`);
    assert.deepEqual(messages.map((m) => m.reason), ['a — not read inside <a>, which may not hold it; shown as typed.'], 'it is said once');
  }
  console.log('PASS: nested links — a link inside a link is shown as typed, and said');

  // ── a cross-reference with words of its own that hold a note, and one that holds a reference ──────────────
  {
    const { html, messages } = render(`${SECTIONS}See <xref @sec:soil | the <note | a note> chapter> and <xref @sec:soil | see <xref @sec:yield> there>.\n`);
    const p = /<section id="sec:yield"[\s\S]*?<p>[\s\S]*?<\/p>/.exec(html)[0];
    const { links, nested } = linksAsRead(`<article-body>${p.slice(p.lastIndexOf('<p>'))}`);
    assert.equal(nested, 0, p);
    assert.deepEqual(links, [
      ['#sec:soil', 'the'], ['#note-1', '1'], ['#sec:soil', ' chapter'],
      ['#sec:soil', 'see <xref @sec:yield> there'],
    ], `the first reference is written in pieces around the note's mark; the second keeps its words, the inner reference shown as typed\n${p}`);
    assert.deepEqual(messages.map((m) => m.reason), ['xref — not read inside <xref>, which may not hold it; shown as typed.'], 'the inner reference is said, once');
  }
  console.log('PASS: nested links — a reference\'s own words hold a note; a reference in them is shown as typed');

  // ── a link whose words are only a link: its words are the inner link, as typed ───────────────────────────
  {
    const { html } = render('A <a #out https://a.example | <a https://b.example | y>> here.\n');
    const { links, nested, paragraph } = linksAsRead(html);
    assert.equal(nested, 0, paragraph);
    assert.deepEqual(links, [['https://a.example', '<a https://b.example | y>']], `the outer link holds the inner one as typed\n${paragraph}`);
    assert.match(paragraph, /<a id="out" href="https:\/\/a\.example">/, 'it keeps its id');
  }
  console.log('PASS: nested links — a link whose words are only a link holds it as typed, with its id');

  // ── a mail link whose words hold a note: the link is written in pieces around the note's mark ─────────────
  // (An <email> stands only in an author's block, by its entry; in a sentence the reader shows it as typed.)
  {
    const { html } = render('Write to <a mailto:me@example.org | me@example.org<note | a note> today>.\n');
    const { links, nested, paragraph } = linksAsRead(html);
    assert.equal(nested, 0, paragraph);
    assert.deepEqual(links, [['mailto:me@example.org', 'me@example.org'], ['#note-1', '1'], ['mailto:me@example.org', ' today']], `the address leads to its mailbox, and the note's mark to the note\n${paragraph}`);
    const email = render('Write to <email | me@example.org>.\n');
    assert.deepEqual(email.messages.map((m) => m.reason), ['email — not read at the top of the file; shown as typed. An <email> stands only in a tag that holds it.'], 'an <email> in a sentence is said');
  }
  console.log('PASS: nested links — a mail link whose words hold a note is written in pieces around its mark; an <email> in a sentence is shown as typed');

  // ── a reference in the words of a reference whose target is not found: both are said ────────────────────────
  {
    const { messages } = render('See <xref @sec:gone | x <xref @sec:alsogone> y>.\n');
    assert.deepEqual(messages.map((m) => m.reason).sort(), ['Reference target not found: sec:gone', 'xref — not read inside <xref>, which may not hold it; shown as typed.'],
      'the missing target is said, and the inner reference, not read');
  }
  console.log('PASS: nested links — an unresolved reference is said, and so is the reference in its words');

  // ── a document written in HTML: the library's tree keeps the tag whole (its shadow root keeps links apart) ──
  {
    const text = '<!DOCTYPE html>\n<html lang="en">\n<head><title>Ponds</title></head>\n<body>\n<emd-article>\n'
      + '<emd-section id="sec:a"><emd-section-title>Soil</emd-section-title>\n'
      + '<p>See <emd-xref target="sec:a">the <emd-note>a note</emd-note> chapter</emd-xref> now.</p>\n</emd-section>\n</emd-article>\n</body>\n</html>\n';
    const file = new VFile({ path: 'ponds.html', value: text });
    const { tree, nodes } = readHtmlDocument(text, { file });
    const proc = buildRenderingPipeline({});
    const page = String(proc.stringify(proc.runSync(tree, file), file));
    const result = compartmentsOf(nodes, file.data[ENSCRIBE_PAGE_TREE]);
    assert.deepEqual(result.unwritable, [], 'every compartment can be written: the reference\'s words go to one slot');
    assert.deepEqual(result.twoPlaces, [], 'no tag stands in two places');
    const { nested } = linksAsRead(`<article-body>${/<p>See[\s\S]*?<\/p>/.exec(page)[0]}`);
    assert.equal(nested, 0, 'the page\'s own HTML holds no link inside a link');
  }
  console.log('PASS: nested links — a document written in HTML keeps each tag whole in the library\'s tree, and its page is split');

  // ── a link with nothing inside it is as it was ────────────────────────────────────────────────────────────
  {
    const { html } = render('A <a https://example.com | plain words> here.\n');
    assert.match(html, /<a href="https:\/\/example\.com">plain words<\/a>/);
  }
  console.log('PASS: nested links — a link with no link inside is written as before');
}
