// Where an include is followed (notes/specs/master-document.md §Transclusion, "Where an include is followed"; #627):
// only at the top of its file. One that stands inside a tag is not followed: the page shows the include's box, with one
// sentence, and the run says that sentence once. This holds on every way of building the command line has: a page
// (`render`), a built article, a book built as one page and as a page for each chapter, a website, a website's page
// written in its menu (its words stand inside the menu's tag), and the export to JATS, whose file keeps nothing of the include and whose run says it. The live folder and the one-file page are drawn
// in the browser, by the browser's reading, which the engine's include test covers (`include.test.js`).
// Every input here was written for this test.

import assert from 'node:assert';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CLI = join(__dirname, '..', 'bin', 'enscribe.js');

const SENTENCE = '<include src=part.emd> stands inside a tag, a quotation, a list item or a line of text, so its file is not brought in: move it out to a line of its own.';
const ON_THE_PAGE = SENTENCE.replace('<', '&#x3C;');
const PAGE = '<meta type=article title="Page" />\n\nLead.\n\n<aside>\n<include src=part.emd />\n</aside>\n\nEnd.\n';
const FILES = {
  'page.emd': PAGE,
  'part.emd': 'INCLUDED_WORDS\n',
  'book.emd': '<meta type=book title="Book" />\n\n<chapter src=one.emd | One>\n',
  'one.emd': 'Chapter words.\n\n<aside>\n<include src=part.emd />\n</aside>\n',
  'site/index.emd': '<meta type=website>\n<title | Site>\n</meta>\n\n<nav>\n<item src="page.emd" +homepage | Page>\n</nav>\n',
  'site/page.emd': PAGE,
  'site/part.emd': 'INCLUDED_WORDS\n',
  // A page written in the menu: its words stand inside the menu's tag.
  'menu/index.emd': '<meta type=website>\n<title | Site>\n</meta>\n\n<nav>\n<item src="home.emd" +homepage | Home>\n<item | About>\n\nAbout words.\n\n<include src=part.emd />\n</nav>\n',
  'menu/home.emd': '<meta type=article title="Home" />\n\nHome words.\n',
  'menu/part.emd': 'INCLUDED_WORDS\n',
};

function enscribe(cwd, args) {
  const r = spawnSync('node', [CLI, ...args], { cwd, encoding: 'utf8' });
  return { code: r.status, out: r.stdout, said: r.stderr };
}

const count = (hay, needle) => hay.split(needle).length - 1;

// Every HTML file under `dir`, read whole, one after another.
function htmlUnder(dir) {
  return readdirSync(dir, { recursive: true }).filter((f) => String(f).endsWith('.html'))
    .map((f) => readFileSync(join(dir, String(f)), 'utf8')).join('\n');
}

export function run_tests() {
  const root = mkdtempSync(join(tmpdir(), 'include-not-followed-'));
  let passed = 0;
  try {
    mkdirSync(join(root, 'site'));
    mkdirSync(join(root, 'menu'));
    for (const [name, text] of Object.entries(FILES)) writeFileSync(join(root, name), text);

    // Each way: the command, and the pages it wrote (or printed).
    const ways = [
      ['render', ['render', 'page.emd', '--fragment', '--no-embed'], (r) => r.out],
      ['an article built', ['build', 'page.emd', '-o', 'article.html'], () => readFileSync(join(root, 'article.html'), 'utf8')],
      ['a book built as one page', ['build', 'book.emd', '--single-page', '-o', 'book.html'], () => readFileSync(join(root, 'book.html'), 'utf8')],
      ['a book built as a page for each chapter', ['build', 'book.emd', '-o', 'book-pages'], () => htmlUnder(join(root, 'book-pages'))],
      ['a website', ['build', 'site/index.emd', '-o', 'site-built'], () => htmlUnder(join(root, 'site-built'))],
      ["a website's page written in its menu", ['build', 'menu/index.emd', '-o', 'menu-built'], () => readFileSync(join(root, 'menu-built', 'about.html'), 'utf8')],
    ];
    for (const [way, args, pages] of ways) {
      const r = enscribe(root, args);
      assert.equal(r.code, 0, `${way}: exit 0\n${r.said}`);
      const html = pages(r);
      assert.equal(count(html, ON_THE_PAGE), 1, `${way}: the page shows the box once, with the sentence`);
      assert.ok(!html.includes('INCLUDED_WORDS'), `${way}: the file is not brought in`);
      assert.equal(count(r.said, SENTENCE), 1, `${way}: the run says the sentence once\n${r.said}`);
      assert.ok(!/unknown tag <include>/.test(r.said), `${way}: nothing calls it an unknown tag`);
      passed++;
    }

    // The export to JATS: its file keeps nothing of the include, and its run says it.
    {
      const r = enscribe(root, ['export-jats', 'page.emd', '-o', 'page.xml']);
      assert.equal(r.code, 0, `export-jats: exit 0\n${r.said}`);
      assert.ok(!readFileSync(join(root, 'page.xml'), 'utf8').includes('INCLUDED_WORDS'), 'export-jats: the file is not brought in');
      assert.equal(count(r.said, SENTENCE), 1, `export-jats: the run says the sentence once\n${r.said}`);
      passed++;
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
  assert.equal(passed, 7, 'every way of building ran');
  console.log(`PASS: include-not-followed — the box and the sentence on every way of building the command line has (${passed}/7)`);
}

if (import.meta.url === `file://${process.argv[1]}`) run_tests();
