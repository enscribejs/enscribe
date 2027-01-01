// A website's settings reach its pages (notes/specs/master-document.md, "A website's settings reach its pages"; reply
// 39-114: "Each page of a website is its own document, and the website's main file reaches its pages.").
//
//   (1) A setting of the website's main file holds on every page that does not set its own, and a page's own wins:
//       `+number-sections` numbers one page's sections and not those of a page that says `-number-sections`.
//   (2) It holds in the site's first pass too, where the site's numbers are learned: a reference on another page to a
//       section the site numbers says its number.
//   (3) `strict-mode` is one of them: a page of a site in `sigil` mode reads no Markdown, unless it sets its own mode.
//   (4) The live folder's list of a page's files is made from the same reading: a style file the main file's
//       `citation-style` names is in it.
//   (5) The four settings that hold for the whole website only (`sidebar`, `repo`, `editable`, `theme-variant`): a
//       page that sets one is told, at its tag, and its value is not used.
//
// The built site, through the build's own function (no browser). The live site, a one-file copy and the editor on a
// built page take the same settings: one-site-both-ways.test.js and editable-website.test.js.
// Every input below was written for this test.

import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { buildStaticWebsite } from '../src/static-website.js';
import { readLiveDocument } from '../src/build-live.js';

const page = (name, body) => `<meta type=article slug=${name}>\n<title | Page ${name}>\n</meta>\n\n${body}\n`;

/** Build a website from `files` (its main file `index.emd` among them); each page's HTML by its file's name, and what
 *  every run said. */
function build(files) {
  const dir = write(files);
  const said = [];
  const built = buildStaticWebsite({ masterSource: readFileSync(join(dir, 'index.emd'), 'utf8'), masterDir: dir, defaultCss: '',
    diagnostics: { report: (file) => said.push(...file.messages) } });
  const html = (name) => built.pages.get(name === 'home' ? 'index.html' : `${name}.html`) ?? '';
  return { html, said, dir };
}
/** The files in a folder of their own; the folder. */
function write(files) {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-site-settings-'));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  return dir;
}

const site = (config, items) => `<meta type=website>\n<title | A site>\n</meta>\n\n<config ${config} />\n\n<nav>\n`
  + items.map((name, i) => `<item src="${name}.emd"${i === 0 ? ' +homepage' : ''} | ${name}>`).join('\n') + '\n</nav>\n';

const numbers = (html) => [...html.matchAll(/<section-number>([^<]*)<\/section-number>/g)].map((m) => m[1]);

export async function run_tests() {
  // (1) and (2): the site numbers its pages' sections; a page's own setting wins; the first pass knows the numbers.
  {
    const { html } = build({
      'index.emd': site('+number-sections', ['home', 'own', 'far']),
      'home.emd': page('home', '<section #sec:home | A part>\n\nWords of the part.\n\nSee <xref @sec:far>.'),
      'own.emd': page('own', '<config -number-sections />\n\n<section #sec:own | Its own part>\n\nWords.'),
      'far.emd': page('far', '<section #sec:far | A far part>\n\nWords.'),
    });
    assert.deepEqual(numbers(html('home')), ['1'], 'a page that sets nothing takes the site\'s +number-sections');
    assert.deepEqual(numbers(html('own')), [], 'a page\'s own -number-sections wins over the site\'s');
    const words = html('home').match(/<a [^>]*class="xref"[^>]*>([^<]*)<\/a>/)?.[1];
    assert.equal(words, 'section 1', 'a reference to a section on another page says the number the site gives it, learned in the first pass');
    console.log('PASS: site-settings — the main file\'s setting holds on each page that sets none, a page\'s own wins, in both passes');
  }

  // (3) strict-mode reaches the pages: `*word*` is plain text in a sigil site, unless the page reads its own way.
  {
    const { html } = build({
      'index.emd': site('strict-mode=sigil', ['home', 'loose']),
      'home.emd': page('home', 'A *plain* word.'),
      'loose.emd': page('loose', '<config strict-mode=off />\n\nA *stressed* word.'),
    });
    assert.ok(!/<(i|em)>plain<\//.test(html('home')) && /\*plain\*/.test(html('home')), 'a page of a site in sigil mode reads no Markdown');
    assert.ok(/<i>stressed<\/i>/.test(html('loose')), 'a page that sets its own mode reads in it');
    console.log('PASS: site-settings — the main file\'s strict-mode holds on each page that sets none');
  }

  // (4) The live folder's list of a page's files comes from the reading the site makes: the style file the main file's
  //     `citation-style` names is read by a page that cites, so the folder holds it.
  {
    const dir = write({
      'index.emd': site('citation-style=house.csl', ['home']),
      'home.emd': page('home', 'A claim <cite @doe>.\n\n<bibliography>\n</bibliography>\n\n<data>\n<library src="refs.bib" />\n</data>'),
      'refs.bib': '@book{doe, title={A Book of Herons}, author={Doe, Jane}, year={2020}}\n',
      'house.csl': '<?xml version="1.0" encoding="utf-8"?>\n<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0"></style>\n',
    });
    const read = readLiveDocument(join(dir, 'index.emd'));
    assert.ok(read.pages.get(join(dir, 'home.emd')).read.includes('house.csl'), `the live folder holds the main file's style file: ${read.pages.get(join(dir, 'home.emd')).read.join(', ')}`);
    console.log('PASS: site-settings — the live folder\'s list holds a file the main file\'s setting names');
  }

  // (5) The website's own four: a page that sets one is told, and its value is not used.
  {
    const { html, said } = build({
      'index.emd': site('theme-variant=light', ['home', 'bold']),
      'home.emd': page('home', 'Words of the home page.'),
      'bold.emd': page('bold', '<config +sidebar repo="https://example.org/mine" +editable theme-variant=dark +toc />\n\n<section | A part>\n\nWords.'),
    });
    const told = said.filter((m) => m.source === 'config' && m.ruleId === 'website-setting');
    assert.deepEqual(told.map((m) => m.reason.match(/^`([^`]+)`/)?.[1]).sort(), ['editable', 'repo', 'sidebar', 'theme-variant'],
      'each of the four settings the page sets is said, once; the page\'s own +toc is not');
    assert.ok(told.every((m) => m.reason.includes('main file') && /bold\.emd$/.test(m.file ?? '') && m.line === 5),
      `each is said at the page's <config>, naming the website's main file: ${told.map((m) => `${m.file}:${m.line} ${m.reason}`).join(' | ')}`);
    const bold = html('bold');
    assert.ok(/<html[^>]*data-theme-variant="light"/.test(bold), 'the page shows the site\'s light or dark, not its own');
    assert.ok(!bold.includes('example.org/mine'), 'the page shows no link to its own repo');
    assert.ok(!bold.includes('<nav class="enscribe-site-sidebar"'), 'the page has no sidebar of its own');
    assert.ok(!bold.includes('<script data-enscribe-page-editor>'), 'the page has no editor of its own');
    assert.ok(bold.includes('<nav class="enscribe-contents"'), 'the page\'s own settings still hold (+toc)');
    console.log('PASS: site-settings — a page\'s sidebar, repo, editable and theme-variant are said, and not used');
  }
}
