// A citation in a note style is a note (#1079; cite.md, "A note style"; design-note-style-citations-1.md). In a style
// whose category says `citation-format="note"`, each citation in the text becomes a note of its own, counted with the
// author's notes in reading order; its mark stands after the punctuation that follows it; a citation inside the
// author's note is written there in parentheses (a note holds no note); a narrative citation keeps its name in the
// sentence, and its note holds the whole citation, the name included: the name is left out of a note only where the
// author asks, with style=suppress-author (Ariel, reply 29-168). The same document in an author-date style is unchanged.
//
// Every input here is written for this test, the CSL style too.

import assert from 'node:assert/strict';
import { VFile } from 'vfile';
import { buildEnscribePipeline, ENSCRIBE_LOADED_SOURCES } from '../src/interpreter/index.js';

// A note style of this test's own: the first citation of a work in full, a later one short.
const KILNS = `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="note" version="1.0">
  <info><title>Kilns notes</title><id>http://example.org/styles/kilns-note</id><category citation-format="note"/><updated>2027-01-01T00:00:00+00:00</updated></info>
  <macro name="author"><names variable="author"><name initialize-with=". " delimiter=", "/></names></macro>
  <macro name="author-short"><names variable="author"><name form="short"/></names></macro>
  <citation>
    <layout suffix="." delimiter="; ">
      <choose>
        <if position="subsequent">
          <group delimiter=", "><text macro="author-short"/><text variable="title" font-style="italic" form="short"/><text variable="locator"/></group>
        </if>
        <else>
          <group delimiter=", "><text macro="author"/><text variable="title" font-style="italic"/><group prefix="(" suffix=")" delimiter=", "><text variable="publisher"/><date variable="issued"><date-part name="year"/></date></group><text variable="locator"/></group>
        </else>
      </choose>
    </layout>
  </citation>
  <bibliography><layout suffix="."><group delimiter=". "><text macro="author"/><text variable="title" font-style="italic"/><text variable="publisher"/><date variable="issued"><date-part name="year"/></date></group></layout></bibliography>
</style>`;

const LIBRARY = '<data>\n<library bibtex>\n'
  + '@book{potter1998, author = {Potter, Ann}, title = {Glazes}, publisher = {Clay Press}, year = {1998}}\n'
  + '@book{ward2010, author = {Ward, Ben}, title = {Fire and Clay}, publisher = {Kiln Books}, year = {2010}}\n'
  + '</library>\n</data>\n';

// The author's notes and the citations' notes alternate: a citation, the author's note (which cites a page), a
// citation with a page, the author's note, a citation of a work cited before, a narrative citation.
const doc = (style) => `<meta type=article>\n<title | Kilns>\n</meta>\n\n<config citation-style=${style} />\n\n`
  + 'The kiln was fired twice <cite @potter1998>. A note of my own stands here.<note | My own note, which cites a page <cite @potter1998, p. 40>.> '
  + 'A second firing needs care <cite @ward2010, p. 12>. Another note of mine.<note | Only words.>\n\n'
  + 'Glazes vary <cite @potter1998>. <cite @ward2010 style=narrative> says that the kiln must cool slowly.\n\n'
  + `<bibliography />\n\n${LIBRARY}`;

// The three ways a sentence can name the author (reply 29-168): a plain citation after a name typed by hand, the
// narrative form, and the suppress-author form, which alone leaves the name out of the note.
const doc3 = `<meta type=article>\n<title | Kilns>\n</meta>\n\n<config citation-style=kilns.csl />\n\n`
  + 'See Ward <cite @ward2010>. <cite @potter1998 style=narrative> says it too. Ward <cite style=suppress-author @ward2010, p. 12> says it again.\n\n'
  + `<bibliography />\n\n${LIBRARY}`;

// A first narrative citation of a work, a comma before the mark, a narrative citation inside the author's note, and a
// narrative citation of a key the library lacks (its name part, a copy, says nothing of it).
const doc2 = `<meta type=article>\n<title | Kilns>\n</meta>\n\n<config citation-style=kilns.csl />\n\n`
  + '<cite @ward2010 style=narrative> says that the kiln must cool slowly. Later, it is cited again <cite @ward2010>. '
  + 'A note of mine.<note | As <cite @potter1998 style=narrative, p. 40> says, it is so.> Glazes vary <cite @potter1998>, as shown. '
  + '<cite @nobody style=narrative> says nothing.\n\n'
  + `<bibliography />\n\n${LIBRARY}`;

// Lists for one place (reply 29-169): a note's citation counts where the note's mark stands. The notes of a subsection
// stand at the end of its section, outside it; the narrative citation's name stands in the text and its note in the notes.
const doc4 = `<meta type=article>\n<title | Kilns>\n</meta>\n\n<config citation-style=kilns.csl />\n\n<# Kilns #>\n\n`
  + '<## #sec:firing | Firing ##>\n\nThe kiln was fired twice <cite @potter1998>.\n\n'
  + '<## #sec:cooling | Cooling ##>\n\n<cite @ward2010 style=narrative> says that the kiln must cool slowly. A note of mine.<note | As <cite @potter1998, p. 40> says.>\n\n'
  + `<bibliography references-from=@sec:firing />\n\n<bibliography references-from=@sec:cooling />\n\n${LIBRARY}`;

const words = (html) => html.replace(/<sup[^>]*>([\s\S]*?)<\/sup>/g, '^$1').replace(/<[^>]+>/g, '').replace(/↩/g, '').replace(/\s+/g, ' ').trim();

function render(style, source = doc(style)) {
  const file = new VFile({ value: source, path: 'kilns.emd', data: { [ENSCRIBE_LOADED_SOURCES]: { 'kilns.csl': { content: KILNS } } } });
  const out = buildEnscribePipeline({ embedResources: false }).processSync(file);
  const html = String(out);
  const body = html.slice(html.indexOf('<article-body'), html.indexOf('</article-body>'));
  const paragraphs = [...body.matchAll(/<p>([\s\S]*?)<\/p>/g)].map((m) => words(m[1]));
  // The list of notes, each item's words without its number (`<sup>1</sup>`, read as ^1) and its way back.
  const list = html.match(/<note-list[\s\S]*?<\/note-list>/)?.[0] ?? '';
  const notes = [...list.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map((m) => words(m[1]).replace(/^\^\d+\s*/, ''));
  // Each list of references, as the keys of its entries.
  const lists = [...html.matchAll(/<bibliography[\s>][\s\S]*?<\/bibliography>/g)].map((m) => [...m[0].matchAll(/data-csl-entry-id="([^"]+)"/g)].map((k) => k[1]));
  return { paragraphs, notes, lists, messages: out.messages.map((m) => String(m.reason)) };
}

export async function run() {
  // In the note style: every citation in the text is a note, numbered with the author's in reading order.
  const note = render('kilns.csl');
  assert.deepEqual(note.paragraphs, [
    'The kiln was fired twice.^1 A note of my own stands here.^2 A second firing needs care.^3 Another note of mine.^4',
    // citeproc words a name alone in the style's first form, where Pandoc shortens it after a first citation ("Ward").
    'Glazes vary.^5 B. Ward^6 says that the kiln must cool slowly.',
  ], `#1079: each citation is a note, its mark after the sentence's full stop, numbered with the author's notes (got ${JSON.stringify(note.paragraphs)})`);
  assert.deepEqual(note.notes, [
    'A. Potter, Glazes, (Clay Press, 1998).',
    'My own note, which cites a page (Potter, Glazes, 40).',
    'B. Ward, Fire and Clay, (Kiln Books, 2010), 12.',
    'Only words.',
    'Potter, Glazes.',
    'Ward, Fire and Clay.',
  ], `#1079: the notes hold the citations' words: in full the first time, short later; in the author's note in parentheses; a narrative one whole, with its name (got ${JSON.stringify(note.notes)})`);
  console.log('PASS: note-style-citations — in a note style each citation is a note, numbered with the author\'s in reading order, its mark after the full stop; in the author\'s note it is in parentheses; a narrative one keeps its name in the sentence');

  // A first narrative citation: its note holds the work's full first form, the name included (reply 29-168). A
  // narrative citation inside the author's note is written whole, in the note's sentence, without its full stop.
  const more = render('kilns.csl', doc2);
  assert.deepEqual(more.paragraphs.slice(0, 1), [
    // A key the library lacks has no name to show: its note holds the error, as a plain citation's does.
    'B. Ward^1 says that the kiln must cool slowly. Later, it is cited again.^2 A note of mine.^3 Glazes vary,^4 as shown.^5 says nothing.',
  ], `#1079: a first narrative citation keeps its name; a comma moves before the mark too (got ${JSON.stringify(more.paragraphs)})`);
  assert.deepEqual(more.notes, [
    'B. Ward, Fire and Clay, (Kiln Books, 2010).',
    'Ward, Fire and Clay.',
    'As A. Potter, Glazes, (Clay Press, 1998), 40 says, it is so.',
    'Potter, Glazes.',
    '??cite: nobody??',
  ], `#1079: the first narrative citation's note is the whole first form, and one in the author's note stands in its sentence (got ${JSON.stringify(more.notes)})`);
  assert.equal(more.messages.filter((m) => m.includes('"nobody"')).length, 1, `a key the library lacks is said once (got ${JSON.stringify(more.messages)})`);
  console.log('PASS: note-style-citations — a first narrative citation\'s note is the full first form, a comma moves before the mark, and a narrative citation in the author\'s note stands in its sentence');

  // The three ways of naming the author: only suppress-author leaves the name out of the note.
  const named = render('kilns.csl', doc3);
  assert.deepEqual(named.paragraphs, ['See Ward.^1 A. Potter^2 says it too. Ward^3 says it again.'],
    `#1079: the name typed by hand and the narrative form's name stand in the sentence (got ${JSON.stringify(named.paragraphs)})`);
  assert.deepEqual(named.notes, ['B. Ward, Fire and Clay, (Kiln Books, 2010).', 'A. Potter, Glazes, (Clay Press, 1998).', 'Fire and Clay, 12.'],
    `#1079: the plain citation's note and the narrative one's hold the name; the suppress-author one's does not (got ${JSON.stringify(named.notes)})`);
  console.log('PASS: note-style-citations — a note holds the whole citation after a name typed by hand and for the narrative form; only suppress-author leaves the name out');

  // A list for one place holds the works its notes cite, each note counted where its mark stands (reply 29-169).
  const places = render('kilns.csl', doc4);
  assert.deepEqual(places.lists, [['potter1998'], ['ward2010', 'potter1998']],
    `a subsection's list holds the works of the notes marked in it (got ${JSON.stringify(places.lists)})`);
  assert.deepEqual(places.messages.filter((m) => m.includes('placeholder')), [], `no list shows a placeholder (got ${JSON.stringify(places.messages)})`);
  console.log('PASS: note-style-citations — a list for one place holds the works its notes cite, each note counted where its mark stands');

  // The same document in an author-date style: the citations stay in the sentences, and the author's notes are 1 and 2.
  const apa = render('apa');
  assert.deepEqual(apa.paragraphs, [
    'The kiln was fired twice (Potter, 1998). A note of my own stands here.^1 A second firing needs care (Ward, 2010, p. 12). Another note of mine.^2',
    'Glazes vary (Potter, 1998). Ward (2010) says that the kiln must cool slowly.',
  ], `in an author-date style the citations stay in the sentences (got ${JSON.stringify(apa.paragraphs)})`);
  assert.deepEqual(apa.notes, ['My own note, which cites a page (Potter, 1998, p. 40).', 'Only words.'], `and only the author's notes are notes (got ${JSON.stringify(apa.notes)})`);
  console.log('PASS: note-style-citations — the same document in an author-date style keeps its citations in the sentences');
}
