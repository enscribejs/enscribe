// The hover preview shows its target as it stands when the preview is shown (interpreter.md §10.2). A diagram
// is drawn after the page's scripts have started — Mermaid at the page's load event, abc once its library has
// come — so a copy taken at the start would show the diagram's source text (#717, its review).

import assert from 'node:assert';
import { JSDOM } from 'jsdom';
import { getHoverPreviewJs } from '../src/interpreter/assets/hover-preview-assets.js';

// The script as a page gets it: read through its getter, which fills in the exhibits' label elements (frameable.js
// EXHIBIT_LABELS), so a preview leaves the label out.
const SCRIPT = getHoverPreviewJs();

const PAGE = `<!DOCTYPE html><body>
<p>See <a class="xref" href="#fig:tune">Figure 1</a>, a note<sup id="noteref-1" data-note-id="note-1">1</sup> and <cite class="cite" data-keys="k1">[1]</cite>.</p>
<figure id="fig:tune"><pre class="abc">X:1</pre><figcaption><figure-label>Figure 1. </figure-label>A tune.</figcaption></figure>
<ol><li id="note-1"><p><sup>1</sup> <span>First words.</span> <a class="note-backref">back</a></p></li></ol>
<div class="csl-bib-body"><div id="ref-k1" data-csl-entry-id="k1" class="csl-entry">Doe, A Title.</div></div>
</body>`;

export function run() {
  const { window } = new JSDOM(PAGE, { runScripts: 'outside-only' });
  const tips = new Map();   // the stand-in for Tippy: element → what the script asked for
  window.tippy = (el, options) => { tips.set(el, options); };
  window.eval(SCRIPT);
  const { document } = window;
  if (tips.size === 0) document.dispatchEvent(new window.Event('DOMContentLoaded'));
  assert.equal(tips.size, 3, 'the reference, the note and the citation each get a preview');

  // What a reader sees: Tippy calls onShow, then shows the content it was last given.
  const shown = (selector) => {
    const options = tips.get(document.querySelector(selector));
    let content = options.content;
    options.onShow?.({ setContent: (next) => { content = next; } });
    return content;
  };
  assert.ok(shown('a.xref').includes('X:1'), 'before the diagram is drawn, the preview shows its source, as the page does');

  // The libraries come and draw; the note changes too.
  document.querySelector('#fig\\:tune pre').innerHTML = '<svg></svg>';
  document.querySelector('#note-1 span').innerHTML = '<svg></svg>';
  document.querySelector('#ref-k1').innerHTML = '<i>Changed.</i>';
  assert.ok(shown('a.xref').includes('<svg'), '#717: the preview of a reference to a diagram shows the drawing, not the source text it stood as when the page started');
  assert.ok(!shown('a.xref').includes('figure-label'), 'and it still leaves the figure\'s number out');
  assert.ok(shown('sup[data-note-id]').includes('<svg'), '#717: the preview of a note that holds a diagram shows the drawing');
  assert.ok(!shown('sup[data-note-id]').includes('note-backref') && !shown('sup[data-note-id]').includes('<sup>'), 'and it still leaves out the number and the way back, which stand in the note\'s paragraph (#816)');
  assert.ok(shown('cite.cite').includes('Changed.'), 'a citation\'s preview is read by the same rule');

  // A citation shows the entry it names (`data-refs`, reply 29-109, Q2), not the first entry of its work on the page.
  {
    const { window: w } = new JSDOM(`<!DOCTYPE html><body><p><cite class="cite" data-keys="k1" data-refs="ref-k1-2">[1]</cite></p>
<div class="csl-bib-body"><div id="ref-k1" data-csl-entry-id="k1" class="csl-entry">First copy.</div></div>
<div class="csl-bib-body"><div id="ref-k1-2" data-csl-entry-id="k1" class="csl-entry">Second copy.</div></div></body>`, { runScripts: 'outside-only' });
    const seen = new Map();
    w.tippy = (el, options) => { seen.set(el, options); };
    w.eval(SCRIPT);
    if (seen.size === 0) w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
    const options = seen.get(w.document.querySelector('cite.cite'));
    let content = options.content;
    options.onShow?.({ setContent: (next) => { content = next; } });
    assert.ok(content.includes('Second copy.') && !content.includes('First copy.'), `the citation shows the entry it names: ${content}`);
  }
  // A target that is not on the page, or `-`, or an element of that id that is not the work's entry: the work's first
  // entry on the page, by its key (review of reference-lists-links).
  for (const refs of ['ref-k1-9', '-', 'own-box']) {
    const { window: w } = new JSDOM(`<!DOCTYPE html><body><p><cite class="cite" data-keys="k1" data-refs="${refs}">[1]</cite></p>
<div id="own-box">An author's box.</div>
<div class="csl-bib-body"><div id="ref-k1" data-csl-entry-id="k1" class="csl-entry">First copy.</div></div></body>`, { runScripts: 'outside-only' });
    const seen = new Map();
    w.tippy = (el, options) => { seen.set(el, options); };
    w.eval(SCRIPT);
    if (seen.size === 0) w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
    const options = seen.get(w.document.querySelector('cite.cite'));
    let content = options.content;
    options.onShow?.({ setContent: (next) => { content = next; } });
    assert.ok(content.includes('First copy.') && !content.includes('An author'), `${refs}: the work's first entry on the page: ${content}`);
  }
  console.log('PASS: hover-preview — a preview shows its target as it stands when the preview is shown');
}
