// #531, #1047, #1078 — a cell's words are read by the same step that reads every tag's words (table.md, "What 'parse'
// means"; interpreter.md §3.5.5). The cell reader (lib/parse-inline.js) read a cell with a copy of that step, built by
// hand, which had drifted from it: a note in a cell had no paragraph (#531), a strict mode still read Markdown in a cell
// (#1047), a figure's `caption=` was lost (#1078), and a tag left open took the rest of the cell. So each case below must
// show, in a data table that parses its cells and in a table written in HTML, what the same words show in a paragraph.
//
// Every document below was written for this test.

import assert from 'node:assert/strict';
import { buildEnscribePipeline } from '../src/interpreter/index.js';

const page = (src) => String(buildEnscribePipeline({ embedResources: false }).processSync(src)).replace(/\s+/g, ' ').replace(/> </g, '><');
const excerpt = (html) => (/<article-body>([\s\S]*?)<\/article-body>/.exec(html) ?? ['', html])[1].slice(0, 600);

const inParagraph = (words, head) => `${head}Text ${words} here.\n`;
const IN_TABLES = {
  'a data table': (words, head) => `${head}<table csv +parse-text>\nKind\n"${words.replaceAll('"', '""')}"\n</table>\n`,
  'a table written in HTML': (words, head) => `${head}<table>\n<tr><th>Kind</th></tr>\n<tr><td>${words}</td></tr>\n</table>\n`,
};

// Each case: the words, what stands before the paragraph or the table, and what the page must show in either.
const CASES = {
  'a note keeps its paragraph (#531)': ['y<note | A cell note.>', '',
    (p) => /<li id="note-1"[^>]*><p><sup>1<\/sup> A cell note\./.test(p)],
  'a figure\'s caption= is its caption (#1078)': ['<figure caption="A caption." | <p | f>>', '',
    (p) => /<figure[^>]*><p>f<\/p><figcaption[^>]*>A caption\.<\/figcaption><\/figure>/.test(p)],
  'a strict mode reads no Markdown (#1047)': ['**y** and $x$', '<config strict-mode=canonical />\n\n',
    (p) => /\*<md-flag[^>]*>\*y\*<\/md-flag>\* and \$x\$/.test(p) && !p.includes('<b>y</b>')],
  'a tag left open is flagged, and the words after it are read': ['a <b | x', '',
    (p) => /<tag-error>\?\?tag: &#x3C;b \| — tag has no closing `>`\?\?<\/tag-error> x/.test(p)],
};

export async function run() {
  for (const [what, [words, head, shows]] of Object.entries(CASES)) {
    const prose = page(inParagraph(words, head));
    assert.ok(shows(prose), `${what}: in a paragraph — ${excerpt(prose)}`);
    for (const [where, table] of Object.entries(IN_TABLES)) {
      const html = page(table(words, head));
      assert.ok(shows(html), `${what}: in ${where}, as in a paragraph — ${excerpt(html)}`);
    }
  }
  // What the run says about something in a cell: a data table's cell has no place in the file (#524), so what is said
  // about it names no line; a cell of a table written in HTML stands where the file has it (#968; reply 136, way A), so
  // what is said about it names its line and column in the file, never a line of the cell's own words. A box's caption
  // written as a setting is read into the box's parts, which follow their cell (the review of #531).
  for (const [where, table] of Object.entries(IN_TABLES)) {
    const source = table('<minipage caption="see <xref #nope>" | words>', 'Para one.\n\nPara two.\n\n');
    const file = buildEnscribePipeline({ embedResources: false }).processSync(source);
    const said = file.messages.filter((m) => /no id/.test(m.reason));
    assert.equal(said.length, 1, `in ${where}, the cross-reference in a box's caption is said once: ${file.messages.map(String).join(' | ')}`);
    if (where === 'a data table') {
      assert.equal(said[0].line ?? null, null, `in ${where}, what is said about the cell names no line: ${String(said[0])}`);
    } else {
      const lines = source.split('\n');
      const line = lines.findIndex((l) => l.includes('<xref #nope>')) + 1;
      assert.deepEqual({ line: said[0].line, column: said[0].column }, { line, column: lines[line - 1].indexOf('<xref #nope>') + 1 },
        `in ${where}, what is said about the cell names the cell's line and column in the file: ${String(said[0])}`);
    }
  }
  console.log(`PASS: cell-one-reader — ${Object.keys(CASES).length} cases, each in a paragraph, ${Object.keys(IN_TABLES).length} kinds of table; what is said about a data table's cell names no line, about an HTML table's cell its line in the file`);
}
