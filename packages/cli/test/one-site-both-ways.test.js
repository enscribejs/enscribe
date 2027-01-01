// One site, made both ways (design-one-site-maker-1.md, approved by Ariel on 31 December): what the built site, the live
// site and a one-file copy of a page show and say is the same, and the live folder's build says the same too. Where the
// two sites differed, one of them was wrong; with one maker, a difference here is a fault in the maker.
//
// The test grows with the design's steps. Each SITE below is one website written here; each ASPECT is one thing every
// surface must agree on, read from what each surface shows (its page) and says (its record, or a live page's console).
// An aspect checks the sites that hold its subject. Step 1 (`site-footer-once`) adds the footer. Step 2
// (`site-names-once`) adds each page's name, a book's chapter pages and what is said of a name, and the sites of the
// design's rows 1 to 4 and 7 (#1124, #1125); steps 3 and 4 add theirs. `site-settings-reach-pages` adds the website's
// settings on a page: the main file's setting holds on a page that sets none, on every surface, its strict mode too.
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
// A page's name is what a link to it by its name, `<a name>`, leads to: on the built site and the copy, the page's file;
// on the live site, its route, which the menu's entry for the page leads to too. A name no page has leads nowhere, and
// the live site shows its "page not found" view at its route. The live folder's build names no page (it runs none).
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
const page = (title, body, more = '') => `<meta type=article${more}>\n<title | ${title}>\n</meta>\n\n${body}\n`;
const LONG_TITLE = 'A long account of the spring count of plovers and herons and egrets along the river mouth, with notes on '
  + 'the weather, the tides, the nests we found, the nests we lost, and the birds that came back to the marsh after the long storm';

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
  // Step 2: each page's name. `nav`: the menu's items after the site's own pages, each its file and label; `names`: the
  // name each page's file must have on every surface; `nowhere`: names no page has; `shows`: words the live site shows at
  // a name's route, where a page has it; `named`: each sentence the built site and the live site say once, with its kind,
  // about the page in `file`; `home`: words the home page adds; `xrefs`: a cross-reference from the home page, and the
  // chapter page its target stands on.
  {
    // No name is kept from the pages (Ariel, 31 December, 20:08: "No need for not-found"; #1124 named it one way on both
    // sites, `not-found-2`): a page titled "Not Found" has the name, and a name no page has shows the "page not found" view.
    name: 'a page titled "Not Found" (#1124)',
    files: { 'nf.emd': page('Not Found', 'A page of my own, about the birds we did not find.') },
    nav: [['nf.emd', 'Lost birds']],
    names: { 'home.emd': 'home', 'nf.emd': 'not-found' },
    nowhere: ['not-found-2'],
    named: [],
    // `shows`: the words the live site shows at a name's route, with no "page not found" view.
    shows: { 'not-found': 'A page of my own, about the birds we did not find.' },
  },
  {
    name: 'a <meta slug> written another way',
    files: { 'pinned.emd': page('Pinned', 'A page with a fixed name.', ' slug="Foo_Bar"') },
    nav: [['pinned.emd', 'Pinned']],
    names: { 'home.emd': 'home', 'pinned.emd': 'foo-bar' },
    nowhere: [],
    named: [{ file: 'pinned.emd', kind: 'page-name:written',
      sentence: 'its <meta slug="Foo_Bar"> gives the name "foo-bar": a name keeps lower-case letters and digits, with a hyphen between words. Link to the page as <a foo-bar>.' }],
  },
  {
    name: 'two pages that want one name',
    files: { 'a.emd': page('Same Title', 'The first page.'), 'b.emd': page('Same Title', 'The second page.') },
    nav: [['a.emd', 'First'], ['b.emd', 'Later']],
    names: { 'home.emd': 'home', 'a.emd': 'same-title', 'b.emd': 'same-title-2' },
    nowhere: [],
    named: [{ file: 'b.emd', kind: 'page-name:taken',
      sentence: 'the page "a.emd" has the name "same-title" already: this page is named "same-title-2". To choose another name, give it a <meta slug> or another title.' }],
  },
  {
    name: 'a title too long for a name',
    files: { 'long.emd': page(LONG_TITLE, 'A page with a long title.') },
    nav: [['long.emd', 'The long count']],
    names: { 'home.emd': 'home', 'long.emd': 'a-long-account-of-the-spring-count-of-plovers-and-herons-and-egrets-along-the' },
    nowhere: [],
    named: [{ file: 'long.emd', kind: 'page-name:cut',
      sentence: '"A long account of the spring count of pl…" is too long for a name: its page is named "a-long-account-of-the-spring-count-of-plovers-and-herons-and-egrets-along-the". To choose another name, give the page a <meta slug>.' }],
  },
  // Step 3: what a link by name says (`linked`: each sentence the built site, the live site and the copy say once, with
  // its kind, about the home page, where the links stand).
  {
    name: 'links to pages by their names',
    files: {
      'b.emd': page('B Title', 'A page named from its title.'),
      'guide.emd': '<meta type=book>\n<title | A guide>\n</meta>\n\n<chapter | Part>\n\nSee <a nowhere-else | elsewhere>.\n',
    },
    nav: [['b.emd', 'B'], ['guide.emd', 'Guide']],
    names: { 'home.emd': 'home', 'b.emd': 'b-title', 'guide.emd': 'a-guide' },
    nowhere: ['nowhere'],
    named: [],
    linked: [
      { kind: 'link:derived-name', sentence: 'the link to the page `home` names it by a name made from its title: a new title would change the name, and the link would go nowhere. To keep the name, give that page `<meta slug="home">`.' },
      { kind: 'link:derived-name', sentence: 'the link to the page `b-title` names it by a name made from its title: a new title would change the name, and the link would go nowhere. To keep the name, give that page `<meta slug="b-title">`.' },
      { kind: 'link:derived-name', sentence: 'the link to the page `a-guide` names it by a name made from its title: a new title would change the name, and the link would go nowhere. To keep the name, give that page `<meta slug="a-guide">`.' },
      { kind: 'link:no-page', sentence: 'the link to the page `nowhere` goes nowhere: no page of the site has that name' },
    ],
    // A link in a book's chapter: the book's run says it when the chapter is written, on the built site, the live site
    // shown at the chapter, and a one-file copy of the book's page shown at it.
    bookLinked: { book: 'a-guide', file: 'guide.emd', chapter: 'part', kind: 'link:no-page',
      sentence: 'the link to the page `nowhere-else` goes nowhere: no page of the site has that name' },
    copies: [{ name: 'a-guide', file: 'guide.emd', chapters: ['part'], route: '?chapter=part' }],
  },
  {
    // Its menu item has no label: the menu shows the page's name where a name is needed, its title (`shown`).
    // A <title> an included file brings to the page's top stands outside its <meta>: it is no title (title.md, "A title
    // is written in one place"), so the page is named, on both sites, as one with no title is.
    name: 'a page whose included file writes a <title>, which is no title',
    files: {
      'inc.emd': '<include src="head.emd" />\n\nWords of a page whose title stands in another file.\n',
      'head.emd': '<title | Brought In>\n',
    },
    nav: [['inc.emd', null]],
    names: { 'home.emd': 'home', 'inc.emd': 'inc' },
    shown: { 'inc.emd': 'inc' },
    nowhere: [],
    named: [],
  },
  // The words of a reference to another page (`xrefWords`, by its target): what its target is called, where it has a
  // name and no number (#1123), else a blank link; the same as a reference on the target's own page says.
  {
    name: 'a reference to a titled exhibit on another page (#1123)',
    files: {
      'cups.emd': page('Cups', '<fig #fig:cup src="heron.png" title="The cup" -numbered | A cup of tea.>\n\n<fig #fig:plain src="heron.png" -numbered | Only a caption.>'),
      'heron.png': Buffer.from(ONE_PIXEL_PNG, 'base64'),
    },
    nav: [['cups.emd', 'Cups']],
    names: { 'home.emd': 'home', 'cups.emd': 'cups' },
    nowhere: [],
    named: [],
    home: 'See <xref @fig:cup> and <xref @fig:plain>.',
    xrefWords: { 'fig:cup': 'The cup', 'fig:plain': '\u00a0'.repeat(6) },
  },
  // Step 5: what a site says of itself (`siteSays`: each sentence said once, with its kind, of the site's main file, by the
  // built site and the live site), and what a page says of itself (`pageSays`: of the page's own file).
  {
    name: "what the site's menu says of itself",
    files: { 'notes.emd': page('Notes', 'Words of the notes.') },
    navText: '<item src="notes.emd" +homepage | Notes>\n<item src="notes.emd" | Notes again>\n\nText written after the item.\n\n',
    siteSays: [
      { sentence: 'the site\'s menu marks two pages +homepage, "Home" and "Notes": the first, "Home", is the home page', kind: 'menu:home-page', file: 'site.emd', atItem: true },
      { sentence: 'the site\'s menu names notes.emd again ("Notes again"): the item leads to its page, and the text written after it is not shown', kind: 'menu:named-again', file: 'site.emd', atItem: true },
    ],
  },
  {
    name: 'a page that cannot be read',
    files: {},
    navText: '<item src="absent.emd" | Absent>\n',
    siteSays: [{ sentence: 'could not load "absent.emd": file not found; its page says so', kind: 'page:not-read', file: 'site.emd', atItem: true }],
  },
  {
    name: 'two pages that hold a place of one name',
    files: { 'notes.emd': page('Notes', '<section #sec:cups | Cups>\n\nWords on cups.') },
    nav: [['notes.emd', 'Notes']],
    home: '<section #sec:cups | Cups at home>\n\nWords on cups at home.',
    siteSays: [{ sentence: 'duplicate anchor "sec:cups": "notes" overrides "home"; cross-references between pages now resolve to the later page', kind: 'site-registry:duplicate-anchor', file: 'site.emd' }],
  },
  {
    name: 'a page that includes a file that is not there',
    files: {},
    home: '<include src="gone.emd" />',
    pageSays: [{ sentence: 'include: could not load <include src=gone.emd>: file not found', file: 'home.emd' }],
  },
  // Step 4: a book's page (`bookPage`): its rails and its arrows, the same on the built chapter page and the live view
  // of that chapter, addresses apart; and its tab, the chapter's, framed by the site's name, on both.
  {
    name: "a book's page, its rails and its tab",
    files: { 'guide.emd': '<meta type=book>\n<title | A guide>\n</meta>\n\n<chapter | Opening>\n\n<# A section #>\n\nWords of the opening chapter.\n\n<chapter | Closing>\n\nWords of the closing chapter.\n' },
    nav: [['guide.emd', 'Guide']],
    names: { 'home.emd': 'home', 'guide.emd': 'a-guide' },
    nowhere: [],
    named: [],
    bookPage: { book: 'a-guide', chapter: 'opening', file: 'opening.html', tab: 'Opening — A guide — A site', navs: true },
  },
  {
    name: 'a book with the combined nav and no chapter nav',
    files: { 'notes.emd': '<meta type=book>\n<title | Notes>\n</meta>\n\n<config +combined-nav -chapter-nav />\n\n<chapter | One>\n\nWords of the first note.\n\n<chapter | Two>\n\nWords of the second note.\n' },
    nav: [['notes.emd', 'Notes']],
    names: { 'home.emd': 'home', 'notes.emd': 'notes' },
    nowhere: [],
    named: [],
    // With combined-nav, chapter-nav=false shows no nav at all (book-navigation.md, "The combined expanding nav").
    bookPage: { book: 'notes', chapter: 'one', file: 'one.html', tab: 'One — Notes — A site', navs: false },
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
    named: [],
    home: 'See <xref @fig:x>.',
    xrefs: [{ target: 'fig:x', book: 'thesis.emd', chapter: 'thesis-2' }],
    // A one-file copy of the book's page names its chapters as the site does.
    copies: [{ name: 'a-thesis', file: 'thesis.emd', chapters: ['thesis-2'] }],
  },
  // A website's main file's settings reach its pages (master-document.md, "A website's settings reach its pages"): the
  // home page's section is numbered by the main file's `+number-sections` on every surface (`numbers`), and a reference
  // to a section on another page, which the site's first pass numbers, says its number (`xrefWords`).
  {
    name: "a website's main file that numbers its pages' sections",
    config: '+number-sections',
    files: { 'far.emd': page('Far', '<section #sec:far | A far part>\n\nWords of the far part.') },
    nav: [['far.emd', 'Far']],
    names: { 'home.emd': 'home', 'far.emd': 'far' },
    nowhere: [],
    named: [],
    home: '<section #sec:home | A part>\n\nSee <xref @sec:far>.',
    numbers: ['1'],
    xrefWords: { 'sec:far': 'section 1' },
  },
  // Its strict mode too: each surface reads the home page in the main file's `sigil` mode, so `*plain*` shows as written
  // (`starred`).
  {
    name: "a website's main file in sigil mode",
    config: 'strict-mode=sigil',
    files: {},
    nav: [],
    names: { 'home.emd': 'home' },
    nowhere: [],
    named: [],
    home: 'A *plain* word.',
    starred: true,
  },
];

/** Write a site in a folder of its own (`site/`, so a name with `../` has a place outside it); its main file's path. The
 *  home page holds a link to each name of the row, and the row's own words; the main file holds the row's settings, and
 *  its menu lists the site's own pages, then the row's; the footer is written where the row has one. */
function writeSite(site) {
  const top = mkdtempSync(join(tmpdir(), 'enscribe-one-site-'));
  const dir = join(top, 'site');
  mkdirSync(dir);
  const links = [...Object.values(site.names ?? {}), ...(site.nowhere ?? [])].map((name) => `<a ${name} | the name ${name}>`);
  writeFileSync(join(dir, 'home.emd'), page('Home', ['Words on the home page.', ...links, ...(site.home ? [site.home] : [])].join('\n\n')));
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
    + (site.config ? `<config ${site.config} />\n\n` : '')
    + '<nav>\n<item src="home.emd" +homepage | Home>\n<item src="second.emd" | Second>\n<item src="deep" | Deep>\n'
    + (site.nav ?? []).map(([src, label]) => (label == null ? `<item src="${src}" />\n` : `<item src="${src}" | ${label}>\n`)).join('')
    + (site.navText ?? '') + '</nav>\n'
    + (site.footer ? `\n<footer src="${site.footer}" />\n` : ''));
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
/** Whether a line says its message with this kind: the command prints `… not-shown footer` (in columns, so with one space
 *  or more between), a page `… [footer:not-shown]`. */
const withKind = (line, kind) => line.includes(`[${kind}]`) || new RegExp(`\\s${kind.split(':').reverse().join('\\s+')}\\s*$`).test(line);
// ── Reading a page's name: where each `<a name>` of the home page leads. ──
/** The file of the site's folder a built address leads to, without `.html` (`nf.html` → `nf`, `deep/` → `deep/index`),
 *  and the place in it. */
const builtFileOf = (href) => {
  const [path, hash = null] = href.split('#');
  const file = path.replace(/^(?:\.\.?\/)+/, '').replace(/\/$/, '/index').replace(/\.html$/, '') || 'index';
  return { file, hash };
};
/** The same of a published address, as the copy writes it. */
const publishedFileOf = (href) => builtFileOf(new URL(href, SITE_URL).pathname.slice(new URL(SITE_URL).pathname.length) + (href.includes('#') ? `#${href.split('#')[1]}` : ''));
const routeOf = (href) => new URLSearchParams(String(href).replace(/^[^?]*\?/, '').replace(/#.*$/, ''));
/** Where each `<a name>` of a page leads, by the name: null for a link that leads nowhere (the build drops its address
 *  and marks it), 'missing' for none, else its address read by `leadsTo`. */
const nameLinks = (doc, names, leadsTo) => Object.fromEntries(names.map((name) => {
  const a = [...doc.querySelectorAll('a')].find((el) => el.textContent.trim() === `the name ${name}`);
  return [name, !a ? 'missing' : !a.getAttribute('href') || a.classList.contains('xref-error') ? null : leadsTo(a.getAttribute('href'))];
}));
/** The words of each cross-reference of a page, by its target, as written (a blank link's are no-break spaces). */
/** The numbers of the sections a page shows, in order. */
const sectionNumbersOf = (doc) => [...doc.querySelectorAll('section-number')].map((n) => n.textContent);
/** Whether a page shows `*plain*` as written, with no italics: read with no Markdown. */
const starredOf = (doc) => doc.body.textContent.includes('*plain*') && ![...doc.querySelectorAll('i, em')].some((n) => n.textContent === 'plain');
const xrefWordsOf = (doc, targets) => Object.fromEntries(targets.map((t) => [t, doc.querySelector(`a[href$="#${t}"]`)?.textContent ?? null]));
/** Where each cross-reference of a page leads, read by `leadsTo`. */
const xrefLinks = (doc, targets, leadsTo) => Object.fromEntries(targets.map((t) => {
  const href = doc.querySelector(`a[href$="#${t}"]`)?.getAttribute('href');
  return [t, href ? leadsTo(href) : null];
}));
const liveLeadsTo = (href) => ({ page: routeOf(href).get('page'), chapter: routeOf(href).get('chapter'), hash: href.split('#')[1] ?? null });
/** The lines a surface says with a kind of `source` (`page-name`, `link`), and the file each is about, without its line
 *  (the command lists a message under its file's name, as `… taken page-name`; a page's console names it before ` — `,
 *  as `[enscribe] b.emd:3:1 — … [page-name:taken]`). The command's summary, which counts each kind, is no such line. */
function linesOfKind(said, source) {
  const out = [];
  let heading = null;
  // The command's message line: its place, when it has one (`5:5-5:29`), its level, the words, the rule and the source.
  const message = /^\s*(?:\d+:\d+(?:-\d+:\d+)?\s+)?(?:warning|error|info)\s/;
  const ofKind = new RegExp(`\\[${source}:[a-z-]+\\]\\s*$`);
  const ofSource = new RegExp(`\\s[a-z-]+\\s+${source}\\s*$`);
  for (const line of said.split('\n')) {
    // A file's heading: a line at the margin that is no message line and no page's console line.
    if (line && !/^\s/.test(line) && !message.test(line) && !line.startsWith('[enscribe]')) heading = line.trim();
    if (!(ofKind.test(line) || (message.test(line) && ofSource.test(line))) || /^\s*\d+ × /.test(line)) continue;
    const live = line.match(/^\[enscribe\] (.*?) — /);
    out.push({ line: line.trim(), file: (live ? live[1] : heading)?.replace(/(?::\d+){1,2}(?:-\d+(?::\d+)?)?$/, '') });
  }
  return out;
}
const nameLines = (said) => linesOfKind(said, 'page-name');
/** The lines a surface says that hold `words`, and the file each is about (as linesOfKind reads it). */
function linesSaying(said, words) {
  const out = [];
  let heading = null;
  const message = /^\s*(?:\d+:\d+(?:-\d+:\d+)?\s+)?(?:warning|error|info)\s/;
  for (const line of said.split('\n')) {
    if (line && !/^\s/.test(line) && !message.test(line) && !line.startsWith('[enscribe]')) heading = line.trim();
    if (!line.includes(words) || /^\s*\d+ × /.test(line)) continue;
    const live = line.match(/^\[enscribe\] (.*?) — /);
    // Where it is said: the command's line begins with its place, a page's console line gives it after the file.
    const at = (live ? live[1].match(/:(\d+:\d+)$/) : line.match(/^\s*(\d+:\d+)/))?.[1] ?? null;
    out.push({ line: line.trim(), file: (live ? live[1] : heading)?.replace(/(?::\d+){1,2}(?:-\d+(?::\d+)?)?$/, ''), at });
  }
  return out;
}
const aboutFile = (seen, file) => seen === file || Boolean(seen?.endsWith(`/${file}`));

/** A book's page's rails and arrows, each as written with its addresses taken out (each surface writes its own). */
const bookNavsOf = (doc) => [...doc.querySelectorAll('nav.enscribe-toc, nav.enscribe-onthispage, nav.enscribe-chapter-nav, nav.enscribe-chapter-arrows')]
  .map((nav) => {
    const copy = nav.cloneNode(true);
    for (const link of copy.querySelectorAll('[href]')) link.removeAttribute('href');
    return copy.outerHTML.replace(/\s+/g, ' ');
  });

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
  const built = invoke(['build', main, '-o', builtDir, '--site-url', SITE_URL, '--one-file', 'home', ...(site.copies ?? []).flatMap((c) => ['--one-file', c.name])]);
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
  // The home page's links by name and its cross-references, and whether a built page holds a place.
  const names = [...Object.values(site.names ?? {}), ...(site.nowhere ?? [])];
  const targets = (site.xrefs ?? []).map((x) => x.target);
  const builtHome = new JSDOM(readFileSync(join(builtDir, 'index.html'), 'utf8')).window.document;
  const worded = Object.keys(site.xrefWords ?? {});
  if (site.bookPage) {
    const doc = new JSDOM(readFileSync(join(builtDir, site.bookPage.file), 'utf8')).window.document;
    Object.assign(out['built index.html'], { bookNavs: bookNavsOf(doc), bookTab: doc.title });   // the chapter's page, read here
  }
  Object.assign(out['built index.html'], {
    // The home page's record, the messages it carries (delivery-modes.md, channel 3), its `<` as the payload writes it.
    recap: (builtHome.querySelector('script[data-enscribe-diagnostics]')?.textContent ?? '').replace(/\\u003c/g, '<'),
    numbers: sectionNumbersOf(builtHome), starred: starredOf(builtHome),
    words: xrefWordsOf(builtHome, worded),
    names: nameLinks(builtHome, names, (href) => builtFileOf(href).file),
    // The file each menu entry leads to, by its words.
    menu: Object.fromEntries([...builtHome.querySelectorAll('.enscribe-site-header a[href]')].map((a) => [a.textContent.trim(), builtFileOf(a.getAttribute('href')).file])),
    xrefs: xrefLinks(builtHome, targets, builtFileOf),
    holds: (file, id) => existsSync(join(builtDir, `${file}.html`)) && new JSDOM(readFileSync(join(builtDir, `${file}.html`), 'utf8')).window.document.getElementById(id) != null,
  });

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
      const doc = dom.window.document;
      out.copy = { shows: footerShown(doc, copyPageOf, (src) => /^data:/.test(src)), said: said.join('\n'),
        names: nameLinks(doc, names, (href) => publishedFileOf(href).file), xrefs: xrefLinks(doc, targets, publishedFileOf), words: xrefWordsOf(doc, worded),
        numbers: sectionNumbersOf(doc), starred: starredOf(doc) };
    } finally { restore(); }
  }

  // Each other copy a row asks for, mounted as the home page's is: the chapters its own routes name.
  out.copy.chapters = {};
  for (const copy of site.copies ?? []) {
    const doc = new JSDOM(readFileSync(join(builtDir, copy.file.replace(/\.emd$/, '.one-file.html')), 'utf8')).window.document;
    const carried = (id) => { const el = doc.getElementById(id); return el ? JSON.parse(el.textContent) : undefined; };
    const { dom, said, restore } = installDom(`${SITE_URL}${copy.route ?? ''}`, () => null);
    try {
      await mountLiveDocument('#root', doc.getElementById('enscribe-source').content.textContent, { masterName: copy.file, files: carried('enscribe-files'), site: carried('enscribe-site') });
      out.copy.chapters[copy.name] = [...new Set([...dom.window.document.querySelectorAll('a[href*="chapter="]')].map((a) => routeOf(a.getAttribute('href')).get('chapter')))];
      (out.copy.saidOf ??= {})[copy.name] = said.join('\n');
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
    const mountAt = async (route, look) => {
      const { dom, said, restore } = installDom(`${LIVE_URL}${route}`, fromLive);
      try {
        await mountLiveShell('#root', 'site.emd', opts);
        return { got: look(dom.window.document), said: said.join('\n') };
      } finally { restore(); }
    };
    const holds = (src) => fromLive(new URL(src, LIVE_URL)) != null;
    const { got, said } = await mountAt('', (doc) => ({
      shows: footerShown(doc, livePageOf, holds),
      names: nameLinks(doc, names, (href) => routeOf(href).get('page')),
      xrefs: xrefLinks(doc, targets, liveLeadsTo),
      words: xrefWordsOf(doc, worded),
      numbers: sectionNumbersOf(doc), starred: starredOf(doc),
      // The route of each menu entry, by its label.
      menu: Object.fromEntries([...doc.querySelectorAll('a[href^="?page="]')].map((a) => [a.textContent.trim(), a.getAttribute('href')])),
    }));
    out.live = { ...got, said, visits: {} };
    // A name no page has shows the site's "page not found" view at its route, in its words; a cross-reference's route
    // shows its target.
    // The view's words, then its tab (every site here is titled "A site").
    const viewWords = (doc) => {
      const view = doc.querySelector('.enscribe-website-notfound');
      if (!view) return null;
      return `${[...view.querySelectorAll('p')].map((p) => p.textContent.replace(/\s+/g, ' ').trim()).join(' ')} | tab: ${doc.title}`;
    };
    for (const name of site.nowhere ?? []) {
      out.live.visits[`?page=${name}`] = (await mountAt(`?page=${encodeURIComponent(name)}`, viewWords)).got;
    }
    for (const name of Object.keys(site.shows ?? {})) {
      out.live.visits[`?page=${name}`] = (await mountAt(`?page=${encodeURIComponent(name)}`, (doc) => ({
        view: viewWords(doc), words: doc.body.textContent.replace(/\s+/g, ' ') }))).got;
    }
    for (const [t, x] of Object.entries(out.live.xrefs)) {
      if (!x) continue;
      const route = `?page=${x.page}${x.chapter ? `&chapter=${x.chapter}` : ''}`;
      out.live.visits[`${route}#${t}`] = (await mountAt(route, (doc) => doc.getElementById(t) != null)).got;
    }
    // A book's chapter shown: what the live site says then.
    if (site.bookLinked) out.live.bookSaid = (await mountAt(`?page=${site.bookLinked.book}&chapter=${site.bookLinked.chapter}`, () => null)).said;
    // A book's page shown at a chapter: its rails and arrows, and the browser's tab.
    if (site.bookPage) {
      const { got: page } = await mountAt(`?page=${site.bookPage.book}&chapter=${site.bookPage.chapter}`, (doc) => ({ navs: bookNavsOf(doc), tab: doc.title }));
      // And at a chapter it does not have: the live book's "not found" view names itself in the tab too.
      const { got: missing } = await mountAt(`?page=${site.bookPage.book}&chapter=no-such-chapter`, (doc) => doc.title);
      Object.assign(out.live, { bookNavs: page.navs, bookTab: page.tab, missingTab: missing });
    }
  }
  return out;
}

// ── The aspects: what every surface agrees on. ──
const ASPECTS = [
  {
    name: 'the footer',
    check(site, got) {
      if (!site.footer) return [];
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
  {
    name: "each page's name",
    check(site, got) {
      if (!site.names) return [];
      const faults = [];
      // An item's words in the menu: its label, or the page's name where a name is needed (`shown`).
      const label = Object.fromEntries([['home.emd', 'Home'], ...site.nav.map(([file, words]) => [file, words ?? site.shown[file]])]);
      const leads = { built: got['built index.html'].names, copy: got.copy.names };
      for (const [file, name] of Object.entries(site.names)) {
        // The built site and the copy: the link by the name leads to the page's file (the home page's, the site's top).
        const want = file === 'home.emd' ? 'index' : file.replace(/\.emd$/, '');
        for (const [surface, to] of Object.entries(leads)) if (to[name] !== want) faults.push(`${surface}: <a ${name}> leads to ${JSON.stringify(to[name])}, not to ${file}`);
        // The live site: the link by the name is the page's route, and the menu's entry for the page leads there.
        if (got.live.names[name] !== name) faults.push(`live: <a ${name}> leads to ${JSON.stringify(got.live.names[name])}, not to ${file}`);
        const menu = got.live.menu[label[file]];
        if (!menu) faults.push(`live: the menu has no entry "${label[file]}"`);
        else if (routeOf(menu).get('page') !== name) faults.push(`live: the menu's "${label[file]}" leads to ${menu}, not to ?page=${name}`);
        // The built site's menu shows the same words, leading to the page's file.
        const builtMenu = got['built index.html'].menu[label[file]];
        if (builtMenu !== want) faults.push(`built: the menu's "${label[file]}" leads to ${JSON.stringify(builtMenu)}, not to ${file}`);
      }
      for (const name of site.nowhere) {
        for (const [surface, to] of Object.entries({ ...leads, live: got.live.names })) {
          if (to[name] !== null) faults.push(`${surface}: <a ${name}> leads to ${JSON.stringify(to[name])}, where no page has that name`);
        }
        const view = `Page not found: ${name}. Go to the home page | tab: Page not found — A site`;
        if (got.live.visits[`?page=${name}`] !== view) {
          faults.push(`live: ?page=${name} shows ${JSON.stringify(got.live.visits[`?page=${name}`])}, not the site's "page not found" view, ${JSON.stringify(view)}`);
        }
      }
      for (const [name, words] of Object.entries(site.shows ?? {})) {
        const at = got.live.visits[`?page=${name}`];
        if (at?.view != null || !at?.words.includes(words)) {
          faults.push(`live: ?page=${name} does not show its page (${JSON.stringify(words)}): ${JSON.stringify(at)?.slice(0, 200)}`);
        }
      }
      return faults;
    },
  },
  {
    name: "a book's chapter pages",
    check(site, got) {
      const faults = [];
      for (const { target, book, chapter } of site.xrefs ?? []) {
        const built = got['built index.html'];
        for (const [surface, x] of [['built', built.xrefs[target]], ['copy', got.copy.xrefs[target]]]) {
          if (!x || x.file !== chapter) faults.push(`${surface}: <xref @${target}> leads to ${JSON.stringify(x)}, not to the chapter page ${chapter}`);
        }
        if (!built.holds(chapter, target)) faults.push(`built: the chapter page ${chapter}.html does not hold #${target}`);
        const x = got.live.xrefs[target];
        if (!x || x.page !== site.names[book] || x.chapter !== chapter) faults.push(`live: <xref @${target}> leads to ${JSON.stringify(x)}, not to ?page=${site.names[book]}&chapter=${chapter}`);
        else if (got.live.visits[`?page=${x.page}&chapter=${x.chapter}#${target}`] !== true) faults.push(`live: ?page=${x.page}&chapter=${x.chapter} does not show #${target}`);
      }
      for (const { name, chapters } of site.copies ?? []) {
        const shown = got.copy.chapters[name] ?? [];
        if (JSON.stringify(shown) !== JSON.stringify(chapters)) faults.push(`the copy of ${name} names its chapters ${JSON.stringify(shown)}, not ${JSON.stringify(chapters)}`);
      }
      return faults;
    },
  },
  {
    name: 'what the site says of itself',
    check(site, got) {
      if (!site.siteSays && !site.pageSays) return [];
      const faults = [];
      // What the home page says of itself, its built page's record holds too.
      for (const { sentence } of site.pageSays ?? []) {
        if (!got['built index.html'].recap.includes(sentence)) faults.push(`the built home page's record does not hold: ${sentence}`);
      }
      // The built site and the live site each say every sentence once: what the site says with its kind, of the site's
      // main file, a fact of a menu item at that item's line on both; what a page says, of the page's file. Neither says
      // it in the words of before.
      const atOf = {};   // a sentence → where each surface says it
      for (const [surface, { said }] of Object.entries(got)) {
        if (said === null || !(surface.startsWith('built') || surface === 'live')) continue;
        for (const { sentence, kind, file } of [...(site.siteSays ?? []), ...(site.pageSays ?? [])]) {
          const saying = linesSaying(said, sentence);
          if (saying.length !== 1) faults.push(`${surface} says ${saying.length} times, not once: ${sentence}\n${said}`);
          else if (kind && !withKind(saying[0].line, kind)) faults.push(`${surface} says it with another kind than ${kind}: ${saying[0].line}`);
          else if (!aboutFile(saying[0].file, file)) faults.push(`${surface} says it of ${saying[0].file}, not of ${file}: ${saying[0].line}`);
          else (atOf[sentence] ??= {})[surface.startsWith('built') ? 'built' : 'live'] = saying[0].at;
        }
        for (const old of ['enscribe website:', 'website:build', 'failed to load', 'its address ships the failed-page view', '(site-registry:duplicate-anchor)', 'site-registry: duplicate']) {
          if (said.includes(old)) faults.push(`${surface} still says "${old}"`);
        }
      }
      for (const { sentence } of (site.siteSays ?? []).filter((said) => said.atItem)) {
        const { built, live } = atOf[sentence] ?? {};
        if (!built || built !== live) faults.push(`the built site says it at ${built ?? 'no line'} and the live site at ${live ?? 'no line'}, not both at its item's line: ${sentence}`);
      }
      return faults;
    },
  },
  {
    name: 'what is said of a name',
    check(site, got) {
      if (!site.names) return [];
      const faults = [];
      // The built site and the live site name the pages, and say each sentence once; the copy and the live folder's
      // build name none, and say none.
      for (const [surface, { said }] of Object.entries(got)) {
        if (said === null) continue;   // a built page beside the first: the build says once, for every page
        const speaks = surface.startsWith('built') || surface === 'live';
        const lines = nameLines(said);
        for (const { sentence, kind, file } of speaks ? site.named : []) {
          const saying = lines.filter(({ line }) => line.includes(sentence));
          if (saying.length !== 1) faults.push(`${surface} says ${saying.length} times, not once: ${sentence}`);
          else if (!withKind(saying[0].line, kind)) faults.push(`${surface} says it with another kind than ${kind}: ${saying[0].line}`);
          else if (!(saying[0].file === file || saying[0].file?.endsWith(`/${file}`))) faults.push(`${surface} says it of ${saying[0].file}, not of ${file}: ${saying[0].line}`);
        }
        for (const { line } of lines) {
          if (!(speaks ? site.named : []).some(({ sentence }) => line.includes(sentence))) faults.push(`${surface} says another thing of a name: ${line}`);
        }
        // The sentences of before, which named no page or another fix, are gone.
        for (const old of ['page slug collision', 'duplicate page slug', 'was normalized to', 'its title is too long for a name']) {
          if (said.includes(old)) faults.push(`${surface} still says "${old}"`);
        }
      }
      return faults;
    },
  },
  {
    name: "a book's page",
    check(site, got) {
      if (!site.bookPage) return [];
      const faults = [];
      const { tab, navs } = site.bookPage;
      const built = got['built index.html'];
      if (JSON.stringify(built.bookNavs) !== JSON.stringify(got.live.bookNavs)) {
        faults.push(`its rails and arrows differ, addresses apart:\n  built: ${built.bookNavs.join('\n         ')}\n  live:  ${got.live.bookNavs.join('\n         ')}`);
      }
      const rails = (list) => list.filter((n) => /enscribe-toc|enscribe-onthispage/.test(n)).length;
      if (!navs && (rails(built.bookNavs) || rails(got.live.bookNavs))) faults.push(`built shows ${rails(built.bookNavs)} rails and live ${rails(got.live.bookNavs)}, where it shows none`);
      if (navs && !rails(built.bookNavs)) faults.push('the built page shows no rail');
      for (const [surface, seen] of [['built', built.bookTab], ['live', got.live.bookTab]]) if (seen !== tab) faults.push(`${surface}'s tab says ${JSON.stringify(seen)}, not ${JSON.stringify(tab)}`);
      if (got.live.missingTab !== 'Page not found — A site') faults.push(`live, at a chapter the book does not have, the tab says ${JSON.stringify(got.live.missingTab)}, not "Page not found — A site"`);
      return faults;
    },
  },
  {
    name: "the website's settings on a page",
    check(site, got) {
      const faults = [];
      for (const [surface, seen] of [['built', got['built index.html']], ['copy', got.copy], ['live', got.live]]) {
        if (site.numbers && JSON.stringify(seen.numbers) !== JSON.stringify(site.numbers)) faults.push(`${surface}: the home page's sections are numbered ${JSON.stringify(seen.numbers)}, not ${JSON.stringify(site.numbers)}`);
        if (site.starred && !seen.starred) faults.push(`${surface}: the home page is not read in the website's strict mode: *plain* is not shown as written`);
      }
      return faults;
    },
  },
  {
    name: 'the words of a reference to another page',
    check(site, got) {
      const faults = [];
      for (const [target, words] of Object.entries(site.xrefWords ?? {})) {
        for (const [surface, seen] of [['built', got['built index.html'].words], ['copy', got.copy.words], ['live', got.live.words]]) {
          if (seen?.[target] !== words) faults.push(`${surface}: <xref @${target}> says ${JSON.stringify(seen?.[target])}, not ${JSON.stringify(words)}`);
        }
      }
      return faults;
    },
  },
  {
    name: 'what a link by name says',
    check(site, got) {
      if (!site.linked) return [];
      const faults = [];
      // The page's run says it, at the link: the built site, the live site and the copy each draw the home page; the live
      // folder's build draws none.
      for (const [surface, { said }] of Object.entries(got)) {
        if (said === null) continue;
        const speaks = surface.startsWith('built') || surface === 'live' || surface === 'copy';
        const lines = linesOfKind(said, 'link');
        for (const { sentence, kind } of speaks ? site.linked : []) {
          const saying = lines.filter(({ line }) => line.includes(sentence));
          if (saying.length !== 1) faults.push(`${surface} says ${saying.length} times, not once: ${sentence}`);
          else if (!withKind(saying[0].line, kind)) faults.push(`${surface} says it with another kind than ${kind}: ${saying[0].line}`);
          // A one-file copy's run has no path, so its console names no file for any message it says (#1133); the others
          // name the home page's.
          else if (surface === 'copy' ? saying[0].file !== undefined : !(saying[0].file === 'home.emd' || saying[0].file?.endsWith('/home.emd'))) faults.push(`${surface} says it of ${saying[0].file}, not of home.emd: ${saying[0].line}`);
          // At the link's line: the command's line starts with it, a page's console line gives it after the file.
          else if (surface !== 'copy' && !(/^\d+:\d+/.test(saying[0].line) || /^\[enscribe\] home\.emd:\d+/.test(saying[0].line))) faults.push(`${surface} says it at no line: ${saying[0].line}`);
        }
        // The built site writes every page, so it says the book chapter's sentence too (below).
        const allowed = [...(speaks ? site.linked : []), ...(surface.startsWith('built') && site.bookLinked ? [site.bookLinked] : [])];
        for (const { line } of lines) {
          if (!allowed.some(({ sentence }) => line.includes(sentence))) faults.push(`${surface} says another thing of a link: ${line}`);
        }
        for (const old of ['DERIVED slug', 'no page has slug']) if (said.includes(old)) faults.push(`${surface} still says "${old}"`);
      }
      // A link in a book's chapter: said once, with its kind, by the built site (of the book's file), by the live site shown
      // at the chapter, and by a one-file copy of the book's page shown at it.
      if (site.bookLinked) {
        const { sentence, kind, file, book } = site.bookLinked;
        const builtSaid = Object.entries(got).find(([surface, { said }]) => surface.startsWith('built') && said !== null)[1].said;
        for (const [surface, said] of [['built', builtSaid], ['live at the chapter', got.live.bookSaid], ['the copy of the book at the chapter', got.copy.saidOf?.[book] ?? '']]) {
          const saying = linesOfKind(said, 'link').filter(({ line }) => line.includes(sentence));
          if (saying.length !== 1) faults.push(`${surface} says ${saying.length} times, not once: ${sentence}`);
          else if (!withKind(saying[0].line, kind)) faults.push(`${surface} says it with another kind than ${kind}: ${saying[0].line}`);
          else if (surface === 'built' && !saying[0].file?.endsWith(`/${file}`)) faults.push(`${surface} says it of ${saying[0].file}, not of ${file}`);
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
  assert.deepEqual(faults, [], `the built site, the live site, the copy and the live folder's build agree:\n${faults.join('\n')}`);
  console.log(`PASS: one site made both ways — ${SITES.length} sites, ${ASPECTS.map((a) => a.name).join(', ')}: the built site, the live site, a one-file copy and the live folder's build show and say the same`);
}
