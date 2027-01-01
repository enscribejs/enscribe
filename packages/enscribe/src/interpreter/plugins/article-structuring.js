// Phase 2 — Article structuring plugin.
//
// Reads the top-level mdast content and wraps it in the eHTML article
// structure: <article> > <article-front> + <article-body> + <article-back>.
//
// Document type detection (via <meta type=...>):
//   - type=article (default, or absent)  → handled here → wrapped in <article>
//   - type=book                          → skipped silently: enscribeBookStructuring, which runs first,
//                                          wrapped it (a warning only if it did not: a safety net; #618)
//   - No <meta> at all                   → article-shaped by default
//
// Title promotion: <title> inside <meta> becomes <article-title>;
//                  <subtitle> inside <meta> becomes <article-subtitle>.
//   Both elements stay inside <meta> after promotion.
//
// No <article> from the author: every one written is shown as typed (title-block.js; reply 42-106), so the structuring
//   makes the one <article> of an article from its <meta>.
//
// Region classification for slice 1:
//   front  → <meta> (if present)
//   body   → everything that is not <meta> and not back-matter, and not a
//             bare <article> short-form tag, and not a <data> root sibling
//   back   → <config>, <bibliography>, <note-list> (often empty)
//   root siblings → <data> (citation data blocks; live at root, not inside article)
//
// The three regions are emitted only when they have content. Empty regions
// are suppressed entirely. This matches the plugin-pipeline.md contract.

import { makeTag } from '../../core/tag.js';
import { aOrAn } from '../../core/a-or-an.js';
import { isEnscribeTag, findTag } from '../lib/ast-helpers.js';
import { ENSCRIBE_DOC_TYPE } from '../../core/file-data-keys.js';
// #100: an article `<appendix>` lowers (at the gate) to the same
// `<book-part book-part-type="appendix">` the book uses. We reuse the book-side
// body absorption + title promotion, then route the appendix to <article-back>.
import {
  assembleBookPartContents,
  restructureBookPart,
  isBookPartTag,
  bookPartType,
} from './book-structuring.js';
// Tags that belong in <article-back> — the single source of truth shared with
// book-structuring (which routes the same set into <book-back>).
import { BACK_MATTER_TAGS, listStandsInBody, takeOutConfiguration } from '../lib/back-matter.js';
// Apparatus tags (the single source — F13). The suppressed subset is derived there.
import { APPARATUS_TAGS } from '../lib/apparatus-allowlists.js';
import { tagnamesInCategory } from '../lib/vocab-categories.js';
import { markMadeFrom } from '../../core/emd-from.js';

// The structural containers a document is wrapped IN — the region wrappers
// (article/book -front/-body/-back) and the document containers (article, book,
// book-part). book-structuring runs BEFORE this plugin, so for a book the tree
// is ALREADY wrapped when the apparatus walk below runs; an apparatus tag that
// book-structuring correctly ROUTED into <book-front> / <book-back> / a
// <book-part>'s own <meta> is at a legitimate document edge, not mid-body. The
// walk treats these containers as TRANSPARENT (recurse with the at-edge
// sentinel) so it flags only apparatus tags inside genuine body content
// (a <section>, an <aside>, …) — which are still mis-placed. Single-sourced
// from the vocab categories so a renamed region/container can't drift it.
const STRUCTURAL_CONTAINERS = new Set([
  ...tagnamesInCategory('structural-regions'),   // article/book -front/-body/-back
  ...tagnamesInCategory('document-containers'),   // article, book, book-part
]);

// <data> is NOT in BACK_MATTER_TAGS. It lives at root level as a sibling of
// <article>, because it is a data-only block (citation registry) processed by
// the library-load plugin — not document content rendered inside <article>.
function isBackMatter(node) {
  return isEnscribeTag(node) && BACK_MATTER_TAGS.has(node.tagname);
}

// Apparatus tags — document-apparatus, not body content. Per the apparatus-
// tag positioning principle (DESIGN.md §"Apparatus-tag positioning"), these
// belong at the document edges (typically <meta> at start, the rest at end),
// never mid-body inside another tag's content.
//
// <library> is included even though it is typically nested inside <data> —
// the position check below treats <data> as transparent for <library>'s
// purposes (a <library> inside <data> is correctly placed). APPARATUS_TAGS is
// imported from lib/apparatus-allowlists.js (the single source — F13).

/**
 * Recursively walk enscribeTag content arrays looking for apparatus tags
 * mid-body. An apparatus tag at root (handled by the partition below) or
 * nested inside <data> (legitimate — <library> sits in <data>) is fine; an
 * apparatus tag inside any *other* content is a positioning warning.
 *
 * Informative diagnostic only — the document still renders (per the always-
 * renders pattern). Hardening to an error is a separate one-line ruling.
 */
function warnMisplacedApparatus(nodes, file, parentTagname /* null at root */) {
  for (const node of (nodes ?? [])) {
    if (!isEnscribeTag(node)) continue;
    // At root (parentTagname === null), apparatus tags are correctly placed;
    // the partition below assigns them to front / back / data-siblings as
    // appropriate. Skip the warning for root-level apparatus tags.
    // Inside <data>, a nested <library> (or other apparatus tag) is legitimate.
    if (parentTagname !== null && parentTagname !== 'data' && APPARATUS_TAGS.has(node.tagname)) {
      file?.message?.(
        `<${node.tagname}> is a document-apparatus tag and belongs at the document edges ` +
        `(typically <meta> at the start, <config>/<data>/<library> at the end). ` +
        `Mid-body placement (inside <${parentTagname}>) is wrong — the structural plugin ` +
        `cannot route this tag to its correct region. The document still renders, but the ` +
        `apparatus tag is silently ignored at its mis-placed position.`,
        node,
        'article-structuring:apparatus-tag-mid-body',
      );
    }
    // Recurse into the node's content. Skip opaque content (no nested
    // enscribeTag nodes live there). A structural container (a region wrapper
    // or document container book-structuring produced) is TRANSPARENT: its
    // direct apparatus children are at a document edge, so recurse with the
    // at-edge sentinel (null) rather than the container's own tagname.
    if (Array.isArray(node.content) && !node.isOpaqueContent) {
      const childParent = STRUCTURAL_CONTAINERS.has(node.tagname) ? null : node.tagname;
      warnMisplacedApparatus(node.content, file, childParent);
    }
  }
}

/**
 * Promote <title> and <subtitle> inside <meta>.content to <article-title>
 * and <article-subtitle>. The elements are mutated in place; they remain
 * inside <meta>.
 */
function promoteTitles(metaNode) {
  const content = metaNode.content ?? [];
  for (const child of content) {
    if (!isEnscribeTag(child)) continue;
    if (child.tagname === 'title') {
      child.tagname = 'article-title';
    } else if (child.tagname === 'subtitle') {
      child.tagname = 'article-subtitle';
    }
  }
}

/**
 * @returns {(tree: import('mdast').Root) => void}
 */
/** What the run says of a part other than an appendix in an article, at the tag. */
export const PART_IN_AN_ARTICLE_RULE = 'article-structuring:book-part-in-article';
const partInAnArticle = (kind) => `book-part — not read in an article; shown as typed. Only a book holds ${aOrAn(kind)} ${kind}: <meta book>.`;

/**
 * A <book-part> an article does not hold, as the reader shows a tag it does not read (shorthand-syntax.md, "What each
 * place reads"): as written in the file, a text marked shown as typed in a paragraph. Written with a bar, the whole tag.
 * Written long, its opener, then what it still holds, which is the article's words, then its closing tag, each tag as
 * typed; where the gate has taken its words out after it (a part closed around text, whose closing tag it says is
 * ignored), it holds nothing, and its opener alone is shown. The node's own constructs say where its words are. No word
 * is lost. The run says it once, at the tag.
 */
function partShownAsTyped(node, file) {
  const kind = bookPartType(node);
  file?.message?.(partInAnArticle(kind), node, PART_IN_AN_ARTICLE_RULE);
  const source = typeof file?.value === 'string' ? file.value : String(file?.value ?? '');
  const start = node.position?.start?.offset;
  const end = node.position?.end?.offset;
  const slice = (from, to) => (source && from != null && to != null ? source.slice(from, to).trim() : '');
  const typed = (value) => ({ type: 'paragraph', children: [{ type: 'text', value, data: { shownAsTyped: true } }], position: node.position });
  const words = node.form === 'long' ? node.constructs?.find((c) => c.kind === 'words') : null;
  if (!words) return [typed(slice(start, end) || `<book-part type=${kind}>`)];
  const held = Array.isArray(node.content) ? node.content : [];
  const closer = held.length ? slice(words.end.offset, end) : '';
  return [typed(slice(start, words.start.offset)), ...held, ...(closer ? [typed(closer)] : [])];
}

export function enscribeArticleStructuring() {
  return (tree, file) => {
    const children = tree.children ?? [];

    // Apparatus-tag positioning check: warn (informatively) on any
    // <meta>/<config>/<data>/<library> found mid-body. Runs before the
    // partition below, so the warning fires regardless of whether the
    // misplaced tag gets routed anywhere coherent.
    warnMisplacedApparatus(children, file, null);

    // Phase 4 slice 4a (2026-05-29): if enscribeBookStructuring already
    // wrapped the tree in <book>, the root will contain that
    // wrapper instead of a flat list of meta + body. Detect and skip
    // silently. Same disposition for the original warn-and-skip case
    // (was: warn on <meta type=book> at root) — book-structuring now
    // handles those upstream.
    //
    // #100: in an ARTICLE an appendix book-part is exempt — `<appendix>` lowers
    // to `<book-part book-part-type="appendix">` at root, and that is article
    // content this plugin must structure (into <article-back>), not a sign that
    // book-structuring ran. In a book every root wrapper is book-structuring's
    // (#618; interpreter.md §3.3, "An appendix at the root"): the document's class,
    // resolved once upstream (enscribeDocTypeResolve → file.data), says which. Any
    // other root <book-part> in an article is shown as typed below, and the article is
    // made as any article (reply 112 to session 42).
    const docType = file?.data?.[ENSCRIBE_DOC_TYPE] ?? 'article';
    const bookDocument = docType === 'book';
    // A <book> at the root is the one book-structuring made: one an author writes is words, which no place reads
    // (source_position: none).
    const bookRoot =
      children.some((c) => isEnscribeTag(c, 'book')) || (bookDocument && children.some((c) => isBookPartTag(c)));
    if (bookRoot) {
      return; // already structured by enscribeBookStructuring
    }

    // The <meta>, whose title and subtitle are promoted below.
    const metaNode = findTag(children, 'meta');

    if (bookDocument) {
      // Defensive: should be unreachable post-book-structuring. Keep the
      // warn-and-skip as a safety net for the case where book-structuring
      // somehow didn't fire (e.g. a future test that disables it).
      file?.message?.(`document type "${docType}" is not handled by enscribeArticleStructuring; skipping structural wrapping`,
        metaNode ?? undefined, 'article-structuring:doc-type-skipped');
      return; // out of scope for this plugin
    }

    if (docType === 'website') {
      // #246 S1: a website is structured by enscribeWebsiteStructuring (which builds a
      // nav model on file.data); it gets NO <article> wrapper. Without this guard the
      // non-book fall-through would wrap a website as a plain <article> — the silent
      // mis-render this slice closes.
      return;
    }

    // Promote <title> / <subtitle> inside <meta> to article-scoped names.
    if (metaNode) {
      promoteTitles(metaNode);
    }

    // An article holds an appendix part and no other (interpreter.md, "A part other than an appendix in an article"): a
    // <book-part> of another kind at its root is shown as typed where it stands, and said; the words after it are the
    // article's. The reader does not know the document's kind, so this step answers it, in the reader's form.
    for (let i = 0; i < children.length; i++) {
      const node = children[i];
      if (!isBookPartTag(node) || bookPartType(node) === 'appendix') continue;
      children.splice(i, 1, ...partShownAsTyped(node, file));
    }

    // #578: a settings block is in no region — taken out before the partition (so it is never back
    // matter and ends nothing), and set at root after <article>.
    const { configuration, rest: content } = takeOutConfiguration(children);

    // Partition children into front, body, back, and root siblings.
    const frontContent = metaNode ? [metaNode] : [];
    const bodyContent = [];
    const backContent = [];
    const dataSiblings = []; // <data> nodes: stay at root, outside <article>

    // #100: an article `<appendix>` lowered (at the gate) to
    // `<book-part book-part-type="appendix">`. Gather each appendix's following
    // sections into it (reusing the book-side body absorption), so the partition
    // routes the whole appendix — promoted title + body — to <article-back>. A
    // strict no-op when the article has no appendix, so non-appendix articles are
    // byte-identical.
    const hasAppendix = content.some(
      (n) => isBookPartTag(n) && bookPartType(n) === 'appendix',
    );
    const items = hasAppendix ? assembleBookPartContents(content, metaNode) : content;

    // A list of references stands where its author wrote it (#521): the one statement (lib/back-matter.js
    // listStandsInBody) says whether it is in the body, where section nesting gives it a section of its own.
    const isAppendix = (node) => isBookPartTag(node) && bookPartType(node) === 'appendix';
    for (const [i, node] of items.entries()) {
      if (node === metaNode) continue; // goes to front
      if (isEnscribeTag(node, 'data')) {
        dataSiblings.push(node); // extracted to root level
      } else if (isBookPartTag(node) && bookPartType(node) === 'appendix') {
        restructureBookPart(node); // promote the pipe title → <book-part-title>
        backContent.push(node); // article appendices live in <article-back>
      } else if (isEnscribeTag(node, 'bibliography') && listStandsInBody(items, i, isAppendix)) {
        bodyContent.push(node);
      } else if (isBackMatter(node)) {
        backContent.push(node);
      } else {
        bodyContent.push(node);
      }
    }

    // Build region nodes. Only emit a region when it has content — empty
    // regions add no semantic value and produce visual noise in the output.
    const regions = [];
    if (frontContent.length > 0) regions.push(makeTag('article-front', frontContent));
    if (bodyContent.length  > 0) regions.push(makeTag('article-body',  bodyContent));
    if (backContent.length  > 0) regions.push(makeTag('article-back',  backContent));

    // Build the <article> wrapper.
    // The root of a document read from HTML carries its link on the tree's root (ehtml-spelling.md, "The link").
    const article = markMadeFrom(makeTag('article', regions), tree);

    // Replace the root's children: article first, then <data> siblings, then the configuration.
    // <data> nodes live at root level (outside <article>) so the library-load
    // plugin can find them by walking tree.children directly; <config> is in no region (#578).
    tree.children = [article, ...dataSiblings, ...configuration];
  };
}
