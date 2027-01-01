// #976 — the title block sets its authors as Quarto's default title block does (design-title-block-look-1.md, accepted in
// reply 70 to session 39; Ariel, 2026-12-24: "Quarto way is fine."; render-quality.md, RQ-META-S1 and RQ-META-S2).
//
// Each author is a row under the title: its name in the first column, what else it holds (each affiliation, an email) in
// the second, one to a line; the second column starts at the same place for every author. The date and the keywords
// each stand on a line of their own, the keywords after "Keywords:". Nothing writes a comma between authors, and the
// columns, not the white space between the tags, set an author's parts apart: the same page with no space between the
// title block's tags has the same boxes. A book's title block, on one page, sets its authors the same way. In a document written in HTML,
// where each tag is a compartment, each author sets its parts in two columns of its own.
//
// Measured in Chrome at 1200 pixels and on a phone (390), for one author, two authors, an author with two affiliations,
// and an author with none (reply 70). Every input below was written for this test.
//
// Every author's name is a <name>, whichever way it was written (author.md, "The author's own words are its name";
// reply 71 to session 39, way 1): the gate puts an author's own words into a <name> child, first, as it does with
// name=. So a name written beside an attribute stands in the first column, and markup or a note in a name stays with
// the name. A document written in HTML is read the same way: <emd-author>Tarun Banerjee</emd-author> has a <name>.
// `lift` writes the <name> child; `lower` writes an author that holds only its name in the pipe form
// (lift-lower-round-trip.md, "Captions, titles and names").
//
// An editor takes the author's rules (reply 71 to session 39; editor.md, "On the page"): its words are its <name>, and
// its row is an author's, in the same columns. Its row says its role (reply 73): the stylesheet writes "Editor", or the
// role's words ("Series editor"), last in its second column; an author's row says nothing. No element holds that word,
// so Chrome's own protocol measures it.

import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { VFile } from 'vfile';
import { liftToCanonicalMdast, readHtmlDocument, canonicalizeTree } from '@enscribejs/enscribe';
import { rewriteSource } from '../src/cli.js';
import { browserToUse, openBrowser } from './delivery-browser.mjs';

const CLI = join(dirname(fileURLToPath(import.meta.url)), '../bin/enscribe.js');
const WIDTHS = [1200, 390];
const FARROW = '<author>\n<name | Imogen Farrow>\n<affiliation | University of Leeds>\n</author>';
const TAIL = '<date | 2025-03-04>\n<keywords | moths, street lighting, counting>';
const ARTICLE = (authors) => `<meta type=article>\n<title | Moths and lights>\n${authors}\n${TAIL}\n</meta>\n\nWords of the paper's first paragraph.\n`;
const CASES = {
  'one author': ARTICLE(FARROW),
  'two authors': ARTICLE(`${FARROW}\n<author | Tarun Banerjee>`),
  'an author with two affiliations': ARTICLE('<author>\n<name | Imogen Farrow>\n<affiliation | School of Biology, University of Leeds, Leeds, United Kingdom>\n'
    + '<affiliation | Butterfly Conservation>\n<email | i.farrow@example.org>\n</author>\n<author name="Ada Okafor" affiliation="University of Lagos" />'),
  'an author with none': ARTICLE('<author | Tarun Banerjee>'),
  // Reply 71: a name written beside an attribute, and a name that holds markup and a note.
  'a name beside an attribute': ARTICLE('<author affiliation="University of Leeds" | Imogen Farrow>'),
  'a name with markup and a note': ARTICLE('<author | <i>Tarun</i> Banerjee<note | Now at the University of York.>>'),
  // The review: a long name and an email with no place to break, on a phone.
  'a long name and email': ARTICLE('<author>\n<name | Bartholomew Montgomery-Fitzwilliam Ravenscroft-Underhill>\n<affiliation | University of Leeds>\n'
    + '<email | bartholomewmontgomeryfitzwilliamravenscroftunderhill@exampleuniversity.org>\n</author>'),
  // An editor's row is an author's.
  'an author and two editors': ARTICLE(`${FARROW}\n<editor | Grace Hopper>\n<editor role=series-editor>\n<name | Ada Okafor>\n<affiliation | University of Lagos>\n</editor>`),
  // The review: a title block that holds only editors is the same grid.
  'editors only': ARTICLE('<editor | Grace Hopper>\n<editor affiliation="University of Lagos" | Ada Okafor>'),
  // Reply 73: each role's word.
  'every role': ARTICLE('<editor role=co-editor | Grace Hopper>\n<editor role=volume-editor | Ada Okafor>\n<editor role=guest-editor | Imogen Farrow>\n'
    + '<editor role=other | Tarun Banerjee>\n<editor role=editor | Rae Ostrander>'),
  // The review: an editor with every part says its role after all of them.
  'an editor with every part': ARTICLE('<editor role=guest-editor>\n<name | Ada Okafor>\n<affiliation | University of Lagos>\n<affiliation | Butterfly Conservation>\n'
    + '<orcid | 0000-0002-1825-0097>\n<email | a.okafor@example.org>\n</editor>'),
};
// How many parts beside the name each case's authors hold, in order.
const PARTS = { 'one author': [1], 'two authors': [1, 0], 'an author with two affiliations': [3, 1], 'an author with none': [0], 'a long name and email': [2],
  'a name beside an attribute': [1], 'a name with markup and a note': [0], 'an author and two editors': [1, 0, 1], 'editors only': [0, 1],
  'every role': [0, 0, 0, 0, 0], 'an editor with every part': [4] };
// The word the page shows after each row, in order: an editor's role (editor.md, "On the page"); null, none (an author).
const SAYS = { 'an author and two editors': [null, 'Editor', 'Series editor'], 'editors only': ['Editor', 'Editor'],
  'every role': ['Co-editor', 'Volume editor', 'Guest editor', 'Editor', 'Editor'], 'an editor with every part': ['Guest editor'] };

// The boxes of a title block: the title, each author with its name (or its words) and its other parts, the date, the
// keywords, and what each author's ::before and the keywords' ::before write. Reads the flat tree, compartments included.
function measure() {
  const all = [];
  const walk = (n) => { for (const c of n.children ?? []) { all.push(c); if (c.shadowRoot) walk(c.shadowRoot); walk(c); } };
  walk(document);
  const named = (t) => all.filter((e) => e.tagName.toLowerCase() === t);
  const box = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; };
  const textBox = (el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const r = range.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  };
  // The parts of an author, in the flat tree: its children, where a slot stands for the tags it shows, and each tag of
  // a document written in HTML for the element of its compartment. On a page Enscribe writes, the author's own children.
  const partsOf = (author) => [...author.children].flatMap((c) => (c.tagName === 'SLOT' ? c.assignedElements() : [c]))
    .map((c) => (c.shadowRoot ? c.shadowRoot.querySelector(c.tagName.toLowerCase().replace(/^emd-/, '')) : c))
    .filter(Boolean).filter((c) => c.getBoundingClientRect().height > 0);
  const title = named('article-title')[0] ?? named('book-title')[0];
  return {
    title: box(title),
    // Each author's and each editor's row, in the order of the page.
    authors: all.filter((e) => ['author', 'editor'].includes(e.tagName.toLowerCase())).map((a) => {
      const parts = partsOf(a);
      const name = parts.find((p) => p.tagName.toLowerCase() === 'name');
      return {
        box: box(a),
        hasName: Boolean(name),
        name: name ? box(name) : textBox(a.getRootNode().host ?? a),   // no <name>: its words, so that a failure says where
        others: parts.filter((p) => p !== name).map(box),
        before: getComputedStyle(a, '::before').content,
      };
    }),
    date: named('date')[0] ? box(named('date')[0]) : null,
    keywords: named('keywords')[0] ? box(named('keywords')[0]) : null,
    keywordsWord: named('keywords')[0] ? getComputedStyle(named('keywords')[0], '::before').content : null,
    overflow: document.documentElement.scrollWidth - window.innerWidth,
  };
}

// The checks every case shares: rows, columns, the date and keywords on lines of their own, no separator, nothing
// wider than the window. `aligned`: the second column starts at the same place for every author (the title block's
// grid; not in a document written in HTML, where each author sets its own columns).
function holds(m, label, parts, { aligned = true } = {}) {
  const near = (a, b) => Math.abs(a - b) <= 1.5;
  assert.equal(m.authors.length, parts.length, `${label}: ${parts.length} author(s)`);
  m.authors.forEach((a, i) => {
    assert.ok(a.hasName, `${label}: author ${i + 1}'s name is a <name>`);
    assert.ok(near(a.name.left, m.title.left), `${label}: author ${i + 1}'s name starts where the title does (${a.name.left}, ${m.title.left})`);
    if (i > 0) assert.ok(a.box.top >= m.authors[i - 1].box.bottom - 1, `${label}: author ${i + 1} is a row below author ${i}`);
    assert.ok(a.before === 'none' || a.before === 'normal' || a.before === '""', `${label}: nothing is written before author ${i + 1} (${a.before})`);
    assert.equal(a.others.length, parts[i], `${label}: author ${i + 1} holds ${parts[i]} part(s) beside its name`);
    a.others.forEach((o, k) => {
      assert.ok(o.left >= a.name.right + 8, `${label}: author ${i + 1}'s part ${k + 1} stands beside its name, apart from it (${o.left} after ${a.name.right})`);
      if (k === 0) assert.ok(Math.abs(o.top - a.name.top) <= 4, `${label}: author ${i + 1}'s first part is on its name's line`);
      else {
        assert.ok(near(o.left, a.others[0].left), `${label}: author ${i + 1}'s part ${k + 1} is in the same column`);
        assert.ok(o.top >= a.others[k - 1].bottom - 1, `${label}: author ${i + 1}'s part ${k + 1} is on a line of its own`);
      }
    });
  });
  if (aligned) {
    const lefts = m.authors.filter((a) => a.others.length).map((a) => a.others[0].left);
    assert.ok(lefts.every((l) => near(l, lefts[0])), `${label}: the second column starts at the same place for every author (${lefts.join(', ')})`);
  }
  const last = m.authors.at(-1).box;
  assert.ok(m.date && m.date.top >= last.bottom - 1 && near(m.date.left, m.title.left), `${label}: the date is a line of its own under the authors`);
  assert.ok(m.keywords && m.keywords.top >= m.date.bottom - 1 && near(m.keywords.left, m.title.left), `${label}: the keywords are a line of their own under the date`);
  assert.equal(m.keywordsWord, '"Keywords: "', `${label}: the keywords follow the word "Keywords:"`);
  assert.ok(m.overflow <= 0, `${label}: nothing is wider than the window (${m.overflow} px over)`);
}

// The word the stylesheet writes after each author and editor (`::after`), in the order of the page, compartments
// included: { text, left, top, bottom }, or null where none is written. No element holds it, so a page's script cannot
// measure it: Chrome's own protocol reads its box and its words.
async function wordsAfter(pg) {
  await pg.cdp('DOM.enable');
  await pg.cdp('CSS.enable');
  const { root } = await pg.cdp('DOM.getDocument', { depth: -1, pierce: true });
  const rows = [];
  const walk = (n) => {
    for (const c of n.children ?? []) {
      if (['AUTHOR', 'EDITOR'].includes(c.nodeName)) rows.push(c);
      for (const r of c.shadowRoots ?? []) walk(r);
      walk(c);
    }
  };
  walk(root);
  return Promise.all(rows.map(async (n) => {
    const after = (n.pseudoElements ?? []).find((e) => e.pseudoType === 'after');
    if (!after) return null;
    const { computedStyle } = await pg.cdp('CSS.getComputedStyleForNode', { nodeId: after.nodeId });
    const content = computedStyle.find((d) => d.name === 'content')?.value ?? 'none';
    if (!content.startsWith('"')) return null;
    const { model } = await pg.cdp('DOM.getBoxModel', { nodeId: after.nodeId });
    return { text: JSON.parse(content), left: model.content[0], top: model.content[1], bottom: model.content[5] };
  }));
}

// An editor's row says its role, last in its second column; an author's row says nothing (reply 73). `aligned`: every
// row's second column starts at the same place (the title block's grid).
function says(m, words, expected, label, { aligned = true } = {}) {
  const near = (a, b) => Math.abs(a - b) <= 1.5;
  assert.equal(words.length, m.authors.length, `${label}: a word, or none, for each of the ${m.authors.length} rows`);
  assert.deepEqual(words.map((w) => w && w.text), expected, `${label}: the word after each row`);
  const column = m.authors.find((a) => a.others.length)?.others[0].left;
  words.forEach((w, i) => {
    if (!w) return;
    const a = m.authors[i];
    if (a.others.length) {
      assert.ok(near(w.left, a.others[0].left), `${label}: row ${i + 1}'s word "${w.text}" stands in its second column (${w.left}, ${a.others[0].left})`);
      assert.ok(w.top >= a.others.at(-1).bottom - 1, `${label}: row ${i + 1}'s word "${w.text}" stands after its other parts, a line of its own`);
    } else {
      assert.ok(w.left >= a.name.right + 8, `${label}: row ${i + 1}'s word "${w.text}" stands beside its name, apart from it (${w.left} after ${a.name.right})`);
      assert.ok(Math.abs(w.top - a.name.top) <= 4, `${label}: row ${i + 1}'s word "${w.text}" is on its name's line`);
    }
    if (aligned && column !== undefined) assert.ok(near(w.left, column), `${label}: row ${i + 1}'s word "${w.text}" stands in the column of every row's other parts (${w.left}, ${column})`);
    assert.ok(w.bottom <= a.box.bottom + 1, `${label}: row ${i + 1}'s word "${w.text}" is inside its row`);
  });
  if (aligned) {
    const lefts = words.filter(Boolean).map((w) => w.left);
    assert.ok(lefts.every((l) => near(l, lefts[0])), `${label}: every row's word stands in the same column (${lefts.join(', ')})`);
  }
}

const build = (src, out, ...args) => {
  const r = spawnSync(process.execPath, [CLI, 'build', src, ...args, '-o', out], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  return out;
};

export async function run_tests() {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-title-block-look-'));
  try {
    const pages = {};
    Object.entries(CASES).forEach(([name, src], i) => {
      const file = join(dir, `case-${i}.emd`);
      writeFileSync(file, src);
      pages[name] = build(file, join(dir, `case-${i}.html`), '--single-page');
    });
    // The same page with no white space between the title block's tags.
    const tight = join(dir, 'tight.html');
    const html = readFileSync(pages['an author with two affiliations'], 'utf8');
    const start = html.indexOf('<title-block');
    const end = html.indexOf('</title-block>', start) + '</title-block>'.length;
    writeFileSync(tight, html.slice(0, start) + html.slice(start, end).replace(/>\s+</g, '><') + html.slice(end));
    // A book on one page, whose head holds its title block (a book cut into pages shows its title alone on the cover).
    const bookSrc = join(dir, 'book.emd');
    writeFileSync(bookSrc, `<meta type=book>\n<title | Moths and lights>\n${FARROW}\n<author | Tarun Banerjee>\n<editor | Grace Hopper>\n${TAIL}\n</meta>\n\n<chapter | One>\n\nWords.\n`);
    const book = build(bookSrc, join(dir, 'book.html'), '--single-page');
    // A document written in HTML: each tag a compartment.
    const htmlSrc = join(dir, 'paper.html');
    writeFileSync(htmlSrc, '<!DOCTYPE html>\n<html lang="en">\n<head><meta charset="utf-8"><title>Moths and lights</title></head>\n<body>\n<emd-article>\n<emd-meta>\n'
      + '<emd-title>Moths and lights</emd-title>\n<emd-author><emd-name>Bartholomew Montgomery-Fitzwilliam Ravenscroft</emd-name><emd-affiliation>University of Leeds</emd-affiliation></emd-author>'
      + '<emd-author>Tarun Banerjee</emd-author><emd-author>Ada <i>Okafor</i><emd-affiliation>University of Lagos</emd-affiliation></emd-author><emd-editor>Grace Hopper</emd-editor>'
      + '<emd-editor role="series-editor">Rae Ostrander<emd-affiliation>University of Leeds</emd-affiliation></emd-editor><emd-date>2025-03-04</emd-date><emd-keywords>moths, street lighting, counting</emd-keywords>\n</emd-meta>\n'
      + '<p>Words of the paper\'s first paragraph.</p>\n</emd-article>\n</body>\n</html>\n');
    mkdirSync(join(dir, 'built'));
    const htmlDoc = build(htmlSrc, join(dir, 'built', 'paper.html'));
    // A date written in a paragraph is no title block's (the review): it keeps the paragraph's line and type.
    // A date written in a paragraph keeps its place. In Enscribe's shorthand a <date> stands only in a title block (the
    // reader shows one in a sentence as typed); a document written in HTML is read as written, so it is asked there.
    const prose = join(dir, 'prose-source.html');
    writeFileSync(prose, '<!DOCTYPE html>\n<html lang="en">\n<head><meta charset="utf-8"><title>Moths and lights</title></head>\n<body>\n<emd-article>\n'
      + '<emd-meta>\n<emd-title>Moths and lights</emd-title>\n</emd-meta>\n<p>Words with a date <emd-date>2024-01-01</emd-date> in a line.</p>\n</emd-article>\n</body>\n</html>\n');
    mkdirSync(join(dir, 'prose'));
    const prosePage = build(prose, join(dir, 'prose', 'prose.html'));

    // ── Tier 1: the stylesheet writes no separator between authors ──
    const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../enscribe/src/interpreter/assets/default.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.ok(!/author\s*\+\s*author::before/.test(css), 'no rule writes a separator between two authors');
    console.log('PASS: title-block-look — the stylesheet writes no separator between authors');

    // An editor's role stays on the page, as the attribute data-role (editor.md, "On the page").
    assert.ok(/<editor data-role="series-editor">/.test(readFileSync(pages['an author and two editors'], 'utf8')), 'an editor\'s role stays on the page as data-role');
    console.log('PASS: title-block-look — an editor\'s role stays on the page as data-role');

    // ── Tier 1: every author's name is a <name> (reply 71) ──
    const parts = (n) => (Array.isArray(n.content) ? n.content : n.children ?? []);
    const authorsOf = (tree) => {
      const out = [];
      // An author or an editor: the editor takes the author's rules.
      const walk = (n) => { if (n?.type === 'enscribeTag' && ['author', 'editor'].includes(n.tagname)) out.push(n); for (const c of parts(n)) walk(c); };
      walk(tree);
      return out;
    };
    const shape = (n) => (n.type === 'text' ? (n.value.trim() ? JSON.stringify(n.value) : null) : n.type === 'enscribeTag' ? `<${n.tagname}>` : n.type);
    const shapes = (n) => parts(n).map(shape).filter(Boolean);
    const words = (n) => (n.type === 'text' ? n.value : typeof n.content === 'string' ? n.content : parts(n).map(words).join(''));
    // A tree as the round-trip laws compare it: without what records a place in the file or how the source spelled it.
    const SPELLING = new Set(['position', 'contentPlaces', 'valuePlaces', 'constructs', 'form', 'rawArgs', 'paragraphUnwrapped', 'selfClosing', 'data']);
    const bare = (n) => JSON.parse(JSON.stringify(n, (key, value) => (SPELLING.has(key) ? undefined : value)));
    const AUTHORS = [
      ['<author | Tarun Banerjee>', ['<name>'], 'Tarun Banerjee'],
      ['<author affiliation="University of Leeds" | Imogen Farrow>', ['<name>', '<affiliation>'], 'Imogen Farrow'],
      ['<author>\nTarun Banerjee\n<affiliation | University of Leeds>\n</author>', ['<name>', '<affiliation>'], 'Tarun Banerjee'],
      ['<author | <i>Tarun</i> Banerjee<note | Now at the University of York.>>', ['<name>'], 'Tarun BanerjeeNow at the University of York.'],
      ['<author name="Ada Okafor" />', ['<name>'], 'Ada Okafor'],
      // An author that has its name keeps any other words where they stand.
      ['<author name="Ada Okafor" | Ada O.>', ['<name>', '"Ada O."'], 'Ada Okafor'],
      // The review: every tag the author holds that is not a field is in its name, whatever its sign; a written name
      // stands first; a comment alone makes no name.
      ['<author | Jane <`x`> Goodall>', ['<name>'], 'Jane x Goodall'],
      ['<author | Jane <$x^2$> Goodall>', ['<name>'], 'Jane x^2 Goodall'],
      ['<author | Jane Goodall<br />Jr>', ['<name>'], 'Jane GoodallJr'],
      ['<author affiliation="University of Leeds">\n<name | Ada Okafor>\n</author>', ['<name>', '<affiliation>'], 'Ada Okafor'],
      ['<author>\n<!-- checked -->\n<affiliation | University of Leeds>\n</author>', ['html', '<affiliation>'], null],
      // An editor's words are its name too.
      ['<editor | Grace Hopper>', ['<name>'], 'Grace Hopper'],
      ['<editor role=series-editor | Ada Okafor>', ['<name>'], 'Ada Okafor'],
      ['<editor affiliation="University of Lagos" | Ada Okafor>', ['<name>', '<affiliation>'], 'Ada Okafor'],
    ];
    for (const [author, expected, name] of AUTHORS) {
      const file = new VFile({ path: 'case.emd' });
      const [a] = authorsOf(liftToCanonicalMdast(ARTICLE(author), { file }));
      assert.deepEqual(shapes(a), expected, `${author}: the author holds ${expected.join(', ')}`);
      if (name !== null) assert.equal(words(parts(a)[0]), name, `${author}: its <name> holds "${name}"`);
      assert.deepEqual(file.messages.map(String), [], `${author}: no warning is displayed`);
    }
    const marked = authorsOf(liftToCanonicalMdast(ARTICLE(AUTHORS[3][0])))[0];
    assert.deepEqual(shapes(parts(marked)[0]), ['<i>', '" Banerjee"', '<note>'], 'a name keeps its markup and its note, in order');
    const coded = authorsOf(liftToCanonicalMdast(ARTICLE('<author | Jane <`x`> Goodall>')))[0];
    assert.deepEqual(shapes(parts(coded)[0]), ['"Jane "', '<inline-code>', '" Goodall"'], 'a name keeps its code in its place');
    // Words of two paragraphs go into the name as they are (the page marks what a name may not hold).
    const twice = authorsOf(liftToCanonicalMdast(ARTICLE('<author>\nTarun\n\nBanerjee\n<affiliation | University of Leeds>\n</author>')))[0];
    assert.deepEqual([shapes(twice), shapes(parts(twice)[0])], [['<name>', '<affiliation>'], ['paragraph', 'paragraph']], 'words of two paragraphs are the name\'s two paragraphs');
    console.log('PASS: title-block-look — an author\'s own words are its <name>, first, whichever way the author was written; one that has its name keeps its other words');

    // A document written in HTML is read the same way.
    const htmlFile = new VFile({ path: 'paper.html' });
    const fromHtml = authorsOf(canonicalizeTree(readHtmlDocument('<!DOCTYPE html>\n<html lang="en">\n<head><meta charset="utf-8"><title>Moths</title></head>\n<body>\n'
      + '<emd-article>\n<emd-meta>\n<emd-title>Moths and lights</emd-title>\n<emd-author>Tarun Banerjee</emd-author>\n'
      + '<emd-author>Ada <i>Okafor</i><emd-affiliation>University of Lagos</emd-affiliation></emd-author>\n<emd-editor>Grace Hopper</emd-editor>\n</emd-meta>\n<p>Words.</p>\n</emd-article>\n</body>\n</html>\n',
    { file: htmlFile }).tree, htmlFile));
    assert.deepEqual(fromHtml.map(shapes), [['<name>'], ['<name>', '<affiliation>'], ['<name>']], 'in a document written in HTML, the words of a bare <emd-author> or <emd-editor> are its <name>');
    assert.deepEqual(fromHtml.map((a) => words(parts(a)[0])), ['Tarun Banerjee', 'Ada Okafor', 'Grace Hopper'], 'each <name> holds the author\'s or the editor\'s words');
    console.log('PASS: title-block-look — in a document written in HTML, <emd-author>Tarun Banerjee</emd-author> is an author whose <name> holds "Tarun Banerjee"');

    // `lift` writes the <name> child; `lower` writes an author that holds only its name in the pipe form.
    const write = (command, src, markdown = false) => rewriteSource(src, { command, markdown, file: new VFile({ path: 'case.emd' }) });
    const WRITTEN = [
      ['lower', '<author | Tarun Banerjee>', '<author | Tarun Banerjee>'],
      ['lower', '<editor | Grace Hopper>', '<editor | Grace Hopper>'],
      ['lower', '<editor role=series-editor | Ada Okafor>', '<editor role=series-editor | Ada Okafor>'],
      ['lift', '<editor | Grace Hopper>', '<editor>\n<name | Grace Hopper>\n</editor>'],
      // The review: what lower writes reads back as the same author, and lower writes it again the same.
      ['lower', '<author | Jane <`x`> Goodall>', '<author | Jane <`x`> Goodall>'],
      ['lower', '<author | Jane <$x^2$> Goodall>', '<author | Jane <$x^2$> Goodall>'],
      ['lower', '<author | Jane Goodall<br />Jr>', null],
      ['lower', '<author | Jane <ref #sec:intro>>', '<author | Jane <ref #sec:intro>>'],
      ['lower', '<author>\nTarun\n\nBanerjee\n</author>', null],
      ['lower', '<author affiliation="University of Leeds">\n<name | Ada Okafor>\n</author>', null],
      ['lower', '<author>\n<!-- checked -->\n<affiliation | University of Leeds>\n</author>', null],
      ['lower', '<author name="Ada Okafor" />', '<author | Ada Okafor>'],
      ['lower', '<author +corresponding | Charles Darwin>', '<author +corresponding | Charles Darwin>'],
      ['lower', '<author #a1 .lead | Imogen Farrow>', '<author #a1 .lead | Imogen Farrow>'],
      ['lower --markdown', '<author | <i>Tarun</i> Banerjee>', '<author | *Tarun* Banerjee>'],
      ['lift', '<author | Tarun Banerjee>', '<author>\n<name | Tarun Banerjee>\n</author>'],
    ];
    for (const [command, author, expected] of WRITTEN) {
      const [cmd, flag] = command.split(' ');
      const once = write(cmd, ARTICLE(author), Boolean(flag));
      if (expected !== null) assert.ok(once.includes(expected), `${command} writes ${author} as ${expected}:\n${once}`);
      assert.equal(write(cmd, once, Boolean(flag)), once, `${command} writes the same source again from what it wrote (${author})`);
      assert.deepEqual(authorsOf(liftToCanonicalMdast(once)).map(bare), authorsOf(liftToCanonicalMdast(ARTICLE(author))).map(bare), `what ${command} wrote reads back as the same author, its whole tree (${author}):\n${once}`);
    }
    const lowered = write('lower', ARTICLE('<author affiliation="University of Leeds" | Imogen Farrow>'));
    assert.ok(lowered.indexOf('<name | Imogen Farrow>') >= 0 && lowered.indexOf('<name | Imogen Farrow>') < lowered.indexOf('<affiliation | University of Leeds>'),
      `lower writes an author with a field in the child-tag form, its name first:\n${lowered}`);
    console.log('PASS: title-block-look — lift writes an author\'s <name> child; lower writes an author that holds only its name in the pipe form, and its name first otherwise');

    // ── Tier 2: in a browser ──
    const use = await browserToUse();
    if (!use) {
      console.log('SKIP: title-block-look Tier 2 — no headless browser driver importable (the title block\'s look is unchecked in a browser)');
      return;
    }
    const browser = await openBrowser(use.driver, use.executable);
    try {
      const pg = await browser.page(true);
      const at = async (file, width) => {
        await pg.setViewport({ width, height: 900 });
        await pg.goto(pathToFileURL(file).href);
        return pg.eval(measure);
      };
      for (const width of WIDTHS) {
        for (const [name, file] of Object.entries(pages)) {
          const m = await at(file, width);
          holds(m, `${name}, ${width} px`, PARTS[name]);
          says(m, await wordsAfter(pg), SAYS[name] ?? PARTS[name].map(() => null), `${name}, ${width} px`);
        }
        const wide = await at(pages['an author with two affiliations'], width);
        const close = await at(tight, width);
        assert.deepEqual(close.authors, wide.authors, `${width} px: with no space between the title block's tags, the authors' boxes are the same`);
        const inBook = await at(book, width);
        holds(inBook, `a book on one page, ${width} px`, [1, 0, 0]);
        says(inBook, await wordsAfter(pg), [null, null, 'Editor'], `a book on one page, ${width} px`);
        const inHtml = await at(htmlDoc, width);
        holds(inHtml, `a document written in HTML, ${width} px`, [1, 0, 1, 0, 1], { aligned: false });
        says(inHtml, await wordsAfter(pg), [null, null, null, 'Editor', 'Series editor'], `a document written in HTML, ${width} px`, { aligned: false });
        await pg.setViewport({ width, height: 900 });
        await pg.goto(pathToFileURL(prosePage).href);
        const inProse = await pg.eval(() => {
          // The compartment is laid out as its content (display: contents); the date that shows is in its shadow root.
          const host = document.querySelector('p emd-date');
          const d = host.shadowRoot?.querySelector('date') ?? host;
          const p = host.closest('p');
          return { display: getComputedStyle(d).display, font: getComputedStyle(d).fontFamily === getComputedStyle(p).fontFamily };
        });
        assert.deepEqual(inProse, { display: 'inline', font: true }, `${width} px: a date in a paragraph stays in its line, in the paragraph's type`);
      }
      console.log('PASS: title-block-look — at 1200 px and on a phone, each author is a row, its name in the first column and its other parts in the second, one to a line, the same column for every author; the date and the keywords ("Keywords:") on lines of their own; no comma; the same with no space between the tags; in a book\'s head; and, each author in its own columns, in a document written in HTML; an editor\'s row says its role ("Editor", "Series editor", each role\'s words) last in its second column, and an author\'s row says nothing (Tier 2)');
    } finally {
      await browser.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
