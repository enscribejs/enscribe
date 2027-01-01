// Where each tag may stand, as the vocabulary says it (notes/specs/shape-tokens.md, "Where an element sits", "What a
// holder names", "Words that are not read: opaque"; design-reader-states-1.md, branch 1). No step reads `top` and
// `named` yet: the reader's states will. Until then this test holds them against every document the project keeps
// (its fixtures, docs, examples and samples):
// each tag placed `top` or `named` stands where its place allows, so the states, once built, decline none of them.
// It also holds that the vocabulary's `opaque` and the registry's answer agree on every name the vocabulary holds.

import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VOCABULARY } from '@enscribejs/ehtml';
import { keepsWordsAsWritten } from '../src/core/dsl-registry.js';
import { buildReadingPipeline } from '../src/interpreter/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const TOKENS = new Set(['inline', 'block', 'section', 'opaque']);

/** Each name the vocabulary holds, with its entry: its own, an alias's, and each of its shorthands'. */
function entriesByName() {
  const byName = new Map(Object.entries(VOCABULARY));
  for (const entry of new Set(Object.values(VOCABULARY))) {
    for (const { shorthand } of entry.shorthand_expansions ?? []) if (!byName.has(shorthand)) byName.set(shorthand, entry);
  }
  return byName;
}

/** The tags an entry names: a contains list's names beside the kinds, its child elements, its attributes' children. */
function namesOf(entry) {
  const out = new Set();
  const shape = entry?.content?.shape;
  for (const part of Array.isArray(shape) ? shape : [shape ?? {}]) {
    if (part?.element) out.add(part.element);
    for (const c of part?.contains ?? []) if (!TOKENS.has(c)) out.add(c);
  }
  for (const def of Object.values(entry?.enscribe_attributes?.kwargs ?? {})) if (def?.lifts_to_child) out.add(def.lifts_to_child);
  return out;
}

const ownName = (entry) => entry._sourceFile.replace(/\.md$/, '');

// The documents written to show a tag where it may not stand. Each is a file, a tag and its holder.
const WRITTEN_MISPLACED = new Set([
  // A test of the warning for a document's apparatus written inside a box (article-structuring).
  'packages/enscribe/test/fixtures/document-22-apparatus-positioning.emd config aside',
  // A heading that names `<meta>` in its words: the reader takes the name for a tag.
  'packages/enscribe/test/fixtures/document-21-meta-kwargs-and-children.emd meta section',
]);

// The folders that hold the project's documents (as the register guard names its own, packages/cli/test/
// register-roundtrip.test.js): every package (its fixtures and examples), the docs, the examples, the samples and the
// repository's own tests.
const DOCUMENT_ROOTS = ['packages', 'docs-source', 'examples', 'samples', 'test'];

/** Every Enscribe file under the document folders, but installed packages and built files. */
function keptDocuments(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist') continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) keptDocuments(full, out);
    else if (name.endsWith('.emd')) out.push(full);
  }
  return out;
}

export function run() {
  const byName = entriesByName();

  // The vocabulary's opaque and the registry's answer agree on every name the vocabulary holds.
  const disagree = [];
  for (const [name, entry] of byName) {
    const opaque = (entry.content?.shape?.contains ?? []).includes('opaque');
    if (opaque !== keepsWordsAsWritten(name)) disagree.push(`${name}: vocabulary ${opaque}, registry ${keepsWordsAsWritten(name)}`);
  }
  assert.deepEqual(disagree, [], 'opaque and keepsWordsAsWritten agree');
  console.log(`PASS: vocabulary-places — the vocabulary's opaque and the registry agree on all ${byName.size} names it holds`);

  // Every tag placed top or named stands where its place allows, in every document the project keeps.
  // The regions, the outline's markers (a book's part, a glossary, a section: their words follow the marker at the top of
  // the file) and the store, whose parts the top of a file recognizes, as the reader does (READER_PLACES.namedAtTop).
  const REGIONS = ['article-front', 'article-body', 'article-back', 'book-front', 'book-body', 'book-back', 'book-part', 'glossary', 'section', 'sub-section', 'sub-sub-section', 'data'];
  const namedAtTop = new Set(REGIONS.flatMap((region) => [...namesOf(VOCABULARY[region])]));
  const found = [];
  let placed = 0;
  const files = DOCUMENT_ROOTS.flatMap((root) => keptDocuments(path.join(ROOT, root))).sort();
  for (const file of files) {
    const rel = path.relative(ROOT, file);
    const reading = buildReadingPipeline({});
    const tree = reading.runSync(reading.parse(readFileSync(file, 'utf8')));
    (function walk(node, holder) {
      const kids = [...(Array.isArray(node.content) ? node.content : node.children ?? []), ...(node.parts ?? [])];
      if (node.type === 'enscribeTag') {
        const entry = byName.get(node.tagname);
        const place = entry?.source_position;
        if (place === 'top' || place === 'named') {
          placed++;
          const tag = ownName(entry);
          const holderEntry = holder === null ? null : byName.get(holder);
          const allowed = holder === null
            ? place === 'top' || namedAtTop.has(tag)
            : holderEntry === undefined || namesOf(holderEntry).has(tag);
          if (!allowed && !WRITTEN_MISPLACED.has(`${rel} ${tag} ${holderEntry ? ownName(holderEntry) : holder}`)) {
            found.push(`${rel}: <${node.tagname}> in ${holder === null ? 'the top of the file' : `<${holder}>`}`);
          }
        }
        for (const kid of kids) walk(kid, node.tagname);
        return;
      }
      // A Markdown quotation holds what a <blockquote> holds, a list item what an <li> holds.
      const next = node.type === 'blockquote' ? 'blockquote' : node.type === 'listItem' ? 'li' : holder;
      for (const kid of kids) walk(kid, next);
    })(tree, null);
  }
  assert.deepEqual(found, [], 'each tag placed top or named stands where its place allows');
  console.log(`PASS: vocabulary-places — in ${files.length} documents, each of ${placed} tags placed top or named stands where its place allows`);
}

if (import.meta.url === `file://${process.argv[1]}`) run();
