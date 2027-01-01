// A document's title stands in its title block (title.md, "Semantic intent"; Ariel, 31 December 2026: "If the author
// writes a title tag, then the rendering program must display a title. Period.").
//
// The step after the gate. The title block is the document's first <meta> at its top level (titleBlockOf). A <title>
// written at the document's top level, outside its <meta> and before its first part, is the document's own, as a part's
// own <title> is the part's (book-structuring.js, restructureBookPart): on a line of its own or on a line of tags, it is
// gathered into the title block, which is made at the top when there is none, after the block's own title tags. A line
// of the <meta> that holds a title is read as its tags, so the structuring finds the title among the <meta>'s own tags. A
// title block holds one title: each title tag after the first is shown under it and said here, at its place. The title's
// plain words go on the run's file (ENSCRIBE_TITLE), which the tab and a website's name read after the run, and beside
// them the title block's `slug`, a website page's fixed name (ENSCRIBE_SLUG), which its name reads (settlePageNames).
//
// The rule is each file's: the assembler has already taken a part's file's own <title> as that part's title (assemble.js,
// loadFileBody), so what reaches this step at the top level is the document's. A box's words, read in a run of their own,
// are no document; nor is a table's cell, whose reading runs the gate alone (parse-inline.js, cellReaderOf).

import { isEnscribeTag, makeTag } from '../../core/tag.js';
import { ENSCRIBE_MINIPAGE_SUBRUN, ENSCRIBE_SLUG, ENSCRIBE_TITLE } from '../../core/file-data-keys.js';
import { titleBlockOf } from '../lib/classify-doc-type.js';
import { isTitleTag, takeOwnTitles, titleLinesAsTags, titleOfMeta } from '../lib/section-kinds.js';
import { plainWords } from '../lib/plain-words.js';
import { VOCABULARY } from '@enscribejs/ehtml';
import { firstOnes, sayNotUsed } from '../../core/first-stands.js';

const SECOND_TITLE_RULE = 'meta:second-title';
const FIELD_TWICE_RULE = 'meta:field-twice';

/**
 * The fields of a <meta> that name one thing: each its entry's `content.shape` lists and does not mark `multiple`, but
 * a title or a subtitle, each of which is shown (Ariel, 31 December: "If an author types 20 <title> tags, that is what
 * they wrote"), and the abstract, which is words of the page.
 */
const ONE_OF_EACH = new Set((VOCABULARY.meta?.content?.shape ?? [])
  .filter((field) => field.multiple !== true && !/title$/.test(field.element) && field.element !== 'abstract')
  .map((field) => field.element));
const isPart = (node) => isEnscribeTag(node, 'book-part');

/** @returns {(tree: import('mdast').Root, file: import('vfile').VFile) => void} */
export function enscribeTitleBlock() {
  return (tree, file) => {
    if (file?.data?.[ENSCRIBE_MINIPAGE_SUBRUN]) return;
    const { titles, rest } = takeOwnTitles(tree.children ?? [], isPart);
    let block = titleBlockOf(tree);
    if (titles.length > 0) {
      tree.children = rest;
      if (!block) {
        block = makeTag('meta', []);
        tree.children.unshift(block);
      }
      if (!Array.isArray(block.content)) block.content = [];   // `<meta … />` written with no words
    }
    file.data[ENSCRIBE_SLUG] = block?.kwargs.slug ?? null;
    if (!block || !Array.isArray(block.content)) {
      file.data[ENSCRIBE_TITLE] = '';
      return;
    }
    if (titles.length > 0 || block.content.some((node) => node?.type === 'paragraph')) {
      const own = titleLinesAsTags(block.content);
      const afterTitles = own.reduce((at, node, i) => (isTitleTag(node) ? i + 1 : at), 0);
      block.content = [...own.slice(0, afterTitles), ...titles, ...own.slice(afterTitles)];
    }
    // A field that names one thing, given again: the first stands, and a later one is not used; a <meta> is not shown,
    // so the run says it (Ariel, 31 December: "since a meta tag isn't rendered, then first wins, and a warning is
    // shown"; reply 40-117; core/first-stands.js).
    const fields = firstOnes();
    block.content = block.content.filter((node) => {
      if (!isEnscribeTag(node) || !ONE_OF_EACH.has(node.tagname)) return true;
      const before = fields.firstOf(node.tagname, node);
      if (!before) return true;
      sayNotUsed(file, { what: '<meta> field', key: node.tagname, node, first: before, rule: FIELD_TWICE_RULE });
      return false;
    });
    const first = titleOfMeta(block);
    file.data[ENSCRIBE_TITLE] = first ? plainWords(first.content ?? []) : '';
    for (const second of block.content.filter(isTitleTag).slice(1)) {
      file?.message?.(`This document's title is "${plainWords(first.content ?? [])}", so this second <title> is shown under it. `
        + 'Write one <title>, or make this one a <subtitle>.', second, SECOND_TITLE_RULE);
    }
  };
}
