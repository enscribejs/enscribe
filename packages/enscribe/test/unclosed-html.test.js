// An HTML opener left open (#1063; shorthand-syntax.md, "An opener whose closer never comes"): its characters are words
// of the page, a warning names it and its line, and a tag after it written over lines holds its lines. Every input here
// is written for this test.

import assert from 'node:assert/strict';
import { VFile } from 'vfile';
import { buildEnscribePipeline } from '../src/interpreter/index.js';

function render(source) {
  const file = buildEnscribePipeline({ embedResources: false }).processSync(new VFile({ path: '/tmp/unclosed-html.emd', value: source }));
  rules.push(...file.messages.map((m) => m.ruleId));
  const body = (String(file).match(/<article-body>([\s\S]*?)<\/article-body>/) ?? ['', ''])[1].replace(/\s+/g, ' ');
  const notes = (String(file).match(/<note-list[\s\S]*?<\/note-list>/) ?? [''])[0].replace(/\s+/g, ' ');
  return { body, notes, warnings: file.messages.map((m) => `${m.line}:${m.column} ${m.reason}`) };
}

// Each kind, its opener as typed, the words the page shows for it, and its warning's words.
const KINDS = {
  'a comment': ['Text <!-- a comment', '&#x3C;!– a comment', '<!-- — opens an HTML comment with no closing `-->` in its paragraph'],
  'a declaration': ['Pages begin with <!DOCTYPE html', '&#x3C;!DOCTYPE html', '<!DOCTYPE — opens a declaration with no closing `>` on its line'],
  'an instruction': ['Text <? php', '&#x3C;? php', '<? — opens a processing instruction with no closing `?>` on its line'],
  'a CDATA section': ['Text <![CDATA[ data', '&#x3C;![CDATA[ data', '<![CDATA[ — opens a CDATA section with no closing `]]>` on its line'],
  'a quoted value': ['Text <a title="x words', '&#x3C;a title=”x words', '<a title=" — opens a tag whose quoted value has no closing quote on its line'],
};

const rules = [];

export function run() {
  // Alone: the words, as before, and one warning at its line and column.
  for (const [what, [open, shown, warning]] of Object.entries(KINDS)) {
    const { body, warnings } = render(`${open}\n- next\n\nAfter.\n`);
    assert.ok(body.includes(shown), `${what}: its characters are words of the page — ${body}`);
    assert.ok(!body.includes('tag-error'), `${what}: no flag on the page — ${body}`);
    const column = open.indexOf('<') + 1;
    assert.deepEqual(warnings, [`1:${column} ${warning}`], `${what}: one warning, at its line and column`);
    assert.match(body, /<li>next<\/li>[\s\S]*<p>After\.<\/p>/, `${what}: the reading goes on after it — ${body}`);
  }
  console.log('PASS: unclosed-html — each HTML opener left open is words of the page, with one warning at its place (#1063)');

  // Before a footnote over two lines: the footnote holds its list, as after any other words (#1063).
  for (const [what, [open, , warning]] of Object.entries(KINDS)) {
    const { body, notes, warnings } = render(`${open} <note | x\n- y>\n\nAfter.\n`);
    assert.ok(!/<ul>/.test(body), `${what}: no list in the text: the footnote holds it — ${body}`);
    assert.match(notes, /<li>y<\/li>/, `${what}: the footnote holds its list — ${notes}`);
    assert.ok(!body.includes('tag-error'), `${what}: the footnote is not flagged — ${body}`);
    assert.deepEqual(warnings.map((w) => w.replace(/^\d+:\d+ /, '')), [warning], `${what}: one warning, the opener's`);
  }
  console.log('PASS: unclosed-html — a footnote over two lines after an HTML opener left open holds its list (#1063)');

  // Its closer looked for on its own line: a declaration, an instruction, a CDATA section or a quoted value that Markdown
  // closes only on a later line of its paragraph is left open, and the rest of its words read as words.
  const ownLine = {
    'an instruction': ['Text <?php echo\n1 ?> after.\n', '1:6 <? — opens a processing instruction with no closing `?>` on its line'],
    'a declaration': ['Text <!DOCTYPE\nhtml> after.\n', '1:6 <!DOCTYPE — opens a declaration with no closing `>` on its line'],
    'a CDATA section': ['Text <![CDATA[ a\nb ]]> after.\n', '1:6 <![CDATA[ — opens a CDATA section with no closing `]]>` on its line'],
  };
  for (const [what, [source, warning]] of Object.entries(ownLine)) {
    const { body, warnings } = render(source);
    assert.deepEqual(warnings, [warning], `${what}: one warning, at its line and column`);
    assert.match(body, /after\.\s*<\/p>/, `${what}: the words after it are words of the paragraph — ${body}`);
  }
  console.log('PASS: unclosed-html — a closer that comes only on a later line leaves the opener open, as the spec looks for it on its own line');

  // Not an HTML opener left open: escaped, in a code span, closed (a comment over lines included), a tag over lines whose
  // quotes close, a lone `<` in prose, and a tag that lacks only its `>` (an Enscribe opener left open, below).
  const silent = {
    'escaped': 'Text \\<!-- not a comment\n',
    'in a code span': 'Text `<!-- a` and `<?x` here.\n',
    'a comment closed on its line': 'Text <!-- a --> b.\n',
    'a comment closed on a later line of its paragraph': 'Text <!-- a\nb --> after.\n',
    'a tag over two lines whose quotes close': 'Text <span title="x"\nclass="y">words</span> after.\n',
    'a lone < in prose': 'Use a < b and c > d.\n',
  };
  for (const [what, source] of Object.entries(silent)) {
    const { warnings } = render(source);
    assert.ok(!warnings.some((w) => /opens an HTML|opens a (declaration|processing|CDATA)/.test(w)), `${what}: no warning about an HTML opener — ${warnings}`);
  }
  console.log('PASS: unclosed-html — an escaped opener, one in a code span, a closed one and a lone < have no warning');

  // A tag whose quoted value closes and which lacks only its `>` is no HTML opener left open: it is an Enscribe opener
  // whose settings reach the end of their paragraph, left open with its page warning, and the run says so by the tags'
  // own rule, and how a less-than sign is written (#1152; replies 104 and 108 to session 41). Read here, not by
  // `render`, whose rules the last check counts.
  const advice = 'tag has no closing `>`; a less-than sign is written `\\<` or `&lt;`';
  for (const [what, source, opener, shown] of [
    ['a quoted value that closes', 'Text <span title="x" and more\n', '1:6 <span', 'Text &#x3C;span title='],
    ['a quoted value that closes after emphasis', 'Use <a title="x *em* y" words.\n', '1:5 <a', 'Use &#x3C;a title='],
  ]) {
    const file = buildEnscribePipeline({ embedResources: false }).processSync(new VFile({ path: '/tmp/unclosed-html.emd', value: source }));
    assert.deepEqual(file.messages.map((m) => `${m.line}:${m.column} ${m.reason}`), [`${opener} — ${advice}`], `${what}: the warning of an opener left open`);
    assert.deepEqual(file.messages.map((m) => m.ruleId), ['tag-error'], `${what}: by the tags' rule`);
    assert.ok(String(file).includes('tag-error') && !String(file).includes(shown), `${what}: its page warning where it opens`);
  }
  console.log('PASS: unclosed-html — a tag that lacks only its `>` is an Enscribe opener left open, with its page warning and the run\'s');

  // The opener is words of the page for every step that reads words: a heading keeps its characters in its address.
  {
    const file = buildEnscribePipeline({ embedResources: false }).processSync(new VFile({ path: '/tmp/unclosed-html.emd', value: '## The <!DOCTYPE line\n\nWords.\n' }));
    assert.match(String(file), /id="sec:the-doctype-line"/, `the heading's address keeps the opener's words — ${String(file).match(/<h\d[^>]*>[\s\S]*?<\/h\d>|id="sec:[^"]*"/)?.[0]}`);
    assert.deepEqual(file.messages.map((m) => m.ruleId), ['html-left-open'], 'one warning, by its own rule');
  }
  // An HTML block left open (reply 74, question 3): refused at its opener's place, so the rest of the container reads.
  const blocks = {
    'a comment at a block start': ['<!-- a draft\n\nAfter.\n', '1:1 <!-- — opens an HTML comment with no closing `-->`', (body) => /<p>&#x3C;!– a draft<\/p>\s*<p>After\.<\/p>/.test(body)],
    'a declaration, then a heading': ['<!DOCTYPE html\n\n## Next\n\nAfter.\n', '1:1 <!DOCTYPE — opens a declaration with no closing `>`', (body) => /<h2>Next<\/h2>/.test(body)],
    'an instruction that stops a paragraph, then a footnote over two lines': ['Some text\n<? php left open\nMore <note | a\n- b>\n\nAfter.\n', '2:1 <? — opens a processing instruction with no closing `?>`', (body) => !/<ul>/.test(body) && /<p>After\.<\/p>/.test(body)],
    'a CDATA section in a list item': ['- one\n- <![CDATA[ x\n\n  more\n\nAfter.\n', '2:3 <![CDATA[ — opens a CDATA section with no closing `]]>`', (body) => /<p>more<\/p>[\s\S]*<p>After\.<\/p>/.test(body)],
  };
  for (const [what, [source, warning, reads]] of Object.entries(blocks)) {
    const { body, warnings } = render(source);
    assert.deepEqual(warnings, [warning], `${what}: one warning, at its line and column`);
    assert.ok(reads(body), `${what}: the rest of its container reads — ${body}`);
  }
  {
    const { body, warnings } = render('<!--\nDraft one.\n\nDraft two.\n-->\n\nAfter.\n');
    assert.ok(!body.includes('Draft') && body.includes('After.') && warnings.length === 0, `a comment closed over paragraphs hides them, silently — ${body}`);
  }
  console.log('PASS: unclosed-html — an HTML block left open is words with one warning, and the rest of its container reads; a closed one is as before');

  // The second review: a cell that holds only words is warned too, bare and in a <table md>; a refused block's line
  // starts a paragraph of its own in a list item and a quotation; `<!-->` closes on its line.
  {
    assert.deepEqual(render('| a | b |\n|---|---|\n| x <!-- y | z |\n').warnings, ['3:5 <!-- — opens an HTML comment with no closing `-->` in its paragraph'], 'a cell that holds only words');
    assert.deepEqual(render('<table md>\n| a |\n|---|\n| x <!DOCTYPE y |\n</table>\n').warnings, ['4:5 <!DOCTYPE — opens a declaration with no closing `>` on its line'], "a <table md>'s cell");
    assert.match(render('- item text\n  <!-- x\n- next\n').body, /<p>item text<\/p>\s*<p>&#x3C;!– x<\/p>/, "in a list item, the refused line starts a paragraph of its own");
    assert.match(render('> quote\n> <!-- x\n').body, /<p>quote<\/p>\s*<p>&#x3C;!– x<\/p>/, 'in a quotation too');
    assert.ok(!render('<!-->\n\nAfter.\n').warnings.some((w) => /opens an HTML/.test(w)), '`<!-->` closes on its line');
  }
  // A strict document of one file, read as the browser reads it: parsed, recovered, then run with its own text. The
  // run reads the text again in its strict mode, and recovers that reading.
  {
    const source = '<config strict-mode=sigil />\n\nText <b | left open\n\n<aside>\nbox\n</aside>\n\nAfter.\n';
    const proc = buildEnscribePipeline({ embedResources: false });
    const tree = proc.parse(source);
    proc.data('enscribeRecoverText')(tree, source);
    const file = new VFile({ path: '/tmp/unclosed-html.emd', value: source });
    const page = String(proc.stringify(proc.runSync(tree, file), file)).replace(/\s+/g, ' ');
    assert.match(page, /<\/p> <aside class="frameable-border"> <p>box<\/p> <\/aside> <p>After\.<\/p>/, `the box and the words after it read on their own — ${page.slice(0, 400)}`);
  }
  console.log("PASS: unclosed-html — cells that hold only words are warned; a refused block's line starts its own paragraph in a container; a strict file read as the browser reads it is recovered");

  // A tree is recovered once, by the reader that read it: handed to a second reader (readMaster, then
  // loadAndAssembleMaster, in the browser), it is left as it is.
  {
    const source = 'Text <!-- a <note | x\n- y>\n\nAfter.\n';
    const proc = buildEnscribePipeline({});
    const tree = proc.parse(source);
    proc.data('enscribeRecoverText')(tree, source);
    const once = JSON.stringify(tree);
    proc.data('enscribeRecoverText')(tree, source);
    assert.equal(JSON.stringify(tree), once, 'a second recovery of the same tree changes nothing');
  }
  console.log('PASS: unclosed-html — a tree recovered once is left as it is by a second reader');

  // A fence left open (#1097): code to the end of its container, as CommonMark reads it, with one warning at its fence.
  {
    const FENCE_WORDS = 'opens a code block with no closing fence: the rest of its container is code';
    const top = render('Before.\n\n```js\ncode\n\nAfter.\n');
    assert.deepEqual(top.warnings, [`3:1 \`\`\` — ${FENCE_WORDS}`], 'a fence left open at the top: one warning, at its fence');
    assert.match(top.body, /<pre><code[^>]*>code\s+After\.\s*<\/code><\/pre>/, `the rest is code, as before — ${top.body}`);
    assert.deepEqual(render('- a\n  ~~~\n  x\n- b\n').warnings, [`2:3 ~~~ — ${FENCE_WORDS}`], 'in a list item: one warning, at its fence');
    for (const [what, source] of Object.entries({
      'a closed fence': '```js\ncode\n```\n\nAfter.\n',
      'a longer closing fence': '```\ncode\n`````\n',
      'a tilde fence, closed': '~~~\ncode\n~~~\n',
      'indented code': 'Words.\n\n    code\n',
    })) assert.deepEqual(render(source).warnings, [], `${what}: no warning`);
  }
  console.log('PASS: unclosed-html — a fence left open is code to the end of its container, with one warning at its fence (#1097)');

  assert.ok(rules.includes('html-left-open') && !rules.includes('tag-error'), `the warnings are said by their own rule, not as a tag error: ${[...new Set(rules)]}`);
  console.log("PASS: unclosed-html — the opener is words for every step: a heading's address keeps them; its warning has its own rule");
}
