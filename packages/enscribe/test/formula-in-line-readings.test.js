// #967 — how a formula tag opened in a line reads, held against a stored comparison with main.
//
// The inputs are the ones a reviewer wrote for hand-over 2 of `formula-tag-in-line` (reply 57 to session 41: "the
// mend for that is not more care, it is the comparison itself, kept"): formula tags opened in a line, closed and not,
// in a paragraph, a heading, a table's cell, a list item, a quotation, a footnote, another tag's words, with `$$` and
// cells beside them. Each was rendered on main (7b6c129a) and on this branch. The stored file
// (fixtures/formula-in-line-readings.json) holds, for each input, its page and warnings and what it reads:
//   - "as main": the branch reads it as main does;
//   - "changed by #967": a formula tag opened in a line holds its paragraph to its closer (shorthand-syntax.md, "A tag
//     that sits in a line of text", the exception for formula tags);
//   - "flagged by (d)": the tag held lines and met no closer, so it is flagged and the lines it held read again;
//   - "read again by #1049": a tag that a blank line ends, left open, is read again from its top-level block;
//   - "#1049": what #1049 still holds (an open formula tag that holds no lines hides a later footnote);
//   - "flagged, the fallback removed": a formula tag opened in a line with no closer there is unclosed and flagged, as
//     one that held lines is (markdown-cell-in-place took out #967's fallback, which made it a tag with no content).
//   An entry whose reading the reader's states then moved says so after its first reason (reader-states-lines): a
//   closing tag that pairs with no opening tag is shown as typed with a warning, where it passed through as raw HTML,
//   and a tag its place does not read is shown as typed (shorthand-syntax.md, "What each place reads").
// When a later change moves a reading, this test names the input. Accepting the move means editing its entry: the page
// and warnings, and what it reads, with the reason.
//
// The page is the document's <article>, each formula written as its TeX (KaTeX's annotation), white space collapsed.

import { readFileSync } from 'node:fs';
import { buildEnscribePipeline } from '../src/interpreter/index.js';

const STORED = JSON.parse(readFileSync(new URL('./fixtures/formula-in-line-readings.json', import.meta.url), 'utf8'));

/** The page as the comparison read it: the article, each formula as its TeX, white space collapsed. */
function reading(source) {
  const file = buildEnscribePipeline({ embedResources: false }).processSync(source);
  const html = String(file);
  const inBody = html.match(/<body[^>]*>([\s\S]*)<\/body>/);
  let page = inBody ? inBody[1] : html;
  const article = page.match(/<article[\s\S]*<\/article>/);
  if (article) page = article[0];
  page = page.replace(/<(display-math|inline-math)([^>]*)>([\s\S]*?)<\/\1>/g, (all, tag, attrs, inner) => {
    const tex = inner.match(/<annotation encoding="application\/x-tex">([\s\S]*?)<\/annotation>/);
    return `<${tag}${attrs}>{TEX:${tex ? tex[1] : inner.replace(/<[^>]+>/g, '').replace(/[\u200b\s]+/g, '')}}</${tag}>`;
  }).replace(/\s+/g, ' ').replace(/> </g, '><');
  const warnings = file.messages.map((m) => `${m.line ?? '?'}:${m.column ?? '?'} ${m.reason}`);
  return { page, warnings };
}

const moved = [];
for (const [name, entry] of Object.entries(STORED)) {
  const got = reading(entry.source);
  if (got.page !== entry.page) moved.push(`${name} (${entry.reads.split(':')[0]}): the page\n      got:  ${got.page}\n      want: ${entry.page}`);
  else if (JSON.stringify(got.warnings) !== JSON.stringify(entry.warnings)) moved.push(`${name} (${entry.reads.split(':')[0]}): the warnings\n      got:  ${JSON.stringify(got.warnings)}\n      want: ${JSON.stringify(entry.warnings)}`);
}

const count = Object.keys(STORED).length;
if (moved.length) {
  console.error(`FAIL: ${moved.length} of ${count} stored formula readings (#967) moved:\n  ${moved.join('\n  ')}`);
  process.exit(1);
}
console.log(`PASS: formula-in-line-readings (#967) — ${count} stored readings hold: each reads as on main, or as the spec says #967, (d), #1049 or the fallback's removal changes it`);
