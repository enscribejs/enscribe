// A book's parts as its page holds them, for the tests that compare a chapter's own page with it: the book run whole, the
// tree the compiler writes it from asked for (ENSCRIBE_WRITTEN_TREE), and each book part of the book's front, body and
// back, in that order, written from its place in that tree with the compiler's own writer. Nothing reads the written
// page back.
import { ENSCRIBE_WRITTEN_TREE } from '../src/core/file-data-keys.js';
import { findPageLayout } from '../src/interpreter/lib/page-layout.js';
import { writePage } from '../src/interpreter/lib/page-writer.js';

const childrenNamed = (node, name) => (node?.children ?? []).filter((c) => c.type === 'element' && c.tagName === name);

/**
 * The page the book is written as, and each book part of its body, written.
 * @param {object} proc - the pipeline
 * @param {object} tree - the book's run tree
 * @param {import('vfile').VFile} file - its run's file
 * @returns {{ html: string, parts: string[] }}
 */
export function writtenBookParts(proc, tree, file) {
  const asked = {};
  file.data[ENSCRIBE_WRITTEN_TREE] = asked;
  let html;
  try { html = String(proc.stringify(tree, file)); } finally { delete file.data[ENSCRIBE_WRITTEN_TREE]; }
  const [main] = childrenNamed(findPageLayout(asked.tree), 'main');
  const [book] = childrenNamed(main, 'book');
  const regions = (book?.children ?? []).filter((c) => c.type === 'element' && ['book-front', 'book-body', 'book-back'].includes(c.tagName));
  return { html, parts: regions.flatMap((region) => childrenNamed(region, 'book-part')).map(writePage) };
}
