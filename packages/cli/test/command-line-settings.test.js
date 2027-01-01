// The command line's settings (notes/specs/master-document.md, "The command line's settings"; reply 39-112, S2 and S3;
// reply 39-119): every document setting can be given for one build as `--name=value`, with the same name, values and
// meaning as in `<config>`, and it wins over every file.
//
//   (1) On a page: `--number-sections=true` numbers the sections, over the document's own `-number-sections`.
//   (2) Its value is checked as a file's is: a word the setting does not take is said, and not used.
//   (3) A setting's name with no `=`, and `--theme tufte` written with a space, are said, and not used; the word after a
//       spaced setting is taken with it only when the setting takes that word (`tufte`, `true`), so it is not read as the
//       input, and a file after a bare switch is still the input.
//   (4) `--theme=tufte`, `--note-position=margin` and `--strict-mode=sigil` reach the page as the file's would.
//   (5) A book built as pages and a website: the setting reaches every page, over each page's own and its website's.
//   (6) A live folder does not carry them: the build says so.
//   (7) A setting given twice: the first stands, and the second is said and not used.
//   (8) `--toc` and `--chapter-nav` are settings too (replies 39-120, 39-122): a bare `--toc` and `--toc=auto` are said;
//       a bare `--chapter-nav` and `--no-chapter-nav`, which asked for one chapter at a time, are said with the setting
//       that does it, `--one-chapter-at-a-time`; `--toc=true` is `<config +toc>`.
//   (9) A file a setting names, given on the command line, is looked for from the folder the command runs in (reply
//       39-125): `--citation-style=styles/house.csl`, run from the project's folder, is that folder's style, not one
//       beside the paper.
//
// Every input below was written for this test.

import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { run } from '../src/cli.js';

const CLI = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'enscribe.js');

function invoke(argv) {
  const out = []; const err = [];
  const code = run(argv, { stdout: { write: (s) => out.push(s) }, stderr: { write: (s) => err.push(s) } });
  return { code, out: out.join(''), said: err.join('') };
}
function write(files) {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-command-settings-'));
  for (const [name, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, name)), { recursive: true }); writeFileSync(join(dir, name), text); }
  return dir;
}
const numbers = (html) => [...html.matchAll(/<section-number>([^<]*)<\/section-number>/g)].map((m) => m[1]);
const ARTICLE = (config = '') => `<meta type=article>\n<title | Reeds>\n</meta>\n\n${config}<# Where they grow #>\n\nA *plain* word.<note | A note.>\n\n<# How tall #>\n\nWords.\n`;

export async function run_tests() {
  // (1) and (2)
  {
    const dir = write({ 'a.emd': ARTICLE('<config -number-sections />\n\n') });
    const page = invoke(['render', join(dir, 'a.emd'), '--number-sections=true']);
    assert.equal(page.code, 0, page.said);
    assert.deepEqual(numbers(page.out), ['1', '2'], 'the command line\'s setting wins over the document\'s own');
    const wrong = invoke(['render', join(dir, 'a.emd'), '--number-sections=yes']);
    assert.equal(wrong.code, 0, 'a wrong value does not stop the build');
    assert.deepEqual(numbers(wrong.out), [], 'a wrong value sets nothing: the document\'s own stands');
    assert.match(wrong.said, /number-sections/, `the wrong value is said: ${wrong.said}`);
    console.log('PASS: command-line-settings — a setting on the command line wins over the file; a wrong value is said, and not used');
  }

  // (3)
  {
    const dir = write({ 'a.emd': ARTICLE() });
    const bare = invoke(['render', join(dir, 'a.emd'), '--number-sections']);
    assert.equal(bare.code, 0, bare.said);
    assert.deepEqual(numbers(bare.out), [], 'a setting\'s name with no value sets nothing');
    assert.match(bare.said, /--number-sections=true/, `the run names the form to write: ${bare.said}`);
    const spaced = invoke(['render', join(dir, 'a.emd'), '--theme', 'tufte']);
    assert.equal(spaced.code, 0, `the word after a spaced --theme is not read as the input: ${spaced.said}`);
    assert.ok(!spaced.out.includes('Tufte'), 'the theme is not applied');
    assert.match(spaced.said, /--theme=tufte/, `the run names the form to write: ${spaced.said}`);
    const spacedSwitch = invoke(['render', join(dir, 'a.emd'), '--number-sections', 'true']);
    assert.equal(spacedSwitch.code, 0, `the word after a spaced switch is not read as the input: ${spacedSwitch.said}`);
    assert.deepEqual(numbers(spacedSwitch.out), [], 'a spaced switch sets nothing');
    assert.match(spacedSwitch.said, /--number-sections=true/, `the run names the form to write: ${spacedSwitch.said}`);
    const bareBefore = invoke(['render', '--number-sections', join(dir, 'a.emd')]);
    assert.equal(bareBefore.code, 0, `a file after a bare switch is still the input: ${bareBefore.said}`);
    assert.ok(bareBefore.out.includes('Where they grow'), 'the file after the bare switch is rendered');
    console.log('PASS: command-line-settings — a bare or spaced setting is said, and not used');
  }

  // (4)
  {
    const dir = write({ 'a.emd': ARTICLE() });
    const themed = invoke(['render', join(dir, 'a.emd'), '--theme=tufte']);
    assert.ok(themed.out.includes('Tufte'), 'the theme is applied');
    const margin = invoke(['render', join(dir, 'a.emd'), '--note-position=margin']);
    assert.ok(margin.out.includes('<sidenote>'), 'the notes go to the margin');
    const strict = invoke(['render', join(dir, 'a.emd'), '--strict-mode=sigil']);
    assert.ok(/\*plain\*/.test(strict.out) && !/<i>plain<\/i>/.test(strict.out), 'the page is read with no Markdown');
    console.log('PASS: command-line-settings — the theme, the notes\' place and the strict mode reach the page');
  }

  // (5)
  {
    const dir = write({
      'book.emd': '<meta type=book>\n<title | A book>\n</meta>\n\n<config -number-sections />\n\n<chapter src=one.emd />\n\n<chapter src=two.emd />\n',
      'one.emd': '<# A part #>\n\nWords of the first chapter.\n',
      'two.emd': '<# Another part #>\n\nWords of the second chapter.\n',
    });
    const out = join(dir, 'out');
    const built = invoke(['build', join(dir, 'book.emd'), '-o', out, '--number-sections=true', '--theme=tufte']);
    assert.equal(built.code, 0, built.said);
    const chapters = readdirSync(out).filter((n) => n.endsWith('.html') && n !== 'index.html');   // the cover holds no section
    assert.equal(chapters.length, 2, `the book's two chapter pages: ${chapters.join(', ')}`);
    for (const name of chapters) {
      const html = readFileSync(join(out, name), 'utf8');
      assert.ok(numbers(html).length > 0, `${name}: the chapter's sections are numbered, over the book's own setting`);
      assert.ok(html.includes('Tufte'), `${name}: the chapter's page has the theme`);
    }
    const site = write({
      'index.emd': '<meta type=website>\n<title | A site>\n</meta>\n\n<config -number-sections />\n\n<nav>\n<item src="home.emd" +homepage | Home>\n<item src="own.emd" | Own>\n</nav>\n',
      'home.emd': ARTICLE(),
      'own.emd': ARTICLE('<config -number-sections />\n\n').replace('<meta type=article>', '<meta type=article slug=own>'),
    });
    const siteOut = join(site, 'out');
    const sb = invoke(['build', join(site, 'index.emd'), '-o', siteOut, '--number-sections=true', '--theme-variant=dark']);
    assert.equal(sb.code, 0, sb.said);
    for (const name of ['index.html', 'own.html']) {
      const html = readFileSync(join(siteOut, name), 'utf8');
      assert.deepEqual(numbers(html), ['1', '2'], `${name}: the command line wins over the page's and the website's`);
      assert.ok(/<html[^>]*data-theme-variant="dark"/.test(html), `${name}: the command line's light or dark`);
    }
    console.log('PASS: command-line-settings — a book built as pages and a website: the setting reaches every page');
  }

  // (6)
  {
    const dir = write({ 'a.emd': ARTICLE() });
    const live = invoke(['build', join(dir, 'a.emd'), '--live', '-o', join(dir, 'live'), '--number-sections=true']);
    assert.equal(live.code, 0, live.said);
    assert.match(live.said, /live folder/, `the build says the setting does not reach the live folder: ${live.said}`);
    console.log('PASS: command-line-settings — a live folder does not carry the command line\'s settings, and the build says so');
  }

  // (7)
  {
    const dir = write({ 'a.emd': ARTICLE() });
    const twice = invoke(['render', join(dir, 'a.emd'), '--theme=tufte', '--theme=modern']);
    assert.equal(twice.code, 0, twice.said);
    assert.ok(twice.out.includes('Tufte') && !twice.out.includes('Modern theme'), 'the first theme stands');
    assert.match(twice.said, /--theme.*first stands.*modern/, `the second is said: ${twice.said}`);
    console.log('PASS: command-line-settings — a setting given twice: the first stands, and the second is said');
  }

  // (8)
  {
    const dir = write({ 'a.emd': ARTICLE() });
    const bare = invoke(['render', join(dir, 'a.emd'), '--toc']);
    assert.equal(bare.code, 0, bare.said);
    assert.match(bare.said, /`--toc` sets nothing: a setting is written with its value, `--toc=true`/, `a bare --toc is said: ${bare.said}`);
    const auto = invoke(['render', join(dir, 'a.emd'), '--toc=auto']);
    assert.equal(auto.code, 0, auto.said);
    assert.match(auto.said, /`toc` takes true or false, not `auto`/, `--toc=auto is said: ${auto.said}`);
    const listed = invoke(['render', join(dir, 'a.emd'), '--toc=true']);
    assert.ok(/<nav class="enscribe-contents"/.test(listed.out), '--toc=true gives the contents listing, as <config +toc> does');
    for (const words of [['--chapter-nav'], ['--no-chapter-nav'], ['--chapter-nav', 'true']]) {
      const paging = invoke(['render', join(dir, 'a.emd'), ...words]);
      assert.equal(paging.code, 0, `${words.join(' ')} does not stop the command, nor is a word after it read as the input: ${paging.said}`);
      assert.match(paging.said, /--one-chapter-at-a-time/, `${words.join(' ')} is said with the setting that does what it did: ${paging.said}`);
    }
    assert.match(invoke(['render', join(dir, 'a.emd'), '--no-chapter-nav']).said, /`--no-chapter-nav` is gone/, '--no-chapter-nav, which asked for one scroll, is said so');
    console.log('PASS: command-line-settings — --toc and --chapter-nav are settings: a bare --toc, --toc=auto, --chapter-nav and --no-chapter-nav are said');
  }

  // (9)
  {
    const style = (word) => `<?xml version="1.0" encoding="utf-8"?>\n<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">\n`
      + `<info><title>${word}</title><id>http://example.org/styles/${word.toLowerCase()}</id><updated>2027-01-01T00:00:00+00:00</updated></info>\n`
      + `<citation><layout prefix="[" suffix="]"><text value="${word}"/></layout></citation>\n<bibliography><layout><text variable="title"/></layout></bibliography>\n</style>\n`;
    const dir = write({
      'styles/house.csl': style('HOUSE'),
      'paper/styles/house.csl': style('WRONG'),   // beside the paper, under the same name: not the one the command names
      'paper/moss.emd': '<meta type=article>\n<title | Mosses>\n</meta>\n\nMoss grows slowly <cite @fern>.\n\n<bibliography />\n\n<data>\n<library bibtex |\n@book{fern, author = {Ada Fern}, title = {Mosses of the north}, year = {1901}}\n>\n</data>\n',
    });
    const r = spawnSync(process.execPath, [CLI, 'render', 'paper/moss.emd', '--citation-style=styles/house.csl'], { encoding: 'utf8', cwd: dir });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(r.stdout.includes('[HOUSE]') && !r.stdout.includes('[WRONG]'), `the style is the one in the folder the command runs in: ${r.stdout.match(/\[[A-Z]+\]|\([^()]*1901\)/)?.[0]}`);
    assert.ok(!/style-file/.test(r.stderr), `nothing is said of the style: ${r.stderr}`);
    console.log('PASS: command-line-settings — a file the command line names is looked for from the folder the command runs in');
  }
}
