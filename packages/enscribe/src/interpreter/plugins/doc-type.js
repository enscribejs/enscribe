// Slice A: resolve the document class ONCE, before the structuring plugins.
//
// `<meta type>` declares the document class (article / book / book-part / website). It used to be
// read ad-hoc at three sites as `metaNode?.kwargs?.type ?? 'article'` with no validation
// — an *explicitly-set* unknown type (`slides`, a typo) silently rendered as an article,
// no diagnostic. This plugin resolves it once: find `<meta>`, read `type`, validate it
// against the set `meta.md` declares, warn + fall back to `article` on an explicit
// unknown, and store the result on `file.data[ENSCRIBE_DOC_TYPE]`. The structuring
// plugins (and the gate's book-context detection) consume that resolved value; the
// `<book>` / `<article>` wrapper they build is the derived artifact every downstream
// consumer (numbering, ToC, JATS export) keys off.
//
// Absent `<meta type>` is the normal article case → silent `article`, no warning. This
// runs BEFORE enscribeNormalizeToCanonical (which reads the class to gate book-part
// shorthand expansion), so the resolved value is on `file.data` for every later reader.

import { classifyDocType, DOC_TYPES, DEFAULT_DOC_TYPE } from '../lib/classify-doc-type.js';
import { ENSCRIBE_DOC_TYPE } from '../../core/file-data-keys.js';

/** The run warning of an unknown document type, which the page's mark says it carries. */
const UNKNOWN_TYPE_RULE = 'doc-type-resolve:unknown-type';

// The classification RULE (find `<meta>`, read `type`, validate against the vocab-declared set, fall
// back to the default) + the declared set / default now live in the ONE shared home,
// classify-doc-type.js (1-C from #316), which every other site uses too. This plugin keeps the two
// things that are plugin-specific: the explicit-unknown DIAGNOSTIC and the `file.data` write.

/**
 * Resolve the document class from `<meta type>` exactly once, onto
 * `file.data[ENSCRIBE_DOC_TYPE]`. Delegates the rule to the shared classifier; owns the warning.
 *
 * @returns {(tree: import('mdast').Root, file: import('vfile').VFile) => void}
 */
export function enscribeDocTypeResolve() {
  return function docTypeResolve(tree, file) {
    const { type, raw, known, metaNode } = classifyDocType(tree);
    if (raw != null && !known) {
      // An explicit, undeclared type (`slides`, `dashboard`, a typo): warn and fall back to the
      // default (the classifier already did the fallback). Mirrors the book-part-type validator.
      // Quoted as written: `<meta slides>`, or `<meta type="slides">`.
      const written = (metaNode?.positional ?? []).includes(raw) ? `<meta ${raw}>` : `<meta type="${raw}">`;
      file?.message?.(
        `${written}: unknown document type — expected one of: ` +
          `${[...DOC_TYPES].join(', ')}. Rendering as ${DEFAULT_DOC_TYPE}.`,
        metaNode,
        UNKNOWN_TYPE_RULE,
      );
      // A document's type is no setting: a mistyped one is a mistake in the content, and owes both channels
      // (principles.md, "A bad setting is warned about only"; #586). The page's mark stands first in its text, after the
      // <meta>, in the parser's error node, drawn `??…??` and said only above (`warnedAs`).
      const at = tree.children.indexOf(metaNode);
      const mark = { type: 'enscribeTagError', source: written, error: `unknown document type — rendered as ${DEFAULT_DOC_TYPE === 'article' ? 'an' : 'a'} ${DEFAULT_DOC_TYPE}; a document's type is one of ${[...DOC_TYPES].join(', ')}`, warnedAs: UNKNOWN_TYPE_RULE };
      tree.children.splice(at + 1, 0, { type: 'paragraph', children: [mark] });
    }
    if (file?.data) file.data[ENSCRIBE_DOC_TYPE] = type;
    // (#300/#299 slice 1) The page-slug is no longer exposed here: the dead `ENSCRIBE_PAGE_SLUG`
    // derivation (set, read by nobody) was retired in favour of the one namer of a site's pages
    // (settlePageNames, master-document/live-website.js), which both sites ask.
  };
}
