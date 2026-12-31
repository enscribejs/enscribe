// Structure check of the "Try It!" page (docs-source/try-it/index.emd), beside the freshness check in
// `docs:check` (notes/specs/documentation.md, the page table). The page is written in Enscribe's own
// notation, except one section that is bare Markdown on purpose (#806): it shows a newcomer that the
// Markdown they already type works. `lower` rewrites Markdown into tags, as it should on any other page,
// so a sweep of the docs pages with `lower` (#772) would turn that section into tags without a word. This
// check holds it: the section, from its heading to the next heading of its level, holds
//
//   1. a heading written in Markdown (`#` … `######` at the start of a line);
//   2. a fenced code block (three or more backticks or tildes, and the line that closes them);
//   3. a table written with bars, not inside a `<table>` tag.
//
// The page is read as the parser reads it, into the tree a document's reading makes (review 4, row 18.4): each of the
// three is a node of Markdown's own kind in the section (`heading`, `code`, `table`), and what stands inside a tag the
// parser holds whole (code, written as a sign or a tag) or a `<table>` tag counts for none of them, since the reader
// says what it is. `node docs-gen/check-try-it-page.mjs [<file>]` reads another file in its place (the page as `lower`
// writes it must fail).
//
// Where the section is, is said here once: the check that keeps Markdown off the docs pages
// (check-signs.mjs) asks markdownSectionOf for the part of the page it leaves alone.

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readSource, buildReadingPipeline } from '@enscribejs/enscribe';
import { TAGNAME_TO_SIGIL } from '@enscribejs/enscribe/core/tagname-sigil-map';
import { canonicalTagname } from '../packages/enscribe/src/interpreter/plugins/normalize-to-canonical.js';
import { plainWords } from '../packages/enscribe/src/interpreter/lib/plain-words.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
/** The page, from the folder docs-source/. */
export const TRY_IT_PAGE = 'try-it/index.emd';
const TITLE = 'If you would rather write Markdown';
const SECTION = `<# ${TITLE} #>`;

// A heading's level, 1 for a section, 2 for a sub-section and so on, whether it is written as a sign or a tag
// (`<# … #>`, `<section | …>`) or in Markdown (`# …`); null for anything else.
function levelOf(node) {
  if (node.type === 'heading') return node.depth;
  if (node.type !== 'enscribeTag') return null;
  const sign = TAGNAME_TO_SIGIL[canonicalTagname(node.tagname)];
  return sign && /^#+$/.test(sign) ? sign.length : null;
}

/**
 * The Markdown section of the page: the nodes from the one after its heading to the one before the next heading of
 * its level (or the page's end), and where they start and end in the text. Null when the page has no such section.
 *
 * @param {object} tree - the page's reading tree (readSource)
 * @param {string} text - the page
 * @returns {{ nodes: object[], from: number, to: number } | null}
 */
export function markdownSectionOf(tree, text) {
  const blocks = tree.children ?? [];
  const at = blocks.findIndex((n) => n.type === 'enscribeTag' && levelOf(n) != null && plainWords(n.content) === TITLE);
  if (at === -1) return null;
  const level = levelOf(blocks[at]);
  let end = blocks.findIndex((n, i) => i > at && levelOf(n) != null && levelOf(n) <= level);
  if (end === -1) end = blocks.length;
  return {
    nodes: blocks.slice(at + 1, end),
    from: blocks[at].position.end.offset,
    to: end < blocks.length ? blocks[end].position.start.offset : text.length,
  };
}

/**
 * What the Markdown section no longer holds, in a reader's words; null when the page has no such section.
 *
 * @param {string} text - the page
 * @param {import('unified').Processor} [processor] - a reading pipeline already built
 * @returns {string[] | null}
 */
export function markdownMissing(text, processor = buildReadingPipeline()) {
  const section = markdownSectionOf(readSource(text, {}, processor).tree, text);
  if (!section) return null;
  const kinds = new Set();
  (function walk(node) {
    if (node.type === 'enscribeTag' && canonicalTagname(node.tagname) === 'table') return;   // a <table> tag's rows
    kinds.add(node.type);
    for (const child of node.children ?? []) walk(child);
    if (Array.isArray(node.content)) for (const child of node.content) walk(child);
  })({ type: 'root', children: section.nodes });
  return [
    kinds.has('heading') ? null : 'a Markdown heading (a line that begins with `#`)',
    kinds.has('code') ? null : 'a fenced code block (between two lines of three backticks)',
    kinds.has('table') ? null : 'a table written with bars, not inside a `<table>` tag',
  ].filter(Boolean);
}

function runCheck(PAGE) {
  const missing = markdownMissing(readFileSync(PAGE, 'utf8'));
  if (missing == null) {
    console.error(`check-try-it-page: ${PAGE} has no section headed ${SECTION}.`);
    process.exit(1);
  }
  if (missing.length > 0) {
    console.error(`check-try-it-page: the section "${SECTION}" of ${PAGE} is to stay in Markdown (notes/specs/documentation.md, the Try It row), and it no longer holds:`);
    for (const what of missing) console.error(`  - ${what}`);
    console.error('Write it back in Markdown by hand; `lower` turns it into tags, as it does on any other page.');
    process.exit(1);
  }
  console.log('check-try-it-page: the Markdown section of "Try It!" holds a Markdown heading, a fenced code block and a table written with bars.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) runCheck(process.argv[2] ?? join(ROOT, 'docs-source', TRY_IT_PAGE));
