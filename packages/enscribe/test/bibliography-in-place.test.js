// A list of references stands where its author wrote it, as a block, with no heading of its own, and none is added
// (notes/specs/interpreter.md, enscribeBibliography, "Placement"; #521, ruled by Ariel, 2026-12-24: "if they choose it,
// that's where it goes"; design-list-title-2.md, accepted in reply 39-92: #1046, #1073). Every input here was written
// for this test.

import assert from 'node:assert/strict';
import { buildEnscribePipeline } from '../src/interpreter/index.js';

const LIBRARY = `<data>
<library format=bibtex>
@book{otter2020, author = {Rivera, Ana}, title = {Otters at Night}, publisher = {River Press}, year = {2020}}
@book{heron2021, author = {Hale, Bo}, title = {Herons by Day}, publisher = {Marsh Press}, year = {2021}}
</library>
</data>`;
/** A document rendered: its page and its messages, each as `source:rule` and its words. */
function render(body) {
  const file = buildEnscribePipeline({ embedResources: false }).processSync(`${body}\n\n${LIBRARY}`);
  return { h: String(file), said: (rule) => file.messages.filter((m) => `${m.source}:${m.ruleId}` === rule).map((m) => String(m.reason)) };
}
const html = (body) => render(body).h;
/** The article's body and back matter as an outline: each section with its number and title, and each list ("LIST",
 *  with the keys it holds and its heading if it has one), indented by how deep it stands. */
function outline(h) {
  const doc = h.slice(h.lastIndexOf('<article>'), h.lastIndexOf('</article>'));
  const out = [];
  let depth = 0;
  for (const m of doc.matchAll(/<(\/?)(section|sub-section|sub-sub-section|bibliography|article-back)(?=[\s>])[^>]*>|<(section|sub-section|sub-sub-section)-title>\s*<h\d>([\s\S]*?)<\/h\d>/g)) {
    if (m[3]) { out[out.length - 1] += ` ${m[4].replace(/<\/section-number>/g, ' ').replace(/<[^>]+>/g, '').trim()}`; continue; }
    if (m[1]) { if (m[2] !== 'bibliography') depth -= 1; continue; }
    if (m[2] === 'bibliography') {
      const end = doc.indexOf('</bibliography>', m.index);
      const list = doc.slice(m.index, end);
      const keys = [...list.matchAll(/data-csl-entry-id="([^"]+)"/g)].map((k) => k[1]).join(',');
      const heading = /<h\d>([^<]*)<\/h\d>/.exec(list)?.[1];
      out.push(`${'  '.repeat(depth)}LIST ${keys}${heading ? ` heading "${heading}"` : ''}`);
      continue;
    }
    out.push(`${'  '.repeat(depth)}${m[2]}`);
    depth += 1;
  }
  return out;
}
const NUMBERED = '<config number-sections=true />\n\n';

export function run() {
  {
    const h = html('<# Alpha #>\n\nOtters fish at night <cite @otter2020>.\n\n<bibliography />\n\n<# Bravo #>\n\nHerons fish by day <cite @heron2021>.');
    assert.deepEqual(outline(h), ['section Alpha', '  LIST heron2021,otter2020', 'section Bravo'],
      `between two sections, the list stands at the end of the section it is written in, with no heading: ${JSON.stringify(outline(h))}`);
    console.log('PASS: a list written between two sections stands in the section before it, with no heading');
  }
  {
    // #1046: a subsection written after the list is a subsection of the section the list is in, numbered as one.
    const h = html(`${NUMBERED}<# Alpha #>\n\nOtters fish <cite @otter2020>.\n\n<bibliography />\n\n<## Night ##>\n\nThey hunt by touch.\n\n<# Bravo #>\n\nEnd.`);
    assert.deepEqual(outline(h), ['section 1 Alpha', '  LIST otter2020', '  sub-section 1.1 Night', 'section 2 Bravo'],
      `#1046: the subsection after the list stays in Alpha, numbered 1.1: ${JSON.stringify(outline(h))}`);
    console.log('PASS: #1046 — a subsection written after a list stays in the section the list is in, numbered 1.1');
  }
  {
    const h = html('<# Alpha #>\n\n<## One ##>\n\nOtters fish <cite @otter2020>.\n\n<bibliography />\n\n<## Two ##>\n\nMore.\n\n<# Bravo #>\n\nEnd.');
    assert.deepEqual(outline(h), ['section Alpha', '  sub-section One', '    LIST otter2020', '  sub-section Two', 'section Bravo'],
      `a list among subsections stands in the subsection it is written in: ${JSON.stringify(outline(h))}`);
    console.log('PASS: a list among subsections stands in the subsection it is written in');
  }
  {
    const h = html('Otters fish <cite @otter2020>.\n\n<bibliography />\n\n<# Alpha #>\n\nText.');
    assert.deepEqual(outline(h), ['LIST otter2020', 'section Alpha'], `before the first section: ${JSON.stringify(outline(h))}`);
    console.log('PASS: a list before the first section stands there');
  }
  {
    const h = html('<# Alpha #>\n\nOtters fish at night <cite @otter2020>.\n\n<bibliography />');
    assert.deepEqual(outline(h), ['section Alpha', 'article-back', '  LIST otter2020'], `a list after the last section is back matter, as before: ${JSON.stringify(outline(h))}`);
    console.log('PASS: a list after the last section stays in the back matter, with no heading');
  }
  {
    // #1073: the author's heading over the list is the list's only heading.
    const h = html(`${NUMBERED}<# Alpha #>\n\nOtters fish <cite @otter2020>.\n\n<# -numbered | Works read #>\n\n<bibliography />`);
    assert.deepEqual(outline(h), ['section 1 Alpha', 'section Works read', 'article-back', '  LIST otter2020'],
      `#1073: one heading, the author's: ${JSON.stringify(outline(h))}`);
    assert.equal((h.match(/References/g) ?? []).length, 0, '#1073: no "References" of Enscribe\'s');
    console.log('PASS: #1073 — the author\'s heading over a list is its only heading');
  }
  {
    // A list written in a line of text stands there as every block does: the paragraph is split around it (#464).
    const { h, said } = render('<# Alpha #>\n\nOtters fish <cite @otter2020> <bibliography /> and herons wait.');
    const body = h.slice(h.indexOf('<article-body>'), h.indexOf('</article-body>'));
    assert.match(body, /<p>Otters fish <cite[^>]*>[^<]*<\/cite><\/p>\s*<bibliography>[\s\S]*?ref-otter2020[\s\S]*?<\/bibliography>\s*<p>and herons wait\.<\/p>/,
      `a list in a line stands between the two halves of the paragraph: ${body}`);
    assert.deepEqual(said('bibliography:no-list'), [], 'the list is written, so nothing is said of a missing list');
    console.log('PASS: a list written in a line of text stands between the two halves of its paragraph, as a figure does');
  }
  {
    // The same in a note's words.
    const h = html('<# Alpha #>\n\nOtters fish <cite @otter2020>.<note | See the works: <bibliography /> and more.>');
    const notes = h.slice(h.indexOf('<note-list'), h.indexOf('</note-list>'));
    assert.match(notes, /See the works:<\/p>\s*<bibliography>[\s\S]*?ref-otter2020[\s\S]*?<\/bibliography>\s*<p>and more\./,
      `a list in a note stands in the note, between the two halves of its paragraph: ${notes}`);
    console.log('PASS: a list written in a note stands in the note, between the two halves of its paragraph');
  }
  {
    // No list written: none is added, and the run warns once. With an author-and-year style, nothing more is said.
    const { h, said } = render('<# Alpha #>\n\nOtters fish <cite @otter2020>, and herons wait <cite @heron2021>.');
    assert.ok(!/<bibliography/.test(h), 'no list is added');
    const words = said('bibliography:no-list');
    assert.equal(words.length, 1, `one warning: ${JSON.stringify(words)}`);
    assert.match(words[0], /cites works but has no list of references, so the page shows none\. To show the list, write <bibliography \/> where it should stand/);
    assert.doesNotMatch(words[0], /shows only a number/, 'an author-and-year citation names its work');
    console.log('PASS: no list written — none is added, and the run says once where to write <bibliography />');
  }
  {
    // With a numbered style, the warning says what the reader loses.
    const { said } = render('<config citation-style=vancouver />\n\n<# Alpha #>\n\nOtters fish <cite @otter2020>.');
    const words = said('bibliography:no-list');
    assert.equal(words.length, 1, `one warning: ${JSON.stringify(words)}`);
    assert.match(words[0], /With the citation style vancouver, a citation shows only a number\. The number names an entry of the list, so without the list a reader cannot tell which work a citation means\./);
    console.log('PASS: no list, with a numbered style — the warning says that a number names nothing without the list');
  }
  {
    // A list in a box is an example: it stays empty, nothing is added, and the run says so for the box (not also the
    // document-wide words).
    const { h, said } = render('<# Alpha #>\n\nOtters fish <cite @otter2020>.\n\n<aside | <bibliography />>\n\n<# Bravo #>\n\nEnd.');
    assert.ok(/<aside[^>]*>[\s\S]*?<bibliography><\/bibliography>[\s\S]*?<\/aside>/.test(h), 'a marker in a box stays unfilled');
    assert.ok(!/<article-back>[\s\S]*<bibliography/.test(h), 'no list is added at the end');
    assert.equal(said('bibliography:in-a-box').length, 1, 'the run says so for the box');
    assert.match(said('bibliography:in-a-box')[0], /A list of references in a box is shown as an example, empty\. To show the list, write <bibliography \/> outside the box\./);
    assert.deepEqual(said('bibliography:no-list'), [], 'the box\'s words say it; the document-wide words are not given too');
    console.log('PASS: a list in a box is an example — empty, nothing added, and the run says so for the box');
  }
  {
    // The setting bibliography-heading is gone: one message, and the page reads nothing from it.
    const { h, said } = render('<config bibliography-heading="Works cited" />\n\n<# Alpha #>\n\nOtters fish <cite @otter2020>.\n\n<bibliography />');
    assert.ok(!/Works cited/.test(h.slice(h.lastIndexOf('<article>'))), 'the page reads nothing from the setting');
    const words = said('normalize-to-canonical:gone-config-kwarg');
    assert.equal(words.length, 1, `one message: ${JSON.stringify(words)}`);
    assert.match(words[0], /The setting bibliography-heading is gone: a list of references has no heading of its own\. To head the list, write a heading above it, such as <# References #>\./);
    console.log('PASS: the setting bibliography-heading is gone — one message that says what to write instead');
  }
  {
    // What the body never shows does not count as something after the list: a comment after the final list.
    const comment = html('<# Alpha #>\n\nOtters fish <cite @otter2020>.\n\n<bibliography />\n\n<!-- the end -->');
    assert.ok(/<article-back>[\s\S]*<bibliography/.test(comment), 'a comment after the final list leaves it in the back matter');
    // The back matter begins at an appendix: a list after one stays in the back matter, after it.
    const appendix = html('<# Alpha #>\n\nOtters fish <cite @otter2020>.\n\n<appendix | Data>\n\nTables.\n\n<bibliography />\n\n<# After #>\n\nMore.');
    assert.ok(/<article-back>[\s\S]*Data[\s\S]*<bibliography/.test(appendix), 'a list after an appendix stays in the back matter, after the appendix');
    console.log('PASS: a comment after the final list, and a list after an appendix, leave it in the back matter');
  }
}
