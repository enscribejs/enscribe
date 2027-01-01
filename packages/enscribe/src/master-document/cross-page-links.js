// The cross-page LINK LAYER — the one home for resolving a rendered page fragment's links that
// point at *another* page of a multi-page output (a separate-pages book, or a website).
//
// Two resolvers live here, by deliberate split of concern:
//
//   writePlaceLinksInTree — cross-page `#place` hrefs: a `<xref @id>`'s (`<a … href="#id">`), and an authored
//     `<a href=#place>`'s (spec-internal-links.md, "A link to a place"). When the place's owner is a DIFFERENT page,
//     the bare in-page anchor becomes that page's address. It runs on the page's tree at render time, beside the
//     resolver below (the compiler asks ENSCRIBE_PLACE_LINKS; design-page-from-its-own-tree-1.md, step 4), so it reads a
//     place as the author wrote it, and no written page is read again. The SINGLE step for the separate-pages book, the
//     live book and the website: a book gives the chapter that holds the place (publish-pages.js, live-book.js), a
//     website its owner (siteOwnerOf, below; siteLinks), each with its own address.
//
//   resolvePageSlugLinksInTree — `<a {slug}>` internal PAGE links (the #289 form the <a> handler emits
//     as `<a data-page-slug="slug">label</a>`). This one CAN auto-label an empty link from the target
//     page's title, so it must read the link's LABEL — and reading a label by regex
//     (`<a …>([\s\S]*?)</a>`) is fragile: a label that itself contains a nested anchor (a `<xref>`, or
//     another `<a {slug}>`) ends at the WRONG `</a>` and the inner link is left unresolved. So this
//     resolver is STRUCTURAL — it walks the `<a>` ELEMENT NODES and resolves each.
//
//     SEAM (the #318 Step-0 call): resolution runs at RENDER TIME, on the in-memory hast tree the
//     compiler already holds, JUST BEFORE serialization (interpreter/index.js compileToHtml, gated on
//     file.data[ENSCRIBE_PAGE_LINK_RESOLVER]) — so it needs NO HTML re-parse. The previous form ran on
//     the SERIALIZED string and so HAD to re-parse with parse5 (hast-util-from-html) to walk the labels;
//     that re-parse was both a browser-bundle hazard (#25) and an eHTML byte hazard (parse5 drops the
//     VOID `<meta>…</meta>` close tag, and #117 custom-element indentation does not survive a
//     parse→serialize round-trip). Walking the tree upstream of serialization removes the re-parse
//     entirely and lets ONE mechanism serve both the static and live surfaces (it writes the address the surface gives:
//     the live site's `?page=` route, a built site's address, the one output difference per website.md; siteLinks). A
//     broken slug DEGRADES
//     (always-renders): the label is kept, the live href dropped, and the `xref-error` marker applied —
//     never a thrown build.

import { visit } from 'unist-util-visit';
import { isPageTop, placeIn, spellingsOf } from '../interpreter/lib/places.js';
import { ENSCRIBE_PAGE_LINK_RESOLVER, ENSCRIBE_PLACE_LINKS, ENSCRIBE_PLACES, ENSCRIBE_SITE_PLACES, ENSCRIBE_LISTED_ADDRESSES, ENSCRIBE_SITE_LOOK, ENSCRIBE_PAGE_PLACE } from '../core/file-data-keys.js';
import { NOT_FOUND_SLUG } from './live-website.js';

/**
 * Write the links of a page to places on other pages, on the page's tree, before it is written
 * (design-page-from-its-own-tree-1.md, step 4; spec-internal-links.md, "A link to a place"): each `<a href="#place">`, a
 * cross-reference's and an authored `<a href=#place>`, takes the address `hrefOf` gives, and stays as written where it
 * gives null. The place is the link's own value, as the author wrote it (`fig:r&d`), not as the page writes it. The links
 * of the page's own lists and the sign beside each heading stay: each means a heading of its page (#643; website.md,
 * "Phase 2"), also where another page's author gave a heading the same id.
 * @param {import('hast').Root} tree - the page's tree
 * @param {(place: string) => string|null} hrefOf - the address of a place another page holds, null for one that stays
 */
export function writePlaceLinksInTree(tree, hrefOf) {
  const walk = (node) => {
    for (const child of node.children ?? []) {
      if (child.type !== 'element' || child.tagName === 'nav') continue;
      const href = child.properties?.href;
      if (child.tagName === 'a' && typeof href === 'string' && href.startsWith('#')
        && !(child.properties.className ?? []).includes('enscribe-heading-link')) {
        const to = hrefOf(href.slice(1));
        if (to != null) child.properties.href = to;
      }
      walk(child);
    }
  };
  walk(tree);
}

/**
 * What a page of a website is told of the website's places (spec-internal-links.md, "A link to a place"; website.md,
 * "Places"): `pages`, which Phase 1 learns (compose-site.js), a page's slug → its places, each → `{ owner, kind }`, the
 * owner it renders on (the page's slug, or a book's chapter page `slug::<stem>.html`) and its kind (`'id'` the author
 * wrote, `'address'` made from a heading's words; lib/places.js); and `self`, the page being rendered, whose own places
 * are its run's (an edit in a live editor keeps those fresh), so every lookup of "elsewhere" passes it by.
 * @param {Map<string, Map<string, {owner: string, kind: 'id'|'address'}>>} pages
 * @param {string|null} [self]
 */
export const sitePlacesOf = (pages, self = null) => ({ pages, self });

/** The page an owner key names: `slug`, or a book's chapter page `slug::<stem>.html`. */
export const pageOfOwner = (owner) => String(owner).split('::')[0];

/** What the page `slug` holds of a place, as Phase 1 learned it, `{ owner, kind }`, or undefined. */
function heldOn(site, slug, place) {
  const held = site?.pages?.get(slug);
  for (const spelling of spellingsOf(place)) if (held?.has(spelling)) return held.get(spelling);
  return undefined;
}

/** The owner of a place on a page of the website other than the one being rendered, of one kind or of any: the last
 *  such page in the website's order, as for a cross-reference (#403); undefined when none holds it. */
function ownerElsewhere(site, place, kind = null) {
  let owner;
  for (const [slug, held] of site?.pages ?? []) {
    if (slug === site.self) continue;
    for (const spelling of spellingsOf(place)) {
      const entry = held.get(spelling);
      if (entry && (kind == null || entry.kind === kind)) { owner = entry.owner; break; }
    }
  }
  return owner;
}

/** The owner a place renders on, on the page `slug`; undefined when the page does not hold it. */
export function ownerOfPlace(site, place, slug) {
  return heldOn(site, slug, place)?.owner;
}

/** Whether a website holds a place: on the page `slug`, or (no slug) on a page other than the one being rendered. */
export function siteHoldsPlace(site, place, slug = null) {
  if (isPageTop(place)) return true;
  return (slug != null ? heldOn(site, slug, place) : ownerElsewhere(site, place)) !== undefined;
}

/**
 * Where a link `#anchor` written on the page being rendered (`site.self`) lands (spec-internal-links.md, "A link to a
 * place"), in one order for every link, a cross-reference's too: an id this page's author wrote; else an id another
 * page's author wrote (the cross-reference registry's target, then any other id); else an address this page made from a
 * heading's words; else such an address on another page. An address made from words is no label
 * (toc-and-numbering.md, "A heading's address"), so an id an author wrote outranks it. A book's page has sent a link to
 * its own chapters already (publish-pages.js, bookChapterOf). The one answer for the static build and the live one.
 * @param {{ idToOwner: Map<string, string>, site: ReturnType<typeof sitePlacesOf> }} o
 * @param {Map<string|null, Map<string, 'id'|'address'>>} [own] - this page's places, from its own run, which every surface
 *   gives (#920); without it, what Phase 1 learned of this page
 * @returns {(anchor: string) => string|null} null leaves the link as written, on its page
 */
export function siteOwnerOf({ idToOwner, site }, own) {
  const self = site?.self;
  const elsewhere = (owner) => (owner != null && pageOfOwner(owner) !== self ? owner : null);
  const kindHere = own ? (anchor) => placeIn(own, anchor)?.kind : (anchor) => heldOn(site, self, anchor)?.kind;
  return (anchor) => {
    if (isPageTop(anchor)) return null;
    const mine = kindHere(anchor);
    if (mine === 'id') return null;
    const registered = idToOwner?.get(anchor);
    if (registered != null) return elsewhere(registered);   // a cross-reference's target: on its page (this one: stays)
    const theirs = ownerElsewhere(site, anchor, 'id');
    if (theirs !== undefined || mine !== undefined) return elsewhere(theirs);
    return elsewhere(ownerElsewhere(site, anchor, 'address'));
  };
}

/**
 * The chapter a link `#anchor` in a book goes to (spec-internal-links.md, "Where it lands"): a cross-reference's
 * target's (the book's registry); a note's way back, the chapter that marks the note (the book's `marks`, its markers'
 * ids, which harvestXrefRegistry learns with each note's own chapter; #793, #999), for a marker gets its id after the
 * places are learned; else the chapter that holds the place (the book's places, the first in its order).
 * null: outside every chapter, the cover. undefined: the link stays as written, for the book does not hold the place,
 * or holds it only as an address made from a heading's words while another page of its website holds it as an id an
 * author wrote; the book is one page of its website, and the website's step (siteOwnerOf) sends that link there, from
 * every chapter alike. The one answer for the static pages (publish-pages.js) and the live book (live-book.js).
 * @param {{ registry: Map, marks?: Map<string, string|null>, places?: Map, site?: ReturnType<typeof sitePlacesOf> }} book
 * @param {string} anchor
 * @returns {string|null|undefined}
 */
export function bookChapterOf({ registry, marks, places, site }, anchor) {
  const registered = registry?.get(anchor);
  if (registered) return registered.chapter ?? null;
  if (marks?.has(anchor)) return marks.get(anchor);
  const held = placeIn(places, anchor);
  if (held === undefined) return undefined;
  if (held.kind === 'address' && ownerElsewhere(site, anchor, 'id') !== undefined) return undefined;
  return held.chapter;
}

/**
 * A book's step for a link to a place in another of its chapters, which the compile writes on a page's tree
 * (render-chapter.js, pageTree; design-page-from-its-own-tree-1.md, step 4): the chapter that holds the place, by the one
 * rule for a book's links (bookChapterOf), as its surface writes that chapter's address (`addressOf(chapter, place)`:
 * the chapter's id, null for the cover; null where the link stays). A place of the chapter the page shows (`current`,
 * null for the cover) stays, a scroll within the page. A place the book does not hold is its website's (`outer`: siteLinks),
 * where the book is one page of a website. The built pages (publish-pages.js) and the live book (live-book.js) ask it.
 * @param {Parameters<typeof bookChapterOf>[0]} book
 * @param {string|null} current
 * @param {(chapter: string|null, place: string) => string|null} addressOf
 * @returns {(outer: ((place: string) => string|null)|null) => (place: string) => string|null}
 */
export function bookPlaceLinks(book, current, addressOf) {
  return (outer) => (place) => {
    const chapter = bookChapterOf(book, place);
    if (chapter === undefined) return outer ? outer(place) : null;
    return chapter === current ? null : addressOf(chapter, place);
  };
}

/** An `<a>` has an empty label when it has no element children and no non-whitespace text: a page-slug
 *  link then takes its target's title, any other link its address (the <a> handler; a.md). */
export function isEmptyLabel(node) {
  return !(node.children || []).some(
    (c) => c.type === 'element' || (c.type === 'text' && c.value.trim() !== ''),
  );
}

/**
 * Resolve `<a data-page-slug="slug">label</a>` internal page links STRUCTURALLY, IN THE HAST TREE, at
 * render time — before the compiler serializes it (the #318 render-time resolver; no HTML re-parse).
 * Walks every `<a>` carrying the `data-page-slug` marker the <a> handler emits, and asks
 * `resolve(slug, { empty, place })` how to handle it (`place`: the `data-page-place` marker of `<a page#place>`, else
 * null):
 *
 *   - `{ href, label }`        → a resolvable link: set the real href (drop the marker), and when the
 *                                authored label was empty, fill it from `label` (the target's title). For a link to a
 *                                place, `href` is the page's (or a book's chapter page's) with `#place` after it.
 *   - `{ broken: true, label }`→ a broken authored link (slug resolves to no page): ALWAYS-RENDERS —
 *                                keep the label text, DROP the href (no live link), and flag it with
 *                                the `xref-error` marker class (the existing unresolved-link styling).
 *                                Never throws; the run says the resolver's sentence (`said`), at the link.
 *
 * Mutates the tree in place; the compiler then serializes it normally, so every node outside a resolved
 * `<a>` is untouched. A tree with no markers is left exactly as-is (each `<a>` without `data-page-slug`
 * is skipped) — non-linking pages stay byte-identical. The marker key is the kebab `data-page-slug` the
 * <a> handler sets on the raw toHast node (NOT the camelCase a serialize→reparse would have produced).
 *
 * What the resolver says of a link (`said`, with its `kind`) the run says, on `file`, at the link (website.md, "What a
 * link by name says").
 *
 * @param {import('hast').Root|import('hast').Element} tree - the in-memory hast tree (pre-serialize).
 * @param {Function} resolve - (slug, { empty, place }) => { href, label, said?, kind? } | { broken, label, said?, kind? }
 * @param {import('vfile').VFile} [file] - the run's file, which says what the resolver says
 */
export function resolvePageSlugLinksInTree(tree, resolve, file) {
  visit(tree, 'element', (node) => {
    if (node.tagName !== 'a' || node.properties?.['data-page-slug'] == null) return;
    const slug = String(node.properties['data-page-slug']);
    const place = node.properties['data-page-place'] == null ? null : String(node.properties['data-page-place']);
    const empty = isEmptyLabel(node);
    const r = resolve(slug, { empty, place });
    if (r.said) file?.message?.(r.said, node, r.kind);
    delete node.properties['data-page-slug']; // the build-time markers are consumed either way
    delete node.properties['data-page-place'];
    if (r.broken) {
      delete node.properties.href; // degrade: no live href
      node.properties.className = [...(node.properties.className || []), 'xref-error'];
      if (empty) node.children = [{ type: 'text', value: r.label ?? slug }];
    } else {
      node.properties.href = r.href; // marker → the real URL in the caller's scheme
      if (empty && r.label != null) node.children = [{ type: 'text', value: r.label }];
    }
  });
}

/**
 * What a page of a website takes from the rest of its site, the one link layer of every surface (website.md, "One link
 * layer, every surface"; design-one-site-maker-1.md, step 3): the numbers and titles of other pages' targets, the links
 * to other pages by their names, and the addresses of places on other pages, each written on the page's tree as the
 * surface writes where it leads (design-page-from-its-own-tree-1.md, step 4): the live site as its route,
 * `?page=<name>[&chapter=<stem>][#place]` (siteRoute), the built site from the page's depth, a one-file copy and a built
 * page's editor the published site's address. The built site, the live site, a built page's editor and a copy ask it;
 * what differs is where the facts come from (Phase 1 here, or the site's references file) and how an address is written.
 *
 * @param {object} o
 * @param {() => object} o.seedRegistry - compose-site.js `seedOf`
 * @param {Map<string, string>} o.idToOwner - a target → the page that owns it: `slug`, or in a book `slug::<stem>.html`
 *   (its cover `slug::index.html`)
 * @param {Map<string, Map<string, {owner: string, kind: string}>>} o.places - every page's places, as Phase 1 learned
 *   them (spec-internal-links.md, "A link to a place"; sitePlacesOf)
 * @param {Map<string, Set<string>>} [o.linkedPlaces] - the places the site's links name on each page (compose-site.js
 *   linkedOn; #915), which a page with its heading signs off keeps
 * @param {(slug: string) => ({title: string, isDerived?: boolean}|undefined)} o.pageOf - a page of the site, by its name:
 *   the words a link to it with none of its own shows, and whether its name is made from its title
 * @param {object} o.look - the look the site's main file sets (`siteLook`, lib/document-tokens.js), which each page's
 *   run takes (page-columns.md, "The text's width")
 * @param {(slug: string) => object} [o.placeOf] - where the page `slug` stands, which its page writer writes each name's
 *   address from (#625; core/paths.js pageAddressOf)
 * @param {(sentence: string, kind: string) => void} [o.say] - the site's record, for what the site says of a link
 * @returns {{ data: (slug: string|null, write?: (to: {slug: string, stem: string|null, place: string|null}) => string) => object, ledToNotFound: () => boolean }}
 *   `data`: what a run file of the page `slug` starts with, its links written as `write` writes where they lead;
 *   `ledToNotFound`: whether a place led to the "page not found" page
 */
export function siteLinks({ seedRegistry, idToOwner, places, linkedPlaces, pageOf, look, placeOf = () => ({}), say = () => {} }) {
  // A book's chapter page, from its owner key (`slug::<stem>.html`): its stem, none for its cover.
  const stemOfOwner = (owner) => {
    const fname = String(owner).split('::')[1];
    return !fname || fname === 'index.html' ? null : fname.replace(/\.html$/, '');
  };
  // The authored `<a {slug}>` LINK (#318), which the engine resolves in the tree at render time
  // (resolvePageSlugLinksInTree): a name no page has degrades, and a name made from a title still leads to its page;
  // what the link says, the page's run says at the link. Its `to`: where it leads, which the surface writes (write).
  const linkByName = (slug, { empty, place = null }) => {
    const page = pageOf(slug);
    if (!page) {
      return { broken: true, label: empty ? slug : undefined, kind: 'link:no-page',
        said: `the link to the page \`${slug}\` goes nowhere: no page of the site has that name` };
    }
    // `<a page#place>`: the page, a book's chapter that holds the place, and the place (the engine says one the page does
    // not hold).
    const owner = place != null ? ownerOfPlace(sitePlacesOf(places), place, slug) : undefined;
    const link = { to: { slug, stem: owner != null ? stemOfOwner(owner) : null, place }, label: empty ? page.title : undefined };
    if (!page.isDerived) return link;
    return { ...link, kind: 'link:derived-name',
      said: `the link to the page \`${slug}\` names it by a name made from its title: a new title would change the name, and the link would go nowhere. To keep the name, give that page \`<meta slug="${slug}">\`.` };
  };
  // A place whose page is not a page of the site leads to the site's "page not found" page (row 8 of the design; the
  // routing invariant, website.md), said once for each place.
  const notBuilt = new Set();
  const placeOn = (owner, anchor) => {
    const page = pageOfOwner(owner);
    if (pageOf(page)) return { slug: page, stem: stemOfOwner(owner), place: anchor };
    if (!notBuilt.has(anchor)) {
      notBuilt.add(anchor);
      say(`a link to "#${anchor}" leads to a page that was not built: it leads to the site's "page not found" page instead`, 'link:not-built');
    }
    return { slug: NOT_FOUND_SLUG, stem: null, place: anchor };
  };
  return {
    // What a run of the page `slug` starts with (null: the site's main file, or its footer, a run that is no page): the
    // numbers and titles of other pages' targets; its link to a page by its name and its links to places on other pages,
    // each written on its tree, as `write` writes where it leads (the live site's route, siteRoute, unless the surface
    // gives its own address); the places the site's links name on the page (compose-site.js; #915), kept there with the
    // heading signs off; the site's look; where the page stands, for the addresses of the files it shows and links to
    // (#625). A link to a place is written by the run's own places (#920): a page's read through the one reading, and
    // the footer's, whose places stay where they are.
    data: (slug, write = siteRoute) => ({
      ...seedRegistry(),
      [ENSCRIBE_PAGE_LINK_RESOLVER]: (name, o) => { const { to, ...r } = linkByName(name, o); return to ? { href: write(to), ...r } : r; },
      [ENSCRIBE_PLACE_LINKS]: (file) => {
        const ownerOf = siteOwnerOf({ idToOwner, site: sitePlacesOf(places, slug) }, file?.data?.[ENSCRIBE_PLACES]);
        return (anchor) => { const owner = ownerOf(anchor); return owner == null ? null : write(placeOn(owner, anchor)); };
      },
      [ENSCRIBE_SITE_PLACES]: sitePlacesOf(places, slug),
      [ENSCRIBE_LISTED_ADDRESSES]: new Set(linkedPlaces?.get(slug)), [ENSCRIBE_SITE_LOOK]: look, [ENSCRIBE_PAGE_PLACE]: placeOf(slug),
    }),
    // Whether a link led to the "page not found" page, which a built site then writes.
    ledToNotFound: () => notBuilt.size > 0,
  };
}

/**
 * Where a link of a website leads, written as the live site's route: `?page=<name>[&chapter=<stem>][#place]`
 * (website.md, "URL schemes"). The live site writes it so; a built site, a built page's editor and a one-file copy write
 * their own address instead (siteLinks, `write`).
 * @param {{ slug: string, stem?: string|null, place?: string|null }} to
 * @returns {string}
 */
export function siteRoute({ slug, stem = null, place = null }) {
  return withPlace(`?page=${slug}${stem ? `&chapter=${stem}` : ''}`, place);
}

/**
 * How a surface with addresses of its own writes where a link of a website leads (siteLinks, `write`): the address
 * `addressOf` gives for the page (and a book's chapter), with the place after it; where it gives none, the live site's
 * route (siteRoute). The built site writes so (static-website.js), and a built page's editor and a one-file copy
 * (browser.js, builtSiteLinks).
 * @param {(slug: string, stem: string|null) => string|null} addressOf
 * @returns {(to: { slug: string, stem?: string|null, place?: string|null }) => string}
 */
export function addressWriter(addressOf) {
  return (to) => {
    const at = addressOf(to.slug, to.stem ?? null);
    return at == null ? siteRoute(to) : withPlace(at, to.place);
  };
}

/** An address, with `#place` after it when there is a place. */
export function withPlace(href, place = null) {
  return place != null ? `${href}#${place}` : href;
}
