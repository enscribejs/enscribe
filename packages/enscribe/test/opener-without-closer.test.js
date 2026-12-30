// An opener with no closer (#1096; shorthand-syntax.md, "An opener with no closer"): left open when its tag holds words
// and the opener gives it nothing else to show; whole when it has an address or a file, when its tag shows what it
// refers to, when its tag holds no words, and when it is written with its bar or its slash. Every input here is written for this test.

import assert from 'node:assert/strict';
import { VFile } from 'vfile';
import { buildEnscribePipeline } from '../src/interpreter/index.js';

function render(source) {
  const file = buildEnscribePipeline({ embedResources: false }).processSync(new VFile({ path: '/tmp/opener.emd', value: source }));
  const body = (String(file).match(/<article-body>([\s\S]*?)<\/article-body>/) ?? ['', ''])[1].replace(/\s+/g, ' ');
  return { body, warnings: file.messages.map((m) => `${m.line}:${m.column} ${m.reason}`) };
}

export function run() {
  // A tag that holds words, with nothing else to show: left open, the flag, the words after it, one warning.
  {
    const { body, warnings } = render('This is <b>bold text\n');
    assert.match(body, /This is <tag-error>\?\?tag: b — long-form tag has no closing tag\?\?<\/tag-error> ?bold text/, `the flag, then the words — ${body}`);
    assert.ok(!body.includes('<b>'), `no empty bold — ${body}`);
    assert.deepEqual(warnings, ['1:9 b — long-form tag has no closing tag'], 'one warning, at its line and column');
    for (const [what, source, column] of [['an emphasis', 'Text <em> and more.\n', 6], ['a note', 'Text <note> more.\n', 6], ['a bold with only a class', 'This is <b .warn>bold\n', 9], ['a bold with a reference, which a bold does not show', 'Text <b @k> more.\n', 6]]) {
      const got = render(source);
      assert.equal(got.warnings.length, 1, `${what}: one warning — ${got.warnings}`);
      assert.match(got.warnings[0], new RegExp(`^1:${column} `), `${what}: at its opener — ${got.warnings}`);
    }
  }
  console.log('PASS: opener-without-closer — a tag that holds words, with nothing else to show, is left open: a flag, its words read, one warning (#1096)');

  // Whole: something else to show (an address, a reference, a file), no words to hold, or a bar or a slash.
  const whole = {
    'an address': ['See <a https://example.com> for more.\n', /<a href="https:\/\/example\.com">https:\/\/example\.com<\/a> for more\./],
    'a reference': ['See <xref @fig:a> for the plot.\n', /class="xref-error">\?\?xref: fig:a\?\?<\/a> for the plot\./],
    'a file': ['Here <fig src=cup.png> stands.\n', /<img src="cup\.png"/],
    'a tag that holds no words': ['A line <hr> here.\n', /<hr>/],
    'a citation by its key': ['See <cite goodall2024> here.\n', /goodall2024/],
    'a tag that refers to what it shows, with no reference': ['See <xref #nope> here.\n', /xref-error/],
    'a bar': ['This is <b | > bold.\n', /<b><\/b> ?bold\./],
    'a slash': ['This is <b/> bold.\n', /<b><\/b> ?bold\./],
    'a slash after the last value, which the finder reads as the tag closing itself (#962)': ['This is <b width=a/> bold.\n', /<b[^>]*><\/b> ?bold\./],
  };
  for (const [what, [source, reads]] of Object.entries(whole)) {
    const { body, warnings } = render(source);
    assert.ok(!body.includes('tag-error'), `${what}: no flag — ${body}`);
    assert.ok(!warnings.some((w) => /no closing tag/.test(w)), `${what}: no warning that it is left open — ${warnings}`);
    assert.match(body, reads, `${what}: as before — ${body}`);
  }
  console.log('PASS: opener-without-closer — an address, a reference, a file, a tag with no words, a bar or a slash keep the tag whole');

  // A tag that stands as a block, opened alone on its line with no closer (#1112): asked the same question; kept whole,
  // it stands as it does written with its slash, a block of its own where its opener stood.
  const asWithSlash = {
    'a picture with blank lines around it': 'Text.\n\n<fig src=cup.png>\n\nMore.\n',
    'a picture between two lines of text': 'Text before\n<fig src=cup.png>\nmore words.\n',
    'a picture on the last line': 'Text.\n\n<fig src=cup.png>\n',
    'a list of references': 'Text.\n\n<bibliography>\n\nMore.\n',
  };
  for (const [what, source] of Object.entries(asWithSlash)) {
    const open = render(source);
    const slash = render(source.replace(/<(fig src=cup\.png|bibliography)>/, '<$1 />'));
    assert.ok(!open.body.includes('tag-error'), `${what}: no flag — ${open.body}`);
    assert.equal(open.body, slash.body, `${what}: as written with its slash`);
    assert.deepEqual(open.warnings, slash.warnings, `${what}: what the run says, as with its slash`);
  }
  {
    const { body, warnings } = render('Text.\n\n<aside .x>\n\nMore.\n');
    assert.match(body, /<tag-error>\?\?tag: aside — long-form tag has no closing tag\?\?<\/tag-error> ?<p>More\.<\/p>/, `a box with nothing else to show: the flag, then what follows — ${body}`);
    assert.deepEqual(warnings, ['3:1 aside — long-form tag has no closing tag'], 'a box with nothing else to show: one warning');
  }
  console.log('PASS: opener-without-closer — a tag that stands as a block, alone on its line with no closer: whole as with its slash when it has something else to show; a box with nothing else to show is flagged (#1112)');
}
