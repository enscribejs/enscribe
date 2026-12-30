// Phase 2 — Section nesting plugin.
//
// Converts a flat sequence of section/sub-section/sub-sub-section nodes
// (mixed with body paragraphs, figures, asides, etc.) into a properly nested
// tree where each section contains the content that follows it until the next
// peer-level or parent-level section.
//
// The plugin runs AFTER enscribeArticleStructuring, so sections are already
// inside <article-body> (or equivalent). It walks the tree looking for any
// enscribeTag node whose content array contains section-family nodes, then
// applies the nesting algorithm to that array.
//
// Algorithm: single-pass stack. For each node in a content array:
//   - Section node (depth D): pop the stack down to depth < D; add this
//     section to the current parent (or to result if stack empty); push.
//   - A book part (a chapter a part holds, #684): a tag of a higher level than every
//     section, so it ends them all and stands in the array itself, after the part's own
//     sections (the delimiter rule, #572).
//   - Non-section node: add to the innermost open section, or to result.
//
// Title extraction: the section's own content (pipe or long form, already parsed by
// remarkRecursiveContent) becomes its <section-title> (or <sub-section-title>,
// <sub-sub-section-title>) as the first child — the title rule shared with book parts,
// built by section-kinds.js titleFromOwnContent.

import { isEnscribeTag, sectionDepth } from '../lib/ast-helpers.js';
import { titleFromOwnContent, isTitledList } from '../lib/section-kinds.js';

/**
 * The depth a node opens a section at: a section's own; a titled list's, the depth of the innermost open section, or
 * the first depth when none is open, so it ends that section and stands beside it (interpreter.md §3.12, "A titled
 * list"; design-list-title-2.md, point 3); 0 for anything else.
 */
function opensAt(child, stack) {
  const depth = sectionDepth(child);
  if (depth > 0) return depth;
  if (isTitledList(child)) return stack.length > 0 ? stack[stack.length - 1].depth : 1;
  return 0;
}

/**
 * Restructure a flat array of siblings into a nested section tree.
 *
 * @param {Array} siblings - flat array of mdast / enscribeTag nodes
 * @returns {Array} nested array
 */
function nestSectionArray(siblings) {
  const result = [];
  // stack entries: { depth: number, node: enscribeTag }
  const stack = [];

  for (const child of siblings) {
    const depth = opensAt(child, stack);

    if (depth > 0) {
      // The title rule (#506, section-kinds.js): the section's own content becomes its title
      // element — an empty one when it has none — before any body is gathered.
      const titleNode = titleFromOwnContent(child);

      // Replace the section's content with just the title element; body
      // content will be appended as we encounter following siblings.
      child.content = [titleNode];

      // Pop the stack: close any open sections at this depth or deeper.
      while (stack.length > 0 && stack[stack.length - 1].depth >= depth) {
        stack.pop();
      }

      // Attach to the innermost open parent, or to the top-level result.
      if (stack.length > 0) {
        stack[stack.length - 1].node.content.push(child);
      } else {
        result.push(child);
      }

      stack.push({ depth, node: child });
    } else if (isEnscribeTag(child, 'book-part')) {
      // A chapter a part holds (#684): of a higher level than every section, it ends them all.
      stack.length = 0;
      result.push(child);
    } else {
      // Non-section content, a list of references with no title among it (a block where it is written, #1046): goes
      // into the innermost open section's body.
      if (stack.length > 0) {
        stack[stack.length - 1].node.content.push(child);
      } else {
        result.push(child);
      }
    }
  }

  return result;
}

/**
 * Recursively walk enscribeTag content trees and apply section nesting
 * wherever a content array contains section-family nodes.
 *
 * We must walk through node.content (not node.children) since
 * unist-util-visit only recurses through .children.
 *
 * @param {Array} nodes - array of sibling nodes to examine
 */
function walkAndNest(nodes) {
  for (const node of nodes) {
    if (!isEnscribeTag(node)) continue;
    const content = node.content;
    if (!content || !Array.isArray(content)) continue;

    // Recurse FIRST, into every member's content, so a container (<aside>,
    // <minipage>, <frame>, …) nested in this array nests its OWN inner sections
    // regardless of whether this array also has sibling sections (#449). Before,
    // a sibling section made this level nest-and-stop, silently leaving a
    // container's inner sections un-nested. Descending here is safe: sections are
    // still flat at this point, so a section member's content is only its parsed
    // pipe title — walkAndNest finds nothing to nest inside it.
    walkAndNest(content);

    // Then nest THIS array's direct sections, a titled list among them. The stack algorithm handles all
    // depths of the flat run in one pass; the members it absorbs into section
    // bodies keep the inner nesting the recursion above just applied.
    if (content.some(n => sectionDepth(n) > 0 || isTitledList(n))) {
      node.content = nestSectionArray(content);
    }
  }
}

/**
 * A titled list written in a line of text or in a note (inside a paragraph) cannot open a section there: it gets its
 * title element, and holds nothing after its works (interpreter.md §3.12, "A titled list"; the rule on rare combinations,
 * and the list step says so, `bibliography:title-in-line`).
 *
 * @param {Array} nodes
 * @param {boolean} inLine - whether `nodes` stand inside a paragraph
 */
function titleListsInLines(nodes, inLine) {
  for (const node of Array.isArray(nodes) ? nodes : []) {
    if (!node || typeof node !== 'object') continue;
    const here = inLine || node.type === 'paragraph';
    if (here && isTitledList(node) && node.content[0]?.tagname !== 'bibliography-title') {
      node.content = [titleFromOwnContent(node)];
      node.titleInLine = true;
    }
    titleListsInLines(node.content, here);
    titleListsInLines(node.children, here);
  }
}

/**
 * @returns {(tree: import('mdast').Root) => void}
 */
export function enscribeSectionNesting() {
  return (tree) => {
    // By this point the normalize-to-canonical gate has rewritten every
    // sigil tagname and every bare-markdown heading to its canonical
    // section / sub-section / sub-sub-section name, so the nesting
    // algorithm matches purely on canonical tagnames via sectionDepth().
    walkAndNest(tree.children ?? []);
    titleListsInLines(tree.children ?? [], false);
  };
}
