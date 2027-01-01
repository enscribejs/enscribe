// The cross-page LINK LAYER (cross-page-links.js): the ONE cross-page <xref> resolver (1-B) and the
// structural <a {slug}> page-link resolver (1-G / 2-C, degrade-not-throw).

import assert from 'node:assert';
import { toHtml } from 'hast-util-to-html';
import { writePlaceLinksInTree, resolvePageSlugLinksInTree, siteLinks } from '../src/master-document/cross-page-links.js';
import { ENSCRIBE_PAGE_LINK_RESOLVER, ENSCRIBE_PLACE_LINKS } from '../src/core/file-data-keys.js';
import { VFile } from 'vfile';
// the package's own re-export — the single home, what every other module imports through.
import { writePlaceLinksInTree as exportedWrite, resolvePageSlugLinksInTree as exportedResolve } from '../src/interpreter/index.js';

// Build hast by hand with the KEBAB `data-page-slug` key the <a> handler sets on the raw toHast node
// (parse5/fromHtml would camelCase it to `dataPageSlug`, which the render-time walker does NOT read — the
// whole point of resolving upstream of serialization is to never re-parse, so the test must not either).
const el = (tagName, properties, children) => ({ type: 'element', tagName, properties, children });
const text = (value) => ({ type: 'text', value });
const slugLink = (slug, children = []) => el('a', { 'data-page-slug': slug }, children);

export function run() {
  // ── 1-B: ONE rewriter, the predicate/owner/href injected — serves BOTH call sites ─────────────────
  // Single home: the package re-export is the SAME function the module defines (no forked copy).
  assert.strictEqual(exportedWrite, writePlaceLinksInTree, 'writePlaceLinksInTree is re-exported as the one home (no fork)');
  assert.strictEqual(exportedResolve, resolvePageSlugLinksInTree, 'resolvePageSlugLinksInTree is re-exported as the one home (no fork)');

  // The page's links to places, written on its tree (design-page-from-its-own-tree-1.md, step 4): `hrefOf` gives each
  // place's address, null for one that stays.
  const onTree = (children, hrefOf) => { const tree = { type: 'root', children }; writePlaceLinksInTree(tree, hrefOf); return toHtml(tree); };
  const link = (href, words, className) => el('a', { href, ...(className ? { className: [className] } : {}) }, [text(words)]);

  // WEBSITE / live-SPA mode: every same-document href is a candidate; the owner comes from a slug map.
  {
    const owners = { 'fig:x': 'page-b' };
    const out = onTree([link('#fig:x', 'Fig X', 'xref'), text(' '), link('#fig:self', 'self', 'xref'), text(' '), link('#fn1', 'note')],
      (a) => (owners[a] ? `../${owners[a]}/#${a}` : null));
    assert.match(out, /<a href="\.\.\/page-b\/#fig:x" class="xref">Fig X<\/a>/, 'website: a cross-page cross-reference → the depth-relative URL');
    assert.match(out, /<a href="#fig:self" class="xref">self<\/a>/, 'website: an OWN-page anchor (no owner) stays in-page');
    assert.match(out, /<a href="#fn1">note<\/a>/, 'website: a non-owned anchor stays in-page');
  }

  // BOOK separate-pages: every anchor is a candidate; the owner is the registry's chapter, or the chapter that holds
  // the place (an authored `<a href=#place>`, spec-internal-links.md), mapped to its `.html`. A note's link is no place:
  // its owner is null and it stays in-page, as it did when only `class="xref"` anchors were candidates.
  {
    const registry = new Map([['fig:2', { chapter: 'ch2' }], ['fig:here', { chapter: 'ch1' }]]);
    const places = new Map([['ch2', new Set(['row-2'])]]);
    const idToUrl = new Map([['ch2', 'ch2.html']]);
    const ownerOf = (a) => registry.get(a)?.chapter ?? [...places].find(([, held]) => held.has(a))?.[0] ?? null;
    const out = onTree([link('#fn1', 'note'), text(' '), link('#fig:2', 'Fig 2', 'xref'), text(' '), link('#fig:here', 'here', 'xref'), text(' '), link('#row-2', 'row')],
      (a) => { const owner = ownerOf(a); const u = owner && owner !== 'ch1' ? idToUrl.get(owner) : null; return u ? `${u}#${a}` : null; });
    assert.match(out, /<a href="ch2.html#fig:2" class="xref">Fig 2<\/a>/, 'book: a cross-chapter cross-reference → the chapter page');
    assert.match(out, /<a href="ch2.html#row-2">row<\/a>/, 'book: a link to a place in another chapter → the chapter page');
    assert.match(out, /<a href="#fn1">note<\/a>/, 'book: a note\'s link (no place, no owner) stays in-page');
    assert.match(out, /<a href="#fig:here" class="xref">here<\/a>/, 'book: an IN-chapter cross-reference (owner === current) stays in-page');
  }

  // ── 1-G / 2-C / #318: render-time <a {slug}> resolver — resolve, auto-label, degrade; IN-TREE, no re-parse ──
  const resolve = (slug, { empty }) => slug === 'gone'
    ? { broken: true, label: empty ? slug : undefined }
    : { href: `../${slug}/`, label: empty ? `Title of ${slug}` : undefined };

  // a plain link resolves; the marker is consumed; the surrounding tree is untouched.
  {
    const a = slugLink('design', [text('the design')]);
    const tree = el('p', {}, [text('before '), a, text(' after on.')]);
    resolvePageSlugLinksInTree(tree, resolve);
    assert.strictEqual(a.properties.href, '../design/', 'a resolvable link gets the real href');
    assert.strictEqual(a.properties['data-page-slug'], undefined, 'the build-time marker is consumed');
    assert.strictEqual(toHtml(tree), '<p>before <a href="../design/">the design</a> after on.</p>',
      'the resolved link serializes correctly and the surrounding nodes are untouched');
  }
  // an empty link auto-labels from the target title.
  {
    const a = slugLink('design', []);
    resolvePageSlugLinksInTree(a, resolve);
    assert.strictEqual(toHtml(a), '<a href="../design/">Title of design</a>', 'an empty link auto-fills the target title');
  }
  // a nested-anchor label resolves correctly — the case the old REGEX was fragile to (it stopped at the inner
  // `</a>`): here the OUTER slug link AND a nested INNER slug link both resolve, structurally, with no re-parse.
  {
    const inner = slugLink('atlas', [text('the atlas')]);
    const outer = slugLink('design', [text('see '), inner, text(' here')]);
    resolvePageSlugLinksInTree(outer, resolve);
    assert.strictEqual(toHtml(outer), '<a href="../design/">see <a href="../atlas/">the atlas</a> here</a>',
      'a nested-anchor label resolves both the outer and inner links (structural, no wrong-`</a>` truncation)');
  }
  // a non-slug element label (an <i>) is preserved verbatim.
  {
    const a = slugLink('design', [text('see '), el('i', {}, [text('this')]), text(' page')]);
    resolvePageSlugLinksInTree(a, resolve);
    assert.strictEqual(toHtml(a), '<a href="../design/">see <i>this</i> page</a>', 'a nested-element label is preserved');
  }
  // BROKEN slug → DEGRADE (always-renders): label kept, no href, xref-error marker, NO throw.
  {
    const a = slugLink('gone', [text('dead')]);
    resolvePageSlugLinksInTree(a, resolve);
    assert.strictEqual(toHtml(a), '<a class="xref-error">dead</a>', 'a broken slug degrades to an inert xref-error marker (label kept, no href)');
    assert.ok(a.properties['data-page-slug'] === undefined && a.properties.href === undefined, 'the degraded link has no marker and no live href');
  }
  // a tree with NO slug markers is left exactly as-is (an ordinary external anchor is untouched).
  {
    const tree = el('section', {}, [el('a', { href: 'https://x.example/' }, [text('out')])]);
    const before = toHtml(tree);
    resolvePageSlugLinksInTree(tree, resolve);
    assert.strictEqual(toHtml(tree), before, 'a tree with no page-slug markers is unchanged');
  }

  // ── One link layer for every surface (siteLinks; website.md, "One link layer, every surface"; design-one-site-maker-1.md,
  //    step 3): routes, which each surface writes its own address from; the sentences of a link by name said by the page's
  //    run at the link; a place whose page is not a page of the site leads to the site's "page not found" page. ──
  {
    const said = [];
    const pages = { b: { title: 'B Title', isDerived: true }, c: { title: 'C', isDerived: false } };
    const links = siteLinks({
      seedRegistry: () => ({}), idToOwner: new Map([['fig:b', 'b'], ['fig:gone', 'gone']]), places: new Map(), linkedPlaces: new Map(),
      pageOf: (slug) => pages[slug], look: {}, say: (sentence, kind) => said.push([sentence, kind]),
    });
    const resolve = links.data('a')[ENSCRIBE_PAGE_LINK_RESOLVER];
    // The link by name: a route, and what it says.
    assert.deepStrictEqual(resolve('c', { empty: true }), { href: '?page=c', label: 'C' }, 'a pinned name: its route, its title, nothing said');
    assert.deepStrictEqual(resolve('b', { empty: false }), { href: '?page=b', label: undefined, said: 'the link to the page `b` names it by a name made from its title: a new title would change the name, and the link would go nowhere. To keep the name, give that page `<meta slug="b">`.', kind: 'link:derived-name' },
      'a name made from a title: its route, and its sentence');
    assert.deepStrictEqual(resolve('nowhere', { empty: true }), { broken: true, label: 'nowhere', said: 'the link to the page `nowhere` goes nowhere: no page of the site has that name', kind: 'link:no-page' },
      'a name no page has: broken, and its sentence');
    // The page's run says it, at the link.
    const file = new VFile({ path: 'home.emd' });
    const tree = el('div', {}, [{ ...slugLink('nowhere', [text('gone')]), position: { start: { line: 3, column: 1 }, end: { line: 3, column: 20 } } }]);
    resolvePageSlugLinksInTree(tree, resolve, file);
    assert.deepStrictEqual(file.messages.map((m) => [m.reason, `${m.source}:${m.ruleId}`, m.line]), [['the link to the page `nowhere` goes nowhere: no page of the site has that name', 'link:no-page', 3]],
      'the run says the sentence once, with its kind, at the link\'s line');
    // The address of another page's place: a route; a place whose page is not a page of the site, the "page not found" page.
    const hrefOf = links.data('a')[ENSCRIBE_PLACE_LINKS](new VFile());
    const html = onTree([link('#fig:b', '1', 'xref'), text(' '), link('#fig:gone', '2', 'xref'), text(' '), link('#fig:gone', '3', 'xref')], hrefOf);
    assert.strictEqual(html, '<a href="?page=b#fig:b" class="xref">1</a> <a href="?page=not-found#fig:gone" class="xref">2</a> <a href="?page=not-found#fig:gone" class="xref">3</a>',
      'a place on another page: its route; one whose page was not built: the "page not found" page');
    // A surface that writes its own address (a built site, siteLinks `write`) writes it for a link by name and for a place.
    const built = links.data('a', (to) => `../${to.slug}/${to.place != null ? `#${to.place}` : ''}`);
    assert.deepStrictEqual(built[ENSCRIBE_PAGE_LINK_RESOLVER]('c', { empty: false }), { href: '../c/', label: undefined }, 'a link by name, at the address the surface writes');
    assert.equal(onTree([link('#fig:b', '1', 'xref')], built[ENSCRIBE_PLACE_LINKS](new VFile())), '<a href="../b/#fig:b" class="xref">1</a>', 'a place on another page, at the address the surface writes');
    assert.deepStrictEqual(said, [['a link to "#fig:gone" leads to a page that was not built: it leads to the site\'s "page not found" page instead', 'link:not-built']],
      'said once, on the site\'s record');
  }

  console.log('PASS: cross-page-links — ONE writePlaceLinksInTree serves website + book, on the tree (1-B, step 4); render-time in-tree <a {slug}> resolve/auto-label/nested/degrade, no re-parse (1-G/2-C/#318); one link layer for every surface, its sentences, the "page not found" page');
}
