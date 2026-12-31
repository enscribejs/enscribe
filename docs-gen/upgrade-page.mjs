// The page "Upgrading" (docs-source/upgrading/index.emd; notes/specs/documentation.md, the page table), made from the
// changelog's tables "What breaks" (CHANGELOG.md; CONTRIBUTING.md, "The changelog is written with each change").
//
// Each version's section of the changelog that holds a part "What breaks for a document written for <the version
// before>" gives the page a section, "From <the version before> to <the version>", newest first; the section
// "Unreleased" is the version the root package.json names. The table's rows are written on the page as they stand in
// the changelog, one table for each of its groups (a row whose first cell is bold names the group), so the page and
// the changelog cannot say two things: a branch writes a row in the changelog, and `npm run docs:gen` writes the page.
//
// The changelog is read as GitHub reads it, a tree of CommonMark with GitHub's tables: a version's section is the
// part under its `## ` heading, and each row is taken as its source text, by the place the reader gives it.

import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { gfmTable } from 'micromark-extension-gfm-table';
import { gfmFromMarkdown } from 'mdast-util-gfm';

// The part of a version's section that lists what breaks, by its heading's words: the version before is the next
// section of the changelog.
const breaksHeading = (before) => `What breaks for a document written for ${before}`;

// The changelog's words as plain text (a heading's), from the tree.
const wordsOf = (node) => (node.type === 'text' || node.type === 'inlineCode' ? node.value : (node.children ?? []).map(wordsOf).join(''));

function readChangelog(text) {
  const processor = unified().use(remarkParse);
  processor.data('micromarkExtensions', [gfmTable()]);
  processor.data('fromMarkdownExtensions', [gfmFromMarkdown()]);
  return processor.parse(text);
}

/**
 * The page "Upgrading", in Enscribe's notation.
 *
 * @param {string} changelog - CHANGELOG.md's text
 * @param {string} version - the version the root package.json names, for the section "Unreleased"
 * @returns {string}
 */
export function upgradePage(changelog, version) {
  const blocks = readChangelog(changelog).children;
  const source = (node) => changelog.slice(node.position.start.offset, node.position.end.offset);
  // The versions, in the changelog's order (newest first): each `## ` heading, the version it names, and its blocks.
  const versions = [];
  for (const node of blocks) {
    if (node.type === 'heading' && node.depth === 2) {
      const words = wordsOf(node).trim();
      versions.push({ name: words === 'Unreleased' ? version : words.split(/\s/)[0], blocks: [] });
    } else versions.at(-1)?.blocks.push(node);
  }
  let page = '<meta type=article slug=upgrading>\n<title | Upgrading>\n</meta>\n\n<config +toc toc-location=right />\n\n';
  page += 'A version of Enscribe can change what a document written for the version before it shows. For each version, '
    + 'this page lists every such change: what you wrote or saw, what you see now, and what to do. A row is also a '
    + 'change a script that calls the package must follow. The changelog lists every other change.\n\n';
  let sections = 0;
  for (const [i, v] of versions.entries()) {
    const before = versions[i + 1]?.name;
    const at = before ? v.blocks.findIndex((n) => n.type === 'heading' && n.depth === 3 && wordsOf(n).trim() === breaksHeading(before)) : -1;
    if (at === -1) continue;
    const table = v.blocks.slice(at + 1).find((n) => n.type === 'table' || (n.type === 'heading' && n.depth === 3));
    if (table?.type !== 'table') throw new Error(`[docs-gen] Upgrading: the changelog's part "What breaks" of ${v.name} holds no table`);
    const [head, ...rows] = table.children;
    page += `<# From ${before} to ${v.name} #>\n\n`;
    // A row whose first cell is bold, and whose other cells are empty, names the group of the rows after it.
    let group = null;
    for (const row of rows) {
      const [first, ...rest] = row.children;
      const isGroup = first.children.length === 1 && first.children[0].type === 'strong' && rest.every((c) => c.children.length === 0);
      if (isGroup) {
        if (group) page += '</table>\n\n';
        group = wordsOf(first).trim();
        page += `<## ${group} ##>\n\n<table md>\n${source(head)}\n|${'---|'.repeat(head.children.length)}\n`;
      } else {
        if (!group) throw new Error(`[docs-gen] Upgrading: the changelog's table "What breaks" of ${v.name} has a row before its first group`);
        page += `${source(row)}\n`;
      }
    }
    if (group) page += '</table>\n\n';
    sections++;
  }
  if (!sections) throw new Error('[docs-gen] Upgrading: no section of the changelog holds a part "What breaks for a document written for …"');
  return page;
}
