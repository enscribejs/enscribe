// A setting a tag does not know gets a run warning on every tag, as on <config> (reply 40-117; principles.md, "A bad
// setting is warned about only"): one warning at the tag, in the words <config> uses, naming the settings the tag
// takes. The setting stays where it is, and the page shows no warning.

import assert from 'node:assert/strict';
import { buildEnscribePipeline, liftToCanonicalMdast } from '../../src/interpreter/index.js';

const HEAD = '<meta>\n<title | T>\n</meta>\n\n';
const render = (body) => {
  const file = buildEnscribePipeline({}).processSync(HEAD + body);
  return { html: String(file), said: file.messages };
};
const unknownOn = (r, tagname) => r.said.filter((m) => m.source === 'normalize-to-canonical' && m.ruleId === `unknown-${tagname}-kwarg`);

export function run() {
  // A figure, a note, a cross-reference, a table and a heading, each with a setting it does not know.
  {
    const r = render('<fig #fig:a src=cup.png zzz=1 | A cup.>\n\nWords.<note where=foot | A note.>\n\n<xref zzz=1 @fig:a>\n\n<table zzz=1 csv>\na,b\n1,2\n</table>\n\n<# zzz=1 | A heading #>\n');
    for (const [tagname, key] of [['fig', 'zzz'], ['note', 'where'], ['xref', 'zzz'], ['table', 'zzz'], ['section', 'zzz']]) {
      const said = unknownOn(r, tagname);
      assert.equal(said.length, 1, `<${tagname}>: said once (got ${JSON.stringify(r.said.map((m) => String(m.reason)))})`);
      assert.match(String(said[0].reason), new RegExp(`^<${tagname}> received unknown kwarg '${key}'\\. Accepted <${tagname}> kwargs: .+\\.$`));
    }
    assert.match(String(unknownOn(r, 'fig')[0].reason), /Accepted <fig> kwargs: .*\bsrc\b.*\bwidth\b.*\bnumbered\b/, 'it names the settings and switches the tag takes');
    assert.equal(unknownOn(r, 'fig')[0].line, 5, 'at the tag\'s line');
    assert.ok(!/received unknown kwarg/.test(r.html.replace(/<script[\s\S]*?<\/script>/g, '')), 'the page shows no warning');
    console.log('PASS: unknown setting — a figure, a note, a cross-reference, a table and a heading each say a setting they do not know, once');
  }

  // A switch the tag does not know is said the same way; known settings, switches and a word's named spelling are not.
  {
    const r = render('<fig #fig:b src=cup.png width=50% +numbered +zzz | A cup.>\n\n<table format=csv +headers>\na,b\n1,2\n</table>\n\n<list type=ordered>\n<li> One\n</list>\n');
    const said = unknownOn(r, 'fig');
    assert.equal(said.length, 1, 'one warning, for the switch it does not know');
    assert.match(String(said[0].reason), /^<fig> received unknown kwarg 'zzz'\./);
    assert.equal(r.said.filter((m) => /received unknown kwarg/.test(String(m.reason))).length, 1, 'nothing else is said');
    console.log('PASS: unknown setting — a switch it does not know is said; known settings, switches and named words are not');
  }

  // <config> says it in the same words, as before.
  {
    const r = render('<config zzz=1 />\n\nWords.\n');
    const said = unknownOn(r, 'config');
    assert.equal(said.length, 1);
    assert.match(String(said[0].reason), /^<config> received unknown kwarg 'zzz'\. Accepted <config> kwargs: .+, or any starting with xref-prefix-\.$/);
    console.log('PASS: unknown setting — <config> says it in the same words');
  }

  // A setting the tag takes and no step reads yet (its entry's `status: reserved`; reply 39-121) is said in one wording,
  // on every tag and on <config>, and stays where it is; a setting that is built is not said.
  {
    const notBuilt = (r) => r.said.filter((m) => m.source === 'normalize-to-canonical' && m.ruleId === 'not-built-yet').map((m) => String(m.reason));
    const r = render('<config display-style=boxed bibliography-position=end />\n\n<# numbering-style=roman | Ferns #>\n\n<fig #fig:c src=frond.png width=50% | A frond.>\n\nSee <xref +title @fig:c>.\n\n<table #tab:a type=results csv>\na,b\n1,2\n</table>\n\n<bibliography sort=year />\n');
    assert.deepEqual(notBuilt(r).sort(), [
      '`<bibliography sort=year>`: `sort` is accepted, and not built yet: it changes nothing.',
      '`<config bibliography-position=end>`: `bibliography-position` is accepted, and not built yet: it changes nothing.',
      '`<config display-style=boxed>`: `display-style` is accepted, and not built yet: it changes nothing.',
      '`<section numbering-style=roman>`: `numbering-style` is accepted, and not built yet: it changes nothing.',
      '`<table type=results>`: `type` is accepted, and not built yet: it changes nothing.',
      '`<xref +title>`: `title` is accepted, and not built yet: it changes nothing.',
    ], `each setting not built yet is said once, and the built ones (src, width) are not: ${JSON.stringify(r.said.map((m) => String(m.reason)))}`);
    assert.equal(r.said.filter((m) => /received unknown kwarg/.test(String(m.reason))).length, 0, 'none is said as unknown');
    const tags = [];
    const walk = (nodes) => { for (const node of nodes ?? []) { if (node.type === 'enscribeTag') tags.push(node); walk(node.children); } };
    walk(liftToCanonicalMdast(HEAD + '<# numbering-style=roman | Ferns #>\n\n<table #tab:a type=results csv>\na,b\n1,2\n</table>\n').children);
    assert.deepEqual(tags.filter((t) => t.tagname === 'section' || t.tagname === 'table').map((t) => [t.tagname, t.kwargs]),
      [['section', { 'numbering-style': 'roman' }], ['table', { type: 'results' }]], 'each setting stays where it is, so lift writes it back');
    assert.ok(!/not built yet/.test(r.html.replace(/<script[\s\S]*?<\/script>/g, '')), 'the page shows no warning');
    console.log('PASS: unknown setting — a setting not built yet is said in one wording on every tag and on <config>, and stays');
  }
}
