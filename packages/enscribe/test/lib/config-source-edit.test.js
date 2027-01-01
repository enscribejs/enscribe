// #430 — the document tier's <config> source rewrite (editConfigKwarg). Span-bounded + parse-guided:
// it edits only the located <config> node's source span, never prose and never a <config> shown inside a
// code example. These pin set / replace / remove / insert and the code-fence-immunity that makes it safe.

import assert from 'node:assert/strict';
import { buildEnscribePipeline } from '../../src/interpreter/index.js';
import { editConfigKwarg } from '../../src/interpreter/lib/config-source-edit.js';

const proc = buildEnscribePipeline({});

export function run() {
  {
    // A slash form with a space or a tab before its `>` is a <config> too (#482): a setting goes in before its closer,
    // and the closer stands as the author wrote it (#1099).
    for (const close of [' / >', ' /\t>']) {
      const out = editConfigKwarg(proc, `<meta type=article>\n<title|T>\n</meta>\n\n<config theme=tufte${close}\n\n# H\n`, 'theme-variant', 'dark');
      assert.ok(out.includes(`<config theme=tufte theme-variant=dark${close}`), `${JSON.stringify(close)}: ${JSON.stringify(out)}`);
      assert.equal(out.match(/<config/g).length, 1, 'into that <config>, not a second one');
    }
    console.log('PASS: config-source-edit — a setting goes in before a "/ >" closer, as before "/>"');
  }
  // A file holds one <config> (master-document.md, §<config>): a second is shown as typed, words and not a tag, so the
  // gear writes into the first and leaves the typed one as the author wrote it; Default takes the setting out of the first.
  {
    const two = '<meta type=article>\n<title|T>\n</meta>\n\n<config theme=tufte />\n\n<config theme=modern />\n\n# H\n';
    assert.equal(editConfigKwarg(proc, two, 'theme', 'compact'), two.replace('theme=tufte', 'theme=compact'), 'into the first, the one <config>');
    const badFirst = '<meta type=article>\n<title|T>\n</meta>\n\n<config theme=sepia />\n\n<config theme=modern />\n\n# H\n';
    assert.equal(editConfigKwarg(proc, badFirst, 'theme', 'compact'), badFirst.replace('theme=sepia', 'theme=compact'),
      'a value that is no setting: the gear writes into the one <config>, over it');
    const none = editConfigKwarg(proc, two, 'theme', null);
    assert.equal(none, two.replace('<config theme=tufte />', '<config />'), `Default takes it out of the one <config>: ${JSON.stringify(none)}`);
    const signs = '<meta type=article>\n<title|T>\n</meta>\n\n<config +toc />\n\n<config -toc />\n\n# H\n';
    assert.equal(editConfigKwarg(proc, signs, 'toc', 'false'), signs.replace('<config +toc />', '<config -toc />'), 'a switch, with its sign, into the first');
    console.log('PASS: config-source-edit — a second <config> is shown as typed: the gear writes the one <config>, and leaves the typed one');
  }
  // set a kwarg the config does not yet carry → inserted INTO the existing <config> (not a new one).
  {
    const src = '<meta type=article>\n<title|T>\n</meta>\n\n<config xref-prefix-eqn="Eq." />\n\n# H\n';
    const out = editConfigKwarg(proc, src, 'theme-variant', 'dark');
    assert.ok(out.includes('<config xref-prefix-eqn="Eq." theme-variant=dark />'), 'inserts into the existing config');
    assert.equal(out.match(/<config/g).length, 1, 'does not add a second <config>');
  }
  // replace an existing value; the rest of the span is untouched.
  {
    const src = '<config theme=modern theme-variant="dark" />\n\n# H\n';
    assert.ok(editConfigKwarg(proc, src, 'theme', 'tufte').startsWith('<config theme=tufte theme-variant="dark" />'),
      'replaces theme in place, keeps the other kwarg');
  }
  // remove a kwarg (the "default" theme → no theme kwarg).
  {
    const src = '<config theme=modern theme-variant="dark" />\n\n# H\n';
    const out = editConfigKwarg(proc, src, 'theme', null);
    assert.ok(!/\btheme=/.test(out) && /theme-variant="dark"/.test(out), 'removes only the named kwarg');
  }
  // no <config> + a <meta> → a fresh <config> after </meta>.
  {
    const out = editConfigKwarg(proc, '<meta type=article>\n<title|T>\n</meta>\n\n# H\n', 'theme', 'tufte');
    assert.ok(out.includes('</meta>\n\n<config theme=tufte />'), 'inserts a fresh config after the meta region');
  }
  // no <config>, no <meta> → a fresh <config> at the top.
  {
    const out = editConfigKwarg(proc, '# H\n\nBody\n', 'theme-variant', 'light');
    assert.ok(out.startsWith('<config theme-variant=light />\n\n# H'), 'inserts a fresh config at the top');
  }
  // a <config> inside a ``` fence is NOT a parsed node → left untouched; the REAL config is edited.
  {
    const src = '# H\n\n```\n<config theme=modern />\n```\n\n<config toc=true />\n';
    const out = editConfigKwarg(proc, src, 'theme', 'tufte');
    assert.ok(out.includes('```\n<config theme=modern />\n```'), 'the fenced example config is untouched');
    assert.ok(out.includes('<config toc=true theme=tufte />'), 'the real config is edited');
  }
  // removing a kwarg no config carries → a no-op (returns the source unchanged).
  {
    const src = '<config toc=true />\n\n# H\n';
    assert.equal(editConfigKwarg(proc, src, 'theme', null), src, 'removing an absent kwarg is a no-op');
  }
  // #977: a flag is written with its sign or with `=`, the sign wins over `key=value`, and a bare name sets nothing, so
  // the rewrite replaces the setting in whichever forms the span holds, writes the flag with its sign, and leaves a
  // setting whose name begins with the key alone.
  {
    const set = (cfg, key, value) => editConfigKwarg(proc, `<config ${cfg} />\n\n# H\n`, key, value).split('\n')[0];
    assert.equal(set('+toc', 'toc', 'false'), '<config -toc />', 'a signed flag is replaced, by its sign');
    assert.equal(set('+toc', 'toc', null), '<config />', 'a signed flag is removed (Default)');
    assert.equal(set('toc toc-depth=2', 'toc', null), '<config toc-depth=2 />', 'a bare flag is removed, toc-depth kept');
    assert.equal(set('-toc toc=true toc-depth=2', 'toc', 'true'), '<config +toc toc-depth=2 />', 'every form of it goes, one is written');
    assert.equal(set('toc-depth=2', 'toc', 'true'), '<config toc-depth=2 +toc />', 'a name that begins with the key is not the key');
    assert.equal(set('toc', 'toc', 'true'), '<config +toc />', 'a bare name, which set nothing, becomes the flag');
  }
  console.log('PASS: #430 config-source-edit — editConfigKwarg set/replace/remove/insert, code-fence-immune');
  // #1099: the rewrite takes each place from the parse, so a value ends where the grammar ends it, and writes the value
  // as the writer writes one.
  {
    const first = (src, key, value) => editConfigKwarg(proc, src, key, value).split('\n\n')[0];
    const path = '<config citation-style=styles/ieee.csl />\n\n# H\n';
    assert.equal(first(path, 'citation-style', 'vancouver'), '<config citation-style=vancouver />', 'a value that holds a slash is replaced whole');
    assert.equal(first(path, 'citation-style', null), '<config />', 'and removed whole');
    assert.equal(first(path, 'theme', 'tufte'), '<config citation-style=styles/ieee.csl theme=tufte />', 'and kept whole beside a new setting');
    assert.equal(first('<config +toc />\n\n# H\n', 'xref-prefix-eqn', 'Eq. no.'), '<config +toc xref-prefix-eqn="Eq. no." />',
      'a value the grammar would not read back bare is quoted');
    assert.equal(first('<config>\n</config>\n\n# H\n', 'theme', 'tufte'), '<config theme=tufte >\n</config>',
      'a <config> written with opening and closing tags gets the setting in its opening tag');
    // Where two pieces meet that did not meet before, a space sets them apart unless one has white space there: a
    // value written against a `/` would take it in, and the author's own spacing stays.
    assert.equal(first('<config +toc/>\n\n# H\n', 'toc', 'false'), '<config -toc />', 'a flag is not written against the closer');
    assert.equal(first('<config theme="tufte"/>\n\n# H\n', 'theme-variant', 'dark'), '<config theme="tufte" theme-variant=dark />', 'nor is a new setting');
    assert.equal(first('<config theme=a +toc/>\n\n# H\n', 'toc', null), '<config theme=a />', 'nor the setting before a removed one');
    assert.equal(first('<config theme=a +toc.wide />\n\n# H\n', 'toc', 'false'), '<config theme=a -toc .wide />', 'nor against the next argument');
    assert.equal(first('<config\n  theme=a\n  toc\n/>\n\n# H\n', 'toc', 'false'), '<config\n  theme=a\n  -toc\n/>', 'the author\'s own lines stay');
    // A <config> in a quotation is not read: it stands at the top of a file (shorthand-syntax.md, "What each place
    // reads"). So the edit writes one at the top, and the quotation keeps what was written in it.
    assert.equal(editConfigKwarg(proc, '> <config theme=a\n> />\n\n# H\n', 'theme', 'b'), '<config theme=b />\n\n> <config theme=a\n> />\n\n# H\n',
      'a quoted <config> is not read: the edit writes one at the top and leaves the quotation as written');
  }
  {
    const out = editConfigKwarg(proc, '<meta type=article>\n<title | T>\n</meta>\n\n# H\n', 'theme', 'tufte');
    assert.equal(out, '<meta type=article>\n<title | T>\n</meta>\n\n<config theme=tufte />\n\n# H\n', 'a fresh <config> goes after a <meta> written as one tag');
    const fenced = '# H\n\n```\n</meta>\n```\n';
    assert.equal(editConfigKwarg(proc, fenced, 'theme', 'tufte'), `<config theme=tufte />\n\n${fenced}`,
      'a </meta> shown in a code block is no <meta>: the fresh <config> goes at the top');
    const open = '<meta type=article>\n<title | T>\n\n# H\n';
    assert.equal(editConfigKwarg(proc, open, 'theme', 'tufte'), `<config theme=tufte />\n\n${open}`,
      'a <meta> the parse could not close is no <meta>: the fresh <config> goes at the top');
  }
  console.log('PASS: config-source-edit — every place from the parse (#1099): a value ends where the grammar ends it, is written as the writer writes one, pieces that newly meet are set apart, and a fresh <config> follows the parsed <meta>');
}

import { pathToFileURL } from 'node:url';
if (import.meta.url === pathToFileURL(process.argv[1]).href) run();
