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
//   - a book page's chapter pages stand in the book's folder
//   - a page built from its own file: its editor's source and its one-file copy are named after it
//   - two pages the build would write at one place stop it, naming both, and nothing is written
//
// Every input is written here.

import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, relative } from 'node:path';
import { spawnSync } from 'node:child_process';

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

// A site whose menu puts two pages in a group, and whose files stand in folders of their own.
const SITE = {
  'site.emd': [
    '<meta type=website>', '<title | Shore>', '</meta>', '',
    '<nav>',
    '<item src="home.emd" | Home>',
    '<nav-group title="About">',
    '<item src="guide" | Guide>',
    '<item src="notes/intro.emd" | Intro>',
    '</nav-group>',
    '<item | Contact>', '', 'Write to the shore.', '',
    '</nav>', '',
  ].join('\n'),
  'home.emd': '<section | Home>\n\nThe home page. <fig #fig:h src=/logo.png | The logo.>\n',
  'guide/index.emd': '<section | Guide>\n\nThe guide. See <a {intro} | the intro>.\n',
  'notes/intro.emd': '<section | Intro>\n\nBack to <a {guide} | the guide>. <fig #fig:i src=../logo.png | The logo again.>\n',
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
    for (const page of ['index.html', 'guide/index.html', 'notes/intro.html', 'contact.html']) assert.ok(pages.includes(page), `${page} is built:\n${pages.join('\n')}`);
    assert.ok(!pages.some((p) => p.startsWith('about/')), `the group "About" makes no folder:\n${pages.join('\n')}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase('a link between pages, and the menu, lead to the pages where their files stand', () => {
  const dir = siteOf(SITE);
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, r.err);
    const intro = readFileSync(join(dir, 'out', 'notes/intro.html'), 'utf8');
    assert.ok(hrefs(intro).includes('../guide/'), `the intro's link to the guide: ${hrefs(intro).join(' ')}`);
    const guide = readFileSync(join(dir, 'out', 'guide/index.html'), 'utf8');
    assert.ok(hrefs(guide).includes('../notes/intro.html'), `the guide's link to the intro: ${hrefs(guide).join(' ')}`);
    const home = readFileSync(join(dir, 'out', 'index.html'), 'utf8');
    for (const to of ['guide/', 'notes/intro.html', 'contact.html']) assert.ok(hrefs(home).includes(to), `the home page's menu leads to ${to}: ${hrefs(home).join(' ')}`);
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
    assert.match(readFileSync(join(dir, 'out', 'notes/intro.html'), 'utf8'), /src="\.\.\/logo\.png"/, 'the intro shows it by the name its author wrote');
    assert.doesNotMatch(r.err, /outside the built site/, r.err);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase("a home page whose file stands in a folder of its own is the site's top, and its files stay in its folder", () => {
  const dir = siteOf({
    'site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<nav>\n<item src="home" | Home>\n<item src="about.emd" | About>\n</nav>\n',
    'home/index.emd': '<section | Home>\n\nThe home page. <fig #fig:h src=heron.png | A heron.>\n',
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
    'site.emd': SITE['site.emd'].replace('</meta>\n', '</meta>\n\n<config editable />\n'),
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'), '--site-url', 'https://example.org/shore/', '--one-file', 'intro');
    assert.equal(r.code, 0, r.err);
    const held = listing(join(dir, 'out'));
    assert.ok(held.includes('notes/intro.enscribe-source.json'), `the intro's source beside it, named after it:\n${held.join('\n')}`);
    assert.ok(held.includes('guide/enscribe-source.json'), `the guide's source, beside a folder's page:\n${held.join('\n')}`);
    assert.match(readFileSync(join(dir, 'out', 'notes/intro.html'), 'utf8'), /intro\.enscribe-source\.json/, "the intro's editor reads its own source");
    assert.ok(held.includes('notes/intro.one-file.html'), `the intro's one-file copy, named after it:\n${held.join('\n')}`);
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

export async function run_tests() {
  let failed = 0;
  for (const { name, fn } of cases) {
    try { await fn(); console.log(`PASS: ${name}`); } catch (err) { failed += 1; console.log(`FAIL: ${name}\n  ${err.message.split('\n').join('\n  ')}`); }
  }
  if (failed) throw new Error(`page-address: ${failed} of ${cases.length} cases failed`);
  console.log(`page-address: ${cases.length}/${cases.length} passed`);
}

if (import.meta.url === `file://${process.argv[1]}`) run_tests().catch((err) => { console.log(`FAIL: ${err.message}`); process.exit(1); });
