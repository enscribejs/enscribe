// Each heading's address, and the sign that shows it (#643; toc-and-numbering.md, "A heading's address").
//
// The one place that makes an address. A section or book part without an id of its own gets `computedAddress`, made from
// its title's words; each title outside a box gets `computedSign`. Computed facts, like the heading's level and its
// number: the render shows them, no export and no written source reads them, and every list, rail and page of a book only
// reads them (addressOf).
//
// Runs once the table cells are read (step 5.5), the content model has made lines of the headings that may not stand
// where they do (5.6) and the assets are placed (5.7): an id the author wrote counts wherever it stands, in a cell too,
// and so does the id a placed asset gives its figure.
//
// The same walk keeps an id on the page to one element: where the author gives an id twice, the first element keeps it
// and the later one is shown without it, with a page warning and a run warning (markLaterIds; core/first-stands.js).
// It rides this walk, which already meets every id of the document (the walk budget's co-travel rule), and runs before
// numbering, so the registry never meets an id twice. For the same reason the walk hands the registry the ids the page
// holds, each the author wrote and each heading's address, so an id the registry makes for a target never takes one of
// them (#1146; interpreter.md §8.2).
//
// The same walk learns the run's places (spec-internal-links.md, "A link to a place"): every id, and every heading's
// address, each under the chapter that holds it. It keeps them on the run's file (ENSCRIBE_PLACES), where the link
// handler, a book's pages and a website's Phase 1 read them (lib/places.js), so no page is read a second time for them.

import { descendCarried } from '../../core/walkers/cell-descent.js';
import { isFrameable } from '../../core/frameable-elements.js';
import { ENSCRIBE_LINKED_PLACES, ENSCRIBE_MINIPAGE_SUBRUN, ENSCRIBE_PLACES } from '../../core/file-data-keys.js';
import { pagePlaceOf, placeOfHref, spellingsOf } from '../lib/places.js';
import { isEnscribeTag } from '../../core/tag.js';
import { isHeadedContainer, addressOf, findTitleNode, isSectionTagname, titleTextOf } from '../lib/section-kinds.js';
import { headingAddress, uniqueId } from '../lib/slugs.js';
import { readSettingBool } from '../lib/config-helpers.js';
import { bookPartType } from './book-structuring.js';
import { firstOnes, sayNotUsed } from '../../core/first-stands.js';
import { ensureRegistry } from '../../core/registry.js';

/** Does a heading inside this element stand outside the page's structure (toc-and-numbering.md, "Scope and links": "A
 *  heading inside a box or an abstract is not listed")? A box, every frameable element (a figure, a frame, an aside, a
 *  minipage): what stands there is an example or a document of its own. And an abstract (#600; Ariel's ruling of
 *  2026-12-11), whose headings are its own, not sections of the paper. Such a heading has no address, as no list names
 *  it. The lists read the compiled tree, where these elements are `figure`, `aside` and `abstract` (lib/toc.js,
 *  UNLISTED_SECTION_HOLDERS); heading-addresses.test.js holds the two to the same elements. */
const holdsNoPageStructure = (tagname) => isFrameable(tagname) || tagname === 'abstract';

/** Every id the author wrote, and the headings in document order. A heading inside a box or an abstract
 *  (holdsNoPageStructure) has no address, as no list names it. `placed`: each id and
 *  each heading in document order, with the book part around it (itself, for a book part), for the run's places.
 *  `linked`: the places the links the author wrote name (#915), by the page each names: null for this run's own
 *  (`<a href=#place>`), a page's name for a link to a place on a page of a website (`<a page#place>`). */
function gather(tree) {
  const ids = new Set();
  const headings = [];
  const placed = [];
  const firsts = firstOnes();   // an id on the page: the first one stands (core/first-stands.js)
  const later = [];             // each element that gives an id again, with the array that holds it
  const linked = new Map();   // page → the places the author's links name there (#915), each in every spelling a browser tries
  const link = (page, place) => {
    if (!linked.has(page)) linked.set(page, new Set());
    for (const spelling of spellingsOf(place)) linked.get(page).add(spelling);
  };
  const visit = (nodes, boxed, chapter, defining = false) => {
    for (const node of Array.isArray(nodes) ? nodes : []) {
      const within = isEnscribeTag(node, 'book-part') ? node : chapter;
      if (isEnscribeTag(node, 'a')) {
        const here = placeOfHref(node.kwargs?.href);
        if (here != null) link(null, here);
        const there = pagePlaceOf(node.kwargs?.href);   // a website's site pass reads these (compose-site.js)
        if (there?.place != null) link(there.slug, there.place);
      }
      const id = node.id ?? node.data?.hProperties?.id;
      if (id != null) { ids.add(id); placed.push({ id, chapter: within }); }
      // An id on the page names one element. What a <data> block defines (a dataset, a picture, a library) has a book
      // of its own, kept by the step that reads it.
      if (!defining && isEnscribeTag(node) && node.id != null && !refersByItsId(node)) {
        const first = firsts.firstOf(node.id, node);
        if (first) later.push({ nodes, node, first });
      }
      // A heading: a section, a book part, or a titled list (isHeadedContainer); a list with no title is none.
      if (!boxed && isHeadedContainer(node)) {
        headings.push(node);
        if (id == null) placed.push({ heading: node, chapter: within });
      }
      const inside = boxed || holdsNoPageStructure(node.tagname);
      const defines = defining || isEnscribeTag(node, 'data');
      visit(node.content, inside, within, defines);
      visit(node.children, inside, within, defines);
      descendCarried(node, (cell) => visit(cell, inside, within, defines));
    }
  };
  visit(tree.children, false, null);
  return { ids, headings, placed, linked, later };
}

/**
 * An id given to a second element on the page: the first element keeps it, and the later one is shown without it, with
 * a page warning where it stands and a run warning (Ariel, 31 December: "Reusing an id is an actual error"; reply
 * 40-117). Marked after the walk, so the walk never sees a tree it changed; the mark is the parser's own error node, as
 * the content model's (content-model.js), drawn `??tag: <fig> — …??`, and its run warning is said here once.
 */
function markLaterIds(later, file) {
  for (const { nodes, node, first } of later) {
    const words = sayNotUsed(file, { what: 'id', key: `#${node.id}`, node, first, then: 'is shown without it', rule: DUPLICATE_ID });
    node.id = null;
    nodes.splice(nodes.indexOf(node), 0, { type: 'enscribeTagError', source: `<${node.tagname}>`, error: words, warnedAs: DUPLICATE_ID });
  }
}

/** The warning's origin, `<source>:<ruleId>`; the page mark carries it as `warnedAs`. */
export const DUPLICATE_ID = 'ids:duplicate-id';

/** An empty `<affiliation #aff1 />` names an affiliation given before, by its id: authors who share an affiliation
 *  point to it so (affiliation.md, "Shared affiliations"). It gives no id of its own. */
const refersByItsId = (node) => isEnscribeTag(node, 'affiliation') && !(Array.isArray(node.content) ? node.content.length : node.content);

/** The run's places, under each chapter's address: each id the author wrote (`'id'`), and each address made from a
 *  heading's words once it has one (`'address'`); the first of an id written twice (lib/places.js). */
function placesOf(placed) {
  const places = new Map();
  for (const { id, heading, chapter } of placed) {
    const place = id ?? heading.computedAddress;
    if (place == null) continue;
    const key = chapter ? addressOf(chapter) : null;
    if (!places.has(key)) places.set(key, new Map());
    const held = places.get(key);
    if (!held.has(String(place))) held.set(String(place), id != null ? 'id' : 'address');
  }
  return places;
}

/**
 * @returns {(tree: import('mdast').Root, file: import('vfile').VFile) => void}
 */
export function enscribeHeadingAddresses() {
  return (tree, file) => {
    globalThis.__enscribeWalkTally?.('headingAddresses');   // walk-budget guard hook (once per walk)
    const { ids, headings, placed, linked, later } = gather(tree);
    // A minipage is a box, read in a run of its own, with a registry of its own: it makes no address and no places, and
    // its registry holds the box's ids, as the page's holds the page's (#1146).
    if (file?.data?.[ENSCRIBE_MINIPAGE_SUBRUN]) { ensureRegistry(file).holdIds(ids); return; }
    markLaterIds(later, file);
    // In document order; a title without a letter or digit is named by its kind, after the others, so it takes no
    // address from a heading that has words.
    const nameless = [];
    for (const heading of headings) {
      if (heading.id != null) continue;
      const address = wordsAddress(heading);
      if (address) heading.computedAddress = uniqueId(address, ids); else nameless.push(heading);
    }
    for (const heading of nameless) heading.computedAddress = uniqueId(kindAddress(heading), ids);
    ensureRegistry(file).holdIds(ids);   // a made id never takes one the page holds (#1146)
    if (file?.data) { file.data[ENSCRIBE_PLACES] = placesOf(placed); file.data[ENSCRIBE_LINKED_PLACES] = linked; }
    if (!readSettingBool(file, 'heading-links', null, true)) return;
    for (const heading of headings) giveSign(heading);
  };
}

/** The address a heading's words give it: '' when they have no letter or digit. */
const wordsAddress = (heading) => headingAddress(titleTextOf(heading));

/** The address of a heading named by what it is (`sec:section`, `sec:chapter`). */
const kindAddress = (heading) => `sec:${isSectionTagname(heading.tagname) ? 'section' : heading.tagname === 'bibliography' ? 'bibliography' : bookPartType(heading)}`;

/** The sign that shows a heading's address, on its title. */
function giveSign(heading) {
  const title = findTitleNode(heading);
  if (!title) return;
  const words = titleTextOf(heading);
  title.computedSign = { href: `#${addressOf(heading)}`, label: words ? `Link to this heading: ${words}` : 'Link to this heading' };
}
