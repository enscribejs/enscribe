// A spelling that is retired is read as the spelling it became, for one more release, and the run says so, in one
// sentence for every retired spelling (packages/ehtml/SPEC.md, "A spelling that is retired"; Ariel, 1 January 2027:
// "X1: Agree"; reply 40-123). The vocabulary lists them (`retired_spellings`), and one reader in the gate reads them
// (lib/retired-spellings.js). These cases hold what it does with each spelling the field lists today, with two given at
// once, with a document written in HTML, and what it leaves alone.

import assert from 'node:assert/strict';
import { VFile } from 'vfile';
import { buildEnscribePipeline, liftToCanonicalMdast, readHtmlDocument, buildRenderingPipeline } from '../../src/interpreter/index.js';

/** The first tag of a name in the gate's tree, and what the run said, by kind. */
function gate(source, tagname) {
  const said = [];
  const file = { data: {}, message: (reason, _node, origin) => said.push({ reason: String(reason), origin }) };
  let found = null;
  (function walk(n) {
    if (!n || typeof n !== 'object' || found) return;
    if (n.type === 'enscribeTag' && n.tagname === tagname) { found = n; return; }
    for (const k of ['children', 'content']) if (Array.isArray(n[k])) n[k].forEach(walk);
  })(liftToCanonicalMdast(source, { file }));
  const of = (kind) => said.filter((m) => m.origin === kind).map((m) => m.reason);
  return { node: found, retired: of('normalize-to-canonical:retired-spelling'), twice: of('normalize-to-canonical:given-twice'), said };
}

export function run() {
  // A note's place: `placement` is `position`, and `side` is `margin`; the two compose, and are said once.
  {
    const foot = gate('A claim<note placement=foot | A footnote.>.', 'note');
    assert.deepEqual(foot.node.kwargs, { position: 'foot' }, '`placement` is read as `position`');
    assert.deepEqual(foot.retired, ['`placement=foot` on `<note>` is an old spelling, read as `position=foot`; write `position=foot`, since Enscribe 0.7.0 will not read it.']);
    const side = gate('A claim<note position=side | A margin note.>.', 'note');
    assert.deepEqual(side.node.kwargs, { position: 'margin' }, '`side` is read as `margin`');
    assert.deepEqual(side.retired, ['`position=side` on `<note>` is an old spelling, read as `position=margin`; write `position=margin`, since Enscribe 0.7.0 will not read it.']);
    const both = gate('A claim<note placement=side | A margin note.>.', 'note');
    assert.deepEqual(both.node.kwargs, { position: 'margin' }, 'the other name and the old word at once');
    assert.equal(both.retired.length, 1, 'said once, with the spelling of today');
    assert.match(both.retired[0], /^`placement=side` on `<note>` is an old spelling, read as `position=margin`/);
    const typo = gate('A claim<note placement=margn | A typo.>.', 'note');
    assert.deepEqual(typo.node.kwargs, { position: 'margn' }, 'a word that names no place is kept, so lower writes it back');
    assert.ok(typo.said.some((m) => m.reason === '`<note position=margn>`: `margn` is not a place of a note (end, foot, margin), so it sets '
      + 'nothing: the note goes where the document\'s notes go.'), 'and the note says it, in the words of reply 39-121');
    console.log('PASS: retired spellings — a note\'s `placement` and `side` are read as `position` and `margin`, said once each');
  }

  // Given twice, once in each spelling: with one value it is given once; with two, the first written stands, and the run
  // says the other is not used. A reference's `@` counts as written before its settings.
  {
    const one = gate('A claim<note placement=foot position=foot | One place.>.', 'note');
    assert.deepEqual([one.node.kwargs, one.twice], [{ position: 'foot' }, []], 'one place, twice: nothing more is said');
    const two = gate('A claim<note placement=foot position=margin | Two places.>.', 'note');
    assert.deepEqual(two.node.kwargs, { position: 'foot' }, 'the first written stands, as it always did');
    assert.deepEqual(two.twice, ['`<note>` gives `position=` twice; the first, `placement=foot`, stands, and `position=margin` is not used.']);
    const turned = gate('A claim<note position=margin placement=foot | Two places.>.', 'note');
    assert.deepEqual(turned.node.kwargs, { position: 'margin' }, 'written the other way round, the other one stands');
    const at = gate('See <xref @sec:a target=sec:b>.', 'xref');
    assert.deepEqual([at.node.atRefs, at.node.kwargs.target], [['sec:a'], undefined], 'the `@` stands');
    assert.deepEqual(at.twice, ['`<xref>` gives `@` twice; the first, `@sec:a`, stands, and `target=sec:b` is not used.']);
    console.log('PASS: retired spellings — given twice in two spellings: the first stands, and the other is said not used');
  }

  // A reference's `target=`, a list's `type=` and a date's `iso`.
  {
    const ref = gate('See <xref target=sec:a>.', 'xref');
    assert.deepEqual([ref.node.atRefs, ref.node.kwargs.target], [['sec:a'], undefined], '`target=` is read as `@`');
    assert.deepEqual(ref.retired, ['`target=sec:a` on `<xref>` is an old spelling, read as `@sec:a`; write `@sec:a`, since Enscribe 0.7.0 will not read it.']);
    const full = gate('<bibliography type=full />\n', 'bibliography');
    assert.deepEqual(full.node.kwargs, { 'references-from': 'library' }, '`type=full` is `references-from=library`');
    assert.equal(full.retired.length, 1);
    const cited = gate('<bibliography type=cited-only />\n', 'bibliography');
    assert.deepEqual(cited.node.kwargs, { 'references-from': 'anywhere' }, '`type=cited-only` is the default, written out');
    const date = gate('<meta>\n<title | T>\n<date format=iso | 2024-03-15>\n</meta>\n\nWords.\n', 'date');
    assert.equal(date.node.kwargs.format, 'ymd', '`format=iso` is `format=ymd`');
    assert.deepEqual(date.retired, ['`format=iso` on `<date>` is an old spelling, read as `format=ymd`; write `format=ymd`, since Enscribe 0.7.0 will not read it.']);
    console.log('PASS: retired spellings — a reference\'s `target=`, a list\'s `type=` and a date\'s `iso`, each read as today\'s and said');
  }

  // The fields of a <meta> written as its settings: each is read as the tag inside it, and said once, in the same
  // sentence. `title=` is read before the gate, as the child of its name, which carries the setting it came from.
  {
    const page = (doc) => { const file = buildEnscribePipeline().processSync(doc); return { html: String(file), said: file.messages }; };
    const retired = (r) => r.said.filter((m) => m.ruleId === 'retired-spelling').map((m) => String(m.reason));
    const old = page('<meta type=article title="On fields" author="Ida Lark" doi="10.1234/x" lang=en />\n\nWords.\n');
    const now = page('<meta type=article>\n<title | On fields>\n<author | Ida Lark>\n<doi | 10.1234/x>\n<lang | en>\n</meta>\n\nWords.\n');
    assert.equal(old.html, now.html, 'the title block is the one the tags give');
    assert.deepEqual(retired(old).sort(), [
      '`author=Ida Lark` on `<meta>` is an old spelling, read as `<author | Ida Lark>`; write `<author | Ida Lark>`, since Enscribe 0.7.0 will not read it.',
      '`doi=10.1234/x` on `<meta>` is an old spelling, read as `<doi | 10.1234/x>`; write `<doi | 10.1234/x>`, since Enscribe 0.7.0 will not read it.',
      '`lang=en` on `<meta>` is an old spelling, read as `<lang | en>`; write `<lang | en>`, since Enscribe 0.7.0 will not read it.',
      '`title=On fields` on `<meta>` is an old spelling, read as `<title | On fields>`; write `<title | On fields>`, since Enscribe 0.7.0 will not read it.',
    ], 'each field is said once, in the one sentence');
    assert.deepEqual(retired(now), [], 'the tags say nothing');
    const kept = page('<meta type=article slug=fields subtitle="A note">\n<title | On fields>\n</meta>\n\nWords.\n');
    assert.deepEqual(retired(kept), [], 'the kind, the slug and the subtitle are no retired spellings');
    console.log('PASS: retired spellings — the fields of a <meta> written as its settings are read as its tags, each said once');
  }

  // A tag's own name retired: <publication-date> is <date>, whose type is publication by default. And a code's language
  // word: `emd` is `enscribe`, written as a word of the tag, in the sign, in a Markdown fence, or as the setting.
  {
    const page = (doc) => { const file = buildEnscribePipeline().processSync(doc); return { html: String(file), said: file.messages }; };
    const retired = (r) => r.said.filter((m) => m.ruleId === 'retired-spelling').map((m) => String(m.reason));
    const old = page('<meta type=article>\n<title | T>\n<publication-date | 2024-03-15>\n</meta>\n\nWords.\n');
    const now = page('<meta type=article>\n<title | T>\n<date | 2024-03-15>\n</meta>\n\nWords.\n');
    assert.equal(old.html, now.html, 'the page is the one <date> gives');
    assert.deepEqual(retired(old), ['`<publication-date>` is an old spelling, read as `<date>`; write `<date>`, since Enscribe 0.7.0 will not read it.']);
    assert.deepEqual(retired(now), [], '<date> says nothing');
    const renamed = gate('<meta type=article>\n<title | T>\n<publication-date format=iso | 2024-03-15>\n</meta>\n\nWords.\n', 'date');
    assert.equal(renamed.node.kwargs.format, 'ymd', 'its settings are read by <date>\'s field: iso is ymd');
    assert.equal(renamed.retired.length, 2, 'the name and the word, each said once');
    const enscribe = page('<``` enscribe |\n<b | bold>\n```>\n');
    for (const doc of ['<``` emd |\n<b | bold>\n```>\n', '```emd\n<b | bold>\n```\n', '<code-block emd>\n<b | bold>\n</code-block>\n']) {
      const emd = page(doc);
      assert.match(emd.html, /<code class="language-enscribe">/, `${JSON.stringify(doc)}: shown as Enscribe's own source`);
      // Said once, on the tag as the author wrote it (the sign, or the tag's name).
      const words = retired(emd);
      assert.equal(words.length, 1, `${JSON.stringify(doc)}: said once: ${words}`);
      assert.match(words[0], /^`emd` on `<.+?>` is an old spelling, read as `enscribe`; write `enscribe`, since Enscribe 0\.7\.0 will not read it\.$/);
    }
    assert.deepEqual(retired(enscribe), [], 'enscribe says nothing');
    assert.deepEqual(retired(page('```python\nx = 1\n```\n')), [], 'another language says nothing');
    console.log('PASS: retired spellings — <publication-date> is read as <date>, and the code language emd as enscribe, each said once');
  }

  // A citation's keys written with no `@`, and its locator written as a setting: read by the citation's own reader,
  // which says each in the one sentence, with the citation's key (plugins/cite-resolution.js).
  {
    const LIB = '<data>\n<library bibtex |\n@book{lark2020, author = {Lark, Ida}, title = {Fields}, publisher = {Acre}, year = {2020}}\n@book{reed2019, author = {Reed, Ann}, title = {Rivers}, publisher = {Delta}, year = {2019}}\n>\n</data>\n';
    const page = (doc) => { const file = buildEnscribePipeline().processSync(`${doc}\n\n${LIB}`); return { html: String(file), said: file.messages }; };
    const retired = (r) => r.said.filter((m) => m.ruleId === 'retired-spelling').map((m) => String(m.reason));
    const cites = (h) => [...h.matchAll(/<cite [^>]*>([^<]*)<\/cite>/g)].map((m) => m[1]);
    const bare = page('Words <cite lark2020, reed2019>.');
    const now = page('Words <cite @lark2020; @reed2019>.');
    assert.deepEqual(cites(bare.html), cites(now.html), 'the citation is the one the keys with @ give');
    assert.deepEqual(retired(bare), ['`<cite lark2020, reed2019>` is an old spelling, read as `<cite @lark2020; @reed2019>`; write `<cite @lark2020; @reed2019>`, since Enscribe 0.7.0 will not read it.'], 'said once for the tag');
    assert.deepEqual(retired(now), [], 'the keys with @ say nothing');
    const setting = page('Words <cite @lark2020 page=42>.');
    const words = page('Words <cite @lark2020, p. 42>.');
    assert.deepEqual(cites(setting.html), cites(words.html), 'the locator is the one the words give');
    assert.deepEqual(retired(setting), ['`page=42` on `<cite>` is an old spelling, read as `<cite @lark2020, p. 42>`; write `<cite @lark2020, p. 42>`, since Enscribe 0.7.0 will not read it.']);
    assert.deepEqual(retired(words), [], 'the locator in the words says nothing');
    assert.deepEqual(retired(page('Words <cite @lark2020 chapter=3>.')), ['`chapter=3` on `<cite>` is an old spelling, read as `<cite @lark2020, chap. 3>`; write `<cite @lark2020, chap. 3>`, since Enscribe 0.7.0 will not read it.']);
    const prefix = page('Words <cite @lark2020 prefix="see">.');
    assert.deepEqual(retired(prefix), [], 'a prefix= is no locator: nothing is said');
    console.log('PASS: retired spellings — a citation\'s keys with no @, and its locator as a setting, are read as before and each said once');
  }

  // What the field does not reach: today's spellings say nothing, and a setting of the same name on another tag, whose
  // entry retires nothing of that name, is not rewritten (the field is each entry's own).
  {
    const today = gate('A claim<note position=foot | A footnote.>. See <xref @sec:a>.', 'note');
    assert.deepEqual([today.retired, today.twice], [[], []], 'the spellings of today: nothing is said');
    const other = gate('<fig src=cup.png placement=foot | A cup.>\n', 'fig');
    assert.equal(other.node.kwargs.placement, 'foot', 'a `placement` on a figure is not a note\'s: it is left as written');
    assert.deepEqual(other.retired, [], 'and no retired spelling is said for it');
    const value = gate('<bibliography type=foo />\n', 'bibliography');
    assert.deepEqual([value.node.kwargs, value.retired], [{ type: 'foo' }, []], 'a value the field does not list is left as written');
    console.log('PASS: retired spellings — today\'s spellings, and another entry\'s setting of the same name, are left alone');
  }

  // The whole run: the page is the one today's spelling gives, the run says it once, and a document written in HTML is
  // read by the same step.
  {
    const page = (doc) => { const file = buildEnscribePipeline().processSync(doc); return { html: String(file), said: file.messages }; };
    const old = page('A claim<note placement=foot | A footnote.>.\n');
    const now = page('A claim<note position=foot | A footnote.>.\n');
    assert.equal(old.html, now.html, 'the page is the one the spelling of today gives');
    assert.equal(old.said.filter((m) => m.ruleId === 'retired-spelling').length, 1, 'the run says it once');
    assert.doesNotMatch(old.html, /old spelling/, 'the page shows no warning');
    const fromHtml = (attr) => {
      const text = `<emd-article>\n<p>A claim<emd-note ${attr}>A footnote.</emd-note>.</p>\n</emd-article>\n`;
      const file = new VFile({ path: 'note.html', value: text });
      const { tree } = readHtmlDocument(text, { file });
      const proc = buildRenderingPipeline({});
      return { html: String(proc.stringify(proc.runSync(tree, file), file)), said: file.messages };
    };
    const [oldHtml, nowHtml] = [fromHtml('placement="foot"'), fromHtml('position="foot"')];
    assert.equal(oldHtml.html, nowHtml.html, 'a note written in HTML with `placement` is the page `position` gives');
    assert.match(nowHtml.html, /<note-list class="footnotes">/, 'a footnote');
    assert.equal(oldHtml.said.filter((m) => m.ruleId === 'retired-spelling').length, 1, 'and the run says it, once');
    console.log('PASS: retired spellings — the page is today\'s, the run says it once, and a document written in HTML is read alike');
  }
}

if (import.meta.url === `file://${process.argv[1]}`) run();
