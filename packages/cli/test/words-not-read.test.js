// Words a tag does not read are shown as typed (notes/specs/principles.md, "Words a tag does not read are shown as
// typed"; reply 36-24, group F of #958). An <include> takes no words: the words after its bar are shown after what it
// brings in, in a page and in a chapter's file of a book (#695). A table with no format word and no rows draws its
// caption over an empty table, and the words of its body are shown after it (#892). The run says each once, in the one
// sentence; a JATS export keeps the words. What stays as it was: an include with no words, and a table written in HTML,
// which says nothing of the kind. Every input here was written for this test.

import assert from 'node:assert';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CLI = join(__dirname, '..', 'bin', 'enscribe.js');

const INCLUDE_SAYS = 'words — not read inside <include>; shown as typed. An <include> takes no words: it brings its file in where it stands.';
const TABLE_SAYS = 'words — not read inside <table>; shown as typed. A <table> with no format word holds rows written in HTML (<tr>), and this one holds none.';
const HEAD = '<meta type=article>\n<title | Ponds>\n</meta>\n\n';
const FILES = {
  'part.emd': 'Words of the part file.\n',
  'include.emd': `${HEAD}<include src=part.emd | Words after the bar.>\n\nAfter.\n`,
  'plain.emd': `${HEAD}<include src=part.emd />\n\nAfter.\n`,
  'marked.emd': `${HEAD}<include src=part.emd | My *own* words.>\n`,
  'book.emd': '<meta type=book>\n<title | A pond book>\n</meta>\n\n<chapter src=one.emd | One>\n',
  'one.emd': 'Chapter words.\n\n<include src=part.emd | Words in the chapter.>\n',
  'caption.emd': `${HEAD}<table #tab:r | <caption | Only a caption>>\n\nAfter.\n`,
  'words.emd': `${HEAD}<table #tab:w>\n<caption | A caption>\nRows to come.\n</table>\n\nAfter.\n`,
  'html.emd': `${HEAD}<table>\n<tr><td>North</td><td>3 m</td></tr>\n</table>\n`,
};

function enscribe(cwd, args) {
  const r = spawnSync('node', [CLI, ...args], { cwd, encoding: 'utf8' });
  return { code: r.status, out: r.stdout, said: r.stderr };
}

const count = (hay, needle) => hay.split(needle).length - 1;
const bodyOf = (html) => html.slice(html.indexOf('<article-body>'), html.indexOf('</article-body>'));

export function run_tests() {
  const root = mkdtempSync(join(tmpdir(), 'words-not-read-'));
  let passed = 0;
  try {
    for (const [name, text] of Object.entries(FILES)) writeFileSync(join(root, name), text);
    const render = (name) => {
      const r = enscribe(root, ['render', name, '--fragment', '--no-embed', '-o', name.replace('.emd', '.html')]);
      assert.equal(r.code, 0, `${name}: ${r.said}`);
      return { said: r.said, body: bodyOf(readFileSync(join(root, name.replace('.emd', '.html')), 'utf8')) };
    };

    // (1) An include's words: after what it brings in, where it stands; said once, at its line.
    {
      const { said, body } = render('include.emd');
      assert.ok(body.includes('<p>Words of the part file.</p>') && body.includes('<p>Words after the bar.</p>'), `the file's words and then the include's: ${body}`);
      assert.ok(body.indexOf('Words of the part file.') < body.indexOf('Words after the bar.'), 'the include\'s words stand after what it brought');
      assert.equal(count(said, INCLUDE_SAYS), 1, `the run says it once: ${said}`);
      assert.match(said, /5:1-5:\d+ +warning words — not read inside <include>/, `at the include's line: ${said}`);
      passed++;
    }
    // (1b) The words as typed, not read: Markdown in them shows as the author typed it (the one reading keeps a tag's
    // words as the children it read, so they are taken where the file has them, core/words-not-read.js).
    {
      const { said, body } = render('marked.emd');
      assert.ok(body.includes('<p>My *own* words.</p>') && !body.includes('<em>own</em>'), `as typed: ${body}`);
      assert.equal(count(said, INCLUDE_SAYS), 1, `said once: ${said}`);
      passed++;
    }
    // (2) In a chapter's own file, which assembly reads: the same words, the same sentence.
    {
      const r = enscribe(root, ['build', 'book.emd', '-o', 'book-out']);
      assert.equal(r.code, 0, r.said);
      const pages = readdirSync(join(root, 'book-out')).filter((f) => f.endsWith('.html')).map((f) => readFileSync(join(root, 'book-out', f), 'utf8')).join('\n');
      assert.ok(pages.includes('<p>Words in the chapter.</p>'), 'the chapter\'s page shows the include\'s words');
      assert.equal(count(r.said, INCLUDE_SAYS), 1, `said once: ${r.said}`);
      passed++;
    }
    // (3) A JATS export keeps the words.
    {
      const r = enscribe(root, ['export-jats', 'include.emd', '--quiet']);
      assert.equal(r.code, 0, r.said);
      assert.ok(r.out.includes('Words after the bar.'), 'the export writes the include\'s words');
      passed++;
    }
    // (4) A table with no format word and no rows: its caption and number over an empty table, and nothing said.
    {
      const { said, body } = render('caption.emd');
      assert.match(body, /<table id="tab:r">\s*<caption><table-label>Table 1\.<\/table-label> Only a caption<\/caption>\s*<\/table>/, `the caption over an empty table: ${body}`);
      assert.equal(count(said, 'words — not read'), 0, `no words, nothing said: ${said}`);
      passed++;
    }
    // (5) With words in its body: the words as typed after it, said once.
    {
      const { said, body } = render('words.emd');
      assert.match(body, /A caption<\/caption>\s*<\/table>\s*<p>Rows to come\.<\/p>/, `the caption over an empty table, then the words: ${body}`);
      assert.equal(count(said, TABLE_SAYS), 1, `said once: ${said}`);
      passed++;
    }
    // (6) What stays as it was: an include with no words, and a table written in HTML.
    {
      const plain = render('plain.emd');
      assert.equal(count(plain.said, 'words — not read'), 0, `an include with no words says nothing: ${plain.said}`);
      const html = render('html.emd');
      assert.ok(html.body.includes('<td>North</td>') && !html.body.includes('<p>'), `the table written in HTML keeps its row: ${html.body}`);
      assert.equal(count(html.said, 'words — not read'), 0, `and says nothing of the kind: ${html.said}`);
      passed++;
    }
    console.log(`PASS: words-not-read — an include's words and a table's with no rows are shown and said once; the caption of a table with no rows is drawn; an include with no words and a table written in HTML stay as they were (${passed} cases)`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
