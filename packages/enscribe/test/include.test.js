// Tests for #424 — <include src=…>: the transclusion substitution primitive
// (master-document.md §Transclusion, point 3) + cycle detection (§Recursion and
// cycles). The spec's own examples, verbatim where it gives them.
//
// Covers:
//   - the motivating example: prose, include, prose, include, prose — each splices
//     at its spot, interstitial text reads in place (document order preserved)
//   - nested include (child includes grandchild), paths composed FILE-relative
//   - structure crosses the splice boundary: an element opened inside an included
//     file stays open (the deepest-open-container rule) and a peer inside an
//     included file closes a caller-opened element
//   - cycle: the visible ??include cycle: a → b → a?? marker, the splice skipped,
//     assembly continues (before/after content intact); the chain seeds from the
//     master via selfSrc so the FULL chain is named
//   - typed-twice legality: the same file included at two sites splices twice; its
//     duplicate ids fall to the ordinary duplicate-id handling, not an assembler error
//   - a missing include target renders the visible load-failure marker
//   - where an include is followed (§Transclusion, "Where an include is followed"): only at
//     the top of its file; its file is not read anywhere else. Where the reader's place does
//     not read it (a box, a quotation, a list item, a note, a line of text) it is shown as
//     typed, with the reader's run warning at its line (shorthand-syntax.md, "Authoring
//     directives"). Where the reader reads it (a minipage's words, a document of their own) it
//     is shown as the include's box with one sentence. A page whose only includes stand so is
//     not put together; the browser's reading shows the same. A structural entry the reader reads there keeps its
//     heading. An include at the top is still followed, and says nothing.

import assert from 'node:assert/strict';
import { buildEnscribePipeline } from '../src/interpreter/index.js';
import { assembleMasterDocument, hasMasterSrcEntries } from '../src/master-document/assemble.js';
import { readPage } from '../src/master-document/read-page.js';
import { renderMasterAsync } from '../src/interpreter/browser.js';
import { messageFileName } from '../src/core/message-file.js';

// An fs-free harness: files live in a map; resolve is identity (map keys are the
// composed master-relative paths — exactly the browser preload shape).
function render(files, masterName = 'master.emd', warnings = [], reads = []) {
  const proc = buildEnscribePipeline({});
  const tree = assembleMasterDocument({
    source: files[masterName],
    readFile: (p) => {
      reads.push(p);
      if (!(p in files)) throw new Error(`no such file: ${p}`);
      return files[p];
    },
    resolve: (rel) => rel,
    parse: (s) => proc.parse(s),
    warn: (m) => warnings.push(m),
    selfSrc: masterName,
  });
  const file = { data: {} };
  return String(proc.stringify(proc.runSync(tree, file), file));
}

// Read a page as every way of building reads it (readPage), with its files in a map: the run's tree, its file, its
// page and the names its reader was asked for.
function readThrough(files, name = 'master.emd') {
  const proc = buildEnscribePipeline({});
  const asked = [];
  const reader = {
    readFile: (n) => { asked.push(n); if (!(n in files)) throw new Error('file not found'); return files[n]; },
    ran: () => {},
  };
  const got = readPage(files[name], { name, here: '', path: name, reader, pipelineFor: () => proc });
  return { ...got, html: String(proc.stringify(got.tree, got.file)), asked };
}

// The sentence an include not followed says (master-document.md §Transclusion, "Where an include is followed"), and
// what the page shows of each.
const NOT_FOLLOWED = (tag) => `<${tag}> stands inside a tag, a quotation, a list item or a line of text, so its file is not brought in: move it out to a line of its own.`;
const count = (hay, needle) => hay.split(needle).length - 1;
const boxes = (html, kind = 'include') => [...html.matchAll(new RegExp(`<div class="enscribe-${kind}-error"[^>]*>([\\s\\S]*?)<\\/div>`, 'g'))]
  .map((m) => m[1].replace(/&#x3C;/g, '<'));
// The boxes in a run's tree, with their places.
const boxNodes = (tree) => {
  const found = [];
  (function walk(x) {
    if (!x || typeof x !== 'object') return;
    if (x.type === 'enscribeTag' && /^__(include|master-src)-error$/.test(x.tagname)) found.push(x);
    for (const k of ['children', 'content']) if (Array.isArray(x[k])) x[k].forEach(walk);
  })(tree);
  return found;
};
const notFollowedSaid = (file) => file.messages.filter((m) => m.source === 'include' && m.ruleId === 'not-followed');
// The reader's run warning for an include its place does not read (shorthand-syntax.md, "What each place reads").
const notReadSaid = (file) => file.messages.filter((m) => m.ruleId === 'not-read' && /^include — /.test(m.reason));
const TYPED = '&#x3C;include src=part.emd />';

// One include in each place where it is not followed, written for this test; part.emd's words must appear nowhere. The
// reader does not read it in the first seven places; it reads it in the last, a minipage.
const PLACES = [
  '<meta type=article>\n<title | Places>\n</meta>', '',
  'Lead.', '',
  '<aside>', 'In a box.', '', '<include src=part.emd />', '</aside>', '',
  '> In a quotation.', '>', '> <include src=part.emd />', '',
  '<blockquote>', 'In a quotation tag.', '', '<include src=part.emd />', '</blockquote>', '',
  '- In a list item.', '', '  <include src=part.emd />', '',
  '<list>', '<li> In an item tag.', '', '<include src=part.emd />', '</list>', '',
  'A note.<note | Its words. <include src=part.emd />>', '',
  'A line with <include src=part.emd /> in it.', '',
  '<minipage>', 'In a minipage.', '', '<include src=part.emd />', '</minipage>', '',
  'End.', '',
].join('\n');

export async function run() {
  let passed = 0;

  // ── the motivating example: prose, include, prose, include, prose ───────────
  {
    const html = render({
      'master.emd': '<meta type=article>\n<title | T>\n</meta>\n\nOpening prose.\n\n<include src=one.emd />\n\nBetween the includes.\n\n<include src=two.emd />\n\nClosing prose.\n',
      'one.emd': 'First spliced.\n',
      'two.emd': 'Second spliced.\n',
    });
    const order = ['Opening prose', 'First spliced', 'Between the includes', 'Second spliced', 'Closing prose']
      .map((s) => html.indexOf(s));
    assert.ok(order.every((i) => i >= 0), 'all five passages render');
    assert.deepEqual([...order].sort((a, b) => a - b), order, 'document order preserved through the splices');
    console.log('PASS: prose, include, prose, include, prose — each splices at its spot');
    passed++;
  }

  // ── nested include; paths compose file-relative ──────────────────────────────
  {
    const html = render({
      'master.emd': '<meta type=article>\n<title | T>\n</meta>\n\n<include src=deep/mid.emd />\n',
      'deep/mid.emd': 'Middle content.\n\n<include src=leaf.emd />\n',
      'deep/leaf.emd': 'Leaf content (deep/-relative).\n',
    });
    assert.match(html, /Middle content/, 'mid splices');
    assert.match(html, /Leaf content/, 'leaf splices — src resolved relative to deep/mid.emd, not the master');
    console.log('PASS: nested include, paths composed file-relative (recursively)');
    passed++;
  }

  // #620: a chapter can supply a section from a file beside it, just like the master.
  {
    const warnings = [], reads = [];
    const html = render({
      'master.emd': '<meta type=book>\n<title | Two>\n</meta>\n\n<chapter src=ch/ch1.emd />\n',
      'ch/ch1.emd': '<meta>\n<title | Chapter One>\n</meta>\n\n<section src=sub.emd />\n\nAfter the section file.\n',
      'ch/sub.emd': '<meta>\n<title | Sub Section>\n</meta>\n\nSub section words.\n\n<include src=more.emd />\n',
      'ch/more.emd': 'More words.\n',
    }, 'master.emd', warnings, reads);
    assert.deepEqual(reads, ['ch/ch1.emd', 'ch/sub.emd', 'ch/more.emd']);
    assert.match(html, /<section id="sec:sub-section">[\s\S]*?<h3>Sub Section<\/h3>[\s\S]*?Sub section words\.[\s\S]*?More words\.[\s\S]*?After the section file\.[\s\S]*?<\/section>/);
    assert.deepEqual(warnings, []);
    console.log('PASS: #620 — a chapter splices its sourced section and inner include in place');
    passed++;
  }

  {
    const warnings = [];
    const html = render({
      'master.emd': '<meta type=article>\n<title | T>\n</meta>\n\n<include src=part.emd />\n',
      'part.emd': '<section src=./part.emd />\n\n<section src=missing.emd | Still here>\n\nAfter.\n',
    }, 'master.emd', warnings);
    assert.match(html, /include cycle: part\.emd → part\.emd/);
    assert.match(html, /Still here[\s\S]*?enscribe-master-src-error[\s\S]*?After\./);
    assert.ok(warnings.some((m) => m.includes('cycle detected')));
    assert.ok(warnings.includes('include: could not load <section src=missing.emd>: no such file: missing.emd'),
      'a missing section file named in a loaded file: the one wording (no "resolved" when it is the path as written)');
    console.log('PASS: #620 — a nested cycle or missing section is visible and assembly continues');
    passed++;
  }

  // #620: a section (or chapter) entry whose file closes a loop keeps its element — its heading and
  // number — with the loop box as its body, exactly as a missing file does (master-document.md
  // §Recursion and cycles: `<section src=f | T>` is `<section | T>` + the include, and only the
  // include fails).
  {
    const warnings = [];
    const html = render({
      'book.emd': '<meta type=book>\n<title | B>\n</meta>\n\n<chapter src=ch/one.emd />\n\n<chapter src=book.emd | Again>\n\nAfter again.\n',
      'ch/one.emd': '<meta>\n<title | One>\n</meta>\n\nOne words.\n\n<section src=one.emd | Self>\n\nAfter self.\n',
    }, 'book.emd', warnings);
    assert.match(html, /<h3>Self<\/h3>[\s\S]*?include cycle: ch\/one\.emd → ch\/one\.emd[\s\S]*?After self\./,
      'the section that names its own file keeps its heading; the loop box is its body');
    assert.match(html, /<h2>Again<\/h2>[\s\S]*?include cycle: book\.emd → book\.emd[\s\S]*?After again\./,
      'a chapter that names the master keeps its heading too');
    assert.equal(warnings.filter((w) => w.includes('cycle')).length, 2, 'one warning per loop');
    console.log('PASS: #620 — a section or chapter whose file closes a loop keeps its heading, the loop box as its body');
    passed++;
  }

  // #620: every structural element can come from a file — the sections at every depth and the book
  // parts in both spellings (master-document.md §Structure entries), in the master and in any file it
  // names. Before, a sub-section, a sub-sub-section and a `<book-part type=… src>` showed their heading
  // and lost their file's text with no message.
  {
    const warnings = [];
    const article = render({
      'master.emd': '<meta type=article>\n<title | T>\n</meta>\n\n<section src=sec.emd | Sec>\n\nAfter sec.\n\n<sub-section src=top-sub.emd | Top sub>\n',
      'sec.emd': 'Sec words.\n\n<sub-section src=parts/sub.emd | Sub>\n',
      'parts/sub.emd': 'Sub words.\n\n<sub-sub-section src=deep.emd | Deep>\n',
      'parts/deep.emd': 'Deep words.\n',
      'top-sub.emd': 'Top sub words.\n',
    }, 'master.emd', warnings);
    assert.match(article,
      /<h2>Sec<\/h2>[\s\S]*?Sec words\.[\s\S]*?<h3>Sub<\/h3>[\s\S]*?Sub words\.[\s\S]*?<h4>Deep<\/h4>[\s\S]*?Deep words\.[\s\S]*?After sec\.[\s\S]*?<h3>Top sub<\/h3>[\s\S]*?Top sub words\./,
      'a sub-section and a sub-sub-section bring their files in, in the master and below it');
    const book = render({
      'book.emd': '<meta type=book>\n<title | B>\n</meta>\n\n<book-part type=chapter src=ch.emd | Canonical>\n\nAfter canonical.\n',
      'ch.emd': 'Chapter words.\n\n<book-part type=appendix src=app.emd | Notes>\n',
      'app.emd': 'Appendix words.\n',
    }, 'book.emd', warnings);
    assert.match(book, /<h2>Canonical<\/h2>[\s\S]*?Chapter words\./, 'a `<book-part type=chapter src>` brings its file in');
    assert.match(book, /Notes[\s\S]*?Appendix words\./, 'a `<book-part>` named inside a chapter file brings its file in');
    assert.deepEqual(warnings, [], 'no warning');
    console.log('PASS: #620 — sub-sections, sub-sub-sections and `<book-part>` in its full spelling can come from a file');
    passed++;
  }

  // #620, Ariel's ruling (a): a reference list stands where its file is spliced. In any file the master
  // names, by any route (a section tag, an include) and at any depth, a `<bibliography>` inside a chapter
  // stands in that chapter — as if typed in the chapter's own file (master-document.md §Citations). What it holds is
  // named on it (references-from): here every work the book cites, the default (reply 39-100).
  {
    const LIB = '<data>\n<library bibtex |\n@book{h1, title={Herons}, year=2001}\n@book{h2, title={Egrets}, year=2002}\n@book{h3, title={Storks}, year=2003}\n>\n</data>\n';
    const bookOf = (files) => render({ 'book.emd': `<meta type=book>\n<title | B>\n</meta>\n\n<chapter src=ch/one.emd />\n\n<include src=between.emd />\n\n<chapter src=ch/two.emd />\n\n${LIB}`, ...files }, 'book.emd');
    // Chapter Two cites and holds no list: it gets none (reply 39-100 takes out rule 2), and "no book-level list" says
    // that chapter One's list stayed in its chapter.
    const base = {
      'between.emd': 'Between cites <cite @h2>.\n',
      'ch/two.emd': '<meta>\n<title | Two>\n</meta>\n\nTwo cites <cite @h3>.\n',
    };
    // the list in a file that the chapter file INCLUDES (today: the book's list, at the end)
    const viaInclude = bookOf({ ...base, 'ch/one.emd': '<meta>\n<title | One>\n</meta>\n\nOne cites <cite @h1>.\n\n<include src=refs.emd />\n', 'ch/refs.emd': '<bibliography />\n' });
    // the list in a SECTION file inside the chapter file
    const viaSection = bookOf({ ...base, 'ch/one.emd': '<meta>\n<title | One>\n</meta>\n\nOne cites <cite @h1>.\n\n<section src=refs.emd | Sources>\n', 'ch/refs.emd': '<bibliography />\n' });
    // the list typed in the chapter file itself — the reference both must equal
    const typed = bookOf({ ...base, 'ch/one.emd': '<meta>\n<title | One>\n</meta>\n\nOne cites <cite @h1>.\n\n<bibliography />\n' });
    const chapterOne = (html) => html.slice(html.indexOf('<h2>One</h2>'), html.indexOf('<h2>Two</h2>'));
    for (const [label, html] of [['typed in the chapter file', typed], ['included into the chapter file', viaInclude], ['in a section file', viaSection]]) {
      const one = chapterOne(html);
      assert.match(one, /<bibliography>[\s\S]*?csl-entry-id="h1"[\s\S]*?<\/bibliography>/, `${label}: the list stands in chapter One`);
      assert.ok(/csl-entry-id="h3"/.test(one), `${label}: and holds every work the book cites, chapter Two's too`);
      assert.ok(!/<book-back>[\s\S]*<bibliography>/.test(html), `${label}: no book-level list at the end`);
      assert.ok(!/<bibliography>/.test(html.slice(html.indexOf('<h2>Two</h2>'))), `${label}: chapter Two holds no list: none is added`);
    }
    // a list in a file the MASTER includes between two chapters stands inside the chapter before it
    const between = bookOf({ ...base, 'between.emd': 'Between cites <cite @h2>.\n\n<bibliography />\n', 'ch/one.emd': '<meta>\n<title | One>\n</meta>\n\nOne cites <cite @h1>.\n' });
    assert.match(chapterOne(between), /<bibliography>[\s\S]*?csl-entry-id="h2"[\s\S]*?<\/bibliography>/, 'an included list between chapters stands in the chapter before it');
    assert.ok(!/<book-back>[\s\S]*<bibliography>/.test(between), 'and not the book\'s');
    // a list in a file the master includes BEFORE the first chapter stands where it is written, with the book's opening
    // words, in the front: a list with no title makes no part of its own (reply 39-90)
    const front = render({
      'book.emd': `<meta type=book>\n<title | B>\n</meta>\n\nLead cites <cite @h3>.\n\n<include src=front.emd />\n\n<chapter src=ch/one.emd />\n\n${LIB}`,
      'front.emd': 'Front words.\n\n<bibliography />\n',
      'ch/one.emd': '<meta>\n<title | One>\n</meta>\n\nOne cites <cite @h1>.\n',
    }, 'book.emd');
    assert.match(front, /<book-front>[\s\S]*?<bibliography>[\s\S]*?csl-entry-id="h1"[\s\S]*?csl-entry-id="h3"[\s\S]*?<\/book-front>/, 'a list standing before the first chapter stands in the front, holding every work');
    assert.ok(!/book-part-type="bibliography"/.test(front), 'with no part of its own');
    assert.ok(!/<book-back>/.test(front), 'and nothing is left in the back');
    // an article: a section file's list is the article's list, and it stands where it is written, between that section
    // and the next (#521; ruled by Ariel, 2026-12-24: "if they choose it, that's where it goes")
    const article = render({
      'a.emd': `<meta type=article>\n<title | A>\n</meta>\n\nLead cites <cite @h1>.\n\n<section src=s.emd | S>\n\n<section | Next>\n\nNext cites <cite @h3>.\n\n${LIB}`,
      's.emd': 'S cites <cite @h2>.\n\n<bibliography />\n',
    }, 'a.emd');
    assert.match(article, /<h2>S<\/h2>[\s\S]*?<bibliography>[\s\S]*?csl-entry-id="h1"[\s\S]*?csl-entry-id="h3"[\s\S]*?<\/bibliography>[\s\S]*?<h2>Next<\/h2>/, 'article: the list is the article\'s, where it is written, between S and Next');
    assert.ok(!/<article-back>[\s\S]*<bibliography>/.test(article), 'article: and not at its end');
    console.log('PASS: #620 — a reference list in any named file, by any route, is the list of the chapter it stands in');
    passed++;
  }

  // ── structure crosses the boundary: deepest-open-container ──────────────────
  {
    // chapter1.emd ends with an OPEN sub-section (the spec's own example): master
    // text after the include lands INSIDE it — exactly as if typed in one file.
    const html = render({
      'master.emd': '<meta type=article>\n<title | T>\n</meta>\n\n<include src=part.emd />\n\nMore master text.\n',
      'part.emd': '<section | Outer>\n\nSection prose.\n\n<sub-section | Fine print>\n\nSome fine print.\n',
    });
    const sub = html.slice(html.indexOf('<sub-section'), html.indexOf('</sub-section>'));
    assert.match(sub, /More master text/, 'text after the include lands in the deepest open container (the sub-section)');
    console.log('PASS: an element opened in an included file stays open — deepest-open-container');
    passed++;
  }

  // ── structure crosses the boundary: peer-close from inside the splice ───────
  {
    // The caller opens a section; the included file opens a PEER section — the file
    // boundary is invisible to peer-closing, so the caller's section closes.
    const html = render({
      'master.emd': '<meta type=article>\n<title | T>\n</meta>\n\n<section | Caller>\n\nCaller prose.\n\n<include src=peer.emd />\n',
      'peer.emd': '<section | Peer>\n\nPeer prose.\n',
    });
    const caller = html.slice(html.indexOf('Caller prose'), html.indexOf('Peer prose'));
    assert.match(caller, /<\/section>/, "the included file's peer section closed the caller's section");
    console.log('PASS: a peer tag inside an included file closes a caller-opened element');
    passed++;
  }

  // ── cycle: visible marker naming the FULL chain, splice skipped, assembly continues ──
  {
    const warnings = [];
    const html = render({
      'master.emd': '<meta type=article>\n<title | T>\n</meta>\n\nBefore.\n\n<include src=b.emd />\n\nAfter.\n',
      'b.emd': 'B content.\n\n<include src=master.emd />\n',
    }, 'master.emd', warnings);
    assert.match(html, /\?\?include cycle: master\.emd → b\.emd → master\.emd\?\?/, 'the marker names the full chain');
    assert.match(html, /enscribe-include-error/, 'the marker renders in the visible error family');
    assert.match(html, /Before\./, 'content before the cycle renders');
    assert.match(html, /After\./, 'content after the cycle renders — assembly continued');
    assert.match(html, /B content/, "the non-cyclic part of b.emd spliced");
    assert.ok(warnings.some((w) => /cycle detected/.test(w) && /master\.emd → b\.emd → master\.emd/.test(w)),
      'the warning carries the chain as provenance');
    console.log('PASS: cycle — visible ??include cycle: a → b → a?? marker, skipped splice, assembly continues');
    passed++;
  }

  // ── typed-twice legality + ordinary duplicate-id handling ────────────────────
  {
    const warnings = [];
    const html = render({
      'master.emd': '<meta type=article>\n<title | T>\n</meta>\n\n<include src=frag.emd />\n\nBetween.\n\n<include src=frag.emd />\n',
      'frag.emd': '<figure #fig:x | A captioned figure.>\n\nFragment prose.\n',
    }, 'master.emd', warnings);
    assert.equal((html.match(/Fragment prose/g) ?? []).length, 2, 'the same file splices at BOTH sites (typed-twice)');
    assert.doesNotMatch(html, /include cycle/, 'double inclusion is not a cycle');
    // The duplicate #fig:x falls to the ordinary duplicate-id diagnostics — the
    // assembler itself neither errors nor dedupes (one id renders; the collision is
    // the ordinary #403-family concern, not an assembly failure).
    assert.equal((html.match(/id="fig:x"/g) ?? []).length >= 1, true, 'the id renders (no assembler-level suppression)');
    console.log('PASS: typed-twice is legal; duplicate ids fall to ordinary handling');
    passed++;
  }

  // ── missing include target: visible load-failure marker ─────────────────────
  {
    const html = render({
      'master.emd': '<meta type=article>\n<title | T>\n</meta>\n\nBefore.\n\n<include src=nope.emd />\n\nAfter.\n',
    });
    assert.match(html, /enscribe-include-error/, 'a visible marker, never a silent drop');
    assert.match(html, /could not load/, 'the message names the failure');
    assert.match(html, /After\./, 'assembly continues');
    console.log('PASS: a missing include target degrades visibly and assembly continues');
    passed++;
  }

  // ── #413 S1: a missing STRUCTURAL child (<chapter src>) — flagged placeholder, BOTH channels,
  //    the chapter keeps its number (never-fail, doctrine). Distinct from a failed <include>. ──
  {
    const warnings = [];
    const html = render({
      'master.emd': '<meta type=book>\n<title | B>\n</meta>\n\n<chapter src=ch1.emd | First>\n\n<chapter src=missing.emd | Second>\n',
      'ch1.emd': '<meta>\n<title | First>\n</meta>\n\nChapter one body.\n',
    }, 'master.emd', warnings);
    // Channel 1 — the in-document flagged placeholder in the error family (NOT the include family):
    assert.match(html, /enscribe-master-src-error/, 'S1: the missing child renders the master-src error family flag (not a bare <p>)');
    assert.match(html, /role="alert"/, 'S1: the placeholder carries role=alert so the family CSS styles it');
    // (the pipeline typography turns the message's straight quotes into curly quotes, hence the . for the quote)
    // #620: one wording for both kinds of entry, on the page and in the message.
    assert.match(html, /could not load &#x3C;chapter src=missing\.emd>: no such file: missing\.emd/, 'S1: the flag names the tag and the missing source as written');
    // Channel 2 — the stream warning names the failure, in the same words:
    assert.ok(warnings.some((w) => w === 'include: could not load <chapter src=missing.emd>: no such file: missing.emd'),
      'S1: the CLI/console warning names the missing chapter source (second channel)');
    // Never-fail: the chapter is still emitted as a numbered book-part — it keeps its number/title.
    assert.match(html, /Chapter one body/, 'S1: the sibling chapter still renders (assembly continues)');
    assert.equal((html.match(/book-part-type=/g) || []).length, 2, 'S1: the missing chapter keeps its <book-part> — it is still numbered, not dropped');
    assert.ok(html.indexOf('Second') >= 0, 'S1: the missing chapter keeps its title (pipe override survives)');
    console.log('PASS: #413 S1 — a missing structural child renders a flagged placeholder, keeps its number, and warns (both channels)');
    passed++;
  }

  // ── #413 S3: a deferred placement marker (<toc>; <endnotes> is placed since #998) in MASTER scope leaves a visible
  //    placeholder + a warning, instead of vanishing silently. Both channels. ──
  {
    const warnings = [];
    const html = render({
      'master.emd': '<meta type=book>\n<title | B>\n</meta>\n\n<toc />\n\n<chapter src=ch1.emd | First>\n',
      'ch1.emd': '<meta>\n<title | First>\n</meta>\n\nChapter one body.\n',
    }, 'master.emd', warnings);
    // Channel 1 — the in-document placeholder (family voice), naming the deferred marker:
    assert.match(html, /enscribe-placement-error/, 'S3: the deferred <toc> leaves a visible placeholder (not a silent drop)');
    assert.match(html, /toc. placement in a multi-file .master. build is deferred/, 'S3: the placeholder names the deferred construct');
    // Channel 2 — the stream warning:
    assert.ok(warnings.some((w) => /master: <toc> placement marker is deferred/.test(w)),
      'S3: the CLI/console warning names the deferred placement (second channel)');
    // Neither channel names an issue (reply 32-15): an author reading the page or the build does not know one.
    const ISSUE = /(?:^|[\s(\[])#\d+/;
    const placeholder = /enscribe-placement-error[^>]*>([\s\S]*?)<\//.exec(html)?.[1] ?? '';
    assert.ok(!ISSUE.test(placeholder), `S3: the placeholder names no issue: ${placeholder}`);
    assert.deepEqual(warnings.filter((w) => ISSUE.test(w)), [], 'S3: the warning names no issue');
    assert.match(html, /Chapter one body/, 'S3: the rest of the book still assembles');
    console.log('PASS: #413 S3 — a deferred master-scope placement marker leaves a visible placeholder + warns (both channels)');
    passed++;
  }

  // ── where an include is followed: only at the top of its file; anywhere else, one sentence ──
  {
    const files = { 'master.emd': PLACES, 'part.emd': 'INCLUDED_WORDS\n' };
    const proc = buildEnscribePipeline({});
    assert.equal(hasMasterSrcEntries(proc.parse(PLACES)), false, 'a page whose only includes stand inside something is not put together');
    const { html, file, asked, tree } = readThrough(files);
    assert.deepEqual(asked, [], 'no file is read');
    assert.ok(!html.includes('INCLUDED_WORDS'), 'no included words on the page');
    const written = PLACES.split('\n').flatMap((l, i) => (l.includes('<include') ? [i + 1] : []));
    // The first seven: shown as typed, each with the reader's run warning at its line.
    assert.equal(count(html, TYPED), 7, `shown as typed in each of the seven places the reader does not read it\n${html}`);
    const notRead = notReadSaid(file);
    assert.deepEqual(notRead.map((m) => m.line), written.slice(0, 7), `the reader's run warning at each one's line: ${notRead.map(String).join(' | ')}`);
    assert.ok(notRead.every((m) => / stands at the top of a file\.$/.test(m.reason)), 'each says where an include stands');
    // The last, which the reader reads: the include's box, with the one sentence. A minipage's run is its own, and its
    // messages are the document's (#958, group D): this run says the sentence once, at the include's line.
    assert.deepEqual(boxNodes(tree), [], "no box in this run's tree: the minipage's box is its own run's");
    const shown = boxes(html);
    assert.equal(shown.length, 1, `one box, in the minipage: ${JSON.stringify(shown)}`);
    assert.ok(shown[0].includes(NOT_FOLLOWED('include src=part.emd')), `the one sentence: ${shown[0]}`);
    assert.ok(!/not allowed inside a minipage/.test(html), "the minipage's own message is gone");
    assert.deepEqual(notFollowedSaid(file).map((m) => m.line), [written.at(-1)], 'the run says the sentence once, at its line: the minipage\'s messages are the document\'s');
    assert.deepEqual(file.messages.filter((m) => /unknown tag/.test(m.reason)).map(String), [], 'nothing calls it an unknown tag');
    console.log("PASS: an include not at the top of its file: shown as typed with the reader's run warning in seven places, the include's box in a minipage, no file read");
    passed++;
  }

  // ── an include at the top is still followed and says nothing; one beside it in a box is marked ──
  {
    const { html, file, asked } = readThrough({
      'master.emd': '<meta type=article>\n<title | Both>\n</meta>\n\nBefore.\n\n<include src=part.emd />\n\n<aside>\n<include src=part.emd />\n</aside>\n\nAfter.\n',
      'part.emd': 'INCLUDED_WORDS\n',
    });
    assert.deepEqual(asked, ['part.emd'], 'the file is read once, for the include at the top');
    assert.equal(html.split('INCLUDED_WORDS').length - 1, 1, 'its words stand once, where the include at the top stands');
    assert.ok(html.indexOf('Before.') < html.indexOf('INCLUDED_WORDS'), 'in its place');
    assert.equal(count(html, TYPED), 1, 'the include in the box is shown as typed');
    assert.equal(notReadSaid(file).length, 1, 'and said once; the one at the top says nothing');
    assert.deepEqual(boxes(html), [], 'no box');
    console.log('PASS: an include at the top of its file is still followed and says nothing; one in a box beside it is shown as typed');
    passed++;
  }

  // ── a structural entry inside a box, in a file brought in: its element is kept, as when its file cannot be read ──
  {
    const { html, file, asked } = readThrough({
      'master.emd': '<meta type=article>\n<title | Parts>\n</meta>\n\n<include src=part.emd />\n',
      'part.emd': 'Part words.\n\n<aside>\n<section src=inner.emd | Inside the box>\n\nBox words.\n\n<section src=untitled.emd />\n</aside>\n',
      'inner.emd': 'INNER_WORDS\n',
      'untitled.emd': 'UNTITLED_WORDS\n',
    });
    assert.deepEqual(asked, ['part.emd'], 'inner.emd and untitled.emd are not read');
    assert.ok(!html.includes('INNER_WORDS') && !html.includes('UNTITLED_WORDS'), 'their words are not on the page');
    assert.match(html, /Inside the box/, 'the heading as written is kept');
    // #587: an entry with no title of its own has none, as one whose file gives none: it is the section written there
    // with no title, its box aside.
    const lastSection = (page) => {
      const box = page.slice(page.indexOf('<aside'), page.indexOf('</aside>'));
      return box.slice(box.lastIndexOf('<section')).replace(/\s*<div class="enscribe-master-src-error"[^>]*>[\s\S]*?<\/div>/, '');
    };
    const writtenThere = readThrough({
      'master.emd': '<meta type=article>\n<title | Parts>\n</meta>\n\n<include src=part.emd />\n',
      'part.emd': 'Part words.\n\n<aside>\n<section src=inner.emd | Inside the box>\n\nBox words.\n\n<section />\n</aside>\n',
    }).html;
    assert.ok(!html.includes('Title Missing'), 'nothing prints "Title Missing" (#587)');
    assert.equal(lastSection(html), lastSection(writtenThere), 'an entry with no title of its own has none, as a section written there with none (#587)');
    assert.deepEqual(boxes(html), [], 'no include box');
    assert.deepEqual(boxes(html, 'master-src').map((w) => w.trim().replace(/^⚠ \?\?|\?\?$/g, '')),
      [NOT_FOLLOWED('section src=inner.emd'), NOT_FOLLOWED('section src=untitled.emd')],
      "a structural entry's own box, as when its file cannot be read, naming the entry");
    const said = notFollowedSaid(file);
    assert.equal(said.length, 2, 'said once for each');
    assert.equal(messageFileName(said[0]), 'part.emd', 'the message names the file the entry is written in');
    console.log('PASS: a structural entry in a box of an included file keeps its element and its kind of box; its file is not read, and the run says so');
    passed++;
  }

  // ── the browser's reading shows the same box ──
  {
    const html = await renderMasterAsync(PLACES, { loadSource: async () => 'INCLUDED_WORDS\n' });
    assert.ok(!html.includes('INCLUDED_WORDS'), 'no included words');
    assert.equal(count(html, TYPED), 7, 'shown as typed in the seven places the reader does not read it');
    assert.equal(boxes(html).length, 1, 'one box, in the minipage');
    assert.ok(boxes(html).every((w) => w.includes(NOT_FOLLOWED('include src=part.emd'))), 'the one sentence');
    console.log("PASS: the browser's reading shows the same in each place: typed in seven, a box in the minipage");
    passed++;
  }

  // ── #426: the assembly gate is STRUCTURAL — verbatim src-forms never trigger it ──
  // The contract behind master-document.md §"Substitution before structure": a document enters
  // the assembly path only when its PARSED tree carries an actual src-bearing entry. A src-form
  // inside a code fence or inline-code span is a text node, never an entry.
  {
    const proc = buildEnscribePipeline({});
    const parse = (s) => proc.parse(s);
    // Real entries → TRUE
    assert.equal(hasMasterSrcEntries(parse('<meta type=article>\n<title | A>\n</meta>\n\n<section src=s.emd | S>\n')), true,
      'a real <section src> triggers the gate');
    assert.equal(hasMasterSrcEntries(parse('Prose.\n\n<include src=part.emd />\n\nMore.\n')), true,
      'a real <include src> triggers the gate');
    // Fenced / inline-code src-forms → FALSE (the #426 regression's exact shape)
    assert.equal(hasMasterSrcEntries(parse('Teaching:\n\n```\n<include src=methods.emd />\n<chapter src=ch1.emd | One>\n```\n')), false,
      'a FENCED <include src>/<chapter src> example does NOT trigger the gate');
    assert.equal(hasMasterSrcEntries(parse('Splice a file with `<include src=methods.emd />` at its call site.\n')), false,
      'an INLINE-CODE <include src> mention does NOT trigger the gate');
    // The pre-#426 raw regex would have matched all four; the structural gate splits them correctly.
    console.log('PASS: #426 — the assembly gate is structural: real src-entries trigger, fenced/inline src-forms do not');
    passed++;
  }

  // ── #426: one document, both shapes — assembles the REAL entry, ignores the FENCED example ──
  // The load-bearing case: a page that TEACHES <include src> in a fence AND genuinely uses one.
  {
    const reads = [];
    const warnings = [];
    const html = render({
      'master.emd':
        '<meta type=article>\n<title | Mixed>\n</meta>\n\n' +
        'How to transclude — write this:\n\n' +
        '```\n<include src=NEVER_READ.emd />\n```\n\n' +   // fenced: documentation, must NOT be read
        'And here is a real one:\n\n' +
        '<include src=real.emd />\n\n' +
        'End.\n',
      'real.emd': 'REAL_CHILD_BODY spliced in.\n',
    }, 'master.emd', warnings, reads);
    assert.match(html, /REAL_CHILD_BODY/, 'the real <include src=real.emd> assembled its child');
    assert.match(html, /NEVER_READ\.emd/, 'the fenced example text survives verbatim (shown, not spliced)');
    assert.ok(!reads.includes('NEVER_READ.emd'), 'the FENCED example file was never read (not treated as a live include)');
    assert.deepEqual(warnings, [], 'no could-not-load warning for the fenced example');
    console.log('PASS: #426 — a document teaching <include src> in a fence AND using one: real assembles, fenced ignored');
    passed++;
  }

  console.log(`include (#424, #426, #620, #627): ${passed}/20 passed`);
  assert.equal(passed, 20, 'every include case ran');
}
