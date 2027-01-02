// Where only one is allowed, the first one stands: a later one is not used, and the author is told (Ariel, 31
// December 2026, 16:35; reply 40-117; principles.md, "The same thing defined twice"). One module decides and words
// it (core/first-stands.js); these are the cases it answers that no other test holds: an id on two elements of the
// page, one library file given twice, one label on two libraries, a field of <meta> that names one thing given twice.
// A citation key and an id in the data store are held by library-bad-entry, library-src, asset-load and
// asset-warnings.

import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildEnscribePipeline } from '../../src/interpreter/index.js';
import { firstOnes, sayNotUsed } from '../../src/core/first-stands.js';

const HEAD = '<meta>\n<title | T>\n</meta>\n\n';
const LARK = '@book{lark2020,\n  author = {Lark, Ida},\n  title = {Fields of Grain},\n  publisher = {Acre},\n  year = {2020}\n}\n';
const REED = '@book{reed2019,\n  author = {Reed, Ann},\n  title = {Rivers},\n  publisher = {Delta},\n  year = {2019}\n}\n';

const render = (doc, options = {}) => {
  const file = buildEnscribePipeline(options).processSync(doc);
  return { html: String(file), said: file.messages };
};
const saidAs = (r, rule) => r.said.filter((m) => `${m.source}:${m.ruleId}` === rule);

export function run() {
  // The book keeps the first of each key; the words name where the first is, or say it stands with no place.
  {
    const book = firstOnes();
    const first = { position: { start: { line: 3, column: 1 } } };
    const later = { position: { start: { line: 9, column: 1 } } };
    assert.equal(book.firstOf('k', first), null, 'the first one is the first');
    assert.equal(book.firstOf('k', later), first, 'a later one gets the first');
    assert.equal(book.firstOf('j'), null, 'another key is a first of its own');
    assert.deepEqual(book.firstOf('j'), {}, 'a first kept with no node still marks the key as taken');
    const said = [];
    const made = [];
    const file = { message: (reason, node, rule) => { said.push({ reason, node, rule }); made.push({}); return made.at(-1); } };
    const words = sayNotUsed(file, { what: 'id', key: '#fig:cup', node: later, first, then: 'is shown without it', rule: 'ids:duplicate-id' });
    assert.deepEqual(made[0].notUsed, { what: 'id', key: '#fig:cup' }, 'the message carries what was given again, as data');
    assert.equal(words, 'duplicate id "#fig:cup" — first declared at 3:1; the first stands, and this one is shown without it');
    assert.deepEqual(said, [{ reason: words, node: later, rule: 'ids:duplicate-id' }], 'said once, at the later one, with its kind');
    assert.equal(sayNotUsed(null, { what: 'citation key', key: 'k', where: ' within "refs.bib"', rule: 'x' }),
      'duplicate citation key "k" within "refs.bib" — the first stands, and this one is not used', 'with no place, the words say it stands');
    console.log('PASS: first stands — the book keeps the first of each key, and the words name where the first is');
  }

  // An id on two figures: the first keeps it, and the reference goes to it; the later one is shown without the id, with
  // a page warning where it stands, and the run says it once, at the later one.
  {
    const r = render(`${HEAD}See <xref @fig:cup>.\n\n<fig #fig:cup src=cup.png | A cup.>\n\n<fig #fig:cup src=mug.png | A mug.>\n`);
    assert.equal((r.html.match(/id="fig:cup"/g) ?? []).length, 1, 'the page holds the id once');
    assert.match(r.html, /<figure id="fig:cup">\s*<img src="cup\.png"/, 'the first figure keeps the id');
    assert.match(r.html, /<tag-error[^>]*>\?\?tag: &#x3C;fig> — duplicate id "#fig:cup" — first declared at 7:1; the first stands, and this one is shown without it\?\?<\/tag-error>\s*<figure>\s*<img src="mug\.png"/,
      'the later figure is shown without the id, after a page warning');
    assert.match(r.html, /href="#fig:cup"[^>]*>figure 1</, 'the reference goes to the first figure');
    const said = saidAs(r, 'ids:duplicate-id');
    assert.equal(said.length, 1, 'said once');
    assert.equal(said[0].line, 9, 'at the later figure');
    console.log('PASS: first stands — an id on two figures: the first keeps it; the later is shown without it, with a page warning and a run warning');
  }

  // An id Enscribe makes for a target never takes the place of one the author wrote (#1146; reply 29-171): the author's
  // stands, and the made one takes the next free name, as a heading's address does (`note-2-2`). The author made no
  // mistake, so nothing is said. Both orders: the author's id before the made one, and after it.
  {
    const ids = (html) => [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    const twice = (html) => ids(html).filter((id, i, all) => all.indexOf(id) !== i);
    const marks = (html) => [...html.matchAll(/<sup id="(noteref-[^"]*)"[^>]*><a href="#(note-[^"]*)"/g)].map((m) => `${m[1]}→${m[2]}`);
    const before = render(`${HEAD}<# A #>\n\nA.<note #note-2 | one>\n\n<# B #>\n\nB.<note | two>\n`);
    assert.deepEqual(twice(before.html), [], `no id twice when the author's note-2 comes first: ${JSON.stringify(ids(before.html))}`);
    assert.deepEqual(marks(before.html), ['noteref-1→note-2', 'noteref-2→note-2-2'], `each mark goes to its own note: ${JSON.stringify(marks(before.html))}`);
    const after = render(`${HEAD}<# A #>\n\nA.<note | one>\n\n<# B #>\n\nB.<note #note-1 | two>\n`);
    assert.deepEqual(twice(after.html), [], `no id twice when the author's note-1 comes later: ${JSON.stringify(ids(after.html))}`);
    assert.deepEqual(marks(after.html), ['noteref-1→note-1-2', 'noteref-2→note-1'], `the author's note keeps note-1: ${JSON.stringify(marks(after.html))}`);
    // A figure numbered without a label (`+numbered`) gets a made id too; it is not on the page, but the registry keeps
    // the figure's number by it: each figure keeps its own. (A figure with no label and no `+numbered` is not numbered,
    // and gets none: the one rule, #836.)
    const numbers = (html) => [...html.matchAll(/<figcaption[^>]*>([\s\S]*?)<\/figcaption>/g)].map((m) => m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
    const figFirst = render(`${HEAD}<fig #figure-2 src=a.png | One.>\n\n<fig +numbered src=b.png | Two.>\n`);
    assert.deepEqual(numbers(figFirst.html), ['Figure 1. One.', 'Figure 2. Two.'], `each figure keeps its number when the author's figure-2 comes first: ${JSON.stringify(numbers(figFirst.html))}`);
    const figLater = render(`${HEAD}<fig +numbered src=a.png | One.>\n\n<fig #figure-1 src=b.png | Two.>\n`);
    assert.deepEqual(numbers(figLater.html), ['Figure 1. One.', 'Figure 2. Two.'], `each figure keeps its number when the author's figure-1 comes later: ${JSON.stringify(numbers(figLater.html))}`);
    // In a box, which a run of its own reads with a registry of its own: an id on any tag of the box, and in either order.
    const inBox = (html) => ids(html).filter((id) => id.startsWith('mp-a-'));
    const boxTag = render(`${HEAD}<minipage #mp:a |\n<p #note-1 | x>\n\nB.<note | two>\n>\n`);
    assert.deepEqual(twice(boxTag.html), [], `no id twice when a paragraph in a box is note-1: ${JSON.stringify(inBox(boxTag.html))}`);
    const boxLater = render(`${HEAD}<minipage #mp:a |\nA.<note | one>\n\nB.<note #note-1 | two>\n>\n`);
    assert.deepEqual(twice(boxLater.html), [], `no id twice when a box's later note is note-1: ${JSON.stringify(inBox(boxLater.html))}`);
    assert.ok(!inBox(boxLater.html).some((id) => /undefined/.test(id)), `every mark in the box has its address: ${JSON.stringify(inBox(boxLater.html))}`);
    for (const r of [before, after, figFirst, figLater, boxTag, boxLater]) assert.deepEqual(r.said.filter((m) => /\bid\b/.test(String(m.reason))).map(String), [], 'nothing is said of the ids');
    console.log('PASS: first stands — an id Enscribe makes never takes an author\'s: notes and figures, the author\'s id before the made one and after it, and in a box; nothing said');
  }

  // Every id Enscribe makes asks the same holder (#1148; reply 29-173): a note's mark (`noteref-N`) and an entry of a
  // list of references (`ref-KEY`) step aside for an id the author wrote, as the registry's made ids do, and the links
  // that name them follow. Nothing is said.
  {
    const ids = (html) => [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    const twice = (html) => ids(html).filter((id, i, all) => all.indexOf(id) !== i);
    const mark = render(`${HEAD}<p #noteref-1 | Hello.>\n\nA.<note | one>\n`);
    assert.deepEqual(twice(mark.html), [], `no id twice when a paragraph is noteref-1: ${JSON.stringify(ids(mark.html))}`);
    assert.match(mark.html, /<sup id="noteref-1-2" data-note-id="note-1"><a href="#note-1">1<\/a><\/sup>/, 'the mark steps aside: noteref-1-2');
    assert.match(mark.html, /href="#noteref-1-2"[^>]*class="note-backref"|class="note-backref"[^>]*href="#noteref-1-2"/, 'the note\'s way back goes to its mark');
    const LIB = `<data>\n<library bibtex>\n${LARK}</library>\n</data>\n`;
    const entry = render(`${HEAD}<p #ref-lark2020 | Hello.>\n\nFields <cite @lark2020>.\n\n<bibliography />\n\n${LIB}`);
    assert.deepEqual(twice(entry.html), [], `no id twice when a paragraph is ref-lark2020: ${JSON.stringify(ids(entry.html))}`);
    assert.match(entry.html, /id="ref-lark2020-2"/, 'the entry steps aside: ref-lark2020-2');
    assert.match(entry.html, /data-refs="ref-lark2020-2"/, 'the citation names the entry it goes to');
    for (const r of [mark, entry]) assert.deepEqual(r.said.filter((m) => /\bid\b/.test(String(m.reason))).map(String), [], 'nothing is said of the ids');
    console.log('PASS: first stands — a note\'s mark and a list\'s entry step aside for an id the author wrote, and their links follow; nothing said');
  }

  // An empty <affiliation #aff1 /> points to an affiliation given before, by its id (affiliation.md, "Shared
  // affiliations"): it gives no id of its own, so nothing is said.
  {
    const r = render('<meta>\n<title | T>\n<author>\n<name | Jane Goodall>\n<affiliation #aff1 | Anthropic>\n</author>\n<author>\n<name | David Attenborough>\n<affiliation #aff1 />\n</author>\n</meta>\n\nWords.\n');
    assert.equal(saidAs(r, 'ids:duplicate-id').length, 0, 'a shared affiliation is not an id given twice');
    console.log('PASS: first stands — an empty affiliation that points to one given before is no id given twice');
  }

  // One library file given twice: the first is read; the second is not, so none of its keys is given twice, and the
  // run says it once, for the file.
  {
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-first-'));
    try {
      writeFileSync(join(dir, 'refs.bib'), LARK + '\n' + REED);
      const r = render(`${HEAD}Fields <cite @lark2020> and rivers <cite @reed2019>.\n\n<bibliography />\n\n<data>\n<library src=refs.bib />\n<library src=refs.bib />\n</data>\n`, { assetsDir: dir });
      const said = saidAs(r, 'library:duplicate-file');
      assert.equal(said.length, 1, 'said once, for the file');
      assert.equal(said[0].reason, 'duplicate library file "refs.bib" — first declared at 10:1; the first stands, and this one is not used');
      assert.equal(saidAs(r, 'library:duplicate-key').length, 0, 'no key is said');
      assert.ok(!r.html.includes('enscribe-library-error'), 'the page shows no warning');
      assert.ok(r.html.includes('Fields of Grain') && r.html.includes('Rivers'), 'the works are read');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    console.log('PASS: first stands — one library file given twice: read once, said once, no key said');
  }

  // One label on two libraries: the first keeps it, and a list named to it holds its works; the later library is read
  // without the label, with a page warning and a run warning.
  {
    const r = render(`${HEAD}Fields <cite @lark2020>. Rivers <cite @reed2019>.\n\n<bibliography references-from=@mine />\n\n<data>\n<library #mine bibtex>\n${LARK}</library>\n<library #mine bibtex>\n${REED}</library>\n</data>\n`);
    const said = saidAs(r, 'library:duplicate-label');
    assert.equal(said.length, 1, 'said once');
    assert.match(said[0].reason, /^duplicate library label "#mine" — first declared at \d+:1; the first stands, and this one is read without it$/);
    assert.match(r.html, /<div class="enscribe-library-error"[^>]*>⚠ duplicate library label/, 'a page warning');
    const list = r.html.match(/<bibliography[^>]*>[\s\S]*?<\/bibliography>/)?.[0] ?? '';
    assert.ok(list.includes('Fields of Grain') && !list.includes('Rivers'), 'the list named to the label holds the first library\'s works');
    console.log('PASS: first stands — one label on two libraries: the first keeps it; the later is read without it, with a page warning and a run warning');
  }

  // A field of <meta> that names one thing, given twice: the first stands; a later one is not shown, and the run says
  // so. A field that may be given more than once (an author, a date) and a second title are not this rule's.
  {
    const r = render('<meta>\n<title | T>\n<doi | 10.1234/one>\n<doi | 10.1234/two>\n<author | Ida Lark>\n<author | Ann Reed>\n<subject | Ecology>\n<subject | Rivers>\n</meta>\n\nWords.\n');
    assert.ok(r.html.includes('10.1234/one') && !r.html.includes('10.1234/two'), 'the first DOI stands, and the later is not shown');
    assert.ok(r.html.includes('Ida Lark') && r.html.includes('Ann Reed'), 'two authors are two authors');
    assert.ok(r.html.includes('Ecology') && r.html.includes('Rivers'), 'two subjects are two subjects (subject.md)');
    const said = saidAs(r, 'meta:field-twice');
    assert.equal(said.length, 1, 'said once');
    assert.equal(said[0].reason, 'duplicate <meta> field "doi" — first declared at 3:1; the first stands, and this one is not used');
    assert.equal(said[0].line, 4, 'at the later field');
    console.log('PASS: first stands — a <meta> field that names one thing, given twice: the first stands, said in the run');
  }
}
