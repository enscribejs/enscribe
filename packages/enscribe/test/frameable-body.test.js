// #653 — what a frameable holds beside its caption is its body, placed before the caption.
//
// notes/specs/frameable.md, "What a frameable holds beside its caption": every frameable places what
// it holds beside its caption and title before the caption (a figure's picture first), whichever form
// gave the caption — `caption=` or a `<caption>` child — and no member drops what it holds. A figure
// with no caption given apart keeps the figure-as-pipe-caption form: what it holds is its caption.
//
// Every input was written for #653. Each check is recorded and the file fails at the end, so a run
// shows every check that does not hold.

import { buildEnscribePipeline } from '../src/interpreter/index.js';

const render = (src) => String(buildEnscribePipeline({ embedResources: false }).processSync(src));
// The article's body, with the whitespace between tags taken out.
const body = (src) => {
  const html = render(src);
  const m = html.match(/<article-body>([\s\S]*?)<\/article-body>/);
  return (m ? m[1] : html).replace(/>\s+</g, '><').trim();
};

const failures = [];
let passed = 0;
function check(label, fn) {
  try {
    fn();
    passed++;
  } catch (e) {
    failures.push(`${label}\n    ${e.message}`);
  }
}
function equal(got, want, what) {
  if (got !== want) throw new Error(`${what}\n      got:  ${got}\n      want: ${want}`);
}

// A caption of one paragraph stands on its label's line (frameable.md, "Rendering and the build"; reply 55).
const CAPTION = (n, words) => `<figcaption><figure-label>Figure ${n}.</figure-label> ${words}</figcaption>`;

// ─── A caption given apart: what the figure holds is its body, before the caption ─────────────

check('caption= with words beside it: the words, then the caption', () => {
  equal(body('<fig #fig:a caption="Cap words" | Body words.>\n'),
    `<figure id="fig:a"><p>Body words.</p>${CAPTION(1, 'Cap words')}</figure>`, 'the figure');
});
check('caption= with a picture and words: the picture, the words, then the caption', () => {
  equal(body('<fig #fig:b src=e.png caption="Cap two" | Body two.>\n'),
    `<figure id="fig:b"><img src="e.png" alt="Cap two"><p>Body two.</p>${CAPTION(1, 'Cap two')}</figure>`, 'the figure');
});
check('a <caption> child with words beside it: the words, then the caption', () => {
  equal(body('<fig #fig:c |\nBody three.\n<caption | Cap three>\n>\n'),
    `<figure id="fig:c"><p>Body three.</p>${CAPTION(1, 'Cap three')}</figure>`, 'the figure');
});
check('title=, caption= and words: the title, the words, then the caption', () => {
  equal(body('<fig #fig:d title="Head" caption="Cap four" | Body four.>\n'),
    `<figure id="fig:d"><p class="title">Head</p><p>Body four.</p>${CAPTION(1, 'Cap four')}</figure>`, 'the figure');
});
check('caption= beside a list: the list is the body', () => {
  equal(body('<fig #fig:e caption="Cap five" |\n- one\n- two\n>\n'),
    `<figure id="fig:e"><ul><li>one</li><li>two</li></ul>${CAPTION(1, 'Cap five')}</figure>`, 'the figure');
});

// ─── No caption given apart: what the figure holds is its caption (unchanged, pinned) ─────────

check('a picture and words with no caption given: the words are the caption, as on main', () => {
  equal(body('<fig #fig:f src=e.png | Words.>\n'),
    `<figure id="fig:f"><img src="e.png" alt="Words.">${CAPTION(1, 'Words.')}</figure>`, 'the figure');
});
check('words with no caption given and no picture: the words are the caption, as on main', () => {
  equal(body('<fig #fig:g | Only caption words.>\n'),
    `<figure id="fig:g">${CAPTION(1, 'Only caption words.')}</figure>`, 'the figure');
});

// ─── Every frameable places it the same way ────────────────────────────────────────────────────

check('a frame and a box place the same input the same way', () => {
  equal(body('<frame #frm caption="Frame cap" | Frame body.>\n'),
    `<figure id="frm" class="frameable-border"><p>Frame body.</p>${CAPTION(1, 'Frame cap')}</figure>`, 'the frame');
  equal(body('<aside #asd caption="Aside cap" | Aside body.>\n'),
    '<aside id="asd" class="frameable-border"><p>Aside body.</p><p class="caption"><box-label>Box 1.</box-label> Aside cap</p></aside>', 'the box (labelled, so numbered: the one rule, #836)');
});

// ─── A title is a paragraph at the top; the caption is the figure's one <figcaption> (#992) ──────
// HTML allows a figure one <figcaption>. The title is written as an aside's is, <p class="title">, in
// every exhibit a <figure> wraps (frameable.md, "Rendering and the build"; option B, reply 47).

const figcaptions = (html) => (html.match(/<figcaption[\s>]/g) ?? []).length;
const TITLED = [
  ['a figure', '<fig #fig:t src=t.png title="Its title" caption="Its caption" />\n', 'Figure 1.'],
  ['a frame', '<frame #fig:t title="Its title" caption="Its caption" | Frame words.>\n', 'Figure 1.'],
  ['a drawing', '<svg #fig:t viewBox="0 0 10 10" title="Its title" caption="Its caption">\n<circle cx="5" cy="5" r="4"></circle>\n</svg>\n', 'Figure 1.'],
  ['a diagram', '<diagram mermaid #fig:t title="Its title" caption="Its caption" |\ngraph LR\n  A --- B\n>\n', 'Figure 1.'],
  ['a minipage', '<minipage #mp:t title="Its title" caption="Its caption" |\nMinipage words.\n>\n', 'Minipage 1.'],
];
for (const [what, source, label] of TITLED) {
  check(`${what} with a title and a caption: the title is <p class="title"> first, the caption the one <figcaption> last`, () => {
    const html = body(source);
    const figure = (/<figure[^>]*>[\s\S]*<\/figure>/.exec(html) ?? [html])[0];
    equal(String(figcaptions(figure)), '1', `the <figcaption>s in ${figure}`);
    equal(/^<figure[^>]*><p class="title">Its title<\/p>/.test(figure), true, `the title first in ${figure}`);
    equal(/<figcaption><[a-z]+-label>([^<]+)<\/[a-z]+-label> Its caption<\/figcaption><\/figure>$/.exec(figure)?.[1], label, `the label and the caption last in ${figure}`);
  });
}
check('a figure with a title and no number or caption has no <figcaption>', () => {
  const html = body('<fig src=t.png title="Only a title" -numbered />\n');
  equal(html, '<figure><p class="title">Only a title</p><img src="t.png" alt=""></figure>', 'the figure');
});
// A table's title is a paragraph too, the first part of its one <caption> (#1004): a <table> cannot hold a <p>.
const captions = (html) => (html.match(/<caption[\s>]/g) ?? []).length;
const TABLES = [
  ['a table written as csv', '<csv #tbl:t title="Its title" caption="Its caption" |\na,b\n1,2\n>\n'],
  ['a Markdown table', '<table md #tbl:t title="Its title" caption="Its caption" |\n| a | b |\n|---|---|\n| 1 | 2 |\n>\n'],
];
for (const [what, source] of TABLES) {
  check(`${what} with a title and a caption: one <caption>, the title a <p class="title"> first in it, the caption a <div>`, () => {
    const html = body(source);
    const table = (/<table[^>]*>[\s\S]*<\/table>/.exec(html) ?? [html])[0];
    equal(String(captions(table)), '1', `the <caption>s in ${table}`);
    // The title and the caption are each an element of their own, carrying its link (#1004): a <p class="title">, then a <div>.
    equal(/^<table[^>]*><caption><p class="title">Its title<\/p><div><table-label>Table 1\.<\/table-label> Its caption<\/div><\/caption>/.test(table), true, `the title, the label and the caption in the one <caption>: ${table.slice(0, 220)}`);
  });
}
check('a table with a title and no number or caption: its <caption> holds the title alone', () => {
  const html = body('<csv title="Only a title" -numbered |\na,b\n1,2\n>\n');
  equal(/^<table><caption><p class="title">Only a title<\/p><\/caption><thead>/.test(html), true, `the table: ${html.slice(0, 200)}`);
});
check('a numbered figure with a title and no caption: the label alone is the <figcaption>', () => {
  const html = body('<fig #fig:n src=t.png title="Title and number" />\n');
  equal(html, `<figure id="fig:n"><p class="title">Title and number</p><img src="t.png" alt=""><figcaption><figure-label>Figure 1.</figure-label></figcaption></figure>`, 'the figure');
});

if (failures.length) {
  console.error(`FAIL: ${failures.length} of ${passed + failures.length} frameable-body (#653) checks do not hold:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`PASS: frameable-body (#653) — ${passed} checks: what a frameable holds beside its caption is its body, before the caption; a figure with no caption given apart keeps its words as its caption; a figure's title is a paragraph and its caption its one <figcaption> (#992)`);
