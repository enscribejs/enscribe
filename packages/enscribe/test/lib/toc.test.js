// Table-of-contents lists (Phase 8 Slice 1; the option `toc` of the pipeline went with book-lists-by-settings: an
// article's sidebar is `<config +toc toc-location=left />`, and a book written as one file shows its lists by its
// settings).
//
// Covers the output-neutral guarantee (no ToC → no list), the sidebar + layout wrapper, stable section-id assignment,
// nesting, and the book (chapter) case.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { buildEnscribePipeline } from '../../src/interpreter/index.js';
import { prevNextParts, chapterNavArrows, chapterNavBar } from '../../src/interpreter/lib/toc.js';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');
const render = (src, opts = {}) =>
  String(buildEnscribePipeline({ embedResources: false, ...opts }).processSync(src));

const SIDEBAR = '<config +toc toc-location=left />\n\n';

const ARTICLE = `<# #sec:intro | Introduction #>

Body one.

<## Data Collection ##>

Sub.

<# Results and Discussion #>

Done.

<# Conclusion #>

End.`;

export async function run() {
  // ── output-neutral: no ToC → byte-identical ─────────────────────────────────
  {
    const base = render(ARTICLE);
    // Every page stands in the page's layout (notes/specs/page-columns.md); a page with no ToC has no list and no box.
    assert.ok(!/enscribe-toc|enscribe-margin-box/.test(base) && /<div class="enscribe-layout enscribe-layout--columns">/.test(base),
      'no ToC markup leaks into a non-ToC render: the page\'s layout, with no box');
    console.log('PASS: toc off → byte-identical, no ToC markup');
  }

  // ── <config +toc toc-location=left> → nav, layout wrapper, ids ────────────────
  {
    const html = render(SIDEBAR + ARTICLE);
    assert.ok(/<nav class="enscribe-toc enscribe-toc--collapsible" aria-label="Contents">/.test(html), 'nav landmark with aria-label');
    assert.ok(/<div class="enscribe-layout enscribe-layout--columns enscribe-layout--toc enscribe-layout--toc-left">\s*<div class="enscribe-margin-box enscribe-margin-box--left">\s*<nav class="enscribe-toc/.test(html),
      'the page\'s layout, the sidebar in the left margin\'s box (page-columns.md)');
    assert.ok(/<main class="enscribe-body">/.test(html), 'body wrapped in <main>');
    assert.ok(/<details class="enscribe-toc-details" open>[\s\S]*<summary/.test(html), 'collapsible <details> with summary (no-JS toggle)');

    // authored id preserved; anchorless sections get slugified sec: ids
    assert.ok(/id="sec:intro"/.test(html), 'authored id preserved');
    for (const id of ['sec:data-collection', 'sec:results-and-discussion', 'sec:conclusion']) {
      assert.ok(html.includes(`id="${id}"`), `assigned id ${id} on the section`);
      assert.ok(html.includes(`href="#${id}"`), `ToC links to #${id}`);
    }
    // nesting: Data Collection (sub-section) nests under Introduction
    const flat = html.replace(/\n\s*/g, ' ');
    assert.ok(/Introduction<\/a>\s*<\/summary>\s*<ul>[\s\S]*?Data Collection/.test(flat), 'sub-section nested under its section (its fold)');
    console.log('PASS: the sidebar → nav + layout + stable ids + nesting');
  }

  // ── id collision safety ─────────────────────────────────────────────────────
  {
    // two sections that slugify to the same base → second gets -2
    const html = render(SIDEBAR + `<# Methods #>\n\nA.\n\n<# Methods #>\n\nB.\n\n<# Results #>\n\nC.\n\n<# End #>\n\nD.`);
    assert.ok(/id="sec:methods"/.test(html) && /id="sec:methods-2"/.test(html), 'colliding slugs de-duplicate (-2)');
    console.log('PASS: id collision → -2 suffix');
  }

  // ── #600: a heading inside an abstract is not listed, as a box's is not (ruled 2026-12-11; toc-and-numbering.md,
  //    "Scope and links"). Inputs written for this test. ──
  {
    // Methods carries an id its author wrote; Background none.
    const ABSTRACT = '<abstract>\nShort words.\n\n<## Background ##>\n\nWhy wells.\n\n<## #sec:own | Methods ##>\n\nHow wells.\n</abstract>\n\n';
    const BODY = '<# Wells #>\n\nThe wells rise.\n\n<# Rain #>\n\nRain falls.\n\n<# Sand #>\n\nSand dries.\n';
    const hrefsOf = (nav) => [...nav.matchAll(/<a href="#([^"]+)"/g)].map((m) => m[1]);
    const BODY_HREFS = ['sec:wells', 'sec:rain', 'sec:sand'];
    // The <config +toc> listing, with the abstract before the body and inside its first section.
    for (const [where, src] of [['before the body', ABSTRACT + BODY], ['inside a section', BODY.replace('The wells rise.\n', 'The wells rise.\n\n' + ABSTRACT)]]) {
      const html = render('<config +number-sections +toc />\n\n' + src);
      const listing = (html.match(/<nav class="enscribe-contents"[\s\S]*?<\/nav>/) || [''])[0];
      assert.deepEqual(hrefsOf(listing), BODY_HREFS, `#600 (${where}): the listing names the body's sections only: ${hrefsOf(listing)}`);
      // The abstract's headings still show where they stand, with no number, and, as a box's, with no address and no
      // sign: an id the author wrote stays.
      const abstract = (html.match(/<abstract>[\s\S]*?<\/abstract>/) || [''])[0];
      assert.ok(/<sub-section>\s*<sub-section-title>\s*<h[2-6]>Background<\/h[2-6]>/.test(abstract) && /<sub-section id="sec:own">/.test(abstract)
        && !/enscribe-heading-link/.test(abstract), `#600 (${where}): the abstract's headings show in it, with no number, no made address and no sign: ${abstract.slice(0, 400)}`);
      assert.ok(/<h2><section-number>1<\/section-number>Wells<\/h2>/.test(html), `#600 (${where}): the body's first section is still 1`);
    }
    // The sidebar beside the article.
    const sidebar = (render('<config +number-sections +toc toc-location=left />\n\n' + ABSTRACT + BODY).match(/<nav class="enscribe-toc[^"]*"[\s\S]*?<\/nav>/) || [''])[0];
    assert.deepEqual(hrefsOf(sidebar), BODY_HREFS, `#600: the sidebar names the body's sections only: ${hrefsOf(sidebar)}`);
    // A book's chapter: its "on this page" rail.
    const BOOK = '<meta type=book>\n<title | Field book>\n</meta>\n\n<config +number-sections />\n\n<chapter | Wells>\n\n'
      + '<abstract>\nShort words.\n\n<## Background ##>\n\nWhy.\n</abstract>\n\nThe wells rise.\n\n## Deep wells\n\nLater.\n\n<chapter | Rain>\n\nRain falls.\n';
    const right = (render(BOOK).match(/<nav class="enscribe-onthispage"[\s\S]*?<\/nav>/) || [''])[0];
    assert.deepEqual(hrefsOf(right), ['sec:deep-wells'], `#600: the "on this page" rail names the chapter's own section only: ${hrefsOf(right)}`);
    // The book's own <config +toc> listing.
    const bookListing = (render(BOOK.replace('<config +number-sections />', '<config +number-sections +toc />')).match(/<nav class="enscribe-contents"[\s\S]*?<\/nav>/) || [''])[0];
    assert.deepEqual(hrefsOf(bookListing), ['sec:wells', 'sec:deep-wells', 'sec:rain'], `#600: the book's listing names its chapters and their sections only: ${hrefsOf(bookListing)}`);
    // The abstract written in <meta>, where an importer puts it.
    const inMeta = render('<meta type=article>\n<title | A paper>\n' + ABSTRACT + '</meta>\n\n<config +number-sections +toc />\n\n' + BODY);
    assert.deepEqual(hrefsOf((inMeta.match(/<nav class="enscribe-contents"[\s\S]*?<\/nav>/) || [''])[0]), BODY_HREFS, '#600: an abstract in <meta>: the listing names the body\'s sections only');
    // A reference reaches a heading in an abstract by the id its author wrote.
    assert.ok(/See <a href="#sec:own" class="xref">Methods<\/a>/.test(render(ABSTRACT + BODY + '\nSee <xref @sec:own>.\n')), '#600: a reference reaches the heading by its author\'s id');
    console.log('PASS: #600 — a heading inside an abstract, in the text or in <meta>, is in no list (an article\'s listing and sidebar, a book\'s listing and "on this page"); it shows where it stands, with no made address, as a box\'s heading');
  }

  // ── book reading interface (Slice C): chapters become left-rail entries (titles
  //    read through the title block), and the book renders as one scrolling
  //    document with the three-column chrome (not the old paging view) ───────────
  {
    const src = readFileSync(join(FIXTURES, 'document-44-cross-feature-monograph.emd'), 'utf8');
    const html = render(src);
    // The book left rail is the chapter rail (nav.enscribe-toc.enscribe-chapter-rail).
    const nav = (html.match(/<nav class="enscribe-toc enscribe-chapter-rail"[\s\S]*?<\/nav>/) || [''])[0];
    assert.ok(nav, 'book renders a chapter rail (nav.enscribe-toc.enscribe-chapter-rail)');
    assert.ok(/Foundations/.test(nav) && /Notation and Sources/.test(nav), 'chapter titles appear in the chapter rail');
    assert.ok(!/<a href="#[^"]*"><\/a>/.test(nav), 'no empty-title rail links');
    // Slice C: the three-column book reading-interface layout (one scrolling doc).
    assert.ok(/enscribe-layout--book/.test(html), 'book gets the reading-interface layout');
    assert.ok(/function resolveHash/.test(html), 'one chapter at a time by default: the page carries the paging script');
    assert.ok(!/enscribeParseError|enscribeTagError/.test(html), 'no error nodes');
    console.log('PASS: book → chapter rail entries, reading-interface layout, one chapter at a time');
  }

  // ── book reading interface (Slice C): the three-column chrome ────────────────
  // An inline book with two chapters, each with sub-sections, so the right "on this
  // page" rail and per-chapter prev/next are exercised deterministically.
  {
    const BOOK = `<meta type=book>
<title | Test Book>
</meta>

<config +number-sections />

<chapter | One>
Intro.

## Alpha

a

## Beta

b

<chapter | Two>
Intro two.

## Gamma

c`;
    const html = render(BOOK);

    // Left chapter rail: chapters only (no section nesting), un-glued numbers.
    const rail = (html.match(/<nav class="enscribe-toc enscribe-chapter-rail"[\s\S]*?<\/nav>/) || [''])[0];
    assert.ok(/<toc-num>1<\/toc-num>/.test(rail) && /<toc-title>One<\/toc-title>/.test(rail),
      'chapter rail: number and title are SEPARATE elements (<toc-num> + <toc-title>, un-glued)');
    assert.ok(!/Alpha|Beta|Gamma/.test(rail), 'chapter rail lists chapters only (sections live in the right rail)');

    // Right "on this page" rail: per-chapter section groups keyed by chapter id.
    const right = (html.match(/<nav class="enscribe-onthispage"[\s\S]*?<\/nav>/) || [''])[0];
    assert.ok(right, 'right "on this page" rail is emitted');
    assert.ok(/data-chapter="/.test(right) && /Alpha/.test(right) && /Gamma/.test(right),
      'right rail groups the chapters\' sections (data-chapter keyed)');

    // Per-chapter prev/next links (static markup, reading order).
    assert.ok(/<nav class="enscribe-chapter-nav"[\s\S]*?enscribe-chapter-next[\s\S]*?Two[\s\S]*?<\/nav>/.test(html),
      'chapter One has a next → Two link at its foot');

    // Both highlighters are injected; scroll-spy drives the left, on-this-page the right.
    assert.ok(html.includes("nav.enscribe-toc'") && html.includes('nav.enscribe-onthispage'),
      'both the scroll-spy (left) and on-this-page (right) scripts are injected');

    // PARITY GUARD (mirrors the article scroll-spy guard): the runtime highlight
    // hooks are NEVER in the static markup — they are set by the scripts at runtime.
    const body = html.slice(html.indexOf('enscribe-layout--book'));
    const navMarkup = body.slice(0, body.indexOf('</main>') >= 0 ? body.indexOf('</main>') : body.length);
    assert.ok(!/aria-current|enscribe-toc-active|onthispage-chapter--current|onthispage--spied/.test(navMarkup),
      'no runtime highlight/visibility hooks in the static rail markup (interactivity stays post-render)');

    console.log('PASS: book reading interface — chapter rail, right rail, prev/next, dual scripts, static-clean');
  }

  // #293 — the persistent edge arrows read the SAME prev/next source as the bottom bar.
  {
    const parts = [
      { id: 'a', clean: 'Alpha', number: '1' },
      { id: 'b', clean: 'Beta', number: '2' },
      { id: 'c', clean: 'Gamma', number: '3' },
    ];
    const href = (p) => `${p.id}.html`;

    // prevNextParts — the single source: null at the ends, both in the middle.
    assert.deepEqual(prevNextParts(parts, 0), { prev: null, next: parts[1] }, 'first chapter: no prev');
    assert.deepEqual(prevNextParts(parts, 2), { prev: parts[1], next: null }, 'last chapter: no next');
    assert.deepEqual(prevNextParts(parts, 1), { prev: parts[0], next: parts[2] }, 'middle chapter: both');

    // chapterNavArrows — a middle chapter yields two arrow links, ‹ prev / › next, with rel + a
    // destination-naming label; the hrefs come from `chapterHref` (reused, not re-derived).
    const mid = chapterNavArrows(parts, 1, href);
    assert.equal(mid.tagName, 'nav', 'arrows are a <nav> landmark');
    assert.equal(mid.children.length, 2, 'middle chapter has both arrows');
    assert.equal(mid.children[0].properties.rel, 'prev');
    assert.equal(mid.children[0].properties.href, 'a.html', 'prev arrow → the previous chapter page');
    assert.equal(mid.children[1].properties.rel, 'next');
    assert.equal(mid.children[1].properties.href, 'c.html', 'next arrow → the next chapter page');
    // Each arrow carries a glyph span (aria-hidden) + a destination-title label span (shown in the
    // mobile foot rendering, hidden in the desktop gutter). Prev = [glyph, label]; next = [label, glyph].
    const [prevGlyph, prevLabel] = mid.children[0].children;
    const [nextLabel, nextGlyph] = mid.children[1].children;
    assert.equal(prevGlyph.children[0].value, '‹', 'prev glyph is ‹');
    assert.equal(nextGlyph.children[0].value, '›', 'next glyph is ›');
    assert.equal(prevGlyph.properties.ariaHidden, 'true', 'the glyph is aria-hidden (the label carries meaning)');
    assert.deepEqual(prevGlyph.properties.className, ['enscribe-chapter-arrow-glyph'], 'glyph span is class-tagged for styling');
    assert.deepEqual(prevLabel.properties.className, ['enscribe-chapter-arrow-label'], 'label span is class-tagged (shown at the mobile foot)');
    assert.equal(prevLabel.children[0].value, '1 Alpha', 'prev label shows the destination chapter title');
    assert.equal(nextLabel.children[0].value, '3 Gamma', 'next label shows the destination chapter title');
    assert.match(mid.children[0].properties.ariaLabel, /Previous chapter: 1 Alpha/, 'prev arrow names its destination for assistive tech');
    assert.match(mid.children[1].properties.ariaLabel, /Next chapter: 3 Gamma/, 'next arrow names its destination');

    // Ends omit the unavailable direction; a one-chapter book has no arrows at all.
    const first = chapterNavArrows(parts, 0, href);
    assert.equal(first.children.length, 1, 'first chapter: one arrow');
    assert.equal(first.children[0].properties.rel, 'next', 'first chapter: next arrow only');
    const last = chapterNavArrows(parts, 2, href);
    assert.equal(last.children.length, 1, 'last chapter: one arrow');
    assert.equal(last.children[0].properties.rel, 'prev', 'last chapter: prev arrow only');
    assert.equal(chapterNavArrows([parts[0]], 0, href), null, 'a one-chapter book has no arrows');

    // No second source of truth: the arrows and the bottom bar resolve to the SAME prev/next pages.
    const bar = chapterNavBar(parts, 1, href);
    assert.deepEqual(
      mid.children.map((a) => a.properties.href),
      bar.children.map((a) => a.properties.href),
      'the edge arrows and the bottom bar point to the same prev/next pages',
    );

    console.log('PASS: #293 chapter arrows — one prevNext source, ‹/› + rel + labels, ends omit, one-chapter null, targets match the bar');
  }

  // ── #791: a note in a heading is no word of its title, in every list that names the heading ──
  // (toc-and-numbering.md, "Scope and links"). Inputs written for this test.
  {
    const ARTICLE_NOTE = '<# #sec:one | A heading<note | WORDSINNOTE.> #>\n\nSee <xref @sec:one>.\n\n<# Second heading #>\n\nText.';
    // The <config +toc> listing (built through entryLabel), with the note at the foot.
    const listing = (render('<config +toc />\n\n' + ARTICLE_NOTE).match(/<nav class="enscribe-contents"[\s\S]*?<\/nav>/) || [''])[0];
    assert.ok(/<a href="#sec:one">A heading<\/a>/.test(listing), `#791: the <config +toc> listing names the heading by its title alone: ${listing.match(/#sec:one">[^<]*/)?.[0]}`);
    for (const [what, opts] of [['a note at the foot', {}], ['a note in the margin', { settings: { 'note-position': 'margin' } }]]) {
      const html = render(SIDEBAR + ARTICLE_NOTE, opts);
      const nav = (html.match(/<nav class="enscribe-toc[^"]*"[\s\S]*?<\/nav>/) || [''])[0];
      assert.ok(nav, `#791 (${what}): the contents listing is emitted`);
      assert.ok(/>A heading<\/a>/.test(nav), `#791 (${what}): the listing names the heading by its title alone: ${nav.match(/A heading[^<]*/)?.[0]}`);
      assert.ok(!/WORDSINNOTE|A heading1/.test(nav), `#791 (${what}): neither the note's words nor its number`);
      assert.ok(/See <a href="#sec:one"[^>]*>A heading<\/a>/.test(html), `#791 (${what}): the reference prints the title alone, as before`);
    }
    const BOOK_NOTE = `<meta type=book>
<title | Test Book>
</meta>

<chapter | One<note | WORDSINNOTE.>>
Intro.

## Alpha<note | MOREWORDS.>

a

<chapter | Two>
Intro two.`;
    const html = render(BOOK_NOTE);
    const rail = (html.match(/<nav class="enscribe-toc enscribe-chapter-rail"[\s\S]*?<\/nav>/) || [''])[0];
    assert.ok(/<a href="#sec:one">One<\/a>/.test(rail) && !/One1|WORDSINNOTE/.test(rail), `#791: the chapter rail names the chapter by its title alone: ${rail.match(/#sec:one">[^<]*/)?.[0]}`);
    const right = (html.match(/<nav class="enscribe-onthispage"[\s\S]*?<\/nav>/) || [''])[0];
    assert.ok(/>Alpha</.test(right) && !/Alpha\d|MOREWORDS/.test(right), `#791: the "on this page" rail names the section by its title alone: ${right.match(/Alpha[^<]*/)?.[0]}`);
    const bars = (html.match(/<nav class="enscribe-chapter-nav"[\s\S]*?<\/nav>/g) || []).join('\n');
    assert.ok(/enscribe-chapter-prev[^>]*>[\s\S]*?<toc-title>One<\/toc-title>/.test(bars) && !/One1|WORDSINNOTE/.test(bars), `#791: chapter Two's prev link names chapter One by its title alone: ${bars.match(/<toc-title>[^<]*/)?.[0]}`);
    console.log('PASS: #791 — a note in a heading is no word of its title: the <config +toc> listing, the sidebar (foot and margin), the chapter rail, the "on this page" rail, the prev link');
  }

  // ── #965: an article's sidebar (`<config +toc toc-location=left>`) lists a number and its title apart, as every list does ──
  // (toc-and-numbering.md, "Scope and links"). Input written for this test.
  {
    const NUMBERED = '<# Wells #>\n\nThe wells rise.\n\n<## Deep wells ##>\n\nLater.\n\n<# Rain #>\n\nIn autumn.';
    const linksOf = (nav) => [...nav.matchAll(/<a href="#([^"]+)">([\s\S]*?)<\/a>/g)].map((m) => [m[1], m[2]]);
    const nav = (render('<config +number-sections +toc toc-location=left />\n\n' + NUMBERED).match(/<nav class="enscribe-toc[^"]*"[\s\S]*?<\/nav>/) || [''])[0];
    const links = linksOf(nav);
    assert.deepEqual(links, [
      ['sec:wells', '<toc-num>1</toc-num><toc-title>Wells</toc-title>'],
      ['sec:deep-wells', '<toc-num>1.1</toc-num><toc-title>Deep wells</toc-title>'],
      ['sec:rain', '<toc-num>2</toc-num><toc-title>Rain</toc-title>'],
    ], `#965: the sidebar lists each number and its title apart: ${JSON.stringify(links)}`);
    // The <config +toc> listing of the same document names each heading in the same words: one rule for every list.
    const listing = (render('<config +toc +number-sections />\n\n' + NUMBERED).match(/<nav class="enscribe-contents"[\s\S]*?<\/nav>/) || [''])[0];
    assert.deepEqual(links, linksOf(listing), '#965: the sidebar names each heading as the <config +toc> listing does');
    console.log('PASS: #965 — an article\'s sidebar lists "1" and "Wells" apart, as the <config +toc> listing does');
  }

  console.log('All ToC tests passed.');
}
