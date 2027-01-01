// A document's title is written in its title block and only there (title.md, "A title is written in one place"; Ariel,
// 31 December 2026: "H1: Yes", and "giving the author a choice between where to specify the title, but they can only
// choose one. So, when they choose both, they immediately see it, so can choose.").
//
// The step after the gate. The title block is the document's first <meta> at its top level (titleBlockOf). Where a tag
// may stand is the reader's, as it reads the file (shorthand-syntax.md, "What each place reads"): a <title> outside a
// <meta>, every <article>, <book> and region an author writes (source_position: none), a second title in a <meta> in
// either spelling (occurs: once, counts_as) are words it shows as typed and says, so this step decides none of them
// (design-typed-in-the-reader-1, accepted in reply 111 to session 42). A line of the <meta> that holds a title is read as
// its tags, so the structuring finds the title among the <meta>'s own tags. A field the <meta> gives twice: the first
// stands, and the run says the second. The title's plain words go on the run's file (ENSCRIBE_TITLE), which the tab and
// a website's name read after the run, and beside them the title block's `slug`, a website page's fixed name
// (ENSCRIBE_SLUG), which its name reads (settlePageNames).
//
// A box's words, read in a run of their own, are no document; nor is a table's cell, whose reading runs the gate alone
// (parse-inline.js, cellReaderOf).

import { isEnscribeTag } from '../../core/tag.js';
import { ENSCRIBE_MINIPAGE_SUBRUN, ENSCRIBE_SLUG, ENSCRIBE_TITLE } from '../../core/file-data-keys.js';
import { titleBlockOf } from '../lib/classify-doc-type.js';
import { titleLinesAsTags, titleOfMeta } from '../lib/section-kinds.js';
import { plainWords } from '../lib/plain-words.js';
import { VOCABULARY } from '@enscribejs/ehtml';
import { firstOnes, sayNotUsed } from '../../core/first-stands.js';

const FIELD_TWICE_RULE = 'meta:field-twice';

/**
 * The fields of a <meta> that name one thing: each its entry's `content.shape` lists and does not mark `multiple`, but
 * a title or a subtitle, each of which is shown (Ariel, 31 December: "If an author types 20 <title> tags, that is what
 * they wrote"), and the abstract, which is words of the page.
 */
const ONE_OF_EACH = new Set((VOCABULARY.meta?.content?.shape ?? [])
  .filter((field) => field.multiple !== true && !/title$/.test(field.element) && field.element !== 'abstract')
  .map((field) => field.element));

/** @returns {(tree: import('mdast').Root, file: import('vfile').VFile) => void} */
export function enscribeTitleBlock() {
  return (tree, file) => {
    if (file?.data?.[ENSCRIBE_MINIPAGE_SUBRUN]) return;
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
  };
}
