// A child that opens the text (rule A, reply 40-132; notes/specs/recursive-content-spec.md, "A child that opens the
// text"; frameable.md, "What a frameable holds beside its caption").
//
// An exhibit's <title> and <caption> and a statement's <name> that open the text inside the tag are its title, its caption
// and its name, in the short form as in the long form, whatever the body: the short form gives the long form's page. A body kept as written
// (a table, a drawing, a diagram, a minipage) is tested in exhibit-caption-first.test.js; here, the bodies that are
// content: a figure, a frame, the statements. Only the child that opens the text is lifted: one further on stays where
// it is written. A box (`<aside>`) is an exhibit (reply 40-137).
//
// Every input here is written for this test.

import assert from 'node:assert/strict';
import { VFile } from 'vfile';
import { buildEnscribePipeline } from '../src/interpreter/index.js';

const HEAD = '<meta type=article>\n<title | Openings>\n</meta>\n\n';

function render(body) {
  const file = buildEnscribePipeline({ embedResources: false }).processSync(new VFile({ path: '/x/openings.emd', value: HEAD + body }));
  const html = String(file);
  const main = html.slice(html.indexOf('<article-body>'), html.indexOf('</article-body>')).replace(/\s+/g, ' ');
  return { main, messages: file.messages.map((m) => ({ reason: m.reason, line: m.line, column: m.column, ruleId: m.ruleId })) };
}
const reasons = (r) => JSON.stringify(r.messages.map((m) => m.reason));

const CASES = [];
const test = (name, fn) => CASES.push([name, fn]);

// ── The short form gives the long form's page ───────────────────────────────────────────────────────────────

const PAIRS = {
  'a figure with a picture and a body': [
    '<fig #fig:a src=a.png | <caption | A cup.> Taken at noon.>\n',
    '<fig #fig:a src=a.png>\n<caption | A cup.>\n\nTaken at noon.\n</fig>\n',
  ],
  'a figure with a picture and its caption only': [
    '<fig #fig:c src=a.png | <caption | A cup.>>\n',
    '<fig #fig:c src=a.png>\n<caption | A cup.>\n</fig>\n',
  ],
  'a figure written <figure>': [
    '<figure #fig:e src=a.png | <caption | A cup.> Taken at noon.>\n',
    '<figure #fig:e src=a.png>\n<caption | A cup.>\n\nTaken at noon.\n</figure>\n',
  ],
  'a frame': [
    '<frame #fig:b | <caption | A frame.> Words.>\n',
    '<frame #fig:b>\n<caption | A frame.>\n\nWords.\n</frame>\n',
  ],
  'a theorem': [
    '<theorem #thm:p | <name | Pythagoras> The square.>\n',
    '<theorem #thm:p>\n<name | Pythagoras>\n\nThe square.\n</theorem>\n',
  ],
  'a proof': [
    '<proof | <name | of Theorem 1> Clear.>\n',
    '<proof>\n<name | of Theorem 1>\n\nClear.\n</proof>\n',
  ],
  'a theorem whose text goes on over two paragraphs': [
    '<theorem #thm:q |\n<name | Q> First.\n\nSecond.\n>\n',
    '<theorem #thm:q>\n<name | Q>\n\nFirst.\n\nSecond.\n</theorem>\n',
  ],
  // A box is an exhibit (reply 40-137): its title and its caption are tags that open its text.
  'a box with a title and a caption': [
    '<aside #box:why | <title | Why the count changed> <caption | From the 2019 survey.> The herd was counted twice.>\n',
    '<aside #box:why>\n<title | Why the count changed>\n<caption | From the 2019 survey.>\n\nThe herd was counted twice.\n</aside>\n',
  ],
  'a box whose caption comes before its title': [
    '<aside | <caption | From the 2019 survey.> <title | Why> Text.>\n',
    '<aside>\n<title | Why>\n<caption | From the 2019 survey.>\n\nText.\n</aside>\n',
  ],
  'a figure with a title and a caption': [
    '<fig #fig:t src=a.png | <title | A title> <caption | A cup.> Taken at noon.>\n',
    '<fig #fig:t src=a.png>\n<title | A title>\n<caption | A cup.>\n\nTaken at noon.\n</fig>\n',
  ],
};
for (const [what, [short, long]] of Object.entries(PAIRS)) {
  test(`${what}: the child that opens the text after the bar gives the long form's page, and nothing is said`, () => {
    const a = render(short);
    const b = render(long);
    assert.equal(a.main, b.main);
    assert.deepEqual(a.messages, [], reasons(a));
  });
}

test('the caption and the name hold what text holds: a formula, as the retired setting gave it', () => {
  const child = render('<lemma #lem:b | <name | Bound on $x$> For every $n$.>\n');
  const setting = render('<lemma #lem:b name="Bound on $x$" | For every $n$.>\n');
  assert.match(child.main, /<lemma-name>Bound on <inline-math>/, child.main);
  assert.equal(child.main, setting.main);
  assert.deepEqual(child.messages, [], reasons(child));
  assert.deepEqual(setting.messages.map((m) => m.ruleId), ['retired-spelling'], reasons(setting));
});

test('a box\'s title= and caption= give the page of its two tags, and the run says each is an old spelling (reply 40-137)', () => {
  const tags = render('<aside #box:why | <title | Why> <caption | A note.> Text.>\n');
  const settings = render('<aside #box:why title="Why" caption="A note." | Text.>\n');
  assert.equal(settings.main, tags.main);
  assert.deepEqual(settings.messages.map((m) => m.ruleId), ['retired-spelling', 'retired-spelling'], reasons(settings));
  assert.match(reasons(settings), /`title=Why` on `<aside>` is an old spelling/);
  assert.match(reasons(settings), /`caption=A note\.` on `<aside>` is an old spelling/);
});

test('a title that opens a table\'s rows is its title, as title= gives it, the caption after it, and the rows stay rows', () => {
  const body = render('<table #tab:t csv>\n<title | Tons>\n<caption | Rows.>\na,b\n1,2\n</table>\n');
  const setting = render('<table #tab:t csv title="Tons">\n<caption | Rows.>\na,b\n1,2\n</table>\n');
  assert.equal(body.main, setting.main);
  assert.deepEqual(body.messages, [], reasons(body));
});

test('what follows the child keeps its place in the file: a warning there names its own column', () => {
  const r = render('<theorem #thm:r | <name | R> <zzz | a> after.>\n');
  assert.match(r.main, /<theorem-name>R<\/theorem-name>/, r.main);
  const unknown = r.messages.filter((m) => m.ruleId === 'unknown-tag');
  assert.deepEqual(unknown.map((m) => [m.line, m.column]), [[5, 30]], reasons(r));
});

// ── Only the child that opens the text ─────────────────────────────────────────────────────────────────────

test('a <name> further on in a statement\'s text stays where it is written, and the statement has no name', () => {
  const r = render('<remark #rem:f | It was <name | Euler> who proved it.>\n');
  assert.match(r.main, /<remark-label>Remark 1\.<\/remark-label>/, r.main);
  assert.match(r.main, /<p>It was <name>Euler<\/name> who proved it\. <\/p>/, r.main);
  assert.doesNotMatch(r.main, /<remark-name>/, r.main);
});

test('a <name> that opens a statement\'s text is its name, whoever it names (the spec says to write a word first)', () => {
  const r = render('<remark #rem:e | <name | Euler> proved it first.>\n');
  assert.match(r.main, /<remark-label>Remark 1 \(<remark-name>Euler<\/remark-name>\)\.<\/remark-label>/, r.main);
  assert.match(r.main, /<p>proved it first\.<\/p>/, r.main);
});

export function run() {
  const failed = [];
  for (const [name, fn] of CASES) {
    try { fn(); console.log(`PASS: ${name}`); }
    catch (err) { failed.push(name); console.log(`FAIL: ${name}\n  ${String(err.message).split('\n').join('\n  ')}`); }
  }
  if (failed.length) throw new Error(`opening-child: ${failed.length} of ${CASES.length} cases failed`);
}
