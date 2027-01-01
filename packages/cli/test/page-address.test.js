// A built page stands where its file stands in the site's folder (spec-internal-links.md, "Output URLs — a page stands
// where its file stands"; design-website-builds-files-2.md; #939, #1089), through the command an author types:
// `enscribe build site.emd -o out`.
//
// Covers:
//   - a page in a menu group is built at its file's place: a folder's page at the folder, a page's file at its name; the
//     group makes no folder
//   - the home page, whose file stands beside the main file, is the site's top; a page written in the menu stands
//     beside the main file, at <slug>.html
//   - a link between pages, and the menu's links, lead to those places
//   - a reference from a page at the site's top to a place on the home page leads to the home page
//   - `../logo.png` from a page in a folder and `/logo.png` from the home page are one file, at its own place (#1089)
//   - a home page whose file stands in a folder of its own is the site's top, and its files stay in its folder
//   - the page an item marks +homepage is the site's top, the menu keeps its order, and the README's list of pages says
//     so; `homepage=true` marks it too, and a bare `homepage` marks nothing and is said; two marked: the first is the
//     home page, said once, naming both; the first page marked -homepage with none marked is the home page all the
//     same, said; an item marked +homepage that names a page's file again makes that page the home page (#833)
//   - a page written in the menu, or kept in a folder of its own, marked +homepage, is the site's top, and
//     pageAddresses gives no file for one written in the menu
//   - a failed page at the site's top leads back to the home page (the review of #833's branch)
//   - a book page's chapter pages stand in the book's folder
//   - a page built from its own file: its editor's source and its one-file copy are named after it
//   - two pages the build would write at one place stop it, naming both, and nothing is written
//   - the review's cases: a page that fails while it is written; a page outside the site's folder; an old built page
//     beside its source; a reference to a page whose slug another shares; a page that is not there; a book whose
//     chapter has its file's name; two books' chapters of one name; a space in a name
//   - a file the menu names twice is one page at its file's address, which both items lead to; the text after the second
//     item is not shown, and the build says so; nothing is said when no text is lost; the same label under two groups
//     says nothing of a duplicate name, and two files under one label are said to collide once, as are a page whose
//     file is not there and a page of its label; one file that is not there, named twice, is one failed page (reply 82
//     to session 42)
//
// Every input is written here.

import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, relative } from 'node:path';
import { spawnSync } from 'node:child_process';
import { pageAddresses } from '../src/static-website.js';

const CLI = join(import.meta.dirname, '..', 'bin', 'enscribe.js');

function siteOf(files) {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-page-address-'));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}

const enscribe = (...args) => {
  const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' } });
  return { code: r.status, out: r.stdout, err: r.stderr };
};

function listing(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) walk(join(d, e.name));
      else out.push(relative(dir, join(d, e.name)).split('\\').join('/'));
    }
  };
  walk(dir);
  return out.sort();
}

const pagesOf = (dir) => listing(dir).filter((f) => f.endsWith('.html'));
// The values of every `href` on a page.
const hrefs = (html) => [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
// The `href` of the link with these words.
const hrefOf = (html, words) => html.match(new RegExp(`<a [^>]*href="([^"]*)"[^>]*>${words}</a>`))?.[1];

// A site whose menu puts two pages in a group, and whose files stand in folders of their own.
const SITE = {
  'site.emd': [
    '<meta type=website>', '<title | Shore>', '</meta>', '',
    '<nav>',
    '<item src="home.emd" | Home>',
    '<nav-group title="About">',
    '<item src="guide" | Guide>',
    '<item src="field/intro.emd" | Intro>',
    '</nav-group>',
    '<item | Contact>', '', 'Write to the shore.', '',
    '</nav>', '',
  ].join('\n'),
  'home.emd': '<section | Home>\n\nThe home page. <fig #fig:h src=/logo.png | The logo.>\n',
  'guide/index.emd': '<section | Guide>\n\nThe guide. See <a intro | the intro>.\n',
  'field/intro.emd': '<section | Intro>\n\nBack to <a guide | the guide>. <fig #fig:i src=../logo.png | The logo again.>\n',
  'logo.png': 'a logo',
};

const cases = [];
const kase = (name, fn) => cases.push({ name, fn });

kase('a page in a menu group is built where its file stands, and the group makes no folder', () => {
  const dir = siteOf(SITE);
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, r.err);
    const pages = pagesOf(join(dir, 'out'));
    for (const page of ['index.html', 'guide/index.html', 'field/intro.html', 'contact.html']) assert.ok(pages.includes(page), `${page} is built:\n${pages.join('\n')}`);
    assert.ok(!pages.some((p) => p.startsWith('about/')), `the group "About" makes no folder:\n${pages.join('\n')}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase('a link between pages, and the menu, lead to the pages where their files stand', () => {
  const dir = siteOf(SITE);
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, r.err);
    const intro = readFileSync(join(dir, 'out', 'field/intro.html'), 'utf8');
    assert.equal(hrefOf(intro, 'the guide'), '../guide/', "the intro's link to the guide, by its slug");
    const guide = readFileSync(join(dir, 'out', 'guide/index.html'), 'utf8');
    assert.equal(hrefOf(guide, 'the intro'), '../field/intro.html', "the guide's link to the intro, by its slug");
    const home = readFileSync(join(dir, 'out', 'index.html'), 'utf8');
    for (const to of ['guide/', 'field/intro.html', 'contact.html']) assert.ok(hrefs(home).includes(to), `the home page's menu leads to ${to}: ${hrefs(home).join(' ')}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase("a reference from a page at the site's top to a place on the home page leads to the home page", () => {
  const dir = siteOf({
    'site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<nav>\n<item src="home.emd" | Home>\n<item src="about.emd" | About>\n</nav>\n',
    'home.emd': '<section #sec:tide | Tides>\n\nThe home page.\n',
    'about.emd': '<section | About>\n\nSee <xref @sec:tide>.\n',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, r.err);
    const about = readFileSync(join(dir, 'out', 'about.html'), 'utf8');
    assert.ok(hrefs(about).includes('./#sec:tide'), `the reference leads to the home page, not to a place on about.html: ${hrefs(about).filter((h) => h.includes('tide')).join(' ')}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase('`../logo.png` from a page in a folder and `/logo.png` from the home page are one file, at its own place (#1089)', () => {
  const dir = siteOf(SITE);
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, r.err);
    const held = listing(join(dir, 'out'));
    assert.deepEqual(held.filter((f) => f.endsWith('logo.png')), ['logo.png'], `one logo, at the site's top:\n${held.join('\n')}`);
    assert.match(readFileSync(join(dir, 'out', 'field/intro.html'), 'utf8'), /src="\.\.\/logo\.png"/, 'the intro shows it by the name its author wrote');
    assert.doesNotMatch(r.err, /outside the built site/, r.err);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase("a home page whose file stands in a folder of its own is the site's top, and its files stay in its folder", () => {
  const dir = siteOf({
    'site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<nav>\n<item src="home" | Home>\n<item src="about.emd" | About>\n</nav>\n',
    'home/index.emd': '<section | Home>\n\nThe home page. <fig #fig:h src=heron.png | A heron.> See <a about | the about page>.\n',
    'home/heron.png': 'a heron',
    'about.emd': '<section | About>\n\nAbout. <fig #fig:a src=home/heron.png | The same heron.>\n',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, r.err);
    const top = readFileSync(join(dir, 'out', 'index.html'), 'utf8');
    assert.match(top, /The home page\./, "the home page is the site's top");
    assert.match(top, /src="home\/heron\.png"/, 'it shows its picture from its own folder');
    const held = listing(join(dir, 'out'));
    assert.deepEqual(held.filter((f) => f.endsWith('heron.png')), ['home/heron.png'], `one heron, in the home page's folder:\n${held.join('\n')}`);
    assert.ok(!held.includes('home/index.html'), 'the home page is built once');
    assert.equal(hrefOf(top, 'the about page'), 'about.html', 'its link to another page is written from the top, not from its folder');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// A menu whose home page is not its first page (website.md, "The home page"; #833): an author lists the blog first and
// marks the welcome page.
const marked = (welcome, about = '') => ({
  'site.emd': [
    '<meta type=website>', '<title | Shore>', '</meta>', '',
    '<nav>',
    '<item src="blog.emd" | Blog>',
    `<item src="about.emd"${about} | About>`,
    `<item src="welcome.emd"${welcome} | Welcome>`,
    '</nav>', '',
  ].join('\n'),
  'blog.emd': 'The posts.\n',
  'about.emd': 'About the shore.\n',
  'welcome.emd': 'Welcome to the shore.\n',
});
// The words of the menu's links on a page, in their order.
const menuWords = (html) => [...html.matchAll(/<a [^>]*href="[^"]*"[^>]*>(Blog|About|Welcome)<\/a>/g)].map((m) => m[1]);

kase("the page an item marks +homepage is the site's top; the menu keeps its order, and each other page stands at its file (#833)", () => {
  const dir = siteOf(marked(' +homepage'));
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, r.err);
    const top = readFileSync(join(dir, 'out', 'index.html'), 'utf8');
    assert.match(top, /Welcome to the shore\./, "the marked page is the site's top");
    assert.match(readFileSync(join(dir, 'out', 'blog.html'), 'utf8'), /The posts\./, 'the first page of the menu stands at its file');
    assert.ok(!pagesOf(join(dir, 'out')).includes('welcome.html'), 'the home page is built once');
    assert.deepEqual(menuWords(top).slice(0, 3), ['Blog', 'About', 'Welcome'], 'the menu keeps its order');
    assert.equal(hrefOf(top, 'Blog'), 'blog.html', 'the menu leads to the first page at its file');
    assert.match(top, /<title>Shore<\/title>/, "the home page's tab shows the site's name");
    assert.match(readFileSync(join(dir, 'out', 'blog.html'), 'utf8'), /<title>Blog — Shore<\/title>/, "another page's tab shows its own title");
    const listed = pageAddresses({ masterSource: marked(' +homepage')['site.emd'], masterDir: dir });
    assert.deepEqual(listed.map((p) => [p.title, p.address, p.home]), [['Blog', 'blog.html', false], ['About', 'about.html', false], ['Welcome', '', true]],
      "the README's list of pages says the marked page is the site's address");
    assert.doesNotMatch(`${r.out}\n${r.err}`, /homepage/, `nothing is said:\n${r.out}\n${r.err}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase('`homepage=true` marks the home page too; a bare `homepage` marks nothing, and is said', () => {
  for (const [written, home, said] of [[' homepage=true', /Welcome to the shore\./, null], [' homepage', /The posts\./, /a bare `homepage` sets nothing/]]) {
    const dir = siteOf(marked(written));
    try {
      const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
      assert.equal(r.code, 0, r.err);
      assert.match(readFileSync(join(dir, 'out', 'index.html'), 'utf8'), home, `<item${written}>: the site's top`);
      if (said) assert.match(`${r.out}\n${r.err}`, said, `<item${written}> is said:\n${r.out}\n${r.err}`);
      else assert.doesNotMatch(`${r.out}\n${r.err}`, /homepage/, `<item${written}>: nothing is said:\n${r.out}\n${r.err}`);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
});

kase('two items marked +homepage: the first marked is the home page, and the build says so once, naming both', () => {
  const dir = siteOf(marked(' +homepage', ' +homepage'));
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, `the build goes on:\n${r.out}\n${r.err}`);
    assert.match(readFileSync(join(dir, 'out', 'index.html'), 'utf8'), /About the shore\./, "the first marked page is the site's top");
    assert.match(readFileSync(join(dir, 'out', 'welcome.html'), 'utf8'), /Welcome to the shore\./, 'the other stands at its file');
    const said = `${r.out}\n${r.err}`.split('\n').filter((l) => /homepage/.test(l));
    assert.equal(said.length, 1, `the build says it once:\n${r.out}\n${r.err}`);
    assert.match(said[0], /"About"/, `it names the first: ${said[0]}`);
    assert.match(said[0], /"Welcome"/, `and the other: ${said[0]}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase('the first page marked -homepage, and no page marked +homepage: it is the home page all the same, and the build says so', () => {
  const dir = siteOf({ ...marked(''), 'site.emd': marked('')['site.emd'].replace('<item src="blog.emd" |', '<item src="blog.emd" -homepage |') });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, r.err);
    assert.match(readFileSync(join(dir, 'out', 'index.html'), 'utf8'), /The posts\./, 'the first page of the menu is the home page');
    const said = `${r.out}\n${r.err}`.split('\n').filter((l) => /homepage/.test(l));
    assert.equal(said.length, 1, `the build says it once:\n${r.out}\n${r.err}`);
    assert.match(said[0], /"Blog"/, `it names the page: ${said[0]}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase('an item marked +homepage that names a page\'s file again: that page is the home page', () => {
  const files = marked('');
  const dir = siteOf({ ...files, 'site.emd': files['site.emd'].replace('</nav>', '<item src="about.emd" +homepage | Start here>\n</nav>') });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, r.err);
    const top = readFileSync(join(dir, 'out', 'index.html'), 'utf8');
    assert.match(top, /About the shore\./, "the page the item leads to is the site's top");
    assert.ok(!pagesOf(join(dir, 'out')).includes('about.html'), 'and it is built once');
    assert.equal(hrefOf(top, 'About'), hrefOf(top, 'Start here'), 'both items lead to it');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase('a page written in the menu, or kept in a folder of its own, marked +homepage, is the site\'s top', () => {
  const inMenu = siteOf({
    'site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<nav>\n<item src="blog.emd" | Blog>\n<item +homepage | Welcome>\n\nWritten in the menu.\n\n</nav>\n',
    'blog.emd': 'The posts.\n',
  });
  const inFolder = siteOf({
    'site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<nav>\n<item src="blog.emd" | Blog>\n<item src="welcome" +homepage | Welcome>\n</nav>\n',
    'blog.emd': 'The posts.\n',
    'welcome/index.emd': 'Welcome. <fig src=heron.png | A heron.>\n',
    'welcome/heron.png': 'a heron',
  });
  try {
    let r = enscribe('build', join(inMenu, 'site.emd'), '-o', join(inMenu, 'out'));
    assert.equal(r.code, 0, r.err);
    assert.match(readFileSync(join(inMenu, 'out', 'index.html'), 'utf8'), /Written in the menu\./, 'a page written in the menu is the site\'s top');
    const listed = pageAddresses({ masterSource: readFileSync(join(inMenu, 'site.emd'), 'utf8'), masterDir: inMenu });
    assert.deepEqual(listed.map((p) => [p.title, p.address, p.home, p.sourceFile]), [['Blog', 'blog.html', false, 'blog.emd'], ['Welcome', '', true, null]],
      'its row is the home page\'s, and it has no file');
    r = enscribe('build', join(inFolder, 'site.emd'), '-o', join(inFolder, 'out'));
    assert.equal(r.code, 0, r.err);
    const top = readFileSync(join(inFolder, 'out', 'index.html'), 'utf8');
    assert.match(top, /Welcome\./, 'a page kept in a folder of its own is the site\'s top');
    assert.match(top, /src="welcome\/heron\.png"/, 'it shows its picture from its own folder');
    assert.ok(!pagesOf(join(inFolder, 'out')).includes('welcome/index.html'), 'and it is built once');
  } finally {
    rmSync(inMenu, { recursive: true, force: true });
    rmSync(inFolder, { recursive: true, force: true });
  }
});

kase('a failed page at the site\'s top leads back to the home page, as on the live site', () => {
  // The review of #833's branch: the link was the way up to the top, '' from a page there, so it was left out.
  const files = marked(' +homepage');
  const dir = siteOf({ ...files, 'site.emd': files['site.emd'].replace('</nav>', '<item src="gone.emd" | Gone>\n</nav>') });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, r.err);
    const gone = readFileSync(join(dir, 'out', 'gone.html'), 'utf8');
    assert.match(gone, /enscribe-website-pageerror/, 'the page shows the failed page');
    assert.equal(hrefOf(gone, 'Go to the home page'), './', 'its link leads to the home page, at the site\'s top');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase("a book page's chapter pages stand in the book's folder", () => {
  const dir = siteOf({
    'site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<nav>\n<item src="home.emd" | Home>\n<nav-group title="Books">\n<item src="shelf" | Shelf>\n</nav-group>\n</nav>\n',
    'home.emd': 'Home.\n',
    'shelf/index.emd': '<meta type=book>\n<title | Shelf>\n</meta>\n\n<chapter src=leaves.emd | Leaves>\n\n<chapter src=roots.emd | Roots>\n',
    'shelf/leaves.emd': '<section | On leaves>\n\nLeaves.\n',
    'shelf/roots.emd': '<section | On roots>\n\nRoots.\n',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, r.err);
    const pages = pagesOf(join(dir, 'out'));
    assert.ok(pages.includes('shelf/index.html'), pages.join('\n'));
    assert.ok(pages.filter((p) => p.startsWith('shelf/') && p !== 'shelf/index.html').length >= 2, `the chapters stand in shelf/:\n${pages.join('\n')}`);
    assert.ok(!pages.some((p) => p.startsWith('books/')), `the group makes no folder:\n${pages.join('\n')}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase("a page built from its own file: its editor's source and its one-file copy are named after it", () => {
  const dir = siteOf({
    ...SITE,
    'site.emd': SITE['site.emd'].replace('</meta>\n', '</meta>\n\n<config +editable />\n'),
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'), '--site-url', 'https://example.org/shore/', '--one-file', 'intro');
    assert.equal(r.code, 0, r.err);
    const held = listing(join(dir, 'out'));
    assert.ok(held.includes('field/intro.enscribe-source.json'), `the intro's source beside it, named after it:\n${held.join('\n')}`);
    assert.ok(held.includes('guide/enscribe-source.json'), `the guide's source, beside a folder's page:\n${held.join('\n')}`);
    assert.match(readFileSync(join(dir, 'out', 'field/intro.html'), 'utf8'), /intro\.enscribe-source\.json/, "the intro's editor reads its own source");
    assert.ok(held.includes('field/intro.one-file.html'), `the intro's one-file copy, named after it:\n${held.join('\n')}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase('two pages the build would write at one place stop it, naming both, and nothing is written', () => {
  const dir = siteOf({
    'site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<nav>\n<item src="home.emd" | Home>\n<item src="about.emd" | About us>\n<item | About>\n\nWritten in the menu.\n</nav>\n',
    'home.emd': 'Home.\n',
    'about.emd': '<meta slug=about-us>\n\nAbout, from its file.\n',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 1, `the build stops:\n${r.out}\n${r.err}`);
    assert.match(r.err, /would both be written at about\.html/, r.err);
    assert.deepEqual(listing(join(dir, 'out')), [], 'nothing is written');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ── The review of page-address: each case below failed on its first fix ──

kase("a page that fails while it is written ships its failed page at its own place, and the build goes on (#405)", () => {
  // A picture named by a folder: an editable page's mark reads it, and that fails.
  const dir = siteOf({
    'site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<config +editable />\n\n<nav>\n<item src="home.emd" | Home>\n<item src="about.emd" | About>\n</nav>\n',
    'home.emd': 'Home.\n',
    'about.emd': '<section | About>\n\n<fig #fig:x src=img.png | A picture.>\n',
    'img.png/keep.txt': 'a folder, not a picture',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, r.err);
    assert.match(readFileSync(join(dir, 'out', 'about.html'), 'utf8'), /enscribe-website-pageerror/, 'the page that failed is shown as failed, at its place');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase("a page whose file stands outside the site's folder is not written outside the built site", () => {
  const dir = siteOf({
    'site/site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<nav>\n<item src="home.emd" | Home>\n<item src="../outside/escape.emd" | Escape>\n</nav>\n',
    'site/home.emd': 'Home.\n',
    'outside/escape.emd': 'Words from outside.\n',
  });
  try {
    const r = enscribe('build', join(dir, 'site', 'site.emd'), '-o', join(dir, 'out', 'built'));
    assert.equal(r.code, 0, r.err);
    assert.deepEqual(readdirSync(join(dir, 'out')), ['built'], 'nothing is written beside the built site');
    assert.match(r.err, /escape\.emd[^\n]*outside the site's folder/, `the build says why the page is not there: ${r.err}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase("an old built page left beside its source is not published: the page built from the source stands at its place", () => {
  // A file a page does not name is not published (website.md, "What a website's outputs hold"; reply 76): before
  // output-files, the sweep copied it over the new page (the review of page-address, H4).
  const dir = siteOf({
    'site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<nav>\n<item src="home.emd" | Home>\n<item src="guide/intro.emd" | Intro>\n</nav>\n',
    'home.emd': 'Home.\n',
    'guide/intro.emd': 'The intro.\n',
    'guide/intro.html': '<p>STALE</p>\n',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, r.err);
    const page = readFileSync(join(dir, 'out', 'guide/intro.html'), 'utf8');
    assert.ok(page.includes('The intro.') && !page.includes('STALE'), 'the page built from its source stands at its place');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase('a reference to a place on a page whose slug another page shares leads to the page that holds it', () => {
  const dir = siteOf({
    'site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<nav>\n<item src="home.emd" | Home>\n<item src="a" | A>\n<item src="b" | B>\n</nav>\n',
    'home.emd': 'See <xref @sec:a1>.\n',
    'a/index.emd': '<meta type=book slug=dup>\n<title | A>\n</meta>\n\n<chapter | One>\n\n<section #sec:a1 | Here>\n\nIn A.\n',
    'b/index.emd': '<meta slug=dup>\n<title | B>\n</meta>\n\nB.\n',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, r.err);
    const home = readFileSync(join(dir, 'out', 'index.html'), 'utf8');
    assert.ok(hrefs(home).includes('a/one.html#sec:a1'), `the reference leads to A's chapter: ${hrefs(home).filter((h) => h.includes('sec:a1')).join(' ')}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase('a page whose file is not there has no one-file copy, and the build says the site has no such page to copy', () => {
  // A failed page is a page a link by its name leads to (its failed page), but no page with a source the copy carries.
  const dir = siteOf({
    'site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<nav>\n<item src="home.emd" | Home>\n<item src="gone.emd" | Gone>\n</nav>\n',
    'home.emd': 'Home.\n',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'), '--site-url', 'https://example.org/', '--one-file', 'gone');
    assert.notEqual(r.code, 0, 'the build stops');
    assert.match(r.err, /--one-file gone: the site has no page of that name/, `it says why: ${r.err}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase('a page whose file is not there stands where its name points, so it meets no other page', () => {
  const dir = siteOf({
    'site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<nav>\n<item src="home.emd" | Home>\n<item src="drafts/missing.emd" | Notes>\n<item src="notes.emd" | Notes>\n</nav>\n',
    'home.emd': 'Home.\n',
    'notes.emd': 'The notes.\n',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, r.err);
    assert.match(readFileSync(join(dir, 'out', 'drafts/missing.html'), 'utf8'), /enscribe-website-pageerror/, 'the missing page is shown failed where its name points');
    assert.match(readFileSync(join(dir, 'out', 'notes.html'), 'utf8'), /The notes\./, 'the page of the same title stands at its file');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase("a book written in one file keeps its cover's name: a chapter of the same name takes another", () => {
  const dir = siteOf({
    'site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<nav>\n<item src="home.emd" | Home>\n<item src="methods.emd" | Methods>\n</nav>\n',
    'home.emd': 'Home.\n',
    'methods.emd': '<meta type=book>\n<title | Methods>\n</meta>\n\n<chapter | Methods>\n\nHow it was done.\n',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, r.err);
    const pages = pagesOf(join(dir, 'out'));
    assert.ok(pages.includes('methods.html') && pages.includes('methods-2.html'), `the cover and its chapter: ${pages.join(' ')}`);
    assert.match(readFileSync(join(dir, 'out', 'methods-2.html'), 'utf8'), /How it was done\./, 'the chapter keeps its words');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// A file the menu names twice is one page (spec-internal-links.md, "A file is one page"; reply 82 to session 42): an
// author lists the page under two groups, and writes a line after each item.
const TWICE = {
  'site.emd': [
    '<meta type=website>', '<title | Shore>', '</meta>', '',
    '<nav>',
    '<item src="home.emd" | Home>',
    '<nav-group title="Start">',
    '<item src="guide/intro.emd" | Intro>', '', 'Read this first.', '',
    '</nav-group>',
    '<nav-group title="Reference">',
    '<item src="guide/intro.emd" | Intro again>', '', 'Read this again.', '',
    '</nav-group>',
    '</nav>', '',
  ].join('\n'),
  'home.emd': 'Home.\n',
  'guide/intro.emd': 'The intro.\n',
};

kase("a file the menu names twice is one page at its file's address, which both items lead to", () => {
  const dir = siteOf(TWICE);
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, `the build goes on:\n${r.out}\n${r.err}`);
    const pages = pagesOf(join(dir, 'out'));
    assert.deepEqual(pages.filter((p) => readFileSync(join(dir, 'out', p), 'utf8').includes('The intro.')), ['guide/intro.html'], `one page holds the intro: ${pages.join(' ')}`);
    assert.ok(!pages.some((p) => /again/.test(p)), `no page is built for the second item: ${pages.join(' ')}`);
    const home = readFileSync(join(dir, 'out', 'index.html'), 'utf8');
    assert.equal(hrefOf(home, 'Intro'), 'guide/intro.html', 'the first item leads to the page');
    assert.equal(hrefOf(home, 'Intro again'), 'guide/intro.html', 'the second item, with its own words, leads to the same page');
    // The README's links to the site's pages (pageAddresses) list the page once.
    const listed = pageAddresses({ masterSource: TWICE['site.emd'], masterDir: dir }).map((p) => p.address);
    assert.deepEqual(listed, ['', 'guide/intro.html'], 'the page is listed once');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase('the text written after the second item is not shown, and the build says so, naming the file and the item', () => {
  const dir = siteOf(TWICE);
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, r.err);
    const intro = readFileSync(join(dir, 'out', 'guide/intro.html'), 'utf8');
    assert.match(intro, /Read this first\./, "the first item's text joins the page");
    assert.doesNotMatch(intro, /Read this again\./, "the second item's text is not shown");
    const said = `${r.out}\n${r.err}`.split('\n').filter((l) => /guide\/intro\.emd/.test(l) && /again/.test(l));
    assert.equal(said.length, 1, `the build says it once:\n${r.out}\n${r.err}`);
    assert.match(said[0], /"Intro again"/, `it names the item: ${said[0]}`);
    assert.match(said[0], /not shown/, `it says the text is not shown: ${said[0]}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase('a file named twice with no text after the second item: nothing is lost, and nothing is said of it', () => {
  const dir = siteOf({
    'site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<nav>\n<item src="home.emd" | Home>\n<item src="guide" | Guide>\n<nav-group title="Again">\n<item src="guide/index.emd" | Guide again>\n</nav-group>\n</nav>\n',
    'home.emd': 'Home.\n',
    'guide/index.emd': 'The guide.\n',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, r.err);
    const home = readFileSync(join(dir, 'out', 'index.html'), 'utf8');
    // `guide` and `guide/index.emd` name one file.
    assert.equal(hrefOf(home, 'Guide'), 'guide/', 'the first item leads to the page');
    assert.equal(hrefOf(home, 'Guide again'), 'guide/', 'the second leads to the same page');
    assert.doesNotMatch(`${r.out}\n${r.err}`, /again|twice|duplicate/i, `nothing is said:\n${r.out}\n${r.err}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase('a file listed under two groups with the same label: one page, and no word of a duplicate name', () => {
  // The way an author most likely writes it (the review of reply 82's branch): the same item, in two groups.
  const dir = siteOf({
    'site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<nav>\n<item src="home.emd" | Home>\n<nav-group title="Start">\n<item src="guide/intro.emd" | Intro>\n</nav-group>\n<nav-group title="Reference">\n<item src="guide/intro.emd" | Intro>\n</nav-group>\n</nav>\n',
    'home.emd': 'Home.\n',
    'guide/intro.emd': 'The intro.\n',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, r.err);
    const home = readFileSync(join(dir, 'out', 'index.html'), 'utf8');
    assert.deepEqual([...home.matchAll(/<a [^>]*href="([^"]*)"[^>]*>Intro<\/a>/g)].map((m) => m[1]), ['guide/intro.html', 'guide/intro.html'], 'both items lead to the page');
    // The one sentence of a name another page has (settlePageNames; website.md, "What the site says of a name").
    assert.doesNotMatch(`${r.out}\n${r.err}`, /has the name "[^"]*" already/, `nothing is said of a duplicate name:\n${r.out}\n${r.err}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase('two files under one label are two pages, and the build says their names collide once', () => {
  const dir = siteOf({
    'site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<nav>\n<item src="home.emd" | Home>\n<item src="a/notes.emd" | Notes>\n<item src="b/notes.emd" | Notes>\n</nav>\n',
    'home.emd': 'Home.\n',
    'a/notes.emd': 'The first notes.\n',
    'b/notes.emd': 'The second notes.\n',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, r.err);
    assert.ok(pagesOf(join(dir, 'out')).includes('a/notes.html') && pagesOf(join(dir, 'out')).includes('b/notes.html'), 'each file is its own page');
    const said = `${r.out}\n${r.err}`.split('\n').filter((l) => /has the name "notes" already/.test(l));
    assert.equal(said.length, 1, `the collision is said once:\n${r.out}\n${r.err}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase('a page whose file is not there and a page of the same label each keep their own address, and the collision is said once', () => {
  // The failed page's name is settled with the others', as the live page settles it (website.md, "Page identity").
  const dir = siteOf({
    'site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<nav>\n<item src="home.emd" | Home>\n<item src="missing.emd" | Draft>\n<item src="real.emd" | Draft>\n</nav>\n',
    'home.emd': 'Home.\n',
    'real.emd': 'The real draft.\n',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, r.err);
    const home = readFileSync(join(dir, 'out', 'index.html'), 'utf8');
    assert.deepEqual([...home.matchAll(/<a [^>]*href="([^"]*)"[^>]*>Draft<\/a>/g)].map((m) => m[1]), ['missing.html', 'real.html'], 'each item leads to its own page');
    const lines = `${r.out}\n${r.err}`.split('\n');
    const at = lines.flatMap((l, i) => (/has the name "draft" already/.test(l) ? [i] : []));
    assert.equal(at.length, 1, `the collision is said once:\n${r.out}\n${r.err}`);
    assert.match(lines[at[0]], /the page "missing\.emd" has the name "draft" already: this page is named "draft-2"\. To choose another name, give it a <meta slug> or another title\./,
      `the readable page is renamed, with advice it can take: ${lines[at[0]]}`);
    // The command lists the sentence under the file it is about, the page renamed.
    const heading = lines.slice(0, at[0]).reverse().find((l) => l && !/^\s/.test(l));
    assert.ok(heading?.trim().endsWith('real.emd'), `said of the page renamed: ${heading}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase('a page whose file is not there is named by its label in the menu\'s order, as on the live site', () => {
  // The first page of the label names itself by its <meta slug>: the names come from the pages, in the menu's order.
  const dir = siteOf({
    'site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<nav>\n<item src="home.emd" | Home>\n<item src="alpha.emd" | Draft>\n<item src="gone.emd" | Draft>\n<item src="real.emd" | Draft>\n</nav>\n',
    'home.emd': 'Home. See <a draft | the draft>.\n',
    'alpha.emd': '<meta type=article slug=alpha>\n<title | Alpha>\n</meta>\n\nA draft with a name of its own.\n',
    'real.emd': 'The real draft.\n',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, r.err);
    const home = readFileSync(join(dir, 'out', 'index.html'), 'utf8');
    assert.equal(hrefOf(home, 'the draft'), 'gone.html', '<a draft> is the page whose file is not there, as the live site names it');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase('a page that is not read, renamed for a collision, is told to take another label in the menu, not a <meta slug>', () => {
  // A page named by a web address is never read (#1050): only its label in the menu names it.
  const dir = siteOf({
    'site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<nav>\n<item src="home.emd" | Home>\n<item src="notes.emd" | Notes>\n<item src="https://example.com/notes.emd" | Notes>\n</nav>\n',
    'home.emd': 'Home.\n',
    'notes.emd': 'The notes.\n',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, r.err);
    const said = `${r.out}\n${r.err}`.split('\n').filter((l) => /has the name "notes" already/.test(l));
    assert.equal(said.length, 1, `the collision is said once:\n${r.out}\n${r.err}`);
    assert.match(said[0], /another label in the menu/, `the advice: ${said[0]}`);
    assert.doesNotMatch(said[0], /<meta slug/, `no <meta slug> for a page that is not read: ${said[0]}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase('two items that name one file that is not there are one failed page, said once, and the build goes on', () => {
  const dir = siteOf({
    'site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<nav>\n<item src="home.emd" | Home>\n<item src="drafts/missing.emd" | Draft>\n<item src="drafts/missing.emd" | Draft again>\n</nav>\n',
    'home.emd': 'Home.\n',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, `the build goes on:\n${r.out}\n${r.err}`);
    assert.ok(pagesOf(join(dir, 'out')).includes('drafts/missing.html'), 'the failed page stands where its name points');
    const home = readFileSync(join(dir, 'out', 'index.html'), 'utf8');
    assert.equal(hrefOf(home, 'Draft'), 'drafts/missing.html');
    assert.equal(hrefOf(home, 'Draft again'), 'drafts/missing.html');
    const said = `${r.out}\n${r.err}`.split('\n').filter((l) => /could not load "drafts\/missing\.emd"/.test(l));
    assert.equal(said.length, 1, `the page is said once:\n${r.out}\n${r.err}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase("two books written in files beside each other, whose chapters share a name, stop the build, and it says what can be done", () => {
  const dir = siteOf({
    'site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<nav>\n<item src="home.emd" | Home>\n<item src="tides.emd" | Tides>\n<item src="birds.emd" | Birds>\n</nav>\n',
    'home.emd': 'Home.\n',
    'tides.emd': '<meta type=book>\n<title | Tides>\n</meta>\n\n<chapter | Introduction>\n\nTides.\n',
    'birds.emd': '<meta type=book>\n<title | Birds>\n</meta>\n\n<chapter | Introduction>\n\nBirds.\n',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 1, `the build stops:\n${r.out}\n${r.err}`);
    assert.match(r.err, /would both be written at introduction\.html/, r.err);
    assert.match(r.err, /folder of its own/, `it says a book can be kept in a folder of its own: ${r.err}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase("a page's address is written as a web address: a space in its file's name", () => {
  const dir = siteOf({
    'site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<nav>\n<item src="home.emd" | Home>\n<item src="field notes.emd" | Notes>\n</nav>\n',
    'home.emd': 'Home.\n',
    'field notes.emd': 'The notes.\n',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, r.err);
    assert.ok(pagesOf(join(dir, 'out')).includes('field notes.html'), 'the page stands at its file');
    assert.ok(hrefs(readFileSync(join(dir, 'out', 'index.html'), 'utf8')).includes('field%20notes.html'), 'the menu links it by its web address');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

export async function run_tests() {
  let failed = 0;
  for (const { name, fn } of cases) {
    try { await fn(); console.log(`PASS: ${name}`); } catch (err) { failed += 1; console.log(`FAIL: ${name}\n  ${err.message.split('\n').join('\n  ')}`); }
  }
  if (failed) throw new Error(`page-address: ${failed} of ${cases.length} cases failed`);
  console.log(`page-address: ${cases.length}/${cases.length} passed`);
}

if (import.meta.url === `file://${process.argv[1]}`) run_tests().catch((err) => { console.log(`FAIL: ${err.message}`); process.exit(1); });
