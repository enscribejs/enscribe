import assert from 'node:assert/strict';
import { CONFIG_KWARGS } from '../../src/interpreter/lib/apparatus-allowlists.js';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { enscribeConfigDiscovery } from '../../src/interpreter/plugins/config-discovery.js';
import * as numberingModule from '../../src/interpreter/plugins/numbering.js';
import { buildEnscribePipeline } from '../../src/interpreter/index.js';
import { ENSCRIBE_CONFIG, ENSCRIBE_DOC_TYPE, ENSCRIBE_SITE_SETTINGS, ENSCRIBE_RUN_SETTINGS } from '../../src/core/file-data-keys.js';
import { settingAt, readRunSettings } from '../../src/interpreter/lib/config-helpers.js';

export function run() {
  // --- no config nodes → empty registry ---
  {
    const tree = { type: 'root', children: [] };
    const file = { data: {} };
    enscribeConfigDiscovery()(tree, file);
    assert.ok(file.data.enscribeConfig instanceof Map, 'registry should be a Map');
    assert.equal(file.data.enscribeConfig.size, 0);
    console.log('PASS: config-discovery with no nodes → empty registry');
  }

  // --- config node → known settings extracted ---
  // Uses kwargs that are actually consumed by downstream plugins
  // (citation-style, number-equations, xref-prefix-*) so the
  // AUD-13 validation pass (post-2026-05-25) accepts them.
  {
    const tree = {
      type: 'root',
      children: [
        {
          type: 'enscribeTag',
          tagname: 'config',
          kwargs: { 'citation-style': 'apa', 'xref-prefix-eqn': 'Eq.' },
          content: null,
        },
      ],
    };
    const file = { data: {} };
    enscribeConfigDiscovery()(tree, file);
    assert.equal(file.data.enscribeConfig.get('citation-style'), 'apa');
    assert.equal(file.data.enscribeConfig.get('xref-prefix-eqn'), 'Eq.');
    console.log('PASS: config-discovery extracts known kwargs from config node');
  }

  // --- a setting written twice: the first stands (master-document.md, §<config>; Ariel, 31 December 2026) ---
  {
    const tree = {
      type: 'root',
      children: [
        { type: 'enscribeTag', tagname: 'config', kwargs: { 'citation-style': 'chicago' }, content: null },
        { type: 'enscribeTag', tagname: 'config', kwargs: { 'citation-style': 'apa' }, content: null },
      ],
    };
    const said = [];
    const file = { data: {}, message: (words, node, origin) => said.push(origin) };
    enscribeConfigDiscovery()(tree, file);
    assert.equal(file.data.enscribeConfig.get('citation-style'), 'chicago', 'the first setting stands');
    assert.deepEqual(said, ['config:set-twice'], 'the later one is said');
    console.log('PASS: config-discovery a setting written twice: the first stands, the later is said');
  }

  // --- a page of a website: the website's main file's settings are the outer level; its own four are said on the page
  //     (master-document.md, "A website's settings reach its pages") ---
  {
    const tree = {
      type: 'root',
      children: [
        { type: 'enscribeTag', tagname: 'config', kwargs: { repo: 'https://example.org/mine', 'theme-variant': 'dark', 'toc-title': 'Here' },
          booleans: { sidebar: true, editable: false, 'number-sections': false }, content: null },
      ],
    };
    const site = new Map([['number-sections', true], ['toc-title', 'Site'], ['citation-style', 'chicago'], ['theme-variant', 'light']]);
    const said = [];
    const file = { data: { [ENSCRIBE_SITE_SETTINGS]: site }, message: (words, node, origin) => said.push([origin, words]) };
    enscribeConfigDiscovery()(tree, file);
    const page = file.data[ENSCRIBE_CONFIG];
    assert.deepEqual([...page.keys()].sort(), ['number-sections', 'toc-title'], 'the page keeps its own settings, but the website\'s four');
    assert.deepEqual(said.map(([origin]) => origin), ['config:website-setting', 'config:website-setting', 'config:website-setting', 'config:website-setting'],
      'each of the four is said');
    assert.deepEqual(said.map(([, words]) => words.match(/^`([^`]+)`/)[1]).sort(), ['editable', 'repo', 'sidebar', 'theme-variant']);
    assert.equal(settingAt(file, 'number-sections'), false, 'a page\'s own setting wins over the website\'s');
    assert.equal(settingAt(file, 'toc-title'), 'Here');
    assert.equal(settingAt(file, 'citation-style'), 'chicago', 'a setting the page does not set is the website\'s');
    assert.equal(settingAt(file, 'theme-variant'), 'light', 'light or dark is the website\'s');
    assert.equal(settingAt(file, 'quiet'), undefined, 'a setting neither sets is unset');
    // Off a website, the same <config> holds whole: a document's own light or dark, sidebar and the rest are its own.
    const alone = { data: {}, message: () => assert.fail('nothing is said off a website') };
    enscribeConfigDiscovery()(tree, alone);
    assert.equal(settingAt(alone, 'theme-variant'), 'dark');
    console.log('PASS: config-discovery a page of a website: the website\'s settings under its own, its own four said');
  }

  // --- the run's settings (master-document.md, "The command line's settings"): the command line's or a program's, read
  //     by the check a <config> is read by, and asked first ---
  {
    const said = [];
    const run = readRunSettings({ 'number-sections': 'true', theme: 'neon', flooble: '3', 'toc-depth': '2' }, (w) => said.push(w));
    assert.deepEqual([...run], [['number-sections', true], ['toc-depth', '2']], 'a switch\'s word is read as the switch; a wrong value and an unknown name set nothing');
    assert.equal(said.length, 2, `each is said: ${said.join(' | ')}`);
    assert.ok(said.some((w) => /`theme` takes .*not `neon`/.test(w)) && said.some((w) => /`flooble` is not a setting/.test(w)));
    const file = { data: { [ENSCRIBE_RUN_SETTINGS]: run, [ENSCRIBE_CONFIG]: new Map([['number-sections', false], ['toc-depth', '4']]), [ENSCRIBE_SITE_SETTINGS]: new Map([['toc-depth', '5'], ['theme', 'tufte']]) } };
    assert.equal(settingAt(file, 'number-sections'), true, 'the run\'s wins over the page\'s own');
    assert.equal(settingAt(file, 'toc-depth'), '2', 'and over the website\'s');
    assert.equal(settingAt(file, 'theme'), 'tufte', 'a setting the run does not give is the page\'s, else the website\'s');
    const html = String(buildEnscribePipeline({ settings: { 'number-sections': true } }).processSync('<config -number-sections />\n\n<# A part #>\n\nWords.\n'));
    assert.ok(html.includes('<section-number>1</section-number>'), 'a program\'s settings reach the run, over the document\'s');
    console.log('PASS: config-discovery the run\'s settings: read as a <config> is, and asked first');
  }

  // Note (2026-05-25, apparatus-tag reconciliation): kwarg validation and
  // unknown-kwarg / misuse-feedback warnings have moved to the
  // normalize-to-canonical gate (plugins/normalize-to-canonical.js's
  // liftConfigKwargs). The gate runs before this plugin, so by the time
  // config-discovery sees a <config> node, its kwargs are already validated
  // and unknown kwargs are already dropped. The validation tests live with
  // the gate (plugins/normalize-to-canonical.test.js); this file no longer
  // duplicates them.

  // --- PG-9: deeply-nested <config> is read by the recursive walk ---
  {
    const tree = {
      type: 'root',
      children: [
        {
          type: 'enscribeTag',
          tagname: 'section',
          content: [
            {
              type: 'enscribeTag',
              tagname: 'config',
              kwargs: { 'xref-prefix-fig': 'Fig.' },
              content: null,
            },
          ],
        },
      ],
    };
    const file = { data: {} };
    enscribeConfigDiscovery()(tree, file);
    assert.equal(file.data.enscribeConfig.get('xref-prefix-fig'), 'Fig.',
      'nested <config> inside <section>.content is now discovered (PG-9 fix)');
    console.log('PASS: config-discovery recursively finds nested <config> blocks (PG-9)');
  }

  // --- tree is not mutated ---
  {
    const original = [{ type: 'paragraph', children: [] }];
    const tree = { type: 'root', children: original };
    enscribeConfigDiscovery()(tree, { data: {} });
    assert.strictEqual(tree.children, original, 'tree.children reference unchanged');
    console.log('PASS: config-discovery does not mutate the tree');
  }

  // --- non-config tags are ignored ---
  {
    const tree = {
      type: 'root',
      children: [
        { type: 'enscribeTag', tagname: 'meta', kwargs: { type: 'article' }, content: null },
        { type: 'enscribeTag', tagname: 'section', kwargs: {}, content: null },
      ],
    };
    const file = { data: {} };
    enscribeConfigDiscovery()(tree, file);
    assert.equal(file.data.enscribeConfig.size, 0);
    console.log('PASS: config-discovery ignores non-config tags');
  }

  // ── #401: value validation — a recognized key with an unusable value is a WARNED default ──
  {
    // A <config> as the gate leaves it: its valued settings in `kwargs`, its flags in `booleans`, `true` or `false`.
    const mk = (kwargs, booleans = {}) => ({
      type: 'root',
      children: [{ type: 'enscribeTag', tagname: 'config', kwargs, booleans, content: null }],
    });
    const runOn = (kwargs, booleans) => {
      const messages = [];
      const file = { data: {}, message: (reason, _node, origin) => messages.push({ reason, origin }) };
      enscribeConfigDiscovery()(mk(kwargs, booleans), file);
      return { messages, config: file.data.enscribeConfig };
    };

    // The misty middle: before #401 these silently became defaults; now each warns
    // (key, offending value, accepted set), and (#529) the value does not land in the map,
    // so every reader applies its default, as the warning says.
    const bad = runOn({ 'strict-mode': 'tue', 'toc-depth': 'three', 'number-sections': 'yes' });
    assert.equal(bad.messages.length, 3, 'one warning per bad value');
    assert.ok(bad.messages.every((m) => m.origin === 'config:invalid-value'), 'seam kind is config:invalid-value');
    const text = bad.messages.map((m) => m.reason).join('\n');
    assert.ok(text.includes('strict-mode="tue"') && text.includes('off, sigil, canonical'), 'names key, value, accepted enum');
    assert.ok(text.includes('toc-depth="three"') && text.includes('integer'), 'int spec named');
    assert.ok(text.includes('number-sections="yes"') && text.includes('true or false'), 'boolean spec named');
    assert.deepEqual(['strict-mode', 'toc-depth', 'number-sections'].filter((k) => bad.config.has(k)), [],
      'a warned value does not land in the map: it is no setting (#529)');

    // #529, for every yes/no setting (driven by CONFIG_KWARGS): a wrong word warns once and is no setting: it sets
    // nothing and unsets nothing, so an earlier setting of the key stands (master-document.md, §<config>).
    for (const [key, e] of CONFIG_KWARGS) {
      if (e.type !== 'boolean') continue;
      const wrong = runOn({ [key]: 'yes' });
      assert.equal(wrong.messages.length, 1, `${key}=yes warns once`);
      assert.equal(wrong.config.has(key), false, `${key}=yes is no setting`);
      const messages = [];
      const file = { data: {}, message: (reason) => messages.push(reason) };
      enscribeConfigDiscovery()({ type: 'root', children: [
        { type: 'enscribeTag', tagname: 'config', kwargs: {}, booleans: { [key]: false }, content: null },
        { type: 'enscribeTag', tagname: 'config', kwargs: { [key]: 'yes' }, content: null },
      ] }, file);
      assert.equal(file.data.enscribeConfig.get(key), false, `${key}=false, then ${key}=yes: the later, warned word unsets nothing`);
    }
    console.log('PASS: config-discovery (#529) — a warned value is no setting, for every yes/no setting and the valued ones');

    // Good values, free-valued keys, either-form specs, and wildcards warn nothing.
    const good = runOn({
      'strict-mode': 'sigil', 'toc-depth': '2',
      'citation-style': 'apa', 'toc-title': 'Table of Contents',
      'toc-expand': 'all', 'note-position': 'margin', 'xref-prefix-eqn': 'Eq.',
      'theme-variant': 'dark', // #398: the document-tier variant default
    }, { 'number-sections': true });
    assert.equal(good.messages.length, 0, 'acceptable values warn nothing');
    console.log('PASS: config-discovery (#401) — bad values warn with key/value/accepted; good values silent');

    // ── #836: the numbering keys take true or false; `labeled` is retired (driven by CONFIG_KEY) ──
    // `labeled` (#499), with its spelling `labelled`, is accepted and says nothing, and it is no
    // setting: it does not enter the map, so every reader, the docs page and the gear see none. A
    // near miss warns with the accepted values, which no longer name the word.
    const numberingKeys = Object.values(numberingModule.CONFIG_KEY ?? {});
    assert.ok(numberingKeys.length > 0, 'numbering.js exports CONFIG_KEY (the keys of the numbering ladder)');
    for (const key of numberingKeys) {
      assert.equal(CONFIG_KWARGS.get(key)?.type, 'boolean', `${key} stays a boolean key (the bare form keeps meaning true)`);
      for (const word of ['labeled', 'labelled']) {
        const retired = runOn({ [key]: word });
        assert.deepEqual(retired.messages, [], `${key}=${word}: accepted, no diagnostic`);
        assert.equal(retired.config.has(key), false, `${key}=${word} is no setting: it does not enter the map`);
      }
      const on = runOn({}, { [key]: true });
      const off = runOn({}, { [key]: false });
      assert.deepEqual([...on.messages, ...off.messages], [], `${key}: true and false are recognized`);
      // The setting is the flag itself, as the gate gave it (cause 6 of review 4: one form below the gate).
      assert.deepEqual([on.config.get(key), off.config.get(key)], [true, false], `${key}: the map holds true and false, not words`);
      const near = runOn({ [key]: 'label' });
      assert.deepEqual(near.messages.map((m) => m.reason), [
        `config: ${key}="label" is not a recognized value — expected true or false (or the flag with its sign); the default applies`,
      ], `${key}=label warns once; the accepted values do not name the retired word`);
    }
    // The retired word belongs to the numbering keys: on another boolean it is an unknown word, warned (#529: and no setting).
    const others = ['toc', 'show-source', 'number-sections'].filter((k) => !numberingKeys.includes(k));
    const other = runOn(Object.fromEntries(others.map((k) => [k, 'labeled'])));
    assert.deepEqual(other.messages.map((m) => m.reason), others.map((k) =>
      `config: ${k}="labeled" is not a recognized value — expected true or false (or the flag with its sign); the default applies`),
    'a boolean key outside the numbering ladder does not take `labeled`');
    assert.equal(other.config.has('toc'), false, 'toc=labeled is warned, and is no setting (#529), not retired');
    console.log(`PASS: config-discovery (#836) — on the ${numberingKeys.length} numbering keys \`labeled\` and \`labelled\` are accepted, silent, and no setting; other booleans warn`);
  }

  // ── #978: `default` is a theme <config theme> takes, as the theme option does ──────
  {
    const run1 = (src) => buildEnscribePipeline({}).processSync(src);
    const said = run1('<config theme=default />\n\nWords.\n').messages.map((m) => String(m.reason));
    assert.deepEqual(said.filter((m) => m.includes('theme')), [], '<config theme=default /> is no unknown theme');
    assert.equal(run1('<config theme=default />\n\nWords.\n').data[ENSCRIBE_CONFIG].get('theme'), 'default', 'and it is the setting: the theme is default');
    // `default` is a setting that holds: written first, it stands over a later theme (a setting written twice, the first
    // stands; master-document.md, §<config>; a file holds one <config>, so twice in one tag).
    assert.equal(String(run1('<config theme=default theme=tufte />\n\nWords.\n')), String(run1('Words.\n')),
      'a first theme=default stands: the default theme');
    assert.notEqual(String(run1('<config theme=tufte />\n\nWords.\n')), String(run1('Words.\n')), 'tufte alone does change the page');
    console.log('PASS: config-discovery (#978) — default is a theme <config theme> takes');
  }

  // ── #401 guard: the theme spec cannot drift from the shipped themes ──────────
  // The words <config theme> takes are `default`, which injects nothing and has no file, and the shipped themes,
  // read from KNOWN_THEMES (assets/theme-css.js, #978); this holds that list to the themes/ directory.
  {
    const themesDir = join(dirname(fileURLToPath(import.meta.url)), '../../src/interpreter/assets/themes');
    const shipped = readdirSync(themesDir).filter((f) => f.endsWith('.css')).map((f) => f.replace(/\.css$/, '')).sort();
    const spec = [...(CONFIG_KWARGS.get('theme')?.accepts?.enum ?? [])].sort();
    assert.deepEqual(spec, ['default', ...shipped].sort(), 'the theme value spec is default and the shipped themes/ directory');
    console.log('PASS: config-discovery (#401) — theme spec ⇄ shipped themes equality guard');
  }

  // --- a setting of another kind of document (Q8, 31 December; comment 19 of #958; reply 36-24, group B) ---
  // A book's setting in an article, a website's off a website: said where it stands, and not used. A book's in a website's
  // main file reaches the website's book pages, and a website's on a page of a website is said as the website's.
  {
    const config = (booleans) => ({ type: 'enscribeTag', tagname: 'config', kwargs: {}, booleans, content: null });
    const read = (type, booleans, onWebsite = false) => {
      const said = [];
      const file = { data: { ...(type ? { [ENSCRIBE_DOC_TYPE]: type } : {}), ...(onWebsite ? { [ENSCRIBE_SITE_SETTINGS]: {} } : {}) }, message: (m, _n, rule) => said.push({ m, rule }) };
      enscribeConfigDiscovery()({ type: 'root', children: [config(booleans)] }, file);
      return { said, settings: file.data[ENSCRIBE_CONFIG] };
    };
    const inArticle = read('article', { 'chapter-nav': true, sidebar: true });
    assert.deepEqual(inArticle.said.map((s) => s.rule), ['config:other-kind', 'config:other-kind'], 'both said in an article');
    assert.equal(inArticle.said[0].m, '`chapter-nav` is a setting of a book, and this document is an article: it is not used.');
    assert.equal(inArticle.said[1].m, '`sidebar` is a setting of a website, and this document is an article: it is not used.');
    assert.ok(!inArticle.settings.has('chapter-nav') && !inArticle.settings.has('sidebar'), 'and neither is used');
    const inBook = read('book', { 'chapter-nav': true });
    assert.deepEqual(inBook.said, [], 'a book\'s setting in a book says nothing');
    assert.equal(inBook.settings.get('chapter-nav'), true, 'and is used');
    assert.deepEqual(read('website', { 'chapter-nav': true, sidebar: true }).said, [], 'a website\'s main file may give both');
    assert.deepEqual(read('article', { sidebar: true }, true).said.map((s) => s.rule), ['config:website-setting'], 'a page of a website: said as the website\'s');
    assert.deepEqual(read(null, { 'chapter-nav': true }).said, [], 'where no step said the document\'s kind, nothing is said');
    console.log('PASS: config-discovery — a setting of another kind of document is said and not used (a book\'s in an article, a website\'s off a website)');
  }
}
