// Chapter-granularity render parity (lazy live book rendering, L1 — #204).
//
// The engine foundation's load-bearing invariant: a chapter rendered IN ISOLATION
// via renderChapter() — concatenated across the book — is BYTE-IDENTICAL to that
// chapter's content within the full-book render. This is the parity the live lazy
// path (L2) will rely on: render only the viewed chapter, trust it equals the slice.
//
// It mirrors render-parity.test.js (the live≡static invariant) at chapter
// granularity. Expected GREEN on landing — it is a standing regression guard for an
// invariant that already holds by construction (the global runSync bakes cross-references /
// per-chapter numbering / per-chapter notes into the tree, so a <book-part> subtree
// is self-contained; renderChapter is a pure projection of it).
//
// Also exercises harvestXrefRegistry: the harvested anchor -> {number,title,type} (its title what the target is called,
// as the numbering keeps it; none for a figure with only a caption)
// is the L3 cross-chapter preview data, and a harvested number EQUALS the cross-reference
// text the full render bakes (e.g. fig:transect -> "1.1", and chapter 2's cross-
// chapter <xref> renders "figure 1.1").

import { ENSCRIBE_BOOK_PAGE } from '../src/core/file-data-keys.js';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { VFile } from 'vfile';
import {
  buildEnscribePipeline,
  assembleMasterDocument,
  harvestXrefRegistry,
  renderChapter,
} from '../src/interpreter/index.js';
import { writtenBookParts } from './written-book-parts.mjs';

const FIXTURES_DIR = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
const BOOK_DIR = join(FIXTURES_DIR, 'master-book');

// All <book-part> nodes in document order (flat for master-book; recurses for safety).
function collectBookParts(node, out = []) {
  if (node?.type === 'enscribeTag' && node.tagname === 'book-part') out.push(node);
  for (const c of node?.children ?? []) collectBookParts(c, out);
  for (const c of (Array.isArray(node?.content) ? node.content : [])) collectBookParts(c, out);
  return out;
}

function firstDiff(a, b) {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return i;
  return a.length === b.length ? -1 : n;
}

export async function run() {
  // ── the cheap GLOBAL pass: assemble + runSync (numbers + resolves cross-references, no render).
  // An explicit VFile is REQUIRED so file.data.enscribeRegistry is reachable (the
  // no-VFile path drops the registry).
  const proc = buildEnscribePipeline({});
  const file = new VFile({ path: 'master-book.emd' });
  const tree = assembleMasterDocument({
    source: readFileSync(join(BOOK_DIR, 'master-book.emd'), 'utf8'),
    readFile: (p) => readFileSync(p, 'utf8'),
    resolve: (rel) => join(BOOK_DIR, rel),
    parse: (s) => proc.parse(s),
  });
  const numbered = proc.runSync(tree, file);

  // ── (1) registry harvest — anchor -> { number, title, type } ─────────────────
  const registry = harvestXrefRegistry(numbered, file);
  {
    assert.ok(registry instanceof Map && registry.size >= 2, 'harvest returns a non-empty Map');
    assert.strictEqual(file.data.enscribeXrefRegistry, registry, 'harvest stored on file.data');
    const transect = registry.get('fig:transect');
    const browse = registry.get('fig:browse');
    // A figure with a caption and no title has no name: its harvested title is '' (a caption is no name; xref.md,
    // "Labeled element that is not numbered"; #1123).
    assert.deepStrictEqual(transect, { number: '1.1', title: '', type: 'figure', chapter: 'sec:counting-elephants' },
      'fig:transect harvested with per-chapter number, no name (a caption is none), type, and the owning chapter, by its address');
    assert.deepStrictEqual(browse, { number: '2.1', title: '', type: 'figure', chapter: 'sec:estimating-browse-pressure' },
      'fig:browse harvested as chapter 2 figure 2.1');
    console.log('PASS: L1 — cross-reference registry harvested (anchor -> {number, title, type}) from the numbered tree');
  }

  // ── the full-book render: each chapter's in-context content fragment ──────────
  // Each chapter as the book's page holds it, written from its place in the tree the compiler wrote the page from.
  const { parts: fullParts } = writtenBookParts(proc, numbered, file);
  const parts = collectBookParts(numbered);
  assert.strictEqual(parts.length, fullParts.length, 'every book-part appears once in the full render');
  assert.ok(parts.length >= 4, 'master-book has its preface + 2 chapters + appendix');

  // ── (2)+(3) per-chapter render entry + the byte-identity PROOF ────────────────
  {
    const perChapter = parts.map((part) => renderChapter(part, registry, { proc, file }));
    for (let i = 0; i < parts.length; i++) {
      if (perChapter[i] !== fullParts[i]) {
        const d = firstDiff(perChapter[i], fullParts[i]);
        const ctx = (s) => JSON.stringify(s.slice(Math.max(0, d - 60), d + 60));
        assert.fail(
          `chapter ${i}: renderChapter fragment is NOT byte-identical to the in-context fragment ` +
            `(first diff at ${d}):\n  per-chapter: …${ctx(perChapter[i])}…\n  in-context:  …${ctx(fullParts[i])}…`,
        );
      }
    }
    console.log(`PASS: L1 — each of ${parts.length} chapters renders byte-identically to its in-context fragment`);

    assert.strictEqual(perChapter.join(''), fullParts.join(''),
      'concatenated per-chapter renders == concatenated full-render chapter content (byte-identical)');
    console.log('PASS: L1 — concatenated per-chapter render is byte-identical to the full-book chapter content');
  }

  // ── (4) consistency: the registry number IS the cross-reference text the render bakes ─
  {
    const ch2 = renderChapter(parts[2], registry, { proc, file }); // "Estimating Browse Pressure"
    assert.ok(/<a href="#fig:transect" class="xref">figure 1\.1<\/a>/.test(ch2),
      'chapter 2 cross-chapter <xref> renders "figure 1.1" (resolved from the registry in the global pass)');
    assert.strictEqual(registry.get('fig:transect').number, '1.1',
      'the harvested registry number equals the cross-reference display number — one source of truth');
    console.log('PASS: L1 — harvested registry number == the baked cross-reference text (consistent)');
  }

  // ── (4) a titled list of references at the book's level stands in a part of its own, of the type bibliography (#764, #994;
  //    interpreter.md, "Book placement": only a titled list the main file writes makes such a part):
  //    the part's fragment, the list and the words after it, is its slice of the full render, in <book-back> (the
  //    book's list at the end) and in <book-body> (between two chapter files).
  {
    const LIB = '<data>\n<library format=bibtex>\n@book{otter2020, author = {Rivera, Ana}, title = {Otters at Night}, publisher = {River Press}, year = {2020}}\n'
      + '@book{heron2019, author = {Okafor, Ben}, title = {Herons by Day}, publisher = {Marsh Books}, year = {2019}}\n</library>\n</data>';
    const files = { 'c1.emd': '<meta type=book-part>\n<title | One>\n</meta>\n\nOtters fish <cite @otter2020>.\n', 'c2.emd': '<meta type=book-part>\n<title | Two>\n</meta>\n\nHerons wade <cite @heron2019>.\n' };
    const books = {
      // The main file writes the book's titled list after the last chapter file (in a book in one file it would be the
      // last chapter's text).
      'the book\'s list at the end': (p) => assembleMasterDocument({ source: `<meta type=book>\n<title | B>\n</meta>\n\n<chapter src=c1.emd />\n\n<chapter src=c2.emd />\n\n<bibliography | References>\n\n${LIB}`, readFile: (f) => files[f], resolve: (r) => r, parse: (src) => p.parse(src) }),
      'a list between two chapter files': (p) => assembleMasterDocument({ source: `<meta type=book>\n<title | B>\n</meta>\n\n<chapter src=c1.emd />\n\n<bibliography | References>\n\n<chapter src=c2.emd />\n\n${LIB}`, readFile: (f) => files[f], resolve: (r) => r, parse: (src) => p.parse(src) }),
      'a list between two chapter files, with words after it': (p) => assembleMasterDocument({ source: `<meta type=book>\n<title | B>\n</meta>\n\n<chapter src=c1.emd />\n\n<bibliography | References>\n\nA closing paragraph.\n\nAnd one more.\n\n<chapter src=c2.emd />\n\n${LIB}`, readFile: (f) => files[f], resolve: (r) => r, parse: (src) => p.parse(src) }),
    };
    for (const [label, make] of Object.entries(books)) {
      const p = buildEnscribePipeline({});
      const f = new VFile({ path: 'book.emd' });
      const n = p.runSync(make(p), f);
      // The part, by its type.
      const lists = collectBookParts(n).filter((part) => part.kwargs?.type === 'bibliography');
      // Written as the book's pages are (ENSCRIBE_BOOK_PAGE): a page's lists stand in its frame (written-book-parts.mjs).
      f.data[ENSCRIBE_BOOK_PAGE] = true;
      const full = String(p.stringify(n, f)).match(/<book-part book-part-type="bibliography"[\s\S]*?<\/book-part>/g) ?? [];
      delete f.data[ENSCRIBE_BOOK_PAGE];
      assert.strictEqual(lists.length, 1, `${label}: one part of the type bibliography`);
      assert.strictEqual(renderChapter(lists[0], harvestXrefRegistry(n, f), { proc: p, file: f, numbered: n }), full[0], `${label}: the part's fragment is its slice of the full render`);
    }
    console.log('PASS: L1 — the part that holds a book\'s list, with the words after it, renders byte-identically to its in-context fragment (#764, #994)');
  }

  console.log('All chapter-granularity render-parity (L1) checks passed.');
}
