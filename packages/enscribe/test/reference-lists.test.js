// Every list of references the author writes is filled, by the part it stands in (notes/specs/interpreter.md,
// enscribeBibliography, "Placement"; design-reference-lists-one-rule-1.md, accepted in reply 29-109; #989, #617). A
// book's lists follow LaTeX and Quarto (design-reference-lists-book-end-1.md, accepted in reply 29-112).
// Every input here was written for this test.

import assert from 'node:assert/strict';
import { VFile } from 'vfile';
import { buildEnscribePipeline } from '../src/interpreter/index.js';
import { assembleMasterDocument } from '../src/master-document/assemble.js';
import { publishBookPages, buildLiveBook, renderLiveChapterView } from '../src/interpreter/index.js';

const LIBRARY = `<data>
<library format=bibtex>
@book{otter2020, author = {Rivera, Ana}, title = {Otters at Night}, publisher = {River Press}, year = {2020}}
@book{heron2019, author = {Okafor, Ben}, title = {Herons by Day}, publisher = {Marsh Books}, year = {2019}}
</library>
</data>`;
/** A document of one file, rendered, with the run's messages. */
function articleRun(body) {
  const file = buildEnscribePipeline({ embedResources: false }).processSync(`${body}\n\n${LIBRARY}`);
  return { h: String(file), file };
}
const article = (body) => articleRun(body).h;
/** A book from its master and chapter files, rendered, with the run's messages. */
function bookRun(master, children) {
  const proc = buildEnscribePipeline({ embedResources: false });
  const file = new VFile({ path: 'master.emd' });
  const tree = assembleMasterDocument({ source: master, readFile: (p) => children[p], resolve: (r) => r, parse: (src) => proc.parse(src) });
  return { h: String(proc.stringify(proc.runSync(tree, file), file)), file };
}
const book = (master, children) => bookRun(master, children).h;
/** A book of one file. */
const oneFileRun = (body) => articleRun(`<meta type=book title=B />\n\n${body}`);
const oneFile = (body) => oneFileRun(body).h;
/** The book's parts the author wrote, in order, each up to its end: not the part of a book's list (#994). */
const chapterParts = (h) => h.split(/<book-part[ >]/).slice(1).filter((c) => !c.startsWith('book-part-type="bibliography"')).map((c) => c.slice(0, c.search(/<\/book-part>|$/)));
const inBack = (h) => /<book-back[\s>][\s\S]*<bibliography/.test(h);
/** What the run said with one rule. */
const said = (file, rule) => file.messages.filter((m) => `${m.source}:${m.ruleId}` === rule).map((m) => m.reason);
/** Each list on the page, in order: the works it holds, as `id:key`. */
const lists = (h) => [...h.matchAll(/<bibliography(?=[\s>])[^>]*>([\s\S]*?)<\/bibliography>/g)]
  .map((m) => [...m[1].matchAll(/id="([^"]+)" data-csl-entry-id="([^"]+)"/g)].map((e) => `${e[1]}:${e[2]}`));
const ids = (h) => [...h.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
const repeated = (h) => ids(h).filter((id, i, all) => all.indexOf(id) !== i);

const failures = [];
function check(name, fn) {
  try { fn(); console.log(`  ${name}`); } catch (e) { failures.push(name); console.log(`  FAILED: ${name}\n    ${e.message.split('\n')[0]}`); }
}

export function run() {
  check('#989: a list written twice in an article shows twice, and its entries keep one id each', () => {
    const h = article('<# Alpha #>\n\nOtters fish at night <cite @otter2020>.\n\n<bibliography />\n\n<# Bravo #>\n\nHerons fish by day.\n\n<bibliography />');
    assert.deepEqual(lists(h), [['ref-otter2020:otter2020'], ['ref-otter2020-2:otter2020']], `both lists hold the work, the second as its copy: ${JSON.stringify(lists(h))}`);
    assert.deepEqual(repeated(h), [], `no two elements share an id: ${JSON.stringify(repeated(h))}`);
  });

  check('#617: a chapter file built alone fills its list with the works it cites', () => {
    const h = article('<meta type=book-part title="One" />\n\nOtters fish <cite @otter2020>.\n\n<bibliography />');
    assert.deepEqual(lists(h), [['ref-otter2020:otter2020']], `the chapter's list: ${JSON.stringify(lists(h))}`);
  });
  check('#617: a chapter file built alone with no list gets none: Enscribe adds no list (reply 39-87)', () => {
    const h = article('<meta type=book-part title="One" />\n\nOtters fish <cite @otter2020>.');
    assert.deepEqual(lists(h), [], `no list is added: ${JSON.stringify(lists(h))}`);
  });
  check('#617, review: a chapter file built alone is the whole document: a work cited in a note is in its one list', () => {
    const h = article('<meta type=book-part title="One" />\n\nOtters fish <cite @otter2020>.<note | Herons too <cite @heron2019>.>\n\n<bibliography />');
    assert.deepEqual(lists(h), [['ref-heron2019:heron2019', 'ref-otter2020:otter2020']], `one list, both works: ${JSON.stringify(lists(h))}`);
  });
  check('review: a chapter\'s list has no heading, wherever in the chapter it stands (reply 39-85)', () => {
    const h = book(`<meta type=book title=B />\n\n<chapter src=c1.emd />\n\n${LIBRARY}`, {
      'c1.emd': '<meta type=book-part title="One" />\n\n# A section\n\nOtters fish <cite @otter2020>.\n\n<bibliography />\n',
    });
    assert.match(h, /<bibliography[^>]*>\s*<div class="csl-bib-body">/, `the chapter's list has no heading: ${(h.match(/<bibliography[^>]*>\s*<[a-z0-9]+/) ?? [''])[0]}`);
  });
  check('review: two lists in one chapter each hold the chapter\'s works, with one id each', () => {
    const h = book(`<meta type=book title=B />\n\n<chapter src=c1.emd />\n\n${LIBRARY}`, {
      'c1.emd': '<meta type=book-part title="One" />\n\nOtters fish <cite @otter2020>.\n\n<bibliography />\n\nMore words.\n\n<bibliography />\n',
    });
    assert.deepEqual(lists(h), [['ref-otter2020:otter2020'], ['ref-otter2020-2:otter2020']], `both of the chapter's lists: ${JSON.stringify(lists(h))}`);
  });
  check('review: a copy\'s id is never the id of another work whose key ends in a number', () => {
    const lib = LIBRARY.replace('</library>', '@book{otter2020-2, author = {Rivera, Ana}, title = {Otters Again}, publisher = {River Press}, year = {2021}}\n</library>');
    const h = String(buildEnscribePipeline({ embedResources: false }).processSync(`Otters <cite @otter2020> and <cite @otter2020-2>.\n\n<bibliography />\n\n<# Later #>\n\nMore.\n\n<bibliography />\n\n${lib}`));
    assert.deepEqual(repeated(h), [], `no two elements share an id: ${JSON.stringify(repeated(h))}`);
  });

  // Rule 2 (reply 29-112): where a chapter holds a list, every other chapter that cites gets one of its own at its end.
  check('rule 2: a chapter that cites and holds no list, beside one that holds a list, gets its own at its end, and the run says so once', () => {
    const { h, file } = bookRun(`<meta type=book title=B />\n\n<chapter src=c1.emd />\n<chapter src=c2.emd />\n\n${LIBRARY}`, {
      'c1.emd': '<meta type=book-part title="One" />\n\nOtters fish <cite @otter2020>.\n\n<bibliography />\n',
      'c2.emd': '<meta type=book-part title="Two" />\n\nHerons fish <cite @heron2019> and otters too <cite @otter2020>. Herons again <cite @heron2019>.\n',
    });
    assert.deepEqual(lists(h), [['ref-otter2020:otter2020'], ['ref-heron2019:heron2019', 'ref-otter2020-2:otter2020']],
      `chapter one's list, then chapter two's, Okafor before Rivera: ${JSON.stringify(lists(h))}`);
    const two = chapterParts(h)[1] ?? '';
    assert.ok(/<bibliography/.test(two) && two.indexOf('Herons again') < two.indexOf('<bibliography'), `chapter two holds its list, after its text:\n${two.slice(0, 600)}`);
    assert.ok(!inBack(h), 'no list of every work is added at the book\'s end');
    assert.equal(said(file, 'bibliography:list-added').length, 1, `one message: ${JSON.stringify(said(file, 'bibliography:list-added'))}`);
    assert.deepEqual(repeated(h), [], `no two elements share an id: ${JSON.stringify(repeated(h))}`);
  });
  check('rule 2: where every chapter that cites has its list, no list is added and nothing is said', () => {
    const { h, file } = bookRun(`<meta type=book title=B />\n\n<chapter src=c1.emd />\n<chapter src=c2.emd />\n\n${LIBRARY}`, {
      'c1.emd': '<meta type=book-part title="One" />\n\nOtters fish <cite @otter2020>.\n\n<bibliography />\n',
      'c2.emd': '<meta type=book-part title="Two" />\n\nHerons fish <cite @heron2019>.\n\n<bibliography />\n',
    });
    assert.deepEqual(lists(h), [['ref-otter2020:otter2020'], ['ref-heron2019:heron2019']], `each chapter's list, no more: ${JSON.stringify(lists(h))}`);
    assert.deepEqual(said(file, 'bibliography:list-added'), [], 'nothing is said');
  });
  check('rule 2: in one file, the list on the last line is the last chapter\'s; a chapter that cites gets its own, one that does not gets none', () => {
    const { h, file } = oneFileRun(`<chapter | One>\n\nOtters fish <cite @otter2020>.\n\n<bibliography />\n\n<chapter | Two>\n\nNo works here.\n\n<chapter | Three>\n\nHerons fish <cite @heron2019>.\n\n<chapter | Four>\n\nOtters again <cite @otter2020>.\n\n<bibliography />`);
    assert.deepEqual(lists(h), [['ref-otter2020:otter2020'], ['ref-heron2019:heron2019'], ['ref-otter2020-2:otter2020']],
      `chapters one, three (added) and four (its last line): ${JSON.stringify(lists(h))}`);
    assert.deepEqual(chapterParts(h).map((c) => /<bibliography/.test(c)), [true, false, true, true], 'the chapters that hold a list');
    assert.ok(!inBack(h), 'no list in the book\'s back');
    assert.equal(said(file, 'bibliography:list-added').length, 1, `one message, for chapter three: ${JSON.stringify(said(file, 'bibliography:list-added'))}`);
  });
  check('rule 2: the works cited outside every chapter get a list at the book\'s end, holding them only, and the run says so', () => {
    const { h, file } = oneFileRun(`Herons on the cover <cite @heron2019>.\n\n<chapter | One>\n\nOtters fish <cite @otter2020>.\n\n<bibliography />\n\nMore words of chapter one.`);
    assert.deepEqual(lists(h), [['ref-otter2020:otter2020'], ['ref-heron2019:heron2019']], `chapter one's, then the book's: ${JSON.stringify(lists(h))}`);
    assert.ok(inBack(h), 'the second list stands in the book\'s back');
    assert.equal(said(file, 'bibliography:list-added').length, 1, `one message: ${JSON.stringify(said(file, 'bibliography:list-added'))}`);
  });
  check('rules 2 and 3: the master\'s list after the last chapter file holds every work, and a chapter with no list still gets its own', () => {
    const { h, file } = bookRun(`<meta type=book title=B />\n\n<chapter src=c1.emd />\n<chapter src=c2.emd />\n\n<bibliography />\n\n${LIBRARY}`, {
      'c1.emd': '<meta type=book-part title="One" />\n\nOtters fish <cite @otter2020>.\n\n<bibliography />\n',
      'c2.emd': '<meta type=book-part title="Two" />\n\nHerons fish <cite @heron2019>.\n',
    });
    assert.deepEqual(lists(h), [['ref-otter2020:otter2020'], ['ref-heron2019:heron2019'], ['ref-heron2019-2:heron2019', 'ref-otter2020-2:otter2020']],
      `chapter one's, chapter two's, then the book's, every work: ${JSON.stringify(lists(h))}`);
    assert.equal(said(file, 'bibliography:list-added').length, 1, `one message, for chapter two: ${JSON.stringify(said(file, 'bibliography:list-added'))}`);
  });

  // Rule 1, (b) (reply 29-112): where no chapter holds a list, the list that closes a book of one file is the book's.
  check('(b): in a one-file book whose chapters hold no list, the list on the last line is the book\'s, holding every work', () => {
    // The stores after it (oneFile appends the library) and a comment show nothing.
    const { h, file } = oneFileRun(`<chapter | One>\n\nOtters fish <cite @otter2020>.\n\n<chapter | Two>\n\nHerons fish <cite @heron2019>.\n\n<bibliography />\n\n<!-- the end -->`);
    assert.deepEqual(lists(h), [['ref-heron2019:heron2019', 'ref-otter2020:otter2020']], `one list, every work: ${JSON.stringify(lists(h))}`);
    assert.ok(inBack(h), 'the list stands in the book\'s back');
    assert.ok(chapterParts(h).every((c) => !/<bibliography/.test(c)), 'no chapter holds a list');
    assert.deepEqual(said(file, 'bibliography:list-added'), [], 'nothing is said');
  });
  check('(b): a list after which the book shows only its appendices is the book\'s, before them, as LaTeX and Quarto show it', () => {
    const h = oneFile(`<chapter | One>\n\nOtters fish <cite @otter2020>.\n\n<bibliography />\n\n<appendix | Herons>\n\nHerons fish <cite @heron2019>.`);
    assert.deepEqual(lists(h), [['ref-heron2019:heron2019', 'ref-otter2020:otter2020']], `one list, the appendix's work too: ${JSON.stringify(lists(h))}`);
    const at = (s) => h.indexOf(s);
    assert.ok(at('<book-back') >= 0 && at('<book-back') < at('<bibliography') && at('<bibliography') < at('Herons fish'), 'in the back, before the appendix');
  });
  check('(b): a list followed by more words of its chapter is the chapter\'s, and so is every list once one chapter holds one', () => {
    const h = oneFile(`<chapter | One>\n\nOtters fish <cite @otter2020>.\n\n<chapter | Two>\n\nHerons fish <cite @heron2019>.\n\n<bibliography />\n\nA last word.`);
    assert.deepEqual(lists(h), [['ref-otter2020:otter2020'], ['ref-heron2019:heron2019']], `chapter one's, added at its end, then chapter two's: ${JSON.stringify(lists(h))}`);
    assert.deepEqual(chapterParts(h).map((c) => /<bibliography/.test(c)), [true, true], 'each chapter holds a list');
    assert.ok(!inBack(h), 'no list in the book\'s back');
  });

  // What the review of the closing list found (reply 29-112).
  check('(b), review: a list an <include> pulls in on the last line is the book\'s, as the same list typed there', () => {
    const { h, file } = bookRun(`<meta type=book title=B />\n\n<chapter | One>\n\nOtters fish <cite @otter2020>.\n\n<chapter | Two>\n\nHerons fish <cite @heron2019>.\n\n<include src=refs.emd />\n\n${LIBRARY}`, {
      'refs.emd': '<bibliography />\n',
    });
    assert.deepEqual(lists(h), [['ref-heron2019:heron2019', 'ref-otter2020:otter2020']], `one list, every work: ${JSON.stringify(lists(h))}`);
    assert.ok(inBack(h), 'the list stands in the book\'s back');
    assert.ok(chapterParts(h).every((c) => !/<bibliography/.test(c)), 'no chapter holds a list');
    assert.deepEqual(said(file, 'bibliography:list-added'), [], 'nothing is said');
  });
  check('(b), review: a list a part holds in its own words keeps the closing list in the part it is written in', () => {
    const { h, file } = oneFileRun(`<chapter | One>\n\nOtters fish <cite @otter2020>.\n\n<glossary>\n\nHerons <cite @heron2019>.\n\n<bibliography />\n\n</glossary>\n\n<appendix | Kingfishers>\n\nOtters again <cite @otter2020>.\n\n<bibliography />`);
    assert.deepEqual(lists(h), [['ref-otter2020:otter2020'], ['ref-heron2019:heron2019'], ['ref-otter2020-2:otter2020']],
      `chapter one's (added), the glossary's, the appendix's: ${JSON.stringify(lists(h))}`);
    assert.deepEqual(chapterParts(h).map((c) => /<bibliography/.test(c)), [true, true, true], 'each part holds its list');
    assert.equal(said(file, 'bibliography:list-added').length, 1, `one message, for chapter one: ${JSON.stringify(said(file, 'bibliography:list-added'))}`);
  });
  check('(b), review: a list in a box does not keep the closing list in its part', () => {
    const h = oneFile(`<chapter | One>\n\nOtters fish <cite @otter2020>.\n\n<minipage #mp:box>\nA box.\n\n<bibliography />\n</minipage>\n\n<chapter | Two>\n\nHerons fish <cite @heron2019>.\n\n<bibliography />`);
    assert.deepEqual(lists(h), [['ref-heron2019:heron2019', 'ref-otter2020:otter2020']], `one list, every work: ${JSON.stringify(lists(h))}`);
    assert.ok(inBack(h), 'the list stands in the book\'s back');
  });
  check('(b), review: a list on an appendix\'s last line is the book\'s, after the appendix', () => {
    const h = oneFile(`<chapter | One>\n\nOtters fish <cite @otter2020>.\n\n<appendix | Herons>\n\nHerons fish <cite @heron2019>.\n\n<bibliography />`);
    assert.deepEqual(lists(h), [['ref-heron2019:heron2019', 'ref-otter2020:otter2020']], `one list, every work: ${JSON.stringify(lists(h))}`);
    assert.ok(chapterParts(h).every((c) => !/<bibliography/.test(c)), 'no part holds a list');
    assert.ok(h.indexOf('Herons fish') < h.indexOf('<bibliography'), 'after the appendix');
  });
  check('(b), review: two lists that close the book are both the book\'s, the second with its entries\' later ids', () => {
    const h = oneFile(`<chapter | One>\n\nOtters fish <cite @otter2020>.\n\n<bibliography />\n\n<appendix | Herons>\n\nHerons fish <cite @heron2019>.\n\n<bibliography />`);
    assert.deepEqual(lists(h), [['ref-heron2019:heron2019', 'ref-otter2020:otter2020'], ['ref-heron2019-2:heron2019', 'ref-otter2020-2:otter2020']],
      `both lists hold every work: ${JSON.stringify(lists(h))}`);
    assert.ok(chapterParts(h).every((c) => !/<bibliography/.test(c)), 'no part holds a list');
  });
  check('(b), review: a list a chapter file holds keeps the main file\'s closing list in the last chapter, with nothing said', () => {
    const { h, file } = bookRun(`<meta type=book title=B />\n\n<chapter src=c1.emd />\n\n<chapter | Two>\n\nHerons fish <cite @heron2019>.\n\n<bibliography />\n\n${LIBRARY}`, {
      'c1.emd': '<meta type=book-part title="One" />\n\nOtters fish <cite @otter2020>.\n\n<bibliography />\n',
    });
    assert.deepEqual(lists(h), [['ref-otter2020:otter2020'], ['ref-heron2019:heron2019']], `each chapter's list: ${JSON.stringify(lists(h))}`);
    assert.ok(!inBack(h), 'no list in the book\'s back');
    assert.deepEqual(said(file, 'bibliography:list-added'), [], 'nothing is said');
  });
  check('(b), review: a list nested in a quotation on the last line stands in the quotation, so the chapter holds a list', () => {
    const { h, file } = oneFileRun(`<chapter | One>\n\nOtters fish <cite @otter2020>.\n\n<chapter | Two>\n\nHerons fish <cite @heron2019>.\n\n> <bibliography />`);
    assert.deepEqual(lists(h), [['ref-otter2020:otter2020'], ['ref-heron2019:heron2019']], `chapter one's (added), then chapter two's: ${JSON.stringify(lists(h))}`);
    assert.equal(said(file, 'bibliography:list-added').length, 1, `one message, for chapter one: ${JSON.stringify(said(file, 'bibliography:list-added'))}`);
  });

  // Links (reply 29-109, Q2): a citation names the entry it goes to, in its own part's list first.
  const refsOf = (h) => [...h.matchAll(/<cite class="cite"[^>]*data-refs="([^"]*)"/g)].map((m) => m[1]);
  check('links: a chapter\'s citation goes to its own chapter\'s copy of the entry', () => {
    const h = book(`<meta type=book title=B />\n\n<chapter src=c1.emd />\n<chapter src=c2.emd />\n\n${LIBRARY}`, {
      'c1.emd': '<meta type=book-part title="One" />\n\nOtters fish <cite @otter2020>.\n\n<bibliography />\n',
      'c2.emd': '<meta type=book-part title="Two" />\n\nOtters again <cite @otter2020>.\n\n<bibliography />\n',
    });
    assert.deepEqual(refsOf(h), ['ref-otter2020', 'ref-otter2020-2'], `each citation names its chapter's entry: ${JSON.stringify(refsOf(h))}`);
  });
  check('links: in an article with two lists, a citation goes to the first list; a chapter with no list, to the book\'s', () => {
    const a = article('<# Alpha #>\n\nOtters fish <cite @otter2020>.\n\n<bibliography />\n\n<# Bravo #>\n\nMore.\n\n<bibliography />');
    assert.deepEqual(refsOf(a), ['ref-otter2020'], `the first list: ${JSON.stringify(refsOf(a))}`);
    const h = book(`<meta type=book title=B />\n\n<chapter src=c1.emd />\n<chapter src=c2.emd />\n\n${LIBRARY}`, {
      'c1.emd': '<meta type=book-part title="One" />\n\nOtters fish <cite @otter2020>.\n\n<bibliography />\n',
      'c2.emd': '<meta type=book-part title="Two" />\n\nOtters <cite @otter2020> and herons <cite @heron2019>.\n',
    });
    assert.deepEqual(refsOf(h), ['ref-otter2020', 'ref-otter2020-2', 'ref-heron2019'], `chapter two's citations go to the book's list: ${JSON.stringify(refsOf(h))}`);
  });

  check('links, rule 2: a citation whose part holds no list goes to the list Enscribe adds at its part\'s end (reply 29-112)', () => {
    const h = book(`<meta type=book title=B />\n\n<chapter src=c1.emd />\n<chapter src=c2.emd />\n\n${LIBRARY}`, {
      'c1.emd': '<meta type=book-part title="One" />\n\nOtters fish <cite @otter2020>.\n\n<bibliography />\n',
      'c2.emd': '<meta type=book-part title="Two" />\n\nOtters again <cite @otter2020>.\n',
    });
    assert.deepEqual(refsOf(h), ['ref-otter2020', 'ref-otter2020-2'], `chapter two's citation goes to its own list: ${JSON.stringify(refsOf(h))}`);
  });

  // A book's list stands where it is written (#628; reply 29-110, (d)).
  check('#628: a list in a one-file book\'s chapter stands in it, and the chapter goes on after it', () => {
    const h = oneFile(`<chapter | One>\n\nOtters fish <cite @otter2020>.\n\n<bibliography />\n\nMore words of chapter one.\n\n<chapter | Two>\n\nHerons fish <cite @heron2019>.\n\n<bibliography />`);
    const [one, two] = chapterParts(h);
    assert.ok(/<bibliography/.test(one) && /More words of chapter one/.test(one), `chapter one holds its list and the words after it:\n${one.slice(0, 600)}`);
    assert.deepEqual(lists(h), [['ref-otter2020:otter2020'], ['ref-heron2019:heron2019']], `each chapter's list, its own works: ${JSON.stringify(lists(h))}`);
    assert.ok(!/<book-back[\s>][\s\S]*<bibliography/.test(h), 'no list in the book\'s back');
  });
  check('(d): a list the master writes between two chapter files stands between them, as the book\'s', () => {
    const h = book(`<meta type=book title=B />\n\n<chapter src=c1.emd />\n\n<bibliography />\n\n<chapter src=c2.emd />\n\n${LIBRARY}`, {
      'c1.emd': '<meta type=book-part title="One" />\n\nOtters fish <cite @otter2020>.\n',
      'c2.emd': '<meta type=book-part title="Two" />\n\nHerons fish <cite @heron2019>.\n',
    });
    const at = (s) => h.indexOf(s);
    assert.ok(at('Otters fish') < at('<bibliography') && at('<bibliography') < at('Herons fish'), 'the list stands between the two chapters');
    assert.ok(!/<book-back[\s>][\s\S]*<bibliography/.test(h), 'not in the book\'s back');
    assert.deepEqual(lists(h), [['ref-heron2019:heron2019', 'ref-otter2020:otter2020']], `the book's list, every work: ${JSON.stringify(lists(h))}`);
  });
  check('(d): a list the master writes after the last chapter file is the book\'s, at the end', () => {
    const h = book(`<meta type=book title=B />\n\n<chapter src=c1.emd />\n\n<bibliography />\n\n${LIBRARY}`, {
      'c1.emd': '<meta type=book-part title="One" />\n\nOtters fish <cite @otter2020>.\n\n<bibliography />\n',
    });
    assert.deepEqual(lists(h), [['ref-otter2020:otter2020'], ['ref-otter2020-2:otter2020']], `the chapter's, then the book's: ${JSON.stringify(lists(h))}`);
    assert.ok(/<book-back[\s>][\s\S]*<bibliography/.test(h), 'the book\'s list in the back');
  });

  // A book cut into pages: a list outside every chapter is a page of its own (#764; book-navigation.md, "Pagination").
  const pagesOf = (source, assemble) => {
    const proc = buildEnscribePipeline({ embedResources: false });
    const file = new VFile({ path: 'book.emd' });
    const tree = assemble ? assemble(proc) : proc.parse(source);
    const numbered = proc.runSync(tree, file);
    return { pages: publishBookPages({ numbered, file, proc, defaultCss: '' }), numbered, file, proc };
  };
  // The author writes the book's list on its last line: Enscribe adds none (reply 39-87).
  const ONE_FILE = `<meta type=book title=B />\n\n<chapter | One>\n\nOtters fish <cite @otter2020>.\n\n<chapter | Two>\n\nHerons fish <cite @heron2019>.\n\n<bibliography />\n\n${LIBRARY}`;
  check('#764: the book\'s list at the end is a page of its own, after the last chapter, in the rail', () => {
    const { pages } = pagesOf(ONE_FILE);
    const listPage = [...pages].find(([name, html]) => name !== 'index.html' && /<bibliography/.test(html) && /book-part-type="bibliography"/.test(html));
    assert.ok(listPage, `a page holds the list: ${[...pages.keys()].join(', ')}`);
    const [name, html] = listPage;
    assert.equal(name, 'references.html', 'the page is named by its heading');
    assert.ok(/<title>[^<]*References/.test(html), 'and titled by it');
    assert.ok(pages.get('index.html').includes(`href="${name}"`), 'the rail lists it');
    assert.deepEqual([...pages.keys()].filter((n) => n !== 'index.html'), ['one.html', 'two.html', 'references.html'], 'it comes after the last chapter');
    assert.deepEqual(lists(html), [['ref-heron2019:heron2019', 'ref-otter2020:otter2020']], `it holds every work: ${JSON.stringify(lists(html))}`);
    const two = [...pages].find(([n, h]) => n !== name && /Herons fish/.test(h))[1];
    assert.ok(two.includes(`href="${name}"`), `chapter two leads to it: ${name}`);
    const refs = [...two.matchAll(/data-refs="([^"]*)"/g)].map((m) => m[1]);
    assert.ok(refs.length && refs.every((r) => html.includes(`id="${r}"`)), `its citations name entries the page holds: ${JSON.stringify(refs)}`);
  });
  check('#764: a list the master writes between two chapter files is a page between them', () => {
    const files = {
      'c1.emd': '<meta type=book-part title="One" />\n\nOtters fish <cite @otter2020>.\n',
      'c2.emd': '<meta type=book-part title="Two" />\n\nHerons fish <cite @heron2019>.\n',
    };
    const master = `<meta type=book title=B />\n\n<chapter src=c1.emd />\n\n<bibliography />\n\n<chapter src=c2.emd />\n\n${LIBRARY}`;
    const { pages } = pagesOf(null, (proc) => assembleMasterDocument({ source: master, readFile: (f) => files[f], resolve: (r) => r, parse: (src) => proc.parse(src) }));
    const names = [...pages.keys()];
    const listName = names.find((n) => n !== 'index.html' && /<bibliography/.test(pages.get(n)) && /book-part-type="bibliography"/.test(pages.get(n)));
    assert.ok(listName, `a page holds the list: ${names.join(', ')}`);
    const one = names.find((n) => /Otters fish/.test(pages.get(n)));
    assert.ok(pages.get(one).includes(`href="${listName}"`), 'chapter one leads to the list');
    assert.ok(/Herons fish/.test(pages.get(listName)) === false && pages.get(listName).includes('href="two.html"'), 'the list leads to chapter two');
  });
  check('#764: the live book has a view of the list', () => {
    const { numbered, file, proc } = pagesOf(ONE_FILE);
    const model = buildLiveBook({ numbered, file });
    const at = model.parts.findIndex((p) => p.node.kwargs?.type === 'bibliography');
    assert.ok(at >= 0, `a unit of the live book is the list: ${model.parts.map((p) => p.stem).join(', ')}`);
    assert.ok(/<bibliography/.test(renderLiveChapterView(model, at, { proc, file })), 'its view shows the list');
  });

  // A list at the book's level stands in a part of its own, of the type bibliography, which holds the words written after
  // it up to the next part (#994; interpreter.md, "Book placement"; reply 29-119, S).
  const TWO_FILES = {
    'c1.emd': '<meta type=book-part title="One" />\n\nOtters fish <cite @otter2020>. See <a href=#further | further reading>.\n',
    'c2.emd': '<meta type=book-part title="Two" />\n\nHerons fish <cite @heron2019>.\n',
  };
  /** A book of two chapter files whose master writes a list between them, and `after` after the list. */
  const twoFileMaster = (after, settings = '') => `<meta type=book title=B />\n\n${settings}<chapter src=c1.emd />\n\n<bibliography />\n\n${after}<chapter src=c2.emd />\n\n${LIBRARY}`;
  const twoFileBook = (after, settings) => (proc) => assembleMasterDocument({ source: twoFileMaster(after, settings), readFile: (f) => TWO_FILES[f], resolve: (r) => r, parse: (src) => proc.parse(src) });
  /** The part of the type bibliography on a page: its HTML, from its tag to its end. */
  const listPart = (h) => (h.match(/<book-part book-part-type="bibliography"[\s\S]*?<\/book-part>/) ?? [null])[0];
  check('#994: a list the master writes between two chapter files is a part of the type bibliography, titled by the list\'s heading, unnumbered, holding the list with no heading of its own, then the words after it', () => {
    const { h } = bookRun(twoFileMaster('A closing paragraph about the rivers.\n\n', '<config +number-sections />\n\n'), TWO_FILES);
    const part = listPart(h);
    assert.ok(part, `a part of the type bibliography: ${(h.match(/<book-part[^>]*>/g) ?? []).join(' ')}`);
    assert.match(part, /^<book-part book-part-type="bibliography" numbered="false" id="sec:references">/, 'unnumbered, with its address');
    assert.match(part, /<book-part-title>\s*<h2>References<\/h2>/, 'its title is the list\'s heading, with no number');
    assert.match(part, /<bibliography>\s*<div class="csl-bib-body">/, 'the list has no heading of its own');
    assert.ok(part.indexOf('</bibliography>') < part.indexOf('A closing paragraph about the rivers.'), 'the words after the list are in the part, after it');
    assert.match(h, /<book-body>[\s\S]*book-part-type="bibliography"[\s\S]*<\/book-body>/, 'between two body parts, in the body');
    assert.deepEqual(lists(part), [['ref-heron2019:heron2019', 'ref-otter2020:otter2020']], `it holds every work: ${JSON.stringify(lists(part))}`);
  });
  check('#994: the words the main file writes after a list between two chapter files are on the list\'s page, after it, and in its live view', () => {
    const { pages, numbered, file, proc } = pagesOf(null, twoFileBook('A closing paragraph about the rivers.\n\n'));
    const holding = [...pages.keys()].filter((n) => pages.get(n).includes('A closing paragraph about the rivers.'));
    assert.deepEqual(holding, ['references.html'], `the words are on the list's page alone: ${JSON.stringify(holding)}`);
    const html = pages.get('references.html');
    assert.ok(html.indexOf('</bibliography>') < html.indexOf('A closing paragraph'), 'after the list');
    const model = buildLiveBook({ numbered, file });
    const at = model.parts.findIndex((p) => p.stem === 'references');
    assert.ok(at >= 0 && renderLiveChapterView(model, at, { proc, file }).includes('A closing paragraph about the rivers.'), 'the live view of the list shows them');
  });
  check('#994: a heading in the words after the list is a section of the list\'s part, and the next chapter stays a part of its own', () => {
    const { h } = bookRun(twoFileMaster('<section #further | Further reading>\n\nA closing paragraph about the rivers.\n\n'), TWO_FILES);
    const part = listPart(h) ?? '';
    assert.ok(/Further reading/.test(part) && /A closing paragraph/.test(part), `the section is in the part:\n${part.slice(0, 400)}`);
    assert.ok(!/Herons fish/.test(part), 'the next chapter is not in it');
    assert.match(h, /<\/book-part>\s*<book-part book-part-type="chapter"[^>]*>\s*<title-block>\s*<book-part-title>\s*<h2>Two</, 'chapter two follows the part');
  });
  check('#994: a note in the words after the list stands with the list\'s part, on its page', () => {
    const { pages } = pagesOf(null, twoFileBook('A closing paragraph<note | A note about the rivers.> about the rivers.\n\n'));
    const holding = [...pages.keys()].filter((n) => pages.get(n).includes('A note about the rivers.'));
    assert.deepEqual(holding, ['references.html'], `the note is on the list's page: ${JSON.stringify(holding)}`);
  });
  check('#994: a link to a place in the words after the list goes to the list\'s page', () => {
    const { pages } = pagesOf(null, twoFileBook('<section #further | Further reading>\n\nA closing paragraph about the rivers.\n\n'));
    assert.ok(pages.get('one.html').includes('href="references.html#further"'), (pages.get('one.html').match(/<a [^>]*>further reading/) ?? ['no link'])[0]);
  });
  check('#994: in a one-file book, the list on the last line is a part of the type bibliography after the last chapter, in the back', () => {
    const h = oneFile('<chapter | One>\n\nOtters fish <cite @otter2020>.\n\n<chapter | Two>\n\nHerons fish <cite @heron2019>.\n\n<bibliography />');
    const part = listPart(h);
    assert.ok(part && /<bibliography>\s*<div class="csl-bib-body">/.test(part), `the part holds the list, with no heading of its own: ${part?.slice(0, 300)}`);
    assert.match(h, /<book-back>\s*<book-part book-part-type="bibliography"/, 'in the back');
    assert.ok(chapterParts(h).every((c) => !/<bibliography/.test(c)), 'no chapter holds a list');
  });
  check('#994: no list is added where none is written; the works cited outside every part still get a list where a part holds one (rule 2, until the book\'s part of design-list-title-2)', () => {
    // No list written: none is added (reply 39-87; before, Q1 of reply 29-109 added the book's list at the end).
    const none = oneFile('<chapter | One>\n\nOtters fish <cite @otter2020>.\n\n<chapter | Two>\n\nHerons fish <cite @heron2019>.');
    assert.ok(!/<bibliography/.test(none) && !/book-part-type="bibliography"/.test(none), 'no list, and no part of the type bibliography, where none is written');
    // Rule 2 of reply 29-112: the works cited outside every part, where a part holds a list.
    const { h, file } = oneFileRun('Words on the cover <cite @heron2019>.\n\n<chapter | One>\n\nOtters fish <cite @otter2020>.\n\n<bibliography />\n\nMore words of chapter one.');
    assert.match(h, /<book-back>\s*<book-part book-part-type="bibliography"/, 'the list of the works cited outside every part');
    assert.deepEqual(lists(listPart(h) ?? ''), [['ref-heron2019:heron2019']], 'it holds them only');
    assert.equal(said(file, 'bibliography:list-added').length, 1, 'the run says so once');
  });
  check('#994: a citation in the words after the book\'s list goes to the book\'s list, and no list is added for them', () => {
    const files = {
      'c1.emd': '<meta type=book-part title="One" />\n\nOtters fish <cite @otter2020>.\n\n<bibliography />\n',
      'c2.emd': '<meta type=book-part title="Two" />\n\nHerons fish <cite @heron2019>.\n\n<bibliography />\n',
    };
    const { h, file } = bookRun(`<meta type=book title=B />\n\n<chapter src=c1.emd />\n\n<chapter src=c2.emd />\n\n<bibliography />\n\nHerons again <cite @heron2019>.\n\n${LIBRARY}`, files);
    assert.deepEqual(said(file, 'bibliography:list-added'), [], 'nothing is added, nothing said');
    const refs = (h.match(/Herons again <cite[^>]*data-refs="([^"]*)"/) ?? [])[1];
    assert.ok(refs && (listPart(h) ?? '').includes(`id="${refs}"`), `the citation names an entry of the book's list: ${refs}`);
  });
  check('#994, (b) of reply 29-121: a list written before the first chapter stands there, in the front, in its part with the words after it, a page before chapter one', () => {
    const src = `<meta type=book title=B />\n\nCover words.\n\n<bibliography />\n\nWords after the list.\n\n<chapter | One>\n\nOtters fish <cite @otter2020>.\n\n${LIBRARY}`;
    const h = oneFile(src.replace(/^<meta type=book title=B \/>\n\n/, '').replace(`\n\n${LIBRARY}`, ''));
    assert.match(h, /<book-front>[\s\S]*<book-part book-part-type="bibliography"[\s\S]*Words after the list\.[\s\S]*<\/book-front>/, 'in the front, holding the words after the list');
    assert.ok(!/<book-back>/.test(h), 'nothing in the back');
    const { pages } = pagesOf(src);
    assert.deepEqual([...pages.keys()].filter((n) => n !== 'index.html'), ['references.html', 'one.html'], 'its page comes before chapter one');
    assert.ok(pages.get('references.html').includes('Words after the list.') && !pages.get('references.html').includes('Cover words.'), 'the words after the list are on its page');
    assert.ok(pages.get('index.html').includes('Cover words.') && !pages.get('index.html').includes('Words after the list.'), 'the words before it stay on the cover');
  });
  check('#994, review: a second list in the part of a book\'s list has no heading of its own either', () => {
    const { h } = bookRun(`<meta type=book title=B />\n\n<chapter src=c1.emd />\n\n<chapter src=c2.emd />\n\n<bibliography />\n\n<bibliography type=full />\n\n${LIBRARY}`, TWO_FILES);
    const part = listPart(h) ?? '';
    assert.match(part, /<bibliography>\s*<div class="csl-bib-body">/, 'the first list has none: the part\'s title is its heading');
    assert.match(part, /<bibliography data-bibliography-type="full">\s*<div class="csl-bib-body">/, `the second has no heading either (reply 39-85):\n${part.slice(0, 600)}`);
  });
  check('#994, review: a part an author writes with the type bibliography is titled as written, holds the list, and has a number unless it carries -numbered', () => {
    const body = (flag) => `<config +number-sections />\n\n<chapter | One>\n\nOtters fish <cite @otter2020>.\n\n<book-part type=bibliography ${flag}| Sources>\n\n<bibliography />\n\n<chapter | Two>\n\nHerons fish <cite @heron2019>.`;
    const numbered = oneFile(body(''));
    const part = listPart(numbered) ?? '';
    assert.match(part, /<book-part-title>\s*<h2><section-number>2<\/section-number>Sources<\/h2>/, `numbered as any part, titled as written:\n${part.slice(0, 400)}`);
    assert.match(part, /<bibliography>\s*<div class="csl-bib-body">/, 'its list has no heading of its own');
    assert.match(numbered, /<book-body>[\s\S]*book-part-type="bibliography"[\s\S]*<\/book-body>/, 'between two chapters, in the body');
    assert.deepEqual(lists(part), [['ref-heron2019:heron2019', 'ref-otter2020:otter2020']], 'it holds every work');
    assert.match(listPart(oneFile(body('-numbered '))) ?? '', /<book-part-title>\s*<h2>Sources<\/h2>/, 'with -numbered, no number');
  });
  check('#994: the book on one page lists the list\'s part in its contents, with no number', () => {
    const src = `<meta type=book title=B />\n\n<config +number-sections />\n\n<chapter | One>\n\nOtters fish <cite @otter2020>.\n\n<chapter | Two>\n\nHerons wade.\n\n<chapter | Three>\n\nCranes.\n\n<chapter | Four>\n\nStorks.\n\n<bibliography />\n\n${LIBRARY}`;
    const h = String(buildEnscribePipeline({ embedResources: false, toc: true }).processSync(src));
    const rail = (h.match(/<nav class="enscribe-toc[\s\S]*?<\/nav>/) ?? [''])[0];
    assert.ok(rail.includes('href="#sec:references">References</a>'), `the contents list it, with no number:\n${rail}`);
  });

  // A list's entries are places of the part that holds it (#764; spec-internal-links.md, "Where the places come from").
  check('places: in an article, a link to an entry of the list finds its place', () => {
    const file = new VFile({ path: 'a.emd', value: `<meta type=article title=A />\n\nOtters fish <cite @otter2020>. See <a href=#ref-otter2020 | its entry>.\n\n<bibliography />\n\n${LIBRARY}` });
    String(buildEnscribePipeline({ embedResources: false }).processSync(file));
    const lost = file.messages.filter((m) => /finds no such place/.test(m.reason));
    assert.deepEqual(lost.map((m) => m.reason), []);
  });
  check('places: a link to an entry of the book\'s list goes to the list\'s page', () => {
    const src = `<meta type=book title=B />\n\n<chapter | One>\n\nOtters fish <cite @otter2020>. See <a href=#ref-otter2020 | its entry>.\n\n<chapter | Two>\n\nHerons fish <cite @heron2019>.\n\n<bibliography />\n\n${LIBRARY}`;
    const { pages } = pagesOf(src);
    assert.ok(pages.get('one.html').includes('href="references.html#ref-otter2020"'), (pages.get('one.html').match(/<a [^>]*>its entry/) ?? ['no link'])[0]);
  });
  check('places: a link to the list\'s own id goes to its page; a link to a chapter\'s list, to that chapter', () => {
    const files = {
      'c1.emd': '<meta type=book-part title="One" />\n\nOtters fish <cite @otter2020>. See <a href=#refs | the list>.\n\n<bibliography />\n',
      'c2.emd': '<meta type=book-part title="Two" />\n\nHerons fish <cite @heron2019>. See <a href=#ref-otter2020 | the first entry>.\n',
    };
    const master = `<meta type=book title=B />\n\n<chapter src=c1.emd />\n\n<bibliography #refs />\n\n<chapter src=c2.emd />\n\n${LIBRARY}`;
    const { pages } = pagesOf(null, (proc) => assembleMasterDocument({ source: master, readFile: (f) => files[f], resolve: (r) => r, parse: (src) => proc.parse(src) }));
    assert.ok(pages.get('one.html').includes('href="references.html#refs"'), (pages.get('one.html').match(/<a [^>]*>the list/) ?? ['no link'])[0]);
    assert.ok(pages.get('two.html').includes('href="one.html#ref-otter2020"'), (pages.get('two.html').match(/<a [^>]*>the first entry/) ?? ['no link'])[0]);
  });

  // The review's cases (book-navigation.md, "Pagination"; interpreter.md, "Places").
  check('review: a list is named after every chapter, so a chapter titled References keeps references.html', () => {
    const files = {
      'c1.emd': '<meta type=book-part title="One" />\n\nOtters fish <cite @otter2020>.\n',
      'c2.emd': '<meta type=book-part title="References" />\n\nHerons fish <cite @heron2019>.\n',
    };
    const master = `<meta type=book title=B />\n\n<chapter src=c1.emd />\n\n<bibliography />\n\n<chapter src=c2.emd />\n\n${LIBRARY}`;
    const { pages } = pagesOf(null, (proc) => assembleMasterDocument({ source: master, readFile: (f) => files[f], resolve: (r) => r, parse: (src) => proc.parse(src) }));
    assert.deepEqual([...pages.keys()], ['one.html', 'references-2.html', 'references.html', 'index.html']);
    assert.match(pages.get('references.html'), /Herons fish/, 'the chapter keeps its address');
    assert.match(pages.get('references-2.html'), /<bibliography/, 'the list takes the next');
  });
  check('review: a list in a <div> before the first chapter is the cover\'s, and a link to it goes there', () => {
    const src = `<meta type=book title=B />\n\n<div>\n\n<bibliography #refs />\n\n</div>\n\n<chapter | One>\n\nOtters fish <cite @otter2020>. See <a href=#refs | the list>.\n\n${LIBRARY}`;
    const { pages } = pagesOf(src);
    assert.match(pages.get('index.html'), /<bibliography id="refs"/, 'the cover shows the list');
    assert.ok(pages.get('one.html').includes('href="index.html#refs"'), (pages.get('one.html').match(/<a [^>]*>the list/) ?? ['no link'])[0]);
  });
  check('review: a book with no chapter whose words cite a work, and that writes its list: its cover, its list\'s page, and a warning that says so', () => {
    const src = `<meta type=book title=B />\n\nOtters fish <cite @otter2020>.\n\n<bibliography />\n\n${LIBRARY}`;
    const { pages, file } = pagesOf(src);
    assert.deepEqual([...pages.keys()], ['references.html', 'index.html']);
    const said = file.messages.filter((m) => m.ruleId === 'no-chapters').map((m) => m.reason);
    assert.deepEqual(said, ['the book has no chapters yet: its pages are its cover and its list of references']);
  });

  assert.equal(failures.length, 0, `reference-lists: ${failures.length} case(s) failed`);
  console.log('PASS: reference-lists — every list is filled by its part, its entries keep one id each, and a book\'s lists follow LaTeX and Quarto (#989, #617, #628)');
}
