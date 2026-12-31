// Every issue number a generated page prints (`#496`) as a link to that issue at the site's repository address
// (notes/specs/documentation.md, "What translates"). The two pages that print issue numbers, "What translates" and
// "What Markdown works", are written whole and then linked here, before the page is written (generate-docs.mjs).
//
// The page is read as the parser reads it (review 4, row 18.3): the reader's walk of a source (readSourceConstructs,
// the one the editor's colours and the signs check use) says what each part of the page is. A number is linked where
// the page holds words: no part, a tag's words, or Markdown's words. A number in code, in a setting's value (an
// address's `#3`), in an id or a tag's name is left as typed. Inside a table with bars, the link's own bar is written
// `\|`, as a tag's bar in a cell is; the reading tree says where each such table stands.

import { readSource, readSourceConstructs, buildReadingPipeline } from '@enscribejs/enscribe';

// The parts of a page that are its words: a tag as a whole, a tag's words, and Markdown's words in a heading, in
// emphasis, in bold and struck through (source-constructs.js, MARKDOWN_WORDS). Any other part is not: code
// (`md-code`, `tag-code`), mathematics, a setting, an id, a tag's name, a mark.
const WORDS = new Set(['tag', 'tag-words', 'md-heading', 'md-emphasis', 'md-strong', 'md-strikethrough']);
const ISSUE = /#(\d+)/g;

/**
 * Link every issue number in a page's words.
 *
 * @param {string} page - a page, in Enscribe's notation
 * @param {string} repo - the repository's address, `https://github.com/<owner>/<name>`
 * @param {import('unified').Processor} [processor] - a reading pipeline already built
 * @returns {{ page: string, linked: number }}
 */
export function linkIssues(page, repo, processor = buildReadingPipeline()) {
  const parts = readSourceConstructs(page, {}, processor);
  const tables = [];   // [from, to) of each table with bars: a bare one, or a <table md>
  (function walk(node) {
    if ((node.type === 'table' || (node.type === 'enscribeTag' && node.tagname === 'table')) && node.position) {
      tables.push([node.position.start.offset, node.position.end.offset]);
    }
    for (const child of node.children ?? []) walk(child);
    if (Array.isArray(node.content)) for (const child of node.content) walk(child);
  })(readSource(page, {}, processor).tree);
  const inWords = (from, to) => !parts.some((p) => p.from < to && p.to > from && !WORDS.has(p.kind));
  let out = '';
  let at = 0;
  let linked = 0;
  for (const m of page.matchAll(ISSUE)) {
    const from = m.index;
    const to = from + m[0].length;
    if (!inWords(from, to)) continue;
    const bar = tables.some(([a, b]) => from >= a && to <= b) ? '\\|' : '|';
    out += `${page.slice(at, from)}<a href="${repo}/issues/${m[1]}" ${bar} #${m[1]}>`;
    at = to;
    linked++;
  }
  return { page: out + page.slice(at), linked };
}
