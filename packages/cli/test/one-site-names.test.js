// One site, made both ways, for its pages' names (design-one-site-maker-1.md, step 2, `site-names-once`; rows 1 to 4 and
// 7 of its section 2): the built site, the live site and a one-file copy give every page the same name, and say each
// fact about a name in one sentence, once, with its kind.
//
// SHORT-LIVED FORM: these rows belong in session 29's `one-site-both-ways.test.js` (step 1, `site-footer-once`), which
// was not on `main` when this step was built. Its harness is copied here (writeSite, invoke, installDom, surfaces) and
// changed only where a row needs its own pages; when step 1 is on `main`, the two are joined: these SITES and ASPECTS
// go into that file, and this file goes.
//
// The surfaces, each made as an author makes it:
//   - built: `enscribe build site.emd -o built --site-url … --one-file home`, its home page read as HTML;
//   - copy: that build's one-file copy of the home page, mounted as its shell mounts it, in jsdom;
//   - live: `enscribe build site.emd --live -o live`, mounted as the live folder's page mounts it, in jsdom, reading
//     each file from the folder; mounted again at each route a row visits;
//   - the live folder's build, which names no page (it runs none), so says nothing of a name.
// A page's name is what a link to it by its name, `<a name>`, leads to: on the built site and the copy, the page's
// file; on the live site, its route, which the menu's entry for the page leads to too. A name no page has leads
// nowhere on any surface. The address a link is written with is each surface's own (`nf.html`, `?page=…`), by design
// (the design's row 9), so a link is compared by the page it leads to.
//
// Every input below was written for this test.
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { JSDOM, VirtualConsole } from 'jsdom';
import { run } from '../src/cli.js';
import { mountLiveShell, mountLiveDocument } from '../../enscribe/src/interpreter/browser.js';

const SITE_URL = 'https://example.org/site/';
const LIVE_URL = 'https://example.com/live/';
// A picture of one pixel, for a figure.
const ONE_PIXEL_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const page = (title, body, more = '') => `<meta type=article${more}>\n<title | ${title}>\n</meta>\n\n${body}\n`;
const LONG_TITLE = 'A long account of the spring count of plovers and herons and egrets along the river mouth, with notes on '
  + 'the weather, the tides, the nests we found, the nests we lost, and the birds that came back to the marsh after the long storm';

// ── The sites. Each is a home page and the pages of its menu (`nav`: each item's file and label); `names`: the name each
// page's file must have on every surface; `nowhere`: names no page has; `says`: each sentence every surface that names
// pages says once, with its kind, about the page in `file`; `xrefs`: a cross-reference from the home page, and the
// chapter page its target stands on. ──
const SITES = [
  {
    name: 'a page titled "Not Found" (#1124)',
    files: { 'nf.emd': page('Not Found', 'A page of my own, about the birds we did not find.') },
    nav: [['nf.emd', 'Lost birds']],
    names: { 'home.emd': 'home', 'nf.emd': 'not-found-2' },
    nowhere: ['not-found'],
    says: [{ file: 'nf.emd', kind: 'page-name:taken',
      sentence: 'the site\'s "page not found" page has the name "not-found" already: this page is named "not-found-2". To choose another name, give it a <meta slug> or another title.' }],
  },
  {
    name: 'a <meta slug> written another way',
    files: { 'pinned.emd': page('Pinned', 'A page with a fixed name.', ' slug="Foo_Bar"') },
    nav: [['pinned.emd', 'Pinned']],
    names: { 'home.emd': 'home', 'pinned.emd': 'foo-bar' },
    nowhere: [],
    says: [{ file: 'pinned.emd', kind: 'page-name:written',
      sentence: 'its <meta slug="Foo_Bar"> gives the name "foo-bar": a name keeps lower-case letters and digits, with a hyphen between words. Link to the page as <a foo-bar>.' }],
  },
  {
    name: 'two pages that want one name',
    files: { 'a.emd': page('Same Title', 'The first page.'), 'b.emd': page('Same Title', 'The second page.') },
    nav: [['a.emd', 'First'], ['b.emd', 'Second']],
    names: { 'home.emd': 'home', 'a.emd': 'same-title', 'b.emd': 'same-title-2' },
    nowhere: [],
    says: [{ file: 'b.emd', kind: 'page-name:taken',
      sentence: 'the page "a.emd" has the name "same-title" already: this page is named "same-title-2". To choose another name, give it a <meta slug> or another title.' }],
  },
  {
    name: 'a title too long for a name',
    files: { 'long.emd': page(LONG_TITLE, 'A page with a long title.') },
    nav: [['long.emd', 'The long count']],
    names: { 'home.emd': 'home', 'long.emd': 'a-long-account-of-the-spring-count-of-plovers-and-herons-and-egrets-along-the' },
    nowhere: [],
    says: [{ file: 'long.emd', kind: 'page-name:cut',
      sentence: '"A long account of the spring count of pl…" is too long for a name: its page is named "a-long-account-of-the-spring-count-of-plovers-and-herons-and-egrets-along-the". To choose another name, give the page a <meta slug>.' }],
  },
  {
    name: 'a book kept in its own file whose chapter shares its name (#1125)',
    files: {
      'thesis.emd': '<meta type=book>\n<title | A thesis>\n</meta>\n\n<chapter | Thesis>\n\nThe chapter that holds the figure.\n\n'
        + '<fig #fig:x src="heron.png" | A heron.>\n',
      'heron.png': Buffer.from(ONE_PIXEL_PNG, 'base64'),
    },
    nav: [['thesis.emd', 'Thesis']],
    names: { 'home.emd': 'home', 'thesis.emd': 'a-thesis' },
    nowhere: [],
    says: [],
    home: 'See <xref @fig:x>.',
    xrefs: [{ target: 'fig:x', book: 'thesis.emd', chapter: 'thesis-2' }],
  },
];

/** Write a site in a folder of its own: its home page, with a link to each name of the row and its own text; the row's
 *  files; and its main file, whose menu lists the home page and the row's pages. Its main file's path. */
function writeSite(site) {
  const top = mkdtempSync(join(tmpdir(), 'enscribe-one-site-names-'));
  const dir = join(top, 'site');
  mkdirSync(dir);
  const links = [...Object.values(site.names), ...site.nowhere].map((name) => `<a ${name} | the name ${name}>`).join('\n\n');
  writeFileSync(join(dir, 'home.emd'), page('Home', `Words on the home page.\n\n${links}\n\n${site.home ?? ''}`));
  for (const [name, text] of Object.entries(site.files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  writeFileSync(join(dir, 'site.emd'), '<meta type=website>\n<title | A site>\n</meta>\n\n'
    + `<nav>\n<item src="home.emd" +homepage | Home>\n${site.nav.map(([src, label]) => `<item src="${src}" | ${label}>`).join('\n')}\n</nav>\n`);
  return { dir, main: join(dir, 'site.emd') };
}

/** Run the command in this process; what it writes on its error stream. */
function invoke(argv) {
  const out = []; const err = [];
  const code = run(argv, { stdout: { write: (s) => out.push(s) }, stderr: { write: (s) => err.push(s) } });
  return { code, said: err.join('') };
}

// ── Reading what a surface shows. ──
/** The file of the site's folder a built address leads to (`nf.html` → `nf`, `deep/` → `deep/index`), and its place. */
const builtFileOf = (href) => {
  const [path, hash = null] = href.split('#');
  const file = path.replace(/^(?:\.\.?\/)+/, '').replace(/\/$/, '/index').replace(/\.html$/, '') || 'index';
  return { file, hash };
};
/** Where each `<a name>` of the home page leads, by the name: null for a link that leads nowhere (the build drops its
 *  address and marks it), else the address. */
function nameLinks(doc, names) {
  const out = {};
  for (const name of names) {
    const a = [...doc.querySelectorAll('a')].find((el) => el.textContent.trim() === `the name ${name}`);
    out[name] = !a ? 'missing' : !a.getAttribute('href') || a.classList.contains('xref-error') ? null : a.getAttribute('href');
  }
  return out;
}
/** Where each cross-reference of the home page leads: its address. */
const xrefLinks = (doc, targets) => Object.fromEntries(targets.map((t) => [t, doc.querySelector(`a[href$="#${t}"]`)?.getAttribute('href') ?? null]));
/** The live menu's route for each label (`?page=…`). */
const menuRoutes = (doc) => Object.fromEntries([...doc.querySelectorAll('a[href^="?page="]')].map((a) => [a.textContent.trim(), a.getAttribute('href')]));
const routeOf = (href) => new URLSearchParams(String(href).replace(/^[^?]*\?/, '').replace(/#.*$/, ''));

/** What a surface says of names: each line of its output with a kind of `page-name`, and the file each line is about
 *  (the command lists a message under its file's name; a page's console names it before ` — `). */
function nameLines(said) {
  const lines = said.split('\n');
  const out = [];
  let heading = null;
  for (const line of lines) {
    if (line && !/^\s/.test(line) && !line.startsWith('[enscribe]')) heading = line.trim();
    if (!/page-name/.test(line) || /^\s*\d+ × /.test(line)) continue;
    const live = line.match(/^\[enscribe\] (.*?) — /);
    out.push({ line: line.trim(), file: live ? live[1] : heading });
  }
  return out;
}
/** Whether a line says its message with this kind: the command prints `… taken page-name` (in columns, so with one space
 *  or more between), a page `… [page-name:taken]`. */
const withKind = (line, kind) => line.includes(`[${kind}]`) || new RegExp(`\\s${kind.split(':').reverse().join('\\s+')}\\s*$`).test(line);

// ── jsdom, as a browser for the live page and the copy (as one-site-both-ways.test.js installs it). ──
function installDom(url, fetchFile) {
  const vc = new VirtualConsole();
  vc.on('jsdomError', (err) => { if (!/Not implemented/.test(err && err.message)) throw err; });
  const dom = new JSDOM('<!DOCTYPE html><html><head></head><body><div id="root"></div></body></html>', { url, virtualConsole: vc });
  dom.window.matchMedia = () => ({ matches: true, addEventListener() {} });
  dom.window.scrollTo = () => {};
  const orig = { window: global.window, document: global.document, location: global.location, history: global.history, fetch: global.fetch, warn: console.warn, error: console.error, info: console.info, log: console.log };
  global.window = dom.window;
  global.document = dom.window.document;
  Object.defineProperty(global, 'location', { value: dom.window.location, configurable: true, writable: true });
  Object.defineProperty(global, 'history', { value: dom.window.history, configurable: true, writable: true });
  global.fetch = async (u) => {
    const text = fetchFile(new URL(String(u), dom.window.location.href));
    return text == null
      ? { ok: false, status: 404, statusText: 'Not Found', headers: new Headers(), text: async () => '' }
      : { ok: true, status: 200, statusText: 'OK', headers: new Headers(), text: async () => text, arrayBuffer: async () => Buffer.from(text) };
  };
  const said = [];
  for (const k of ['warn', 'error', 'info', 'log']) console[k] = (...a) => said.push(a.join(' '));
  const restore = () => {
    global.window = orig.window;
    global.document = orig.document;
    Object.defineProperty(global, 'location', { value: orig.location, configurable: true, writable: true });
    Object.defineProperty(global, 'history', { value: orig.history, configurable: true, writable: true });
    global.fetch = orig.fetch;
    for (const k of ['warn', 'error', 'info', 'log']) console[k] = orig[k];
  };
  return { dom, said, restore };
}

/** The surfaces of one site: where each name and cross-reference leads on each, and what each says. */
async function surfaces(site) {
  const { dir, main } = writeSite(site);
  const builtDir = join(dir, '..', 'built');
  const liveDir = join(dir, '..', 'live');
  const built = invoke(['build', main, '-o', builtDir, '--site-url', SITE_URL, '--one-file', 'home']);
  const liveBuild = invoke(['build', main, '--live', '-o', liveDir]);
  assert.equal(built.code, 0, `${site.name}: the site builds:\n${built.said}`);
  assert.equal(liveBuild.code, 0, `${site.name}: the live folder builds:\n${liveBuild.said}`);
  const names = [...Object.values(site.names), ...site.nowhere];
  const targets = (site.xrefs ?? []).map((x) => x.target);
  const out = {};

  // Built: the home page, at the site's top; a link leads to a file of the built site.
  const home = new JSDOM(readFileSync(join(builtDir, 'index.html'), 'utf8')).window.document;
  out.built = {
    names: Object.fromEntries(Object.entries(nameLinks(home, names)).map(([n, href]) => [n, href && href !== 'missing' ? builtFileOf(href).file : href])),
    xrefs: Object.fromEntries(Object.entries(xrefLinks(home, targets)).map(([t, href]) => [t, href && builtFileOf(href)])),
    holds: (file, id) => existsSync(join(builtDir, `${file}.html`)) && new JSDOM(readFileSync(join(builtDir, `${file}.html`), 'utf8')).window.document.getElementById(id) != null,
    said: built.said,
  };

  // The copy: its source, carried files and site, mounted as its shell mounts it; a link leads to a published address.
  const shell = new JSDOM(readFileSync(join(builtDir, 'home.html'), 'utf8')).window.document;
  const json = (id) => { const el = shell.getElementById(id); return el ? JSON.parse(el.textContent) : undefined; };
  const source = shell.getElementById('enscribe-source').content.textContent;
  {
    const { dom, said, restore } = installDom(SITE_URL, () => null);
    try {
      await mountLiveDocument('#root', source, { masterName: 'home.emd', files: json('enscribe-files'), site: json('enscribe-site') });
      const doc = dom.window.document;
      const published = (href) => builtFileOf(new URL(href, SITE_URL).pathname.slice(new URL(SITE_URL).pathname.length) + (href.includes('#') ? `#${href.split('#')[1]}` : ''));
      out.copy = {
        names: Object.fromEntries(Object.entries(nameLinks(doc, names)).map(([n, href]) => [n, href && href !== 'missing' ? published(href).file : href])),
        xrefs: Object.fromEntries(Object.entries(xrefLinks(doc, targets)).map(([t, href]) => [t, href && published(href)])),
        said: said.join('\n'),
      };
    } finally { restore(); }
  }

  // Live: the live folder's main file, mounted at a route; each file read from the live folder, as a server gives it.
  const fromLive = (url) => {
    if (!url.href.startsWith(LIVE_URL)) return null;
    const file = join(liveDir, decodeURIComponent(url.pathname.slice(new URL(LIVE_URL).pathname.length)));
    return file.startsWith(liveDir) && existsSync(file) ? readFileSync(file, 'utf8') : null;
  };
  const livePage = new JSDOM(readFileSync(join(liveDir, 'index.html'), 'utf8')).window.document;
  const carriedJson = (id) => { const el = livePage.getElementById(id); return el ? JSON.parse(el.textContent) : undefined; };
  const opts = { pages: carriedJson('enscribe-pages'), ...(carriedJson('enscribe-held') ? { held: carriedJson('enscribe-held') } : {}) };
  const mountAt = async (route, look) => {
    const { dom, said, restore } = installDom(`${LIVE_URL}${route}`, fromLive);
    try {
      await mountLiveShell('#root', 'site.emd', opts);
      return { got: look(dom.window.document), said: said.join('\n') };
    } finally { restore(); }
  };
  {
    const { got, said } = await mountAt('', (doc) => ({ names: nameLinks(doc, names), xrefs: xrefLinks(doc, targets), menu: menuRoutes(doc) }));
    out.live = {
      names: Object.fromEntries(Object.entries(got.names).map(([n, href]) => [n, href && href !== 'missing' ? routeOf(href).get('page') : href])),
      xrefs: Object.fromEntries(Object.entries(got.xrefs).map(([t, href]) => [t, href && { page: routeOf(href).get('page'), chapter: routeOf(href).get('chapter'), hash: href.split('#')[1] ?? null }])),
      menu: got.menu,
      said,
    };
    // A name no page has shows the site's "page not found" view; a cross-reference's route shows its target.
    out.live.visits = {};
    for (const name of site.nowhere) {
      out.live.visits[`?page=${name}`] = (await mountAt(`?page=${encodeURIComponent(name)}`, (doc) => doc.querySelector('.enscribe-website-notfound') != null)).got;
    }
    for (const [t, x] of Object.entries(out.live.xrefs)) {
      if (!x) continue;
      const route = `?page=${x.page}${x.chapter ? `&chapter=${x.chapter}` : ''}`;
      out.live.visits[`${route}#${t}`] = (await mountAt(route, (doc) => doc.getElementById(t) != null)).got;
    }
  }
  out['live folder'] = { said: liveBuild.said };
  return out;
}

// ── The aspects: what every surface agrees on. ──
const ASPECTS = [
  {
    name: "each page's name",
    check(site, got) {
      const faults = [];
      const label = Object.fromEntries([['home.emd', 'Home'], ...site.nav]);
      for (const [file, name] of Object.entries(site.names)) {
        const stem = file.replace(/\.emd$/, '');
        // The built site and the copy: the link by the name leads to the page's file (the home page's, the site's top).
        for (const surface of ['built', 'copy']) {
          const leads = got[surface].names[name];
          const want = file === 'home.emd' ? 'index' : stem;
          if (leads !== want) faults.push(`${surface}: <a ${name}> leads to ${JSON.stringify(leads)}, not to ${file}`);
        }
        // The live site: the link by the name is the page's route, and the menu's entry for the page leads there.
        if (got.live.names[name] !== name) faults.push(`live: <a ${name}> leads to ${JSON.stringify(got.live.names[name])}, not to ${file}`);
        const menu = got.live.menu[label[file]];
        if (menu && routeOf(menu).get('page') !== name) faults.push(`live: the menu's "${label[file]}" leads to ${menu}, not to ?page=${name}`);
      }
      for (const name of site.nowhere) {
        for (const surface of ['built', 'copy', 'live']) {
          if (got[surface].names[name] !== null) faults.push(`${surface}: <a ${name}> leads to ${JSON.stringify(got[surface].names[name])}, where no page has that name`);
        }
        if (got.live.visits[`?page=${name}`] !== true) faults.push(`live: ?page=${name} does not show the site's "page not found" view`);
      }
      return faults;
    },
  },
  {
    name: "a book's chapter pages",
    check(site, got) {
      const faults = [];
      for (const { target, book, chapter } of site.xrefs ?? []) {
        for (const surface of ['built', 'copy']) {
          const x = got[surface].xrefs[target];
          if (!x || x.file !== chapter) faults.push(`${surface}: <xref @${target}> leads to ${JSON.stringify(x)}, not to the chapter page ${chapter}`);
        }
        if (!got.built.holds(chapter, target)) faults.push(`built: the chapter page ${chapter}.html does not hold #${target}`);
        const x = got.live.xrefs[target];
        if (!x || x.page !== site.names[book] || x.chapter !== chapter) faults.push(`live: <xref @${target}> leads to ${JSON.stringify(x)}, not to ?page=${site.names[book]}&chapter=${chapter}`);
        else if (got.live.visits[`?page=${x.page}&chapter=${x.chapter}#${target}`] !== true) faults.push(`live: ?page=${x.page}&chapter=${x.chapter} does not show #${target}`);
      }
      return faults;
    },
  },
  {
    name: 'what is said of a name',
    check(site, got) {
      const faults = [];
      // The built site and the live site name the pages, and say each sentence once; the copy and the live folder's
      // build name none, and say none.
      for (const surface of ['built', 'live', 'copy', 'live folder']) {
        const lines = nameLines(got[surface].said);
        const speaks = surface === 'built' || surface === 'live';
        for (const { sentence, kind, file } of speaks ? site.says : []) {
          const saying = lines.filter(({ line }) => line.includes(sentence));
          if (saying.length !== 1) faults.push(`${surface} says ${saying.length} times, not once: ${sentence}`);
          else if (!withKind(saying[0].line, kind)) faults.push(`${surface} says it with another kind than ${kind}: ${saying[0].line}`);
          else if (!saying[0].file || !(saying[0].file === file || saying[0].file.endsWith(`/${file}`))) faults.push(`${surface} says it of ${saying[0].file}, not of ${file}: ${saying[0].line}`);
        }
        for (const { line } of lines) {
          if (!(speaks ? site.says : []).some(({ sentence }) => line.includes(sentence))) faults.push(`${surface} says another thing of a name: ${line}`);
        }
        // The sentences of before, which named no page or another fix, are gone.
        for (const old of ['page slug collision', 'duplicate page slug', 'was normalized to', 'its title is too long for a name']) {
          if (got[surface].said.includes(old)) faults.push(`${surface} still says "${old}"`);
        }
      }
      return faults;
    },
  },
];

export async function run_tests() {
  const faults = [];
  for (const site of SITES) {
    const got = await surfaces(site);
    for (const aspect of ASPECTS) for (const fault of aspect.check(site, got)) faults.push(`${site.name} — ${aspect.name}: ${fault}`);
  }
  assert.deepEqual(faults, [], `the built site, the live site, the copy and the live folder's build agree on names:\n${faults.join('\n')}`);
  console.log(`PASS: one site made both ways — ${SITES.length} sites, ${ASPECTS.map((a) => a.name).join(', ')}: the built site, the live site and a one-file copy name every page alike, and say each fact of a name once`);
}
