// One site, made both ways (design-one-site-maker-1.md, approved by Ariel on 31 December): what the built site, the live
// site and a one-file copy of a page show and say is the same, and the live folder's build says the same too. Where the
// two sites differed, one of them was wrong; with one maker, a difference here is a fault in the maker.
//
// The test grows with the design's steps. Each SITE below is one website written here; each ASPECT is one thing every
// surface must agree on, read from what each surface shows (its page) and says (its record, or a live page's console).
// Step 1 (`site-footer-once`) adds the footer. Step 2 (`site-names-once`, session 42) adds an aspect for each page's name
// and the sentences about names, and the sites of the design's rows 1 to 4 and 7; steps 3 and 4 add theirs.
//
// The surfaces, each made as an author makes it:
//   - built: `enscribe build site.emd -o built --site-url … --one-file home`, its pages read as HTML;
//   - copy: that build's one-file copy of the home page, mounted as its shell mounts it (its source, its carried files
//     and its site, mountLiveDocument), in jsdom;
//   - live: `enscribe build site.emd --live -o live`, mounted as the live folder's page mounts it (mountLiveShell, with
//     the pages and held files its page carries), in jsdom, reading each file from the folder;
//   - the live folder's build, which shows nothing and says what it holds.
// What a surface says is the command's error stream (each build prints its record there) or the page's console; a
// sentence must be said once, with its kind. The built site is read on every page, at every depth. The address a link
// is written with is each surface's own (`page/`, `?page=page`, the published address), by design (the design's row 9),
// so a link is compared by the page it leads to, and a picture by whether the surface really holds it.
//
// Every input below was written for this test.
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { JSDOM, VirtualConsole } from 'jsdom';
import { run } from '../src/cli.js';
import { mountLiveShell, mountLiveDocument } from '../../enscribe/src/interpreter/browser.js';

const SITE_URL = 'https://example.org/site/';
const LIVE_URL = 'https://example.com/live/';
// A picture of one pixel, for a footer that shows one.
const ONE_PIXEL_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const page = (title, body) => `<meta type=article>\n<title | ${title}>\n</meta>\n\n${body}\n`;

// ── The sites. `files`: each file's name in the site's folder and its text (a name with `../` stands outside it). ──
const SITES = [
  {
    name: 'a footer whose file is not there',
    footer: 'gone.emd',
    files: {},
    // The one sentence every surface says, once, with its kind; and what every page shows.
    says: ['<footer src="gone.emd">: file not found — every page shows the footer\'s marker'],
    kind: 'footer:not-shown',
    shows: 'marker',
  },
  {
    name: 'a footer that holds a link to a page, a picture and an included file',
    footer: 'footer.emd',
    files: {
      'footer.emd': 'The footer of the site: read <a second | the second page>.\n\n<fig src=files/logo.png | The logo.>\n\n<include src="credits.emd" />\n',
      'credits.emd': 'Photographs by the plover society.\n',
      'files/logo.png': Buffer.from(ONE_PIXEL_PNG, 'base64'),
    },
    says: [],
    shows: { words: 'The footer of the site: read the second page. The logo. Photographs by the plover society.', links: ['second'], pictures: 1 },
  },
  {
    name: "a footer whose file stands outside the site's folder",
    footer: '../shared-footer.emd',
    files: { '../shared-footer.emd': 'A footer shared by two sites.\n' },
    says: ['<footer src="../shared-footer.emd">: its file stands outside the site\'s folder — every page shows the footer\'s marker'],
    kind: 'footer:not-shown',
    shows: 'marker',
  },
];

/** Write a site in a folder of its own (`site/`, so a name with `../` has a place outside it); its main file's path. */
function writeSite(site) {
  const top = mkdtempSync(join(tmpdir(), 'enscribe-one-site-'));
  const dir = join(top, 'site');
  mkdirSync(dir);
  writeFileSync(join(dir, 'home.emd'), page('Home', 'Words on the home page.'));
  // Its name is pinned, so a link to it says nothing of a name made from its title (that sentence is step 3's).
  writeFileSync(join(dir, 'second.emd'), '<meta type=article slug=second>\n<title | Second>\n</meta>\n\nWords on the second page.\n');
  for (const [name, text] of Object.entries(site.files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  // A page in a folder of its own, so the built site writes the footer for a page one folder down too.
  mkdirSync(join(dir, 'deep'));
  writeFileSync(join(dir, 'deep', 'index.emd'), page('Deep', 'A page in a folder.'));
  writeFileSync(join(dir, 'site.emd'), '<meta type=website>\n<title | A site>\n</meta>\n\n'
    + '<nav>\n<item src="home.emd" +homepage | Home>\n<item src="second.emd" | Second>\n<item src="deep" | Deep>\n</nav>\n\n'
    + `<footer src="${site.footer}" />\n`);
  return { dir, main: join(dir, 'site.emd') };
}

/** Run the command in this process; what it writes on its error stream. */
function invoke(argv) {
  const out = []; const err = [];
  const code = run(argv, { stdout: { write: (s) => out.push(s) }, stderr: { write: (s) => err.push(s) } });
  return { code, said: err.join('') };
}

// ── Reading what a surface shows: the footer's element in its page, by where it stands. ──
/** The footer a page shows: 'marker', 'none', or its words, the pages its links lead to and how many of its pictures
 *  the surface holds (`holds(src)`). A marker beside a footer is a fault of its own. */
function footerShown(doc, pageOfLink, holds) {
  const marker = doc.querySelector('.enscribe-footer-error');
  const footer = doc.querySelector('footer.enscribe-site-footer');
  if (marker) return footer ? 'marker and footer' : 'marker';
  if (!footer) return 'none';
  return {
    words: footer.textContent.replace(/\s+/g, ' ').trim(),
    links: [...footer.querySelectorAll('a[href]')].map((a) => pageOfLink(a.getAttribute('href'))),
    pictures: [...footer.querySelectorAll('img')].filter((img) => holds(img.getAttribute('src'))).length,
  };
}
// Each surface writes the address of a page its own way; the page it leads to is the same.
const builtPageOf = (href) => href.replace(/(?:\/index)?\.html$|\/$/, '').split('/').filter((p) => p && p !== '.' && p !== '..').pop() ?? '';
const livePageOf = (href) => new URLSearchParams(href.replace(/^[^?]*\?/, '').replace(/#.*$/, '')).get('page') ?? href;
const copyPageOf = (href) => builtPageOf(new URL(href, SITE_URL).pathname);

/** What a surface says of the footer: each line of its output that names the footer (not the command's summary, which
 *  counts each kind, `1 × footer:not-shown`). */
const footerLines = (said) => said.split('\n').filter((line) => /footer/i.test(line) && !/^\s*\d+ × /.test(line));
/** Whether a line says its message with this kind: the command prints `… not-shown footer`, a page `… [footer:not-shown]`. */
const withKind = (line, kind) => line.includes(`[${kind}]`) || new RegExp(`\\s${kind.split(':').reverse().join(' ')}\\s*$`).test(line);
/** The pages a folder holds, by their paths in it. */
const pagesIn = (dir) => { const out = []; (function walk(d) { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (f.endsWith('.html')) out.push(relative(dir, p)); } })(dir); return out.sort(); };

// ── jsdom, as a browser for the live page and the copy. ──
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

/** The four surfaces of one site: what each shows (null for the live folder's build) and says. */
async function surfaces(site) {
  const { dir, main } = writeSite(site);
  const builtDir = join(dir, '..', 'built');
  const liveDir = join(dir, '..', 'live');
  const built = invoke(['build', main, '-o', builtDir, '--site-url', SITE_URL, '--one-file', 'home']);
  const liveBuild = invoke(['build', main, '--live', '-o', liveDir]);
  assert.equal(built.code, 0, `${site.name}: the site builds:\n${built.said}`);
  assert.equal(liveBuild.code, 0, `${site.name}: the live folder builds:\n${liveBuild.said}`);
  const out = { copy: null, live: null, 'live folder': { shows: null, said: liveBuild.said } };

  // Built: every page the site writes, at every depth (the footer is written for each page's place), but the copy.
  const builtPages = pagesIn(builtDir).filter((p) => p !== 'home.html');
  assert.ok(builtPages.some((p) => p.includes('/')), `${site.name}: the built site has a page one folder down (${builtPages.join(', ')})`);
  for (const p of builtPages) {
    const holds = (src) => existsSync(join(builtDir, dirname(p), decodeURIComponent(src)));
    out[`built ${p}`] = { shows: footerShown(new JSDOM(readFileSync(join(builtDir, p), 'utf8')).window.document, builtPageOf, holds), said: null };
  }
  out[`built ${builtPages[0]}`].said = built.said;

  // The copy: its source, carried files and site, as its shell reads them (by each one's id), mounted as its shell mounts it.
  const copyFile = join(builtDir, 'home.html');
  assert.ok(existsSync(copyFile), `${site.name}: the build wrote the home page's copy`);
  const shell = new JSDOM(readFileSync(copyFile, 'utf8')).window.document;
  const json = (id) => { const el = shell.getElementById(id); return el ? JSON.parse(el.textContent) : undefined; };
  const source = shell.getElementById('enscribe-source').content.textContent;
  {
    const { dom, said, restore } = installDom(SITE_URL, () => null);
    try {
      await mountLiveDocument('#root', source, { masterName: 'home.emd', files: json('enscribe-files'), site: json('enscribe-site') });
      out.copy = { shows: footerShown(dom.window.document, copyPageOf, (src) => /^data:/.test(src)), said: said.join('\n') };
    } finally { restore(); }
  }

  // Live: the live folder's main file, mounted; each file read from the live folder, as a server gives it.
  {
    const fromLive = (url) => {
      if (!url.href.startsWith(LIVE_URL)) return null;
      const file = join(liveDir, decodeURIComponent(url.pathname.slice(new URL(LIVE_URL).pathname.length)));
      return file.startsWith(liveDir) && existsSync(file) ? readFileSync(file, 'utf8') : null;
    };
    // The options its page gives (live/index.html): the pages and held files it carries, each by its id.
    const livePage = new JSDOM(readFileSync(join(liveDir, 'index.html'), 'utf8')).window.document;
    const carriedJson = (id) => { const el = livePage.getElementById(id); return el ? JSON.parse(el.textContent) : undefined; };
    const opts = { pages: carriedJson('enscribe-pages'), ...(carriedJson('enscribe-held') ? { held: carriedJson('enscribe-held') } : {}) };
    const { dom, said, restore } = installDom(LIVE_URL, fromLive);
    try {
      await mountLiveShell('#root', 'site.emd', opts);
      const holds = (src) => fromLive(new URL(src, LIVE_URL)) != null;
      out.live = { shows: footerShown(dom.window.document, livePageOf, holds), said: said.join('\n') };
    } finally { restore(); }
  }
  return out;
}

// ── The aspects: what every surface agrees on. ──
const ASPECTS = [
  {
    name: 'the footer',
    check(site, got) {
      const faults = [];
      for (const [surface, { shows }] of Object.entries(got)) {
        if (shows !== null) {
          try { assert.deepEqual(shows, site.shows); } catch { faults.push(`${surface} shows ${JSON.stringify(shows)}, not ${JSON.stringify(site.shows)}`); }
        }
      }
      for (const [surface, { said }] of Object.entries(got)) {
        if (said === null) continue;   // a built page beside the first: the build says once, for every page
        const lines = footerLines(said);
        for (const sentence of site.says) {
          const saying = lines.filter((line) => line.includes(sentence));
          if (saying.length !== 1) faults.push(`${surface} says ${saying.length} times, not once: ${sentence}`);
          else if (!withKind(saying[0], site.kind)) faults.push(`${surface} says it with another kind than ${site.kind}: ${saying[0].trim()}`);
        }
        for (const line of lines) if (!site.says.some((sentence) => line.includes(sentence))) faults.push(`${surface} says another thing of the footer: ${line.trim()}`);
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
  assert.deepEqual(faults, [], `the built site, the live site, the copy and the live folder's build agree:\n${faults.join('\n')}`);
  console.log(`PASS: one site made both ways — ${SITES.length} sites, ${ASPECTS.map((a) => a.name).join(', ')}: the built site, the live site, a one-file copy and the live folder's build show and say the same`);
}
