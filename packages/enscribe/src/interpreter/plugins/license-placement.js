// Licence placement (#921): a document's licence stands at the end of the page, after its list of notes and its list
// of references, as Quarto's page sets the licence named in its metadata under "Reuse" (reply 71 to session 39;
// notes/specs/render-quality.md §4, "The licence"; notes/specs/interpreter.md §3.12a).
//
// Each <license> of the document's <meta> (in <article-front> or <book-front>) leaves the title block and goes to the
// end of the back region, which findOrCreateBackMatter finds or makes. A book part's own <meta> keeps its licence. The
// step makes no link and writes no word: the licence's handler makes the link, and the stylesheet writes "Reuse". It
// walks nothing: the document's front and back are found by findTag. The exports read the document's <meta> and do not
// run it.

import { findTag } from '../lib/ast-helpers.js';
import { isEnscribeTag } from '../../core/tag.js';
import { findOrCreateBackMatter } from '../lib/back-matter.js';

export function enscribeLicensePlacement() {
  return (tree) => {
    const doc = findTag(tree.children ?? [], 'article') ?? findTag(tree.children ?? [], 'book');
    const front = doc && findTag(doc.content ?? [], `${doc.tagname}-front`);
    const meta = front && findTag(front.content ?? [], 'meta');
    if (!meta || !Array.isArray(meta.content)) return;
    const licenses = meta.content.filter((n) => isEnscribeTag(n, 'license'));
    if (licenses.length === 0) return;
    meta.content = meta.content.filter((n) => !licenses.includes(n));
    findOrCreateBackMatter(tree.children).content.push(...licenses);
  };
}
