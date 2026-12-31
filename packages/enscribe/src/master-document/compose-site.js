// The browser-pure website COMPOSITION core (the live #300, step 1 — #324).
//
// This is `notes/specs/website.md` Phase 1, lifted verbatim out of the CLI's static-website.js so BOTH
// surfaces compose a site the same way: number each page in its OWN native scope (an article as an
// article; a book as a book, with prepareBook), harvest each page's cross-reference registry, and MERGE every
// anchor into ONE site registry `anchor → { native number, owner, title, type }`. It returns those merge maps
// plus the makeReadThroughRegistry SEED that Phase 2 pre-seeds per page (own numbering shadows; a cross-page
// anchor reads through to the merge for its target's NATIVE number). NOTHING is flattened.
//
// BROWSER-PURE BY CONSTRUCTION (the point of the extraction — a guard locks it; see
// test/compose-site-browser-pure.test.js). It imports **no `node:*`** and reads no file: each page comes with its run,
// the page read once with no site data (website.md, "One reading of a page"), which the caller made before it named
// the pages from those runs (settlePageNames; website.md, "Page identity"). The built site reads through readPage
// (master-document/read-page.js) with its reader of the disk; the live page with the files it fetched.
//
// Sibling to live-website.js / publish-pages.js (browser-pure by design); the static-website.js Node/fs +
// dir-per-page WRITE side stays in the CLI. The URL scheme is the caller's `pageAt` hook — the one
// legitimate output difference between static (`.html` paths) and live (`?page=` routes), per website.md.

import { prepareBook } from './publish-pages.js';
import { harvestXrefRegistry } from '../interpreter/lib/xref-registry.js';
import { makeReadThroughRegistry } from '../core/registry.js';
import { ENSCRIBE_LINKED_PLACES, ENSCRIBE_REGISTRY } from '../core/file-data-keys.js';
import { pageOfOwner, siteOwnerOf, sitePlacesOf } from './cross-page-links.js';
import { placesOfRun } from '../interpreter/lib/places.js';
import { addressOfPath } from '../core/paths.js';

/** The one sentence of a page the site could not number, by its name: its first read failed (each site's own reading,
 *  before the pages are named), or its records could not be kept (composeSiteRegistry). */
export const notNumbered = (slug, err) => `page "${slug}" failed to number for the site registry: ${err.message}`;

/**
 * Number every page in its native scope, harvest, and merge into one site cross-reference registry; build the
 * read-through seed Phase 2 consumes. (website.md "Phase 1 — number natively, harvest, merge.")
 *
 * @param {object} o
 * @param {Array<{ resolved: { sourcePath: string }, slug: string, run: { tree: object, file: object, isBook: boolean }|null }>} o.pages
 *   the pages, in nav order, each as the caller keeps it, named, with its run: the page read once and numbered, with no
 *   site data (its run's tree and file, and whether it is a book), or null for a page whose read failed (the caller
 *   said so), which adds nothing. `resolved.sourcePath` names the page in a duplicate anchor's warning.
 * @param {(page: object) => { folder: string, file: string }} o.pageAt  the URL-scheme hook: a page (of `pages`) → where it is
 *   written: its folder (`''` at the top) and its file there (`index.html`, `intro.html`; spec-internal-links.md,
 *   "Output URLs"). A book's chapter pages stand in its folder, its cover at its file. The owner→URL map is built from
 *   it; the scheme is the caller's (static vs live). A book's cover stands at its file, so its chapters are named with
 *   that name (pageFileStem; spec-internal-links.md, "Output URLs"), as each site's second phase names them (#1125).
 * @param {(message: string) => void} o.warn  diagnostic sink (the static build collects these into `warnings`).
 * @returns {{ siteHarvest: Map, idToOwner: Map, ownerToUrl: Map, bookFnameOwner: Map, places: object, linkedPlaces: Map, seedRegistry: () => object }}
 *   siteHarvest: anchor → { number(native), title, type } (backs the read-through, the cross-reference TEXT);
 *   idToOwner: anchor → ownerKey (the page/chapter-page that OWNS it, for the href);
 *   ownerToUrl: ownerKey → site-relative URL; bookFnameOwner: a chapter-page outPath → its ownerKey;
 *   places: a page's slug → its places (spec-internal-links.md, "A link to a place"; cross-page-links.js sitePlacesOf), each
 *   → the owner it renders on and its kind, learned from the run that numbers the page, so no page is read again;
 *   linkedPlaces: a page's slug → the places the site's links name on it (linkedOn; #915);
 *   seedRegistry: () => fresh VFile.data seeding a read-through over the merged registry (one per render).
 */
export function composeSiteRegistry({ pages, pageAt, warn }) {
  const siteHarvest = new Map();
  const idToOwner = new Map();
  const ownerToUrl = new Map();
  const bookFnameOwner = new Map();
  const pagePlaces = new Map();   // a page's slug → its places, each → { owner it renders on, kind }
  const pageLinks = new Map();    // a page's slug → the places its links name, by the page each names (#915)

  // #403 (deferred row, landed here): cross-page duplicate-anchor detection at the ONE point
  // every site anchor flows through — the merge itself (the one-sink policy's site-scale
  // analogue: detect at the choke point, one sink, zero per-branch wiring). Later page in nav
  // order still wins site-wide (last-wins so documents fully render — Ariel's #403 policy),
  // but the eviction is now accounted for with per-page provenance on both surfaces (static:
  // the build warnings; live: the console).
  const mergeAnchor = (anchor, entry, owner, sourcePath) => {
    const prev = idToOwner.get(anchor);
    if (prev != null && prev !== owner) {
      warn(`site-registry: duplicate anchor "${anchor}" — "${owner}" (${sourcePath}) overrides "${prev}"; cross-references between pages now resolve to the later page (site-registry:duplicate-anchor)`);
    }
    siteHarvest.set(anchor, entry);
    idToOwner.set(anchor, owner);
  };

  for (const page of pages) {
    const { resolved, slug, run } = page;
    if (!run) continue;
    // Where the page is written (its own place: two pages may share a pinned slug), and its address, the web address of
    // that path (addressOfPath), the names made from files encoded; a chapter's page keeps the name the book gives it.
    const { folder: destPrefix, file: pageFile } = pageAt(page);
    try {
      // The page read once, numbered in its own scope with no site data (website.md, "One reading of a page"): a book
      // with its chapters and the menu's text in its last chapter (#433), an article with its included files and the
      // menu's text at its end (#404 marker 7), a page written in the menu as that text alone (#417).
      const { tree: numbered, file, isBook } = run;
      if (isBook) {
        // prepareBook assigns chapter <book-part> ids + harvests + maps chapter-id → its `<stem>.html`,
        // WITHOUT rendering. Tag every anchor with the CHAPTER-PAGE it renders on, not one book slug. Its chapters take
        // no name of its cover's, which stands at the page's file (#1125).
        const { registry: harvest, idToUrl } = prepareBook(numbered, file, undefined, pageFile);
        for (const [anchor, e] of harvest) {
          const fname = e.chapter != null ? idToUrl.get(e.chapter) : null;
          const owner = `${slug}::${fname ?? 'index.html'}`;
          mergeAnchor(anchor, { number: e.number, title: e.title, type: e.type }, owner, resolved.sourcePath);
          // A chapter's page, by its name as the book gives it; or the cover, at the book's file.
          ownerToUrl.set(owner, fname ? `${addressOfPath(destPrefix)}${fname}` : addressOfPath(`${destPrefix}${pageFile}`));
          if (fname) bookFnameOwner.set(`${destPrefix}${fname}`, owner);
        }
        // Each place renders on its chapter's page; a place outside every chapter, on the cover.
        const held = new Map();
        for (const [chapter, places] of placesOfRun(file) ?? []) {
          const fname = (chapter != null ? idToUrl.get(chapter) : null) ?? 'index.html';
          const owner = `${slug}::${fname}`;
          ownerToUrl.set(owner, fname === 'index.html' ? addressOfPath(`${destPrefix}${pageFile}`) : `${addressOfPath(destPrefix)}${fname}`);
          for (const [place, kind] of places) if (!held.has(place)) held.set(place, { owner, kind });
        }
        pagePlaces.set(slug, held);
        pageLinks.set(slug, file.data?.[ENSCRIBE_LINKED_PLACES]);
      } else {
        ownerToUrl.set(slug, addressOfPath(pageFile === 'index.html' ? destPrefix : `${destPrefix}${pageFile}`));   // the article's address ('' = root)
        for (const [anchor, e] of harvestXrefRegistry(numbered, file)) {
          mergeAnchor(anchor, { number: e.number, title: e.title, type: e.type }, slug, resolved.sourcePath);
        }
        pagePlaces.set(slug, new Map([...(placesOfRun(file) ?? new Map()).values()].flatMap((places) => [...places]).map(([place, kind]) => [place, { owner: slug, kind }])));
        pageLinks.set(slug, file.data?.[ENSCRIBE_LINKED_PLACES]);
      }
    } catch (err) {
      warn(notNumbered(slug, err));
    }
  }

  return { siteHarvest, idToOwner, ownerToUrl, bookFnameOwner, places: pagePlaces, linkedPlaces: linkedOn(pageLinks, pagePlaces, idToOwner), seedRegistry: seedOf(siteHarvest) };
}

/**
 * The places the site's links name on each page (toc-and-numbering.md, "The sign that shows it"; website.md, Phase 1;
 * #915), which a page with its heading signs off keeps: a link `<a page#place>` names a place on that page; a link
 * `#place` lands where the order Phase 2 writes its address by says (`siteOwnerOf`), on its own page or another.
 * @param {Map<string, Map<string|null, Set<string>>|undefined>} pageLinks - each page's links, by the page each names
 * @param {Map<string, Map<string, {owner: string, kind: string}>>} pagePlaces - each page's places
 * @param {Map<string, string>} idToOwner - the site registry's owners
 * @returns {Map<string, Set<string>>} a page's slug → the addresses links name on it, in every spelling
 */
function linkedOn(pageLinks, pagePlaces, idToOwner) {
  const linked = new Map();
  const keep = (slug, spelling) => {
    if (!linked.has(slug)) linked.set(slug, new Set());
    linked.get(slug).add(spelling);
  };
  for (const [slug, links] of pageLinks) {
    const landsOn = siteOwnerOf({ idToOwner, site: sitePlacesOf(pagePlaces, slug) });
    for (const [page, spellings] of links ?? []) {
      for (const spelling of spellings) {
        if (page != null) keep(page, spelling);
        else { const owner = landsOn(spelling); if (owner != null) keep(pageOfOwner(owner), spelling); }
      }
    }
  }
  return linked;
}

/**
 * What every render of a page of the site starts from: a read-through over the site's registry.
 * @param {Map<string, {number, title, type}>} siteHarvest - anchor → what a reference to it shows
 * @returns {() => object} fresh VFile.data, one per render
 */
export function seedOf(siteHarvest) {
  // The read-through PARENT — a page's own numbering shadows; a CROSS-page anchor reads through to here for
  // its target's NATIVE number. `number` is the harvested native-number string and `scope: undefined` makes
  // formatScopedNumber return it verbatim; `title` is the unnumbered-target fallback. (findByLabel is the
  // only method a read-through calls on its parent.)
  const siteParent = {
    findByLabel: (id) => {
      const e = siteHarvest.get(id);
      return e ? { number: e.number, type: e.type, data: { title: e.title, scope: undefined } } : null;
    },
  };
  // A FRESH read-through per render, so the page's own numbering writes locally and only cross-page lookups
  // fall through to the merged site registry.
  return () => ({ [ENSCRIBE_REGISTRY]: makeReadThroughRegistry(siteParent) });
}
