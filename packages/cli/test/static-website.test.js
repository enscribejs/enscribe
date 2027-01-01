// `enscribe build -o <dir> <website-master>` — the static website emitter (#246 / #278).
//
// buildStaticWebsite walks a <meta type=website> master's nav and returns Map(outputPath → html)
// for a static site whose OUTPUT mirrors the nav TREE (#278 slice 1). This gate proves the shape on a
// mini fixture site (a page-directory article + a flat article + a page under a <nav-group> + a
// two-chapter book): home maps to the dist root; every other page lives at its nav-path
// <group…>/<slug>/index.html; a book-page's chapters nest under its nav-path dir; the website nav
// chrome is injected; and cross-page links are PRETTY trailing-slash path URLs relative to the current
// page's depth (home → the right number of ../ to root), not absolute /… and not the SPA's ?page=.

import assert from 'node:assert';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve, posix } from 'node:path';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, existsSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { JSDOM } from 'jsdom';
import { buildStaticWebsite as buildSite, resolvePageSource, pageAddresses } from '../src/static-website.js';
import { buildWebsiteSaying } from './website-says.mjs';
import { KATEX_CDN_URL, MERMAID_CDN_URL, ABCJS_CDN_URL } from '@enscribejs/enscribe';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Every warning of every website this file builds names no issue (reply 32-15): an author reading a build
// does not know one. An issue is `#` and digits after a space, a bracket or the start, as check 8 of the
// table compiler reads it (packages/ehtml/build/interchange.js).
const ISSUE = /(?:^|[\s(\[])#\d+/;
function buildStaticWebsite(opts) {
  const result = buildWebsiteSaying(opts);
  const naming = result.said.filter((w) => ISSUE.test(w));
  assert.deepEqual(naming, [], `a warning of a website build names an issue: ${naming.join(' | ')}`);
  return result;
}
// What a build says of the whole site, on the site's record (website.md, "What a site says of itself").
const sayings = (result) => result.record.messages.map((m) => m.reason);
const FIX = resolve(__dirname, 'fixtures/website-mini');

export async function run_tests() {
  const masterSource = readFileSync(join(FIX, 'index.emd'), 'utf8');
  // What each page's run says, which the build reports (a link by name's sentences among it; website.md, "What a link by
  // name says").
  const reported = [];
  const built = buildStaticWebsite({ masterSource, masterDir: FIX, defaultCss: '/* default.css */', diagnostics: { report: (file) => reported.push(...file.messages) } });
  const { pages } = built;
  const linkSaid = (rule) => reported.filter((m) => m.source === 'link' && m.ruleId === rule).map((m) => m.reason);

  // ── page-dir resolution (#278): a directory src resolves to <src>/index.emd ──────────────────
  {
    const home = resolvePageSource(FIX, 'home');
    assert.ok(home && home.sourcePath.endsWith(join('home', 'index.emd')), 'a page-directory src → <src>/index.emd');
    const about = resolvePageSource(FIX, 'about');
    assert.ok(about && about.sourcePath.endsWith('about.emd'), 'a flat src → <src>.emd');
    assert.equal(resolvePageSource(FIX, 'nope'), null, 'an unresolvable src → null');
    console.log('PASS: static-website — page-dir resolution (dir → index.emd; flat → .emd)');
  }

  // ── #716, #719: no page links to a live copy of the site: the build makes none. (An editor on the page itself is
  //    `<config +editable />`, editable-website.test.js, where the old word's message is held too.)
  for (const config of ['', 'playground=about']) {
    const built = buildStaticWebsite({ masterSource: masterSource.replace('<config ', `<config ${config} `), masterDir: FIX, defaultCss: '' });
    for (const [path, html] of built.pages) assert.ok(!/live\/\?page=|Open in playground/.test(html), `"${config}": ${path} has no link to a live copy`);
  }
  console.log('PASS: static-website — no page links to a live copy the build does not make');

  // ── output shape: a page stands where its file stands (spec-internal-links.md, "Output URLs"); home at root ──
  {
    assert.ok(pages.has('index.html'), 'the home page maps to the dist-root index.html');
    assert.ok(!pages.has('home/index.html'), 'home does NOT also emit home/index.html (the home page is the dist root)');
    assert.ok(pages.has('about.html'), 'a page written in about.emd → about.html');
    assert.ok(pages.has('deep.html'), 'a page under the "Resources" nav-group stands where its file stands: deep.html');
    assert.ok(!pages.has('resources/deep-page/index.html'), 'the group makes no folder');
    assert.ok(pages.has('guide/index.html'), 'a book page → guide/index.html (book index)');
    const guideChapters = [...pages.keys()].filter((k) => k.startsWith('guide/') && k !== 'guide/index.html');
    assert.ok(guideChapters.length >= 2, `a book page emits its chapters nested under guide/ (got ${guideChapters.length})`);
    // The only expected sentences are #289's of a link to a name made from a title (the fixture links to un-pinned
    // pages on purpose), which each page's run says; a render failure or any other warning is a real problem. What the
    // build says of the whole site, its record, holds nothing.
    assert.deepEqual(sayings(built), [], 'the build says nothing of its own');
    // (about.emd writes `<meta slug=about>` in a sentence, which a line of text does not read: its run says it is shown as
    // typed, the fixture's own.)
    const others = reported.filter((m) => !(m.source === 'link' && m.ruleId === 'derived-name') && !/^meta — not read in a line of text; shown as typed\. A <meta> stands at the top of a file\.$/.test(m.reason));
    assert.deepEqual(others.map((m) => m.reason), [], 'only derived-name link sentences, no render failures');
    assert.ok(reported.filter((m) => m.source === 'link').every((m) => m.line != null), 'each link sentence names its line');
    console.log('PASS: static-website — a page stands where its file stands (home→root, a grouped page at its file, book nested)');
  }

  // ── #393/W12: per-page head metadata — favicon links, site-name-suffixed <title>, meta description,
  //    OpenGraph/Twitter cards for a rich link unfurl. Home keeps the BARE site name; a nested page
  //    suffixes it and its favicon links go depth-relative. ──
  {
    const home = pages.get('index.html');
    const about = pages.get('about.html');
    const homeHead = home.slice(0, home.indexOf('</head>'));
    const aboutHead = about.slice(0, about.indexOf('</head>'));
    assert.ok(/<title>Mini Site<\/title>/.test(homeHead), 'W12: home <title> is the bare site name (not "Home — …")');
    assert.ok(/<title>About — Mini Site<\/title>/.test(aboutHead), 'W12: a nested page <title> is suffixed with the site name');
    // #727: this site has no assets/ folder, so its pages link no icon (the icons a site has, and their depth-relative
    // hrefs, are site-head.test.js's).
    assert.ok(!/<link rel="(?:icon|apple-touch-icon)"/.test(homeHead + aboutHead), '#727: a site with no icons links none');
    // Meta description (from the first paragraph) + OpenGraph/Twitter cards.
    assert.ok(/<meta name="description" content="[^"]+">/.test(homeHead), 'W12: a non-empty meta description is emitted');
    assert.ok(homeHead.includes('<meta property="og:site_name" content="Mini Site">'), 'W12: og:site_name is the site name');
    assert.ok(homeHead.includes('<meta property="og:title" content="Mini Site">'), 'W12: og:title (home = bare site name)');
    assert.ok(!/og:image|twitter:image/.test(homeHead), '#727: a build not told its address names no shared picture (no default address)');
    assert.ok(homeHead.includes('<meta property="og:type" content="website">'), 'W12: og:type');
    assert.ok(/<meta name="twitter:card" content="summary">/.test(homeHead), 'W12: a twitter card is emitted');
    // The favicon/OG additions must NOT disturb the guarded font/KaTeX head links (still once each).
    assert.equal((homeHead.match(/fonts\.googleapis\.com/g) || []).length, 1, 'W12: still exactly one document-fonts link in the head');
    assert.equal((homeHead.match(new RegExp(KATEX_CDN_URL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length, 1, 'W12: still exactly one KaTeX link in the head');
  }
  // A page's description is its first paragraph of prose (website.md, "Page head metadata"): a paragraph inside an
  // exhibit is the exhibit's, so a figure's title, a box's title or words and a frame's words are passed over (#992).
  {
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-description-'));
    writeFileSync(join(dir, 'index.emd'), '<meta type=website>\n<title | Field Notes>\n</meta>\n\n<nav>\n<item src="home" | Home>\n<item src="season" | Season>\n</nav>\n');
    writeFileSync(join(dir, 'home.emd'), '<meta slug=home>\n<title | Home>\n</meta>\n\nThe home page.\n');
    writeFileSync(join(dir, 'season.emd'), '<meta slug=season>\n<title | Season>\n</meta>\n\n'
      + '<fig #fig:site src=site.png title="Field site, 2024" caption="The study area." />\n\n'
      + '<aside title="A box\'s title" | A box\'s words.>\n\n'
      + '<frame title="A frame\'s title" | A frame\'s words.>\n\n'
      + 'This page reports the first season of measurements.\n');
    const { pages: p3 } = buildStaticWebsite({ masterSource: readFileSync(join(dir, 'index.emd'), 'utf8'), masterDir: dir, defaultCss: '/* css */' });
    const seasonHead = p3.get('season.html').slice(0, p3.get('season.html').indexOf('</head>'));
    for (const name of ['name="description"', 'property="og:description"', 'name="twitter:description"']) {
      assert.ok(seasonHead.includes(`<meta ${name} content="This page reports the first season of measurements.">`),
        `a page's description (${name}) is its first paragraph of prose, not a paragraph of an exhibit: ${(seasonHead.match(new RegExp(`<meta ${name}[^>]*>`)) ?? ['none'])[0]}`);
    }
  }
  // #727: told its address, a site with no picture still names none (the shared picture at the address told is
  // site-head.test.js's).
  {
    const { pages: p2 } = buildStaticWebsite({ masterSource, masterDir: FIX, defaultCss: '/* css */', siteBaseUrl: 'https://example.test/' });
    assert.ok(!/og:image/.test(p2.get('index.html')), '#727: told its address, a site with no picture names none');
  }
  console.log('PASS: static-website (#393/W12, #727) — site-name-suffixed titles, meta description, OpenGraph/Twitter cards; no icon or picture the site does not have');

  // ── chrome links are PRETTY trailing-slash path URLs, relative to the page's depth (no ?page=) ──
  {
    const home = pages.get('index.html');
    assert.ok(home.includes('enscribe-site-header'), 'the home page carries the website top bar');
    // #295: ONE shell frames every page — the page's content fragment is hosted in `<div class="content">`
    // below the sticky top nav. An ARTICLE has NO left site sidebar (the left nav is BOOKS-only — their
    // chapter rail) and NO separate on-this-page aside (its section nav, if any, rides inside its own
    // `<article>` fragment); it keeps the top bar. Match the element's class attribute, not the
    // `.enscribe-site-sidebar` CSS rule (which stays in the inlined stylesheet on every page).
    assert.ok(!/class="enscribe-site-sidebar"/.test(home), 'an article page has NO left site sidebar element');
    assert.ok(home.includes('<div class="content">'), 'the article fragment is hosted in the shell content region');
    assert.ok(home.includes('Welcome'), 'the home article body is rendered into the content region');
    // The CHROME nav links carry no ?page= (a static site has no router — they are written as pretty URLs for the page's depth).
    assert.ok(!/href="\?page=/.test(home), 'no ?page= chrome router links (a static site has no router)');
    assert.ok(!/href="[^"]*\/index\.html"/.test(home), 'no <navPath>/index.html link targets — pretty trailing-slash URLs');
    assert.ok(!/href="\/(?!\/)/.test(home), 'no absolute-path chrome links (href="/…")');
    // From home (dist root, depth 0): a page's file → `about.html`; a GROUPED page's file → `deep.html` (the group makes
    // no folder); the book's folder → `guide/`; the brand / home → `./`. Relative.
    assert.ok(home.includes('href="about.html"'), 'home → a page written in its own file is `about.html` (relative)');
    assert.ok(home.includes('href="deep.html"'), 'home → the grouped page is `deep.html`, where its file stands');
    assert.ok(home.includes('href="guide/"'), 'home → the book is `guide/`');
    assert.ok(home.includes('href="./"'), 'home → home (self) is `./`');

    // From the book's cover (guide/index.html, depth 1): one `../` back to root, then the target.
    const cover = pages.get('guide/index.html');
    assert.ok(cover.includes('href="../"'), 'the depth-1 book page links home as `../`');
    assert.ok(cover.includes('href="../about.html"'), 'the depth-1 page links a page at the top as `../about.html`');
    assert.ok(cover.includes('href="../deep.html"'), 'the depth-1 page links the grouped page as `../deep.html`');

    // a book chapter page also carries the top bar, relativized for ITS depth (guide/ = depth 1)
    const guideHome = pages.get('guide/index.html');
    assert.ok(guideHome.includes('enscribe-site-header'), 'a book page also carries the website top bar');
    // #295 (the direct assertion): the top bar is the OUTER frame in the BODY, NOT stapled into the
    // <head>. The old decorateBookPage did `replace(/<body…>/, …topBar…)`, but the website's stylesheet carries the
    // literal `<body>` inside a CSS comment, so the bar was spliced into the stylesheet in <head> as dead
    // text and the book top nav never rendered. The shell wraps the book BODY FRAGMENT, so the header
    // element sits AFTER </head>, in the body — visible by construction.
    {
      const headEnd = guideHome.indexOf('</head>');
      assert.ok(headEnd > 0, 'the book page has a <head>');
      assert.ok(!/<header class="enscribe-site-header"/.test(guideHome.slice(0, headEnd)),
        '#295: the top bar element is NOT spliced into the <head> (no <header> before </head>)');
      assert.ok(/<header class="enscribe-site-header"/.test(guideHome.slice(headEnd)),
        '#295: the top bar element sits in the <body>, after </head> (the book top nav is visible)');
      assert.ok(guideHome.slice(0, headEnd).includes('.enscribe-book-home'),
        'the universal head folds in the book pageShell CSS (the #206 masthead) so a book page is styled');
      // The universal head LINKS the KaTeX math CSS + the document fonts (Inter + Source Code Pro),
      // reusing the render's exported CDN constants in 'link' mode — so book math/fonts/code are styled
      // (the separate-pages pageShell never linked these). In the head, unconditional, so the head stays
      // byte-identical across pages.
      const bookHead = guideHome.slice(0, headEnd);
      assert.ok(bookHead.includes(`<link rel="stylesheet" href="${KATEX_CDN_URL}">`),
        'the universal head links the KaTeX CSS (KATEX_CDN_URL, the same versioned URL the render uses)');
      assert.ok(/<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com\/css2\?family=Inter/.test(bookHead),
        'the universal head links the document fonts (Inter body + Source Code Pro code)');
    }
    assert.ok(guideHome.includes('<details class="enscribe-site-dropdown">'),
      'the book page carries the native <details> dropdown markup (the shell reuses slice 1 chrome)');
    // The static page also ships the dropdown DISMISSAL script (outside-click + Escape) at body-end — the
    // static counterpart of the live shell's bindWebsiteDropdowns() call, so a static "Reference" dropdown
    // closes like the live one's. Keyed on the handler's hallmark selector + its idempotency guard.
    assert.ok(guideHome.includes("details.enscribe-site-dropdown[open]") && guideHome.includes('__enscribeDropdownsBound'),
      'the static page injects the dropdown dismissal script (close on outside-click + Escape)');
    assert.ok(!/class="enscribe-site-sidebar"/.test(guideHome), 'a book page has no SITE sidebar element either — its left nav is its OWN chapter rail');
    assert.ok(guideHome.includes('href="../"'), 'a depth-1 book page links home as `../`');
    // Same rule on a BOOK page: no un-staticized ?page= chrome links.
    assert.ok(!/href="\?page=/.test(guideHome), 'a book page has no un-staticized ?page= chrome links');
    console.log('PASS: static-website — shell frames book/article (top nav in body, #295 gone), pretty depth-relative URLs, no /index.html / absolute / ?page=');
  }

  // ── #939 (#1010 before it): a group of the menu makes no folder, whatever its title (website.md, "URL schemes and the
  //    parity contract"): each page stands where its file stands, and every link to it and from it counts the folders it
  //    stands in, the README's links too.
  {
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-group-1010-'));
    mkdirSync(join(dir, 'heron'));
    writeFileSync(join(dir, 'index.emd'), '<meta type=website>\n<title | Birds>\n</meta>\n\n<nav>\n<item src="home.emd" | Home>\n'
      + '<nav-group title="—">\n<item src="heron" | Heron>\n</nav-group>\n<nav-group title="Shore">\n<item src="gull.emd" | Gull>\n</nav-group>\n'
      + '<nav-group>\n<item src="tern.emd" | Tern>\n</nav-group>\n</nav>\n');
    writeFileSync(join(dir, 'home.emd'), '<meta type=article>\n<title | Home>\n</meta>\n\nWelcome.\n');
    writeFileSync(join(dir, 'heron', 'index.emd'), '<meta type=article slug=heron>\n<title | Heron>\n</meta>\n\nHeron words.\n');
    writeFileSync(join(dir, 'gull.emd'), '<meta type=article slug=gull>\n<title | Gull>\n</meta>\n\nGull words.\n');
    writeFileSync(join(dir, 'tern.emd'), '<meta type=article slug=tern>\n<title | Tern>\n</meta>\n\nTern words.\n');
    const masterSource = readFileSync(join(dir, 'index.emd'), 'utf8');
    const { pages: built } = buildStaticWebsite({ masterSource, masterDir: dir, defaultCss: '' });
    assert.deepEqual([...built.keys()].sort(), ['gull.html', 'heron/index.html', 'index.html', 'tern.html'],
      'each page stands where its file stands, under a group titled "—", a group titled Shore or an untitled group');
    const home = built.get('index.html');
    const heron = built.get('heron/index.html');
    assert.ok(home.includes('href="heron/"'), 'home links the page as heron/');
    assert.ok(!/href="\/(?!\/)/.test(home + heron), 'no link starts at the server\'s root');
    assert.ok(heron.includes('href="../"') && !heron.includes('href="../../"'), 'the page links home as ../, one folder up');
    assert.ok(heron.includes('href="../gull.html"'), 'and the page of the group Shore as ../gull.html');
    assert.ok(built.get('gull.html').includes('href="heron/"'), 'a page at the top links it as heron/');
    assert.ok(!/href="[^"]*[^:]\/\//.test(home + heron), 'no link holds an empty folder (//)');
    const addresses = Object.fromEntries(pageAddresses({ masterSource, masterDir: dir }).map((p) => [p.slug, p.address]));
    assert.equal(addresses.heron, 'heron/', 'the README links the page where it stands');
    assert.equal(addresses.gull, 'gull.html', 'and the page of the group Shore where its file stands');
    console.log('PASS: static-website (#939) — a group of the menu makes no folder; the links count the folders a page stands in');
  }

  // ── #588: a slug keeps the letters and digits of every script (website.md, "What a slug keeps"; Ariel, 2026-12-11: "Do
  //    what pandoc and quarto do"). A group titled in Greek is a folder in Greek letters, a page with a Greek title and no
  //    slug of its own is named from it, and a link written with that name leads to it.
  {
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-scripts-588-'));
    writeFileSync(join(dir, 'index.emd'), '<meta type=website>\n<title | Rivers>\n</meta>\n\n<nav>\n<item src="home.emd" | Home>\n'
      + '<nav-group title="Ελληνικά">\n<item src="arxi.emd" | Arxi>\n</nav-group>\n<item src="kakou.emd" | Kakou>\n</nav>\n');
    writeFileSync(join(dir, 'home.emd'), '<meta type=article>\n<title | Home>\n</meta>\n\nSee <a αρχή | the source> and <a 河口 | the mouth>.\n');
    writeFileSync(join(dir, 'arxi.emd'), '<meta type=article>\n<title | Αρχή>\n</meta>\n\nThe source.\n');
    writeFileSync(join(dir, 'kakou.emd'), '<meta type=article>\n<title | 河口>\n</meta>\n\nThe mouth.\n');
    const masterSource = readFileSync(join(dir, 'index.emd'), 'utf8');
    const { pages: built } = buildStaticWebsite({ masterSource, masterDir: dir, defaultCss: '' });
    assert.deepEqual([...built.keys()].sort(), ['arxi.html', 'index.html', 'kakou.html'],
      'each page stands where its file stands (#939); the Greek group makes no folder');
    const home = built.get('index.html');
    assert.ok(home.includes('href="arxi.html">the source</a>'), 'a link written with the Greek name leads to the page');
    assert.ok(home.includes('href="kakou.html">the mouth</a>'), 'and one written in Chinese characters');
    assert.ok(built.get('kakou.html').includes('href="arxi.html"'), 'the other page links it');
    console.log('PASS: static-website (#588) — a page\'s name keeps the letters of every script, and a link written with such a name leads to the page');
  }

  // ── #1054: a name made from a long title keeps at most 80 characters and 200 bytes, cut at a word's end (website.md, "How
  //    long a name made from a title may be"; reply 39-81). A page's name made from its title is cut, and the run says
  //    each, once, with the name it wrote; a <meta slug> the author gives is not cut. A page written in a file stands at
  //    its file (#939); one written in the menu at its name.
  {
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-long-1054-'));
    const LONG = Array(55).fill('river').join(' ');
    const CUT = Array(13).fill('river').join('-');
    const PINNED = Array(15).fill('heron').join('-');   // 89 characters: the author's, not cut
    writeFileSync(join(dir, 'index.emd'), '<meta type=website>\n<title | Rivers>\n</meta>\n\n<nav>\n<item src="home.emd" | Home>\n'
      + `<nav-group title="${LONG}">\n<item src="long.emd" | Long>\n</nav-group>\n<item src="pinned.emd" | Pinned>\n<item | ${LONG}>\nWords of the inline page.\n</item>\n</nav>\n`);
    writeFileSync(join(dir, 'home.emd'), '<meta type=article>\n<title | Home>\n</meta>\n\nWords.\n');
    writeFileSync(join(dir, 'long.emd'), `<meta type=article>\n<title | ${LONG}>\n</meta>\n\nWords.\n`);
    writeFileSync(join(dir, 'pinned.emd'), `<meta type=article slug=${PINNED}>\n<title | Pinned>\n</meta>\n\nWords.\n`);
    const masterSource = readFileSync(join(dir, 'index.emd'), 'utf8');
    const result = buildStaticWebsite({ masterSource, masterDir: dir, defaultCss: '' });
    const built = result.pages;
    assert.deepEqual([...built.keys()].sort(), ['index.html', 'long.html', 'pinned.html', `${CUT}-2.html`].sort(),
      'the pages written in a file stand at their files; the page written in the menu at its name, cut, alike with -2');
    const said = sayings(result).filter((w) => /is too long for a name/.test(w));
    assert.equal(said.length, 2, `the run says each name it cut, once: ${JSON.stringify(sayings(result))}`);
    assert.ok(said.some((w) => w.includes(`"${CUT}"`)) && said.some((w) => w.includes(`"${CUT}-2"`)), 'with the name it wrote');
    // A page written in the menu has no file and no <meta slug>: the run names it by its label, and asks for a shorter one.
    const inline = said.find((w) => w.includes(`"${CUT}-2"`));
    assert.ok(/shorten its label in the menu/.test(inline) && !/<meta slug>/.test(inline), `the inline page's advice: ${inline}`);
    console.log('PASS: static-website (#1054) — a page\'s name made from a long title is cut, and said; a pinned slug is not');
  }

  // ── #298: a page that holds external-DSL diagrams loads each used DSL's LIVE runtime from its pinned CDN
  //    (once per page, added by the shell), keeps the diagram SOURCE verbatim, and NEVER inlines the
  //    library. The mermaid diagram lives in a BOOK chapter (whose body-injected runtime renderChapter
  //    slices off) and the abc tune in an ARTICLE — so the shell's delivery is what makes either render; a
  //    per-fragment script could not. #717: a diagram-FREE page (home) loads none.
  {
    const headOf = (html) => html.slice(0, html.indexOf('</head>'));
    const bodyOf = (html) => html.slice(html.indexOf('</head>'));
    const countOf = (html, needle) => html.split(needle).length - 1;

    const chapterKey = [...pages.keys()].find(
      (k) => k.startsWith('guide/') && k !== 'guide/index.html' && pages.get(k).includes('data-enscribe-dsl="mermaid"'),
    );
    assert.ok(chapterKey, 'the book chapter carrying the mermaid diagram was emitted');
    const chapter = pages.get(chapterKey);
    const about = pages.get('about.html');
    const home = pages.get('index.html');                 // a DIAGRAM-FREE page

    // The diagram SOURCE survives verbatim in the body — its mode-independent <pre data-enscribe-dsl>
    // container, which the runtime scans and which the <config +show-source> disclosure (#19) reveals.
    assert.ok(/<pre[^>]*data-enscribe-dsl="mermaid"[^>]*>[\s\S]*graph TD[\s\S]*<\/pre>/.test(bodyOf(chapter)),
      'the mermaid diagram source is preserved verbatim in the chapter body (data-enscribe-dsl="mermaid")');
    assert.ok(/<pre[^>]*data-enscribe-dsl="abc"[^>]*>[\s\S]*K:C[\s\S]*<\/pre>/.test(bodyOf(about)),
      'the abc tune source is preserved verbatim in the article body (data-enscribe-dsl="abc")');

    // #717: a page's words never wait for a diagram library. A page loads the runtime of the DSLs whose
    // diagrams it holds, once, from the pinned CDN, at the END of its body: after its content, and after
    // the shell's own scripts, so that the top bar answers while a library is on its way. A page with no
    // diagram names no library at all.
    // The tag is matched by its start: it carries the onerror a single document's does (#731; dslCdnOnerror).
    const RUNTIME = { mermaid: `<script src="${MERMAID_CDN_URL}"`, abc: `<script src="${ABCJS_CDN_URL}"` };
    for (const [name, html, used] of [['chapter', chapter, ['mermaid']], ['about', about, ['abc']], ['home', home, []]]) {
      for (const [dsl, tag] of Object.entries(RUNTIME)) {
        assert.ok(!headOf(html).includes(tag), `#717: ${name}: the head holds no ${dsl} library, which would keep the page blank until it has come`);
        assert.equal(countOf(html, tag), used.includes(dsl) ? 1 : 0,
          `#717: ${name}: the page ${used.includes(dsl) ? `holds a ${dsl} diagram and loads its library once` : `holds no ${dsl} diagram, so it does not fetch its library`}`);
        if (used.includes(dsl)) {
          assert.ok(html.includes(`${tag} onerror="(function(n,u){console.error(`), `#731: ${name}: the ${dsl} library's tag says when it does not load, as a single document's does`);
          assert.ok(html.indexOf(tag) > html.lastIndexOf('__enscribeSettingsBound'),
            `${name}: the ${dsl} library comes after the shell's own scripts, the last of which is the settings panel's`);
        }
      }
    }
    // And it draws: each page run with a stand-in in the library's place. The library's start-up runs while
    // the page is still loading (Mermaid draws on the page's load event) with the diagram already there.
    const drawn = (html, dsl, standIn) => new JSDOM(html.replace(RUNTIME[dsl], `<script>${standIn}</script>`), { runScripts: 'dangerously' }).window;
    const m = drawn(chapter, 'mermaid', 'window.mermaid = { initialize: (o) => { window.seen = [o.startOnLoad, document.readyState, document.querySelectorAll("pre.mermaid").length]; } };');
    assert.ok(m.seen, 'mermaid\'s start-up script stands after its library and starts it');
    assert.deepEqual([...m.seen], [true, 'loading', 1], 'mermaid is started while the page loads, with the page\'s one diagram in place');
    const a = drawn(about, 'abc', 'window.ABCJS = { renderAbc: (el, source) => { window.seen = (window.seen || []).concat(source.includes("K:C")); } };');
    await new Promise((done) => (a.document.readyState === 'loading' ? a.addEventListener('load', done) : done()));
    assert.deepEqual([...(a.seen ?? [])], [true], 'abc is asked to draw the page\'s one tune, from its source');

    // A page with both kinds loads both, each once. A page that only SHOWS a diagram's markup — in a listing,
    // in code within a sentence — holds no diagram, so it loads nothing.
    const d = mkdtempSync(join(tmpdir(), 'enscribe-717-'));
    writeFileSync(join(d, 'index.emd'), '<meta type=website>\n<title|S>\n</meta>\n\n<nav>\n<item src="both" +homepage | Both>\n<item src="shown" | Shown>\n</nav>\n');
    writeFileSync(join(d, 'both.emd'), '<meta type=article>\n<title|Both>\n</meta>\n\n<diagram mermaid |\ngraph TD; A-->B;\n>\n\n<diagram abc |\nX:1\nK:C\nCDEF|\n>\n');
    writeFileSync(join(d, 'shown.emd'), '<meta type=article>\n<title|Shown>\n</meta>\n\nThe marker is `data-enscribe-dsl="abc"`.\n\n```html\n<pre class="mermaid" data-enscribe-dsl="mermaid">graph TD</pre>\n```\n\n```\n<pre data-enscribe-dsl="mermaid">graph TD</pre>\n```\n');
    const p717 = buildStaticWebsite({ masterSource: readFileSync(join(d, 'index.emd'), 'utf8'), masterDir: d, defaultCss: '' }).pages;
    for (const [dsl, tag] of Object.entries(RUNTIME)) {
      assert.equal(countOf(p717.get('index.html'), tag), 1, `a page with both kinds of diagram loads the ${dsl} library once`);
      assert.equal(countOf(p717.get('shown.html'), tag), 0, `#717: a page that only shows a diagram's markup as text does not fetch the ${dsl} library`);
    }

    // NOT inlined: the page LINKS the library (src=…) and carries no inline copy. The largest inline
    // <script> is a small init/chrome script (KBs); a bundled mermaid/abcjs blob would be ~MBs.
    const biggestInline = (chapter.match(/<script>([\s\S]*?)<\/script>/g) || [])
      .reduce((n, s) => Math.max(n, s.length), 0);
    assert.ok(biggestInline < 50000,
      `the DSL library is NOT inlined (largest inline <script> is ${biggestInline} chars, far below a bundled library)`);

    console.log('PASS: static-website (#298, #717) — a page loads the runtime of the diagrams it holds, once, from the pinned CDN, after its words; a page with none loads none; diagram source kept verbatim; library not inlined');
  }

  // ── <a {slug}> internal links (#289): resolve to the target's depth-relative path + auto-label ──
  {
    const home = pages.get('index.html');
    // `<a about | the about page>` → about.html (depth 0), keeping the authored label.
    assert.ok(home.includes('href="about.html">the about page</a>'),
      '<a {slug} | label> resolves to the target path with the authored label');
    // `<a guide>` (no pipe) → guide/, auto-labelled with the TARGET page's title ("Guide").
    assert.ok(home.includes('href="guide/">Guide</a>'),
      '<a {slug}> with no label auto-fills the target page title');
    assert.ok(!home.includes('data-page-slug'), 'no unresolved <a data-page-slug> markers survive');

    // From the about page (about.html, depth 0): `<a deep-page | …>` → deep.html, where its file stands.
    const about = pages.get('about.html');
    assert.ok(about.includes('href="deep.html">the deep page</a>'),
      'a page resolves <a {slug}> to the target where its file stands');

    // Derived-name sentences: linking to the un-pinned `guide` and `deep-page` warns; linking to the
    // EXPLICIT-<meta slug>=about page does not. Exactly two (not three), each said by the linking page's run.
    const derivedWarns = linkSaid('derived-name');
    assert.equal(derivedWarns.length, 2, `two derived-name link sentences (got: ${derivedWarns.join(' | ')})`);
    assert.ok(derivedWarns.some((w) => w.includes('`guide`')) && derivedWarns.some((w) => w.includes('`deep-page`')),
      'the derived-name sentences name the un-pinned targets (guide, deep-page)');
    assert.ok(!derivedWarns.some((w) => w.includes('`about`')), 'a link to an EXPLICIT-slug page does NOT warn');
    console.log('PASS: static-website — <a {slug}> resolves to depth-relative path + auto-label; derived-slug warns, explicit does not');
  }

  // ── the unified three-tier slug (#300/#299 slice 1): <meta slug> > <meta title> > nav title;
  //    collisions are ALWAYS-RENDER (derived uniquify+warn; pinned not-renamed+warn) ──────────────
  {
    const master = (nav) => `<meta type=website>\n<title|S>\n</meta>\n\n<nav>\n${nav}\n</nav>\n`;
    const art = (title, extra = '') => `<meta type=article${extra}>\n<title|${title}>\n</meta>\n\nbody`;
    const build = (dir) => buildStaticWebsite({ masterSource: readFileSync(join(dir, 'index.emd'), 'utf8'), masterDir: dir, defaultCss: '' });

    // explicit slug wins: a page titled "First Page" with <meta slug=alpha> lives at alpha/, not first-page/.
    {
      const d = mkdtempSync(join(tmpdir(), 'enscribe-explicit-'));
      writeFileSync(join(d, 'index.emd'), master('<item src="a" +homepage | Home>\n<item src="b" | B>'));
      writeFileSync(join(d, 'a.emd'), art('Home'));
      writeFileSync(join(d, 'b.emd'), art('First Page', ' slug=alpha'));
      const { pages: p, site } = build(d);
      // A slug is a page's name, for links; the page stands where its file stands (#939).
      assert.equal(site.references.pages.alpha?.address, 'b.html', 'an explicit <meta slug=alpha> wins over the title (alpha, not first-page), and its page stands at its file');
      assert.ok(!('first-page' in site.references.pages), 'the title-derived slug is NOT used when <meta slug> is explicit');
      assert.ok(p.has('b.html'));
    }

    // a non-conforming explicit slug is NORMALIZED through slugifyPage (not truncated): `slug=Foo_Bar`
    // → identity "foo-bar" (page at foo-bar/), a normalization WARNING, and the matching <a foo-bar>
    // resolves. Critically, `slug=Foo` and `slug=Foo_Bar` are DISTINCT identities (foo vs foo-bar) — the
    // old [a-z0-9-] capture truncated both to "Foo" and minted a false duplicate-slug collision.
    {
      const d = mkdtempSync(join(tmpdir(), 'enscribe-norm-'));
      writeFileSync(join(d, 'index.emd'), master('<item src="a" +homepage | Home>\n<item src="b" | B>\n<item src="c" | C>'));
      writeFileSync(join(d, 'a.emd'), '<meta type=article>\n<title|Home>\n</meta>\n\nSee <a foo-bar | the under page>.');
      writeFileSync(join(d, 'b.emd'), art('B', ' slug=Foo'));
      writeFileSync(join(d, 'c.emd'), art('C', ' slug=Foo_Bar'));
      const result = build(d);
      const { pages: p, site } = result;
      assert.equal(site.references.pages.foo?.address, 'b.html', 'slug=Foo normalizes to identity "foo" (its page at its file)');
      assert.equal(site.references.pages['foo-bar']?.address, 'c.html', 'slug=Foo_Bar normalizes to "foo-bar" (NOT truncated to "foo"; no false collision)');
      assert.ok(sayings(result).some((m) => m.startsWith('its <meta slug="Foo_Bar"> gives the name "foo-bar"')), 'a normalized slug warns the author of the real identity');
      assert.ok(/href="c\.html">the under page<\/a>/.test(p.get('index.html')),
        '<a foo-bar> from home resolves to the normalized identity, its page where its file stands');
    }

    // tier 2 (#300): no <meta slug>, but a <meta title> DIFFERING from the menu label → the slug comes
    // from the <meta title>, not the nav title. (Static already read <meta title>; this pins it as the
    // unified resolver's tier 2.)
    {
      const d = mkdtempSync(join(tmpdir(), 'enscribe-tier2-'));
      writeFileSync(join(d, 'index.emd'), master('<item src="a" +homepage | Home>\n<item src="b" | Menu Label>'));
      writeFileSync(join(d, 'a.emd'), art('Home'));
      writeFileSync(join(d, 'b.emd'), art('Doc Title')); // a <meta> holding <title | Doc Title>; nav label "Menu Label"
      const { site } = build(d);
      assert.ok('doc-title' in site.references.pages, 'tier 2: the slug is the <meta title> ("doc-title"), not the menu label');
      assert.ok(!('menu-label' in site.references.pages), 'the nav menu label is NOT the slug when a <meta title> exists');
    }

    // derived (tier 2/3) collision → uniquify + warn (#300 always-render): two pages whose titles
    // slugify the same get distinct slugs (same-title, same-title-2) and a warning; the build completes.
    {
      const d = mkdtempSync(join(tmpdir(), 'enscribe-derivdup-'));
      writeFileSync(join(d, 'index.emd'), master('<item src="a" +homepage | Home>\n<item src="b" | B>\n<item src="c" | C>'));
      writeFileSync(join(d, 'a.emd'), art('Home'));
      writeFileSync(join(d, 'b.emd'), art('Same Title'));
      writeFileSync(join(d, 'c.emd'), art('Same Title'));
      const result = build(d);
      const { pages: p, site } = result;
      assert.ok('same-title' in site.references.pages && 'same-title-2' in site.references.pages && p.has('b.html') && p.has('c.html'),
        'a derived collision uniquifies (same-title, same-title-2); each page stands at its file');
      assert.ok(sayings(result).some((m) => m.startsWith('the page "b.emd" has the name "same-title" already: this page is named "same-title-2"')), 'the derived collision warns');
    }

    // duplicate PINNED slug → ALWAYS-RENDER (#300), no build error: the duplicate is not renamed, the
    // build completes, and it warns (the per-link non-resolution is #299 slice 3, not this slice).
    {
      const d = mkdtempSync(join(tmpdir(), 'enscribe-dup-'));
      writeFileSync(join(d, 'index.emd'), master('<item src="h" +homepage | Home>\n<item src="a" | A>\n<item src="b" | B>'));
      writeFileSync(join(d, 'h.emd'), art('Home'));
      writeFileSync(join(d, 'a.emd'), art('A', ' slug=dup'));
      writeFileSync(join(d, 'b.emd'), art('B', ' slug=dup'));
      let result;
      assert.doesNotThrow(() => { result = build(d); }, 'a duplicate pinned slug does NOT hard-error (always-render)');
      assert.ok(result.pages.size >= 2, 'the build still completes and emits pages');
      assert.ok(sayings(result).some((m) => m.startsWith('the page "a.emd" has the name "dup" already: a <meta slug> is never changed')),
        'the duplicate pinned <meta slug> warns; it is NOT renamed');
    }

    // a `<a {slug}>` to a non-existent page → ALWAYS-RENDERS (2-C / #289 → the always-render decision):
    // the build COMPLETES (no throw), the link DEGRADES to an inert `xref-error` marker (label kept, no
    // live href), and a warning names the broken slug. (Was a hard `throw` before this slice.)
    {
      const d = mkdtempSync(join(tmpdir(), 'enscribe-bad-'));
      writeFileSync(join(d, 'index.emd'), master('<item src="a" +homepage | Home>'));
      writeFileSync(join(d, 'a.emd'), '<meta type=article>\n<title|Home>\n</meta>\n\nGo to <a nonesuch | nowhere>.');
      let result;
      const said = [];
      assert.doesNotThrow(() => {
        result = buildStaticWebsite({ masterSource: readFileSync(join(d, 'index.emd'), 'utf8'), masterDir: d, defaultCss: '', diagnostics: { report: (file) => said.push(...file.messages) } });
      }, 'a broken <a {slug}> does NOT throw (always-renders)');
      const home = result.pages.get('index.html');
      assert.match(home, /<a class="xref-error">nowhere<\/a>/,
        'the broken link degrades to an inert xref-error marker that keeps its authored label');
      assert.ok(!/data-page-slug/.test(home) && !/href="[^"]*nonesuch/.test(home),
        'the degraded link has no live href and leaves no data-page-slug marker');
      assert.deepEqual(said.filter((m) => m.source === 'link').map((m) => [m.reason, m.ruleId, m.line]),
        [['the link to the page `nonesuch` goes nowhere: no page of the site has that name', 'no-page', 5]],
        'the page\'s run names the broken name, at the link\'s line (surfaces on the CLI)');
    }

    // nested-label <a {slug}> (1-G): a link whose label contains a nested element — or another link —
    // resolves the OUTER href and preserves the label STRUCTURALLY (the case the old
    // `<a …>([\s\S]*?)</a>` label-capturing regex mishandled, stopping at the inner `</a>`).
    {
      const d = mkdtempSync(join(tmpdir(), 'enscribe-nested-'));
      writeFileSync(join(d, 'index.emd'), master('<item src="a" +homepage | Home>\n<item src="b" | Target>'));
      writeFileSync(join(d, 'a.emd'),
        '<meta type=article>\n<title|Home>\n</meta>\n\nSee <a target | the *bold* target>, and <a target | a <a target | nested> link>.');
      writeFileSync(join(d, 'b.emd'), art('Target', ' slug=target')); // pinned slug "target"
      let result;
      assert.doesNotThrow(() => { result = build(d); });
      const home = result.pages.get('index.html');
      assert.match(home, /<a href="b\.html">the <i>bold<\/i> target<\/a>/,
        'a nested-element label resolves the href and preserves the label (structural, not regex-captured)');
      assert.ok(!home.includes('data-page-slug'),
        'a label that itself contains a page link leaves NO unresolved marker (the old regex stopped at the inner </a>)');
      console.log('PASS: static-website (1-G) — <a {slug}> with a nested-element / nested-link label resolves structurally');
    }
    console.log('PASS: static-website (#300) — three-tier slug; always-render collisions; broken <a {slug}> degrades (no throw), build completes');
  }

  // ── every emitted chrome link resolves to an emitted page (the "no broken link" gate) ──────────
  {
    for (const [outPath, html] of pages) {
      const dir = outPath.includes('/') ? outPath.replace(/\/[^/]*$/, '') : '';
      for (const m of html.matchAll(/href="([^"#]+)"/g)) {
        const href = m[1];
        if (/^(https?:|mailto:|\/\/)/.test(href) || href.startsWith('/')) continue; // external / absolute (caught above)
        let target;
        if (href === './' || href.endsWith('/')) target = `${href}index.html`; // a trailing-slash page URL → its index.html
        else if (/\.html?$/.test(href)) target = href;                         // a book-internal chapter file
        else continue;                                                         // not a page link
        const parts = (dir ? dir.split('/') : []);
        for (const seg of target.split('/')) {
          if (seg === '..') parts.pop();
          else if (seg !== '.' && seg !== '') parts.push(seg);
        }
        const resolved = parts.join('/');
        assert.ok(pages.has(resolved),
          `link "${href}" on page "${outPath}" resolves to an emitted page ("${resolved}")`);
      }
    }
    console.log('PASS: static-website — every chrome link resolves to an emitted page (no broken links)');
  }

  // ── nav diagnostics are SURFACED, not swallowed (the website-structuring pass's warnings) ──────
  // (A duplicate SLUG is now a hard error, covered above; here we prove a NON-fatal nav diagnostic —
  //  a pipe-form <nav-group> — still reaches the build output via navFile.messages.)
  {
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-navdiag-'));
    writeFileSync(join(dir, 'index.emd'),
      '<meta type=website>\n<title|C>\n</meta>\n\n<nav>\n<item src="a" +homepage | Home>\n<nav-group | Bad Group>\n<item src="b" | B>\n</nav-group>\n</nav>\n');
    writeFileSync(join(dir, 'a.emd'), '<meta type=article>\n<title|Home>\n</meta>\n\nA');
    writeFileSync(join(dir, 'b.emd'), '<meta type=article>\n<title|B>\n</meta>\n\nB');
    const { messages, said } = buildStaticWebsite({ masterSource: readFileSync(join(dir, 'index.emd'), 'utf8'), masterDir: dir, defaultCss: '' });
    assert.ok(messages.some((m) => m.ruleId === 'nav-group-pipe-label'),
      `a pipe-form <nav-group> surfaces the website-structuring nav warning, on the menu's run (got: ${said.join(' | ') || 'none'})`);
    console.log('PASS: static-website — nav diagnostics surfaced (a website-structuring warning reaches the build, not swallowed)');
  }

  // ── resolvePageSource: a directory without index.emd does NOT shadow a sibling <src>.emd ────────
  {
    const dir = mkdtempSync(join(tmpdir(), 'enscribe-shadow-'));
    mkdirSync(join(dir, 'mybook'));                       // a directory, but NO mybook/index.emd
    writeFileSync(join(dir, 'mybook.emd'), '<meta type=book>\n<title|B>\n</meta>\n');
    const r = resolvePageSource(dir, 'mybook');
    assert.ok(r && r.sourcePath.endsWith('mybook.emd'),
      'a src dir lacking index.emd falls through to the sibling <src>.emd (no silent shadow)');
    console.log('PASS: static-website — a content-less src dir does not shadow a sibling .emd');
  }

  // ── #420 co-travel guard: paired book-nav markup and its CSS never ship separately ──────────
  // The #293 arrows markup reached website book pages through the shared composeBookBody while
  // its stylesheet lived only on the standalone paths — raw ‹Prev›/‹Next› text on every embedded-
  // book chapter page, unnoticed from 17ec141 until #420. Structural guard: on EVERY emitted
  // page, a body that carries one of the paired book-nav marker classes must have that class
  // styled in its head. The pairs are the union assets keyed by the class each styles
  // (the text chapter-nav bar is excluded: its rules live in default.css, stubbed here).
  {
    const PAIRED = [
      'enscribe-chapter-arrows',       // page-parts/chapter-arrows.css (#293/#420)
      'enscribe-back-to-top',          // page-parts/back-to-top.css
      'enscribe-rail-sections',        // page-parts/book-nav-depth.css
    ];
    let checked = 0;
    for (const [path, html] of pages) {
      const headEnd = html.indexOf('</head>');
      const head = html.slice(0, headEnd);
      const body = html.slice(headEnd);
      for (const cls of PAIRED) {
        if (body.includes(cls)) {
          checked++;
          assert.ok(head.includes(`.${cls}`),
            `#420 co-travel: ${path} body carries "${cls}" but no head style rule targets it`);
        }
      }
    }
    assert.ok(checked > 0, '#420 co-travel: the fixture must exercise at least one paired class (the book page carries the arrows at defaults)');
    console.log(`PASS: static-website — #420 co-travel guard (markup↔CSS pairing held on ${checked} page/class hits)`);
  }

  console.log('All static-website (#278) tests passed.');

// ── #408: the referenced-vs-shipped audit — a page's referenced relative assets ship at
//    their referenced dest (subdirectories included, URL-depth-correct by construction);
//    a missing referenced asset is a visible build warning, never a silent 404 ─────────
{
  const d = mkdtempSync(join(tmpdir(), 'enscribe-408-audit-'));
  writeFileSync(join(d, 'index.emd'), '<meta type=website>\n<title|S>\n</meta>\n\n<nav>\n<item src="a" +homepage | Home>\n</nav>\n');
  mkdirSync(join(d, 'a'));
  mkdirSync(join(d, 'a', 'img'));
  writeFileSync(join(d, 'a', 'index.emd'),
    '<meta type=article>\n<title|Home>\n</meta>\n\n<figure #fig:sub src=img/sub.png | In a subdirectory>\n\n<figure #fig:gone src=missing.png | Renamed away>\n');
  writeFileSync(join(d, 'a', 'img', 'sub.png'), 'png-bytes');
  const { said: warnings, assets } = buildStaticWebsite({ masterSource: readFileSync(join(d, 'index.emd'), 'utf8'), masterDir: d, defaultCss: '' });
  assert.ok(assets.some((x) => x.to === 'a/img/sub.png'), 'a referenced SUBDIRECTORY asset ships at its own place (the home page stands at the root, and its files in its folder: a/img/sub.png, which the page names from the root; #939)');
  assert.ok(warnings.some((w) => w.includes('missing.png')), 'a referenced-but-absent asset is a visible build warning');
  console.log('PASS: #408 — referenced-vs-shipped audit (subdir ships; missing warns)');
}

// ── #910: a website build writes nothing above its output folder (delivery-modes.md, "The files a static page shows
//    travel beside it"). A page one folder deep shows a picture from two folders up: its place in the site would stand
//    above the output, so the build names it, with its page, and does not copy it. A picture one folder up, inside the
//    site, is copied as before. An article page and a book page's chapter alike; the command writes nothing outside
//    -o ─────────
{
  const root = mkdtempSync(join(tmpdir(), 'enscribe-910-'));
  const d = join(root, 'site');
  const FILES = {
    'site/index.emd': '<meta type=website icon="../logo.svg">\n<title | Marsh Notes>\n</meta>\n\n<nav>\n<item src="home.emd" +homepage | Home>\n<item src="marsh" | Marsh>\n<item src="tides" | Tides>\n<nav-group title="—">\n<item src="heron" | Heron>\n</nav-group>\n</nav>\n',
    'site/heron/index.emd': '<meta type=article slug=heron>\n<title | Heron>\n</meta>\n\n<fig src=../../pics/grey.png | A grey heron, from above the site.>\n',
    'pics/grey.png': 'png-bytes',
    'logo.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>',
    'site/home.emd': 'Welcome.\n',
    'site/marsh/index.emd': '<meta type=article slug=marsh>\n<title | Marsh>\n</meta>\n\n<fig src=../../pics/heron.png | A heron, from above the site.>\n\n<fig src=../shared/egret.png | An egret, from the site.>\n',
    'site/tides/index.emd': '<meta type=book slug=tides>\n<title | Tides>\n</meta>\n\n<chapter src=spring.emd | Spring>\n',
    'site/tides/spring.emd': '<fig src=../../pics/gull.png | A gull, from above the site.>\n',
    'site/shared/egret.png': 'png-bytes',
    'pics/heron.png': 'png-bytes',
    'pics/gull.png': 'png-bytes',
  };
  for (const [name, text] of Object.entries(FILES)) { mkdirSync(dirname(join(root, name)), { recursive: true }); writeFileSync(join(root, name), text); }
  const { said: warnings, assets } = buildStaticWebsite({ masterSource: FILES['site/index.emd'], masterDir: d, defaultCss: '' });
  // Each place as the command writes it, joined to the output folder (a leading `/` is a separator there).
  const placed = (to) => posix.relative('/out', posix.join('/out', to));
  assert.deepStrictEqual(assets.map((a) => a.to).filter((to) => placed(to).startsWith('../')), [], 'no file is placed above the site\'s output');
  assert.ok(assets.some((a) => posix.normalize(a.to) === 'shared/egret.png'), 'a picture from one folder up, inside the site, is copied as before');
  // The page under a group whose title gives no folder name stands at `/heron/`: its place is read as the build writes it.
  for (const [page, name] of [['marsh', '../../pics/heron.png'], ['tides', '../../pics/gull.png'], ['heron', '../../pics/grey.png']]) {
    assert.ok(warnings.some((w) => w.includes(`page "${page}" names ${name}, which would stand outside the built site: it is not copied`)),
      `the build names ${name}, with its page ${page}, and says it is not copied: ${JSON.stringify(warnings)}`);
  }
  assert.ok(warnings.some((w) => w.includes('<meta icon="../logo.svg"> would stand outside the built site')), `the icon is named and not copied: ${JSON.stringify(warnings)}`);
  const built = spawnSync(process.execPath, [join(__dirname, '..', 'bin', 'enscribe.js'), 'build', join(d, 'index.emd'), '-o', join(root, 'build', 'out')], { encoding: 'utf8' });
  assert.equal(built.status, 0, built.stderr);
  assert.deepStrictEqual(readdirSync(join(root, 'build')), ['out'], 'the command writes nothing outside -o');
  assert.ok(existsSync(join(root, 'build', 'out', 'shared', 'egret.png')), 'and copies the picture inside the site');
  console.log('PASS: #910 — a website build names a picture whose place would stand above its output, with its page, and does not copy it; it writes nothing outside -o');
}

// ── A website's `<meta icon>` that is not there: the build warns, names the file, and builds the top bar
//    without it (the warning names no issue, by the wrapper above) ─────────
{
  const d = mkdtempSync(join(tmpdir(), 'enscribe-icon-'));
  writeFileSync(join(d, 'index.emd'), '<meta type=website icon="gone.svg">\n<title|S>\n</meta>\n\n<nav>\n<item src="a" +homepage | Home>\n</nav>\n');
  mkdirSync(join(d, 'a'));
  writeFileSync(join(d, 'a', 'index.emd'), '<meta type=article>\n<title|Home>\n</meta>\n\nWords.\n');
  const { pages, said: warnings } = buildStaticWebsite({ masterSource: readFileSync(join(d, 'index.emd'), 'utf8'), masterDir: d, defaultCss: '' });
  assert.ok(pages.size >= 1, 'the site builds');
  assert.ok(warnings.some((w) => w.includes('gone.svg')), `the missing icon is a build warning: ${warnings.join(' | ') || 'none'}`);
  console.log('PASS: a missing <meta icon> warns, naming the file and no issue');
}


// ── #405: a failed page degrades per-item, visibly — error page AT ITS ADDRESS, chrome
//    keeps routing, warnings account for it, the build never fails ──────────────────────
{
  const d = mkdtempSync(join(tmpdir(), 'enscribe-405-'));
  writeFileSync(join(d, 'index.emd'), '<meta type=website>\n<title|S>\n</meta>\n\n<nav>\n<item src="a" +homepage | Home>\n<item src="ghost" | Ghost>\n<item src="c" | Real>\n</nav>\n');
  writeFileSync(join(d, 'a.emd'), '<meta type=article>\n<title|Home>\n</meta>\n\nbody');
  writeFileSync(join(d, 'c.emd'), '<meta type=article>\n<title|Real>\n</meta>\n\nbody');
  const { pages, said: warnings } = buildStaticWebsite({ masterSource: readFileSync(join(d, 'index.emd'), 'utf8'), masterDir: d, defaultCss: '' });
  assert.ok(pages.has('index.html') && pages.has('c.html'), 'the two healthy pages render');
  // A page whose file is not there stands where its name points (spec-internal-links.md, "Output URLs"): `ghost` names a
  // folder's page, ghost/.
  assert.ok(pages.has('ghost/index.html'), 'the failed page ships a page AT ITS OWN ADDRESS');
  assert.ok(pages.get('ghost/index.html').includes('enscribe-website-pageerror'), 'the stub is the shared failed-page view');
  assert.ok(pages.get('index.html').includes('href="ghost/"'), 'the chrome still links the page — and now lands on a real, explicable landing');
  assert.ok(warnings.some((w) => w.includes('ghost') && /; its page says so$/.test(w)), 'a warning names the failed page and why');
  assert.ok(warnings.some((w) => w.includes('1 of 3 pages failed')), 'the loud summary counts the failures');
  console.log('PASS: #405 — a failed page ships the failed-page view at its address (chrome routes, build succeeds)');
}

// ── #405 edge: EVERY page failed → shell + stubs + loud summary, never a crash ─────────
{
  const d = mkdtempSync(join(tmpdir(), 'enscribe-405-all-'));
  writeFileSync(join(d, 'index.emd'), '<meta type=website>\n<title|S>\n</meta>\n\n<nav>\n<item src="x" +homepage | X>\n<item src="y" | Y>\n</nav>\n');
  const { pages, said: warnings } = buildStaticWebsite({ masterSource: readFileSync(join(d, 'index.emd'), 'utf8'), masterDir: d, defaultCss: '' });
  assert.ok(pages.size >= 2, 'an all-failed site still emits a page per nav entry');
  assert.ok([...pages.values()].every((h) => h.includes('enscribe-website-pageerror')), 'each is the failed-page view');
  assert.ok(warnings.some((w) => w.includes('2 of 2 pages failed')), 'the summary is loud');
  console.log('PASS: #405 — all-pages-failed still emits shell + stubs + summary (never a crash)');
}

// ── #403 (deferred row): cross-page duplicate anchors warn at the merge, with provenance ─
{
  const d = mkdtempSync(join(tmpdir(), 'enscribe-403-'));
  writeFileSync(join(d, 'index.emd'), '<meta type=website>\n<title|S>\n</meta>\n\n<nav>\n<item src="a" +homepage | A>\n<item src="b" | B>\n</nav>\n');
  writeFileSync(join(d, 'a.emd'), '<meta type=article>\n<title|A>\n</meta>\n\n<section #sec:dup | First>\n\nbody');
  writeFileSync(join(d, 'b.emd'), '<meta type=article>\n<title|B>\n</meta>\n\n<section #sec:dup | Second>\n\nbody');
  const { said: warnings } = buildStaticWebsite({ masterSource: readFileSync(join(d, 'index.emd'), 'utf8'), masterDir: d, defaultCss: '' });
  assert.ok(warnings.some((w) => w.includes('duplicate anchor "sec:dup"') && w.includes('a.emd') === false ? w.includes('overrides') : w.includes('overrides')),
    'the site-registry merge warns on a cross-page duplicate anchor, naming the winner and the evicted owner');
  console.log('PASS: #403 — cross-page duplicate anchor warns at the merge (last-wins stays, silence dies)');
}

// ── #999: the site's registry is the pages' registries merged, and a page's registry goes into what a node carries, a
// table's cells among them (xref-registry.js, harvestXrefRegistry): a reference from another page to a formula labelled
// in a cell resolves. Before, the formula was not in the site's registry, and the reference was an error.
{
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-cell-anchor-'));
  writeFileSync(join(dir, 'index.emd'), '<meta type=website>\n<title | Wells>\n</meta>\n\n<nav>\n<item src="a.emd" | Alpha>\n<item src="b.emd" | Beta>\n</nav>\n');
  writeFileSync(join(dir, 'a.emd'), '<section #sec:a1 | Alpha>\n\n| Well | Depth |\n|---|---|\n| North | <math #eq:acell \\| z=3> |\n');
  writeFileSync(join(dir, 'b.emd'), '<section #sec:b1 | Beta>\n\nSee <xref @eq:acell>.\n');
  const { pages: p4 } = buildStaticWebsite({ masterSource: readFileSync(join(dir, 'index.emd'), 'utf8'), masterDir: dir, defaultCss: '/* css */' });
  const link = /<a href="([^"]*#eq:acell)" class="([^"]+)"[^>]*>([^<]*)<\/a>/.exec(p4.get('b.html') ?? '');
  assert.deepEqual(link && [link[2], link[3]], ['xref', '1'], `the reference on the Beta page resolves to the formula's number: ${link?.[0]}`);
  console.log('PASS: #999 — a reference from another page to a formula labelled in a table cell finds it (the site registry merges what each page\'s registry found in its cells)');
}

// ── #460 — the website surface applies document-wide strict to a multi-file ARTICLE page ─
// A website page that is itself a multi-file article (a master with <config strict-mode> + an
// <include>) is read through readPage (website.md, "One reading of a page"), which puts it together and
// adds the menu's text in one tree — the reading every command uses for a document too. The
// document-wide register must still reach the included child.
{
  const d = mkdtempSync(join(tmpdir(), 'enscribe-460-web-'));
  writeFileSync(join(d, 'index.emd'), '<meta type=website>\n<title|S>\n</meta>\n\n<nav>\n<item src="home" +homepage | Home>\n<item src="art" | Art>\n</nav>\n');
  writeFileSync(join(d, 'home.emd'), '<meta type=article>\n<title|Home>\n</meta>\n\nWelcome.');
  writeFileSync(join(d, 'art.emd'), '<meta type=article>\n<title|Art>\n</meta>\n<config strict-mode=sigil />\n<include src="inc.emd" />\n');
  writeFileSync(join(d, 'inc.emd'), 'Included *web-literal* text on a website page.\n');
  const { pages } = buildStaticWebsite({ masterSource: readFileSync(join(d, 'index.emd'), 'utf8'), masterDir: d, defaultCss: '' });
  const artHtml = pages.get('art.html');
  assert.ok(artHtml, '#460: the strict multi-file article page emits at art.html');
  assert.ok(artHtml.includes('*web-literal*') && !/<(em|i)>web-literal/.test(artHtml),
    '#460: website — the include child *…* passes through literal (register reached the include on the website surface)');
  assert.ok(artHtml.includes('md-flag'), '#460: website — the strict lint fires in the assembled article page');
  console.log('PASS: #460 — the website surface applies document-wide strict to a multi-file article page');
}

// ── The menu's text is its page's (#1082, #974): its messages are said once, by its page's run, naming the main file ──
// (website.md, "One reading of a page", step 3.) A page written in the menu, and text written after a page's item: the
// menu's own run does not run that text, so a warning about it is said once, and its place names the site's main file
// at the line it stands on, not the page's file.
{
  const d = mkdtempSync(join(tmpdir(), 'enscribe-menu-text-'));
  writeFileSync(join(d, 'home.emd'), '<meta type=article>\n<title|Home>\n</meta>\n\nThe home page.\n');
  const master = '<meta type=website>\n<title|S>\n</meta>\n\n<nav>\n<item src="home" | Home>\n\nWords after the item, with <heronry | a colony>.\n\n<item | Notes>\n\nThe notes name <rookery | a nest>.\n</nav>\n';
  const reported = [];
  buildSite({ masterSource: master, masterDir: d, masterName: 'site.emd', defaultCss: '', diagnostics: { report: (file) => reported.push(file) } });
  for (const tag of ['heronry', 'rookery']) {
    const said = reported.flatMap((file) => file.messages.filter((m) => m.reason.includes(`<${tag}>`)));
    assert.strictEqual(said.length, 1, `the warning about <${tag}> is said once (${said.length})`);
    assert.strictEqual(said[0].place?.start?.file, '/site.emd', `its place names the site's main file (${said[0].place?.start?.file})`);
  }
  console.log("PASS: #1082 #974 — the menu's text is read by its page alone: a warning about it is said once, naming the site's main file");
}

// ── A page's strict mode is its own: text after its item in the menu does not turn it off ──
// (website.md, "One reading of a page": every page's strict mode is settled as it is read.) Before readPage, a
// one-file page with text after its menu item was rendered as a tree with no source of its own, and its strict mode
// was not applied: `*…*` became emphasis on that page alone. The menu's text is read as the site's main file reads it.
{
  const d = mkdtempSync(join(tmpdir(), 'enscribe-strict-menu-'));
  const nav = (after) => `<meta type=website>\n<title|S>\n</meta>\n\n<nav>\n<item src="strict" | Strict>\n${after}<item src="plain" | Plain>\n</nav>\n`;
  writeFileSync(join(d, 'strict.emd'), '<meta type=article>\n<title|Strict>\n</meta>\n\n<config strict-mode=sigil />\n\nPage words, *page stars*.\n');
  writeFileSync(join(d, 'plain.emd'), '<meta type=article>\n<title|Plain>\n</meta>\n\nPlain words.\n');
  const pageOf = (master) => buildStaticWebsite({ masterSource: master, masterDir: d, defaultCss: '' }).pages.get('index.html');
  const alone = pageOf(nav(''));
  const withMenuText = pageOf(nav('\nMenu words, *menu stars*.\n\n'));
  for (const [what, html] of [['with no menu text', alone], ['with menu text after its item', withMenuText]]) {
    assert.ok(html.includes('*page stars*') && !/<(em|i)>page stars/.test(html), `a strict page ${what}: its *…* stays as written`);
    assert.ok(html.includes('md-flag'), `a strict page ${what}: the strict lint fires`);
  }
  assert.ok(/<(em|i)>menu stars/.test(withMenuText), "the menu's text is read as the site's main file reads it (not strict)");
  console.log("PASS: a page's strict mode is its own: text after its item in the menu does not turn it off");
}

}
