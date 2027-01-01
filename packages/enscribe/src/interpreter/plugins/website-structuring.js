// Phase — Website structuring plugin (#246 S1).
//
// Builds the WEBSITE nav model from the master's `<nav>` tree. A website's structure
// is a single navigation tree (Quarto-style): the one `<nav>` is both the site's page
// set and its menu. This plugin walks that tree and records an ordered model on
// `file.data` (ENSCRIBE_NAV_MODEL) — it does NOT render anything and does NOT load
// external pages (S2 does both: the live `?page=` render fetches each external page,
// and the #226 list builder emits the sidebar/top bar from this model).
//
// It runs in the structuring band, gated on file.data.enscribeDocType === 'website',
// and is a strict no-op for every other document class (so article/book output is
// byte-identical). It mirrors enscribeBookStructuring's "own your class, ignore the
// rest" shape.
//
// PARSE SHAPE this consumes (verified by probe against the three-form grammar):
//   - `<nav>` (no pipe) is a LONG-FORM container; its content is the recursively-parsed
//     child array (groups nest by the ordinary close-tag grammar — NOT a flat marker
//     list, so this is analogous to section-nesting, not list parsing).
//   - `<item src="…" | Title>` is a short-form LEAF: an external page. `kwargs.src` is
//     the child .emd; the pipe content is the menu label.
//   - `<item | Title>` (no src) is a short-form leaf that OPENS an inline page; its body
//     is the following sibling blocks, peer-closed by the next `<item>`/`<nav-group>`
//     (the `<section | Title>` model). This is the only peer-close the walk does.
//   - `<nav-group title="…"> … </nav-group>` is a long-form container; its `<item>`
//     children are already parser-nested in its content. It carries a `title` kwarg and
//     no src/body of its own. Recurse into its content, where groups may stand too (#1108).
//
// SLUG (the page's public `?page=` id): each item is named here by its label, else its file's name, through the one
// namer both sites ask (settlePageNames, master-document/live-website.js; website.md, "Page identity"), with no run and
// saying nothing. This step reads no page's file, so it cannot see a page's `<meta slug>` or title, and cannot tell two
// items that name one file from two pages: each site names every page again from its run, and says what it finds there.
// A page named by its label, one written in the menu, has the same name here and on the sites.

import { isEnscribeTag } from '../lib/ast-helpers.js';
import { ENSCRIBE_DOC_TYPE, ENSCRIBE_NAV_MODEL, ENSCRIBE_SITE_MENU } from '../../core/file-data-keys.js';
import { partNotRead } from '../../core/paths.js';
import { flattenNavPages, settlePageNames } from '../../master-document/live-website.js';
import { placesInFile } from '../../core/content-places.js';

/** Pull the plain-text label out of a node's (recursively-parsed) pipe content. The pipe
 *  text may arrive as bare text nodes (short form) or wrapped in a paragraph. */
function titleText(node) {
  const parts = [];
  const walk = (nodes) => {
    for (const n of nodes ?? []) {
      if (n?.type === 'text') parts.push(n.value);
      else if (Array.isArray(n?.children)) walk(n.children);
    }
  };
  walk(node?.content);
  return parts.join('').trim();
}

const isEntry = (n) => isEnscribeTag(n, 'item') || isEnscribeTag(n, 'nav-group');

// An item's `homepage` flag, as the gate read it (`+homepage`, `-homepage`, `homepage=true|false`), for homePage (the
// master-document's live-website.js; website.md, "The home page"; #833). An item that does not write it carries none.
const homepageOf = (node) => (typeof node.booleans?.homepage === 'boolean' ? { homepage: node.booleans.homepage } : {});

/**
 * Walk one content array (the `<nav>`'s, or a `<nav-group>`'s) into ordered model entries.
 *
 * @param {Array} content  the parser-nested content array
 * @returns {Array} model entries (page / group nodes); a page's `slug` is given after the walk (settlePageNames), and its
 *   `place`, the item's, names where a sentence about the page stands in the main file
 */
function walkEntries(content, file, menuText) {
  const entries = [];
  const nodes = content ?? [];
  // The nodes after an item, up to the next entry: its menu's text, which `menuText` holds (menuTextOf). In a run that
  // reads the main file for its menu they are gone from the tree already; in a render of it as one document they stand.
  const pastText = (at) => { let j = at; while (j < nodes.length && !isEntry(nodes[j])) j += 1; return j; };
  let i = 0;
  while (i < nodes.length) {
    const node = nodes[i];
    if (isEnscribeTag(node, 'item')) {
      const title = titleText(node);
      const src = node.kwargs?.src ?? null;
      if (src != null) {
        // External page — the pipe gives the menu label (S2 loads the child). #404 marker 7:
        // master content authored AFTER this `<item src>` and BEFORE the next nav entry
        // (interstitial content) belongs to THIS page — gather it as the page's `body`,
        // peer-closed by the next `<item>`/`<nav-group>` or end of this array, exactly as the
        // inline-item branch does. Each render path appends this body after the loaded child
        // (the interstitial is trailing master content on the page; substitution within the
        // nav entry, master-document.md §"Scope note: websites"). Empty when there is no
        // interstitial content, so a nav without it stays byte-identical.
        const body = menuText.get(node) ?? [];
        i = pastText(i + 1);
        // A page is a part of the website (#1050, #1072; master-document.md, "A part is a file of the project", "A part's
        // name names a file"): one named by a web address, or by a name that names no file, is not read. The page carries
        // the reason (partNotRead), and every build shows its failed page with it.
        const why = partNotRead(src);
        const refused = why === null ? null : `could not load <item src=${src}>: ${why}`;
        entries.push({ kind: 'page', title, slug: null, src, body, place: node.position, ...homepageOf(node), ...(refused ? { refused } : {}) });
      } else {
        // Inline page — open marker; its body is the following non-entry siblings (peer-closed by the next
        // <item>/<nav-group> or end of this array), its menu's text.
        const body = menuText.get(node) ?? [];
        i = pastText(i + 1);
        entries.push({ kind: 'page', title, slug: null, body, place: node.position, ...homepageOf(node) });
      }
    } else if (isEnscribeTag(node, 'nav-group')) {
      // A grouping — its <item> children are already parser-nested in its content.
      // A nav-group is a long-form container: its label is the `title=` kwarg, never the pipe
      // slot (nav-group.md). `node.form` is the structural signal — a long-form nav-group is the
      // only form that can nest its <item> children. Any short form (a pipe label, an empty pipe,
      // or self-closing) parses as a self-delimiting leaf, so the label (if any) is dropped AND the
      // children are orphaned to the top level. Warn rather than fail silently (#282); recovering a
      // pipe label is a separate maintainer enhancement. Keying on `node.form` (not on titleText/
      // title) avoids a false positive on a correct long-form group with stray text and a false
      // negative on an empty-pipe group.
      if (node.form === 'short' && file?.message) {
        const label = titleText(node);
        file.message(
          'website: <nav-group> must be a long-form container with its label in title="…" — ' +
            (label
              ? `it was written with a pipe label ("${label}"), so the label is dropped and its ` +
                '<item> children become top-level pages instead of nesting under it.'
              : 'it was written in short/self-closing form, so it cannot nest <item> children.'),
          node,
          'website-structuring:nav-group-pipe-label',
        );
      }
      const title = node.kwargs?.title ?? '';
      entries.push({ kind: 'group', title, children: walkEntries(node.content, file, menuText) });
      i += 1;
    } else {
      // A stray non-entry node (e.g. whitespace/text before the first entry) — skip it.
      // (Inline-page bodies are consumed above; anything reaching here is not part of a page.)
      i += 1;
    }
  }
  return entries;
}

/**
 * Each item's menu text (website.md, "One reading of a page"): the nodes after an `<item>`, up to the next entry, in the
 * `<nav>`'s content and in each `<nav-group>`'s. It is its page's, read by its page's run (#1082).
 *
 * `take`: the run reads the main file for its menu (a site's build, the live site: ENSCRIBE_SITE_MENU). The text is then
 * taken out of the menu's tree, and the main file's name is written into its places, so a message about it names the main
 * file at its line (#974; master-document.md, "Each place says its file"). Otherwise (a render of the main file as one
 * document) the text stands where it is, and each page is given a copy (#440: the later steps change the tree's nodes in
 * place), so no word of it is lost (#406).
 * @param {Array} content - the `<nav>`'s content
 * @param {boolean} take
 * @param {string|null} mainName - the main file's name, from the project's top (`/site.emd`)
 * @returns {Map<object, Array>} each item's text, by the item's node
 */
function menuTextOf(content, take, mainName, into = new Map()) {
  const nodes = content ?? [];
  const kept = [];
  let item = null;   // the item whose text the nodes stand in
  for (const node of nodes) {
    if (isEntry(node)) {
      item = isEnscribeTag(node, 'item') ? node : null;
      if (item) into.set(item, []);
      else menuTextOf(node.content, take, mainName, into);   // a group's items
      kept.push(node);
    } else if (item && take) {
      into.get(item).push(mainName ? placesInFile([node], mainName)[0] : node);
    } else {
      if (item) into.get(item).push(structuredClone(node));
      kept.push(node);   // a node before the first entry, or after a group, is no page's
    }
  }
  if (take) nodes.splice(0, nodes.length, ...kept);
  return into;
}

// The menu's text a run that reads the main file for its menu took out, by the run's file (enscribeSiteMenuText).
const TAKEN = new WeakMap();
const readForItsMenu = (file) => file?.data?.[ENSCRIBE_SITE_MENU] === true;

/**
 * When the main file is read for its menu, take the menu's text out of the tree right after the reading, before the first
 * step that reads its words (the gate, stage 1.5): the text is its page's, so no step of the menu's run reads it, and each
 * message about it is said once, by its page (#1104; reply 77: "taking the menu's text out before any step runs is part of
 * reading the main file for what is in the site"). The menu's step (enscribeWebsiteStructuring) gives it to its page. A
 * render of the main file as one document keeps it (#406).
 */
export function enscribeSiteMenuText() {
  return (tree, file) => {
    if (!readForItsMenu(file) || (file.data[ENSCRIBE_DOC_TYPE] ?? 'article') !== 'website') return;
    const nav = (tree.children ?? []).find((c) => isEnscribeTag(c, 'nav'));
    const mainName = file.path ? `/${String(file.path).split('/').pop()}` : null;
    TAKEN.set(file, nav ? menuTextOf(nav.content, true, mainName) : new Map());
  };
}

export function enscribeWebsiteStructuring() {
  return (tree, file) => {
    const docType = file?.data?.[ENSCRIBE_DOC_TYPE] ?? 'article';
    if (docType !== 'website') return; // own only websites; byte-identical no-op otherwise

    const children = tree.children ?? [];
    const nav = children.find((c) => isEnscribeTag(c, 'nav'));

    if (!nav && file?.message) {
      file.message(
        'website: no <nav> in the master — the nav model is empty (a website declares its pages in a <nav>)',
        undefined,
        'website-structuring:no-nav',
      );
    }

    // Each item's menu text: taken out already when the main file is read for its menu (enscribeSiteMenuText), a copy of
    // it otherwise.
    const menuText = readForItsMenu(file) ? (TAKEN.get(file) ?? new Map()) : nav ? menuTextOf(nav.content, false, null) : new Map();
    const entries = nav ? walkEntries(nav.content, file, menuText) : [];
    // Each page named by its label, in the menu's order, as the sites name a page with no run (see SLUG, above).
    settlePageNames(flattenNavPages(entries).map((entry) => ({ entry })));
    // #279 safety net: a <nav> that has content but yields zero entries is the worst failure
    // mode (the site builds to nothing, silently). The dedent fix above should prevent the
    // common cause (indentation swallowing items into a code block), but warn unconditionally
    // so a future regression can never fail silently.
    if (nav && (nav.content?.length ?? 0) > 0 && entries.length === 0 && file?.message) {
      file.message(
        'website: <nav> has content but no <item>/<nav-group> entries were recognized — ' +
          'leading indentation can swallow nav items into a code block; keep nav items flush-left',
        nav,
        'website-structuring:nav-no-entries',
      );
    }
    file.data[ENSCRIBE_NAV_MODEL] = { entries };
    // S1 builds the model: the <nav>'s entries stay in the tree, the menu's text has gone to its pages (menuTextOf).
  };
}
