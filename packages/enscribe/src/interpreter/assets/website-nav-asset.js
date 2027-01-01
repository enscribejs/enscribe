// Conditionally-injected CSS/JS for the website chrome (#246 S2b).
//
// The website counterpart of book-nav-asset.js: the live website shell builds its chrome ONCE
// (top bar + sidebar + footer) and swaps only `[data-enscribe-content]`, so the chrome CSS lives
// here and is injected once into the document head (innerHTML-swapped views can't carry head CSS).
// The LOOK was modeled on the original docs-site reference (its site.css, now archived at
// notes/archive/old-docs-site/site.css) — sticky header, brand, nav + aria-current active state,
// footer, the sticky-nav scroll-offset — but uses the package theme's --enscribe-* tokens (NOT the
// docs-local --border/--fg) and adds the two pieces that reference nav lacked: the top-bar dropdown
// (a <nav-group>) and the left sidebar. The book/article chrome (book-nav-asset.js, default.css) is untouched.

import { toHtml } from 'hast-util-to-html';
import { buildList } from '../lib/toc.js';
import { nameWhereNeeded, UNTITLED } from '../../core/name-where-needed.js';
import { escapeHtmlAttr } from '../../core/escape-html.js';
import { buildSettingsPanel } from './settings-panel.js';
import { pagePart } from './page-parts.js';
import { MODES } from '../../master-document/live-edit-view.js';
import { siteRoute } from '../../master-document/cross-page-links.js';

// The shared 4-entity attribute escaper (#316/1-A), wrapped to keep the inline copy's null-safe
// guard (escapeHtmlAttr coerces null→"null"; here an absent value — e.g. a missing brand icon — → "").
const esc = (s) => escapeHtmlAttr(s ?? '');

// ── The shell-actions corner (#392) ────────────────────────────────────────────────────────────────
// The top-right chrome corner — the shell's ACTION HOME (built as a home, not a one-off): the one control of
// a page that can be edited (live surfaces, #718), the GitHub mark (the official invertocat,
// `fill="currentColor"` so themes/dark work for free, linking to `<config repo=…>`), and the settings gear.
// One builder + one CSS block, two placements: inline at the right edge of the website top bar
// (static + live SPA), or `--floating` fixed top-right on standalone live shells (no top bar).

// The official GitHub invertocat (octicons mark-github, 16×16). currentColor inherits the chrome's
// text color, so every theme (and dark) renders it correctly with no per-theme asset.
export const GITHUB_MARK_SVG =
  '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true">' +
  '<path d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.04-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.27-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z"/></svg>';

// The page split in two, beside the words "Side by side" (currentColor, like GITHUB_MARK_SVG / GEAR_SVG, so
// every theme + dark renders it with no per-theme asset).
const SIDE_SVG =
  '<svg viewBox="0 0 18 14" width="18" height="14" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">' +
  '<rect x=".9" y=".9" width="16.2" height="12.2" rx="1.8"/><path d="M9 1v12M3.2 4.2h3.4M3.2 7h3.4M3.2 9.8h2.2"/></svg>';

const MODE_TITLES = { view: 'Show the page', edit: 'Show its source', side: 'Show the source and the page' };

// #718: the one control of a page that can be edited, and beside it Save and the status. Built at rest: no
// page is shown yet, so it is hidden; browser.js `createModeControl` shows it on a page with an editor.
// The sentence that explains the status stands in a note like the settings' own, opened and closed as they are
// (settings-panel.js `bindSettingsPanel`). page-editor-asset.js `sayStatus` fills both.
function buildModeControl() {
  const button = (mode) =>
    `<button type="button" class="enscribe-mode" data-enscribe-mode="${mode}" aria-pressed="${mode === 'view'}"` +
    ` title="${MODE_TITLES[mode]}">${mode === 'side' ? SIDE_SVG : ''}${MODES[mode]}</button>`;
  return `<span class="enscribe-modes" role="group" aria-label="What to show" hidden>${Object.keys(MODES).map(button).join('')}</span>` +
    '<button type="button" class="enscribe-edit-save" data-edit-save hidden>Save</button>' +
    '<span class="enscribe-edit-says"><span class="enscribe-edit-status" data-edit-status role="status"></span>' +
    '<details class="enscribe-settings-info enscribe-edit-why" hidden><summary aria-label="What this means">i</summary>' +
    '<p class="enscribe-settings-info-body" data-edit-why></p></details></span>';
}

/**
 * Build the shell-actions corner, in this order: `modes` renders the one control of a page that can be edited
 * (View, Edit, Side by side, with Save and the status; a live surface's, #718); `repoUrl` the GitHub mark;
 * `settings` the gear. None → '' (the chrome is byte-identical for a site with no repo config on a static
 * page). Placement is the caller's: inline in the top bar, or `--floating`.
 */
export function buildShellActions({ modes = false, repoUrl = null, floating = false, settings = false } = {}) {
  const parts = [];
  if (modes) parts.push(buildModeControl());
  if (repoUrl) {
    parts.push(
      `<a class="enscribe-shell-action enscribe-shell-action--github" href="${esc(repoUrl)}"` +
      ` aria-label="Project repository on GitHub" title="View source on GitHub">${GITHUB_MARK_SVG}</a>`,
    );
  }
  // #430: the settings gear — rightmost, after the control and GitHub. Unlike the others it is
  // UNCONDITIONAL on the surfaces that opt in (its reader tier is always available), so a corner carrying
  // only the gear is still a corner — the `parts.length === 0` empty-return no longer fires when `settings`
  // is set.
  if (settings) parts.push(buildSettingsPanel());
  if (parts.length === 0) return '';
  return `<div class="enscribe-shell-actions${floating ? ' enscribe-shell-actions--floating' : ''}">${parts.join('')}</div>`;
}

// The corner's CSS: its own (page-parts/shell-actions.css), then the settings panel's (page-parts/settings-panel.css).
// Exported SEPARATELY so standalone live shells (which never load the website chrome CSS) can inject exactly this;
// websiteNavCss includes it (one source).
export function shellActionsCss() {
  return pagePart('shell-actions.css') + pagePart('settings-panel.css');
}

// The website chrome CSS: the corner's, then the bar's, the menus' and the sidebar's (page-parts/website-nav.css), modeled
// on the original docs-site site.css (now in notes/archive/old-docs-site/), retoken'd to --enscribe-*.
export function websiteNavCss() {
  return shellActionsCss() + pagePart('website-nav.css');
}

/** Inject the website chrome CSS once into the document head (idempotent via a fixed id). */
export function injectWebsiteNavStyles(doc) {
  const d = doc || (typeof document !== 'undefined' ? document : null);
  if (!d || d.getElementById('enscribe-website-nav-style')) return;
  const style = d.createElement('style');
  style.id = 'enscribe-website-nav-style';
  style.textContent = websiteNavCss();
  d.head.appendChild(style);
}

// One top-bar item: a page → a link; a <nav-group> → a NATIVE <details> disclosure dropdown, whose panel lists the
// group's entries as the sidebar shows them (dropdownRows; #1108). <details>/<summary> OPEN on summary
// click with no script (the CSS reveals the panel on `[open]`), so opening works identically on a static
// page and in the live shell; the dropdown's small script (bindWebsiteDropdowns below: the hover, the outside
// click and Escape) ships to both. data-less; the active mover keys on href. `write`: where a page's link leads, as the
// surface writes it (siteLinks, `write`).
function topItemHtml(entry, write) {
  if (entry.kind === 'group') {
    return (
      `<details class="enscribe-site-dropdown">` +
      `<summary class="enscribe-site-dropdown-toggle">${esc(menuName(entry))}</summary>` +
      `<div class="enscribe-site-dropdown-panel">${dropdownRows(navToListEntries(entry.children), write)}</div></details>`
    );
  }
  return `<a class="enscribe-site-nav-link" href="${esc(write({ slug: entry.slug }))}">${esc(menuName(entry))}</a>`;
}

// A menu entry's words, where a name is needed (title.md, "Names where they are needed"): the label the menu writes for
// it, else its page's own title as the reading that names the page found it (`ownTitle`, which each site's naming of its
// pages puts beside the label), else its file's name. Never an empty link; a group's dropdown, which is opened by its
// words, the same. A group's label in the sidebar, which no one clicks, shows only the title it was given (rule 1).
function menuName(entry) {
  return nameWhereNeeded({ written: entry.title, title: entry.ownTitle, file: entry.src, fixed: UNTITLED });
}

/** The sticky top bar: brand (`<meta>` title + optional icon, linking to the home page, homePage) + the nav
 *  built from the tree's TOP LEVEL (groups → dropdowns) + the shell-actions corner (#392 — '' when
 *  the caller has no actions; `margin-left:auto` right-aligns it, the top-right corner). The brand is
 *  the site's `<meta>` made visible, so it carries the `<meta>`'s classes (`classes`): `.logo` there
 *  marks the icon as a one-colour mark, as on a picture of a page (render-quality RQ-FRM-S8, #829). `write`: where a
 *  link to a page leads, as the surface writes it: the live site's route (siteRoute), else the built site's address
 *  from the page's depth (design-page-from-its-own-tree-1.md, step 4). */
export function buildWebsiteTopBar({ title, icon, homeSlug, classes = [] }, entries, actions = '', write = siteRoute) {
  const iconHtml = icon ? `<img class="enscribe-site-brand-icon" src="${esc(icon)}" alt="" />` : '';
  const brandClass = ['enscribe-site-brand', ...classes].map(esc).join(' ');
  // A site with no title and no icon shows no name, and its bar holds no empty link (website.md): the name's place stays,
  // empty, so a folded bar keeps its corner at the right.
  const brand = title || icon
    ? `<a class="${brandClass}" href="${esc(write({ slug: homeSlug || '' }))}">${iconHtml}${esc(title || '')}</a>`
    : `<span class="${brandClass}"></span>`;
  const nav = (entries || []).map((entry) => topItemHtml(entry, write)).join('');
  return `<header class="enscribe-site-header">${MENU_TOGGLE}${brand}<nav class="enscribe-site-nav" id="enscribe-site-menu">${nav}</nav>${actions}</header>`;
}

// The folded bar's menu button (master-document.md, "The bar folds in a narrow window"; #1065): the usual sign of a
// menu, three lines, drawn from its geometry like the gear (currentColor, so every theme and dark mode draw it). One
// bar, shown two ways: the wide bar does not show it, and it opens the bar's own <nav>, which it names
// (aria-controls). bindWebsiteDropdowns opens and folds it; the stylesheet shows it only below 56.25em, on a page that
// script has marked.
const MENU_SVG = '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true">' +
  '<path d="M1.5 3.25h13v1.5h-13zM1.5 7.25h13v1.5h-13zM1.5 11.25h13v1.5h-13z"/></svg>';
const MENU_TOGGLE = `<button type="button" class="enscribe-site-menu-toggle" aria-label="Menu" aria-expanded="false" aria-controls="enscribe-site-menu">${MENU_SVG}</button>`;

// The one reading of the menu's tree that the sidebar and a group's list in the bar both draw (#1108), in buildList's
// {id, clean, children} shape: a page carries its slug as `id` (→ a link to the page, named as a menu entry is,
// menuName); a group has NO id (→ a label, its given title: the sidebar's `<nav-label>`, a heading in the bar's list).
function navToListEntries(entries) {
  return (entries || []).map((e) =>
    e.kind === 'group'
      ? { id: null, clean: e.title, children: navToListEntries(e.children) }
      : { id: e.slug, clean: menuName(e), children: navToListEntries(e.children) },
  );
}

/** A group's list in the bar (master-document.md, "A group inside a group"; #1108): the entries the sidebar shows,
 *  from the one reading of the menu's tree that the sidebar draws too (navToListEntries), in their order and with their
 *  words. A page is a link. A group inside it is a heading, its name, over its own entries, one step in for each level
 *  (website-nav.css); a group with no title has no heading, as it has no name in the sidebar (title.md, "Names where
 *  they are needed", rule 1). The heading is text before its links, as a heading in a list of Quarto's bar is. */
function dropdownRows(entries, write) {
  return entries.map((e) => {
    if (e.id != null) return `<a class="enscribe-site-dropdown-item" href="${esc(write({ slug: e.id }))}">${esc(e.clean)}</a>`;
    const heading = e.clean ? `<span class="enscribe-site-dropdown-heading">${esc(e.clean)}</span>` : '';
    return `<div class="enscribe-site-dropdown-group">${heading}${dropdownRows(e.children, write)}</div>`;
  }).join('');
}

/** The left sidebar: the FULL nav tree via the #226 buildList (a page → a link to it, written as the bar's are
 *  (`write`); a group → a non-link label with its children nested beneath). */
export function buildWebsiteSidebar(entries, write = siteRoute) {
  const list = buildList(navToListEntries(entries), (e) => [{ type: 'text', value: e.clean }], (e) => write({ slug: e.id }));
  return `<nav class="enscribe-site-sidebar" aria-label="Site navigation">${toHtml(list)}</nav>`;
}

/** The frame of a website's page, on both shells (master-document.md; #1052): the top nav bar + the page content +
 *  the site-wide footer (site-footer.js). The shell's job is the NAV BAR; the PAGE owns its own layout (an article's
 *  `<config toc>` rail, a book's 3-col chapter-rail/reading-column/on-this-page) from default.css + page-parts/website-shell.css.
 *  The shell imposes NO on-this-page rail and NO content-column grid (which crushed a book and double-railed a
 *  config-toc article). An opted-in sidebar (`<config sidebar>`) sits to the left of the content; without it the
 *  content is a plain full-width `.content` block. The live shell gives the empty region its router fills (the
 *  default): route() swaps ONLY `[data-enscribe-content]`, and the bar/sidebar/footer survive a page swap. The built
 *  page (website-shell.js, composeWebsiteShellPage) gives its own `.content`, the page already in it. */
export function composeWebsiteShell({ topBar = '', sidebar = '', footer = '', content = `<div class="content" data-enscribe-content></div>` }) {
  // the page's text is its <main> (page-columns.md), as on the static site
  // The footer stands with the content, in the page's room (master-document.md, the footer's line): in the sidebar's
  // frame it is the content's column's second row (the frame's rules, below), and on a site with no sidebar it follows
  // the content, as wide as the window, which is the room there.
  const body = sidebar
    ? `<div class="enscribe-site-withsidebar">${sidebar}${content}${footer}</div>`
    : `${content}${footer}`;
  return `${topBar}${body}`;
}

/** Move `aria-current="page"` to the active page's link in BOTH the top bar and the sidebar, WITHOUT
 *  rebuilding the chrome. Scoped to the chrome (not the content region), keyed on the `?page=slug` href. */
export function setActivePage(root, slug) {
  if (!root || slug == null) return;
  const want = `?page=${slug}`;
  const links = root.querySelectorAll('.enscribe-site-header a[href], .enscribe-site-sidebar a[href]');
  links.forEach((a) => {
    if (a.getAttribute('href') === want) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
}

// The top-bar dropdown is a native <details>/<summary> disclosure: it OPENS on summary click and the CSS
// reveals the panel on `[open]` — no script needed to open on a click. But a native <details> does NOT dismiss on an
// outside-click or on Escape, which is broken dropdown UX (an audit-7.1 finding), and it does not open on hover.
// bindWebsiteDropdowns adds those and nothing else (master-document.md, "A group's menu"): the element stays a
// <details>, native open/close (summary click, keyboard, tap) and its native expanded-state semantics are kept —
// so no aria-expanded bookkeeping is added to fight them (a native <summary> already exposes its open/closed state
// to assistive tech). The hover OPENS the <details> as a click would, so the page's own state says so and Escape,
// the outside click and one-at-a-time hold for it as for any open list; `data-hover-open` marks a list the hover
// opened, which the pointer leaving closes after HOVER_CLOSE_MS. Only a mouse hovers (`pointerType`), so a finger
// or a pen taps as a click, also on a laptop with a touch screen.
//
// Document-level DELEGATION (not a per-<details> bind): one click + one keydown handler on `document` read
// the OPEN dropdowns at event time. That survives the live shell's chrome re-render (the handler is on the
// persistent document, not on a node that gets replaced), covers any number of dropdowns, and never needs
// re-binding. Idempotent via a one-shot `document` flag, so a second call — a live re-mount, or a static
// page that injects the <script> twice — is a no-op. The static separate-pages path runs the IIFE-wrapped
// string form (WEBSITE_DROPDOWN_JS) as an inline <script>; the live website shell imports and calls this
// function directly (its chrome is set via innerHTML, where an injected <script> would not execute) — the
// same dual delivery book-nav-asset.js uses for bindBackToTop / BACK_TO_TOP_JS.
export function bindWebsiteDropdowns() {
  if (typeof document === 'undefined' || document.__enscribeDropdownsBound) return;
  document.__enscribeDropdownsBound = true;
  // How long a list the hover opened stays after the pointer leaves the menu: long enough for a pointer that
  // leaves for a moment, moving down or across to the list, to find it there. The W3C's fly-out menus tutorial asks
  // for such a wait (its example waits a second); this one is short, so a list does not linger over the page.
  var HOVER_CLOSE_MS = 300;
  var closeTimer = null;
  function openDropdowns() {
    return Array.prototype.slice.call(document.querySelectorAll('details.enscribe-site-dropdown[open]'));
  }
  function dropdownOf(node) {
    return node && node.closest ? node.closest('details.enscribe-site-dropdown') : null;
  }
  function close(d) {
    d.removeAttribute('open');
    d.removeAttribute('data-hover-open');
  }
  // Outside-click closes an open dropdown. A click on the summary (native open / native toggle-closed) or on
  // a panel item is INSIDE the <details>, so it is left to the native disclosure; only a click ELSEWHERE
  // dismisses. The open set is read BEFORE the summary toggle's default action runs, so opening a closed
  // dropdown is never self-cancelled — it is not yet in the open set when this bubble-phase handler sees the
  // click, and even if a browser toggled it first, the `contains(target)` guard keeps the summary's own click
  // out of the close path.
  document.addEventListener('click', function (ev) {
    var open = openDropdowns();
    for (var i = 0; i < open.length; i++) {
      if (!open[i].contains(ev.target)) close(open[i]);
    }
  });
  // Escape closes every open dropdown, and returns the focus to its <summary> if the focus was in it (a11y: focus
  // must not strand on a control that just collapsed). A list the hover opened can be open while the reader types
  // elsewhere, in the editor or the settings panel, so the focus moves only from inside the list.
  document.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Escape' && ev.key !== 'Esc') return;
    clearTimeout(closeTimer);
    var open = openDropdowns();
    for (var i = 0; i < open.length; i++) {
      var had = open[i].contains(document.activeElement);
      close(open[i]);
      var summary = open[i].querySelector('summary');
      if (had && summary && typeof summary.focus === 'function') summary.focus();
    }
    // One press, one layer (the overlay convention, settings-panel.js): a list closed by this press, or the corner's own
    // layers (the settings panel, the editor's notes, which their script closes), come before the folded menu. Else
    // an open menu folds, and the focus goes back to its button if it was in the menu.
    if (open.length) return;
    var menus = document.querySelectorAll('.enscribe-site-header[data-menu-open]');
    for (var m = 0; m < menus.length; m++) {
      var corner = menus[m].querySelector('.enscribe-shell-actions');
      if (corner && corner.contains(document.activeElement)) continue;
      var nav = menus[m].querySelector('.enscribe-site-nav');
      var toggle = menus[m].querySelector('.enscribe-site-menu-toggle');
      var inMenu = (nav && nav.contains(document.activeElement)) || document.activeElement === toggle;
      setMenu(menus[m], false);
      if (inMenu && toggle && typeof toggle.focus === 'function') toggle.focus();
    }
  });
  // The folded bar (master-document.md, "The bar folds in a narrow window"; #1065). The page is marked as one whose bar
  // folds where this script runs (a built page is marked already, just after its bar, BAR_FOLDS_JS, so that it does not
  // first show the bar unfolded): without the script the bar wraps, its links in reach. The button opens and folds the
  // bar's own <nav> (the header's data-menu-open, and the button's aria-expanded). A built page that changes is a new
  // page, folded; the live copy folds it on every page change by pressing the button (closeOpenDropdowns, browser.js).
  document.documentElement.setAttribute('data-enscribe-bar-folds', '');
  function setMenu(header, open) {
    if (open) header.setAttribute('data-menu-open', '');
    else header.removeAttribute('data-menu-open');
    var toggle = header.querySelector('.enscribe-site-menu-toggle');
    if (toggle) toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  document.addEventListener('click', function (ev) {
    var toggle = ev.target && ev.target.closest ? ev.target.closest('.enscribe-site-menu-toggle') : null;
    var header = toggle ? toggle.closest('.enscribe-site-header') : null;
    if (header) setMenu(header, !header.hasAttribute('data-menu-open'));
  });
  // A mouse coming onto a group opens its list, as a click would, and closes any other. Moves within the menu are
  // not comings (relatedTarget inside), so after Escape the list opens again only when the pointer comes back.
  // Only where the list hangs from its name: in a window 56.25em wide and up, the width page-parts/website-nav.css asks. In a
  // narrower one the list stands under the whole bar, and the way down to it crosses the bar's padding and, in a bar
  // of several rows, perhaps another group's name, which would open that group's list in the same place. There a
  // click opens it, as a tap does (master-document.md, "On hover"). Where matchMedia is missing, as before.
  var WIDE = '(min-width: 56.25em)';
  document.addEventListener('pointerover', function (ev) {
    if (ev.pointerType !== 'mouse') return;
    if (window.matchMedia && !window.matchMedia(WIDE).matches) return;
    var d = dropdownOf(ev.target);
    if (!d || dropdownOf(ev.relatedTarget) === d) return;
    clearTimeout(closeTimer);
    if (d.hasAttribute('open')) return;
    var open = openDropdowns();
    for (var i = 0; i < open.length; i++) close(open[i]);
    d.setAttribute('open', '');
    d.setAttribute('data-hover-open', '');
  });
  // The pointer leaving the menu closes a list the hover opened, after the wait; coming back in time keeps it.
  document.addEventListener('pointerout', function (ev) {
    if (ev.pointerType !== 'mouse') return;
    var d = dropdownOf(ev.target);
    if (!d || !d.hasAttribute('data-hover-open') || dropdownOf(ev.relatedTarget) === d) return;
    clearTimeout(closeTimer);
    closeTimer = setTimeout(function () { if (d.hasAttribute('data-hover-open')) close(d); }, HOVER_CLOSE_MS);
  });
  // A mouse's click on the name of a list the hover opened keeps it open: the reader asked for the list they already
  // see, and the native toggle would shut it under the pointer. From then on, the pointer leaving does not close it.
  // A keyboard's click (Enter or Space on the name: `detail` 0) toggles as before. Either way the hover's mark goes.
  document.addEventListener('click', function (ev) {
    var summary = ev.target && ev.target.closest ? ev.target.closest('summary') : null;
    var d = summary ? dropdownOf(summary) : null;
    if (!d || summary.parentElement !== d || !d.hasAttribute('data-hover-open')) return;
    clearTimeout(closeTimer);
    d.removeAttribute('data-hover-open');
    if (ev.detail !== 0) ev.preventDefault();
  }, true);
}

// The IIFE-wrapped string form for STATIC pages — injected as an inline <script>, which the browser runs at
// parse time. Derived from the one function above (so the bind logic has a single source), exactly as
// book-nav-asset.js derives BACK_TO_TOP_JS from bindBackToTop. The live path cannot use this string (its
// chrome is innerHTML-set, where a <script> stays inert) and calls bindWebsiteDropdowns() directly instead.
export const WEBSITE_DROPDOWN_JS = `(${bindWebsiteDropdowns.toString()})();`;

// The folded bar's mark, set just after the bar on a built page (website-shell.js, with BAR_HEIGHT_JS), so the page is
// drawn folded from its first paint: the bar's script, at the page's end, would otherwise fold it only once the whole
// page has come, and the page would jump up. It is the same mark bindWebsiteDropdowns sets (#1065).
export const BAR_FOLDS_JS = "document.documentElement.setAttribute('data-enscribe-bar-folds', '');";

// #782: the top bar's height, measured and said once. The bar stays at the top of the window and takes as many rows
// as its name, menu and corner need, so its height is read from the bar itself and written on the page's root,
// `--enscribe-site-nav-height`, where the page's scroll padding, the rails and the boxes of a book's lists read it
// (page-parts/website-nav.css states a one-row bar's height there for the time before this runs, and where scripts do not).
// A ResizeObserver keeps it true as the window or the bar changes; a bar the page no longer holds stops it. The bar
// can grow after the page went to a heading's address (its corner's controls appear once the page's editor is ready,
// a font arrives): then the element the address names, if it now stands under the bar, is brought below it again —
// only where the page keeps a top clear (its computed scroll-padding-top; below 56.25em it keeps none). The same dual
// delivery as bindWebsiteDropdowns: the live shell calls this once its chrome stands; a static page runs
// BAR_HEIGHT_JS, the IIFE form, inline, right after the bar. Idempotent per bar.
export function bindBarHeight() {
  if (typeof document === 'undefined') return;
  var bar = document.querySelector('.enscribe-site-header');
  if (!bar || bar.__enscribeHeightBound) return;
  bar.__enscribeHeightBound = true;
  var root = document.documentElement;
  var watch = null;
  function say() {
    if (!bar.isConnected) { if (watch) watch.disconnect(); return; }
    var height = bar.getBoundingClientRect().height;
    var was = parseFloat(root.style.getPropertyValue('--enscribe-site-nav-height'));
    root.style.setProperty('--enscribe-site-nav-height', height + 'px');
    if (!(height > was) || !location.hash || !(parseFloat(getComputedStyle(root).scrollPaddingTop) > 0)) return;
    var named = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    var top = named ? named.getBoundingClientRect().top : -1;
    if (top >= 0 && top < height) named.scrollIntoView();
  }
  say();
  if (typeof ResizeObserver === 'function') { watch = new ResizeObserver(say); watch.observe(bar); }
}

// The IIFE-wrapped string form for STATIC pages, derived from the one function above (as WEBSITE_DROPDOWN_JS is).
export const BAR_HEIGHT_JS = `(${bindBarHeight.toString()})();`;

// The former bindWebsiteNav (a JS click-toggle of aria-expanded/hidden) is gone — the dropdown opens
// natively now; only the dismissal above is scripted. setActivePage (above) is the other runtime helper.
//
// REMOVED (maintainer decision — the shell renders the nav bar; the PAGE owns its layout, including
// whether it has a ToC): the shell's `buildOnThisPage` rail builder. The website no longer manufactures
// an on-this-page rail. A page's rail comes only from the page itself — an article's `<config toc>`, a
// book's own chapter-rail + on-this-page (the page-owned `buildOnThisPage` in lib/toc.js, used at build
// time, is unaffected). A no-config-toc article simply has no ToC.
