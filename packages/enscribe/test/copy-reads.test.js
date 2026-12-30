// A one-file copy of a website's page reads the page by the one reading, as the built site does (website.md, "One
// reading of a page"; design-website-builds-1.md, branch 3), and every surface routes a link by the page's own run.
//
// Covers:
//   - #1081: in a copy of a page that includes a file, a reference to another page's figure shows that figure's number
//   - the design's question 2 (reply 70): a copy shows the menu's text after the page's item, and the site's footer,
//     with a file the footer includes
//   - #920: on a live website, a link to a place the page being edited has just been given stays on that page
//
// Every case runs the real browser entry in jsdom, and every input is written here. A copy is mounted as its shell
// mounts it: its source, its carried files and its site (mountLiveDocument).

import assert from 'node:assert/strict';
import { JSDOM, VirtualConsole } from 'jsdom';
import { mountLiveDocument, mountLiveShell } from '../src/interpreter/browser.js';
import { buildEnscribePipeline } from '../src/interpreter/index.js';

const BASE = 'https://example.com/w/';
const b64 = (text) => Buffer.from(text, 'utf8').toString('base64');
const carry = (text) => ({ mime: 'text/plain', b64: b64(text) });

function installDom(files = {}, query = '') {
  const vc = new VirtualConsole();
  vc.on('jsdomError', (err) => { if (!/Not implemented/.test(err && err.message)) throw err; });
  const dom = new JSDOM('<!DOCTYPE html><html><body><div id="root"></div></body></html>', { url: BASE + query, virtualConsole: vc });
  dom.window.matchMedia = () => ({ matches: true, addEventListener() {} });
  dom.window.scrollTo = () => {};
  const orig = { window: global.window, document: global.document, location: global.location, history: global.history, fetch: global.fetch, warn: console.warn, error: console.error, info: console.info };
  global.window = dom.window;
  global.document = dom.window.document;
  Object.defineProperty(global, 'location', { value: dom.window.location, configurable: true, writable: true });
  Object.defineProperty(global, 'history', { value: dom.window.history, configurable: true, writable: true });
  const said = [];
  global.fetch = async (url) => {
    const u = new URL(String(url), dom.window.location.href);
    const key = u.href.startsWith(BASE) ? decodeURIComponent(u.href.slice(BASE.length).replace(/[?#].*$/, '')) : u.href;
    if (Object.prototype.hasOwnProperty.call(files, key)) return { ok: true, status: 200, statusText: 'OK', headers: new Headers(), text: async () => files[key] };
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
  return { dom, said, restore };
}

const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const text = (el) => el.textContent.replace(/\s+/g, ' ');
function popTo(dom, search) {
  dom.window.history.pushState(null, '', search);
  dom.window.dispatchEvent(new dom.window.Event('popstate'));
}

// What a site's build gives a copy of its page `paper` (references.json's shape): its pages and targets, its look.
const SITE = {
  slug: 'paper', base: 'https://example.org/site/', folder: '',
  references: {
    pages: { paper: { title: 'Paper', isDerived: false, address: 'paper/' }, about: { title: 'About', isDerived: false, address: 'about/' } },
    targets: { 'fig:heron': { owner: 'about', number: '7', title: 'A heron', type: 'figure' } },
    places: { paper: {}, about: { 'fig:heron': 'about' } },
    linked: {},
  },
  look: { theme: null, variant: null },
};

export async function run() {
  let passed = 0;
  const failures = [];
  const cases = [];
  const kase = (name, fn) => cases.push([name, fn]);

  kase("#1081 — a copy of a page that includes a file shows another page's figure number", async () => {
    const source = '<meta type=article>\n<title | Paper>\n</meta>\n\nSee <xref @fig:heron>.\n\n<include src=inc.emd />\n';
    const { restore } = installDom();
    try {
      const root = document.getElementById('root');
      await mountLiveDocument(root, source, { masterName: 'paper.emd', files: { 'inc.emd': carry('The included words.\n') }, site: SITE });
      await tick();
      assert.match(text(root), /The included words\./, 'the copy holds the included words');
      assert.doesNotMatch(text(root), /\?\?xref/, `the reference resolves:\n${text(root).slice(0, 300)}`);
      assert.match(text(root), /7/, "the reference shows the other page's number");
    } finally { restore(); }
  });

  kase("a copy shows the menu's text after its item, and the site's footer with a file it includes (design question 2)", async () => {
    const source = '<meta type=article>\n<title | Paper>\n</meta>\n\nThe own words of the paper.\n';
    const trailing = buildEnscribePipeline({}).parse('The words after the item in the menu.\n').children;
    const files = {
      '/footer.emd': carry('The footer of the site.\n\n<include src="credits.emd" />\n'),
      '/credits.emd': carry('Photographs by the plover society.\n'),
    };
    const { restore } = installDom();
    try {
      const root = document.getElementById('root');
      await mountLiveDocument(root, source, { masterName: 'paper.emd', files, site: { ...SITE, trailing, footer: 'footer.emd' } });
      await tick();
      assert.match(text(root), /The own words of the paper\. The words after the item in the menu\./, `the menu's text follows the page's words:\n${text(root).slice(0, 300)}`);
      const footer = document.querySelector('.enscribe-site-footer');
      assert.ok(footer, 'the copy has the site footer');
      assert.match(text(footer), /The footer of the site\..*Photographs by the plover society\./, `the footer holds its included words:\n${footer ? text(footer) : ''}`);
    } finally { restore(); }
  });

  kase('#920 — on a live website, a link to a place the edited page has just been given stays on that page', async () => {
    const LIVE = {
      'site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<nav>\n<item src="home.emd" +homepage | Home>\n<item src="about.emd" | About>\n</nav>\n',
      'home.emd': 'The home page.\n',
      'about.emd': '<section #sec:results | Results>\n\nThe results of the count.\n',
    };
    const mounts = [];
    const editor = { mount(el, { value, onChange }) { const h = { el, value, onChange, destroy() {} }; el.textContent = value; mounts.push(h); return h; } };
    const { restore } = installDom(LIVE, '?edit');
    try {
      const root = document.getElementById('root');
      await mountLiveShell(root, 'site.emd', { edit: true, editorFactory: () => editor, editDebounceMs: 5 });
      await tick();
      mounts.at(-1).onChange('The home page.\n\n<section #sec:results | Results>\n\nSee <a href="#sec:results" | the results>.\n');
      await tick(80);
      const preview = root.querySelector('[data-edit-pane="preview"]') ?? root.querySelector('[data-enscribe-content]');
      const link = [...preview.querySelectorAll('a')].find((a) => /the results/.test(a.textContent));
      assert.ok(link, `the preview has the link:\n${preview.innerHTML.slice(0, 400)}`);
      assert.equal(link.getAttribute('href'), '#sec:results', `the link stays on the edited page (${link.getAttribute('href')})`);
    } finally { restore(); }
  });

  for (const [name, fn] of cases) {
    try { await fn(); passed++; console.log(`PASS: ${name}`); } catch (err) { failures.push(`${name}: ${err.message}`); console.log(`FAIL: ${name}\n${err.message}`); }
  }
  console.log(`copy-reads: ${passed}/${cases.length} passed`);
  if (failures.length) throw new Error(`copy-reads: ${failures.length} case(s) failed:\n${failures.join('\n')}`);
}

if (import.meta.url === `file://${process.argv[1]}`) run().catch((e) => { console.error(e.message); process.exit(1); });
