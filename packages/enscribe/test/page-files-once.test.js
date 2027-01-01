// A chapter's page carries the files its words need, as the book built as one page does (design-page-from-its-own-tree-1.md,
// step 2; #1126, #1127): the compile of the chapter names each file it puts on its page, and every page that shows the
// chapter carries the ones its words need, and chooses none of them itself. So on a book built as one page per chapter,
// built, live and on a website:
// - a theme given to the build (the CLI's `--theme`) reaches every page, the cover too (#1127);
// - a strict book's marks are drawn on every page (the style of strict mode's marks);
// - a chapter that holds a note shows its preview (the preview's style and scripts), and one that holds none brings none;
// - a chapter that holds a diagram draws it (what starts the drawing program), and one that holds none brings none.
// Each file stands once on a page. The fonts and the math styles every page shares are still the frame's links, as they
// were (the note's section 7: a later step writes them once beside the pages).
//
// Every input below was written for this test.
import assert from 'node:assert/strict';
import { VFile } from 'vfile';
import {
  buildEnscribePipeline, publishBookPages, publishBookPageBodies, buildLiveBook, renderLiveChapterView, renderLiveCoverView,
  TIPPY_CDN_JS_URL, DOCUMENT_FONTS_CDN_URL, getThemeCss,
} from '../src/interpreter/index.js';
import { renderLiveNotFoundView } from '../src/master-document/live-book.js';
import { getRegisteredDsls } from '../src/interpreter/dsl/registry.js';
import { pagePart } from '../src/interpreter/assets/page-parts.js';
import { getHoverPreviewCss, getHoverPreviewJs } from '../src/interpreter/assets/hover-preview-assets.js';

const BOOK = `<meta type=book>
<title | A book of mine>
</meta>

<config strict-mode=sigil />

<chapter | Marked>

A word of mine<note | A note of mine.> and *stars* I wrote.

<mermaid #fig:flow |
graph TD
  A --> B
>

<chapter | Plain>

Plain words of mine.
`;

const THEME = getThemeCss('tufte');
const STRICT = pagePart('strict-flag.css');
const SCROLL_SPY = pagePart('scroll-spy.js');   // a frame's script: the book's lists'
const MERMAID = getRegisteredDsls().find((dsl) => dsl.name === 'mermaid').liveAssets.initScript;
const count = (text, part) => text.split(part).length - 1;

/** The book read by a pipeline made with these options, as a build reads it. */
function read(options, book = BOOK) {
  const proc = buildEnscribePipeline(options);
  const file = new VFile({ path: 'book.emd', value: book });   // strict mode reads the run's source again
  return { proc, file, numbered: proc.runSync(proc.parse(book), file) };
}

// A book whose notes stand in the margin, built with the contents list on: the compile of a chapter puts the margin's
// style and the lists' scripts on its stand-in page too, and they are the frame's, which brings them once.
const MARGIN_BOOK = `<meta type=book>
<title | A book of margins>
</meta>

<config note-position=margin />

<chapter | Margins>

A word<note | A note in the margin.> of mine.

<section | A section>

More words.

<chapter | After>

Words after.
`;

export async function run() {
  // Built as pages, with the CLI's options: everything inside the page, diagrams drawn by the library inside it, and a
  // theme given to the build.
  {
    const { proc, file, numbered } = read({ embedResources: true, dslMode: 'live-inline', settings: { theme: 'tufte' } });
    const pages = publishBookPages({ numbered, file, proc, defaultCss: '' });
    const pageOf = (words) => [...pages.entries()].find(([name, html]) => name !== 'index.html' && html.includes(words));
    const [markedName, marked] = pageOf('A word of mine');
    const [plainName, plain] = pageOf('Plain words of mine.');
    const cover = pages.get('index.html');
    for (const [name, html] of [[markedName, marked], [plainName, plain], ['index.html', cover]]) {
      assert.equal(count(html, THEME), 1, `${name}: the theme given to the build reaches the page, once (#1127)`);
      assert.ok(!html.includes('@font-face'), `${name}: the fonts every page shares stay the frame's links, not inside the page`);
    }
    for (const [name, html] of [[markedName, marked], [plainName, plain]]) {
      assert.equal(count(html, STRICT), 1, `${name}: the style of strict mode's marks stands once on the page`);
    }
    assert.ok(marked.includes('<md-flag'), `${markedName}: the chapter's stars are marked`);
    assert.equal(count(marked, getHoverPreviewCss()), 1, `${markedName}: the chapter holds a note, and its page brings the preview, once`);
    assert.ok(marked.indexOf(SCROLL_SPY) < marked.indexOf(getHoverPreviewJs()), `${markedName}: the frame's scripts stand before the page's own, which wait for none of them`);
    assert.equal(count(marked, MERMAID), 1, `${markedName}: the chapter holds a diagram, and its page starts its drawing once (#1126)`);
    assert.ok(!plain.includes(getHoverPreviewCss()), `${plainName}: the chapter holds no note, and its page brings no preview`);
    assert.ok(!plain.includes(MERMAID), `${plainName}: the chapter holds no diagram, and its page brings no drawing`);
  }

  // Live, with the browser's options: the preview's library and the drawing program from the web.
  {
    const { proc, file, numbered } = read({ hoverPreviewMode: 'link', dslMode: 'live-link', settings: { theme: 'tufte' } });
    const book = buildLiveBook({ numbered, file });
    const views = book.parts.map((part, i) => renderLiveChapterView(book, i, { proc, file }));
    const marked = views.find((view) => view.includes('A word of mine'));
    const plain = views.find((view) => view.includes('Plain words of mine.'));
    const cover = renderLiveCoverView(book, { proc, file });
    for (const [name, view] of [['the marked chapter', marked], ['the plain chapter', plain], ['the cover', cover]]) {
      assert.equal(count(view, THEME), 1, `live, ${name}: the view brings the theme given to the build, once`);
    }
    assert.equal(count(marked, STRICT), 1, "live, the marked chapter: the view brings the style of strict mode's marks, once");
    assert.equal(count(marked, TIPPY_CDN_JS_URL), 1, 'live, the marked chapter: the view brings the preview, once');
    assert.equal(count(marked, MERMAID), 1, 'live, the marked chapter: the view starts its drawing once');
    assert.ok(marked.indexOf(SCROLL_SPY) < marked.indexOf(TIPPY_CDN_JS_URL), "live, the marked chapter: the frame's scripts stand before the view's own, which wait for the web");
    assert.ok(!plain.includes(TIPPY_CDN_JS_URL), 'live, the plain chapter: the view brings no preview');
    assert.ok(!plain.includes(MERMAID), 'live, the plain chapter: the view brings no drawing');
    // An address the book does not hold: the router's view has the book's look, as every view has.
    assert.equal(count(renderLiveNotFoundView({ proc, file }, '<p>Not here.</p>'), THEME), 1, "live, an address the book does not hold: the view has the book's theme");
  }

  // The frame's files are the frame's: a margin book with its contents list on carries the margin's style and the lists'
  // scripts once on each page, built, and its live view brings the lists' scripts once (the margin's style is in the
  // live page's head: injectBookNavStyles).
  {
    const { proc, file, numbered } = read({ toc: true }, MARGIN_BOOK);
    const pages = publishBookPages({ numbered, file, proc, defaultCss: '' });
    for (const [name, html] of pages) {
      assert.equal(count(html, pagePart('margin.css')), 1, `${name}: the margin's style stands once on the page`);
      assert.equal(count(html, SCROLL_SPY), 1, `${name}: the lists' script stands once on the page`);
      assert.equal(count(html, pagePart('on-this-page.js')), 1, `${name}: the on-this-page list's script stands once on the page`);
    }
    const book = buildLiveBook({ numbered, file });
    for (const [i, part] of book.parts.entries()) {
      const view = renderLiveChapterView(book, i, { proc, file });
      assert.equal(count(view, SCROLL_SPY), 1, `live, ${part.stem}: the lists' script stands once in the view`);
      assert.equal(count(view, pagePart('margin.css')), 0, `live, ${part.stem}: the margin's style is the page's head's, not the view's`);
    }
  }

  // On a website, whose head links the fonts and the math styles, and whose shell starts the diagrams (#298).
  {
    const { proc, file, numbered } = read({});   // a website's book is compiled with the library's defaults
    const bodies = publishBookPageBodies({ numbered, file, proc });
    const bodyOf = (words) => [...bodies.values()].find((entry) => entry.body?.includes(words))?.body;
    const marked = bodyOf('A word of mine');
    const plain = bodyOf('Plain words of mine.');
    for (const [name, body] of [['the marked chapter', marked], ['the plain chapter', plain]]) {
      assert.equal(count(body, STRICT), 1, `website, ${name}: the page brings the style of strict mode's marks, once`);
      assert.ok(!body.includes(DOCUMENT_FONTS_CDN_URL), `website, ${name}: the page leaves the fonts to the site's head`);
    }
    assert.equal(count(marked, getHoverPreviewCss()), 1, 'website, the marked chapter: the page brings the preview, once');
    assert.ok(!plain.includes(getHoverPreviewCss()), 'website, the plain chapter: the page brings no preview');
  }
  console.log("PASS: #1126 #1127 — a chapter's page carries the files its words need, built, live and on a website: the theme given to the build, strict mode's style, the preview where it holds a note, the drawing where it holds a diagram; each once, the shared fonts left to the frame");
}
