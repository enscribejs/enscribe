// A document's title is written in its title block and only there (title.md, "A title is written in one place"; Ariel,
// 31 December 2026: "H1: Yes", and "giving the author a choice between where to specify the title, but they can only
// choose one. So, when they choose both, they immediately see it, so can choose.").
//
// The step after the gate. The title block is the document's first <meta> at its top level (titleBlockOf). A <title>
// written at the document's top level, outside its <meta> and before its first part, is no title: it is shown as typed
// where it stands (core/as-typed.js), and the run says that a title goes in <meta>. So is an <article> or a <book> with
// words after its bar: the words are no title. A line of the <meta> that holds a title is read as its tags, so the
// structuring finds the title among the <meta>'s own tags. A title block holds one title: each title tag after the first
// is shown under it and said here, at its place. The title's plain words go on the run's file (ENSCRIBE_TITLE), which
// the tab and a website's name read after the run, and beside them the title block's `slug`, a website page's fixed name
// (ENSCRIBE_SLUG), which its name reads (settlePageNames).
//
// The rule is each file's: the assembler says a part's file's own <title> outside its <meta> (assemble.js,
// loadFileBody), so what reaches this step at the top level is the document's. A box's words, read in a run of their own,
// are no document; nor is a table's cell, whose reading runs the gate alone (parse-inline.js, cellReaderOf).

import { isEnscribeTag } from '../../core/tag.js';
import { markAsTyped, isShownAsTyped } from '../../core/as-typed.js';
import { ENSCRIBE_MINIPAGE_SUBRUN, ENSCRIBE_SLUG, ENSCRIBE_TITLE } from '../../core/file-data-keys.js';
import { titleBlockOf } from '../lib/classify-doc-type.js';
import { isTitleTag, titlesOutsideMeta, titleLinesAsTags, titleOfMeta, TITLE_OUTSIDE, TITLE_OUTSIDE_RULE, barIsNoTitle, wrapIsNoTitle } from '../lib/section-kinds.js';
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
/** An `<article>` or a `<book>` written with words, after its bar (`<article | Tea>`) or around them
 *  (`<article>…</article>`): words that were once its title. Not one already shown as typed. */
const isTitledByWords = (node) => (isEnscribeTag(node, 'article') || isEnscribeTag(node, 'book'))
  && Array.isArray(node.content) && node.content.length > 0 && !isShownAsTyped(node);

/** @returns {(tree: import('mdast').Root, file: import('vfile').VFile) => void} */
export function enscribeTitleBlock() {
  return (tree, file) => {
    // An <article> or a <book> with words keeps them, shown as typed, in a box's words too, so that the structuring of
    // the box's run leaves none out (article-structuring.js).
    for (const tag of (tree.children ?? []).filter(isTitledByWords)) {
      markAsTyped(tag);
      file?.message?.(tag.form === 'long' ? wrapIsNoTitle(tag.tagname) : barIsNoTitle(tag.tagname), tag, TITLE_OUTSIDE_RULE);
    }
    if (file?.data?.[ENSCRIBE_MINIPAGE_SUBRUN]) return;
    for (const title of titlesOutsideMeta(tree.children ?? [], isPart)) {
      markAsTyped(title);
      file?.message?.(TITLE_OUTSIDE, title, TITLE_OUTSIDE_RULE);
    }
    const block = titleBlockOf(tree);
    file.data[ENSCRIBE_SLUG] = block?.kwargs.slug ?? null;
    if (!block || !Array.isArray(block.content)) {
      file.data[ENSCRIBE_TITLE] = '';
      return;
    }
    if (block.content.some((node) => node?.type === 'paragraph')) block.content = titleLinesAsTags(block.content);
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
