// Tags pair in order over lines (#895, #482 question 7; shorthand-syntax.md, "A long form whose closer starts a later
// line", "Nested same-name tags"; Ariel, 2026-12-24): a long form over lines is a container of lines, read in the one
// reading, and a closing line ends the innermost open long form of its name. Inside code nothing is a tag (#984). A box
// opened in a quotation or a list item ends with it (#1114), and a line with no `>` is Markdown's lazy line. Written for
// the branch nested-same-tag (session 41) and kept, with three checks changed to the rulings of reply 84 and 87: a
// fence left open in a box, and the two lazy closing lines. Every input here was written for this test.

import assert from 'node:assert/strict';
import { fromHtml } from 'hast-util-from-html';
import { buildEnscribePipeline } from '../src/interpreter/index.js';

const renderFile = (src) => buildEnscribePipeline({ embedResources: false }).processSync(src);

/** The page's tree and the run's messages for a source. */
function read(src) {
  const file = renderFile(src);
  return { tree: fromHtml(String(file), { fragment: true }), html: String(file), messages: file.messages };
}

/** Every element of a tree, each with its ancestors. */
function elements(tree) {
  const found = [];
  (function walk(node, ancestors) {
    if (node.type === 'element') found.push({ node, ancestors });
    for (const child of node.children ?? []) walk(child, node.type === 'element' ? [...ancestors, node] : ancestors);
  })(tree, []);
  return found;
}

const textOf = (node) => (node.type === 'text' ? node.value : (node.children ?? []).map(textOf).join(''));
// A box's ids are scoped to the box around it (`mp-outer-mp:inner`), so an id is found by its own last part.
const byId = (tree, id) => elements(tree).find(({ node }) => node.properties?.id === id || String(node.properties?.id).endsWith(`-${id}`));
const withTag = (tree, tagName) => elements(tree).filter(({ node }) => node.tagName === tagName);

/** The element with this id, which must be there. */
function box(tree, id) {
  const entry = byId(tree, id);
  assert.ok(entry, `there is an element with the id ${id}`);
  return entry;
}

/** `inner` stands inside the element with the id `outerId`. */
const isInside = (entry, outer) => entry.ancestors.includes(outer.node);

/** No tag is flagged, no closing tag is shown as text, and the run says nothing of raw HTML. */
function clean(read, label) {
  assert.ok(!/<tag-error>/.test(read.html), `${label}: no tag is flagged`);
  assert.ok(!/&#x3C;\/|&lt;\//.test(read.html.replace(/<pre[\s\S]*?<\/pre>|<code[\s\S]*?<\/code>/g, '')), `${label}: no closing tag is shown as text outside code`);
  const raw = read.messages.filter((m) => /raw HTML/.test(String(m.reason)));
  assert.deepEqual(raw.map(String), [], `${label}: the run says nothing of raw HTML`);
}

/** The paragraph or code that holds these words. */
function holding(tree, words) {
  const entry = elements(tree).filter(({ node }) => ['p', 'pre', 'li', 'dd', 'dt'].includes(node.tagName) && textOf(node).includes(words)).pop();
  assert.ok(entry, `some paragraph holds "${words}"`);
  return entry;
}

export function run() {
  const failures = [];
  let passed = 0;
  /** Each check is recorded and the suite fails at the end, so a run shows every check that does not hold. */
  function check(label, fn) {
    try {
      fn();
      passed++;
      console.log(`PASS: reader-states-pairs — ${label}`);
    } catch (error) {
      failures.push(`${label}\n    ${error.message.split('\n')[0]}`);
    }
  }
  // ── Two levels deep: the issue's own case ──
  check('a box written over lines holds a box written the same way', () => {
    const r = read('<minipage #mp:outer>\n<minipage #mp:inner>\nThe inner words.\n</minipage>\nThe outer words.\n</minipage>\n\nAfter both boxes.\n');
    clean(r, 'two deep');
    const outer = box(r.tree, 'mp:outer');
    const inner = box(r.tree, 'mp:inner');
    assert.ok(isInside(inner, outer), 'the inner box stands in the outer box');
    assert.ok(isInside(holding(r.tree, 'The inner words.'), inner), 'the inner words are in the inner box');
    const outerWords = holding(r.tree, 'The outer words.');
    assert.ok(isInside(outerWords, outer) && !isInside(outerWords, inner), 'the outer words are in the outer box, after the inner one');
    assert.ok(!isInside(holding(r.tree, 'After both boxes.'), outer), 'the words after both boxes are outside them');
  });

  // ── Three levels deep ──
  check('three boxes, one inside the other', () => {
    const r = read('<minipage #mp:a>\n<minipage #mp:b>\n<minipage #mp:c>\nWords of c.\n</minipage>\nWords of b.\n</minipage>\nWords of a.\n</minipage>\n\nAfter.\n');
    clean(r, 'three deep');
    const [a, b, c] = ['mp:a', 'mp:b', 'mp:c'].map((id) => box(r.tree, id));
    assert.ok(isInside(b, a) && isInside(c, b), 'c stands in b, and b in a');
    assert.ok(isInside(holding(r.tree, 'Words of c.'), c), 'c holds its words');
    const wordsOfB = holding(r.tree, 'Words of b.');
    assert.ok(isInside(wordsOfB, b) && !isInside(wordsOfB, c), 'b holds its words, after c');
    const wordsOfA = holding(r.tree, 'Words of a.');
    assert.ok(isInside(wordsOfA, a) && !isInside(wordsOfA, b), 'a holds its words, after b');
    assert.ok(!isInside(holding(r.tree, 'After.'), a), 'the words after the boxes are outside them');
  });

  // ── A box inside a box inside a list ──
  check('a box inside a box inside a list item', () => {
    const r = read('- First item.\n- <minipage #mp:outer>\n  <minipage #mp:inner>\n  Inner.\n  </minipage>\n  Outer.\n  </minipage>\n- Last item.\n');
    clean(r, 'in a list item');
    const outer = box(r.tree, 'mp:outer');
    const inner = box(r.tree, 'mp:inner');
    assert.ok(outer.ancestors.some((node) => node.tagName === 'li'), 'the outer box stands in a list item');
    assert.ok(isInside(inner, outer), 'the inner box stands in the outer box');
    assert.ok(!isInside(holding(r.tree, 'Last item.'), outer), 'the last item is outside the boxes');
  });
  // A list in a box, whose item begins with a box: its opening follows the item's mark.
  check('in a box, a list item that begins with a box', () => {
    const r = read('<minipage #mp:outer>\n- <minipage #mp:inner>\n  Inner.\n  </minipage>\n- Second.\n\nOuter.\n</minipage>\n\nAfter.\n');
    clean(r, 'a list item begins with a box');
    const outer = box(r.tree, 'mp:outer');
    const inner = box(r.tree, 'mp:inner');
    assert.ok(isInside(inner, outer) && inner.ancestors.some((node) => node.tagName === 'li'), 'the inner box stands in a list item in the outer box');
    assert.ok(isInside(holding(r.tree, 'Outer.'), outer), 'the outer box holds its words after the list');
    assert.ok(!isInside(holding(r.tree, 'After.'), outer), 'the words after the boxes are outside them');
  });

  // ── The one-tag form inside the long form, and the reverse ──
  check('the one-tag form inside the long form does not count', () => {
    const r = read('<minipage #mp:outer>\n<minipage #mp:inner | Inner.>\nOuter.\n</minipage>\n\nAfter.\n');
    clean(r, 'one-tag form inside');
    const outer = box(r.tree, 'mp:outer');
    assert.ok(isInside(box(r.tree, 'mp:inner'), outer), 'the inner box, in its one-tag form, stands in the outer box');
    assert.ok(isInside(holding(r.tree, 'Outer.'), outer), 'the outer box holds its words');
    assert.ok(!isInside(holding(r.tree, 'After.'), outer), 'the words after the boxes are outside them');
  });
  check('the long form inside the one-tag form', () => {
    const r = read('<minipage #mp:outer |\n<minipage #mp:inner>\nInner.\n</minipage>\nOuter.>\n\nAfter.\n');
    clean(r, 'long form inside the one-tag form');
    const outer = box(r.tree, 'mp:outer');
    const inner = box(r.tree, 'mp:inner');
    assert.ok(isInside(inner, outer), 'the inner box, in its long form, stands in the outer one-tag box');
    assert.ok(isInside(holding(r.tree, 'Inner.'), inner), 'the inner box holds its words');
    assert.ok(!isInside(holding(r.tree, 'After.'), outer), 'the words after the boxes are outside them');
  });

  // ── An inner box that is never closed: what the author is told, and where ──
  check('an inner box never closed: the closing tag is the inner box\'s, and the page flags the outer one where it opens', () => {
    const r = read('<minipage #mp:outer>\n<minipage #mp:inner>\nInner.\nOuter.\n</minipage>\n\nAfter.\n');
    assert.ok(/<tag-error>[^<]*minipage — long-form tag has no closing tag/.test(r.html), 'the outer box is flagged: it has no closing tag');
    const inner = box(r.tree, 'mp:inner');
    assert.ok(isInside(holding(r.tree, 'Inner.'), inner) && isInside(holding(r.tree, 'Outer.'), inner), 'the closing tag closes the inner box, which holds the words before it');
    assert.ok(!isInside(holding(r.tree, 'After.'), inner), 'the words after the closing tag follow the box');
    // The flag stands where the outer box opens, before the inner box. The run prints no warning for it, as for any
    // long form left open: that is #512, in the list of #958.
    const flagAt = r.html.indexOf('<tag-error>');
    assert.ok(flagAt >= 0 && flagAt < r.html.indexOf('mp:inner'), 'the flag stands where the outer box opens, before the inner box');
  });

  // ── Code that shows a tag's opening as text: the reading makes no opening of it ──
  const codeCases = [
    ['a fenced code block shows the opening', '```enscribe\n<minipage>\n```\n'],
    ['a code tag shows the opening', '<code language=html>\n<minipage>\n</code>\n'],
    ['a code sign shows the opening', '<``` html |\n<minipage>\n```>\n'],
    // Code begun at the start of a block holds a line that begins with the box's closing tag, in every spelling (#984).
    ['a fenced code block shows the closing tag', '```\n</minipage>\n```\n'],
    ['a code tag shows the closing tag', '<code>\n</minipage>\n</code>\n'],
    ['a code sign shows the closing tag', '<```\n</minipage>\n```>\n'],
    ['a code tag with a bar shows the closing tag', '<code |\n</minipage>\n>\n'],
  ];
  for (const [label, code] of codeCases) {
    check(label, () => {
      const r = read(`<minipage #mp:outer>\n${code}\nOuter.\n</minipage>\n\nAfter.\n`);
      clean(r, label);
      const outer = box(r.tree, 'mp:outer');
      const shown = withTag(r.tree, 'code');
      assert.equal(shown.length, 1, `${label}: one code`);
      assert.ok(isInside(shown[0], outer) && /<\/?minipage>/.test(textOf(shown[0].node)), `${label}: the code stands in the box and shows the tag as text`);
      assert.ok(isInside(holding(r.tree, 'Outer.'), outer), `${label}: the box holds its words after the code`);
      assert.ok(!isInside(holding(r.tree, 'After.'), outer), `${label}: the words after the box are outside it`);
    });
  }
  // A tag whose words are code counts nothing inside itself.
  check('a code tag counts nothing inside its code', () => {
    const r = read('<code language=html>\n<code>\n</code>\n\nAfter.\n');
    const code = withTag(r.tree, 'code');
    assert.equal(code.length, 1, 'one code');
    assert.equal(textOf(code[0].node).trim(), '<code>', 'the first closing tag at the start of a line closes the code');
    assert.ok(!isInside(holding(r.tree, 'After.'), code[0]), 'the words after it are not code');
  });

  // ── A quotation keeps its own opening and closing tags ──
  check('a box in a quotation in a box', () => {
    const r = read('<minipage #mp:outer>\n> <minipage #mp:inner>\n> Quoted.\n> </minipage>\n\nOuter.\n</minipage>\n\nAfter.\n');
    clean(r, 'in a quotation');
    const outer = box(r.tree, 'mp:outer');
    const inner = box(r.tree, 'mp:inner');
    assert.ok(isInside(inner, outer) && inner.ancestors.some((node) => node.tagName === 'blockquote'), 'the inner box stands in a quotation in the outer box');
    assert.ok(isInside(holding(r.tree, 'Outer.'), outer), 'the outer box holds its words');
  });

  // ── An opening closed on its own line, and one whose settings run over lines ──
  check('an opening closed on its own line does not count', () => {
    const r = read('<minipage #mp:outer>\n<minipage #mp:inner>Inner.</minipage>\nOuter.\n</minipage>\n\nAfter.\n');
    clean(r, 'closed on its line');
    const outer = box(r.tree, 'mp:outer');
    assert.ok(isInside(box(r.tree, 'mp:inner'), outer), 'the inner box, closed on its line, stands in the outer box');
    assert.ok(!isInside(holding(r.tree, 'After.'), outer), 'the words after the boxes are outside them');
  });
  check('an opening whose settings run over lines counts', () => {
    const r = read('<minipage #mp:outer>\n<minipage #mp:inner\n  -numbered>\nInner.\n</minipage>\nOuter.\n</minipage>\n\nAfter.\n');
    clean(r, 'settings over lines');
    const outer = box(r.tree, 'mp:outer');
    const inner = box(r.tree, 'mp:inner');
    assert.ok(isInside(inner, outer), 'the inner box, its settings over two lines, stands in the outer box');
    const outerWords = holding(r.tree, 'Outer.');
    assert.ok(isInside(outerWords, outer) && !isInside(outerWords, inner), 'the outer words are in the outer box, after the inner one');
  });
  check('a box whose settings run over lines holds a box of its name', () => {
    const r = read('<minipage #mp:outer\n  -numbered>\n<minipage #mp:inner>\nInner.\n</minipage>\nOuter.\n</minipage>\n\nAfter.\n');
    clean(r, 'outer settings over lines');
    const outer = box(r.tree, 'mp:outer');
    const inner = box(r.tree, 'mp:inner');
    assert.ok(isInside(inner, outer), 'the inner box stands in the outer box, whose settings run over two lines');
    const outerWords = holding(r.tree, 'Outer.');
    assert.ok(isInside(outerWords, outer) && !isInside(outerWords, inner), 'the outer words are in the outer box, after the inner one');
    assert.ok(!isInside(holding(r.tree, 'After.'), outer), 'the words after the boxes are outside them');
  });
  check('a box in a quotation whose settings run over lines holds its words', () => {
    const r = read('> <aside #box:quoted\n>   .wide>\n> Quoted words.\n> </aside>\n\nAfter.\n');
    clean(r, 'settings over lines in a quotation');
    const quoted = box(r.tree, 'box:quoted');
    assert.ok(isInside(holding(r.tree, 'Quoted words.'), quoted), 'the box holds its words');
    assert.ok(!isInside(holding(r.tree, 'After.'), quoted), 'the words after it are outside it');
  });

  // ── Every tag: an aside in an aside, a definition list in a definition ──
  check('an aside in an aside', () => {
    const r = read('<aside #box:outer>\n<aside #box:inner>\nInner.\n</aside>\nOuter.\n</aside>\n\nAfter.\n');
    clean(r, 'aside');
    const outer = box(r.tree, 'box:outer');
    const inner = box(r.tree, 'box:inner');
    assert.ok(isInside(inner, outer), 'the inner aside stands in the outer aside');
    const outerWords = holding(r.tree, 'Outer.');
    assert.ok(isInside(outerWords, outer) && !isInside(outerWords, inner), 'the outer words are in the outer aside');
  });
  check('a definition list in a definition', () => {
    const r = read('<dl>\n<dt | Term>\n<dd>\n<dl>\n<dt | Inner term>\n<dd>\nInner definition.\n</dd>\n</dl>\n</dd>\n<dt | Last term>\n<dd>\nLast definition.\n</dd>\n</dl>\n');
    clean(r, 'definition list');
    const lists = withTag(r.tree, 'dl');
    assert.equal(lists.length, 2, 'two definition lists');
    const [outerList, innerList] = lists;
    assert.ok(innerList.ancestors.some((node) => node.tagName === 'dd') && isInside(innerList, outerList), 'the inner list stands in a definition of the outer one');
    const last = holding(r.tree, 'Last definition.');
    assert.ok(isInside(last, outerList) && !isInside(last, innerList), 'the last definition is the outer list\'s');
  });

  // ── What the lines are, as the parser reads them, decides: each of these reads as on main (review of the branch) ──
  /** The box `outerId` holds `inside` and not `outside`, and nothing is flagged. */
  function boxHolds(label, src, outerId, inside, outside) {
    check(label, () => {
      const r = read(src);
      clean(r, label);
      const outer = box(r.tree, outerId);
      for (const words of inside) assert.ok(isInside(holding(r.tree, words), outer), `${label}: the box holds "${words}"`);
      for (const words of outside) assert.ok(!isInside(holding(r.tree, words), outer), `${label}: "${words}" stands after the box`);
    });
  }
  boxHolds('a fence in a list item ends with its item; a fence later in the document is another',
    '<minipage #mp:outer>\n- A fence:\n  ~~~\n  some code\n- The next item.\n</minipage>\n\nWords between.\n\n~~~\nmore code\n~~~\n\nThe end.\n',
    'mp:outer', ['some code', 'The next item.'], ['Words between.', 'more code', 'The end.']);
  // Rule (B), reply 84 overruled by Ariel's rule: inside code nothing is a tag, so the box's closing line is the fence's,
  // the fence runs on to the next fence, and the box, its closing line taken, is flagged as left open.
  check('a fence left open in a box runs on to the next fence, and the box is flagged as left open', () => {
    const r = read('<minipage #mp:outer>\n~~~\nleft open\n</minipage>\n\nWords between.\n\n~~~\nlater code\n~~~\n');
    assert.ok(r.html.includes('??tag: minipage — long-form tag has no closing tag??'), 'the box is flagged where it opens');
    const code = withTag(r.tree, 'code').map(({ node }) => textOf(node)).join('|');
    assert.ok(code.includes('left open') && code.includes('</minipage>') && code.includes('Words between.'), `the fence holds its lines up to the next fence — ${code}`);
    assert.ok(holding(r.tree, 'later code'), 'the words after the next fence are words');
  });
  boxHolds('a comment that holds an opening is a comment',
    '<minipage #mp:outer>\n<!--\n<minipage #mp:old>\nold words\n-->\nKept.\n</minipage>\n\nAfter.\n',
    'mp:outer', ['Kept.'], ['After.']);
  boxHolds('a code tag in its one-tag form over lines that shows an opening is code',
    '<aside #box:outer>\nShown:\n<code language=html |\n<aside #box:shown>\n>\n\nOuter words.\n</aside>\n\nAfter.\n',
    'box:outer', ['Outer words.'], ['After.']);
  boxHolds('a code tag whose settings run over lines holds a fence as its code',
    '<minipage #mp:outer>\n<code language=markdown\n  .shown>\n~~~\nin code\n</code>\n\nOuter.\n</minipage>\n\nBetween.\n\n~~~\nlater\n~~~\n',
    'mp:outer', ['Outer.'], ['Between.', 'later']);
  boxHolds('a fence that begins on a <li> line is code',
    '<aside #box:outer>\n<list>\n<li> ~~~\n<aside>\n~~~\n<li> Two.\n</list>\nOuter.\n</aside>\n\nAfter.\n',
    'box:outer', ['Two.', 'Outer.'], ['After.']);
  // A line that begins with the name and no `>` is an opener whose settings reach the end of their paragraph: it is left
  // open and shown as typed, and its lines are read as the document reads them without it (#1152; replies 104 and 106 to
  // session 41). The box still holds them, and the words after the box stand after it.
  check('a line that begins with the name and no > is an opener left open, shown as typed; the box holds its lines', () => {
    const r = read('<aside #box:outer>\n<aside of the road, a sign\nmore words\n</aside>\n\nAfter.\n');
    assert.ok(/&#x3C;aside of the road, a sign/.test(r.html) && !/tag-error/.test(r.html), `the opener as typed, no flag: ${r.html}`);
    const outer = box(r.tree, 'box:outer');
    assert.ok(isInside(holding(r.tree, 'more words'), outer), 'the box holds its lines');
    assert.ok(!isInside(holding(r.tree, 'After.'), outer), 'the words after it stand after the box');
  });
  boxHolds('indented code in a box that shows an opening is code',
    '<minipage #mp:outer>\nAn example:\n\n    <minipage>\n    words\n\nOuter.\n</minipage>\n\nAfter.\n',
    'mp:outer', ['An example:', 'Outer.'], ['After.']);
  // The closing line with no `>`, or not indented, after a box opened in a quotation or a list item, is Markdown's lazy
  // line, read as Markdown reads it (reply 87: "no exception to Markdown's rule"): micromark begins a block there, in
  // the quotation or the item, as it does for `</div>` on such a line. The closing tag pairs with no opener, so it is
  // shown as typed there, and both boxes are flagged as left open; the words after them are outside both.
  for (const [label, src, holder] of [
    ['a closing line with no > after a box opened in a quotation is a lazy line', '<minipage #mp:outer>\n> <minipage #mp:quoted>\n> Quoted.\n</minipage>\n\nAfter.\n', 'blockquote'],
    ['a closing line not indented after a box opened in a list item is a lazy line', '<minipage #mp:outer>\n- <minipage #mp:item>\n  Item words.\n</minipage>\n\nAfter.\n', 'li'],
  ]) {
    check(label, () => {
      const r = read(src);
      assert.equal((r.html.match(/\?\?tag: minipage — long-form tag has no closing tag\?\?/g) ?? []).length, 2, `${label}: both boxes are flagged`);
      const typed = holding(r.tree, '</minipage>');
      const [container] = withTag(r.tree, holder);
      assert.ok(typed && container && isInside(typed, container), `${label}: the closing tag is shown as typed, in the ${holder}`);
      assert.ok(r.messages.some((m) => m.ruleId === 'no-opening-tag'), `${label}: its warning says it pairs with no opening tag`);
      const after = holding(r.tree, 'After.');
      assert.ok(after && !isInside(after, container), `${label}: the words after it are read, outside the ${holder}`);
    });
  }
  check('a tag that sits in a line of text, over lines, holding a fence, ends at its closing tag, as on main', () => {
    const r = read('First.\n\n<note>\n~~~\nx\n</note>\n\n# A heading\n\nLast.\n');
    assert.ok(elements(r.tree).some(({ node }) => /^h[1-6]$/.test(node.tagName) && textOf(node).includes('A heading')), 'the heading after the note is a heading');
    assert.ok(holding(r.tree, 'Last.'), 'the paragraph after the heading is a paragraph');
  });
  // A paragraph is read after its lines: a tag still open in it is cut by the box's closing line, as by the end of a
  // quotation, and the words after that line are read after the box; none is lost (shorthand-syntax.md, "A container
  // ends first").
  for (const [label, opener] of [['a code tag', '<code |'], ['a bold', '<b |']]) {
    check(`${label} open in a paragraph is cut by the box's closing line, and the words after it are read after the box`, () => {
      const r = read(`<minipage #mp:outer>\nBox.\n\nText ${opener} a\n</minipage>\nb> more.\n\nAfter.\n`);
      const outer = box(r.tree, 'mp:outer');
      assert.ok(r.messages.some((m) => String(m.reason).startsWith(`${opener} — tag has no closing`)), `${label}: flagged as left open`);
      const more = holding(r.tree, 'more.');
      assert.ok(!isInside(more, outer), `${label}: the words after the closing line are on the page, after the box`);
      assert.ok(!isInside(holding(r.tree, 'After.'), outer), `${label}: the words after the box are outside it`);
    });
  }
  check('words after an inner closing tag that open another of the name are counted (#811)', () => {
    const r = read('<aside #box:outer>\n<aside #box:a>\nA.\n</aside><aside #box:b>\nB.\n</aside>\nOuter.\n</aside>\n\nAfter.\n');
    clean(r, '#811');
    const outer = box(r.tree, 'box:outer');
    assert.ok(isInside(box(r.tree, 'box:a'), outer) && isInside(box(r.tree, 'box:b'), outer), 'both inner asides stand in the outer one');
    assert.ok(isInside(holding(r.tree, 'Outer.'), outer), 'the outer aside holds its words');
    assert.ok(!isInside(holding(r.tree, 'After.'), outer), 'the words after it are outside it');
  });

  if (failures.length) {
    throw new Error(`${failures.length} of ${passed + failures.length} reader-states-pairs checks do not hold:\n  ${failures.join('\n  ')}`);
  }
}
