// Always both channels (notes/specs/principles.md, "Always both channels"; reply 36-24, group D of #958): a mistake the
// page marks is said in the run, and one the run says is marked on the page. A formula KaTeX cannot read is said (#548);
// a mistake inside a minipage is said, at its line (#568, #583); a mistyped document type is marked on the page (#586);
// a list of references in a table's cell leaves a mark in the cell (comment 19); a website's diagram library that does
// not load is said on the page, as a single document's is (#731). Every input here was written for this test.

import assert from 'node:assert';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CLI = join(__dirname, '..', 'bin', 'enscribe.js');
const HEAD = '<meta type=article>\n<title | Ponds>\n</meta>\n\n';
const BIB = '@book{reed2019,\n  author = {Reed, Ann},\n  title = {Rushes},\n  year = {2019},\n  publisher = {Fen}\n}\n';
const FILES = {
  'formula.emd': `${HEAD}$$\\frac{1}{2$$\n\nAfter.\n`,
  'right.emd': `${HEAD}$$\\frac{1}{2}$$\n`,
  'box.emd': `${HEAD}<minipage |\nSee <xref @nowhere> and <bogus | words>.\n>\n`,
  'type.emd': '<meta type=bok>\n<title | Ponds>\n</meta>\n\nWords.\n',
  'cell.emd': `${HEAD}One <cite @reed2019>.\n\n<data>\n<library src=refs.bib />\n</data>\n\n| a | b |\n|---|---|\n| <bibliography /> | here |\n`,
  'refs.bib': BIB,
  'site/index.emd': '<meta type=website>\n<title | A site>\n</meta>\n\n<nav>\n<item src="flow.emd" +homepage | Flow>\n</nav>\n',
  'site/flow.emd': '<meta type=article slug=flow>\n<title | Flow>\n</meta>\n\n<mermaid #diagram:flow>\ngraph TD\n  A --> B\n</mermaid>\n',
};

function enscribe(cwd, args) {
  const r = spawnSync('node', [CLI, ...args], { cwd, encoding: 'utf8' });
  return { code: r.status, out: r.stdout, said: r.stderr };
}

const count = (hay, needle) => hay.split(needle).length - 1;

export function run_tests() {
  const root = mkdtempSync(join(tmpdir(), 'both-channels-'));
  let passed = 0;
  try {
    mkdirSync(join(root, 'site'));
    for (const [name, text] of Object.entries(FILES)) writeFileSync(join(root, name), text);
    const render = (name) => {
      const r = enscribe(root, ['render', name, '--fragment', '--no-embed', '-o', name.replace('.emd', '.html')]);
      assert.equal(r.code, 0, `${name}: ${r.said}`);
      return { said: r.said, html: readFileSync(join(root, name.replace('.emd', '.html')), 'utf8') };
    };

    // (1) A formula KaTeX cannot read: red on the page, and said once, at its line, with KaTeX's words.
    {
      const { said, html } = render('formula.emd');
      assert.ok(html.includes('katex-error'), 'the page draws KaTeX\'s error');
      assert.equal(count(said, 'formula — KaTeX parse error'), 1, `said once: ${said}`);
      assert.match(said, /5:1-5:\d+ +warning formula — KaTeX parse error/, `at its line: ${said}`);
      assert.equal(count(render('right.emd').said, 'formula —'), 0, 'a formula KaTeX reads says nothing');
      passed++;
    }
    // (2) Mistakes inside a minipage: said, each once, at its line in the file.
    {
      const { said } = render('box.emd');
      assert.match(said, /6:5-6:\d+ +warning Reference target not found: nowhere/, `the box's reference, at its line: ${said}`);
      assert.equal(count(said, 'Reference target not found: nowhere'), 1, 'once');
      assert.equal(count(said, 'unknown tag <bogus>'), 1, `the box's unknown tag, once: ${said}`);
      passed++;
    }
    // (3) A mistyped document type: a mark on the page, first in its text, and the run's warning once.
    {
      const { said, html } = render('type.emd');
      assert.match(html, /<tag-error>\?\?tag: &#x3C;meta type="bok"> — unknown document type — rendered as an article; a document's type is one of article, book, book-part, website\?\?<\/tag-error>/, 'the page marks it');
      assert.equal(count(said, 'unknown document type'), 1, `said once: ${said}`);
      passed++;
    }
    // (4) A list of references in a table's cell: a mark in the cell, and the run's warning once.
    {
      const { said, html } = render('cell.emd');
      assert.match(html, /<td><tag-error>\?\?tag: &#x3C;bibliography \/> — a list of references cannot stand in a table's cell; write it outside the table\?\?<\/tag-error><\/td>/, 'the cell marks it');
      assert.equal(count(said, 'cannot stand in a table\'s cell'), 1, `said once: ${said}`);
      passed++;
    }
    // (5) A website's diagram library carries what a single document's does when it does not load.
    {
      const r = enscribe(root, ['build', 'site/index.emd', '-o', 'site-out']);
      assert.equal(r.code, 0, r.said);
      const page = readFileSync(join(root, 'site-out', 'index.html'), 'utf8');
      const tag = page.match(/<script src="[^"]*mermaid[^"]*"[^>]*>/)?.[0] ?? '';
      assert.match(tag, /onerror="\(function\(n,u\)\{console\.error\('enscribe: failed to load '/, `the library's tag: ${tag}`);
      assert.ok(tag.includes("failed to load from its CDN — showing the source below"), 'with the hint each diagram shows');
      passed++;
    }
    console.log(`PASS: both-channels — a formula error and a minipage's mistakes are said; a mistyped document type and a list in a cell are marked; a website's diagram library says when it does not load (${passed} cases)`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
