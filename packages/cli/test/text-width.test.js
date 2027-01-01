// The text's width (notes/specs/page-columns.md, "The text's width": `text-width` and `wide`; replies 67, 68 and 75).
// `text-width` is the width of a line of text, as a length; `wide` lets the text take each margin in which nothing
// stands, decided for the whole book. In a real browser, at 1600, 1100 and 800 px, and articles on a phone (390 px):
//
// - articles with and without a contents list and margin notes, with `wide`, `text-width` or both, on their own, as a
//   page of a website and in a live folder; and books with both lists, one, none, the combined list and margin notes,
//   with `wide`, `text-width` or neither, on their cover and two chapters (one with sections, one without), on their
//   own pages, on one page, on a website and in the live folder: the text has the width and the place the rule gives,
//   one width and one place on every page and surface, and margin notes stand a gap from the text;
// - a chevron stands beside the text only on a side with a margin in use, in the gap between them;
// - the reader's own "Text width" wins over the author's `text-width`;
// - a `text-width` that is not a length warns and changes nothing;
// - a website's main file sets `text-width` for its pages, a page can set its own, and a page's own theme leaves the
//   site's width as it is;
// - a website's main file sets `wide` for its pages, and a page's own `<config>` can say otherwise (an article's own
//   file, a book's main file); a one-file copy of a page has the page's width (reply 76);
// - the live copy of a website takes its main file's theme, width and `wide`, as the built site does (#993);
// - a page of a website keeps its own theme and width, a book in its main file as an article in its own, `theme=default`
//   too, and shows its own theme alone, not laid over the site's: built, live and as a one-file copy; in the live copy,
//   a move to another page and back shows each page's own (reply 77).
//
// Skipped, by the one rule for a test with no browser (#874; delivery-browser.mjs, browserToUse).

import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { browserToUse, openBrowser } from './delivery-browser.mjs';

const CLI = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'enscribe.js');

// The default theme's sizes, in pixels: the text's width, the page's padding (each side), the gap beside the text, a
// margin a list keeps and one the notes keep (each with its gap), and the text's smallest width.
const TEXT = 712, PAD = 24, PHONE = 480, PHONE_PAD = 16, GAP = 48, LIST = 224 + GAP, NOTES = 288 + GAP, MIN = 428;
const ARROWS_BESIDE = 984;   // page-parts/chapter-arrows.css: from this width a chevron may stand beside the text
const WIDTHS = [1600, 1100, 800, 390];   // a book is looked at down to 800 px: its one column is an article's

// Each kind: its <config> words, the margins it uses (left, right), the margins `wide` gives its text (free), and its
// text's width ('ch' for one measured in the page: 70 characters).
const ARTICLES = {
  'an article, wide': { config: '+wide', left: 0, right: 0, free: 2 * LIST },
  'an article with a contents list, wide': { config: '+toc toc-location=left +wide', left: LIST, right: 0, free: LIST },
  'an article with a contents list on the right, wide': { config: '+toc toc-location=right +wide', left: 0, right: LIST, free: LIST },
  'an article with margin notes, wide': { config: 'note-position=margin +wide', left: 0, right: NOTES, free: LIST, notes: true },
  'an article with a contents list and margin notes, wide': { config: '+toc toc-location=left note-position=margin +wide', left: LIST, right: NOTES, free: 0, notes: true },
  'an article with a contents list on the right and margin notes, wide': { config: '+toc toc-location=right note-position=margin +wide', left: 0, right: NOTES, free: LIST, notes: true },
  'an article, text-width=40rem': { config: 'text-width=40rem', left: 0, right: 0, free: 0, text: 640 },
  'an article, text-width=600px and wide': { config: 'text-width=600px +wide', left: 0, right: 0, free: 2 * LIST, text: 600 },
  'an article, text-width=70ch': { config: 'text-width=70ch', left: 0, right: 0, free: 0, text: 'ch' },
  'an article, text-width=20rem': { config: 'text-width=20rem', left: 0, right: 0, free: 0, text: 320 },
};
const BOOKS = {
  'a book with both lists, wide': { config: '+wide', left: LIST, right: LIST, free: 0 },
  'a book with the chapter list only, wide': { config: 'on-this-page=false +wide', left: LIST, right: 0, free: LIST },
  'a book with the on-this-page list only, wide': { config: 'chapter-nav=false +wide', left: 0, right: LIST, free: LIST },
  'a book with the combined list, wide': { config: '+combined-nav +wide', left: LIST, right: 0, free: LIST },
  'a book with the combined list and no chapter list, wide': { config: '+combined-nav chapter-nav=false +wide', left: 0, right: 0, free: 2 * LIST },
  'a book with its chapter list moved right, wide': { config: 'chapter-nav-side=right on-this-page=false +wide', left: 0, right: LIST, free: LIST },
  'a book with both lists on the left, wide': { config: 'on-this-page-side=left +wide', left: LIST, right: 0, free: LIST },
  'a book with margin notes and both lists, wide': { config: 'note-position=margin +wide', left: LIST, right: NOTES, free: 0, notes: true },
  'a book with no list, wide': { config: 'chapter-nav=false on-this-page=false +wide', left: 0, right: 0, free: 2 * LIST },
  'a book with margin notes and no list, wide': { config: 'chapter-nav=false on-this-page=false note-position=margin +wide', left: 0, right: NOTES, free: LIST, notes: true },
  'a book with no list, wide and text-width=40rem': { config: 'chapter-nav=false on-this-page=false +wide text-width=40rem', left: 0, right: 0, free: 2 * LIST, text: 640 },
  'a book with no list': { config: 'chapter-nav=false on-this-page=false', left: LIST, right: LIST, free: 0 },
  'a book with both lists, text-width=40em': { config: 'text-width=40em', left: LIST, right: LIST, free: 0, text: 640 },
};

const words = (n, k) => `Words of the ${n}, enough to fill a line of text at any width a window has. `.repeat(k);
const note = (n) => `A note.<note | A note of the ${n}, long enough to take two lines in the margin.>`;
const articleBody = (config) => `${config ? `<config ${config} />\n\n` : ''}${words('article', 10)}${note('article')}\n\n`
  + ['First', 'Second', 'Third'].map((t) => `<# ${t} part #>\n\n${words('article', 25)}\n`).join('\n');
const article = (config) => `<meta type=article>\n<title | An article>\n</meta>\n\n${articleBody(config)}`;
// The book's three chapters, each a file of its own (the live folder reads them): the first and the third with
// sections, the second, between them, with none.
const CHAPTERS = [['first', true], ['second', false], ['third', true]];
const chapter = (n, sections) => `${words(`${n} chapter`, 12)}${note(`${n} chapter`)}\n\n`
  + (sections ? `<# A section #>\n\n${words(`${n} chapter`, 30)}\n\n<# Another section #>\n\n${words(`${n} chapter`, 30)}\n` : `${words(`${n} chapter`, 30)}\n`);
const master = (config) => `<meta type=book>\n<title | A book>\n</meta>\n\n<config ${config} />\n\n`
  + CHAPTERS.map(([n]) => `<chapter src="${n}.emd" | The ${n} chapter>`).join('\n') + '\n';
const PAGES = { 'cover': null, 'chapter with sections': 'the-first-chapter', 'chapter without sections': 'the-second-chapter' };

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.emd': 'text/plain', '.svg': 'image/svg+xml' };
const serve = async (root) => {
  const server = createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '');
    let p = join(root, rel);
    if (p.startsWith(root) && existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
    if (!p.startsWith(root) || !existsSync(p) || !statSync(p).isFile()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[extname(p)] ?? 'application/octet-stream' });
    res.end(readFileSync(p));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return server;
};
const build = (cwd, args) => {
  const r = spawnSync(process.execPath, [CLI, 'build', ...args], { cwd, encoding: 'utf8' });
  assert.equal(r.status, 0, `build ${args.join(' ')} in ${cwd}: ${r.stderr}`);
  return r;
};
const stemOf = (name) => name.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** The text (the page's <main>), the first margin note shown, the chevrons drawn beside the text, and the width of 70
 *  characters of the text. */
const measure = () => {
  const box = (el) => { const b = el.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom }; };
  const shown = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const body = document.querySelector('.enscribe-body');
  const note = [...document.querySelectorAll('sidenote')].find((n) => shown(n) && getComputedStyle(n).display !== 'none');
  // A chevron drawn beside the text is taken out of the page's flow; the row at the chapter's foot is in it.
  const arrows = [...document.querySelectorAll('.enscribe-chapter-arrow')]
    .filter((a) => shown(a) && getComputedStyle(a).position !== 'static')
    .map((a) => ({ ...box(a), side: a.classList.contains('enscribe-chapter-arrow--prev') ? 'left' : 'right' }));
  let ch = null;
  if (body) {
    const probe = document.createElement('div');
    probe.style.width = '70ch';
    body.append(probe);
    ch = probe.getBoundingClientRect().width;
    probe.remove();
  }
  return { text: body && shown(body) ? box(body) : null, note: note ? box(note) : null, arrows, ch };
};
const overlaps = (a, b) => a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5;

/** Whether the page has its three columns in a window `w` wide: it uses a margin, and the text keeps its smallest width. */
const threeColumns = (k, w) => k.left + k.right > 0 && w >= k.left + MIN + k.right + 2 * PAD;

/** Where the rule puts the text in a window `w` wide: its left edge and its width. `text` is the text's own width. */
function expected(k, w, text) {
  const pad = w <= PHONE ? PHONE_PAD : PAD;
  const column = text + 2 * pad + k.free;
  if (!threeColumns(k, w)) {
    const box = Math.min(column, w);
    return { left: (w - box) / 2 + pad, width: box - 2 * pad };
  }
  const box = Math.min(k.left + column + k.right, w);
  return { left: (w - box) / 2 + PAD + k.left, width: box - 2 * PAD - k.left - k.right };
}

export async function run_tests() {
  const use = await browserToUse();
  if (!use) {
    console.log('SKIP: text-width in a real browser — no browser to run in (#874).');
    console.log('      Human check: an article with <config +wide /> at 1600 px: its text is 1256 px wide; with '
      + '<config text-width=40rem />, 640 px.');
    return;
  }
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-text-width-'));
  let browser = null;
  let server = null;
  try {
    // Articles: on their own, in a live folder, and as pages of one website.
    const site = join(dir, 'site');
    mkdirSync(site);
    for (const [name, k] of Object.entries(ARTICLES)) {
      const stem = stemOf(name);
      writeFileSync(join(dir, `${stem}.emd`), article(k.config), 'utf8');
      build(dir, [`${stem}.emd`, '-o', `${stem}.html`]);
      build(dir, [`${stem}.emd`, '--live', '-o', `${stem}-live`]);
      writeFileSync(join(site, `${stem}.emd`), `<meta>\n<title | ${name}>\n</meta>\n\n${articleBody(k.config)}`, 'utf8');
    }
    writeFileSync(join(site, 'home.emd'), '<meta>\n<title | home>\n</meta>\n\nThe home page.\n', 'utf8');
    writeFileSync(join(site, 'site.emd'), '<meta type=website>\n<title | A site>\n</meta>\n\n<nav>\n<item src="home" +homepage | Home>\n'
      + Object.keys(ARTICLES).map((name) => `<item src="${stemOf(name)}" | ${stemOf(name)}>`).join('\n') + '\n</nav>\n', 'utf8');
    build(site, ['site.emd', '-o', 'out']);

    // Books: on their own pages, on one page, in a live folder, and as a page of a website.
    for (const [name, k] of Object.entries(BOOKS)) {
      const book = join(dir, stemOf(name));
      const bookSite = join(book, 'site');
      mkdirSync(bookSite, { recursive: true });
      for (const folder of [book, bookSite]) {
        for (const [n, s] of CHAPTERS) writeFileSync(join(folder, `${n}.emd`), chapter(n, s), 'utf8');
        writeFileSync(join(folder, 'book.emd'), master(k.config), 'utf8');
      }
      build(book, ['book.emd', '-o', 'own']);
      build(book, ['book.emd', '--single-page', '--toc', '-o', 'one.html']);
      build(book, ['book.emd', '--live', '-o', 'live']);
      writeFileSync(join(bookSite, 'home.emd'), '<meta>\n<title | home>\n</meta>\n\nThe home page.\n', 'utf8');
      writeFileSync(join(bookSite, 'site.emd'), '<meta type=website>\n<title | A site>\n</meta>\n\n<nav>\n'
        + '<item src="home" +homepage | Home>\n<item src="book" | The book>\n</nav>\n', 'utf8');
      build(bookSite, ['site.emd', '-o', 'out']);
    }

    // A text-width that is not a length: the build warns, and the theme's width stays.
    const bad = {};
    for (const value of ['wide', '80%']) {
      const stem = `bad-${stemOf(value)}`;
      writeFileSync(join(dir, `${stem}.emd`), article(`text-width=${value}`), 'utf8');
      bad[value] = { stem, stderr: build(dir, [`${stem}.emd`, '-o', `${stem}.html`]).stderr };
    }

    // A website whose main file sets the width: a page takes it, and a page that sets its own keeps its own.
    const widthSite = join(dir, 'width-site');
    mkdirSync(widthSite);
    writeFileSync(join(widthSite, 'plain.emd'), `<meta>\n<title | plain>\n</meta>\n\n${words('page', 20)}\n`, 'utf8');
    writeFileSync(join(widthSite, 'own.emd'), `<meta>\n<title | own>\n</meta>\n\n<config text-width=30rem />\n\n${words('page', 20)}\n`, 'utf8');
    writeFileSync(join(widthSite, 'themed.emd'), `<meta>\n<title | themed>\n</meta>\n\n<config theme=tufte />\n\n${words('page', 20)}\n`, 'utf8');
    for (const [n, sections] of CHAPTERS) writeFileSync(join(widthSite, `${n}.emd`), chapter(n, sections), 'utf8');
    writeFileSync(join(widthSite, 'book.emd'), master('text-width=30rem'), 'utf8');
    writeFileSync(join(widthSite, 'site.emd'), '<meta type=website>\n<title | A site>\n</meta>\n\n<config text-width=40rem />\n\n<nav>\n'
      + '<item src="plain" +homepage | Plain>\n<item src="own" | Own>\n<item src="themed" | Themed>\n<item src="book" | The book>\n</nav>\n', 'utf8');
    build(widthSite, ['site.emd', '-o', 'out']);
    build(widthSite, ['site.emd', '--live', '-o', 'live']);

    // A website whose main file sets only a theme: its pages, built and live, have the theme's width, and a page with a
    // theme of its own has its own: an article in its own file, a book in its main file (#993; reply 77).
    const themeSite = join(dir, 'theme-site');
    mkdirSync(themeSite);
    writeFileSync(join(themeSite, 'plain.emd'), `<meta>\n<title | plain>\n</meta>\n\n${words('page', 20)}\n`, 'utf8');
    writeFileSync(join(themeSite, 'themed.emd'), `<meta>\n<title | themed>\n</meta>\n\n<config theme=tufte />\n\n${words('page', 20)}\n`, 'utf8');
    writeFileSync(join(themeSite, 'unthemed.emd'), `<meta>\n<title | unthemed>\n</meta>\n\n<config theme=default />\n\n${words('page', 20)}\n`, 'utf8');
    for (const [n, sections] of CHAPTERS) writeFileSync(join(themeSite, `${n}.emd`), chapter(n, sections), 'utf8');
    writeFileSync(join(themeSite, 'book.emd'), master('theme=tufte'), 'utf8');
    writeFileSync(join(themeSite, 'site.emd'), '<meta type=website>\n<title | A site>\n</meta>\n\n<config theme=compact />\n\n<nav>\n'
      + '<item src="plain" +homepage | Plain>\n<item src="themed" | Themed>\n<item src="unthemed" | Unthemed>\n<item src="book" | The book>\n</nav>\n', 'utf8');
    build(themeSite, ['site.emd', '-o', 'out', '--one-file', 'a-book', '--site-url', 'https://example.org/site/']);
    build(themeSite, ['site.emd', '--live', '-o', 'live']);

    // A website whose main file sets `wide`: each page takes it, unless its own `<config>` says otherwise; a book's own
    // is in its main file. Two sites, as a site holds one book: one whose book says nothing, one whose book turns it off.
    const WIDE_SITE = {
      'wide-site': { bookConfig: 'chapter-nav=false on-this-page=false', book: { left: 0, right: 0, free: 2 * LIST } },
      'wide-site-book-off': { bookConfig: 'chapter-nav=false on-this-page=false wide=false', book: { left: LIST, right: LIST, free: 0 } },
    };
    for (const [folder, { bookConfig }] of Object.entries(WIDE_SITE)) {
      const wideSite = join(dir, folder);
      const articles = folder === 'wide-site';   // the second site holds its book alone
      mkdirSync(wideSite);
      writeFileSync(join(wideSite, 'home.emd'), '<meta>\n<title | home>\n</meta>\n\nThe home page.\n', 'utf8');
      if (articles) {
        writeFileSync(join(wideSite, 'plain.emd'), `<meta>\n<title | plain>\n</meta>\n\n${words('page', 20)}\n`, 'utf8');
        writeFileSync(join(wideSite, 'narrow.emd'), `<meta>\n<title | narrow>\n</meta>\n\n<config wide=false />\n\n${words('page', 20)}\n`, 'utf8');
        writeFileSync(join(wideSite, 'listed.emd'), `<meta>\n<title | listed>\n</meta>\n\n${articleBody('+toc toc-location=left')}`, 'utf8');
      }
      for (const [n, sections] of CHAPTERS) writeFileSync(join(wideSite, `${n}.emd`), chapter(n, sections), 'utf8');
      writeFileSync(join(wideSite, 'book.emd'), master(bookConfig), 'utf8');
      writeFileSync(join(wideSite, 'site.emd'), '<meta type=website>\n<title | A site>\n</meta>\n\n<config +wide />\n\n<nav>\n'
        + '<item src="home" +homepage | Home>\n'
        + (articles ? '<item src="plain" | Plain>\n<item src="narrow" | Narrow>\n<item src="listed" | Listed>\n' : '')
        + '<item src="book" | The book>\n</nav>\n', 'utf8');
      // A one-file copy of a page that takes the site's `wide`, and of one that turns it off.
      const copies = articles ? ['--one-file', 'plain', '--one-file', 'narrow', '--site-url', 'https://example.org/site/'] : [];
      build(wideSite, ['site.emd', '-o', 'out', ...copies]);
      build(wideSite, ['site.emd', '--live', '-o', 'live']);
    }

    server = await serve(dir);
    const port = server.address().port;
    browser = await openBrowser(use.driver, use.executable);
    const p = await browser.page(false);
    const faults = [];
    let looked = 0;
    const near = (a, b) => Math.abs(a - b) <= 1;
    const px = (n) => Math.round(n);

    /** Open a page; in a live folder, wait for its text (and the chapter's own words). */
    const open = async (url, live, want = '') => {
      await p.goto(url);
      if (!live) return;
      await p.waitFor('.enscribe-body', 8000);
      await p.eval(async (w) => {
        for (let i = 0; i < 300; i++) {
          const body = document.querySelector('.enscribe-body');
          if (body && body.textContent.length > 400 && (!w || body.textContent.includes(w))) return;
          await new Promise((r) => setTimeout(r, 20));
        }
      }, want);
      await new Promise((r) => setTimeout(r, 150));
    };

    /** Check one page against the rule; returns what was seen, for the one-place check. */
    const check = (where, k, width, m, { arrows = false, noted = true } = {}) => {
      looked++;
      if (!m.text) { faults.push(`${where}: no text`); return null; }
      const text = k.text === 'ch' ? m.ch : k.text ?? TEXT;
      const want = expected(k, width, text);
      const got = { left: m.text.left, width: m.text.right - m.text.left };
      if (!near(got.left, want.left) || !near(got.width, want.width)) {
        faults.push(`${where}: the text is at ${px(got.left)}, ${px(got.width)} px wide; the rule puts it at ${px(want.left)}, ${px(want.width)} px wide`);
      }
      const three = threeColumns(k, width);
      if (k.notes && noted && three) {
        if (!m.note) faults.push(`${where}: no margin note shown`);
        else if (!near(m.note.left - m.text.right, GAP)) faults.push(`${where}: the note stands ${px(m.note.left - m.text.right)} px from the text, not ${GAP}`);
      }
      if (arrows) {
        const sides = three && width >= ARROWS_BESIDE ? ['left', 'right'].filter((s) => k[s] > 0) : [];
        const drawn = m.arrows.map((a) => a.side).sort();
        if (drawn.join() !== sides.join()) faults.push(`${where}: chevrons drawn on ${drawn.join(' and ') || 'no side'}; the rule draws them on ${sides.join(' and ') || 'no side'}`);
        for (const a of m.arrows) {
          // A chevron stands in the gap between the text and its side's margin, clear of both.
          const inGap = a.side === 'left' ? a.right <= m.text.left + 0.5 && a.left >= m.text.left - GAP - 0.5
            : a.left >= m.text.right - 0.5 && a.right <= m.text.right + GAP + 0.5;
          if (!inGap) faults.push(`${where}: the ${a.side} chevron stands at ${px(a.left)}–${px(a.right)}, not in the gap beside the text (${px(m.text.left)}–${px(m.text.right)})`);
        }
      }
      return got;
    };
    /** One width and one place on every page and surface of a kind. */
    const onePlace = (name, width, seen) => {
      const [first, ...rest] = seen.filter(([, g]) => g);
      for (const [where, g] of rest) {
        if (!near(g.left, first[1].left) || !near(g.width, first[1].width)) {
          faults.push(`${name}, ${width} px: the text is at ${px(g.left)}, ${px(g.width)} px wide ${where}, at ${px(first[1].left)}, ${px(first[1].width)} px wide ${first[0]}`);
        }
      }
    };

    for (const width of WIDTHS) {
      await p.setViewport({ width, height: 900 });
      for (const [name, k] of Object.entries(ARTICLES)) {
        const stem = stemOf(name);
        const seen = [];
        for (const [surface, url] of Object.entries({
          'on its own': pathToFileURL(join(dir, `${stem}.html`)).href,
          'on a website': pathToFileURL(join(site, 'out', `${stem}.html`)).href,
          'in a live folder': `http://127.0.0.1:${port}/${stem}-live/`,
        })) {
          await open(url, surface === 'in a live folder');
          seen.push([surface, check(`${name}, ${surface}, ${width} px`, k, width, await p.eval(measure))]);
        }
        onePlace(name, width, seen);
      }
      for (const [name, k] of Object.entries(BOOKS)) {
        if (width < 800) continue;
        const rel = stemOf(name);
        // A book keeps its own width on a website too, as an article does (page-columns.md, "The text's width"; reply 77).
        const seen = [];
        for (const [page, chapterStem] of Object.entries(PAGES)) {
          const urls = {
            'on its own pages': pathToFileURL(join(dir, rel, 'own', `${chapterStem ?? 'index'}.html`)).href,
            'on a website': pathToFileURL(join(dir, rel, 'site', 'out', chapterStem ? `${chapterStem}.html` : 'book.html')).href,
            'in the live folder': `http://127.0.0.1:${port}/${rel}/live/${chapterStem ? `?chapter=${chapterStem}` : ''}`,
          };
          if (chapterStem === 'the-first-chapter') urls['on one page'] = pathToFileURL(join(dir, rel, 'one.html')).href;
          for (const [surface, url] of Object.entries(urls)) {
            const live = surface === 'in the live folder';
            await open(url, live, chapterStem ? `Words of the ${chapterStem.split('-')[1]} chapter` : '');
            const where = `${name}, ${page}, ${surface}`;
            const between = chapterStem === 'the-second-chapter' && surface !== 'on one page';
            // The cover holds no note; each chapter marks one.
            seen.push([where, check(`${where}, ${width} px`, k, width, await p.eval(measure), { arrows: between, noted: chapterStem !== null })]);
          }
        }
        onePlace(name, width, seen);
      }
    }

    // The reader's own text width wins over the author's.
    await p.setViewport({ width: 1600, height: 900 });
    await p.goto(pathToFileURL(join(dir, `${stemOf('an article, text-width=40rem')}.html`)).href);
    const reader = await p.eval(() => {
      document.documentElement.style.setProperty('--enscribe-content-width', '600px');
      const b = document.querySelector('.enscribe-body').getBoundingClientRect();
      return b.width;
    });
    looked++;
    if (!near(reader, 600 - 2 * PAD)) faults.push(`the reader's text width of 600 px gives a text ${px(reader)} px wide over the author's 40rem, not ${600 - 2 * PAD}`);

    // A text-width that is not a length warns and changes nothing.
    for (const [value, { stem, stderr }] of Object.entries(bad)) {
      if (!/text-width/.test(stderr) || !/not a recognized value/.test(stderr)) faults.push(`text-width=${value}: the build says nothing of the setting (${stderr.trim().slice(0, 200) || 'no message'})`);
      await p.goto(pathToFileURL(join(dir, `${stem}.html`)).href);
      const m = await p.eval(measure);
      looked++;
      if (!m.text || !near(m.text.right - m.text.left, TEXT)) faults.push(`text-width=${value}: the text is ${m.text ? px(m.text.right - m.text.left) : 'not'} px wide, not the theme's ${TEXT}`);
    }

    // A website's main file sets the width of its pages; a page's own width wins on that page, and a page's own theme
    // does not change the site's width.
    // The same, and a website that sets only a theme, in the live copy too (#993).
    // Each page: its name, its file on the built site, its address in the live copy, and its text's width.
    const TUFTE = 672 - 2 * PAD;   // tufte's text, 42rem
    const sitePages = [
      ['a website with text-width=40rem in its main file', 'width-site', [
        ['the page plain', 'index.html', 'page=plain', 640], ['the page own', 'own.html', 'page=own', 480],
        ['the page themed', 'themed.html', 'page=themed', 640],
        ['a chapter of a book with its own text-width=30rem', 'the-second-chapter.html', 'page=a-book&chapter=the-second-chapter', 480]]],
      ['a website with theme=compact in its main file', 'theme-site', [
        ['the page plain', 'index.html', 'page=plain', 640 - 2 * PAD], ['the page themed', 'themed.html', 'page=themed', TUFTE],
        ['the page unthemed, with theme=default', 'unthemed.html', 'page=unthemed', TEXT],
        ['a chapter of a book with its own theme=tufte', 'the-second-chapter.html', 'page=a-book&chapter=the-second-chapter', TUFTE]]],
    ];
    const lookOf = () => { const t = document.querySelector('.enscribe-body p'); return t ? `${getComputedStyle(t).fontSize} on ${getComputedStyle(document.body).backgroundColor}` : null; };
    const looks = {};
    for (const [name, folder, pages] of sitePages) {
      for (const [page, file, query, want] of pages) {
        for (const live of [false, true]) {
          await open(live ? `http://127.0.0.1:${port}/${folder}/live/?${query}` : pathToFileURL(join(dir, folder, 'out', file)).href, live,
            page.includes('chapter') ? 'Words of the second chapter' : 'Words of the page');
          const m = await p.eval(measure);
          looks[`${folder}: ${page}${live ? ', live' : ''}`] = await p.eval(lookOf);
          looked++;
          if (!m.text || !near(m.text.right - m.text.left, want)) faults.push(`${name}, ${page}${live ? ', live' : ''}: the text is ${m.text ? px(m.text.right - m.text.left) : 'not'} px wide, not ${want}`);
        }
      }
    }
    // A page with its own theme shows that theme alone: the tufte article and the tufte book, built and live, have one
    // text size and one background, tufte's, not compact's laid under it.
    const tufteLooks = Object.entries(looks).filter(([k]) => k.startsWith('theme-site') && /tufte|themed/.test(k) && !/unthemed/.test(k));
    for (const [k, v] of tufteLooks) {
      if (v !== tufteLooks[0][1]) faults.push(`a website with theme=compact in its main file: ${k} looks ${v}, ${tufteLooks[0][0]} ${tufteLooks[0][1]}: a page's own theme shows alone`);
    }
    if (tufteLooks[0][1] === looks['theme-site: the page plain']) faults.push(`a website with theme=compact in its main file: a page with its own theme=tufte looks as a page with none (${looks['theme-site: the page plain']})`);
    // In the live copy, a move from the book's page to a page with none of its own, and back, shows each page's look.
    const liveText = async (want) => {
      for (let i = 0; i < 400; i++) {
        if (await p.eval((w) => (document.querySelector('.enscribe-body')?.textContent ?? '').includes(w), want).catch(() => false)) return;
        await new Promise((r) => setTimeout(r, 25));
      }
    };
    await open(`http://127.0.0.1:${port}/theme-site/live/?page=a-book&chapter=the-second-chapter`, true, 'Words of the second chapter');
    await p.eval(() => document.querySelector('header a[href*="page=plain"]').click());
    await liveText('Words of the page');
    await new Promise((r) => setTimeout(r, 150));
    const away = await p.eval(measure);
    await p.eval(() => history.back());
    await liveText('Words of the second chapter');
    await new Promise((r) => setTimeout(r, 150));
    const back = await p.eval(measure);
    looked += 2;
    if (!away.text || !near(away.text.right - away.text.left, 640 - 2 * PAD)) faults.push(`the live copy of a website with theme=compact: from the tufte book's page to the page plain, the text is ${away.text ? px(away.text.right - away.text.left) : 'not'} px wide, not ${640 - 2 * PAD}`);
    if (!back.text || !near(back.text.right - back.text.left, TUFTE)) faults.push(`the live copy of a website with theme=compact: back to the tufte book's page, the text is ${back.text ? px(back.text.right - back.text.left) : 'not'} px wide, not ${TUFTE}`);
    // A one-file copy of the book's page keeps the book's theme too.
    await open(`${pathToFileURL(join(themeSite, 'out', 'book.one-file.html')).href}?chapter=the-second-chapter`, true, 'Words of the second chapter');
    const copy = await p.eval(measure);
    looked++;
    if (!copy.text || !near(copy.text.right - copy.text.left, TUFTE)) faults.push(`a website with theme=compact in its main file, a one-file copy of the book with its own theme=tufte, its second chapter: the text is ${copy.text ? px(copy.text.right - copy.text.left) : 'not'} px wide, not ${TUFTE}`);

    // A website's main file sets `wide` for its pages; a page's own `<config>` says otherwise on that page.
    for (const [folder, { book }] of Object.entries(WIDE_SITE)) {
      const out = join(dir, folder, 'out');
      const pages = {
        'the page plain': [pathToFileURL(join(out, 'plain.html')).href, { left: 0, right: 0, free: 2 * LIST }],
        'a one-file copy of the page plain': [pathToFileURL(join(out, 'plain.one-file.html')).href, { left: 0, right: 0, free: 2 * LIST }, true],
        'the page narrow, with wide=false': [pathToFileURL(join(out, 'narrow.html')).href, { left: 0, right: 0, free: 0 }],
        'a one-file copy of the page narrow': [pathToFileURL(join(out, 'narrow.one-file.html')).href, { left: 0, right: 0, free: 0 }, true],
        'the page listed, with a contents list on the left': [pathToFileURL(join(out, 'listed.html')).href, { left: LIST, right: 0, free: LIST }],
        [`a chapter of the book, with <config ${WIDE_SITE[folder].bookConfig}>`]: [pathToFileURL(join(out, 'the-second-chapter.html')).href, book],
      };
      // The live copy of the site (#993).
      const live = `http://127.0.0.1:${port}/${folder}/live/`;
      Object.assign(pages, {
        'the page plain, live': [`${live}?page=plain`, { left: 0, right: 0, free: 2 * LIST }, true],
        'the page narrow, with wide=false, live': [`${live}?page=narrow`, { left: 0, right: 0, free: 0 }, true],
        'the page listed, with a contents list on the left, live': [`${live}?page=listed`, { left: LIST, right: 0, free: LIST }, true],
        [`a chapter of the book, with <config ${WIDE_SITE[folder].bookConfig}>, live`]: [`${live}?page=a-book&chapter=the-second-chapter`, book, true],
      });
      for (const [page, [url, k, isLive]] of Object.entries(pages)) {
        if (folder !== 'wide-site' && !page.startsWith('a chapter')) continue;
        await open(url, isLive, !isLive ? '' : page.startsWith('a chapter') ? 'Words of the second chapter' : page.includes('listed') ? 'Words of the article' : 'Words of the page');
        check(`a website with wide in its main file (${folder}), ${page}, 1600 px`, k, 1600, await p.eval(measure));
      }
    }

    assert.deepEqual(faults, [], `the text's width, with text-width and wide:\n  ${faults.join('\n  ')}`);
    console.log(`PASS: text-width — ${Object.keys(ARTICLES).length} kinds of article and ${Object.keys(BOOKS).length} of book, `
      + `with wide, text-width or both, on every surface at ${WIDTHS.join(', ')} px (books down to 800; ${looked} pages looked at): `
      + 'the text has the width and the place the rule gives, one place on every page, a chevron only in the gap beside a '
      + 'margin in use; the reader\'s width wins, a bad value warns and changes nothing, and a website\'s main file sets its '
      + 'pages\' width, over a page\'s own theme, and wide, which a page\'s own <config> can turn off; a page of a website, '
      + 'a book as an article, keeps its own theme and width, built, live and copied, and shows its own theme alone (Tier 2)');
  } finally {
    if (browser) await browser.close();
    if (server) server.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await run_tests();
