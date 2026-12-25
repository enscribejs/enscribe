// #408 — the universal child-relative src rebase (master-document.md §Path resolution), and #625 — a name from `/`.
//
// The ratified rule: relative paths in a child document resolve against the CHILD's own
// directory, recursively — one rule for every sourced form, matching the LaTeX \input
// intuition. The assembler stamps each structure marker with its child's directory
// (`_srcDir`, assemble.js); this pass walks the assembled tree's flat siblings tracking
// the current base, and prefixes every relative `src` kwarg in that child's subtree so
// the build's single master-relative resolve (assetsDir = masterDir / the master URL)
// finds the child's assets.
//
// A name that starts with `/` starts at the project's root (#625; master-document.md, "One spelling"), wherever it
// is written — in the master's own text as in a child's — and whether a tag names a file it shows (`src`) or one it
// links to (`href`). It is spelled from the place the page is written: the master's folder, except for a website's
// page that its build places elsewhere (file.data[ENSCRIBE_PAGE_ROOT]; else ENSCRIBE_PROJECT_ROOT, '' when unset).
// Each name so written is recorded with its name from the project's root (ENSCRIBE_NAMES_FROM_THE_TOP), so whoever
// reads or copies it takes the file from the project's folder (lib/named-files.js; a website's build).
//
// Universal by construction: ANY tag's `src` kwarg — no tag alternation to extend (the
// regex-alternation trap #408 named). Only kwargs are touched, never content strings, so
// opaque bodies (code, math, data) and syntax examples cannot be corrupted; the hoisted
// <data> block keeps its own string-level rebase in assemble.js (its content is an opaque
// string end to end), and a name from `/` in a master's own <data> is spelled by its reader.
// Skipped values: URL schemes (and `//host/…`), in-page `#anchors`, and `@id` store references
// (resolved from the document store, not the filesystem). Markdown's links and pictures are not
// read at all (shorthand-syntax.md), so a tag's kwargs are every name there is.
//
// A tree with no stamped markers and no name from `/` (most documents) is a no-op — output
// byte-identical by construction.

import { isEnscribeTag } from '../lib/ast-helpers.js';
import { joinPath, fromTheTop } from '../../core/paths.js';
import { ENSCRIBE_PROJECT_ROOT, ENSCRIBE_PAGE_ROOT, ENSCRIBE_NAMES_FROM_THE_TOP } from '../../core/file-data-keys.js';

const NON_REBASABLE = /^(?:[a-z][a-z0-9+.-]*:|\/|@|#)/i;

function rebaseSubtree(node, dir, fromTop) {
  if (!node || typeof node !== 'object') return;
  // A hoisted <data> block was already rebased at assembly time (assemble.js's
  // string-level rewrite, before the recursive parser structured its content) —
  // descending here would rebase its srcs a second time.
  if (isEnscribeTag(node, 'data')) return;
  if (isEnscribeTag(node) && node.kwargs) {
    let kwargs = node.kwargs;
    for (const key of ['src', 'href']) {
      const value = kwargs[key];
      if (typeof value !== 'string' || value === '') continue;
      let name = value;
      if (fromTheTop(value)) name = fromTop(value);                                      // #625
      else if (key === 'src' && dir && !NON_REBASABLE.test(value)) name = joinPath(dir, value);   // the one spelling (core/paths.js)
      if (name !== value) kwargs = { ...kwargs, [key]: name };
    }
    node.kwargs = kwargs;
  }
  if (Array.isArray(node.content)) for (const c of node.content) rebaseSubtree(c, dir, fromTop);
  if (Array.isArray(node.children)) for (const c of node.children) rebaseSubtree(c, dir, fromTop);
}

/**
 * @returns {(tree: import('mdast').Root, file?: import('vfile').VFile) => void}
 */
export function enscribeSrcRebase() {
  return (tree, file) => {
    const data = file?.data ?? {};
    const root = data[ENSCRIBE_PAGE_ROOT] ?? data[ENSCRIBE_PROJECT_ROOT] ?? '';
    const written = data[ENSCRIBE_NAMES_FROM_THE_TOP] instanceof Map ? data[ENSCRIBE_NAMES_FROM_THE_TOP] : new Map();
    const fromTop = (value) => {
      const name = joinPath('', value, root);
      written.set(name, joinPath('', value));
      return name;
    };
    for (const node of tree.children ?? []) {
      // The assembler stamps each top-level child-body node with its child's
      // directory (flat-dir children are left unstamped — a no-op rebase).
      // Master-authored content carries no stamp and stays master-relative.
      rebaseSubtree(node, typeof node?._srcDir === 'string' ? node._srcDir : '', fromTop);
    }
    if (written.size > 0 && file?.data) file.data[ENSCRIBE_NAMES_FROM_THE_TOP] = written;
  };
}
