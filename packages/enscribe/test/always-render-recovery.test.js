// Always-render recovery for unclosed long-form tags — regression for the invariant violation.
//
// Bug: a long-form opener with no matching close (`<code-block>` with no `</code-block>`, an unclosed
// `<meta>`, any `<tag>…` that never closes) made the finder consume everything after it to EOF as the
// tag's content, which from-markdown flagged as ONE error whose handler dropped the content — so the
// paragraph BEFORE rendered, a `<tag-error>` appeared, and EVERYTHING AFTER vanished. That violates the
// always-render invariant (malformed input flags inline AND the rest of the document still renders).
//
// Fix (plugins/recover-unclosed-tags.js): split each unclosed long-form error into the flagged opener
// marker + the swallowed content re-parsed as document flow (siblings). These tests pin: the tag flags
// inline, the rest renders, it is GENERAL to all long-form tags, it recurses for nested unclosed tags,
// and it is output-neutral for well-formed documents.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { visit } from 'unist-util-visit';
import { buildEnscribePipeline } from '../src/interpreter/index.js';
import { enscribeParser } from '../src/parser/index.js';
import remarkRecoverUnclosedTags from '../src/interpreter/plugins/recover-unclosed-tags.js';

const render = (src) => String(buildEnscribePipeline({ embedResources: false }).processSync(src));
const flagged = (h) => /<tag-error>/.test(h);

export function run() {
  // --- an unclosed <code-block> flags inline AND the rest of the document renders ---
  {
    const html = render('Para before.\n\n<code-block>\ndef f(x):\n    return x\n\nPara after.');
    assert.ok(html.includes('Para before'), 'the paragraph before the unclosed tag renders');
    assert.ok(flagged(html), 'the unclosed tag flags inline as <tag-error>');
    assert.ok(html.includes('Para after'), 'THE PARAGRAPH AFTER THE UNCLOSED TAG RENDERS (always-render)');
    console.log('PASS: unclosed <code-block> — flags inline, and the rest of the document still renders');
  }

  // --- general to all long-form tags: an unclosed <meta> recovers the same way ---
  {
    const html = render('<meta type=article>\n\nPara after meta.');
    assert.ok(flagged(html), 'the unclosed <meta> flags inline');
    assert.ok(html.includes('Para after meta'), 'the content after an unclosed <meta> renders');
    console.log('PASS: recovery is general to all long-form tags (unclosed <meta>)');
  }

  // --- an unclosed tag swallowing a LIST below it: the list still renders (the "indent breaks" symptom) ---
  {
    const html = render('<code-block>\ncode\n\n<list>\n<li> A\n<li> B\n</list>');
    assert.ok(/<ul>[\s\S]*<li>[\s\S]*<\/ul>/.test(html), 'a list below an unclosed tag still renders (Bug B subsumed the "indent breaks" report)');
    console.log('PASS: a list below an unclosed tag renders (the earlier "indent in a list breaks" was a symptom of this)');
  }

  // --- nested unclosed tags: both flag, and the tail after them renders (recursion) ---
  {
    const html = render('<aside>\ntext\n<code-block>\ncode\n\nTail.');
    assert.equal((html.match(/<tag-error>/g) || []).length, 2, 'both nested unclosed tags flag inline');
    assert.ok(html.includes('Tail'), 'the tail after nested unclosed tags renders');
    console.log('PASS: nested unclosed tags each flag inline and the tail still renders (recursive recovery)');
  }

  // --- output-neutral: a well-formed document is unchanged by the recovery pass ---
  {
    const src = '# Title\n\nA paragraph.\n\n<code-block>\nx = 1\n</code-block>\n\n<aside | a note>';
    const withRecovery = render(src);
    assert.ok(!flagged(withRecovery), 'a well-formed document produces no tag-error');
    assert.ok(/<pre><code>/.test(withRecovery) && withRecovery.includes('x = 1'), 'a closed <code-block> renders its content (unaffected)');
    console.log('PASS: the recovery pass is output-neutral for well-formed documents');
  }

  // ── #562: an unclosed short-form tag recovers the same way, at a line start and inside a paragraph ──
  //
  // A paragraph holds its lines while a tag in it is open, so an unclosed `<b | …` runs to the end of
  // the document. The flag stands at the opener and shows the opener alone; what it swallowed is read
  // again as document flow, and the rest of its own line joins the flag's paragraph.
  {
    const markers = (h) => (h.match(/<tag-error>[\s\S]*?<\/tag-error>/g) || []);
    const outside = (h) => h.replace(/<tag-error>[\s\S]*?<\/tag-error>/g, '');

    const flow = render('Para before.\n\n<aside | never closed\n\nPara after.\n');
    assert.equal(markers(flow).length, 1, 'one flag');
    assert.match(markers(flow)[0], /<tag-error>\?\?tag: &#x3C;aside \| — tag has no closing `>`\?\?<\/tag-error>/, `the flag shows the opener alone — ${markers(flow)[0]}`);
    assert.ok(outside(flow).includes('never closed') && outside(flow).includes('Para after'), 'the swallowed text renders after the flag');

    const inline = render('Start <b | one\nPlain line two.\n\n# A later section\n\nA later paragraph.\n');
    assert.equal(markers(inline).length, 1, 'one flag');
    assert.match(markers(inline)[0], /&#x3C;b \| — tag has no closing `>`/, 'the opener alone');
    for (const words of ['one', 'Plain line two.', 'A later section', 'A later paragraph.']) {
      assert.ok(outside(inline).includes(words), `"${words}" renders outside the flag`);
    }
    assert.match(inline, /<p>\s*Start <tag-error>[\s\S]*?<\/tag-error> one\s+Plain line two\.\s*<\/p>/, 'the rest of the opener\'s line joins the flag\'s paragraph');

    const sigil = render('Before <$$ x = 1\n\nAfter.\n');
    assert.match(markers(sigil)[0] ?? '', /&#x3C;\$\$ — sigil has no closing `\$\$>`/, `a sigil names its own closer — ${markers(sigil)[0]}`);
    assert.ok(outside(sigil).includes('After.'), 'the rest renders');
    // Only the rest of the opener's own line joins the flag's paragraph; a paragraph after a blank
    // line stays a paragraph of its own.
    const parted = render('Text <b |\n\nPara two.\n\nPara three.\n');
    assert.match(parted, /<p>Text <tag-error>[\s\S]*?<\/tag-error><\/p>\s*<p>Para two\.<\/p>\s*<p>Para three\.<\/p>/, `three paragraphs — ${parted}`);

    // Inside a long-form container's content (read by recursive content), the same recovery runs.
    const inAside = render('<aside>\nText <b | x\n\nSecond para.\n\n## Heading\n\nThird para.\n</aside>\n\nAfter.\n');
    assert.equal(markers(inAside).length, 1, 'one flag in the aside');
    assert.ok(markers(inAside)[0].includes('&#x3C;b | —'), `the flag shows the opener alone — ${markers(inAside)[0]}`);
    for (const words of ['Second para.', 'Heading', 'Third para.', 'After.']) {
      assert.ok(outside(inAside).includes(words), `"${words}" renders outside the flag, in or after the aside`);
    }

    // Where the parent holds no blocks (a heading, a table cell), the flag stands alone, as before.
    const heading = render('# Title <b | x\n\nPara.\n');
    assert.ok(!/<h2>[\s\S]*<p>[\s\S]*<\/h2>/.test(heading), `no paragraph inside the heading — ${heading}`);
    const cell = render('| A | B |\n|---|---|\n| 1 | <$ x |\n');
    assert.ok(!/<td>[^]*?<p>[^]*?<\/td>/.test(cell), `no paragraph inside the table cell — ${cell}`);

    // What follows the opener on its line is not the start of a line: a fence, a heading, a list
    // marker, an indent or an HTML comment there are words of the flag's paragraph, and the rest of
    // the document renders as written.
    const midLine = {
      'a fence': ['Write <b | ``` to start a fence.\n\nNext para.\n\n## Heading\n\nLast.\n', /<pre>/, ['to start a fence.', 'Next para.', 'Heading', 'Last.']],
      'a heading marker': ['Text <b | # x\n\nNext.\n', /<h\d>/, ['# x', 'Next.']],
      'a list marker': ['Text <b | - item\n\nNext.\n', /<ul>/, ['- item', 'Next.']],
      'an indent': ['Text <b |     four spaces\n\nNext.\n', /<pre>/, ['four spaces', 'Next.']],
      'an HTML comment': ['Text <b | <!-- c\n\nNext.\n', /<p>\s*Next\.\s*<\/p>/, ['Next.']],
    };
    for (const [what, [src, unwanted, words]] of Object.entries(midLine)) {
      const page = render(src);
      assert.equal(markers(page).length, 1, `${what}: one flag`);
      if (what === 'an HTML comment') assert.match(page, unwanted, `${what}: the next paragraph is a paragraph — ${page}`);
      else assert.ok(!unwanted.test(page), `${what}: no block made of the rest of the opener's line — ${page}`);
      for (const w of words) assert.ok(outside(page).includes(w), `${what}: "${w}" renders — ${page}`);
      assert.match(page, /<p>\s*(Write|Text) <tag-error>[\s\S]*?<\/tag-error> \S/, `${what}: the rest of the line joins the flag's paragraph — ${page}`);
    }
    console.log('PASS: #562 — an unclosed short-form tag flags at its opener, and what it swallowed renders after the flag');
  }

  // ── #562: the always-render property on a long document ──
  //
  // 400 generated lines; line 3 opens `<b |` and nothing closes it (no line holds a `>` that is not
  // part of a balanced tag). Every other line carries a word of its own, and every one renders
  // outside the flag. Display math is left out: KaTeX splits a word into glyphs.
  {
    const lines = ['# Opening w1', '', 'Line three w3 opens <b | an unclosed bold'];
    for (let n = 4; lines.length < 400; n++) {
      const k = n % 20;
      lines.push(k === 0 ? `## A section w${n}` : k === 5 ? `- an item w${n}` : k === 9 ? `1. a numbered item w${n}`
        : k === 12 ? `<aside | an aside w${n}>` : k === 15 ? '```' : k === 16 ? `code w${n}` : k === 17 ? '```'
        : n % 3 === 0 ? '' : `Plain text w${n} in a paragraph.`);
    }
    const src = lines.join('\n') + '\n';
    const html = render(src);
    const errors = html.match(/<tag-error>[\s\S]*?<\/tag-error>/g) || [];
    assert.equal(errors.length, 1, 'one flag');
    assert.ok(errors[0].includes('&#x3C;b | —'), `the flag shows the opener alone — ${errors[0].slice(0, 120)}`);
    const outside = html.replace(/<tag-error>[\s\S]*?<\/tag-error>/g, '');
    const words = [...src.matchAll(/w(\d+)/g)].map((m) => m[0]).filter((w) => Number(w.slice(1)) >= 4);
    const missing = words.filter((w) => !new RegExp(`${w}\\b`).test(outside));
    assert.deepEqual(missing, [], `every word of lines 4–400 renders outside the flag (${words.length} words)`);
    console.log(`PASS: #562 — an unclosed <b | on line 3 of 400 lines leaves the other ${words.length} words rendered`);
  }

  // ── #562: recovered nodes carry their places in the document, for both forms ──
  {
    const parser = () => unified().use(remarkParse).use(enscribeParser());
    const recovered = (src) => {
      const proc = parser().use(remarkRecoverUnclosedTags, { processor: parser() });
      return proc.runSync(proc.parse(src));
    };
    const find = (tree, type) => { let hit; visit(tree, type, (n) => { hit ??= n; }); return hit; };

    const shortSrc = 'Line one.\n\nStart <b | one\nLine four.\n\n# Heading six\n';
    const shortTree = recovered(shortSrc);
    const h1 = find(shortTree, 'heading');
    assert.deepEqual([h1.position.start.line, h1.position.start.column, h1.position.start.offset],
      [6, 1, shortSrc.indexOf('# Heading six')], 'short form: the recovered heading is on line 6');
    const flag = find(shortTree, 'enscribeTagError');
    assert.deepEqual([flag.position.end.line, flag.position.end.offset], [3, shortSrc.indexOf('<b |') + 4], 'the flag ends where its opener ends');

    const longSrc = 'Para.\n\n<aside>\nx\n\n# Heading six\n';
    const h2 = find(recovered(longSrc), 'heading');
    assert.deepEqual([h2.position.start.line, h2.position.start.column, h2.position.start.offset],
      [6, 1, longSrc.indexOf('# Heading six')], 'long form: the recovered heading is on line 6');

    // End to end: a warning raised on a recovered line names that line.
    const file = buildEnscribePipeline({ embedResources: false }).processSync('Start <b | one\n\n<wibble | x>\n');
    const unknown = file.messages.find((m) => m.ruleId === 'unknown-tag');
    assert.equal(unknown?.line, 3, `the warning on a recovered line names line 3 — got ${unknown?.line}`);
    console.log('PASS: #562 — recovered nodes carry their document positions (short and long form)');
  }

  // ── #412: unknown-tag / handler-error warnings ride the vfile when the compiler has one ──
  {
    const proc = buildEnscribePipeline({ embedResources: false });
    const file = proc.processSync('<article>\n\n# T\n\nAn unknown <wibble | tag> here.\n');
    const unknown = file.messages.filter((m) => m.ruleId === 'unknown-tag' && m.source === 'enscribe');
    assert.equal(unknown.length, 1, 'the unknown-tag warning lands on file.messages (not console)');
    assert.ok(unknown[0].reason.includes('<wibble>'), 'names the tag');
    assert.ok(unknown[0].line != null, 'carries the authored position');
    assert.ok(String(file).includes('wibble'), 'the unknown tag still renders visibly (always-renders)');
    console.log('PASS: #412 — unknown-tag warning joins the message stream with position');
  }

  // ── #1083: a `$$` left open in the words of a tag left open: the run ends ──
  // The reading by place (#1049) was built by copying a reader that had already read. Such a copy keeps the extensions its
  // plugins registered, so it registered Enscribe's syntax twice, and the two copies of the paragraph that holds a tag's
  // lines then asked each other without end, until memory ran out. Each input runs in a process of its own, with a time
  // and a memory limit, so that a run that never ends fails this test instead of hanging it.
  {
    const engine = new URL('../src/interpreter/index.js', import.meta.url).href;
    // Each input, the openers it leaves open (each flagged where it stands), and words after them that stay on the page.
    const inputs = [
      ['<i | $$ x\n\n<em | y\nz\n', ['<i |', '$$', '<em |'], ['x', 'y z']],
      ['> A <b |  $$ <aside | \n> ? <i | y z <<i | < \n', ['<b |', '$$', '<aside |', '<i |', '<i |'], ['A', 'y z']],
    ];
    for (const [src, opened, words] of inputs) {
      const script = `const { buildEnscribePipeline } = await import(${JSON.stringify(engine)});\n` +
        `const html = String(buildEnscribePipeline({ embedResources: false }).processSync(${JSON.stringify(src)}));\n` +
        "const body = (html.match(/<article-body>([\\s\\S]*?)<\\/article-body>/) ?? ['', ''])[1].replace(/&#x3C;/g, '<');\n" +
        "const flags = [...body.matchAll(/<tag-error>\\?\\?tag: (.*?) — /g)].map((m) => m[1]);\n" +
        "const text = body.replace(/<tag-error>[\\s\\S]*?<\\/tag-error>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\\s+/g, ' ');\n" +
        "process.stdout.write(JSON.stringify({ flags, text }));\n";
      let out;
      try {
        out = execFileSync(process.execPath, ['--max-old-space-size=256', '--input-type=module', '-e', script], { timeout: 60000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      } catch (err) {
        assert.fail(`#1083: ${JSON.stringify(src)} did not finish (${err.signal ?? `exit ${err.status}`}): ${String(err.stderr ?? '').split('\n').find((line) => /heap|Error/.test(line)) ?? ''}`);
      }
      const { flags, text } = JSON.parse(out);
      assert.deepEqual(flags, opened, `#1083: ${JSON.stringify(src)} flags each opener it leaves open: ${JSON.stringify(flags)}`);
      for (const word of words) assert.ok(text.includes(word), `#1083: ${JSON.stringify(src)} keeps ${JSON.stringify(word)}: ${JSON.stringify(text)}`);
    }
    console.log('PASS: #1083 — a $$ left open in the words of a tag left open: the run ends, and the tags left open are flagged');
  }

  // ── #1155: a block read again in a box is read in the box's place ──
  // The recovery reads a box's words again with a reader made fresh (#1083 above), which starts from the tags the first
  // reading stands in ("the box among their holders"): so a `<nav>`'s item after a `$$` left open in the nav is the nav's
  // item, not a tag at the top of a file. Written for this test.
  {
    const src = '<meta type=website>\n<title | T>\n</meta>\n\n<nav>\n<item src=a | A>\n\nWords $$ x +\ny\n\n<item src=b | B>\n</nav>\n';
    const file = buildEnscribePipeline({ embedResources: false }).processSync(src);
    const nav = (String(file).match(/<nav[\s\S]*?<\/nav>/) ?? [''])[0];
    assert.match(nav, /<item data-src="b">B<\/item>/, `#1155: the nav's second item is an item: ${nav}`);
    assert.deepEqual(file.messages.map((m) => m.reason), ['$$ — opens a formula with no closing `$$`'], '#1155: the formula left open is the one warning');
    console.log('PASS: #1155 — a block read again in a <nav> is read in the nav\'s place: the item after it is the nav\'s');
  }
}
