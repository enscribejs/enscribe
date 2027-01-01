// What a reader has opened changes no colour of the chrome (#769; notes/specs/master-document.md, "Site chrome"). The
// visited colour is for a link in the text: a link with a colour of its own keeps it once the reader has opened its page.
//
// In a real browser (Tier 2): a website with a bar (Home, Design, Theming, Guide and a group, Reference, with Aside and
// Figure), built with and without a sidebar, and a website holding a book whose chapters lead on with arrows. On the
// guide page, opened first, by its address, the test takes pictures of the bar, the group's open menu, the sidebar and
// the page's link in its text to Design. From there the reader clicks Design, Theming and Aside in the bar, goes home
// by the brand and comes back by Guide; the same pictures are taken again. The bar, the menu and the sidebar must look
// the same: the brand included, as the home page was not opened before the first pictures. The link in the text must
// look different: it still takes the visited colour. Every theme Enscribe ships gives the visited colour the link's
// own, so the test gives it another, as an author can (`--enscribe-link-visited` on the page's root), before each
// picture. A picture of a chapter's arrows must look the same after the reader has gone to the next chapter by its
// arrow and come back by the other.
//
// A browser hides a visited link's colour from scripts, so the test compares pictures. A browser counts a link as
// visited when the reader opened its page from the same site, so the reader clicks.
//
// Skipped, by the one rule for a test with no browser (#874; delivery-browser.mjs, browserToUse).

import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { browserToUse, openBrowser } from './delivery-browser.mjs';

const CLI = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'enscribe.js');
const WIDTH = 1400, HEIGHT = 700;

const page = (title) => `<meta>\n<title | ${title}>\n</meta>\n\nThe page called ${title}. ${'Some words of the page. '.repeat(30)}\n`;
const NAV = '<nav>\n<item src="home" +homepage | Home>\n<item src="design" | Design>\n<item src="theming" | Theming>\n'
  + '<item src="guide" | Guide>\n<nav-group title="Reference">\n<item src="aside" | Aside>\n<item src="figure" | Figure>\n'
  + '</nav-group>\n</nav>\n';
const words = (n) => `Words of the ${n} chapter, enough to fill a line of text at any width a window has. `.repeat(40);

const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' };
function serve(root) {
  const server = createServer((req, res) => {
    let p = join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (p.startsWith(root) && existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
    if (!p.startsWith(root) || !existsSync(p) || !statSync(p).isFile()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[extname(p)] ?? 'application/octet-stream' });
    res.end(readFileSync(p));
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r(server)));
}
function build(dir) {
  const r = spawnSync(process.execPath, [CLI, 'build', 'site.emd', '-o', 'out'], { cwd: dir, encoding: 'utf8' });
  assert.equal(r.status, 0, `build in ${dir}: ${r.stderr}`);
}

export async function run_tests() {
  const use = await browserToUse();
  if (!use) {
    console.log('SKIP: visited links in a real browser — no browser to run in (#874).');
    console.log('      Human check: on a built website, open two pages from its bar, go home: the bar\'s words keep their grey.');
    return;
  }
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-visited-'));
  let browser = null;
  let server = null;
  try {
    // Two websites with a bar, one with a sidebar too.
    for (const [name, config] of [['bar', ''], ['sidebar', '<config +sidebar />\n\n']]) {
      const site = join(dir, name);
      mkdirSync(site);
      for (const stem of ['home', 'design', 'theming', 'aside', 'figure']) writeFileSync(join(site, `${stem}.emd`), page(stem), 'utf8');
      writeFileSync(join(site, 'guide.emd'), '<meta>\n<title | guide>\n</meta>\n\nSee <a design | the design page>, in the text.\n', 'utf8');
      writeFileSync(join(site, 'site.emd'), `<meta type=website>\n<title | A site>\n</meta>\n\n${config}${NAV}`, 'utf8');
      build(site);
    }
    // A website holding a book of three chapters, with both its lists: in a wide window, arrows beside the text.
    const bookSite = join(dir, 'book');
    mkdirSync(bookSite);
    for (const n of ['first', 'second', 'third']) writeFileSync(join(bookSite, `${n}.emd`), `<# A section #>\n\n${words(n)}\n`, 'utf8');
    writeFileSync(join(bookSite, 'book.emd'), '<meta type=book>\n<title | A book>\n</meta>\n\n'
      + ['first', 'second', 'third'].map((n) => `<chapter src="${n}.emd" | The ${n} chapter>`).join('\n') + '\n', 'utf8');
    writeFileSync(join(bookSite, 'home.emd'), page('home'), 'utf8');
    writeFileSync(join(bookSite, 'site.emd'), '<meta type=website>\n<title | A site>\n</meta>\n\n<nav>\n<item src="home" +homepage | Home>\n'
      + '<item src="book" | The book>\n</nav>\n', 'utf8');
    build(bookSite);

    server = await serve(dir);
    const base = `http://127.0.0.1:${server.address().port}`;
    browser = await openBrowser(use.driver, use.executable);
    const p = await browser.page(false);
    await p.setViewport({ width: WIDTH, height: HEIGHT });
    const faults = [];

    /** Wait until the page at `path` has loaded (a click on a link opens it). */
    const arrived = async (path) => {
      for (let i = 0; i < 800; i++) {
        try {
          const [at, ready] = await p.eval(() => [location.pathname, document.readyState]);
          if (at === path && ready === 'complete') return;
        } catch { /* the page is changing */ }
        await new Promise((r) => setTimeout(r, 25));
      }
      throw new Error(`the page ${path} did not open`);
    };
    /** Click the link `sel` on this page, as a reader does, and wait for its page. */
    const follow = async (sel, path) => {
      const found = await p.eval((s) => { const a = document.querySelector(s); if (!a) return false; a.click(); return true; }, sel);
      if (!found) throw new Error(`no link ${sel} on ${await p.eval(() => location.pathname)}`);
      await arrived(path);
    };
    /** A picture of a part of the page, with a visited colour of its own, the pointer out of the way and any colour
     *  change over. */
    const picture = async (clip) => {
      await p.eval(() => document.fonts.ready.then(() => true));
      await p.eval(() => document.documentElement.style.setProperty('--enscribe-link-visited', 'rgb(200, 0, 0)'));
      await p.mouseMove(WIDTH - 2, HEIGHT - 2);
      await new Promise((r) => setTimeout(r, 400));
      return p.shot(clip);
    };
    const BAR = { x: 0, y: 0, width: WIDTH, height: 56 };
    const SIDEBAR = { x: 0, y: 56, width: 320, height: 320 };
    /** Open the group's menu; the box of its list, to picture. */
    const openMenu = () => p.eval(() => {
      const d = document.querySelector('details.enscribe-site-dropdown');
      if (!d) return null;
      d.open = true;
      const b = d.querySelector('.enscribe-site-dropdown-panel').getBoundingClientRect();
      return { x: Math.floor(b.left), y: Math.floor(b.top), width: Math.ceil(b.width), height: Math.ceil(b.height) };
    });

    for (const name of ['bar', 'sidebar']) {
      const home = `/${name}/out/`;
      const guide = `${home}guide.html`;
      /** The pictures of the guide page. */
      const look = async () => {
        const shots = { 'the bar': await picture(BAR) };
        if (name === 'sidebar') shots['the sidebar'] = await picture(SIDEBAR);
        const link = await p.eval(() => { const b = document.querySelector('.content a[href$="design.html"]')?.getBoundingClientRect(); return b && { x: Math.floor(b.left), y: Math.floor(b.top), width: Math.ceil(b.width), height: Math.ceil(b.height) }; });
        assert.ok(link, `${name}: the guide page's text links to Design`);
        shots['the link in the text'] = await picture(link);
        const menu = await openMenu();
        assert.ok(menu, `${name}: the bar has the group's menu`);
        shots["the group's open menu"] = await picture(menu);
        return shots;
      };
      // The guide page, opened by its address: no page of the site has been opened yet.
      await p.goto(`${base}${guide}`);
      await arrived(guide);
      const before = await look();
      // The reader opens Design, then Theming, then Aside from the group's menu, each from the bar, goes home by the
      // brand, and comes back by Guide.
      await follow('header a[href$="design.html"]', `${home}design.html`);
      await follow('header a[href$="theming.html"]', `${home}theming.html`);
      await follow('header a[href$="aside.html"]', `${home}aside.html`);
      await follow('header a.enscribe-site-brand', home);
      await follow('header a[href$="guide.html"]', guide);
      const after = await look();
      if (before['the link in the text'].equals(after['the link in the text'])) faults.push(`the website with ${name === 'bar' ? 'a bar' : 'a sidebar'}: the link in the text to Design looks the same after the reader has opened Design; it should take the visited colour`);
      for (const part of Object.keys(before).filter((k) => k !== 'the link in the text')) {
        if (!before[part].equals(after[part])) faults.push(`the website with ${name === 'bar' ? 'a bar' : 'a sidebar'}: ${part} looks different after the reader has opened Design, Theming, Aside and the home page`);
      }
    }

    // A book's arrows: to the next chapter and back.
    const chapter = (n) => `/book/out/the-${n}-chapter.html`;
    const ARROWS = { x: 0, y: HEIGHT / 2 - 30, width: WIDTH, height: 60 };
    await p.goto(`${base}${chapter('second')}`);
    await arrived(chapter('second'));
    // Both arrows drawn, inside the band pictured (checkVisibility sees the arrows' box drawn or not).
    const arrowsShown = await p.eval((band) => [...document.querySelectorAll('.enscribe-chapter-arrow')].filter((a) => {
      const b = a.getBoundingClientRect();
      return a.checkVisibility() && b.top >= band.y && b.bottom <= band.y + band.height;
    }).length, ARROWS);
    assert.equal(arrowsShown, 2, `the second chapter draws both arrows beside the text at ${WIDTH} px, in the band pictured`);
    const beforeArrows = await picture(ARROWS);
    await follow('.enscribe-chapter-arrow--next', chapter('third'));
    await follow('.enscribe-chapter-arrow--prev', chapter('second'));
    const afterArrows = await picture(ARROWS);
    if (!beforeArrows.equals(afterArrows)) faults.push("a book's chapter: its arrows look different after the reader has gone to the next chapter by its arrow and come back");

    assert.deepEqual(faults, [], `what a reader has opened changes no colour of the chrome (#769):\n  ${faults.join('\n  ')}`);
    console.log('PASS: visited links — a website\'s bar, its group\'s menu, its sidebar and a book\'s chapter arrows look the same '
      + 'after the reader has opened their pages, and a link in the text takes the visited colour (pictures compared, Tier 2)');
  } finally {
    if (browser) await browser.close();
    if (server) server.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
