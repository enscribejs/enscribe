// A live website reads each page through the one reading of a page (website.md, "One reading of a page";
// design-website-builds-1.md, branch 2), when the page is first shown.
//
// Covers:
//   - #1070: a page that includes no other file reads its own library and table's data
//   - #1076: an <include> in the site's footer is followed
//   - #1082: a page written in the menu says each of its warnings once
//   - #974: a warning about the menu's text after a page's item names the site's main file, at its line
//   - #1104: a warning one of the earliest steps makes about the menu's text is said once
//   - #1095: an edit made on one page shows on another page that includes the edited file
//   - #1095: an edit of a page's own file shows when the reader comes back by the menu's second item for that file
//
// Every case runs the real browser entry in jsdom, with each file served by its full URL path under BASE, and every
// input is written here.

import assert from 'node:assert/strict';
import { JSDOM, VirtualConsole } from 'jsdom';
import { mountLiveShell } from '../src/interpreter/browser.js';

const BASE = 'https://example.com/w/';
const BIB = '@book{k1, author={Doe, Jo}, title={A Title}, publisher={P}, year={2020}}\n';
const CSV = 'minute,temperature\n0,82\n5,71\n';

// A jsdom page at BASE; fetch serves `files` by the URL's path under BASE and records each request; the console's
// warnings and errors are kept, in order.
function installDom(files, query = '', { hold = [] } = {}) {
  const vc = new VirtualConsole();
  vc.on('jsdomError', (err) => { if (!/Not implemented/.test(err && err.message)) throw err; });
  const dom = new JSDOM('<!DOCTYPE html><html><body><div id="root"></div></body></html>', { url: BASE + query, virtualConsole: vc });
  dom.window.matchMedia = () => ({ matches: true, addEventListener() {} });
  const orig = { window: global.window, document: global.document, location: global.location, history: global.history, fetch: global.fetch, warn: console.warn, error: console.error, info: console.info };
  global.window = dom.window;
  global.document = dom.window.document;
  Object.defineProperty(global, 'location', { value: dom.window.location, configurable: true, writable: true });
  Object.defineProperty(global, 'history', { value: dom.window.history, configurable: true, writable: true });
  const requests = [];
  const said = [];
  const scrolls = [];
  dom.window.scrollTo = (...at) => scrolls.push(at.join(','));
  // A file named in `hold` is answered only once the test releases it.
  const waiting = new Map();
  const release = (key) => { waiting.get(key)?.(); waiting.delete(key); };
  global.fetch = async (url) => {
    const u = new URL(String(url), dom.window.location.href);
    const key = u.href.startsWith(BASE) ? decodeURIComponent(u.href.slice(BASE.length).replace(/[?#].*$/, '')) : u.href;
    requests.push(key);
    if (hold.includes(key)) await new Promise((go) => waiting.set(key, go));
    if (Object.prototype.hasOwnProperty.call(files, key)) {
      return { ok: true, status: 200, statusText: 'OK', headers: new Headers(), text: async () => files[key] };
    }
    return { ok: false, status: 404, statusText: 'Not Found', headers: new Headers(), text: async () => '' };
  };
  console.warn = (...a) => said.push(a.join(' '));
  console.error = (...a) => said.push(a.join(' '));
  console.info = (...a) => said.push(a.join(' '));
  const restore = () => {
    global.window = orig.window;
    global.document = orig.document;
    Object.defineProperty(global, 'location', { value: orig.location, configurable: true, writable: true });
    Object.defineProperty(global, 'history', { value: orig.history, configurable: true, writable: true });
    global.fetch = orig.fetch;
    console.warn = orig.warn;
    console.error = orig.error;
    console.info = orig.info;
  };
  return { dom, requests, said, scrolls, release, restore };
}

const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const text = (el) => el.textContent.replace(/\s+/g, ' ');
const content = (root) => root.querySelector('[data-enscribe-content]');
function popTo(dom, search) {
  dom.window.history.pushState(null, '', search);
  dom.window.dispatchEvent(new dom.window.Event('popstate'));
}

export async function run() {
  let passed = 0;
  const failures = [];
  const cases = [];
  const kase = (name, fn) => cases.push([name, fn]);

  kase('#1070 — a page that includes no other file reads its own library and table', async () => {
    const SITE = {
      'site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<nav>\n<item src="home.emd" +homepage | Home>\n</nav>\n',
      'home.emd': 'The home page cites <cite @k1>.\n\n<table csv src=data.csv />\n\n<data>\n<library src=refs.bib />\n</data>\n',
      'refs.bib': BIB,
      'data.csv': CSV,
    };
    const { requests, restore } = installDom(SITE);
    try {
      const root = document.getElementById('root');
      await mountLiveShell(root, 'site.emd');
      await tick();
      assert.doesNotMatch(text(content(root)), /could not load|not loaded|\?\?cite/, `nothing is flagged missing:\n${text(content(root)).slice(0, 400)}`);
      assert.match(text(content(root)), /Doe/, "the page's citation resolves from its library");
      assert.match(content(root).innerHTML, /<td>82<\/td>/, "the page's table shows its rows");
      assert.ok(requests.includes('refs.bib') && requests.includes('data.csv'), "the page's files are fetched");
    } finally { restore(); }
  });

  kase("#1076 — an include in the site's footer is followed", async () => {
    const SITE = {
      'site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<footer src="footer.emd" />\n\n<nav>\n<item src="home.emd" +homepage | Home>\n</nav>\n',
      'home.emd': 'The home page.\n',
      'footer.emd': 'The footer of the site.\n\n<include src="credits.emd" />\n',
      'credits.emd': 'Photographs by the plover society.\n',
    };
    const { said, restore } = installDom(SITE);
    try {
      const root = document.getElementById('root');
      await mountLiveShell(root, 'site.emd');
      await tick();
      const footer = root.querySelector('footer, .enscribe-site-footer');
      assert.ok(footer, 'the site has its footer');
      assert.match(text(footer), /The footer of the site\..*Photographs by the plover society\./, `the footer holds the included words:\n${text(footer)}`);
      assert.doesNotMatch(text(footer), /<include/, 'the include tag is not shown as text');
      assert.ok(!said.some((m) => /unknown tag/.test(m)), `no unknown tag is said:\n${said.join('\n')}`);
    } finally { restore(); }
  });

  kase('#1082 — a page written in the menu says each of its warnings once', async () => {
    const SITE = {
      'site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<nav>\n<item +homepage | Home>\n\nThe home page names <heronry | a colony>.\n\n<table csv src=counts.csv />\n</nav>\n',
    };
    const { said, restore } = installDom(SITE);
    try {
      const root = document.getElementById('root');
      await mountLiveShell(root, 'site.emd');
      await tick();
      assert.match(text(content(root)), /The home page names/, 'the page is shown');
      const about = said.filter((m) => /heronry/.test(m));
      assert.equal(about.length, 1, `the warning about <heronry> is said once:\n${said.join('\n')}`);
      const table = said.filter((m) => /counts\.csv/.test(m));
      assert.equal(table.length, 1, `the warning about the table's file is said once:\n${said.join('\n')}`);
    } finally { restore(); }
  });

  kase("#1104 — a warning one of the earliest steps makes about the menu's text is said once", async () => {
    // The width of a figure with no picture is said by the gate (stage 1.5), which runs before the menu's step.
    const SITE = {
      'site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<nav>\n<item src="home.emd" +homepage | Home>\n\n<fig width=50% | A caption.>\n</nav>\n',
      'home.emd': 'The home page.\n',
    };
    const { said, restore } = installDom(SITE);
    try {
      const root = document.getElementById('root');
      await mountLiveShell(root, 'site.emd');
      await tick();
      assert.match(text(content(root)), /A caption/, "the menu's text is shown on its page");
      const about = said.filter((m) => /sizes a picture/.test(m));
      assert.equal(about.length, 1, `the warning about the figure's width is said once:\n${said.join('\n')}`);
    } finally { restore(); }
  });

  kase("#974 — a warning about the menu's text after a page's item names the site's main file, at its line", async () => {
    const SITE = {
      'site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<nav>\n<item src="home.emd" +homepage | Home>\n\nWords after the item, with <heronry | a colony>.\n</nav>\n',
      'home.emd': 'The home page.\n',
    };
    const { said, restore } = installDom(SITE);
    try {
      const root = document.getElementById('root');
      await mountLiveShell(root, 'site.emd');
      await tick();
      const about = said.filter((m) => /heronry/.test(m));
      assert.equal(about.length, 1, `the warning about <heronry> is said once:\n${said.join('\n')}`);
      assert.match(about[0], /site\.emd:8:/, `it names the site's main file, at the line of the menu's text:\n${about[0]}`);
      assert.doesNotMatch(about[0], /home\.emd/, "it does not name the page's file");
    } finally { restore(); }
  });

  kase('#1095 — an edit made on one page shows on another page that includes the edited file', async () => {
    const SITE = {
      'site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<nav>\n<item src="home.emd" +homepage | Home>\n<item src="about.emd" | About>\n</nav>\n',
      'home.emd': 'The old words of home.\n',
      'about.emd': 'About the site.\n\n<include src=home.emd />\n',
    };
    const mounts = [];
    const editor = { mount(el, { value, onChange }) { const h = { el, value, onChange, destroy() {} }; el.textContent = value; mounts.push(h); return h; } };
    const { dom, restore } = installDom(SITE, '?edit');
    try {
      const root = document.getElementById('root');
      await mountLiveShell(root, 'site.emd', { edit: true, editorFactory: () => editor, editDebounceMs: 5 });
      await tick();
      assert.ok(mounts.length > 0 && /The old words of home/.test(mounts.at(-1).value), 'the editor opens the home page');
      mounts.at(-1).onChange('The new words of home.\n');
      await tick(60);
      popTo(dom, '?page=about&edit');
      await tick(60);
      const page = () => root.querySelector('[data-edit-pane="preview"]') ?? content(root);   // the page, beside the editor's source
      assert.match(text(page()), /About the site\..*The new words of home\./, `the about page shows the edit:\n${text(page()).slice(0, 400)}`);
      assert.doesNotMatch(text(page()), /The old words of home/, 'and not the old words');
    } finally { restore(); }
  });

  kase("a page's assembly warning is said once (the load reads its parts and says nothing)", async () => {
    const SITE = {
      'site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<nav>\n<item src="home.emd" +homepage | Home>\n</nav>\n',
      'home.emd': 'The home page.\n\n<include src=missing.emd />\n',
    };
    const { said, restore } = installDom(SITE);
    try {
      await mountLiveShell(document.getElementById('root'), 'site.emd');
      await tick();
      const about = said.filter((m) => /missing\.emd/.test(m));
      assert.equal(about.length, 1, `the warning about missing.emd is said once:\n${said.join('\n')}`);
    } finally { restore(); }
  });

  // A file the menu names twice is one page, which both items lead to (spec-internal-links.md, "A file is one page"; reply
  // 82 to session 42): an edit of its file shows when the reader comes back to it by the second item.
  kase("#1095 — an edit of a page's own file shows when the reader comes back by the menu's second item for that file", async () => {
    const SITE = {
      'site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<nav>\n<item src="home.emd" +homepage | Home>\n<item src="other.emd" | Other>\n<item src="home.emd" | Again>\n</nav>\n',
      'home.emd': 'The old words of home.\n',
      'other.emd': 'Another page.\n',
    };
    const mounts = [];
    const editor = { mount(el, { value, onChange }) { const h = { el, value, onChange, destroy() {} }; el.textContent = value; mounts.push(h); return h; } };
    const { dom, restore } = installDom(SITE, '?edit');
    try {
      const root = document.getElementById('root');
      await mountLiveShell(root, 'site.emd', { edit: true, editorFactory: () => editor, editDebounceMs: 5 });
      await tick();
      mounts.at(-1).onChange('The new words of home.\n');
      await tick(60);
      popTo(dom, '?page=other&edit');
      await tick(60);
      const menuLink = (words) => [...root.querySelectorAll('.enscribe-site-header a')].find((a) => a.textContent === words);
      const again = menuLink('Again');
      assert.ok(again, 'the menu shows the second item');
      assert.equal(again.getAttribute('href'), menuLink('Home').getAttribute('href'), 'the second item leads to the page the first makes');
      popTo(dom, `${again.getAttribute('href')}&edit`);
      await tick(60);
      const page = () => root.querySelector('[data-edit-pane="preview"]') ?? content(root);
      assert.match(text(page()), /The new words of home\./, `the page the second item leads to shows the edit:\n${text(page()).slice(0, 300)}`);
    } finally { restore(); }
  });

  kase("a footer named from the site's top reads the files it names from its own folder (#1076)", async () => {
    const SITE = {
      'site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<footer src="/parts/footer.emd" />\n\n<nav>\n<item src="home.emd" +homepage | Home>\n</nav>\n',
      'home.emd': 'The home page.\n',
      'parts/footer.emd': 'The footer of the site.\n\n<include src="credits.emd" />\n',
      'parts/credits.emd': 'Photographs by the plover society.\n',
    };
    const { restore } = installDom(SITE);
    try {
      const root = document.getElementById('root');
      await mountLiveShell(root, 'site.emd');
      await tick();
      const footer = root.querySelector('footer, .enscribe-site-footer');
      assert.match(text(footer), /Photographs by the plover society\./, `the footer holds the included words:\n${text(footer)}`);
    } finally { restore(); }
  });

  kase('a read the reader has left, once its file comes, shows nothing and moves nothing', async () => {
    const SITE = {
      'site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<nav>\n<item src="home.emd" +homepage | Home>\n<item src="alpha.emd" | Alpha>\n</nav>\n',
      'home.emd': 'The home page.\n',
      'alpha.emd': 'Alpha cites <cite @k1>.\n\n<data>\n<library src=refs.bib />\n</data>\n',
      'refs.bib': BIB,
    };
    const { dom, scrolls, release, restore } = installDom(SITE, '', { hold: ['refs.bib'] });
    try {
      const root = document.getElementById('root');
      await mountLiveShell(root, 'site.emd');
      await tick();
      popTo(dom, '?page=alpha');   // alpha's read waits for refs.bib
      await tick();
      popTo(dom, '?page=home');    // the reader goes back before it comes
      await tick();
      const before = scrolls.length;
      release('refs.bib');
      await tick(60);
      assert.match(text(content(root)), /The home page\./, 'the home page stays shown');
      assert.doesNotMatch(text(content(root)), /Alpha cites/, "alpha's late read shows nothing");
      assert.equal(scrolls.length, before, `nothing scrolls when the late read ends (${scrolls.slice(before).join(' | ')})`);
    } finally { restore(); }
  });

  for (const [name, fn] of cases) {
    try { await fn(); passed++; console.log(`PASS: ${name}`); } catch (err) { failures.push(`${name}: ${err.message}`); console.log(`FAIL: ${name}\n${err.message}`); }
  }
  console.log(`live-page-reads: ${passed}/${cases.length} passed`);
  if (failures.length) throw new Error(`live-page-reads: ${failures.length} case(s) failed:\n${failures.join('\n')}`);
}

if (import.meta.url === `file://${process.argv[1]}`) run().catch((e) => { console.error(e.message); process.exit(1); });
