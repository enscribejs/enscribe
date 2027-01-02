// Text a <config> or a <data> does not take, shown where the tag stands (principles.md, "Text a tag does not read is
// shown as typed"; #1135). The reader keeps it in the tag, as typed, with the one run warning (parser/from-markdown.js,
// keepTextAsTyped), so `lift` and `lower`, which run no step after the gate, write the file as it was. Such a tag shows
// nothing of its own, and structuring takes it out of the body (a <data> to the root, a <config> into no region), so
// here, after the gate and before structuring, what it keeps as typed follows it, where the file has it. Which tags
// keep their text so is the vocabulary's fact (READER_PLACES.takesOnly). Render only.

import { isEnscribeTag } from '../../core/tag.js';
import { holdsTypedText } from '../../core/as-typed.js';
import { READER_PLACES } from '../lib/content-model.js';

/**
 * The root's children only, not the tree: such a tag stands only at the top of a file (`source_position: top`), where the
 * reader leaves it, and the assembled tree of a book is flat, a chapter's file among the root's children; a minipage's
 * text is a run of its own. So no shared walker runs (pipeline-contract.md, "The walk budget").
 * @returns {(tree: import('mdast').Root) => void}
 */
export function enscribeTextNotTaken() {
  return (tree) => {
    const nodes = tree.children ?? [];
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      if (!isEnscribeTag(node) || !Array.isArray(node.content)) continue;
      if (!READER_PLACES.takesOnly(READER_PLACES.entry(node.tagname) ?? node.tagname)) continue;
      // A tag whose text was one paragraph holds that paragraph's text: the reading of a tag's words unwrapped it
      // (recursive-content.js, applyContentModel), and it is a paragraph again where it stands.
      const blocks = node.paragraphUnwrapped ? [paragraphOf(node.content)] : node.content;
      const typed = blocks.filter(holdsTypedText);
      if (typed.length === 0) continue;
      node.content = node.paragraphUnwrapped ? [] : node.content.filter((child) => !holdsTypedText(child));
      delete node.paragraphUnwrapped;
      nodes.splice(i + 1, 0, ...typed);
      i += typed.length;
    }
  };
}

/** A paragraph of a line's content, where its first part begins to where its last ends. */
function paragraphOf(children) {
  const start = children[0]?.position?.start;
  const end = children[children.length - 1]?.position?.end;
  return { type: 'paragraph', children, ...(start && end ? { position: { start, end } } : {}) };
}
