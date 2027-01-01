// A built website asks its questions about a page of the page's tree, where each answer stands
// (design-page-from-its-own-tree-1.md, step 5; website.md, "Page head metadata"; master-document.md, "What a footer
// holds"), not of the page's written HTML:
// - a page's description is its first paragraph's words: a note's number left out, a formula as written, escaped once
//   in the head (the note's row 9), and a note in the margin left out too; a book's cover is described by the book's
//   first words, not by the line Enscribe writes on it, and a page that lists its contents by its own words, not by
//   "Contents";
// - the footer's check sees a figure whose address has no prefix (`#logo`; row 10), and a heading below the first level.
//
// Every input below was written for this test.
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const CLI = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'enscribe.js');

/** The description a built page's head gives, as written there. */
const descriptionOf = (html) => html.match(/<meta name="description" content="([^"]*)">/)?.[1] ?? null;

export async function run_tests() {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-page-questions-'));
  try {
    writeFileSync(join(dir, 'site.emd'), '<meta type=website>\n<title | A fish shop>\n</meta>\n\n<footer src="footer.emd" />\n\n<nav>\n'
      + '<item src="home" +homepage | Home>\n<item src="story/book.emd" | Our story>\n<item src="margin" | Margin>\n<item src="listed" | Listed>\n</nav>\n', 'utf8');
    writeFileSync(join(dir, 'home.emd'), '<meta>\n<title | Home>\n</meta>\n\n'
      + 'Fish & chips cost < 5 pounds. The energy<note | Cooked in oil.> is <inline-math | E = mc^2>.\n', 'utf8');
    writeFileSync(join(dir, 'margin.emd'), '<meta>\n<title | Margin>\n</meta>\n<config note-position=margin />\n\nThe energy<note | In joules.> is high.\n', 'utf8');
    writeFileSync(join(dir, 'listed.emd'), '<meta>\n<title | Listed>\n</meta>\n<config +toc />\n\n## Nets\n\nA net is mended by hand.\n', 'utf8');
    mkdirSync(join(dir, 'story'));
    writeFileSync(join(dir, 'story', 'book.emd'), '<meta type=book>\n<title | How the shop began>\n</meta>\n\n'
      + '<chapter | The first boat>\n\nThe shop began with one boat and a net.\n\n<chapter | The second boat>\n\nThen came a second boat.\n', 'utf8');
    writeFileSync(join(dir, 'footer.emd'), 'Made by the fish shop.\n\n## Find us\n\nOn the harbour.\n\n<fig #logo src=logo.svg | Our logo.>\n', 'utf8');
    writeFileSync(join(dir, 'logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>\n', 'utf8');
    const r = spawnSync(process.execPath, [CLI, 'build', 'site.emd', '-o', 'out'], { cwd: dir, encoding: 'utf8' });
    assert.equal(r.status, 0, `build: ${r.stderr}`);
    const said = `${r.stdout}\n${r.stderr}`;

    const home = readFileSync(join(dir, 'out', 'index.html'), 'utf8');
    assert.equal(descriptionOf(home), 'Fish &amp; chips cost &lt; 5 pounds. The energy is E = mc^2.',
      "the page's description: its first paragraph's words, the note's number left out, the formula as written, escaped once");
    const cover = readFileSync(join(dir, 'out', 'story', 'book.html'), 'utf8');
    assert.equal(descriptionOf(cover), 'The shop began with one boat and a net.', "the book's cover is described by the book's first words");
    const chapter = readFileSync(join(dir, 'out', 'story', 'the-second-boat.html'), 'utf8');
    assert.equal(descriptionOf(chapter), 'Then came a second boat.', 'a chapter page is described by its own words');
    const margin = readFileSync(join(dir, 'out', 'margin.html'), 'utf8');
    assert.equal(descriptionOf(margin), 'The energy is high.', "a note in the margin is left out, its number and its words");
    const listed = readFileSync(join(dir, 'out', 'listed.html'), 'utf8');
    assert.equal(descriptionOf(listed), 'A net is mended by hand.', 'a page that lists its contents is described by its own words');

    assert.match(said, /footer holds a heading and a numbered figure, table, equation or statement,/,
      `the footer's check sees the heading below the first level and the figure whose address has no prefix (the build said: ${said.match(/footer holds[^\n]*/)?.[0] ?? 'nothing of it'})`);
    console.log("PASS: page-questions-on-tree — a built page's description is its first paragraph's words, asked of its tree (row 9), a note in the margin is left out, a book's cover takes the book's first words, a listed page its own, and the footer's check sees `#logo` (row 10) and a heading below the first level");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await run_tests();
