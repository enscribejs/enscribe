// Text a tag does not read is shown as typed (notes/specs/principles.md, "Text a tag does not read is shown as
// typed"; reply 36-24, group F of #958). An <include> takes no text: the text after its bar is shown after what it
// brings in, in a page and in a chapter's file of a book (#695). A table with no format word and no rows draws its
// caption over an empty table, and the words of its body are shown after it (#892). Text typed inside a <config> or a
// <data> is shown as typed where the tag stands, and what the tag takes (a <config>'s settings, a <data>'s library) is
// still read; `lift` writes the file as it was (#1135). The run says each once, in the one sentence; a JATS export keeps
// the words. What stays as it was: an include with no words, a table written in HTML, a <config> and a <data> with no
// text, which say nothing of the kind; a tag the reader shows as typed inside a <config> keeps its own sentence. Every
// input here was written for this test.

import assert from 'node:assert';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CLI = join(__dirname, '..', 'bin', 'enscribe.js');

const INCLUDE_SAYS = 'text — not read inside <include>; shown as typed. An <include> takes no text: it brings its file in where it stands.';
const TABLE_SAYS = 'text — not read inside <table>; shown as typed. A <table> with no format word holds rows written in HTML (<tr>), and this one holds none.';
const CONFIG_SAYS = 'text — not read inside <config>; shown as typed. A <config> takes no text: its settings are written in its tag.';
const DATA_SAYS = 'text — not read inside <data>; shown as typed. A <data> holds only <library>, <bib-entry>, <fig> and <dataset>.';
const HEAD = '<meta type=article>\n<title | Ponds>\n</meta>\n\n';
const LIBRARY = '<library bibtex>\n@book{a1, author={Reed, Ann}, title={Ponds}, publisher={Marsh}, year={2020}}\n</library>\n';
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
  'config.emd': `${HEAD}<config toc=true>\nA line typed as **text**.\n</config>\n\n# Pond\n\nAfter.\n`,
  'config-pipe.emd': `${HEAD}<config toc=true | A pipe sentence.>\n\n# Pond\n\nAfter.\n`,
  'data.emd': `${HEAD}# Pond\n\nBefore.\n\n<data>\nA line before the library.\n${LIBRARY}A line after it.\n</data>\n\nCites <cite @a1>.\n`,
  'quiet.emd': `${HEAD}<config toc=true>\n</config>\n\n# Pond\n\nCites <cite @a1>.\n\n<data>\n<!-- a comment in the data -->\n${LIBRARY}</data>\n`,
  'library-in-config.emd': `${HEAD}<config toc=true>\n${LIBRARY}</config>\n\n# Pond\n\nAfter.\n`,
  'library-alone.emd': `${HEAD}<config toc=true>\n<library src=refs.bib />\n</config>\n\n# Pond\n`,
  'book-data.emd': '<meta type=book>\n<title | A pond book>\n</meta>\n\n<chapter src=two.emd | Two>\n',
  'two.emd': `Chapter words.\n\n<data>\nA line in the chapter's data.\n${LIBRARY}</data>\n\nCites <cite @a1>.\n`,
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
      assert.match(said, /5:1-5:\d+ +warning text — not read inside <include>/, `at the include's line: ${said}`);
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
      assert.equal(count(said, 'text — not read'), 0, `no words, nothing said: ${said}`);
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
      assert.equal(count(plain.said, 'text — not read'), 0, `an include with no words says nothing: ${plain.said}`);
      const html = render('html.emd');
      assert.ok(html.body.includes('<td>North</td>') && !html.body.includes('<p>'), `the table written in HTML keeps its row: ${html.body}`);
      assert.equal(count(html.said, 'text — not read'), 0, `and says nothing of the kind: ${html.said}`);
      passed++;
    }
    // (7) Text typed inside a <config>: shown as typed where the config stands, before the first section, with its Markdown
    // as typed; said once, at the text's line; the config's setting still holds.
    {
      const { said, body } = render('config.emd');
      assert.ok(body.includes('<p>A line typed as **text**.</p>') && !body.includes('<strong>'), `as typed: ${body}`);
      assert.ok(body.indexOf('A line typed as') < body.indexOf('<section'), `where the config stands: ${body}`);
      assert.ok(body.includes('enscribe-contents'), `the config's setting holds: ${body}`);
      assert.equal(count(said, CONFIG_SAYS), 1, `said once: ${said}`);
      assert.match(said, /6:1-6:\d+ +warning text — not read inside <config>/, `at the text's line: ${said}`);
      const pipe = render('config-pipe.emd');
      assert.ok(pipe.body.includes('<p>A pipe sentence.</p>'), `the text after a config's bar: ${pipe.body}`);
      assert.equal(count(pipe.said, CONFIG_SAYS), 1, `said once: ${pipe.said}`);
      passed++;
    }
    // (8) Text typed inside a <data>, before and after its library: each where the data stands, and the library still read.
    {
      const { said, body } = render('data.emd');
      const at = (words) => body.indexOf(words);
      assert.ok(body.includes('<p>A line before the library.</p>') && body.includes('<p>A line after it.</p>'), `shown: ${body}`);
      assert.ok(at('Before.') < at('A line before the library.') && at('A line after it.') < at('Cites'), `where the data stands: ${body}`);
      assert.ok(body.includes('Reed'), `the library is read: ${body}`);
      assert.equal(count(said, DATA_SAYS), 1, `said once: ${said}`);
      passed++;
    }
    // (9) `lift` writes the file as it was: the text stays inside the tag, as typed.
    {
      const config = enscribe(root, ['lift', 'config.emd']);
      assert.equal(config.code, 0, config.said);
      assert.match(config.out, /<config \+toc>\nA line typed as \*\*text\*\*\.\n<\/config>/, `the config's text as typed: ${config.out}`);
      const data = enscribe(root, ['lift', 'data.emd']);
      assert.ok(data.out.includes('<data>\nA line before the library.') && data.out.includes('A line after it.\n</data>'), `the data's text: ${data.out}`);
      // A tag the reader shows as typed, alone in a <config>: its one paragraph, which the reading unwraps, is written as
      // typed too, with no escape before its `<`.
      const alone = enscribe(root, ['lift', 'library-alone.emd']);
      assert.match(alone.out, /<config \+toc>\n<library src=refs\.bib \/>\n<\/config>/, `the typed tag as typed: ${alone.out}`);
      passed++;
    }
    // (10) In a chapter's own file of a book: shown in the chapter, said once; the chapter's library is read.
    {
      const r = enscribe(root, ['build', 'book-data.emd', '-o', 'book-data-out']);
      assert.equal(r.code, 0, r.said);
      const page = readFileSync(join(root, 'book-data-out', 'two.html'), 'utf8');
      assert.ok(page.includes("<p>A line in the chapter's data.</p>") || page.includes('<p>A line in the chapter’s data.</p>') || page.includes('<p>A line in the chapter&#x27;s data.</p>'), `the chapter shows it: ${bodyOf(page)}`);
      assert.ok(page.includes('Reed'), 'the chapter\'s library is read');
      assert.equal(count(r.said, DATA_SAYS), 1, `said once: ${r.said}`);
      passed++;
    }
    // (11) A JATS export keeps the text.
    {
      const r = enscribe(root, ['export-jats', 'config.emd', '--quiet']);
      assert.equal(r.code, 0, r.said);
      assert.ok(r.out.includes('A line typed as **text**.'), 'the export writes the config\'s text');
      passed++;
    }
    // (12) What stays as it was: a <config> and a <data> with no text say nothing of the kind and show nothing, a comment
    // included; a <library> inside a <config>, which the reader shows as typed, keeps its own sentence and no other.
    {
      const quiet = render('quiet.emd');
      assert.equal(count(quiet.said, 'text — not read'), 0, `nothing said: ${quiet.said}`);
      assert.ok(!quiet.body.includes('a comment') && quiet.body.includes('Reed'), `nothing shown, the library read: ${quiet.body}`);
      const library = render('library-in-config.emd');
      assert.equal(count(library.said, 'library — not read inside <config>'), 1, `the reader's sentence: ${library.said}`);
      assert.equal(count(library.said, 'text — not read'), 0, `and no other: ${library.said}`);
      assert.ok(library.body.includes('&#x3C;library bibtex>'), `the library shown as typed: ${library.body}`);
      passed++;
    }
    console.log(`PASS: words-not-read — an include's words, a table's with no rows, and the text inside a <config> and a <data> are shown and said once; the caption of a table with no rows is drawn; an include with no words, a table written in HTML, and a <config> and a <data> with no text stay as they were (${passed} cases)`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
