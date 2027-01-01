// Which works a list holds is named on the list, `references-from` (notes/specs/interpreter.md §3.12, "What a list
// holds"; design-list-scope-1.md, accepted in reply 39-100): every work cited by default, wherever the list stands; the
// works of a labelled place; every work of a named library; every work of every library. No position decides it, and a
// list stands where it is written at every level. Every input here was written for this test.

import assert from 'node:assert/strict';
import { buildEnscribePipeline } from '../src/interpreter/index.js';

const LIBRARY = `<data>
<library format=bibtex>
@book{otter2020, author = {Rivera, Ana}, title = {Otters at Night}, publisher = {River Press}, year = {2020}}
@book{heron2021, author = {Hale, Bo}, title = {Herons by Day}, publisher = {Marsh Press}, year = {2021}}
@book{owl2019, author = {Moss, Cy}, title = {Owls}, publisher = {Wood Press}, year = {2019}}
</library>
</data>`;
/** A document rendered: its page and its messages for one rule, as `source:rule`. */
function render(body, library = LIBRARY) {
  const file = buildEnscribePipeline({ embedResources: false }).processSync(`${body}\n\n${library}`);
  return { h: String(file), said: (rule) => file.messages.filter((m) => `${m.source}:${m.ruleId}` === rule).map((m) => String(m.reason)) };
}
/** Each list on the page, in order, as the keys of its entries. */
const lists = (h) => [...h.matchAll(/<bibliography[\s>][\s\S]*?<\/bibliography>/g)].map((m) => [...m[0].matchAll(/data-csl-entry-id="([^"]+)"/g)].map((k) => k[1]));
/** The citations' words in a stretch of the page. */
const cites = (h) => [...h.matchAll(/<cite class="cite"[^>]*>([\s\S]*?)<\/cite>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));
const BOOK = '<meta type=book>\n<title | B>\n</meta>\n\n<config citation-style=vancouver />\n\n';

export function run() {
  {
    // The default: a list in each chapter holds every work the book cites, wherever it stands (reply 39-95).
    const { h } = render(`${BOOK}<chapter | One>\n\nOtters fish <cite @otter2020>.\n\n<bibliography />\n\n<chapter | Two>\n\nHerons fish <cite @heron2021>.\n\n<bibliography />`);
    assert.deepEqual(lists(h), [['otter2020', 'heron2021'], ['otter2020', 'heron2021']], `each list holds every work cited: ${JSON.stringify(lists(h))}`);
    console.log('PASS: a list in a chapter holds every work the book cites, by default');
  }
  {
    // A list names a labelled chapter: it holds that chapter's works, numbered from 1, and the chapter's citations take
    // their numbers from it.
    const { h } = render(`${BOOK}<chapter #ch:one | One>\n\nOtters fish <cite @otter2020>. Owls too <cite @owl2019>.\n\n<bibliography references-from=@ch:one />\n\n<chapter #ch:two | Two>\n\nHerons fish <cite @heron2021>. Owls again <cite @owl2019>.\n\n<bibliography references-from=@ch:two />`);
    assert.deepEqual(lists(h), [['otter2020', 'owl2019'], ['heron2021', 'owl2019']], `each list holds its chapter's works: ${JSON.stringify(lists(h))}`);
    const two = h.slice(h.indexOf('id="ch:two"'));
    assert.deepEqual(cites(two).slice(0, 2), ['(1)', '(2)'], `chapter two's citations are numbered by its own list: ${JSON.stringify(cites(two))}`);
    console.log('PASS: references-from=@label holds the labelled chapter\'s works, numbered from 1 there');
  }
  {
    // An article's section, named by its label: only its works, wherever the list stands.
    const { h } = render('<# #sec:field | Field work #>\n\nOtters fish <cite @otter2020>.\n\n<# Reading #>\n\nHerons fish <cite @heron2021>.\n\n<bibliography references-from=@sec:field />');
    assert.deepEqual(lists(h), [['otter2020']], `the list holds the section's works alone: ${JSON.stringify(lists(h))}`);
    assert.match(h, /<bibliography data-references-from="@sec:field">/, 'the page says where the list\'s works come from');
    console.log('PASS: references-from=@sec:… holds the works cited in that section');
  }
  {
    // A note's citation counts where the note's mark stands, wherever the page collects the note (interpreter.md, "The
    // groups"; reply 29-169): an end note's in its section, in citing order (vancouver lists works as they are first
    // cited), and a subsection's foot note's in the subsection, though its section's foot notes stand at the section's end.
    const end = render('<config citation-style=vancouver />\n\n<# #sec:field | Field work #>\n\nOtters fish <cite @otter2020>. Herons too.<note position=end | As <cite @heron2021> says.>\n\n<# Reading #>\n\nOwls fish <cite @owl2019>.\n\n<bibliography references-from=@sec:field />');
    assert.deepEqual(lists(end.h), [['otter2020', 'heron2021']], `an end note's citation counts in the section of its mark: ${JSON.stringify(lists(end.h))}`);
    const foot = render('<# #sec:field | Field work #>\n\n<## #sec:otters | Otters ##>\n\nOtters fish.<note | See <cite @otter2020>.>\n\n<## Herons ##>\n\nHerons fish <cite @heron2021>.\n\n<bibliography references-from=@sec:otters />');
    assert.deepEqual(lists(foot.h), [['otter2020']], `a subsection's foot note counts in the subsection: ${JSON.stringify(lists(foot.h))}`);
    // A book whose notes stand at its end: a note's citation counts in the chapter of its mark.
    const book = render(`<meta type=book>\n<title | B>\n</meta>\n\n<config citation-style=vancouver note-scope=document />\n\n<chapter #ch:one | One>\n\nOtters fish.<note | See <cite @otter2020>.>\n\n<bibliography references-from=@ch:one />\n\n<chapter | Two>\n\nHerons fish <cite @heron2021>.`);
    assert.deepEqual(lists(book.h), [['otter2020']], `a note at the book's end counts in the chapter of its mark: ${JSON.stringify(lists(book.h))}`);
    // And not where the note stands: notes gathered where a section writes <endnotes> count in the sections of their marks.
    const apart = render('<# #sec:a | A #>\n\nOtters fish <cite @otter2020>.\n\n<endnotes />\n\n<# #sec:b | B #>\n\nHerons fish.<note position=end | See <cite @heron2021>.>\n\n<bibliography references-from=@sec:a />\n\n<bibliography references-from=@sec:b />');
    assert.match(apart.h, /id="sec:a"[\s\S]*class="[^"]*endnotes[\s\S]*id="sec:b"/, 'the end notes stand in section A, where it writes <endnotes>');
    assert.deepEqual(lists(apart.h), [['otter2020'], ['heron2021']], `a note counts in the section of its mark, not of the list that holds it: ${JSON.stringify(lists(apart.h))}`);
    // A note's mark is found by its own address, not by an id: an author's note may take the id the count gives another
    // note (`#note-2`), and that other note's citation still counts where its own mark stands.
    const clash = render('<# #sec:a | A #>\n\nA.<note #note-2 | one>\n\n<# #sec:b | B #>\n\nB.<note | See <cite @otter2020>.>\n\n<bibliography references-from=@sec:a />\n\n<bibliography references-from=@sec:b />');
    assert.deepEqual(lists(clash.h), [[], ['otter2020']], `a note's id written by the author takes no other note's citation: ${JSON.stringify(lists(clash.h))}`);
    console.log('PASS: a note\'s citation counts where the note\'s mark stands: an end note, a subsection\'s foot note, a note at a book\'s end, and not where <endnotes> gathers it');
  }
  {
    // library: every work of every library; type=full, its retired spelling, is read as it: the same list.
    const full = render('Otters fish <cite @otter2020>.\n\n<bibliography references-from=library />');
    const old = render('Otters fish <cite @otter2020>.\n\n<bibliography type=full />');
    // The style orders the list (apa, by author): the works, whatever their order.
    assert.deepEqual(lists(full.h).map((l) => [...l].sort()), [['heron2021', 'otter2020', 'owl2019']], `every work: ${JSON.stringify(lists(full.h))}`);
    assert.deepEqual(lists(old.h), lists(full.h), 'type=full, read as references-from=library, is the same list');
    assert.ok(/<bibliography data-bibliography-type="full" data-references-from="library">/.test(full.h), 'the list says it holds every work, and where its works come from');
    console.log('PASS: references-from=library holds every work of the libraries, and type=full, retired, is read as it');
  }
  {
    // A named library: every work of it, and only of it.
    const two = `<data>\n<library format=bibtex>\n@book{otter2020, author = {Rivera, Ana}, title = {Otters at Night}, publisher = {River Press}, year = {2020}}\n</library>\n<library #mine format=bibtex>\n@book{owl2019, author = {Moss, Cy}, title = {Owls}, publisher = {Wood Press}, year = {2019}}\n@book{heron2021, author = {Hale, Bo}, title = {Herons by Day}, publisher = {Marsh Press}, year = {2021}}\n</library>\n</data>`;
    const { h } = render('Otters fish <cite @otter2020>.\n\n<bibliography />\n\n<# My work #>\n\n<bibliography references-from=@mine />', two);
    assert.deepEqual(lists(h).map((l) => [...l].sort()), [['otter2020'], ['heron2021', 'owl2019']], `the named library's works alone: ${JSON.stringify(lists(h))}`);
    console.log('PASS: references-from=@name holds every work of the library with that label');
  }
  {
    // A label that names nothing, or a figure: said, and the list shows no work.
    const none = render('Otters fish <cite @otter2020>.\n\n<bibliography references-from=@sec:nowhere />');
    assert.deepEqual(none.said('bibliography:unknown-place'), ['bibliography: references-from=@sec:nowhere names nothing in this document, so the list shows no work.']);
    assert.deepEqual(lists(none.h), [[]], 'the list shows no work');
    const fig = render('<fig #fig:map src=map.png caption="A map" />\n\nOtters fish <cite @otter2020>.\n\n<bibliography references-from=@fig:map />');
    assert.deepEqual(fig.said('bibliography:unknown-place'), ['bibliography: references-from=@fig:map names a figure, not a section, a chapter, a part or a library, so the list shows no work.']);
    console.log('PASS: a label that names nothing, or names a figure, is said, and the list shows no work');
  }
  {
    // Rule 2 is gone: a chapter that cites and writes no list gets none, and nothing is said of it.
    const { h, said } = render(`${BOOK}<chapter | One>\n\nOtters fish <cite @otter2020>.\n\n<bibliography />\n\n<chapter | Two>\n\nHerons fish <cite @heron2021>.`);
    assert.deepEqual([lists(h).length, said('bibliography:no-list')], [1, []], `no list is added to chapter two, and no warning: ${JSON.stringify(lists(h))}`);
    console.log('PASS: a chapter with no list gets none (rule 2 is gone)');
  }
  {
    // A bare list after the last chapter stands where it is written: at the end of that chapter, with no part of its own.
    const { h } = render(`${BOOK}<chapter | One>\n\nOtters fish <cite @otter2020>.\n\n<chapter | Two>\n\nHerons fish <cite @heron2021>.\n\n<bibliography />`);
    assert.ok(!/book-part-type="bibliography"/.test(h), 'no part is made for a list with no title');
    const two = h.slice(h.lastIndexOf('<book-part '));
    assert.ok(/book-part-type="chapter"/.test(two.slice(0, 80)) && /<bibliography[\s>]/.test(two), 'the list stands in chapter two, where it is written');
    assert.deepEqual(lists(h), [['otter2020', 'heron2021']], 'and holds every work cited');
    console.log('PASS: a list with no title after the last chapter stands at the end of that chapter, and holds every work');
  }
  // The review's cases (list-scope, review).
  const MINE = `<data>\n<library format=bibtex>\n@book{otter2020, author = {Rivera, Ana}, title = {Otters at Night}, publisher = {River Press}, year = {2020}}\n</library>\n<library #mine format=bibtex>\n@book{owl2019, author = {Moss, Cy}, title = {Owls}, publisher = {Wood Press}, year = {2019}}\n@book{heron2021, author = {Hale, Bo}, title = {Herons by Day}, publisher = {Marsh Press}, year = {2021}}\n</library>\n</data>`;
  /** The numbers a numbered style prints before each entry of each list. */
  const numbers = (h) => [...h.matchAll(/<bibliography[\s>][\s\S]*?<\/bibliography>/g)].map((m) => [...m[0].matchAll(/<div class="csl-left-margin">([^<]*)<\/div>/g)].map((k) => k[1].trim()));
  /** Where each citation goes, as the page writes it. */
  const refs = (h) => [...h.matchAll(/<cite class="cite"[^>]*data-refs="([^"]*)"/g)].map((m) => m[1]);
  {
    // A list of one library shows the numbers its works have in the document, as biblatex's filtered list does: a
    // citation's number and its work's entry agree. A citation in no named place goes to the list of the whole document.
    const { h } = render('<config citation-style=vancouver />\n\nOtters <cite @otter2020>. Owls <cite @owl2019>.\n\n<bibliography references-from=@mine />\n\n<bibliography />', MINE);
    const body = h.slice(h.indexOf('<main'));   // the page's words, not its scripts
    assert.deepEqual(cites(body), ['(1)', '(2)'], `the citations: ${JSON.stringify(cites(body))}`);
    assert.deepEqual([lists(h)[0], numbers(h)[0]], [['owl2019', 'heron2021'], ['2.', '3.']], `the library's list keeps the document's numbers: ${JSON.stringify([lists(h), numbers(h)])}`);
    assert.deepEqual(refs(h), ['ref-otter2020', 'ref-owl2019-2'], `each citation goes to the list of the whole document: ${JSON.stringify(refs(h))}`);
    console.log('PASS: a list of one library keeps the numbers of the document, and a citation goes to the list of the whole document');
  }
  {
    // Two named places, one inside the other, each holding the same citations: the citation goes to the innermost.
    const { h } = render(`${BOOK}<chapter #ch:one | One>\n\n<# #sec:a | A #>\n\nOtters fish <cite @otter2020>.\n\n<bibliography references-from=@sec:a />\n\n<bibliography references-from=@ch:one />`);
    assert.deepEqual(refs(h), ['ref-otter2020'], `the citation goes to the section's list: ${JSON.stringify(refs(h))}`);
    console.log('PASS: of two named places that hold the same citations, the innermost takes them');
  }
  {
    // A titled list that opens a part of the book can be named: its label names the part, whose words it heads.
    const { h, said } = render(`${BOOK}<bibliography #further | Further reading>\n\nWe also read <cite @heron2021>.\n\n<bibliography references-from=@further />\n\n<chapter | One>\n\nOtters fish <cite @otter2020>.`);
    assert.deepEqual(said('bibliography:unknown-place'), [], 'the label names a place');
    assert.deepEqual(lists(h)[1], ['heron2021'], `the second list holds the part's works: ${JSON.stringify(lists(h))}`);
    console.log('PASS: a titled list that opens a part names that part');
  }
  {
    // A library that could not be read: said as such.
    const { said } = render('Otters fish <cite @otter2020>.\n\n<bibliography references-from=@x />', `<data>\n<library #x src=missing.bib />\n<library format=bibtex>\n@book{otter2020, author = {Rivera, Ana}, title = {Otters at Night}, publisher = {River Press}, year = {2020}}\n</library>\n</data>`);
    assert.deepEqual(said('bibliography:unknown-place'), ['bibliography: references-from=@x names a library Enscribe could not read, so the list shows no work.']);
    console.log('PASS: a list that names a library that could not be read says so');
  }
}
