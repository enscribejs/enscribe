// #482 — where a tag, its attributes and its content end.
//
// One section per class fixed by `parser-tag-boundaries`. Each finding's own input is a test,
// beside inputs that were right before the fix and must stay right. Two readers decide a tag's
// extent — the micromark finder (`src/parser/syntax.js`) and the Peggy grammar
// (`grammar/enscribe.peggy`) — so the tests read through the parser (`parse`) and, where the
// fault showed only after recursive content, through the full pipeline (`body`).

import assert from 'node:assert/strict';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkEnscribe from '../src/parser/index.js';
import { buildEnscribePipeline } from '../src/interpreter/index.js';

const parse = (src) => unified().use(remarkParse).use(remarkEnscribe).parse(src);
const proc = buildEnscribePipeline({});
const body = (src) => {
  const html = String(proc.processSync(src));
  const m = html.match(/<article-body>([\s\S]*?)<\/article-body>/);
  return (m ? m[1] : html).replace(/\s*\n\s*/g, ' ').trim();
};
const noErrors = (html, what) => {
  assert.ok(!html.includes('<tag-error>'), `${what}: no tag error — ${html}`);
  assert.ok(!html.includes('<parse-error>'), `${what}: no parse error — ${html}`);
};

// ─── C. The edges of a line: a construct's source ends at its closer (U4) ──────────────────
//
// In flow position a closer may be followed by spaces or tabs before the line ending (PG-11).
// That whitespace is not part of the construct, so the grammar never reads it.
{
  // Every close site: named tag, sigil, footnote sigil, same-line long form; a space, a tab, both.
  const lone = [
    ['<b | x>', 'b'],
    ['<# Heading #>', '#'],
    ['<$$ x $$>', '$$'],
    ['<^ a note>', 'note'],
    ['<b>x</b>', 'b'],
  ];
  for (const [tag, tagname] of lone) {
    for (const trail of [' ', '\t', ' \t  ']) {
      const tree = parse(`${tag}${trail}`);
      assert.equal(tree.children.length, 1, `${JSON.stringify(tag + trail)}: one node`);
      const node = tree.children[0];
      assert.equal(node.type, 'enscribeTag', `${JSON.stringify(tag + trail)}: a flow enscribeTag, not ${node.type}`);
      assert.equal(node.tagname, tagname, `${JSON.stringify(tag + trail)}: tagname`);
    }
  }
  console.log('PASS: C — a lone construct with trailing spaces or tabs is the construct, at every close site');
}

{
  // U4 as the register guard met it: a heading title that is one lone tag.
  const html = body('<# <b | x> #>\n\nBody.');
  noErrors(html, 'U4 <# <b | x> #>');
  assert.ok(html.includes('<b>x</b>'), `U4: the title holds the tag — ${html}`);

  // U4 behind R7 (#513): a lone tag with a space before the outer closer.
  const sub = body('The value <i | S><sub | <i | i> >(<i | t>) changes.');
  noErrors(sub, 'U4 behind R7');
  assert.ok(sub.includes('<sub><i>i</i></sub>'), `U4 behind R7: <sub> holds <i> — ${sub}`);

  // The whole-heading form: `<# Heading #>` plus a space was a tag error, not a section.
  const head = body('<# Heading #> \n\nBody.');
  noErrors(head, '<# Heading #> + space');
  assert.ok(/<section>.*Heading.*<p>Body\.<\/p>/.test(head), `<# Heading #> + space is a section — ${head}`);
  console.log('PASS: C — U4: a lone tag inside a title, behind R7, and a heading with a trailing space');
}

{
  // Right before the fix, and still right: no trailing whitespace; text after the closer.
  const block = parse('<b | x>');
  assert.equal(block.children[0].type, 'enscribeTag', '<b | x> alone is a flow tag');
  const para = parse('<b | x> y');
  assert.equal(para.children[0].type, 'paragraph', '<b | x> y is a paragraph');
  assert.equal(para.children[0].children[0].type, 'enscribeTag', '… holding the tag inline');
  const para2 = parse('<# Heading #> trailing');
  assert.equal(para2.children[0].type, 'paragraph', 'a sigil with text after it is inline');
  const tabThenText = parse('<b | x>\ty');
  assert.equal(tabThenText.children[0].type, 'paragraph', 'whitespace then text after the closer is inline');
  console.log('PASS: C — what was right stays right (no trailing whitespace; text after the closer)');
}
