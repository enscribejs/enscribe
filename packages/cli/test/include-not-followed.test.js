// Where an include is followed (notes/specs/master-document.md §Transclusion, "Where an include is followed"; #627):
// only at the top of its file. One that stands inside a tag is not followed. In a box the reader does not read it: the
// page shows it as typed, and the run says the reader's run warning once (shorthand-syntax.md, "Authoring directives").
// In a page written in a website's menu, a document of its own to the reader, the reader reads it: the page shows the
// include's box, with one sentence, and the run says that sentence once. This holds on every way of building the
// command line has: a page (`render`), a built article, a book built as one page and as a page for each chapter, a
// website, a website's page written in its menu, and the export to JATS, whose file keeps nothing of the included file
// and whose run says why. The live folder and the one-file page are drawn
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
// The reader's run warning for an include in a box, and the include as the page shows it typed.
const NOT_READ = 'include — not read inside <aside>; shown as typed. An <include> stands at the top of a file.';
const TYPED = '&#x3C;include src=part.emd />';
const PAGE = '<meta type=article>\n<title | Page>\n</meta>\n\nLead.\n\n<aside>\n<include src=part.emd />\n</aside>\n\nEnd.\n';
const FILES = {
  'page.emd': PAGE,
  'part.emd': 'INCLUDED_WORDS\n',
  'book.emd': '<meta type=book>\n<title | Book>\n</meta>\n\n<chapter src=one.emd | One>\n',
  'one.emd': 'Chapter words.\n\n<aside>\n<include src=part.emd />\n</aside>\n',
  'site/index.emd': '<meta type=website>\n<title | Site>\n</meta>\n\n<nav>\n<item src="page.emd" +homepage | Page>\n</nav>\n',
  'site/page.emd': PAGE,
  'site/part.emd': 'INCLUDED_WORDS\n',
  // A page written in the menu: its words stand inside the menu's tag.
  'menu/index.emd': '<meta type=website>\n<title | Site>\n</meta>\n\n<nav>\n<item src="home.emd" +homepage | Home>\n<item | About>\n\nAbout words.\n\n<include src=part.emd />\n</nav>\n',
  'menu/home.emd': '<meta type=article>\n<title | Home>\n</meta>\n\nHome words.\n',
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

    // Each way: the command, the pages it wrote (or printed), and whether the reader reads the include there.
    const ways = [
      ['render', ['render', 'page.emd', '--fragment', '--no-embed'], (r) => r.out, false],
      ['an article built', ['build', 'page.emd', '-o', 'article.html'], () => readFileSync(join(root, 'article.html'), 'utf8'), false],
      ['a book built as one page', ['build', 'book.emd', '--single-page', '-o', 'book.html'], () => readFileSync(join(root, 'book.html'), 'utf8'), false],
      ['a book built as a page for each chapter', ['build', 'book.emd', '-o', 'book-pages'], () => htmlUnder(join(root, 'book-pages')), false],
      ['a website', ['build', 'site/index.emd', '-o', 'site-built'], () => htmlUnder(join(root, 'site-built')), false],
      ["a website's page written in its menu", ['build', 'menu/index.emd', '-o', 'menu-built'], () => readFileSync(join(root, 'menu-built', 'about.html'), 'utf8'), true],
    ];
    for (const [way, args, pages, read] of ways) {
      const r = enscribe(root, args);
      assert.equal(r.code, 0, `${way}: exit 0\n${r.said}`);
      const html = pages(r);
      assert.ok(!html.includes('INCLUDED_WORDS'), `${way}: the file is not brought in`);
      if (read) {
        assert.equal(count(html, ON_THE_PAGE), 1, `${way}: the page shows the box once, with the sentence`);
        assert.equal(count(r.said, SENTENCE), 1, `${way}: the run says the sentence once\n${r.said}`);
      } else {
        assert.equal(count(html, TYPED), 1, `${way}: the page shows the include once, as typed\n${html}`);
        assert.equal(count(r.said, NOT_READ), 1, `${way}: the run says the reader's run warning once\n${r.said}`);
        assert.ok(!html.includes(ON_THE_PAGE), `${way}: no box`);
      }
      assert.ok(!/unknown tag <include>/.test(r.said), `${way}: nothing calls it an unknown tag`);
      passed++;
    }

    // The export to JATS: its file keeps nothing of the include, and its run says it.
    {
      const r = enscribe(root, ['export-jats', 'page.emd', '-o', 'page.xml']);
      assert.equal(r.code, 0, `export-jats: exit 0\n${r.said}`);
      assert.ok(!readFileSync(join(root, 'page.xml'), 'utf8').includes('INCLUDED_WORDS'), 'export-jats: the file is not brought in');
      assert.equal(count(r.said, NOT_READ), 1, `export-jats: the run says the reader's run warning once\n${r.said}`);
      passed++;
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
  assert.equal(passed, 7, 'every way of building ran');
  console.log(`PASS: include-not-followed — in a box shown as typed with the reader's run warning, in a menu's page the box and the sentence, on every way of building the command line has (${passed}/7)`);
}

if (import.meta.url === `file://${process.argv[1]}`) run_tests();
