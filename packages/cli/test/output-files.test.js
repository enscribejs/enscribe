// What a website's outputs hold (website.md, "What a website's outputs hold"; design-website-builds-files-1.md): the
// pages the main file names, the files those pages name, and the site's own files; nothing else. Through the command
// line an author types: `enscribe build site.emd -o out` and `enscribe build site.emd --live -o out`.
//
// Covers:
//   - a file beside a page that nothing names is not published, built or live (#1088; reply 76's probe)
//   - a file a page links to is published, whether the page is in a folder of its own or at the site's top
//   - two different files at one place stop the build before it writes anything, naming both (#1092): a page's file
//     and the page itself, a page's file and the live page's own file; two pages' files each stay at their own place
//   - a website's live folder holds the icon its main file names (#1093)
//   - a website's live folder holds what a page written in the menu shows
//   - a file the menu names twice: the built site and the live folder hold what the first item's text shows, not the
//     second's (reply 82 to session 42)
//   - a website's live folder goes on past a part that is not there, and says so, as the built site does
//   - a warning about the menu's text, made by one of the earliest steps, is said once (#1104)
//   - the review's cases: a link to a page written in HTML; a <config> in the menu's text; a missing picture said
//     whatever another page links; a data: icon; a live folder built with no read; clashes with the editor's file and
//     the live page; two spellings of one file
//
// Every input is written here.

import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, relative } from 'node:path';
import { spawnSync } from 'node:child_process';
import { buildLiveFolder } from '../src/build-live.js';

const CLI = join(import.meta.dirname, '..', 'bin', 'enscribe.js');

// A folder holding `files` (path → text), in a new folder of its own.
function siteOf(files) {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-output-files-'));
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

// Every file under `dir`, by its path from `dir`, with `/` between folders.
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

const MAIN = (items, meta = '') => `<meta type=website${meta}>\n<title | Shore>\n</meta>\n\n<nav>\n${items}\n</nav>\n`;

const cases = [];
const kase = (name, fn) => cases.push({ name, fn });

kase('a file beside a page that nothing names is not in the built site (#1088, reply 76)', () => {
  const dir = siteOf({
    'site.emd': MAIN('<item src="home.emd" +homepage | Home>\n<item src="guide" | Guide>'),
    'home.emd': 'The home page.\n',
    'guide/index.emd': '<section | Guide>\n\nThe guide.\n',
    'guide/secret.txt': 'not for the site\n',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, r.err);
    const held = listing(join(dir, 'out'));
    assert.ok(held.includes('guide/index.html'), `the guide is built:\n${held.join('\n')}`);
    assert.ok(!held.some((f) => /secret\.txt$/.test(f)), `no secret.txt is published:\n${held.join('\n')}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase("a file beside a page that nothing names is not in a website's live folder (#1088)", () => {
  const dir = siteOf({
    'site.emd': MAIN('<item src="home.emd" +homepage | Home>\n<item src="guide" | Guide>'),
    'home.emd': 'The home page.\n',
    'guide/index.emd': '<section | Guide>\n\nThe guide.\n',
    'guide/secret.txt': 'not for the site\n',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '--live', '-o', join(dir, 'live'));
    assert.equal(r.code, 0, r.err);
    const held = listing(join(dir, 'live'));
    assert.ok(held.includes('guide/index.emd'), `the guide is held:\n${held.join('\n')}`);
    assert.ok(!held.some((f) => /secret\.txt$/.test(f)), `no secret.txt is held:\n${held.join('\n')}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase('a file a page links to is in the built site, from a page at the top and from a page in a folder', () => {
  const dir = siteOf({
    'site.emd': MAIN('<item src="home.emd" +homepage | Home>\n<item src="guide" | Guide>'),
    'home.emd': 'See <a report.pdf | the report>.\n',
    'report.pdf': '%PDF-1.4 the report\n',
    'guide/index.emd': '<section | Guide>\n\nSee <a notes.txt | the notes>.\n',
    'guide/notes.txt': 'the notes\n',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, r.err);
    const held = listing(join(dir, 'out'));
    assert.ok(held.includes('report.pdf'), `the home page's linked report is published:\n${held.join('\n')}`);
    assert.ok(held.includes('guide/notes.txt'), `the guide's linked notes are published:\n${held.join('\n')}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase("a page's file at the page's own place stops the built site, naming both, and nothing is written (#1092)", () => {
  const dir = siteOf({
    'site.emd': MAIN('<item src="home.emd" +homepage | Home>\n<item src="guide" | Guide>'),
    'home.emd': 'The home page.\n',
    'guide/index.emd': '<section | Guide>\n\nAn <a index.html | old page>.\n',
    'guide/index.html': '<p>an old page</p>\n',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 1, `the build stops:\n${r.out}\n${r.err}`);
    assert.match(r.err, /would both be written at guide\/index\.html/, r.err);
    assert.match(r.err, /guide\/index\.html \(named by guide\/index\.emd\)/, `it names the page's file and who names it:\n${r.err}`);
    assert.match(r.err, /the page guide\b/, `it names the page:\n${r.err}`);
    assert.deepEqual(listing(join(dir, 'out')), [], 'nothing is written');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase('a home page kept in a folder and another page each name their own logo.png: each stays at its own place (#1092, #1088, #939)', () => {
  // Two pages' files cannot meet: each stands at its own place (spec-internal-links.md, "Output URLs"). Before #939 the home
  // page was built at the site's top with its files beside it, so its logo.png met the site's.
  const dir = siteOf({
    'site.emd': MAIN('<item src="pages/home" +homepage | Home>\n<item src="about.emd" | About>'),
    'pages/home/index.emd': '<fig #fig:a src=logo.png | The home logo.>\n',
    'pages/home/logo.png': 'home logo',
    'about.emd': '<fig #fig:b src=/logo.png | The site logo.>\n',
    'logo.png': 'site logo',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, r.err);
    const held = listing(join(dir, 'out'));
    assert.deepEqual(held.filter((f) => f.endsWith('logo.png')), ['logo.png', 'pages/home/logo.png'], `two logos, each at its own place:\n${held.join('\n')}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase("a page's file at the place of the live page's own file stops the live build, naming both (#1092)", () => {
  const dir = siteOf({
    'site.emd': MAIN('<item src="home.emd" +homepage | Home>'),
    'home.emd': 'The page uses <a default.css | my style>.\n',
    'default.css': 'p { color: teal }\n',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '--live', '--assets', 'siblings', '-o', join(dir, 'live'));
    assert.equal(r.code, 1, `the build stops:\n${r.out}\n${r.err}`);
    assert.match(r.err, /default\.css \(named by home\.emd\) and the live page's style sheet would both be written at default\.css/, r.err);
    assert.deepEqual(listing(join(dir, 'live')), [], 'nothing is written');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase("a website's live folder holds the icon its main file names (#1093)", () => {
  const dir = siteOf({
    'site.emd': MAIN('<item src="home.emd" +homepage | Home>', ' icon=logo.png'),
    'home.emd': 'The home page.\n',
    'logo.png': 'a logo',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '--live', '-o', join(dir, 'live'));
    assert.equal(r.code, 0, r.err);
    assert.ok(listing(join(dir, 'live')).includes('logo.png'), `the icon is held:\n${listing(join(dir, 'live')).join('\n')}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase("a website's live folder holds the picture a page written in the menu shows", () => {
  const dir = siteOf({
    'site.emd': MAIN('<item +homepage | Home>\n\n<fig #fig:h src=heron.png | A heron.>'),
    'heron.png': 'a heron',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '--live', '-o', join(dir, 'live'));
    assert.equal(r.code, 0, r.err);
    assert.ok(listing(join(dir, 'live')).includes('heron.png'), `the picture is held:\n${listing(join(dir, 'live')).join('\n')}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase("a file the menu names twice: the built site and the live folder hold the picture the first item's text shows, not the second's", () => {
  // The first item makes the page, with its text; the second item's text is not shown (spec-internal-links.md, "A file
  // is one page"), so what it shows is no file of the site.
  const dir = siteOf({
    'site.emd': MAIN([
      '<item src="home.emd" | Home>',
      '<item src="notes.emd" | Notes>', '', '<fig #fig:a src=first.png | The first.>', '',
      '<nav-group title="Again">',
      '<item src="notes.emd" | Notes again>', '', '<fig #fig:b src=second.png | The second.>', '',
      '</nav-group>',
    ].join('\n')),
    'home.emd': 'Home.\n',
    'notes.emd': 'The notes.\n',
    'first.png': 'the first',
    'second.png': 'the second',
  });
  try {
    for (const [output, live] of [['out', []], ['live', ['--live']]]) {
      const r = enscribe('build', join(dir, 'site.emd'), ...live, '-o', join(dir, output));
      assert.equal(r.code, 0, `${output}:\n${r.out}\n${r.err}`);
      const held = listing(join(dir, output));
      assert.ok(held.includes('first.png'), `${output}: the first item's picture is held:\n${held.join('\n')}`);
      assert.ok(!held.includes('second.png'), `${output}: the second item's picture is not:\n${held.join('\n')}`);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase("a website's live folder goes on past a part that is not there, and says so, as the built site does", () => {
  const dir = siteOf({
    'site.emd': MAIN('<item src="home.emd" +homepage | Home>'),
    'home.emd': '<section | Home>\n\n<include src=gone.emd />\n',
  });
  try {
    const built = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(built.code, 0, built.err);
    const r = enscribe('build', join(dir, 'site.emd'), '--live', '-o', join(dir, 'live'));
    assert.equal(r.code, 0, `the live build goes on:\n${r.err}`);
    assert.match(r.err, /gone\.emd[^\n]*file not found/, `it says the part is not there:\n${r.err}`);
    assert.ok(listing(join(dir, 'live')).includes('index.html'), 'the live page is written');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase("a warning one of the earliest steps makes about the menu's text is said once (#1104)", () => {
  const dir = siteOf({
    'site.emd': MAIN('<item src="home.emd" +homepage | Home>\n\n<fig width=50% | A caption.>'),
    'home.emd': 'The home page.\n',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, r.err);
    const said = (r.err.match(/the width "50%" sizes a picture/g) ?? []).length;
    assert.equal(said, 1, `the warning is said once:\n${r.err}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ── The review of output-files ──

kase('a page links a page written in HTML by its address: the build goes on (the link is the page, not a file to copy)', () => {
  const dir = siteOf({
    'site.emd': MAIN('<item src="home.emd" +homepage | Home>\n<item src="about.html" | About>'),
    'home.emd': 'See <a about.html | the about page>.\n',
    'about.html': '<!DOCTYPE html>\n<html><head><title>About</title></head><body>\n<emd-article>\n<p>About words.</p>\n</emd-article>\n</body></html>\n',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, r.err);
    assert.match(readFileSync(join(dir, 'out', 'about.html'), 'utf8'), /About words\./, 'the page built from about.html stands there');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase("a <config> written in the menu's text is its page's, not the site's", () => {
  const dir = siteOf({
    'site.emd': MAIN('<item src="home.emd" +homepage | Home>\n\n<config +editable />\n\n<item src="b.emd" | B>'),
    'home.emd': 'Home.\n',
    'b.emd': 'B.\n',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, r.err);
    assert.ok(!listing(join(dir, 'out')).some((f) => /enscribe\.browser\.global\.js|enscribe-source\.json/.test(f)), 'the site is not made editable by a page\'s text');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase('a picture a page shows that is not there is said, whatever another page links to by its name (#408)', () => {
  const dir = siteOf({
    'site.emd': MAIN('<item src="home.emd" +homepage | Home>\n<item src="chart.emd" | Chart>'),
    'home.emd': 'See the <a chart.png | full chart>.\n',
    'chart.emd': '<fig #fig:c src=chart.png | The chart.>\n',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, r.err);
    // In the sentence every build says, on the page's run (reply 42-107, question 1): it names no folder of the computer,
    // so the built page's record holds it, as a page `render` makes does.
    assert.match(r.err, /chart\.emd\n[^\n]*warning +chart\.emd names chart\.png: file not found; the page shows it missing/,
      `the missing picture is said once, under the page's file: ${r.err}`);
    assert.equal((r.err.match(/names chart\.png: file not found/g) ?? []).length, 1, `once: ${r.err}`);
    assert.doesNotMatch(r.err, /not found under|will 404/, `in no sentence of its own: ${r.err}`);
    const page = readFileSync(join(dir, 'out', 'chart.html'), 'utf8');
    assert.match(page.match(/<script data-enscribe-diagnostics>([\s\S]*?)<\/script>/)?.[1] ?? '', /chart\.emd names chart\.png: file not found/,
      'the built page\'s record holds it');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// The same sentence where a website holds a book, a footer, a name written from `/` and a picture in PDF (the review of
// site-says-once, hand-over 2): said once on the run that shows it, in each page's record that run writes.
kase('a book, a footer, a name from / and a PDF: a website says each file that is not there once, on its run', () => {
  const dir = siteOf({
    'site.emd': '<meta type=website>\n<title | Shore>\n</meta>\n\n<footer src="footer.emd" />\n\n<nav>\n<item src="home.emd" +homepage | Home>\n<item src="deep/page.emd" | Deep>\n<item src="tides.emd" | Tides>\n</nav>\n',
    'home.emd': 'Words of the home page.\n\n<fig src=/pics/top.png | From the top.>\n\n<fig src=gone.pdf | A picture in PDF.>\n',
    'deep/page.emd': 'Words of a page one folder down.\n',
    'footer.emd': 'The footer.\n\n<fig src=badge.png | The badge.>\n',
    'tides.emd': '<meta book>\n<title | Tides>\n</meta>\n\n<chapter | One>\n\n<fig src=gull.png | A gull.>\n\n<chapter | Two>\n\n<fig src=gull.png | The gull again.>\n',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, r.err);
    const once = (words) => assert.equal((r.err.match(new RegExp(words.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'), 'g')) ?? []).length, 1, `said once, "${words}": ${r.err}`);
    once('tides.emd names gull.png: file not found; the page shows it missing');
    once('footer.emd names badge.png: file not found; the page shows it missing');
    once('home.emd names /pics/top.png: file not found (a name that starts with / is looked for in the project\'s folder');
    once('home.emd names gone.pdf: file not found; the page shows it missing');
    // Every page of the book holds the book's run in its record, the chapters' own among them.
    const recordOf = (html) => html.match(/<script data-enscribe-diagnostics>([\s\S]*?)<\/script>/)?.[1] ?? '';
    const chapters = readdirSync(join(dir, 'out')).filter((f) => f.endsWith('.html'))
      .map((f) => readFileSync(join(dir, 'out', f), 'utf8')).filter((html) => /A gull\.|The gull again\./.test(html));
    assert.equal(chapters.length, 2, 'the two chapter pages');
    for (const html of chapters) assert.match(recordOf(html), /tides\.emd names gull\.png: file not found/, 'each chapter page\'s record holds it');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase('a website\'s icon that is not there is said in the sentence every build says (reply 42-107, question 1)', () => {
  const dir = siteOf({
    'site.emd': '<meta type=website icon="logo.svg">\n<title | Shore>\n</meta>\n\n<nav>\n<item src="home.emd" +homepage | Home>\n</nav>\n',
    'home.emd': 'Words of the home page.\n',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, r.err);
    assert.match(r.err, /site\.emd names the icon logo\.svg: file not found; the top bar shows none/, `the icon is said: ${r.err}`);
    assert.doesNotMatch(r.err, /not found under|renders without it/, `in no sentence of its own: ${r.err}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase("a website's icon written as a data: address is no file: the live build says nothing of it", () => {
  const dir = siteOf({
    'site.emd': MAIN('<item src="home.emd" +homepage | Home>', ' icon="data:image/svg+xml,%3Csvg%2F%3E"'),
    'home.emd': 'Home.\n',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '--live', '-o', join(dir, 'live'));
    assert.equal(r.code, 0, r.err);
    assert.doesNotMatch(r.err, /icon/, r.err);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase("a live folder built with no read given reads the site as the command does: a page written in the menu has its picture", () => {
  const dir = siteOf({
    'site.emd': MAIN('<item +homepage | Home>\n\n<fig #fig:h src=heron.png | A heron.>'),
    'heron.png': 'a heron',
  });
  try {
    buildLiveFolder({ master: join(dir, 'site.emd'), outDir: join(dir, 'live'), delivery: 'cdn' });
    assert.ok(listing(join(dir, 'live')).includes('heron.png'), `the picture is held:\n${listing(join(dir, 'live')).join('\n')}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase("a file a page links to at the place of the editor's own file stops an editable site's build, naming both", () => {
  const dir = siteOf({
    'site.emd': MAIN('<item src="home.emd" +homepage | Home>').replace('</meta>\n', '</meta>\n\n<config +editable />\n'),
    'home.emd': 'With <a enscribe-shell.css | my styles>.\n',
    'enscribe-shell.css': 'p { color: teal }\n',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 1, `the build stops:\n${r.out}\n${r.err}`);
    assert.match(r.err, /enscribe-shell\.css \(named by home\.emd\) and the editor's style sheet would both be written at enscribe-shell\.css/, r.err);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase("an article's live folder stops when the article links a file at the place of the live page, naming both", () => {
  const dir = siteOf({ 'paper.emd': '<meta type=article>\n<title | P>\n</meta>\n\nAn <a index.html | old page>.\n', 'index.html': '<p>old</p>\n' });
  try {
    const r = enscribe('build', join(dir, 'paper.emd'), '--live', '-o', join(dir, 'live'));
    assert.equal(r.code, 1, `the build stops:\n${r.out}\n${r.err}`);
    assert.match(r.err, /index\.html \(named by paper\.emd\) and the live page would both be written at index\.html/, r.err);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

kase('two spellings of one file, named by two pages, are one file at one place', () => {
  const dir = siteOf({
    'site.emd': MAIN('<item src="home.emd" +homepage | Home>\n<item src="b.emd" | B>'),
    'home.emd': '<fig #fig:a src=logo.png | Logo.>\n',
    'b.emd': '<fig #fig:b src=./logo.png | The same logo.>\n',
    'logo.png': 'a logo',
  });
  try {
    const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
    assert.equal(r.code, 0, r.err);
    assert.deepEqual(listing(join(dir, 'out')).filter((f) => f.endsWith('logo.png')), ['logo.png'], 'one logo');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

export async function run_tests() {
  let failed = 0;
  for (const { name, fn } of cases) {
    try { await fn(); console.log(`PASS: ${name}`); } catch (err) { failed += 1; console.log(`FAIL: ${name}\n  ${err.message.split('\n').join('\n  ')}`); }
  }
  if (failed) throw new Error(`output-files: ${failed} of ${cases.length} cases failed`);
  console.log(`output-files: ${cases.length}/${cases.length} passed`);
}

if (import.meta.url === `file://${process.argv[1]}`) run_tests().catch((err) => { console.log(`FAIL: ${err.message}`); process.exit(1); });
