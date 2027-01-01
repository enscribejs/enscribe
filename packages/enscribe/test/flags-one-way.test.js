// An on/off setting is one thing, set by its sign (shorthand-syntax.md, "Boolean argument naming"; Ariel, 29 December
// 2026, replies 139–141 to session 29; #985, #490 F4, #977, #270).
//
// Covers:
//   - an on/off setting is `name=true` or `name=false`, and `+name` / `-name` its short spellings, on every tag,
//     `<config>` included
//   - a bare word that names one of the tag's on/off settings sets nothing, and one warning names the tag, its line and
//     the spelling to write; HTML's own tags too (`<details open>`)
//   - a bare word that is not an on/off setting is read as before (a positional value, `<table csv>`)
//   - a positional word's named spelling: `<table format=csv>` is `<table csv>`, `<list type=ordered>` is `<list ordered>`
//   - `<list +ordered>`: `ordered` is the list's kind, not an on/off setting, and is said
//   - a document written in HTML: an attribute present is on, `<emd-config toc>` (#985) and `<emd-author corresponding>`
//
// Every document below is written for this test.

import assert from 'node:assert/strict';
import { VFile } from 'vfile';
import { buildEnscribePipeline, readHtmlDocument, buildRenderingPipeline, liftToCanonicalMdast } from '../src/interpreter/index.js';

const run1 = (src) => {
  const file = buildEnscribePipeline({ embedResources: false }).processSync(src);
  return { html: String(file), said: file.messages.map((m) => ({ reason: String(m.reason), line: m.line ?? null })) };
};
const META = '<meta type=article>\n<title | T>\n</meta>\n\n';
const SECTIONS = '\n\n<section | A>\n\nx.\n\n<sub-section | B>\n\ny.\n';
const hasToc = (html) => /<nav class="enscribe-contents"/.test(html);
const bareWarning = (said, word) => said.filter((m) => m.reason.includes(`a bare \`${word}\` sets nothing`));

function readHtml(text) {
  const file = new VFile({ path: 'doc.html', value: text });
  const { tree } = readHtmlDocument(text, { file });
  const proc = buildRenderingPipeline({ embedResources: false });
  return { html: String(proc.stringify(proc.runSync(tree, file), file)), said: file.messages.map((m) => String(m.reason)) };
}

export async function run() {
  // ── On every tag, the sign and `=true` are the setting; a bare name sets nothing and is said ──
  {
    const signed = run1(`${META}<config +toc />${SECTIONS}`);
    const valued = run1(`${META}<config toc=true />${SECTIONS}`);
    assert.ok(hasToc(signed.html), '<config +toc /> turns the contents list on');
    assert.ok(hasToc(valued.html), '<config toc=true /> turns the contents list on');
    const bare = run1(`${META}<config toc />${SECTIONS}`);
    assert.ok(!hasToc(bare.html), 'a bare <config toc /> sets nothing: no contents list');
    const said = bareWarning(bare.said, 'toc');
    assert.equal(said.length, 1, `one warning says a bare toc sets nothing: ${bare.said.map((m) => m.reason).join(' | ')}`);
    assert.ok(said[0]?.reason.includes('+toc') && said[0]?.reason.includes('<config'), `it names the tag and the spelling to write: ${said[0]?.reason}`);
    assert.equal(said[0]?.line, 5, 'it names the line the tag stands on');
  }
  console.log('PASS: flags-one-way — <config +toc /> and toc=true are the setting; a bare toc sets nothing and is said, with the tag, its line and +toc');

  // ── HTML's own tags follow the same rule in the shorthand ──
  {
    const signed = run1('<details +open>\n<summary | More>\n\nBody.\n</details>\n');
    assert.match(signed.html, /<details[^>]* open/, '<details +open> is open');
    const bare = run1('<details open>\n<summary | More>\n\nBody.\n</details>\n');
    assert.doesNotMatch(bare.html, /<details[^>]* open/, 'a bare <details open> sets nothing');
    assert.equal(bareWarning(bare.said, 'open').length, 1, 'and one warning says to write +open');
    const numbered = run1(`${META}<config +number-sections />\n\n<section numbered | A>\n\nx.\n`);
    assert.equal(bareWarning(numbered.said, 'numbered').length, 1, 'a bare numbered on a section is said too');
  }
  console.log('PASS: flags-one-way — HTML\'s own <details open> and Enscribe\'s <section numbered> follow the one rule');

  // ── A bare word that is not an on/off setting is read as before ──
  {
    const table = run1('<table csv>\na,b\n1,2\n</table>\n');
    assert.match(table.html, /<td>1<\/td>/, '<table csv> is a CSV table');
    assert.equal(table.said.filter((m) => /sets nothing/.test(m.reason)).length, 0, 'and nothing is said about its word');
  }
  console.log('PASS: flags-one-way — a positional word (csv) is read as before, with no warning');

  // ── A positional word's named spelling, by one rule ──
  {
    const named = run1('<table format=csv>\na,b\n1,2\n</table>\n');
    assert.match(named.html, /<td>1<\/td>/, '<table format=csv> is <table csv>');
    const word = run1('<list ordered>\n<li> one\n<li> two\n</list>\n');
    const typed = run1('<list type=ordered>\n<li> one\n<li> two\n</list>\n');
    assert.match(word.html, /<ol\b/, '<list ordered> is an ordered list');
    assert.match(typed.html, /<ol\b/, '<list type=ordered> is an ordered list');
    const plus = run1('<list +ordered>\n<li> one\n<li> two\n</list>\n');
    assert.match(plus.html, /<ul\b/, '<list +ordered>: ordered is the list\'s kind, not an on/off setting');
    assert.ok(plus.said.some((m) => m.reason.includes('`ordered` is a value of `type`')), `and it is said: ${plus.said.map((m) => m.reason).join(' | ')}`);
    const reversed = run1('<list ordered +reversed>\n<li> one\n<li> two\n</list>\n');
    assert.match(reversed.html, /<ol[^>]* reversed/, 'reversed stays an on/off setting: +reversed');
  }
  console.log('PASS: flags-one-way — <table format=csv> is <table csv>, <list type=ordered> is <list ordered>; +ordered is said; +reversed stays');

  // ── #1143: a word with no list of values has its named spelling too; a word given twice, as itself and as its
  //    setting, keeps the first written, and the run says the other is not used ──
  {
    const languageOf = (html) => /<code class="language-([a-z]+)"/.exec(html)?.[1] ?? null;
    const twice = (r) => r.said.filter((m) => /twice/.test(m.reason)).map((m) => m.reason);
    const box = run1(`${META}<code-block language=python>\nx = 1\n</code-block>\n`);
    assert.equal(languageOf(box.html), 'python', `<code-block language=python> is <code-block python>: ${box.html.match(/<code\b[^>]*>/)?.[0]}`);
    assert.deepEqual(twice(box), [], 'and nothing is said');
    const inLine = run1(`${META}A line with <inline-code language=python | x = 1> in it.\n`);
    assert.equal(languageOf(inLine.html), 'python', '<inline-code language=python> is <inline-code python>');
    const wordFirst = run1(`${META}<code-block python language=r>\nx = 1\n</code-block>\n`);
    assert.equal(languageOf(wordFirst.html), 'python', 'the word, written first, stands');
    assert.deepEqual(twice(wordFirst), ['`<code-block>` gives `language=` twice; the first, `python`, stands, and `language=r` is not used.'],
      `and the setting is said: ${wordFirst.said.map((m) => m.reason).join(' | ')}`);
    const settingFirst = run1(`${META}<code-block language=r python>\nx = 1\n</code-block>\n`);
    assert.equal(languageOf(settingFirst.html), 'r', 'the setting, written first, stands');
    assert.deepEqual(twice(settingFirst), ['`<code-block>` gives `language=` twice; the first, `language=r`, stands, and `python` is not used.'],
      `and the word is said: ${settingFirst.said.map((m) => m.reason).join(' | ')}`);
    const same = run1(`${META}<code-block python language=python>\nx = 1\n</code-block>\n`);
    assert.deepEqual([languageOf(same.html), twice(same)], ['python', []], 'one language written twice the same way: nothing is said');
    const table = run1('<table csv format=tsv>\na,b\n1,2\n</table>\n');
    assert.match(table.html, /<td>1<\/td>/, 'a word with a list of values: the word, written first, stands');
    assert.deepEqual(twice(table), ['`<table>` gives `format=` twice; the first, `csv`, stands, and `format=tsv` is not used.'],
      `and the setting is said: ${table.said.map((m) => m.reason).join(' | ')}`);
    const html = readHtml('<emd-code-block language="python">x = 1</emd-code-block>');
    assert.equal(languageOf(html.html), 'python', 'a document written in HTML: the attribute is the word');
  }
  console.log('PASS: flags-one-way (#1143) — a code box\'s language= is its word; a word given twice keeps the first written, and the other is said');

  // ── The review of hand-over 1: a kind written as a flag in either spelling, a wrong value, a shorthand's own words ──
  {
    const reasons = (r) => r.said.map((m) => m.reason).join(' | ');
    const off = run1('<list -ordered>\n<li> one\n</list>\n');
    const offSaid = off.said.find((m) => m.reason.includes('`ordered` is a value of `type`'))?.reason ?? '';
    assert.ok(offSaid.includes('`<list>`') && !offSaid.includes('`<list ordered>`'), `<list -ordered>: the message says to write <list>, the default: ${reasons(off)}`);
    const valued = run1('<list ordered=true>\n<li> one\n</list>\n');
    assert.ok(valued.said.some((m) => m.reason.includes('`ordered` is a value of `type`')), `<list ordered=true> is said, as +ordered is: ${reasons(valued)}`);
    const xml = run1('<table format=xml>\na\n</table>\n');
    assert.ok(xml.said.some((m) => /"xml" is not an accepted table format/.test(m.reason)), `<table format=xml> is said, as <table xml> is: ${reasons(xml)}`);
    const letter = run1('<list type=a>\n<li> one\n</list>\n');
    assert.ok(letter.said.some((m) => m.reason.includes('not a kind of list') && m.reason.includes('marker=lower-alpha')),
      `<list type=a> names no kind, and the message names marker=lower-alpha: ${reasons(letter)}`);
    const word = run1('<list bogus>\n<li> one\n</list>\n');
    assert.ok(word.said.some((m) => m.reason.includes('not a kind of list')), `<list bogus> names no kind, and is said: ${reasons(word)}`);
    // A shorthand's words are its own: the named spelling of its host's word is not read through it.
    const csv = liftToCanonicalMdast('<csv format=tsv>\na,b\n</csv>\n').children.find((n) => n.type === 'enscribeTag');
    assert.deepEqual(csv?.positional, ['csv'], `<csv format=tsv> is no <table csv tsv>: ${JSON.stringify(csv?.positional)}`);
  }
  console.log('PASS: flags-one-way — -ordered and ordered=true are said with the right advice; a wrong value of a named spelling is said; a shorthand keeps its own words');

  // ── A shorthand's flags are those of the tag it becomes (reply 144 to session 29, way A) ──
  {
    const numbers = (html) => [...html.matchAll(/<section-number>([^<]*)<\/section-number>/g)].map((m) => m[1]);
    const article = `${META}<config +number-sections />\n\n<section | One>\n\nx.\n\n`;
    assert.deepEqual(numbers(run1(`${article}<appendix numbered=false | Extra>\n\ny.\n`).html), ['1'],
      '<appendix numbered=false> has no number, as <appendix -numbered> has none');
    const book = '<meta type=book>\n<title | B>\n</meta>\n\n<config +number-sections />\n\n';
    assert.deepEqual(numbers(run1(`${book}<chapter numbered=false | One>\n\nx.\n\n<chapter | Two>\n\ny.\n`).html), ['1'],
      'in a book, <chapter numbered=false> has no number, and the next chapter is 1');
    assert.equal(bareWarning(run1(`${book}<chapter listed | One>\n\nx.\n`).said, 'listed').length, 1, 'in a book, a bare listed on <chapter> is said, as on <book-part>');
    assert.equal(bareWarning(run1('<csv numbered>\na,b\n1,2\n</csv>\n').said, 'numbered').length, 1, 'a bare numbered on <csv> is said, as on <table>');
    const tagOf = (src, name) => {
      const find = (n) => { if (n?.type === 'enscribeTag' && n.tagname === name) return n; for (const c of n?.children ?? []) { const f = find(c); if (f) return f; } return null; };
      return find(liftToCanonicalMdast(src));
    };
    const mermaid = tagOf('<mermaid numbered=false>\ngraph TD\n</mermaid>\n', 'diagram');
    assert.deepEqual([mermaid?.booleans?.numbered, Object.hasOwn(mermaid?.kwargs ?? {}, 'numbered')], [false, false], '<mermaid numbered=false> is a diagram whose flag is off, kept with its flags');
    // A shorthand that does not expand in this kind of document is a tag Enscribe does not know: its flags as written.
    const kept = tagOf(`${META}<chapter numbered=false | One>\n\nx.\n`, 'chapter');
    assert.equal(kept?.kwargs?.numbered, 'false', '<chapter numbered=false> in an article stays as written');
    assert.equal(bareWarning(run1(`${META}<chapter listed | One>\n\nx.\n`).said, 'listed').length, 0, 'and a bare word on it is not said as a flag');
  }
  console.log('PASS: flags-one-way — a shorthand\'s flags are its host\'s: <appendix numbered=false>, <chapter numbered=false>, a bare word said; <chapter> in an article as written');

  // ── A document written in HTML: an attribute present is on (#985) ──
  {
    const doc = (body) => `<!DOCTYPE html>\n<html lang="en">\n<head><title>T</title></head>\n<body>\n<emd-article>\n${body}\n</emd-article>\n</body>\n</html>\n`;
    const sections = '<emd-section id="sec:a"><emd-title>A</emd-title>\n<p>x.</p>\n</emd-section>\n<emd-section id="sec:b"><emd-title>B</emd-title>\n<p>y.</p>\n</emd-section>';
    const toc = readHtml(doc(`<emd-config toc></emd-config>\n${sections}`));
    assert.ok(hasToc(toc.html), '#985: <emd-config toc> turns the contents list on');
    assert.equal(toc.said.filter((m) => /toc/.test(m) && /value|sets nothing/.test(m)).length, 0, `and nothing is said about it: ${toc.said.join(' | ')}`);
    const author = readHtml(doc('<emd-meta><emd-author corresponding><emd-name>Ada</emd-name></emd-author></emd-meta>\n<p>x.</p>'));
    assert.match(author.html, /<author[^>]* corresponding(?![=-])/, '<emd-author corresponding> is the corresponding author');
    // In a book written in HTML, a book part's kind reads its flags as the gate does in a book (reply 144 to session 29):
    // `<emd-glossary numbered>` is a glossary part whose flag is on, not a setting holding nothing.
    const bookHtml = '<!DOCTYPE html>\n<html lang="en">\n<head><title>T</title></head>\n<body>\n<emd-book>\n<emd-meta><emd-title>B</emd-title></emd-meta>\n'
      + '<emd-chapter id="ch:a"><emd-title>A</emd-title>\n<p>x.</p>\n</emd-chapter>\n<emd-glossary numbered><emd-title>G</emd-title>\n<p>y.</p>\n</emd-glossary>\n</emd-book>\n</body>\n</html>\n';
    const { tree: bookTree } = readHtmlDocument(bookHtml, { file: new VFile({ path: 'b.html', value: bookHtml }) });
    const findGlossary = (n) => { if (n?.type === 'enscribeTag' && n.tagname === 'glossary') return n; for (const c of [...(n?.children ?? []), ...(Array.isArray(n?.content) ? n.content : [])]) { const f = findGlossary(c); if (f) return f; } return null; };
    const glossary = findGlossary(bookTree);
    assert.deepEqual([glossary?.booleans?.numbered, Object.hasOwn(glossary?.kwargs ?? {}, 'numbered')], [true, false],
      `in a book written in HTML, <emd-glossary numbered> is the flag on: ${JSON.stringify({ booleans: glossary?.booleans, kwargs: glossary?.kwargs })}`);
  }
  console.log('PASS: flags-one-way — in a document written in HTML, <emd-config toc> and <emd-author corresponding> are on (#985)');
}
