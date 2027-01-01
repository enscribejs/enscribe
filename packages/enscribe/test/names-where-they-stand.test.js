// A name is read where it stands (#968, #979, #972; master-document.md §Path resolution, "A name is read where it
// stands"). A name a file writes, a picture's, a table's data, a stored picture's, is read from the folder of that file,
// wherever it stands in it: in a cell of a table written in HTML, a caption a table carries, a Markdown table's rows, a
// box. The tree keeps the name as the author wrote it, so a tip and the words a page shows as typed quote it so.
//
// Covers:
//   - #968: a picture in a cell of a table written in HTML, in a chapter in a folder, is read from that folder
//   - #979: a picture in the caption a data table carries (its `parts`), the same
//   - the same cause, two more places: a picture in a `<table md>`'s rows, and one in a box
//   - #972: the tip for an `<img>` quotes the name as written, and the page shows the tag as typed
//   - a cell of a table written in HTML stands where the file has it, an entity before it included
//   - a stored picture is read from the file of its declaration, not the file that places it (both ways)
//   - a table's data named in a chapter is read from the chapter's folder; its message quotes the name as written
//   - #1086: a link to a file, in a chapter in a folder, is read from that folder; a page's name, a place, a web address
//     and a file from `/` are not files there, and a link with no words shows its address as typed
//   - #1087: a cell of a data table carries the file its words stand in, with no line: the table's own file, the data
//     file it reads, the file that holds a dataset; a name in it is read from that file's folder, and a message about
//     it names that file, with no line
//   - what stays apart: a name in the main file's own text, a name from `/`, a web address, an `@id` placed in the
//     main file; a name written in the main file's own folder keeps its spelling (`./own.png`), in the main file and in
//     a part beside it, where a chapter's is joined
//
// Every input is written for this test. The files are held in a map, read by their one name, as the command line
// reads them from the main file's folder.

import assert from 'node:assert/strict';
import { VFile } from 'vfile';
import { buildEnscribePipeline } from '../src/interpreter/index.js';
import { assembleMasterDocument } from '../src/master-document/assemble.js';
import { ENSCRIBE_LOADED_SOURCES } from '../src/core/file-data-keys.js';
import { messageName, messageFile, messageFileName } from '../src/core/message-file.js';

const MAIN = '<meta type=book>\n<title | B>\n</meta>\n\n<chapter src="ch/one.emd" | One>\n';

/** Assemble `files` from `main.emd`, run the document, and give its page, its tree and its messages. */
function runBook(files, { given = {} } = {}) {
  const proc = buildEnscribePipeline({});
  const tree = assembleMasterDocument({
    source: files['main.emd'],
    readFile: (name) => { if (!(name in files)) throw new Error(`no such file: ${name}`); return files[name]; },
    resolve: (name) => name,
    parse: (text) => proc.parse(text),
    warn: () => {},
    selfSrc: 'main.emd',
  });
  const file = new VFile({ path: 'main.emd', data: { [ENSCRIBE_LOADED_SOURCES]: given } });
  const ran = proc.runSync(tree, file);
  const html = String(proc.stringify(ran, file));
  return { html, tree: ran, messages: file.messages.map((m) => String(m.reason)), said: file.messages };
}

const pictures = (html) => [...html.matchAll(/<img src="([^"]*)"/g)].map((m) => m[1]);

/** Every node of a run's tree, through children, a tag's content, what a table carries, and a box's run. */
function* nodesOf(node, seen = new Set()) {
  if (!node || typeof node !== 'object' || seen.has(node)) return;
  seen.add(node);
  if (typeof node.type === 'string') yield node;
  for (const [key, value] of Object.entries(node)) {
    if (key === 'position' || key === 'contentPlaces' || key === 'valuePlaces' || key === 'constructs') continue;
    if (value && typeof value === 'object') yield* nodesOf(value, seen);
  }
}

export function run() {
  // ── #968, #979 and the same cause in two more places ──────────────────────
  {
    const chapter = [
      'In a paragraph: <fig src=para.png />.',
      '',
      '<table>',
      '<tr><td>plum</td><td><fig src=html.png /></td></tr>',
      '</table>',
      '',
      '<table csv |',
      '<caption | Made by <fig src=cap.png />.>',
      'a,b',
      '1,2',
      '>',
      '',
      '<table md>',
      '| k | v |',
      '|---|---|',
      '| a | <fig src=rows.png /> |',
      '</table>',
      '',
      '<minipage |',
      'A box: <fig src=box.png />.',
      '>',
      '',
    ].join('\n');
    const { html } = runBook({ 'main.emd': MAIN, 'ch/one.emd': chapter });
    const shown = pictures(html);
    assert.ok(shown.includes('ch/para.png'), `a picture in a paragraph is read from the chapter's folder (got ${shown.join(', ')})`);
    assert.ok(shown.includes('ch/html.png'), `#968: a picture in a cell of a table written in HTML is read from the chapter's folder (got ${shown.join(', ')})`);
    assert.ok(shown.includes('ch/cap.png'), `#979: a picture in the caption a table carries is read from the chapter's folder (got ${shown.join(', ')})`);
    assert.ok(shown.includes('ch/rows.png'), `a picture in a <table md>'s rows is read from the chapter's folder (got ${shown.join(', ')})`);
    assert.ok(shown.includes('ch/box.png'), `a picture in a box is read from the chapter's folder (got ${shown.join(', ')})`);
    console.log('PASS: #968, #979 — a picture in an HTML cell, a carried caption, a <table md>\'s rows and a box is read from its chapter\'s folder');
  }

  // ── #972: the name as written, in the tip and in what the page shows ──────
  {
    const chapter = 'A mug: <img src="mug.png"> there.\n';
    const { html, messages } = runBook({ 'main.emd': MAIN, 'ch/one.emd': chapter });
    const tip = messages.find((m) => /unknown tag <img>/.test(m));
    assert.ok(tip, `the run says the <img> is not Enscribe's tag (got ${messages.join(' | ')})`);
    assert.ok(tip.includes('<fig src=mug.png | …>'), `#972: the tip quotes the name as the chapter writes it (got ${tip})`);
    assert.ok(!/ch\/mug\.png/.test(tip), `#972: the tip quotes no name the author did not write (got ${tip})`);
    assert.ok(/&#x3C;img src="mug\.png">/.test(html), 'the page shows the tag as the chapter writes it');
    assert.ok(!/ch\/mug\.png/.test(html), 'the page shows no name the author did not write');
    console.log('PASS: #972 — a tip and the words shown as typed quote the name as written');
  }

  // ── A cell of a table written in HTML stands where the file has it ────────
  {
    const chapter = 'Words.\n\n<table>\n<tr><td>&lt; and &amp; <fig src=at.png /></td><td>x</td></tr>\n</table>\n';
    const { tree } = runBook({ 'main.emd': MAIN, 'ch/one.emd': chapter });
    const fig = [...nodesOf(tree)].find((n) => n.type === 'enscribeTag' && n.tagname === 'fig' && n.kwargs?.src === 'at.png');
    assert.ok(fig, 'the cell\'s picture is in the tree, its name as written');
    const at = chapter.indexOf('<fig src=at.png />');
    const before = chapter.slice(0, at);
    const line = before.split('\n').length;
    const column = at - before.lastIndexOf('\n');
    assert.deepEqual(
      fig.position && { line: fig.position.start.line, column: fig.position.start.column, offset: fig.position.start.offset, file: fig.position.start.file },
      { line, column, offset: at, file: 'ch/one.emd' },
      'a tag in a cell of a table written in HTML stands where the file has it, after two entities, in its file',
    );
    // Entities of every kind before a tag in a cell: one that stands for a character outside the basic plane (two units),
    // one that names an entity (`&amp;lt;`, shown as `&lt;`), and one that stands for no character: the tag still stands
    // where the file has it.
    const odd = 'Words.\n\n<table>\n<tr><td>&#x1F600;&amp;lt;&#x110000; <fig src=odd.png /></td></tr>\n</table>\n';
    const { tree: oddTree } = runBook({ 'main.emd': MAIN, 'ch/one.emd': odd });
    const oddFig = [...nodesOf(oddTree)].find((n) => n.type === 'enscribeTag' && n.tagname === 'fig' && n.kwargs?.src === 'odd.png');
    const oddAt = odd.indexOf('<fig src=odd.png />');
    const oddBefore = odd.slice(0, oddAt);
    assert.deepEqual(
      oddFig?.position && { line: oddFig.position.start.line, column: oddFig.position.start.column, offset: oddFig.position.start.offset },
      { line: oddBefore.split('\n').length, column: oddAt - oddBefore.lastIndexOf('\n'), offset: oddAt },
      'a tag after entities of every kind stands where the file has it',
    );
    console.log('PASS: #968 — a cell of a table written in HTML stands where the file has it, entities of every kind before it included');
  }

  // ── A stored picture is read from the file of its declaration ─────────────
  {
    const main = `${MAIN}\n<data>\n<fig #m src=pics/m.png />\n</data>\n\nThe main file places the chapter's: <fig src=@c />.\n`;
    const chapter = '<data>\n<fig #c src=c.png />\n</data>\n\nThe chapter places the main file\'s: <fig src=@m />.\n';
    const { html } = runBook({ 'main.emd': main, 'ch/one.emd': chapter });
    const shown = pictures(html);
    assert.ok(shown.includes('pics/m.png'), `a picture the main file stores, placed in a chapter, is read from the main file's folder (got ${shown.join(', ')})`);
    assert.ok(!shown.includes('ch/pics/m.png'), `… and not from the chapter's (got ${shown.join(', ')})`);
    assert.ok(shown.includes('ch/c.png'), `a picture a chapter stores, placed in the main file, is read from the chapter's folder (got ${shown.join(', ')})`);
    console.log('PASS: a stored picture is read from the folder of the file that declares it, wherever it is placed');
  }

  // ── A table's data named in a chapter ─────────────────────────────────────
  {
    const chapter = '<table csv src=data.csv />\n\n<table csv src=gone.csv />\n';
    const { html } = runBook({ 'main.emd': MAIN, 'ch/one.emd': chapter }, { given: { 'ch/data.csv': { content: 'x,y\n7,8\n' } } });
    assert.ok(/<td>7<\/td>/.test(html), 'a table\'s data named in a chapter is read from the chapter\'s folder');
    assert.ok(/given no copy of the file gone\.csv\b/.test(html), `the message about a table's data quotes the name as written (got ${(html.match(/Table:[^<]*/g) ?? []).join(' | ')})`);
    assert.ok(!/ch\/gone\.csv/.test(html), 'the message quotes no name the author did not write');
    console.log('PASS: a table\'s data named in a chapter is read from its folder, and its message quotes the name as written');
  }

  // ── #1086: a link to a file is read from its chapter's folder ─────────────
  {
    const chapter = [
      '<section #sec:here | Here>',
      '',
      'Read <a notes.pdf | the notes>, <a notes.pdf>, <a href=./notes.pdf?page=2 | its second page>.',
      '',
      'Not files there: <a design | the design page>, <a href=#sec:here | this section>, <a https://example.org/a.pdf | the web>, <a /top.pdf | from the top>.',
      '',
      'Folders: <a sub/ | the data folder>, <a href=../ | the folder of the book>, <a href=. | this folder>.',
      '',
    ].join('\n');
    const main = `${MAIN}\n<section | In the main file>\n\nIts own: <a root.pdf | the root notes>.\n`;
    const { html } = runBook({ 'main.emd': main, 'ch/one.emd': chapter });
    const links = [...html.matchAll(/<a ([^>]*)>([^<]*)/g)]
      .map((m) => ({ href: /href="([^"]*)"/.exec(m[1])?.[1] ?? null, page: /data-page-slug="([^"]*)"/.exec(m[1])?.[1] ?? null, words: m[2] }));
    const to = (words) => links.find((l) => l.words === words);
    assert.equal(to('the notes')?.href, 'ch/notes.pdf', `a link to a file in a chapter in a folder is read from that folder (got ${JSON.stringify(links)})`);
    assert.equal(to('notes.pdf')?.href, 'ch/notes.pdf', 'a link with no words shows its address as typed, and leads to the file in the chapter\'s folder');
    assert.equal(to('its second page')?.href, 'ch/notes.pdf?page=2', 'a link with a `?…` tail is read the same way, its tail kept');
    assert.equal(to('the design page')?.page, 'design', 'a page\'s name stays a link to the page');
    assert.equal(to('this section')?.href, '#sec:here', 'a place stays as written');
    assert.equal(to('the web')?.href, 'https://example.org/a.pdf', 'a web address stays as written');
    assert.equal(to('from the top')?.href, 'top.pdf', 'a file from / is read from the project\'s top');
    assert.equal(to('the root notes')?.href, 'root.pdf', 'a link in the main file is read from the main file\'s folder');
    // A link may name a folder, which a picture never does: read the same way, it keeps its `/`, and the main file's own
    // folder, where the page stands, is `./`.
    assert.equal(to('the data folder')?.href, 'ch/sub/', 'a link to a folder keeps its /');
    assert.equal(to('the folder of the book')?.href, './', 'the folder above the chapter is the main file\'s folder, ./, never an empty address');
    assert.equal(to('this folder')?.href, 'ch/', 'the chapter\'s own folder, with its /');
    console.log('PASS: #1086 — a link to a file in a chapter is read from the chapter\'s folder; a page, a place, the web and / are not files there');
  }

  // ── What stays apart ──────────────────────────────────────────────────────
  {
    const main = `${MAIN}\n<section | In the main file>\n\nIts own: <fig src=root.png />, <fig src=./own.png />.\n\n<chapter src="two.emd" | Two>\n`;
    const beside = 'A part beside the main file: <fig src=./beside.png />.\n';
    const chapter = [
      'Joined: <fig src=./joined.png />.',
      '',
      'From the top: <fig src=/top.png />.',
      '',
      'On the web: <fig src="https://example.com/w.png" />.',
      '',
    ].join('\n');
    const { html } = runBook({ 'main.emd': main, 'ch/one.emd': chapter, 'two.emd': beside });
    const shown = pictures(html);
    assert.ok(shown.includes('root.png'), `a name in the main file's own text is read from the main file's folder (got ${shown.join(', ')})`);
    assert.ok(shown.includes('./own.png'), `a name in the main file keeps its spelling (got ${shown.join(', ')})`);
    assert.ok(shown.includes('./beside.png'), `a name in a part beside the main file keeps its spelling (got ${shown.join(', ')})`);
    assert.ok(shown.includes('ch/joined.png'), `a name in a chapter in a folder is joined to it, in the one spelling (got ${shown.join(', ')})`);
    assert.ok(shown.includes('top.png'), `a name from / is read from the project's top (got ${shown.join(', ')})`);
    assert.ok(shown.includes('https://example.com/w.png'), `a web address stays as written (got ${shown.join(', ')})`);
    console.log('PASS: a name in the main file, beside it, from /, on the web stays where it was read, as written');
  }

  // ── #1087: a cell of a data table carries the file its words stand in ───────
  // A data table's cell has no place (recursive-content-spec.md, "What is not placed"; #1098): what is read from it
  // carries the file its words stand in, with no line. A name in it is read from that file's folder; a message about it
  // names that file. The data files stand in a folder of their own, so only the rows' own file can give their names.
  {
    // The main file's own data table, and the tables that read the chapter's datasets: the rows' file decides where a
    // name in them is read, not the table's.
    // The book's front holds the first of an id a cell gives again.
    const main = [
      '<meta type=book>', '<title | B>', '</meta>', '', 'The main file\'s own: <span #dupe | first>.', '',
      '<chapter src="ch/one.emd" | One>', '',
      '<table csv +parse-text |', 'm,n', '5,<fig src=own.png />', '>', '',
      '<table +parse-text src="@kept" />', '', '<table +parse-text src="@written" />', '',
      '<table csv +parse-text src="https://example.com/d/far.csv" />', '',
    ].join('\n');
    const chapter = [
      '<table csv +parse-text |',
      'a,b',
      '1,<fig src=cell.png /> <xref @in-the-tag>',
      '>',
      '',
      '<table csv +parse-text src=tables/data.csv />',
      '',
      '<data>',
      '<dataset #kept src=tables/rows.csv />',
      '<dataset #written csv>',
      'p,q',
      '4,<fig src=written.png />',
      '</dataset>',
      '</data>',
      '',
    ].join('\n');
    const { html, said } = runBook({ 'main.emd': main, 'ch/one.emd': chapter }, {
      given: {
        'ch/tables/data.csv': { content: 'x,y\n2,<fig src=file.png /> <xref @in-the-file> <a notes.pdf | the notes> <span #dupe | again>\n' },
        'ch/tables/rows.csv': { content: 'r,s\n3,<fig src=kept.png /> <xref @in-the-rows>\n' },
        'https://example.com/d/far.csv': { content: 'u,v\n6,<fig src=far.png />\n' },
      },
    });
    const shown = pictures(html);
    for (const [name, where] of [
      ['ch/cell.png', 'a row written in the table, in ch/one.emd'],
      ['ch/tables/file.png', 'a row of ch/tables/data.csv'],
      ['ch/tables/kept.png', 'a row of ch/tables/rows.csv, the file a dataset keeps'],
      ['ch/written.png', 'a row of a dataset written in ch/one.emd, read by a table of the main file'],
      ['own.png', 'a row written in a table of the main file'],
      ['https://example.com/d/far.png', 'a row of a data file read from a web address'],
    ]) assert.ok(shown.includes(name), `#1087: a name in ${where} is read from that file's folder: ${name} (got ${shown.join(', ')})`);
    // A link's file in a cell is read there too (hrefAsRead; #1086).
    assert.ok(/href="ch\/tables\/notes\.pdf"/.test(html), `#1087: a link's file in a cell of ch/tables/data.csv is read from its folder (got ${(html.match(/href="[^"]*notes[^"]*"/g) ?? []).join(', ')})`);
    // A message about such a cell names the file its words stand in, with no line, on every channel.
    const about = (words) => said.find((m) => String(m.reason).includes(words));
    for (const [id, file] of [['in-the-tag', 'ch/one.emd'], ['in-the-file', 'ch/tables/data.csv'], ['in-the-rows', 'ch/tables/rows.csv']]) {
      const m = about(id);
      assert.ok(m, `a message about the reference ${id} (got ${said.map((x) => x.reason).join(' | ')})`);
      assert.deepEqual([messageName(m), messageFile(m), messageFileName(m), m.line ?? null], [file, file, file, null],
        `#1087: a message about a cell names the file its words stand in, with no line: ${file}`);
    }
    // A duplicate id in a cell: the message names the cell's file, and its words name the first one's file with its line.
    const twice = about('duplicate');
    assert.ok(twice, `a message about the id given twice (got ${said.map((x) => x.reason).join(' | ')})`);
    assert.equal(messageName(twice), 'ch/tables/data.csv', '#1087: the message about the id given again names the cell\'s file');
    assert.match(String(twice.reason), /first declared at main\.emd:\d+:\d+/, `#1087: its words name the first one's file and line: ${twice.reason}`);
    console.log('PASS: #1087 — a cell of a data table carries the file its words stand in: a name in it is read from that file\'s folder, and a message about it names that file, with no line');
  }
}
