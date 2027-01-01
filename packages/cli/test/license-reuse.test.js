// #921 — a document's licence stands at the end of the page, under "Reuse", as Quarto's page sets it (reply 71 to
// session 39: "as Quarto"; render-quality.md §4, "The licence", RQ-META-M4 and RQ-META-S3; license.md, "On the page").
//
// Quarto 1.11.9 shows the licence named in a document's metadata at the end of the page, after its footnotes and its
// references, in a section headed "Reuse": <a rel="license" href="…">CC BY 4.0</a>. So does Enscribe: the licence
// leaves the title block and is the last child of the document's back region, its name a link to its `href` marked
// `rel="license"`; the stylesheet writes "Reuse" above the first licence, in the look of a heading of the back matter. A
// licence with no `href` shows its name alone. A book's licence ends the book's back matter.
//
// Measured in Chrome at 1200 pixels and on a phone (390). Every input below was written for this test.

import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { browserToUse, openBrowser } from './delivery-browser.mjs';

const CLI = join(dirname(fileURLToPath(import.meta.url)), '../bin/enscribe.js');
const WIDTHS = [1200, 390];
const CC = 'https://creativecommons.org/licenses/by/4.0/';
const LIBRARY = '<data>\n<library>\n@article{farrow2024, author = {Farrow, Imogen}, title = {Moths at night}, journal = {Insects}, year = {2024}}\n</library>\n</data>\n';
const HEAD = (meta) => `<meta type=article>\n<title | Moths and lights>\n<author | Imogen Farrow>\n${meta}\n</meta>\n\n${LIBRARY}\n`;
const CASES = {
  // A licence with its address, after a note and a citation: it follows the list of notes and the references.
  // The author writes the list: Enscribe adds none (reply 39-87).
  'a licence with its address': HEAD(`<license href="${CC}" | CC BY 4.0>`) + 'Words of the paper<note | A note.> and a citation <cite @farrow2024>.\n\n<bibliography />\n',
  'a licence with no address': HEAD('<license | All rights reserved>') + 'Words of the paper.\n',
  'a licence written as an attribute': '<meta type=article>\n<title | Moths and lights>\n<license | MIT License>\n</meta>\n\nWords of the paper.\n',
  // The review: a note in the licence's name, and two licences.
  'a licence with a note': HEAD(`<license href="${CC}" | CC BY 4.0<note | See the terms.>>`) + 'Words of the paper.\n',
  'two licences': HEAD(`<license href="${CC}" | CC BY 4.0>\n<license | MIT License>`) + 'Words of the paper.\n',
};

const build = (src, out, ...args) => {
  const r = spawnSync(process.execPath, [CLI, 'build', src, ...args, '-o', out], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  return out;
};

/** The HTML between a region's opening and closing tags (the first of its name). */
const region = (html, name) => {
  const start = html.indexOf(`<${name}`);
  const end = html.indexOf(`</${name}>`, start);
  return start < 0 || end < 0 ? '' : html.slice(start, end + name.length + 3);
};
/** A region's HTML with no space between tags, so its end can be compared. */
const tight = (html, name) => region(html, name).replace(/>\s+</g, '><');

export async function run_tests() {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-license-reuse-'));
  try {
    const pages = {};
    Object.entries(CASES).forEach(([name, src], i) => {
      const file = join(dir, `case-${i}.emd`);
      writeFileSync(file, src);
      pages[name] = build(file, join(dir, `case-${i}.html`), '--single-page');
    });
    const bookSrc = join(dir, 'book.emd');
    // A chapter's own licence stays in its title block (Quarto shows no licence for a chapter).
    writeFileSync(bookSrc, `<meta type=book>\n<title | Moths and lights>\n<author | Imogen Farrow>\n<license href="${CC}" | CC BY 4.0>\n</meta>\n\n<chapter | One>\n\n<meta>\n<license | All rights reserved>\n</meta>\n\nWords.\n`);
    const book = build(bookSrc, join(dir, 'book.html'), '--single-page');
    // A document written in HTML: each tag a compartment.
    const htmlSrc = join(dir, 'paper.html');
    writeFileSync(htmlSrc, '<!DOCTYPE html>\n<html lang="en">\n<head><meta charset="utf-8"><title>Moths and lights</title></head>\n<body>\n<emd-article>\n<emd-meta>\n'
      + `<emd-title>Moths and lights</emd-title>\n<emd-author>Imogen Farrow</emd-author>\n<emd-license href="${CC}">CC BY 4.0</emd-license>\n</emd-meta>\n`
      + '<p>Words of the paper.</p>\n</emd-article>\n</body>\n</html>\n');
    mkdirSync(join(dir, 'built'));
    const htmlDoc = build(htmlSrc, join(dir, 'built', 'paper.html'));

    // ── Tier 1: the page's HTML ──
    const read = (file) => readFileSync(file, 'utf8');
    const withAddress = read(pages['a licence with its address']);
    assert.ok(!/<license[\s>]/.test(region(withAddress, 'title-block')), 'the title block holds no licence');
    const LINKED = `<license href="${CC}"><a rel="license" href="${CC}">CC BY 4.0</a></license>`;
    assert.ok(tight(withAddress, 'article-back').endsWith(`${LINKED}</article-back>`),
      `the back matter ends with the licence, its name a link marked rel="license":\n${tight(withAddress, 'article-back').slice(-300)}`);
    const back = region(withAddress, 'article-back');
    assert.ok(back.indexOf('<note-list') < back.indexOf('<bibliography') && back.indexOf('<bibliography') < back.indexOf('<license'),
      'the licence follows the list of notes and the references');
    const noAddress = read(pages['a licence with no address']);
    assert.ok(tight(noAddress, 'article-back').endsWith('<license>All rights reserved</license></article-back>'), 'a licence with no address shows its name alone, at the end');
    assert.ok(!/<license[\s>]/.test(region(noAddress, 'title-block')), 'the title block holds no licence (no address)');
    assert.ok(tight(read(pages['a licence written as an attribute']), 'article-back').endsWith('<license>MIT License</license></article-back>'),
      'a licence written as an attribute of <meta> ends the back matter too');
    const bookHtml = read(book);
    assert.ok(tight(bookHtml, 'book-back').endsWith(`${LINKED}</book-back>`), 'a book\'s licence ends the book\'s back matter');
    assert.ok(!/<license[\s>]/.test(region(region(bookHtml, 'book-front'), 'title-block')), 'a book\'s title block holds no licence');
    assert.ok(/<book-part-title>[\s\S]*?<\/book-part-title>\s*<license>All rights reserved<\/license>\s*<\/title-block>/.test(region(bookHtml, 'book-body')),
      'a chapter\'s own licence stays in its title block');
    // The review: a note in the licence's name keeps the link around the name; two licences end the page in order.
    assert.ok(new RegExp(`<a rel="license" href="${CC}">CC BY 4\\.0`).test(tight(read(pages['a licence with a note']), 'article-back')),
      'a licence whose name holds a note is still a link marked rel="license"');
    assert.ok(tight(read(pages['two licences']), 'article-back').endsWith(`${LINKED}<license>MIT License</license></article-back>`), 'two licences end the back matter, in order');
    // The review: the JATS export reads the document's <meta>, where the licence stays (main writes it in the metadata).
    const jats = spawnSync(process.execPath, [CLI, 'export-jats', join(dir, 'case-0.emd')], { encoding: 'utf8' });
    assert.equal(jats.status, 0, jats.stderr);
    assert.ok(/<article-meta>[\s\S]*<license>CC BY 4\.0<\/license>[\s\S]*<\/article-meta>/.test(jats.stdout) && !/<back>[\s\S]*CC BY 4\.0/.test(jats.stdout),
      `the JATS export writes the licence in the article's metadata, not in <back>:\n${jats.stdout}`);
    // A document written in HTML: the built file's back matter, in the root tag's compartment, ends with the linked licence.
    assert.ok(tight(read(htmlDoc), 'article-back').endsWith(`${LINKED}</article-back>`), 'a document written in HTML ends its back matter with the licence (the built file)');
    console.log('PASS: license-reuse — the licence leaves the title block and ends the back matter, its name a link marked rel="license" (none without an address), in an article and in a book on one page');

    // ── Tier 2: in a browser ──
    const use = await browserToUse();
    if (!use) {
      console.log('SKIP: license-reuse Tier 2 — no headless browser driver importable (the licence\'s look is unchecked in a browser)');
      return;
    }
    const browser = await openBrowser(use.driver, use.executable);
    try {
      const pg = await browser.page(true);
      const measure = () => {
        // The flat tree, compartments included: a document written in HTML shows its parts in its tags' compartments.
        const all = [];
        const walk = (n) => { for (const c of n.children ?? []) { all.push(c); if (c.shadowRoot) walk(c.shadowRoot); walk(c); } };
        walk(document);
        const shown = all.filter((e) => e.tagName.toLowerCase() === 'license' && e.getBoundingClientRect().height > 0);
        const lic = shown.find((e) => /^(article|book)-back$/.test(e.parentElement?.tagName.toLowerCase() ?? ''));
        const before = lic && getComputedStyle(lic, '::before');
        const body = document.querySelector('article-body, book-body');
        // A list has no heading of its own (reply 39-85): "Reuse" looks as a heading of the back matter, a heading's font at
        // an h3's size (RQ-META-S3), which is a subsection's heading's look. A heading made for the measure, then taken away.
        const probe = document.createElement('sub-section-title');
        probe.textContent = 'Heading';
        (body ?? document.body).append(probe);
        const box = (el) => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; };
        const look = getComputedStyle(probe);
        const heading = { size: look.fontSize, weight: look.fontWeight, family: look.fontFamily };
        probe.remove();
        return {
          count: shown.length,
          shown: Boolean(lic) && lic.getBoundingClientRect().height > 0,
          word: before?.content, display: before?.display,
          size: before?.fontSize, weight: before?.fontWeight, family: before?.fontFamily,
          heading,
          lic: lic ? box(lic) : null, body: body ? box(body) : null,
          link: lic?.querySelector('a[rel="license"]') ? box(lic.querySelector('a[rel="license"]')) : null,
          overflow: document.documentElement.scrollWidth - window.innerWidth,
        };
      };
      for (const width of WIDTHS) {
        const at = async (file) => {
          await pg.setViewport({ width, height: 900 });
          await pg.goto(pathToFileURL(file).href);
          return pg.eval(measure);
        };
        const m = await at(pages['a licence with its address']);
        assert.ok(m.shown, `${width} px: the licence shows`);
        assert.equal(m.word, '"Reuse"', `${width} px: the word "Reuse" stands before the licence (${m.word})`);
        assert.equal(m.display, 'block', `${width} px: "Reuse" is a line of its own`);
        assert.deepEqual({ size: m.size, weight: m.weight, family: m.family }, m.heading, `${width} px: "Reuse" looks as a heading of the back matter does, a subsection's heading's look`);
        assert.ok(m.lic.top >= m.body.bottom, `${width} px: the licence stands after the text, at the end of the page`);
        assert.ok(m.link && m.link.right <= width, `${width} px: the licence's link shows inside the window`);
        assert.ok(m.overflow <= 0, `${width} px: nothing is wider than the window (${m.overflow} px over)`);
        assert.equal(m.count, 1, `${width} px: the licence shows once`);
        const b = await at(book);
        assert.ok(b.shown && b.word === '"Reuse"' && b.lic.top >= b.body.bottom, `${width} px: a book on one page shows its licence at its end, under "Reuse"`);
        // Two licences: "Reuse" once, each licence a line of its own.
        await pg.setViewport({ width, height: 900 });
        await pg.goto(pathToFileURL(pages['two licences']).href);
        const two = await pg.eval(() => [...document.querySelectorAll('article-back > license')].map((l) => ({
          word: getComputedStyle(l, '::before').content, display: getComputedStyle(l).display, top: l.getBoundingClientRect().top, bottom: l.getBoundingClientRect().bottom })));
        assert.deepEqual(two.map((l) => [l.word, l.display]), [['"Reuse"', 'block'], ['none', 'block']], `${width} px: "Reuse" stands once, before the first of two licences`);
        assert.ok(two[1].top >= two[0].bottom - 1, `${width} px: the second licence is a line under the first`);
        const h = await at(htmlDoc);
        assert.ok(h.shown && h.count === 1 && h.word === '"Reuse"' && h.link, `${width} px: a document written in HTML shows its licence once, at its end, under "Reuse", as a link`);
      }
      console.log('PASS: license-reuse — at 1200 px and on a phone, "Reuse" stands above the licence at the end of the page, in the look of a heading of the back matter, the link inside the window; the same at the end of a book, and in a document written in HTML, once; "Reuse" once before two licences (Tier 2)');
    } finally {
      await browser.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
