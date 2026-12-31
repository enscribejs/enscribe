// A file's own title, and a website page's fixed name, are its title block's: the `<meta>` at the top of the file
// (title.md, "Semantic intent"; website.md, "Page identity"; design-file-title-one-reader-1.md; #1117, #1118), through
// the commands an author types.
//
// Covers:
//   - a file with no title of its own, holding a box with a title, a box whose `<title>` is written inside it and a
//     figure with a title, is named by its file on its page's tab, rendered alone and built live (#1117)
//   - a website's page with no title of its own, holding a box with a title, is named by its menu label (#1117), and a
//     page that shows `<meta slug=…>` in a code block and in a code span keeps its own name (#1118)
//   - a Quarto file with no title, holding a callout with a title, is named by its file when imported (#1117; needs
//     Pandoc, skipped and named without it)
//   - the title block's title is read wherever it is written in the `<meta>`: on a line with an `<author>`, as `title=`,
//     or as a part's own `<book-part-title>`, which the page already shows as its heading
//   - the title block's `slug` is the page's name, and a quoted one with a space is read whole
//   - a `<title>` written at the top of a file, outside any `<meta>`, is still its title (reply 89, question 1: kept as
//     before until Ariel answers)
//
// Every input is written here.

import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { resolvePageSlug } from '@enscribejs/enscribe';
import { pandocVersion } from '../src/pandoc-import.js';

const CLI = join(import.meta.dirname, '..', 'bin', 'enscribe.js');

function folderOf(files) {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-file-title-'));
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

// The `href` of the link with these words.
const hrefOf = (html, words) => html.match(new RegExp(`<a [^>]*href="([^"]*)"[^>]*>${words}</a>`))?.[1];
// The page's tab: the words of its `<title>` in the head.
const tabOf = (html) => html.match(/<title>([^<]*)<\/title>/)?.[1];

// A file with no title of its own: a box with a title, a box with its `<title>` written inside it, and a figure with a
// title (#1117's input). A picture file stands beside it.
const BIRDS = [
  'Words before the boxes.', '',
  '<aside title="A box of herons" | Words in a box.>', '',
  '<aside>', '<title | A box with its own title>', '', 'Words in the second box.', '</aside>', '',
  '<figure #fig:heron src=heron.png title="A grey heron" | A heron at the shore.>', '',
  'Words after.', '',
].join('\n');
const PNG = 'not a picture, only a file that is there';

export async function run_tests() {
  let passed = 0;
  const failures = [];
  const skipped = [];
  const block = async (name, body) => {
    try { await body(); passed++; } catch (e) { failures.push(`${name}: ${e?.message ?? e}`); }
  };

  await block('A file with no title of its own is named by its file, not by a box\'s or a figure\'s title (#1117)', () => {
    const dir = folderOf({ 'birds.emd': BIRDS, 'heron.png': PNG });
    try {
      const page = enscribe('render', join(dir, 'birds.emd'), '-o', join(dir, 'birds.html'));
      assert.equal(page.code, 0, `render exits 0: ${page.err}`);
      assert.equal(tabOf(readFileSync(join(dir, 'birds.html'), 'utf8')), 'birds', 'rendered alone, the tab is the file\'s name');
      const live = enscribe('build', join(dir, 'birds.emd'), '--live', '-o', join(dir, 'live'));
      assert.equal(live.code, 0, `build --live exits 0: ${live.err}`);
      assert.equal(tabOf(readFileSync(join(dir, 'live', 'index.html'), 'utf8')), 'birds.emd', 'built live, the tab is the main file\'s name, as for any file with no title');
      console.log('PASS: #1117 — a file with no title of its own is named by its file, rendered alone and built live; a box\'s and a figure\'s titles are theirs');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  await block('The title block\'s title is read wherever the <meta> writes it', () => {
    const dir = folderOf({
      'line.emd': '<meta type=article>\n<title | Origins> <author | Ann>\n</meta>\n\n<aside title="A box" | Words.>\n',
      'kw.emd': '<meta type=article title="Kept as a setting" />\n\n<aside title="A box" | Words.>\n',
      'part.emd': '<meta>\n<book-part-title | Its Own Title>\n</meta>\n\nWords of the chapter.\n',
      'top.emd': '<title | Field Notes>\n\nWords.\n',
    });
    try {
      const tab = (name) => {
        const r = enscribe('render', join(dir, `${name}.emd`), '-o', join(dir, `${name}.html`));
        assert.equal(r.code, 0, `render ${name} exits 0: ${r.err}`);
        return readFileSync(join(dir, `${name}.html`), 'utf8');
      };
      assert.equal(tabOf(tab('line')), 'Origins', 'a <title> written on one line with an <author>');
      assert.equal(tabOf(tab('kw')), 'Kept as a setting', 'the <meta>\'s title=');
      const part = tab('part');
      assert.match(part, /<h1>Its Own Title<\/h1>/, 'the page shows a <book-part-title> in its <meta> as its heading');
      assert.equal(tabOf(part), 'Its Own Title', 'and its tab says the same');
      // Reply 89, question 1: a <title> at the top of a file, outside any <meta>, stays its title until Ariel answers.
      assert.equal(tabOf(tab('top')), 'Field Notes', 'a <title> at the top of the file, outside any <meta>, is still its title');
      console.log('PASS: the title block\'s title on a line with an <author>, as title=, as a <book-part-title>; a <title> at the top outside any <meta> is still the title');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  await block('A website\'s page is named by its title block, not by a box or a code example (#1117, #1118)', () => {
    const dir = folderOf({
      'site.emd': [
        '<meta type=website>', '<title | Shore>', '</meta>', '',
        '<nav>', '<item src="home.emd" | Home>', '<item src="notes.emd" | Notes>', '<item src="birds.emd" | Birds>', '<item src="fixed.emd" | Fixed>', '</nav>', '',
      ].join('\n'),
      'home.emd': 'Home. See <a notes | the notes>, <a birds | the birds> and <a pinned-name | the fixed page>.\n',
      'notes.emd': [
        'Notes on writing a page.', '',
        'To give a page a fixed name, write this at its top:', '',
        '```', '<meta slug=renamed>', '```', '',
        'Or write `<meta slug=other>` at its top.', '',
      ].join('\n'),
      'birds.emd': BIRDS,
      'heron.png': PNG,
      'fixed.emd': '<meta slug=pinned-name>\n<title | A fixed page>\n</meta>\n\nWords.\n',
    });
    try {
      const r = enscribe('build', join(dir, 'site.emd'), '-o', join(dir, 'out'));
      assert.equal(r.code, 0, `build exits 0: ${r.err}`);
      // A built page stands at its file's place (#939); its name is what a link `<a name>` reaches.
      const home = readFileSync(join(dir, 'out', 'index.html'), 'utf8');
      assert.equal(hrefOf(home, 'the notes'), 'notes.html', `<a notes> reaches the page that shows <meta slug=…> as an example: ${r.err}`);
      assert.equal(hrefOf(home, 'the birds'), 'birds.html', `<a birds> reaches the page whose box has a title: ${r.err}`);
      assert.equal(hrefOf(home, 'the fixed page'), 'fixed.html', 'the title block\'s slug names its page');
      assert.ok(!/no page has slug/.test(r.err), `every link of the home page reaches its page: ${r.err}`);
      assert.equal(tabOf(readFileSync(join(dir, 'out', 'birds.html'), 'utf8')), 'Birds — Shore', 'the page with no title of its own takes its menu label');
      console.log('PASS: #1117 #1118 — a website\'s page is named by its title block\'s slug, else its title, else its menu label; never by a code example or a box');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  await block('The one resolver of a page\'s name reads the title block, on both builds', () => {
    const name = (source, navTitle) => resolvePageSlug({ source, navTitle, src: 'page.emd' });
    assert.deepEqual(name('Show `<meta slug=intro>` in a code span.\n', 'Notes'), { slug: 'notes', pinned: false, title: 'Notes', rawMetaSlug: null, cutFrom: null },
      'a code span is the page\'s words');
    assert.deepEqual(name('```\n<meta slug=intro>\n```\n', 'Notes').slug, 'notes', 'a code block is the page\'s words');
    assert.deepEqual(name('<meta slug=intro />\n\nWords.\n', 'Notes'), { slug: 'intro', pinned: true, title: 'Notes', rawMetaSlug: 'intro', cutFrom: null },
      'the title block\'s slug pins the name');
    assert.deepEqual(name('<meta slug="My Page" />\n\nWords.\n', 'Notes').slug, 'my-page', 'a quoted slug is read whole, as the reader reads it');
    assert.deepEqual(name('Words.\n\n<aside title="A box title" | In a box.>\n', 'Notes').slug, 'notes', 'a box\'s title is not the page\'s');
    assert.deepEqual(name('<meta>\n<title | Its Title> <author | Ann>\n</meta>\n\nWords.\n', 'Notes').slug, 'its-title', 'the title block\'s title');
    console.log('PASS: #1117 #1118 — resolvePageSlug reads the title block\'s slug and title, not a code example or a box');
  });

  const version = pandocVersion();
  if (!version) skipped.push('#1117 — an imported Quarto file with no title is named by its file, not by a callout (needs Pandoc)');
  else {
    await block('An imported Quarto file with no title is named by its file, not by a callout\'s title (#1117)', () => {
      const text = (title) => ['Words before.', '', `::: {.callout-note${title}}`, 'Words in the callout.', ':::', '', 'Words after.', ''].join('\n');
      const dir = folderOf({ 'shore.qmd': text(' title="A callout title"'), 'plain/shore.qmd': text('') });
      try {
        const titled = enscribe('import', join(dir, 'shore.qmd'), '-o', join(dir, 'shore.html'));
        assert.equal(titled.code, 0, `import exits 0: ${titled.err}`);
        const plain = enscribe('import', join(dir, 'plain', 'shore.qmd'), '-o', join(dir, 'plain', 'shore.html'));
        assert.equal(plain.code, 0, `import exits 0: ${plain.err}`);
        const tab = tabOf(readFileSync(join(dir, 'shore.html'), 'utf8'));
        assert.notEqual(tab, 'A callout title', 'the callout\'s title is the callout\'s');
        assert.equal(tab, tabOf(readFileSync(join(dir, 'plain', 'shore.html'), 'utf8')), 'the tab is the one of the same file whose callout has no title');
        console.log(`PASS: #1117 — an imported Quarto file with no title is named by its file (${tab}), not by a callout's title`);
      } finally { rmSync(dir, { recursive: true, force: true }); }
    });
  }

  for (const s of skipped) console.log(`SKIP: ${s}`);
  if (failures.length) {
    for (const f of failures) console.log(`FAIL: ${f}`);
    throw new Error(`file-title: ${failures.length} block(s) failed:\n  ${failures.join('\n  ')}`);
  }
  console.log(`file-title (#1117, #1118): ${passed}/${passed} blocks passed`);
}
