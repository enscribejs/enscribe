// The handlers of the parser's error nodes (handlers/parser-errors.js): every error node is said on both channels
// (principles.md, "Always both channels"; shorthand-syntax.md, "Error nodes"; #512). The page shows its flag, and the
// run's file gets one warning, at the node's place, in the flag's own words. A mark whose check has already warned
// carries `warnedAs`, and is drawn only.

import assert from 'node:assert/strict';
import { buildEnscribePipeline } from '../../src/interpreter/index.js';

const L = (...lines) => lines.join('\n') + '\n';
const runOf = (src) => {
  const file = buildEnscribePipeline({ embedResources: false }).processSync(src);
  return { html: String(file), messages: file.messages };
};
const said = (messages, ruleId, source = 'enscribe') => messages.filter((m) => m.source === source && m.ruleId === ruleId);
/** The flags of one kind on the page, their words as the page shows them (entities read). */
const flags = (html, tag) => [...html.matchAll(new RegExp(`<${tag}>\\?\\?(?:tag|parse): ([^<]*)\\?\\?</${tag}>`, 'g'))]
  .map((m) => m[1].replace(/&#x3C;/g, '<').replace(/&#x26;/g, '&').replace(/&quot;/g, '"'));

export function run() {
  // ── An empty shortcut and a tag left open: each a flag on the page and a warning with its place. (A backslash before
  //    a letter is no error since one-reading (B): it is a backslash, in a tag's words too; reply 100 to session 41.) ──
  {
    const { html, messages } = runOf(L(
      'Words.',
      '',
      'First <aside | She wrote ^{} here.> and then.',
      '',
      'Second <b | unclosed',
    ));
    const parse = said(messages, 'parse-error');
    const tag = said(messages, 'tag-error');
    assert.equal(parse.length, 1, `one warning for the empty shortcut: ${JSON.stringify(messages.map((m) => [m.ruleId, m.reason]))}`);
    assert.equal(tag.length, 1, `one warning for the tag left open: ${JSON.stringify(messages.map((m) => [m.ruleId, m.reason]))}`);
    assert.deepEqual([parse[0].line, parse[0].column], [3, 26], 'the shortcut\'s warning stands where `^{}` stands');
    assert.deepEqual([tag[0].line, tag[0].column], [5, 8], 'the open tag\'s warning stands where `<b |` stands');
    assert.equal(parse[0].fatal, false, 'a warning, as every mistake the page still shows');
    assert.deepEqual(flags(html, 'parse-error'), [parse[0].reason], 'the shortcut\'s warning says what its flag says');
    assert.deepEqual(flags(html, 'tag-error'), [tag[0].reason], 'the open tag\'s warning says what its flag says');
    console.log('PASS: handlers/parser-errors — an empty shortcut and a tag left open: a flag and a warning each, at its place, in the same words');
  }

  // ── A long form left open on its own line ──
  {
    const { html, messages } = runOf(L('Words.', '', '<note>', 'A note opened and never closed.', '', 'Next paragraph.'));
    const tag = said(messages, 'tag-error');
    assert.equal(tag.length, 1, 'one warning for the long form left open');
    assert.equal(tag[0].line, 3, 'at its opener\'s line');
    assert.deepEqual(flags(html, 'tag-error'), [tag[0].reason], 'in its flag\'s words');
    console.log('PASS: handlers/parser-errors — a long form left open: its warning at its opener\'s line');
  }

  // ── A mark whose check has already warned is drawn only (warnedAs) ──
  {
    const { html, messages } = runOf(L('<b | One.', '', 'Two.>'));
    assert.equal(flags(html, 'tag-error').length, 1, 'the content model draws its mark');
    assert.equal(said(messages, 'not-allowed', 'content-model').length, 1, 'the content model\'s own warning, once');
    assert.equal(said(messages, 'tag-error').length, 0, 'no second warning for the same mistake');
    console.log('PASS: handlers/parser-errors — a mark already warned for (warnedAs) gets no second warning');
  }

  // ── A clean document says nothing ──
  {
    const { messages } = runOf(L('Words <b | bold> and \\< a sign.', '', '<note>', 'A note.', '</note>'));
    assert.equal(said(messages, 'tag-error').length + said(messages, 'parse-error').length, 0, 'no error, no warning');
    console.log('PASS: handlers/parser-errors — a document with no error gets no such warning');
  }
}

if (import.meta.url === `file://${process.argv[1]}`) run();
