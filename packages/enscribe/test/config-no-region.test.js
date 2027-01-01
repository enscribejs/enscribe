// #578 — a settings block is in no region (interpreter.md §3.3, "Region classification"; DESIGN.md
// "Apparatus-tag positioning"). `<config>` holds options that never render: config discovery reads every
// one into the run's settings, and both sorters set each root-level `<config>` beside the document
// element, where it renders nothing and ends nothing. So a settings block written inside a book chapter
// does not end the chapter — and every reader of the settings still reads them from such a book, because
// they read the run's settings (file.data), never the node: a chapter page, the live book, and the
// editor's settings panel (its read is a run's settings, read through the one reader (readMasterRun in browser.js, then settingAt); its write
// is editConfigKwarg, over the raw parse).
//
// The inputs are written here.

import assert from 'node:assert';
import { VFile } from 'vfile';
import {
  buildEnscribePipeline,
  publishBookPages,
  buildLiveBook,
  renderLiveChapterView,
} from '../src/interpreter/index.js';
import { editConfigKwarg } from '../src/interpreter/lib/config-source-edit.js';
import { ENSCRIBE_CONFIG } from '../src/core/file-data-keys.js';

const squash = (s) => s.replace(/>[ \t\r\n]+</g, '><').replace(/[ \t\r\n]+/g, ' ');
const tags = (nodes) => (nodes ?? []).map((n) => n.tagname ?? n.type);

// A book whose settings block is written inside its first chapter, with text after it.
const MID_BOOK = '<meta type=book>\n<title | Probe Book>\n</meta>\n\n<chapter #ch:otters | Otters>\n\nOtters swim.\n\n'
  + '<config +number-sections />\n\nOtters also dive.\n\n<chapter #ch:voles | Voles>\n\nVoles dig.\n';

export function run() {
  // ── the tree: in no region, at root after the document element ──
  {
    const proc = buildEnscribePipeline({});
    const article = proc.runSync(proc.parse('<meta type=article>\n<title | A>\n</meta>\n\n<config +number-sections />\n\n# Herons\n\nHerons wade.\n'), new VFile());
    assert.deepEqual(tags(article.children), ['article', 'config'], 'an article: <config> beside <article> at root');
    assert.deepEqual(tags(article.children[0].content), ['article-front', 'article-body'], 'an article: no <article-back> for a settings block alone');

    const book = proc.runSync(proc.parse(MID_BOOK), new VFile());
    assert.deepEqual(tags(book.children), ['book', 'config'], 'a book: <config> beside <book> at root');
    assert.deepEqual(tags(book.children[0].content), ['book-front', 'book-body'], 'a book: no <book-back> for a settings block alone');
    const chapters = book.children[0].content[1].content;
    assert.deepEqual(tags(chapters), ['book-part', 'book-part'], 'nothing loose in <book-body>');
    assert.ok(JSON.stringify(chapters[0]).includes('Otters also dive.'), 'the text after the block stays in its chapter');

    const part = proc.runSync(proc.parse('<meta type=book-part>\n<title | Kestrels>\n</meta>\n\n<config +number-sections />\n\nKestrels hover.\n'), new VFile());
    assert.deepEqual(tags(part.children), ['book-part', 'config'], 'a book-part document: <config> beside its <book-part> at root');
    console.log('PASS: #578 — a root-level <config> is in no region: beside the document element, for an article, a book and a book-part document');
  }

  // ── the page writes nothing for it ──
  {
    const proc = buildEnscribePipeline({});
    const html = String(proc.processSync(MID_BOOK));
    assert.ok(!/<config\b/.test(html), 'no <config> element on the page');
    const s = squash(html);
    assert.ok(/<book-part id="ch:otters" book-part-type="chapter">.*Otters swim\..*Otters also dive\..*?<\/book-part>/.test(s), 'the chapter holds the text after the block');
    console.log('PASS: #578 — the page writes nothing for a settings block, and one inside a chapter ends nothing');
  }

  // ── every reader still reads the settings from a book whose <config> is inside a chapter ──
  {
    const proc = buildEnscribePipeline({});
    const file = new VFile({ path: 'mid-book.emd', value: MID_BOOK });
    const numbered = proc.runSync(proc.parse(MID_BOOK), file);
    assert.equal(file.data[ENSCRIBE_CONFIG]?.get('number-sections'), true, 'the run\'s settings hold the block\'s setting');

    // A chapter page (the separate-pages build).
    const pages = publishBookPages({ numbered, file, proc, defaultCss: '' });
    const voles = [...pages.entries()].find(([, html]) => html.includes('Voles dig.'));
    assert.ok(voles, 'the second chapter has a page');
    assert.ok(/<section-number>2<\/section-number>Voles/.test(squash(voles[1])), 'a chapter page: the setting acts (the chapter is numbered)');

    // The live book (the live shell's chapter view, over the same run).
    const model = buildLiveBook({ numbered, file });
    const view = renderLiveChapterView(model, model.stemToIndex.get(model.parts[1].stem), { proc, file });
    assert.ok(/<section-number>2<\/section-number>Voles/.test(squash(view)), 'the live book: the setting acts');

    // The editor's settings panel: its read is a run's settings (readMasterRun, browser.js, then settingAt);
    // its write rewrites the block where it is written, inside the chapter.
    const panelRead = { data: {} };
    proc.runSync(proc.parse(MID_BOOK), panelRead);
    assert.equal(panelRead.data[ENSCRIBE_CONFIG]?.get('number-sections'), true, 'the panel reads the setting');
    const edited = editConfigKwarg(proc, MID_BOOK, 'theme', 'tufte');
    assert.ok(edited.includes('Otters swim.\n\n<config +number-sections theme=tufte />\n\nOtters also dive.'), `the panel writes into the block where it stands:\n${edited}`);
    console.log('PASS: #578 — a chapter page, the live book and the editor\'s settings panel read the settings of a book whose <config> is inside a chapter');
  }
}
