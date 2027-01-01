// Master-document multi-file build (#190).
//
// Proves the end-to-end path: parse a master document, load + parse its `src`
// structure children, assemble them into ONE tree in document order, and render
// via the existing pipeline. The pipeline structures the assembled tree per the
// master's `<meta type>` — an `<article>` (the `<section src>` masters below) or a
// `<book>` with front/body/back regions (the `<chapter src>` / `<preface src>` /
// `<appendix src>` book master, Slice B). Cross-file numbering and cross-references
// resolve over the one assembled tree; per-chapter numbering falls out for books.
// Deferred: the placement of a master-scope <toc>. (Cross-file citations and the <bibliography>
// and <endnotes> markers are built, and checked below; a website is static-website.test.js's.)
import assert from 'node:assert';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { VFile } from 'vfile';
import { buildEnscribePipeline, assembleMasterDocument } from '@enscribejs/enscribe';
import { renderArticleFile, assembleAndNumber } from '../src/render-document.js';
import { enscribeToJats } from '../src/jats-export/index.js';
import { run } from '../src/cli.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
// The multi-file fixtures live in the canonical enscribe rendered-fixture home
// (packages/enscribe/test/fixtures), shared with render-fixtures.js and the
// browser master-document test; reach across the monorepo to them.
const ENSCRIBE_FIXTURES = join(__dirname, '..', '..', 'enscribe', 'test', 'fixtures');
const MASTER_DIR = join(ENSCRIBE_FIXTURES, 'master');
const XREF_DIR = join(ENSCRIBE_FIXTURES, 'master-xref');
const BOOK_DIR = join(ENSCRIBE_FIXTURES, 'master-book');

function renderMaster() {
  const proc = buildEnscribePipeline({});
  const tree = assembleMasterDocument({
    source: readFileSync(join(MASTER_DIR, 'master.emd'), 'utf8'),
    readFile: (p) => readFileSync(p, 'utf8'),
    resolve: (rel) => join(MASTER_DIR, rel),
    parse: (s) => proc.parse(s),
  });
  return proc.stringify(proc.runSync(tree));
}

// Slice 2 (#190): the cross-file fixture — three `<section src>` children
// carrying figures, sections, and cross-references that point ACROSS file
// boundaries. Captures the assembler diagnostics so the test can assert the
// well-formed master assembles cleanly.
function renderXref() {
  const proc = buildEnscribePipeline({});
  const warnings = [];
  const tree = assembleMasterDocument({
    source: readFileSync(join(XREF_DIR, 'master-xref.emd'), 'utf8'),
    readFile: (p) => readFileSync(p, 'utf8'),
    resolve: (rel) => join(XREF_DIR, rel),
    parse: (s) => proc.parse(s),
    warn: (m) => warnings.push(m),
  });
  return { html: proc.stringify(proc.runSync(tree)), warnings };
}

// Slice B (#190): the multi-file BOOK master — a `<meta type=book>` master whose
// children are book-part `src` entries (`<preface src>`, two `<chapter src>`, an
// `<appendix src>`). The assembler resolves them exactly as it does `<section src>`;
// the pipeline then structures the assembled tree as a `<book>` with front/body/back.
// Proves: book detection survives assembly, parts route by type, and per-chapter
// numbering + cross-chapter cross-references resolve over the one assembled tree.
function renderBookMaster() {
  const proc = buildEnscribePipeline({});
  const warnings = [];
  const tree = assembleMasterDocument({
    source: readFileSync(join(BOOK_DIR, 'master-book.emd'), 'utf8'),
    readFile: (p) => readFileSync(p, 'utf8'),
    resolve: (rel) => join(BOOK_DIR, rel),
    parse: (s) => proc.parse(s),
    warn: (m) => warnings.push(m),
  });
  return { html: proc.stringify(proc.runSync(tree)), warnings };
}

// Slice 3 (#190): the cross-file CITATION registry merge. assetsDir must be set so a
// `<library src>` resolves (the helpers above pass `{}` because their fixtures have no
// library src; a copy-paste that forgets assetsDir here silently yields cite-error).
const BIB_DIR = join(ENSCRIBE_FIXTURES, 'master-bib');
const BIB_CHILD_DIR = join(__dirname, 'fixtures', 'master-bib-child');

// (a) the EXISTING master-bib fixture — a child cites the MASTER's <library src>. Its
// golden showed resolved cross-file cites but no test asserted on it (a coverage gap).
// references.bib lives in fixtures/assets/, so assetsDir points there.
function renderBibMaster() {
  const proc = buildEnscribePipeline({ assetsDir: join(ENSCRIBE_FIXTURES, 'assets') });
  const warnings = [];
  const tree = assembleMasterDocument({
    source: readFileSync(join(BIB_DIR, 'master-bib.emd'), 'utf8'),
    readFile: (p) => readFileSync(p, 'utf8'),
    resolve: (rel) => join(BIB_DIR, rel),
    parse: (s) => proc.parse(s),
    warn: (m) => warnings.push(m),
  });
  return { html: proc.stringify(proc.runSync(tree)), warnings };
}

// (b) the NEW behavior — a CHILD's OWN <library> merges project-wide: intro.emd has an
// inline library; sub/methods.emd has a `<library src>` in a SUBDIRECTORY. assetsDir is the
// master's own dir (the real CLI's contract, cli.js), so the child src — rewritten
// master-relative by the assembler — resolves from its subdir.
function renderBibChild() {
  const proc = buildEnscribePipeline({ assetsDir: BIB_CHILD_DIR });
  const warnings = [];
  const tree = assembleMasterDocument({
    source: readFileSync(join(BIB_CHILD_DIR, 'master.emd'), 'utf8'),
    readFile: (p) => readFileSync(p, 'utf8'),
    resolve: (rel) => join(BIB_CHILD_DIR, rel),
    parse: (s) => proc.parse(s),
    warn: (m) => warnings.push(m),
  });
  return { html: proc.stringify(proc.runSync(tree)), warnings };
}

// Per-chapter split_bib (#190): a multi-file BOOK where each chapter ends with a
// <bibliography> (its own cited refs) and a book-level <bibliography> lists those of both.
const BIB_BOOK_DIR = join(__dirname, 'fixtures', 'master-bib-book');
function renderBibBook() {
  const proc = buildEnscribePipeline({ assetsDir: BIB_BOOK_DIR });
  const warnings = [];
  const tree = assembleMasterDocument({
    source: readFileSync(join(BIB_BOOK_DIR, 'master.emd'), 'utf8'),
    readFile: (p) => readFileSync(p, 'utf8'),
    resolve: (rel) => join(BIB_BOOK_DIR, rel),
    parse: (s) => proc.parse(s),
    warn: (m) => warnings.push(m),
  });
  return { html: proc.stringify(proc.runSync(tree)), warnings };
}

// Cross-file embedded-asset merge (#190 slice 2): a BOOK where an embedded PNG asset is
// declared in chapter 1's <data> and referenced cross-chapter from chapter 2, plus a
// duplicate id declared in both chapters (last-wins + a visible collision flag).
const ASSET_BOOK_DIR = join(__dirname, 'fixtures', 'master-asset-book');
function renderAssetBook() {
  const proc = buildEnscribePipeline({ assetsDir: ASSET_BOOK_DIR });
  const warnings = [];
  const tree = assembleMasterDocument({
    source: readFileSync(join(ASSET_BOOK_DIR, 'master.emd'), 'utf8'),
    readFile: (p) => readFileSync(p, 'utf8'),
    resolve: (rel) => join(ASSET_BOOK_DIR, rel),
    parse: (s) => proc.parse(s),
    warn: (m) => warnings.push(m),
  });
  const file = new VFile();   // the run's record, for what the engine says of the book
  return { html: proc.stringify(proc.runSync(tree, file), file), warnings, said: file.messages.map((m) => String(m.reason)) };
}

// Cross-file EXTERNAL asset (#190 slice 3): a BOOK where an external <fig #id src=…> is declared
// in a subdirectory chapter (so its src is rebased master-relative on assembly) and referenced
// from another chapter — resolving to a plain <img src="<master-relative path>">.
const ASSET_EXT_DIR = join(__dirname, 'fixtures', 'master-asset-ext');
function renderAssetExtBook() {
  const proc = buildEnscribePipeline({ assetsDir: ASSET_EXT_DIR });
  const warnings = [];
  const tree = assembleMasterDocument({
    source: readFileSync(join(ASSET_EXT_DIR, 'master.emd'), 'utf8'),
    readFile: (p) => readFileSync(p, 'utf8'),
    resolve: (rel) => join(ASSET_EXT_DIR, rel),
    parse: (s) => proc.parse(s),
    warn: (m) => warnings.push(m),
  });
  return { html: proc.stringify(proc.runSync(tree)), warnings };
}

// The <endnotes> placement marker (#190): a multi-file BOOK where each chapter ends with an
// <endnotes /> marker placing that chapter's collected notes there.
const ENDNOTES_BOOK_DIR = join(__dirname, 'fixtures', 'master-endnotes-book');
function renderEndnotesBook() {
  const proc = buildEnscribePipeline({});
  const warnings = [];
  const tree = assembleMasterDocument({
    source: readFileSync(join(ENDNOTES_BOOK_DIR, 'master.emd'), 'utf8'),
    readFile: (p) => readFileSync(p, 'utf8'),
    resolve: (rel) => join(ENDNOTES_BOOK_DIR, rel),
    parse: (s) => proc.parse(s),
    warn: (m) => warnings.push(m),
  });
  return { html: proc.stringify(proc.runSync(tree)), warnings };
}

export function run_tests() {
  const html = renderMaster();

  // ── assembles into ONE article ──────────────────────────────────────────────
  {
    assert.equal((html.match(/<article>/g) || []).length, 1, 'master assembles into a single <article>');
    assert.match(html, /<article-title>\s*<h1>Multi-File Demo<\/h1>/, 'master <meta> title becomes the article title');
    console.log('PASS: #190 — master document assembles into one article');
  }

  // ── the three sections render in document order ─────────────────────────────
  {
    const intro = html.indexOf('>Introduction<');
    const methods = html.indexOf('>Methods Override<');
    const discussion = html.indexOf('>Discussion<');
    assert.ok(intro > 0 && methods > 0 && discussion > 0, 'all three section titles render');
    assert.ok(intro < methods && methods < discussion, 'sections render in master document order (intro -> methods -> discussion)');
    console.log('PASS: #190 — children assemble in document order');
  }

  // ── child files are loaded and their bodies inlined ─────────────────────────
  {
    assert.ok(html.includes('introduction body, authored in its own child file'), 'intro.emd body loaded');
    assert.ok(html.includes('methods here, in a second child file'), 'methods.emd body loaded');
    // a child's own internal structure (## heading) nests under its section
    assert.ok(/<sub-section id="sec:background">[\s\S]*Background[\s\S]*<\/sub-section>/.test(html), 'child internal heading nests as a sub-section');
    console.log('PASS: #190 — child file bodies are loaded and their structure nests');
  }

  // ── title precedence: pipe override > child title > no title (#587; untitled-book-part.test.js) ──────────
  {
    // intro: no pipe override -> child <meta title> "Introduction"
    assert.ok(html.includes('>Introduction<'), 'src section with no override uses the child file title');
    // methods: pipe override wins over the child's own "Methods (original title)"
    assert.ok(html.includes('>Methods Override<'), 'pipe title overrides the child file title');
    assert.ok(!html.includes('Methods (original title)'), 'overridden child title does not leak through');
    console.log('PASS: #190 — section title precedence (override > child title)');
  }

  // ── an inline `<section | Title>` + its master-authored body assemble too ────
  {
    assert.ok(html.includes('inline section authored directly in the master document'), 'inline section body assembles in place');
    console.log('PASS: #190 — inline section assembles alongside src children');
  }

  // ── slice 2: cross-file numbering + cross-references (#190) ──────────────────
  // The existing tree-based numbering and xref-resolution plugins run over the
  // ONE assembled tree (the assembler stitches all children into it before the
  // pipeline runs), so numbers run continuously across files and cross-references resolve to
  // targets wherever they live. This fixture proves that across three children.
  {
    const { html: xref, warnings } = renderXref();

    // Continuous FIGURE numbering: the figure in the Nth child takes the Nth
    // document number — it does not restart per file. (alpha→1, beta→2, gamma→3.)
    // #326: <fig> is flow — the single-paragraph caption keeps its <p> (a block,
    // so the formatter may break the line between the label span and the caption).
    assert.ok(/<figure-label>Figure 1\.<\/figure-label>\s*The alpha figure\./.test(xref),
      'cross-file: the first child file\'s figure is Figure 1');
    assert.ok(/<figure-label>Figure 2\.<\/figure-label>\s*The beta figure\./.test(xref),
      'cross-file: the second child file\'s figure continues as Figure 2 (no per-file restart)');
    assert.ok(/<figure-label>Figure 3\.<\/figure-label>\s*The gamma figure\./.test(xref),
      'cross-file: the third child file\'s figure continues as Figure 3');
    console.log('PASS: #190 slice 2 — figures number continuously across child files');

    // Continuous SECTION numbering (number-sections=true in the master <config>):
    // the section titles carry 1 / 2 / 3 in master document order, one per child.
    assert.match(xref, /<section-title>\s*<h2><section-number>1<\/section-number>Alpha<\/h2>/,
      'cross-file: first section numbered 1');
    assert.match(xref, /<section-title>\s*<h2><section-number>2<\/section-number>Beta<\/h2>/,
      'cross-file: second section numbered 2');
    assert.match(xref, /<section-title>\s*<h2><section-number>3<\/section-number>Gamma<\/h2>/,
      'cross-file: third section numbered 3');
    console.log('PASS: #190 slice 2 — sections number continuously across child files (master <config>)');

    // Cross-file cross-references resolve to the target's number wherever the
    // target lives: backward, forward (target in a LATER file), and to a section.
    assert.ok(xref.includes('<a href="#fig:alpha" class="xref">figure 1</a>'),
      'cross-file: a <xref> in beta.emd resolves BACKWARD to the figure in alpha.emd');
    assert.ok(xref.includes('<a href="#fig:gamma" class="xref">figure 3</a>'),
      'cross-file: a <xref> in alpha.emd resolves FORWARD to the figure in gamma.emd');
    assert.ok(xref.includes('<a href="#fig:beta" class="xref">figure 2</a>'),
      'cross-file: a <xref> in gamma.emd resolves backward to the figure in beta.emd');
    assert.ok(xref.includes('<a href="#sec:alpha" class="xref">section 1</a>'),
      'cross-file: a <xref> resolves to a SECTION that lives in another file');
    console.log('PASS: #190 slice 2 — cross-references resolve across file boundaries (backward, forward, section)');

    // Unresolved cross-reference still renders (always-renders) as a visible marker.
    assert.ok(xref.includes('class="xref-error"') && xref.includes('??xref: fig:missing??'),
      'cross-file: an unresolved <xref> renders a visible error marker, not a crash');
    // The well-formed master assembles with no assembler diagnostics.
    assert.equal(warnings.length, 0,
      `cross-file: no assembler warnings for the well-formed master (got: ${warnings.join('; ')})`);
    console.log('PASS: #190 slice 2 — unresolved cross-reference renders visibly; clean assembly');
  }

  // ── Slice B: a multi-file BOOK master assembles into one <book> ─────────────
  // The assembled tree carries `<meta type=book>` into the pipeline, so the SAME
  // book-structuring that handles a single-file book takes over — no parallel
  // book-assembly path. (Phase-0 verified the assembled tree is byte-identical to
  // the single-file book's; these assertions pin the observable book behavior.)
  {
    const { html: book, warnings } = renderBookMaster();

    // ── one <book> with all three region wrappers ───────────────────────────
    assert.equal((book.match(/<book>/g) || []).length, 1, 'book master assembles into a single <book>');
    assert.ok(book.includes('<book-front>') && book.includes('<book-body>') && book.includes('<book-back>'),
      'book has front / body / back region wrappers');
    assert.match(book, /<book-title>\s*<h1>Field Methods in Savanna Ecology<\/h1>/,
      'master <meta> title becomes the <book-title>');
    console.log('PASS: Slice B — book master assembles into one <book> with front/body/back');

    // ── parts route to the right region by book-part-type ───────────────────
    const front = book.slice(book.indexOf('<book-front>'), book.indexOf('</book-front>'));
    const body  = book.slice(book.indexOf('<book-body>'),  book.indexOf('</book-body>'));
    const back  = book.slice(book.indexOf('<book-back>'),  book.indexOf('</book-back>'));
    assert.ok(front.includes('book-part-type="preface"') && front.includes('About this Book'),
      'the <preface src> child routes into book-front');
    assert.ok((body.match(/book-part-type="chapter"/g) || []).length === 2,
      'both <chapter src> children route into book-body');
    assert.ok(back.includes('book-part-type="appendix"') && back.includes('Field Data Sheets'),
      'the <appendix src> child routes into book-back');
    console.log('PASS: Slice B — preface→front, chapters→body, appendix→back');

    // ── child bodies loaded; the master's pipe title overrides the child's own ──
    assert.ok(book.includes('introduces the multi-file book'), 'preface child body loaded');
    assert.ok(book.includes('Aerial transects remain the standard method'), 'chapter-1 child body loaded');
    assert.ok(!book.includes('child fallback'),
      "the master's pipe title overrides each child file's own <meta title> (no fallback leak)");
    // A book-part's own loose <author> (chapter-2) survives assembly as per-chapter authorship.
    assert.ok(book.includes('Guest Contributor'), 'a chapter child\'s loose <author> assembles as per-chapter authorship');
    console.log('PASS: Slice B — child bodies load; pipe title overrides child title; per-chapter author');

    // ── per-chapter numbering + cross-chapter cross-reference over the one assembled tree ──
    // Chapter 2's first figure is 2.1 (renumbered from one per chapter), NOT 2.
    assert.ok(/Figure 1\.1\./.test(book) && /Figure 2\.1\./.test(book),
      'figures number per-chapter: chapter 1 → 1.1, chapter 2 → 2.1');
    assert.ok(book.includes('<a href="#fig:browse" class="xref">figure 2.1</a>'),
      'a same-chapter <xref> in chapter 2 resolves to figure 2.1');
    assert.ok(book.includes('<a href="#fig:transect" class="xref">figure 1.1</a>'),
      'a cross-CHAPTER <xref> in chapter 2 resolves to chapter 1\'s figure 1.1');
    assert.equal(warnings.length, 0,
      `book master assembles with no assembler warnings (got: ${warnings.join('; ')})`);
    console.log('PASS: Slice B — per-chapter numbering + cross-chapter <xref> resolve; clean assembly');
  }

  // ── Slice 3 (#190): cross-file CITATION registry merge ──────────────────────
  // Every <library> across the master + every src child merges into ONE project-wide
  // citation registry (master-document.md §Citations), so a <cite @key> in any file
  // resolves against a reference declared anywhere in the project.
  //
  // (a) the MASTER-library case (already worked; the assertion was missing): a child
  //     file resolves a cite against the master's <library src>, and the master's own
  //     section cite resolves — proving the index spans the assembled tree.
  {
    const { html: bib } = renderBibMaster();
    assert.ok(/<cite class="cite" data-keys="Pellicano2014" data-refs="ref-[^"]+">\(Pellicano et al\., 2014\)<\/cite>/.test(bib),
      'a CHILD-file cite resolves against the MASTER library (cross-file), styled author-year');
    assert.ok(/<cite class="cite" data-keys="Loomes2017" data-refs="ref-[^"]+">\(Loomes et al\., 2017\)<\/cite>/.test(bib),
      "the master section's own cite resolves against the master library");
    assert.ok(!bib.includes('class="cite-error" data-keys="Pellicano2014"') && !bib.includes('??cite: Pellicano2014??'),
      'the cross-file child cite is NOT an unresolved-key diagnostic');
    console.log('PASS: #190 slice 3 — a child cite resolves against the master library (master-bib coverage)');
  }

  // (b) the CHILD-library case (the new behavior): a child's OWN <library> — inline AND
  //     a `<library src>` in a subdirectory — merges project-wide, so a sibling resolves
  //     against it; the subdir src is rewritten master-relative so it loads; a missing key
  //     still renders the diagnostic (always-renders).
  {
    const { html: bib, warnings } = renderBibChild();
    const child2021 = (bib.match(/<cite class="cite" data-keys="child2021" data-refs="ref-[^"]+">\(Childer, 2021\)<\/cite>/g) || []).length;
    assert.equal(child2021, 2,
      "a child's INLINE library resolves project-wide — cited in its own file AND the sibling (2 styled cites)");
    assert.ok(/<cite class="cite" data-keys="methods2022" data-refs="ref-[^"]+">\(Subby, 2022\)<\/cite>/.test(bib),
      "a child's <library src> in a SUBDIRECTORY loads (src rebased master-relative) and resolves");
    assert.ok(bib.includes('<cite class="cite-error" data-keys="absent">??cite: absent??</cite>'),
      'a genuinely-missing key still renders the unresolved diagnostic');
    assert.equal(warnings.length, 0,
      `the child-library master assembles with no warnings (got: ${warnings.join('; ')})`);
    console.log('PASS: #190 slice 3 — a child\'s own library (inline + subdir src) merges project-wide');
  }

  // ── #408: the universal child-relative src rebase (body-level assets) ────────
  // Every relative `src` kwarg authored in a child resolves against the CHILD's own
  // directory (master-document.md §Path resolution) — body-level and nested tags
  // included, not just the hoisted <data> block. Master-authored content between
  // entries stays master-relative (no boundary bleed).
  {
    const d = mkdtempSync(join(tmpdir(), 'enscribe-408-'));
    mkdirSync(join(d, 'chapters'));
    writeFileSync(join(d, 'master.emd'),
      '<meta type=book>\n  <title | B>\n</meta>\n\n<chapter src="chapters/one.emd" | One>\n\n<section | Master section>\n\n<figure #fig:root src=root.png | Master-level figure>\n\nSee <a root.pdf | the root notes>.\n');
    writeFileSync(join(d, 'chapters', 'one.emd'),
      'Body text. See <a notes.pdf | the notes>.\n\n| Pic |\n|---|\n| <fig src=cell.png> |\n\n<figure #fig:one src=img.png | Top-level child figure>\n\n<section | S>\n\nNested <figure #fig:two src=deep.png | Nested child figure>.\n\n<table #tab:one csv src=data/rows.csv caption="T" | >\n');
    const proc2 = buildEnscribePipeline({ assetsDir: d });
    const tree = assembleMasterDocument({
      source: readFileSync(join(d, 'master.emd'), 'utf8'),
      readFile: (pth) => readFileSync(pth, 'utf8'),
      resolve: (rel) => join(d, rel),
      parse: (s) => proc2.parse(s),
      warn: () => {},
    });
    const ran = proc2.runSync(tree);
    const html = proc2.stringify(ran);
    assert.ok(html.includes('src="chapters/img.png"'), 'a child TOP-LEVEL figure src is read child-relative');
    assert.ok(html.includes('src="chapters/deep.png"'), 'a child NESTED (inside a section) figure src is read child-relative too — no tag/topology alternation');
    assert.ok(html.includes('src="chapters/cell.png"'), "a figure in a child's Markdown table cell is read child-relative too: the cell's words stand in the chapter's file (#1077, #898, #968)");
    // The table's data is looked for in the chapter's folder (the file is deliberately absent), and the visible error
    // quotes the name as the chapter writes it (#972; master-document.md §Path resolution, "A name is read where it stands").
    assert.ok(/Table: could not load data\/rows\.csv: file not found\./.test(html),
      `a child table src is read child-relative, and its error quotes the name as written (got ${(html.match(/Table: could not load[^<]*/) ?? ['none'])[0]})`);
    assert.ok(html.includes('src="root.png"'), 'master-authored content stays master-relative (no boundary bleed)');
    // The JATS export writes each picture's name as the main file's folder reads it, as the page does.
    const jats = enscribeToJats(ran);
    assert.ok(jats.includes('<graphic xlink:href="chapters/img.png"/>'), 'the JATS export reads a child figure child-relative');
    assert.ok(jats.includes('<graphic xlink:href="root.png"/>'), 'the JATS export reads a master figure master-relative');
    // A link to a file is read from the folder of its file too, by the page and by the JATS export (#1086).
    assert.ok(html.includes('href="chapters/notes.pdf"') && html.includes('href="root.pdf"'), 'the page reads a child\'s link to a file child-relative, a master\'s master-relative');
    assert.ok(jats.includes('xlink:href="chapters/notes.pdf"') && jats.includes('xlink:href="root.pdf"'), 'the JATS export reads a link to a file as the page does');
    console.log('PASS: #408 — a name is read from the folder of its file (body-level, nested, master unaffected; the page and JATS)');
  }

  // ── #190: per-chapter bibliography (split_bib) ──────────────────────────────
  // A <bibliography> named to its chapter (references-from=@ch:…) lists ONLY that chapter's cited references
  // (drawn from the one merged registry, so a reference cited in two chapters appears in
  // each); a <bibliography> with no setting lists the references the book cites (#155). Default + JATS stay document-wide
  // (asserted by the byte-identical existing goldens). master-document.md §Citations.
  {
    const { html: book, warnings } = renderBibBook();
    const bibs = [...book.matchAll(/<bibliography(?=[\s>])[^>]*>[\s\S]*?<\/bibliography>/g)].map((m) => m[0]);
    // The works a list holds, by each entry's key: a work's id is `ref-KEY` in the first list that holds it and
    // `ref-KEY-2` in a later one (#989), so the key is read from `data-csl-entry-id`, which every copy keeps.
    const keysOf = (b) => [...b.matchAll(/data-csl-entry-id="([^"]+)"/g)].map((m) => m[1]);

    // TWO chapter bibs + ONE book-level bib. (Without split_bib these collapse into a
    // single document-wide bib — count === 1 — so 3 is the proof the slicing happened.)
    assert.equal(bibs.length, 3, 'two per-chapter bibs + one book-level bib');

    // Each chapter's bib lists its OWN cited refs only: chapter 1 has Loomes2017 but NOT
    // chapter 2's Mantzalas2022, and vice versa.
    const ch1 = bibs.filter((b) => keysOf(b).includes('Loomes2017') && !keysOf(b).includes('Mantzalas2022'));
    const ch2 = bibs.filter((b) => keysOf(b).includes('Mantzalas2022') && !keysOf(b).includes('Loomes2017'));
    assert.equal(ch1.length, 1, 'chapter 1 bib = its cited refs only (Loomes2017, not Mantzalas2022)');
    assert.equal(ch2.length, 1, 'chapter 2 bib = its cited refs only (Mantzalas2022, not Loomes2017)');

    // The SHARED reference appears in BOTH chapters' bibs (and the book-level one).
    assert.ok(keysOf(ch1[0]).includes('Pellicano2014') && keysOf(ch2[0]).includes('Pellicano2014'),
      'a reference cited in two chapters appears in BOTH chapters bibs');

    // The book-level bib lists what the book cites (the one bib carrying both chapters distinct keys), and not the
    // two works of the library that it cites nowhere (#155).
    assert.equal(bibs.filter((b) => keysOf(b).includes('Loomes2017') && keysOf(b).includes('Mantzalas2022')).length, 1,
      'the book-level bibliography lists the references of both chapters');
    assert.deepEqual(keysOf(bibs.at(-1)).sort(), ['Loomes2017', 'Mantzalas2022', 'Pellicano2014'], 'and no work the book does not cite');

    // Cross-file citation resolution (the prior slice) still holds — the cites render styled.
    assert.ok(/<cite class="cite" data-keys="Loomes2017" data-refs="ref-[^"]+">\(Loomes et al\., 2017\)<\/cite>/.test(book),
      'cross-file citations still resolve to styled author-year');
    assert.equal(warnings.length, 0, `the split_bib book assembles with no warnings (got: ${warnings.join('; ')})`);
    console.log('PASS: #190 — per-chapter split_bib (chapter bibs = own refs; shared ref in both; book-level = all it cites)');
  }

  // ── #155: a chapter's list holds what its chapter cites, in a table's cell and a box too; asked for, every work ──
  {
    const work = (key) => `@book{${key}, author = {${key}, A}, title = {The ${key}}, year = {2001}}`;
    const files = {
      'master.emd': `<meta type=book>\n<title | B>\n</meta>\n\n<chapter src="one.emd" />\n\n<chapter src="two.emd" />\n\n<data>\n<library bibtex |\n${['ash', 'birch', 'cedar', 'yew'].map(work).join('\n')}\n>\n</data>\n`,
      'one.emd': '<meta>\n<title | One>\n</meta>\n\nText.<note | A note <cite @birch>.>\n\n<table md +parse-text caption="T" |\n| A |\n|---|\n| <cite @ash> |\n>\n\n<minipage | A box <cite @cedar>.>\n\n<bibliography />\n',
      'two.emd': '<meta>\n<title | Two>\n</meta>\n\nText <cite @ash>.\n\n<bibliography references-from=library />\n',
    };
    const proc = buildEnscribePipeline({ embedResources: false });
    const html = proc.stringify(proc.runSync(assembleMasterDocument({ source: files['master.emd'], readFile: (p) => files[p], resolve: (rel) => rel, parse: (s) => proc.parse(s), warn: () => {} })));
    const lists = [...html.matchAll(/<bibliography[^>]*>[\s\S]*?<\/bibliography>/g)].map((m) => [...m[0].matchAll(/data-csl-entry-id="([^"]+)"/g)].map((k) => k[1]).sort());
    assert.deepEqual(lists, [['ash', 'birch', 'cedar'], ['ash', 'birch', 'cedar', 'yew']], `a chapter's list: ${JSON.stringify(lists)}`);
    console.log("PASS: #155 — a chapter's list holds the works its chapter cites, in a cell, a note and a box too; `references-from=library`, every work");
  }

  // ── #190: the <endnotes> placement marker ───────────────────────────────────
  // A <endnotes> at a chapter's end renders THAT chapter's collected notes there (the
  // notes twin of split_bib). Numbering stays project-wide. Default (no marker) is
  // unchanged — pinned by the byte-identical existing note goldens. master-document.md §Notes.
  {
    const { html: book, warnings } = renderEndnotesBook();
    const lists = [...book.matchAll(/<note-list[^>]*>[\s\S]*?<\/note-list>/g)].map((m) => m[0]);

    // TWO per-chapter note-lists, placed at each chapter's <endnotes> marker — none routed
    // to back-matter. (The marker is consumed, never rendered raw.)
    assert.equal(lists.length, 2, 'one collected note-list per chapter, at its <endnotes> marker');
    assert.ok(!/<endnotes/.test(book), 'the <endnotes> marker is consumed, not rendered raw');
    assert.ok(!/<book-back>[\s\S]*<note-list/.test(book), 'no notes routed to back-matter (each placed in its chapter)');

    // Each chapter's notes appear ONLY in that chapter's block.
    const ch1 = lists.filter((l) => /First chapter, first note/.test(l));
    const ch2 = lists.filter((l) => /Second chapter, first note/.test(l));
    assert.equal(ch1.length, 1, "chapter 1's notes render in exactly one block (its own)");
    assert.equal(ch2.length, 1, "chapter 2's notes render in exactly one block (its own)");
    assert.ok(!/Second chapter/.test(ch1[0]), "chapter 1's block does not leak chapter 2's notes");
    assert.ok(!/First chapter/.test(ch2[0]), "chapter 2's block does not leak chapter 1's notes");

    // Numbering stays project-wide across chapters (1,2 in ch1; 3,4 in ch2).
    const nums = [...new Set([...book.matchAll(/noteref-(\d+)/g)].map((m) => m[1]))].sort();
    assert.deepEqual(nums, ['1', '2', '3', '4'], 'note numbering is continuous across chapters (project-wide)');

    assert.equal(warnings.length, 0, `the <endnotes> book assembles with no warnings (got: ${warnings.join('; ')})`);
    console.log('PASS: #190 — <endnotes> places each chapter\'s collected notes at the marker (project-wide numbering)');
  }

  // ── #998: an <endnotes> written in the main file is placed where it stands ──────────────────
  // A book whose last chapter is Notes, with <endnotes /> after its line, in one file and as a master with its
  // chapters in files: the marker passes through assembly and gathers the book's notes in that chapter, as
  // `enscribe render` does (master-document.md, "Notes and endnotes"). Before, assembly put a "deferred" box there.
  {
    const proc = buildEnscribePipeline({});
    const HEAD = '<meta type=book>\n<title | Field book>\n</meta>\n\n<config note-scope=document />\n\n';
    const WELLS = 'The wells rise in spring.<note | Measured at dawn.>\n';
    const RAIN = 'Rain falls in autumn.<note | Counted by hand.> It stops in winter.<note | Mostly.>\n';
    const NOTES = '<chapter | Notes>\n\n<endnotes />\n';
    const books = {
      'a book in one file': { 'book.emd': `${HEAD}<chapter | Wells>\n\n${WELLS}\n<chapter | Rain>\n\n${RAIN}\n${NOTES}` },
      'a master with its chapters in files': {
        'book.emd': `${HEAD}<chapter src=wells.emd | Wells>\n\n<chapter src=rain.emd | Rain>\n\n${NOTES}`,
        'wells.emd': WELLS, 'rain.emd': RAIN,
      },
    };
    for (const [what, files] of Object.entries(books)) {
      const warnings = [];
      const tree = assembleMasterDocument({ source: files['book.emd'], readFile: (p) => files[p], resolve: (rel) => rel, parse: (s) => proc.parse(s), warn: (m) => warnings.push(m) });
      const html = proc.stringify(proc.runSync(tree));
      assert.ok(!/enscribe-placement-error/.test(html), `${what}: no "deferred" box: ${(/enscribe-placement-error[^>]*>[^<]*/.exec(html) ?? [''])[0]}`);
      assert.deepEqual(warnings, [], `${what}: assembly warns of nothing`);
      // The Notes chapter is the last part; its list holds the book's three notes, and no other part lists them.
      const parts = html.split(/(?=<book-part\b)/).slice(1);
      const notesPart = parts.at(-1);
      assert.match(notesPart, /<book-part-title>[\s\S]*?Notes[\s\S]*?<\/book-part-title>/, `${what}: the last part is the Notes chapter`);
      for (const words of ['Measured at dawn.', 'Counted by hand.', 'Mostly.']) {
        assert.match(notesPart, new RegExp(`<note-list[\\s\\S]*${words.replace('.', '\\.')}`), `${what}: the Notes chapter lists "${words}"`);
      }
      assert.equal((html.match(/<note-list\b/g) ?? []).length, 1, `${what}: one list of notes, the Notes chapter's`);
    }
    // Built as pages by the command, the book in one file: the Notes page lists the three notes, with no box.
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-998-'));
    try {
      writeFileSync(join(dir, 'book.emd'), books['a book in one file']['book.emd']);
      const said = [];
      const code = run(['build', join(dir, 'book.emd'), '-o', join(dir, 'pages')], { stdout: { write: (t) => said.push(t) }, stderr: { write: (t) => said.push(t) } });
      assert.equal(code, 0, said.join(''));
      const page = readFileSync(join(dir, 'pages', 'notes.html'), 'utf8');
      assert.ok(!/enscribe-placement-error/.test(page), 'the Notes page: no "deferred" box');
      for (const words of ['Measured at dawn.', 'Counted by hand.', 'Mostly.']) assert.ok(page.includes(words), `the Notes page lists "${words}"`);
      assert.ok(!/deferred/.test(said.join('')), `the build says nothing of a deferred marker: ${said.join('')}`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    console.log('PASS: #998 — an <endnotes> written in the main file, a one-file book\'s or a master\'s own, gathers the notes in the chapter it stands in');
  }

  // ── #190 slice 2: cross-file embedded-asset merge ───────────────────────────
  // An embedded PNG asset declared in chapter 1's <data> is referenced cross-chapter
  // from chapter 2 — the asset twin of the cross-file citation-registry merge, free via
  // the assembler hoisting child <data>. A duplicate id declared across two chapters is
  // the first stands, said in the run with no mark on the page (principles.md, "The same thing defined twice"). master-document.md §<data>.
  {
    const { html: raw, warnings, said } = renderAssetBook();
    // Count markup only — the standalone doc embeds tooltip JS mentioning <figure>/<img>.
    const book = raw.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '');
    const imgs = [...book.matchAll(/<img\b[^>]*\bsrc="([^"]*)"/g)].map((m) => m[1]);
    const figureIds = [...book.matchAll(/<figure\b[^>]*\bid="([^"]*)"/g)].map((m) => m[1]);
    const labels = [...book.matchAll(/Figure\s+([0-9.]+)/g)].map((m) => m[1]);

    // Cross-chapter resolution: the asset declared in ch1 places a data: URI figure in ch2 and adopts
    // its id. The book is UNnumbered (no <config +number-sections>), so floats number flat (#246/core) —
    // the two placed figures are "Figure 1" / "Figure 2", not chaptered "2.1 / 2.2". Cross-chapter
    // placement + id adoption are what this asserts; the figure number is incidental.
    assert.equal(imgs.length, 2, 'two placed images (both asset references resolved cross-file)');
    assert.ok(imgs.every((s) => /^data:image\/png;base64,/.test(s)), 'both placed images are png data: URIs');
    assert.deepEqual(figureIds, ['fig:scatter', 'fig:dup'], 'both placed figures adopt their asset ids');
    assert.deepEqual(labels, ['1.', '2.'], 'placed figures number flat (unnumbered book → "Figure 1", "Figure 2")');
    assert.ok(/<a [^>]*href="#fig:scatter"[^>]*>figure 1<\/a>/.test(book),
      'the cross-chapter <xref @fig:scatter> resolves to "figure 1"');

    // No stray figure from either <data> declaration (all stripped); <data> absent; no leak.
    assert.ok(!/<data\b/.test(book), '<data> blocks are not in the rendered output');
    assert.ok(!/<img\b[^>]*\bsrc="@/.test(book), 'no raw @-src <img> leaked');

    // Duplicate id across chapters: the FIRST declaration (chapter 1) stands, said in the run, with no flag on the page.
    const dupFig = (book.match(/<figure\b[^>]*\bid="fig:dup"[\s\S]*?<\/figure>/) || [''])[0];
    assert.ok(/WjR9aw/.test(dupFig) && !/hKmMIQ/.test(dupFig),
      'the duplicated @fig:dup resolves to the chapter-1 payload (the first declaration stands)');
    assert.ok(!/class="enscribe-asset-error"/.test(book), 'the duplicate declaration shows no flag on the page');
    assert.equal(said.filter((m) => /^duplicate embedded-asset id .fig:dup. — first declared at .*; the first stands, and this one is not used$/.test(m)).length, 1,
      'the run says it once, naming the duplicated id and that the first stands');

    assert.equal(warnings.length, 0, `the asset book assembles with no warnings (got: ${warnings.join('; ')})`);
    console.log('PASS: #190 slice 2 — cross-file embedded asset resolves cross-chapter; duplicate id: the first stands, said in the run, no flag on the page');
  }

  // ── #190 slice 3: cross-file external asset (master-relative rebasing) ───────
  // An external <fig #id src=…> declared in a subdirectory chapter resolves at a
  // <fig src="@id" /> in another chapter to a plain <img src="<rebased path>">.
  {
    const { html: raw, warnings } = renderAssetExtBook();
    const book = raw.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '');
    const imgs = [...book.matchAll(/<img\b[^>]*\bsrc="([^"]*)"/g)].map((m) => m[1]);
    const figureIds = [...book.matchAll(/<figure\b[^>]*\bid="([^"]*)"/g)].map((m) => m[1]);

    // The external asset declared in parts/methods.emd (subdir) had src="diagram.svg";
    // assembly rebased it master-relative to "parts/diagram.svg", and it renders as a
    // plain <img src> (not a data: URI) at the placement in the results chapter.
    assert.deepEqual(imgs, ['parts/diagram.svg'],
      'cross-file external asset renders its master-relative (rebased) path as a plain <img src>');
    assert.deepEqual(figureIds, ['fig:diagram'], 'the placed external figure adopts the asset id');
    assert.ok(!/<data\b/.test(book) && !/<img\b[^>]*\bsrc="@/.test(book),
      'no <data> in output and no raw @-src <img> leaked');
    // The cross-chapter <xref @fig:diagram> resolves to the placed figure (unnumbered book → flat "figure 1").
    assert.ok(/<a [^>]*href="#fig:diagram"[^>]*>figure 1<\/a>/.test(book),
      'the cross-chapter <xref @fig:diagram> resolves to "figure 1"');
    assert.equal(warnings.length, 0, `the external-asset book assembles with no warnings (got: ${warnings.join('; ')})`);

    console.log('PASS: #190 slice 3 — cross-file external asset resolves to its rebased path; cross-chapter <xref> resolves');
  }

  // ── #620 / #574: a named file that cannot be read, through the real file system ──────────────────
  // One wording for both kinds of entry, the same on the page and in the message: the tag and path as
  // the author wrote them, the path they resolved to inside the document, the reason — and never a
  // path from the author's computer (a built page is published).
  {
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-unreadable-'));
    mkdirSync(join(dir, 'ch'));
    const masterPath = join(dir, 'book.emd');
    const master = '<meta type=book>\n<title | B>\n</meta>\n\n<chapter src=ch/one.emd />\n\n<chapter src=ch/absent.emd | Absent>\n';
    writeFileSync(masterPath, master);
    writeFileSync(join(dir, 'ch/one.emd'), '<meta>\n<title | One>\n</meta>\n\nOne words.\n\n<section src=missing.emd | Missing>\n\nAfter missing.\n\n<include src=gone.emd />\n\nAfter gone.\n');
    const file = renderArticleFile({ value: master, path: masterPath });
    const html = String(file);
    const messages = file.messages.map((m) => String(m.reason));
    const sentences = [
      'could not load <section src=missing.emd> (resolved "ch/missing.emd"): file not found',
      'could not load <include src=gone.emd> (resolved "ch/gone.emd"): file not found',
      'could not load <chapter src=ch/absent.emd>: file not found',
    ];
    const pageText = html.replace(/&#x3C;/g, '<').replace(/&#x3E;/g, '>').replace(/&#x22;|[“”]/g, '"');
    for (const s of sentences) {
      assert.ok(pageText.includes(s), `the page's box reads: ${s}`);
      assert.ok(messages.some((m) => m === `include: ${s}`), `the message reads: include: ${s}`);
    }
    assert.ok(!html.includes(dir) && !messages.some((m) => m.includes(dir)),
      'neither the page nor the message names the folder on the author\'s computer');
    assert.match(html, /<h3>Missing<\/h3>[\s\S]*?enscribe-master-src-error[\s\S]*?After missing\.[\s\S]*?enscribe-include-error[\s\S]*?After gone\./,
      'each box stands where its entry stood, and the rest renders');
    assert.match(html, /<h2>Absent<\/h2>[\s\S]*?enscribe-master-src-error/, 'the missing chapter keeps its heading');
    rmSync(dir, { recursive: true, force: true });
    console.log('PASS: #620/#574 — an unreadable named file: one wording on page and in the message, no path from the author\'s computer');
  }

  // ── #1094: a stray $$ in a main file loses no part put together after it ──────────────────────────
  // A `$$` with no closer is read again from its block only where the run holds the document's whole text
  // (shorthand-syntax.md, "A tag that a blank line ends"). The main file's text is not the whole of a book or of an
  // article with an include, so reading it again put the main file's lines in place of the chapters and the part.
  {
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-1094-'));
    writeFileSync(join(dir, 'one.emd'), 'The heron chapter words.\n');
    writeFileSync(join(dir, 'two.emd'), 'The egret chapter words.\n');
    writeFileSync(join(dir, 'part.emd'), 'The included plover words.\n');
    // A book, as `enscribe build` reads it (assembleAndNumber).
    const book = '<meta type=book>\n<title | Shore Birds>\n</meta>\n\nUse $$ alone.\n\n<chapter src=one.emd | One>\n<chapter src=two.emd | Two>\n';
    const read = assembleAndNumber({ source: book, sourcePath: join(dir, 'book.emd'), masterDir: dir });
    const bookHtml = String(read.proc.stringify(read.numbered, read.file));
    assert.ok(bookHtml.includes('The heron chapter words') && bookHtml.includes('The egret chapter words'),
      '#1094: a book with a stray $$ before its chapters keeps both chapters');
    const flagAt = bookHtml.indexOf('Use <tag-error>');
    assert.ok(flagAt >= 0 && /opens a formula with no closing/.test(bookHtml.slice(flagAt, flagAt + 200)), '#1094: the stray $$ is flagged where it stands');
    assert.ok(flagAt < bookHtml.indexOf('The heron chapter words'), '#1094: the flag stands before the chapters, which follow it');
    // An article with an include, as `enscribe render` reads it (renderArticleFile).
    const article = '<meta type=article>\n<title | Plovers>\n</meta>\n\nBefore the stray sign.\n\nUse $$ alone.\n\n<include src=part.emd />\n\nAfter the part.\n';
    const articleHtml = String(renderArticleFile({ value: article, path: join(dir, 'plovers.emd') }));
    assert.ok(articleHtml.includes('The included plover words') && articleHtml.includes('After the part'),
      '#1094: an article with a stray $$ before an include keeps the included words and what follows');
    // A document of one file is still read again from the flag's block (#1049): a fence opened after the stray $$, its
    // blank line inside it, is read whole.
    const one = '<meta type=article>\n<title | Fence>\n</meta>\n\nUse $$ for a display:\n```\nfirst line\n\nsecond line\n```\n';
    const oneHtml = String(renderArticleFile({ value: one, path: join(dir, 'fence.emd') }));
    assert.match(oneHtml, /<code[^>]*>first line\n\nsecond line\n?<\/code>/, '#1049: a one-file document is still read again, its fence whole');
    rmSync(dir, { recursive: true, force: true });
    console.log('PASS: #1094 — a stray $$ in a main file loses no chapter or part put together after it; a one-file document is still read again (#1049)');
  }

  // ── A strict mode given to the pipeline reaches the parts put together (the run's strict-mode) ───────────────
  // A library caller can give the pipeline a strict mode (`settings: { 'strict-mode': … }`), which wins over the document's own
  // (strict-mode.md). The one reading settles it as it reads the document, so an included part is read in it too.
  {
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-strict-option-'));
    writeFileSync(join(dir, 'part.emd'), 'The part says *kept as written*.\n');
    const article = '<meta type=article>\n<title | Terns>\n</meta>\n\nThe main file says *also as written*.\n\n<include src=part.emd />\n';
    const strictHtml = String(renderArticleFile({ value: article, path: join(dir, 'terns.emd') }, { settings: { 'strict-mode': 'sigil' } }));
    assert.ok(strictHtml.includes('*kept as written*') && strictHtml.includes('*also as written*'), 'a strict mode given to the pipeline reads the main file and the part in it');
    assert.ok(!/<(em|i)>kept as written/.test(strictHtml), 'the part is not read as Markdown');
    const plainHtml = String(renderArticleFile({ value: article, path: join(dir, 'terns.emd') }));
    assert.ok(/<(em|i)>kept as written/.test(plainHtml), 'with no strict mode the part reads its Markdown, as before');
    rmSync(dir, { recursive: true, force: true });
    console.log("PASS: a strict mode given to the pipeline reaches the parts put together (the run's strict-mode)");
  }

  // Where the designs meet (reply 39-100: "If the table data or references list is in a file"): the library is a file in
  // a folder of its own, a chapter is kept in a folder of its own, and a list names that chapter by the label its tag
  // carries in the main file (interpreter.md §3.12, "What a list holds"). Written for this test.
  {
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-list-scope-'));
    try {
      mkdirSync(join(dir, 'refs'));
      mkdirSync(join(dir, 'chapters'));
      writeFileSync(join(dir, 'refs', 'works.bib'), '@book{otter2020, author = {Rivera, Ana}, title = {Otters at Night}, publisher = {River Press}, year = {2020}}\n@book{heron2021, author = {Hale, Bo}, title = {Herons by Day}, publisher = {Marsh Press}, year = {2021}}\n');
      writeFileSync(join(dir, 'chapters', 'one.emd'), '<meta>\n<title | Otters>\n</meta>\n\nOtters fish at night <cite @otter2020>.\n');
      writeFileSync(join(dir, 'book.emd'), '<meta type=book>\n<title | Rivers>\n</meta>\n\n<chapter #ch:one src=chapters/one.emd />\n\n<chapter | Herons>\n\nHerons fish by day <cite @heron2021>.\n\n<bibliography references-from=@ch:one />\n\n<data>\n<library src=refs/works.bib />\n</data>\n');
      const said = [];
      const code = run(['build', join(dir, 'book.emd'), '--single-page', '-o', join(dir, 'book.html')], { stdout: { write: (t) => said.push(t) }, stderr: { write: (t) => said.push(t) } });
      assert.equal(code, 0, said.join(''));
      const page = readFileSync(join(dir, 'book.html'), 'utf8');
      const list = (page.match(/<bibliography[\s>][\s\S]*?<\/bibliography>/) ?? [''])[0];
      assert.ok(list.includes('Otters at Night') && !list.includes('Herons by Day'), `the list holds the chapter's work alone: ${list.slice(0, 300)}`);
      assert.ok(!/\?\?cite/.test(page), 'every citation is found in the library in its folder');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    console.log('PASS: a list names a chapter kept in a folder by its label, and lists its works from a library in another folder');
  }

  // A part kept in its own file says no kind: its entry in the book's main file says it, and the file is placed there as
  // if its lines were typed there (Ariel, 1 January 2027, X9; design-part-file-says-no-kind-1). Written for this test.
  {
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-part-file-'));
    try {
      writeFileSync(join(dir, 'app.emd'), 'Units are metres.\n');
      writeFileSync(join(dir, 'kind.emd'), '<meta type=book-part book-part-type=appendix>\n<title | Units>\n</meta>\n\nUnits are metres.\n');
      writeFileSync(join(dir, 'app-tag.emd'), '<appendix | Notation>\n\nSymbols are Greek.\n');
      writeFileSync(join(dir, 'entry.emd'), '<meta book>\n<title | Tides>\n</meta>\n\n<chapter | One>\n\nWords.\n\n<appendix src=app.emd | Units>\n');
      writeFileSync(join(dir, 'file-kind.emd'), '<meta book>\n<title | Tides>\n</meta>\n\n<chapter | One>\n\nWords.\n\n<chapter src=kind.emd />\n');
      writeFileSync(join(dir, 'typed.emd'), '<meta book>\n<title | Tides>\n</meta>\n\n<chapter | One>\n\nWords.\n\n<chapter />\n\n<appendix | Notation>\n\nSymbols are Greek.\n');
      writeFileSync(join(dir, 'from-file.emd'), '<meta book>\n<title | Tides>\n</meta>\n\n<chapter | One>\n\nWords.\n\n<chapter src=app-tag.emd />\n');
      const renderOf = (name) => {
        const said = [];
        const code = run(['render', join(dir, name), '--fragment', '--no-embed', '-o', join(dir, `${name}.html`)], { stdout: { write: (t) => said.push(t) }, stderr: { write: (t) => said.push(t) } });
        assert.equal(code, 0, said.join(''));
        return { html: readFileSync(join(dir, `${name}.html`), 'utf8'), said: said.join('') };
      };
      const entry = renderOf('entry.emd');
      assert.match(entry.html, /book-part-type="appendix"[\s\S]*Units/, `the entry's tag says the part's kind: ${entry.html.slice(0, 300)}`);
      const fileKind = renderOf('file-kind.emd');
      assert.match(fileKind.html, /<book-part book-part-type="chapter"[^>]*>(?:(?!<book-part[\s>])[\s\S])*Units/, 'a file that says it is an appendix is the chapter its entry says');
      assert.doesNotMatch(fileKind.html, /book-part-type="appendix"/, 'its own kind is not read');
      // In a book a part's file's <meta> gives its title, and the assembler takes it out (CHILD_STRIP_APPARATUS): the
      // rest of it is not read, with no word, as before (#958; the hand-over's question).
      const alone = renderOf('kind.emd');
      assert.ok(/<article[\s>]/.test(alone.html) && !/book-part-type=/.test(alone.html), 'built alone, the file is an article');
      assert.match(alone.said, /unknown document type/, `and its kind is said: ${alone.said}`);
      assert.match(alone.said, /unknown kwarg 'book-part-type'/, `and its setting: ${alone.said}`);
      // The same lines typed in the main file, or brought in from a file, make the same page: an empty chapter, then an
      // appendix, as with any chapter with no words and no title. One thing differs, by an older rule: where a book lists
      // its chapters (its contents, its list of chapters), a part kept in its own file with no title is named by its file,
      // and a typed one "Untitled" (#587, "Names where they are needed", title.md). So the file's page, its lists' name
      // for the chapter aside, is the typed page.
      const fromFile = renderOf('from-file.emd').html.replace(/ data-[a-z-]*="[^"]*"/g, '');
      const typed = renderOf('typed.emd').html.replace(/ data-[a-z-]*="[^"]*"/g, '');
      const listed = (html, name) => (html.match(new RegExp(`<toc-title>${name}</toc-title>`, 'g')) ?? []).length;
      assert.equal(listed(fromFile, 'app-tag'), listed(typed, 'Untitled'), 'where the typed page lists "Untitled", the file\'s page lists the file\'s name');
      assert.equal(fromFile.replaceAll('<toc-title>app-tag</toc-title>', '<toc-title>Untitled</toc-title>'), typed,
        'a file that begins with <appendix> gives the page its lines give typed after <chapter />, its lists\' name for the chapter aside (#587)');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    console.log('PASS: a part kept in its own file says no kind: the entry says it, a file built alone is an article, and its lines are placed as if typed');
  }
}
