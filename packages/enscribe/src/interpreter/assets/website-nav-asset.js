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
import { escapeHtmlAttr } from '../../core/escape-html.js';
import { buildSettingsPanel, SETTINGS_PANEL_CSS } from './settings-panel.js';
import { MODES } from '../../master-document/live-edit-view.js';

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

// The corner's CSS — exported SEPARATELY so standalone live shells (which never load the website
// chrome CSS) can inject exactly this block; WEBSITE_NAV_CSS includes it below (one source).
export const SHELL_ACTIONS_CSS = `
.enscribe-shell-actions { margin-left: auto; display: inline-flex; flex-wrap: wrap; justify-content: flex-end; align-items: center; gap: var(--enscribe-space-2); }
.enscribe-shell-action {
  display: inline-flex; align-items: center; justify-content: center;
  min-width: 2rem; min-height: 2rem; padding: 0.25rem 0.5rem; border-radius: var(--enscribe-radius);
  color: var(--enscribe-text-muted); background: none; border: none; cursor: pointer;
  font-family: var(--enscribe-font-sans); font-size: 0.9rem; font-weight: 600; text-decoration: none;
}
.enscribe-shell-action:hover { color: var(--enscribe-text-primary); background: var(--enscribe-bg-subtle); }
.enscribe-shell-action--github svg { display: block; }
/* #718: the one control — a row of buttons, the one in force filled in. Save and the status stand beside it. */
.enscribe-modes { display: inline-flex; border: 1px solid var(--enscribe-border); border-radius: 7px; overflow: hidden; }
.enscribe-modes[hidden] { display: none; }
.enscribe-mode {
  appearance: none; display: inline-flex; align-items: center; gap: 0.4rem; min-height: 2rem; padding: 0.25rem 0.65rem;
  border: 0; border-inline-start: 1px solid var(--enscribe-border); background: none; cursor: pointer;
  color: var(--enscribe-text-muted); font-family: var(--enscribe-font-sans); font-size: 0.85rem; font-weight: 600; white-space: nowrap;
}
.enscribe-mode:first-child { border-inline-start: 0; }
.enscribe-mode[hidden] { display: none; }
.enscribe-mode:hover { color: var(--enscribe-text-primary); background: var(--enscribe-bg-subtle); }
.enscribe-mode[aria-pressed="true"] { color: var(--enscribe-bg); background: var(--enscribe-link); }
@media print { .enscribe-modes.enscribe-modes, .enscribe-edit-says { display: none; } }
.enscribe-edit-save { appearance: none; min-height: 2rem; padding: 0.25rem 0.75rem; border: 0; border-radius: var(--enscribe-radius); background: var(--enscribe-link); color: var(--enscribe-bg); cursor: pointer; font-family: var(--enscribe-font-sans); font-size: 0.85rem; font-weight: 600; }
.enscribe-edit-save[hidden] { display: none; }
.enscribe-edit-save:hover { filter: brightness(0.94); }
.enscribe-edit-save:disabled { opacity: 0.6; cursor: default; }
.enscribe-edit-status { font-family: var(--enscribe-font-sans); font-size: 0.8rem; color: var(--enscribe-text-secondary); }
.enscribe-edit-says { display: inline-flex; align-items: center; gap: 0.35rem; }
/* Empty, it takes no room but stays in the accessibility tree: a status that appears with its words is not announced. */
.enscribe-edit-says:has(> .enscribe-edit-status:empty) { margin-inline-start: calc(-1 * var(--enscribe-space-2)); }
/* Its note opens to the left, away from the edge of the window, and is large enough to a finger. */
.enscribe-edit-why[hidden] { display: none; }
.enscribe-edit-why > summary::after { content: ""; position: absolute; inset: -0.45rem; }
.enscribe-edit-why > .enscribe-settings-info-body { left: auto; right: -0.5rem; }
/* Standalone live shells (no top bar): the corner floats fixed top-right — the same pill the
   #398 settings gear will join. Sits above the reading column; the gutter chevrons are vertically
   centered, so the corner (top-anchored) shares no band with them. */
.enscribe-shell-actions--floating {
  position: fixed; top: 0.6rem; right: 0.75rem; z-index: 120; margin-left: 0;
  background: var(--enscribe-bg); border: 1px solid var(--enscribe-border);
  border-radius: 10px; padding: 0.2rem 0.45rem; box-shadow: var(--enscribe-shadow);
}
/* The corner stands over the page, so the page begins below it: on a phone it covered the title (#718). */
body:has(> .enscribe-shell-actions-holder) { margin-top: max(var(--enscribe-space-12), 4.25rem); }
${SETTINGS_PANEL_CSS}`;

// The website chrome CSS. Modeled on the original docs-site site.css (now in notes/archive/old-docs-site/), retoken'd to --enscribe-*.
export const WEBSITE_NAV_CSS = `${SHELL_ACTIONS_CSS}
/* #246: a website mounts its FULL app shell (header + multi-column layout) inside the document
   <body>. default.css sizes <body> for a single reading column (a centred content-width column with
   side padding), which traps the whole site at article width — the content collapses to a sliver. The
   website resets the body it lives in. Scoped to a <body> that CONTAINS a mounted site, so it only
   fires for the website: book/article never inject this stylesheet, so their <body> is byte-identical. */
body:has(.enscribe-site) { max-width: none; margin: 0; padding: 0; }
/* Positioned, so that in a window narrower than 56.25em, where the bar does not fold (scripts do not run), it is the
   frame a group's list stands in (below); from 56.25em up it is sticky, which positions it too. */
.enscribe-site-header {
  position: relative; display: flex; align-items: center; gap: var(--enscribe-space-6); flex-wrap: wrap;
  padding: var(--enscribe-space-3) var(--enscribe-space-5);
  border-bottom: 1px solid var(--enscribe-border);
  z-index: 100; background: var(--enscribe-bg);
}
.enscribe-site-brand {
  display: inline-flex; align-items: center; gap: 0.5rem;
  font-size: 1.1rem; font-weight: 700; letter-spacing: -0.01em;
  color: var(--enscribe-text-primary); text-decoration: none;
}
.enscribe-site-brand-icon { height: 1.4rem; width: auto; display: block; }
.enscribe-site-nav { display: flex; align-items: center; gap: 1.1rem; flex-wrap: wrap; }
.enscribe-site-nav-link, .enscribe-site-dropdown-toggle {
  font-size: 0.9rem; color: var(--enscribe-text-muted);
  text-decoration: none; background: none; border: none; padding: 0; cursor: pointer; font: inherit;
}
.enscribe-site-nav-link:hover, .enscribe-site-dropdown-toggle:hover { color: var(--enscribe-text-primary); }
.enscribe-site-nav-link[aria-current="page"] { color: var(--enscribe-text-primary); font-weight: 600; }
/* The folded bar's menu button (#1065): drawn only where the bar folds, below. */
.enscribe-site-menu-toggle { display: none; }
/* The bar folds in a narrow window (master-document.md, "The bar folds in a narrow window"; #1065): one bar, shown two
   ways. Below 56.25em, on a page the bar's script has marked (data-enscribe-bar-folds; without the script the bar
   wraps as it always did), the bar is one row, the menu button, the site's name and the corner, and its own <nav> is
   a column under that row, across the bar, in the page's flow, drawn only while the button has opened it
   (data-menu-open). A group's list opens in place in that column, under its name, as in Quarto's folded bar. The
   site's name takes the room the button and the corner leave, its words wrapping, so the three keep one row with a
   long name and with the editor's controls in the corner. On screens only: a printed page shows the bar's items. */
@media screen and (not (min-width: 56.25em)) {
  :root[data-enscribe-bar-folds] .enscribe-site-header { column-gap: var(--enscribe-space-3); row-gap: 0; }
  :root[data-enscribe-bar-folds] .enscribe-site-menu-toggle {
    display: inline-flex; flex: none; align-items: center; justify-content: center; width: 2.25rem; height: 2.25rem;
    padding: 0; border: 1px solid var(--enscribe-border); border-radius: var(--enscribe-radius); background: none;
    color: var(--enscribe-text-primary); cursor: pointer;
  }
  :root[data-enscribe-bar-folds] .enscribe-site-menu-toggle svg { width: 1.25rem; height: 1.25rem; }
  :root[data-enscribe-bar-folds] .enscribe-site-brand { flex: 1 1 0; min-width: 0; }
  /* nowrap: a column that wraps is as wide as its widest item, and a long word in a group's list would widen it. */
  :root[data-enscribe-bar-folds] .enscribe-site-nav {
    order: 1; flex-basis: 100%; min-width: 0; flex-direction: column; flex-wrap: nowrap; align-items: stretch; gap: 0;
    padding: var(--enscribe-space-2) 0 0;
  }
  :root[data-enscribe-bar-folds] .enscribe-site-header:not([data-menu-open]) > .enscribe-site-nav { display: none; }
  :root[data-enscribe-bar-folds] .enscribe-site-nav > * { padding: 0.45rem 0; border-top: 1px solid var(--enscribe-border); }
  /* A group's name is a full row, as a page's link is, so a tap anywhere on the row opens it. */
  :root[data-enscribe-bar-folds] .enscribe-site-nav .enscribe-site-dropdown-toggle { display: block; }
  :root[data-enscribe-bar-folds] .enscribe-site-dropdown-panel {
    position: static; margin: 0.3rem 0 0; padding: 0 0 0 1rem; border: 0; border-radius: 0; box-shadow: none;
  }
  :root[data-enscribe-bar-folds] .enscribe-site-dropdown-panel::before { display: none; }
}
/* The dropdown (a <nav-group> in the top bar) — a native <details> disclosure; bindWebsiteDropdowns adds the hover
   and the closing (master-document.md, "A group's menu"). */
/* <summary> is the toggle: drop the default disclosure marker (both engines) and keep the nav-link look. */
.enscribe-site-dropdown-toggle { display: inline-block; list-style: none; cursor: pointer; }
.enscribe-site-dropdown-toggle::-webkit-details-marker { display: none; }
.enscribe-site-dropdown[open] > .enscribe-site-dropdown-toggle { color: var(--enscribe-text-primary); }
/* The panel: hidden by default, revealed when the <details> is open. Where it stands (master-document.md, "Where the
   list stands"): in a window narrower than 56.25em the bar folds, and the list opens in place in the menu's column (the
   folded block below, #1065); where it does not fold (scripts do not run) the bar's items wrap and a group may stand
   anywhere in it, so the list lies over the page just under the bar, across the bar's width within its padding (the
   bar's own --enscribe-space-5), its titles wrapping (#1058); from 56.25em up it hangs from the group's name (the wide
   block below). */
.enscribe-site-dropdown-panel {
  display: none;
  position: absolute; top: 100%; left: var(--enscribe-space-5); right: var(--enscribe-space-5);
  margin-top: 0.4rem; padding: 0.3rem 0;
  border: 1px solid var(--enscribe-border); border-radius: var(--enscribe-radius);
  background: var(--enscribe-bg); box-shadow: var(--enscribe-shadow-raised); z-index: 110;
}
.enscribe-site-dropdown[open] > .enscribe-site-dropdown-panel { display: block; }
/* From 56.25em up the list stands a little below the name, and this strip fills the gap, so a pointer moving down
   from the name into the list never leaves the menu on the way (master-document.md, "On hover"). In a narrower
   window a pointer does not open a list (bindWebsiteDropdowns), so there is no way down to fill; where the bar folds,
   the strip is not drawn (the folded block). The strip exists only while the list is open. */
.enscribe-site-dropdown-panel::before {
  content: ""; position: absolute; left: 0; right: 0; bottom: 100%; height: calc(0.4rem + 1px);
}
.enscribe-site-dropdown-item {
  display: block; padding: 0.35rem 0.9rem; font-size: 0.9rem;
  color: var(--enscribe-text-muted); text-decoration: none; overflow-wrap: break-word;
}
.enscribe-site-dropdown-item:hover { background: var(--enscribe-bg-subtle); color: var(--enscribe-text-primary); }
.enscribe-site-dropdown-item[aria-current="page"] { color: var(--enscribe-text-primary); font-weight: 600; }
/* The layout: nav bar + content. The PAGE owns its own layout (an article's config-toc, a book's
   3-col) from default.css + WEBSITE_SHELL_CSS — the SAME .content model the static website shell uses.
   The shell imposes no on-this-page rail and no content-column grid. An opted-in config-sidebar sits
   to the left of the content; without it the content is a plain full-width .content block. */
/* The site's content box is the page's room (page-columns.md, "When a page becomes one column"; #987): the page's
   switches ask its width, not the window's, so beside the sidebar a page has its three columns only where the room left
   to it holds them. Without a sidebar, and below 56.25em where the sidebar stands above the page, it is as wide as the
   window. Named by its place in the site's frame: the editor's pane that holds the page also carries \`content\`, for
   the site's other rules (live-edit-view.js, buildEditFrame), and is not a room (its frame draws no box in View). */
.enscribe-site > .content, .enscribe-site-withsidebar > .content { container: enscribe-room / inline-size; }
.enscribe-site-sidebar { padding: 1.5rem 1rem; }
.enscribe-site-sidebar ul { list-style: none; margin: 0; padding-left: 0.75rem; }
.enscribe-site-sidebar > ul { padding-left: 0; }
.enscribe-site-sidebar a, .enscribe-site-sidebar nav-label {
  display: block; padding: 0.2rem 0; font-size: 0.9rem;
  color: var(--enscribe-text-muted); text-decoration: none;
}
.enscribe-site-sidebar a:hover { color: var(--enscribe-link); }
.enscribe-site-sidebar a[aria-current="page"] { color: var(--enscribe-text-primary); font-weight: 600; }
.enscribe-site-sidebar nav-label { font-weight: 600; color: var(--enscribe-text-primary); }
.enscribe-site-footer {
  max-width: 84rem; margin: 2.5rem auto 0; padding: 1rem 1.75rem 2rem;
  border-top: 1px solid var(--enscribe-border);
  font-size: 0.85rem; color: var(--enscribe-text-muted);
}
/* The bar's height below 56.25em, before bindBarHeight writes it and where scripts do not run: there the bar scrolls
   away with the page and covers nothing, so 0. Said here and not as a fallback where it is read (#1106). */
:root:has(.enscribe-site) { --enscribe-site-nav-height: 0px; }
@media (min-width: 56.25em) {
  /* #782, #459: the top bar's height, said once (master-document.md, the site chrome). The bar stays at the top of
     the window while the page scrolls, so what stands below it asks how tall it is. In a wide window, where a
     page's lists may stand beside it too (from the page's own switch, page-columns.md), the page's root says so: bindBarHeight (below) measures the bar, whatever its
     name, menu and corner make of it, and writes its height here; the value below is a one-row bar's, for the time
     before that and where scripts do not run. The rails, the sidebar and the boxes of a book's lists stick below it,
     and the page, the element that scrolls, keeps that much clear at its top, so a heading opened by its address
     (a contents list, a # link, another page) stands below the bar. On the root and not on .enscribe-site: scroll
     padding counts only on the element that scrolls, and what reads the height inherits it from the root as from
     .enscribe-site. A standalone book has no .enscribe-site, and no bar to clear.
     The bar keeps its own layout. It stays in place only here, in the wide window: below 56.25em (900 px at the
     browser's default text size) it scrolls away with
     the page (ruled 2026-12-18), so nothing covers a heading opened by its address and nothing reads the height. */
  .enscribe-site-header { position: sticky; top: 0; }
  /* A group's list hangs from its name, as wide as its longest title and at least 12rem (master-document.md, "Where
     the list stands"). */
  .enscribe-site-dropdown { position: relative; }
  .enscribe-site-dropdown-panel { left: 0; right: auto; min-width: 12rem; }
  .enscribe-site-dropdown-item { white-space: nowrap; }
  :root:has(.enscribe-site) {
    --enscribe-site-nav-height: 3.75rem;
    scroll-padding-top: calc(var(--enscribe-site-nav-height) + var(--enscribe-space-4));
  }
  /* Sidebar opt-in (config sidebar): a left nav column + the content. The content column is
     UNCONSTRAINED (minmax(0,1fr)) so the page lays ITSELF out within it (no 46rem crush). Without a
     sidebar there is no wrapper at all — the content is the plain .content block (static parity). The frame is the
     whole window: the sidebar stands at its left edge, and the rest is the page's room (master-document.md; reply 80,
     which lifted an 84rem limit that held a book's text at 496 px in any wider window). */
  .enscribe-site-withsidebar {
    display: grid; column-gap: var(--enscribe-space-8); align-items: start;
    grid-template-columns: 14rem minmax(0, 1fr); grid-template-rows: auto 1fr;
  }
  /* The site's footer stands in the page's room, below the content (master-document.md, the footer's line): the
     content's column's second row, with its own margin above it, as on a site with no sidebar; the sidebar spans both
     rows, so it stays beside the page and the footer as the reader scrolls. The first row is the page's height and the
     second takes the rest, so beside a sidebar taller than the page the footer still follows the page, and the
     sidebar's length goes below it. The footer's marker, where its file could not be read, stands there too. */
  .enscribe-site-withsidebar > .enscribe-site-sidebar { grid-row: 1 / span 2; }
  .enscribe-site-withsidebar > :is(.enscribe-site-footer, .enscribe-footer-error) { grid-column: 2; }
  .enscribe-site-withsidebar > .enscribe-site-footer { width: 100%; }   /* its column's width, at most 84rem (its own rule) */
  .enscribe-site-sidebar {
    position: sticky; top: calc(var(--enscribe-site-nav-height) + 0.5rem);
    max-height: calc(100vh - var(--enscribe-site-nav-height) - 1rem); overflow: auto;
  }
}
`;

/** Inject the website chrome CSS once into the document head (idempotent via a fixed id). */
export function injectWebsiteNavStyles(doc) {
  const d = doc || (typeof document !== 'undefined' ? document : null);
  if (!d || d.getElementById('enscribe-website-nav-style')) return;
  const style = d.createElement('style');
  style.id = 'enscribe-website-nav-style';
  style.textContent = WEBSITE_NAV_CSS;
  d.head.appendChild(style);
}

// One top-bar item: a page → a link; a <nav-group> → a NATIVE <details> disclosure dropdown (the panel
// lists the group's child pages — the first cut is shallow, one level). <details>/<summary> OPEN on summary
// click with no script (the CSS reveals the panel on `[open]`), so opening works identically on a static
// page and in the live shell; the dropdown's small script (bindWebsiteDropdowns below: the hover, the outside
// click and Escape) ships to both. data-less; the active mover keys on href.
function topItemHtml(entry) {
  if (entry.kind === 'group') {
    const items = (entry.children || [])
      .filter((c) => c.kind === 'page')
      .map((c) => `<a class="enscribe-site-dropdown-item" href="?page=${esc(c.slug)}">${esc(c.title)}</a>`)
      .join('');
    return (
      `<details class="enscribe-site-dropdown">` +
      `<summary class="enscribe-site-dropdown-toggle">${esc(entry.title)}</summary>` +
      `<div class="enscribe-site-dropdown-panel">${items}</div></details>`
    );
  }
  return `<a class="enscribe-site-nav-link" href="?page=${esc(entry.slug)}">${esc(entry.title)}</a>`;
}

/** The sticky top bar: brand (`<meta>` title + optional icon, linking to the home page, homePage) + the nav
 *  built from the tree's TOP LEVEL (groups → dropdowns) + the shell-actions corner (#392 — '' when
 *  the caller has no actions; `margin-left:auto` right-aligns it, the top-right corner). The brand is
 *  the site's `<meta>` made visible, so it carries the `<meta>`'s classes (`classes`): `.logo` there
 *  marks the icon as a one-colour mark, as on a picture of a page (render-quality RQ-FRM-S8, #829). */
export function buildWebsiteTopBar({ title, icon, homeSlug, classes = [] }, entries, actions = '') {
  const iconHtml = icon ? `<img class="enscribe-site-brand-icon" src="${esc(icon)}" alt="" />` : '';
  const brandClass = ['enscribe-site-brand', ...classes].map(esc).join(' ');
  // A site with no title and no icon shows no name, and its bar holds no empty link (website.md): the name's place stays,
  // empty, so a folded bar keeps its corner at the right.
  const brand = title || icon
    ? `<a class="${brandClass}" href="?page=${esc(homeSlug || '')}">${iconHtml}${esc(title || '')}</a>`
    : `<span class="${brandClass}"></span>`;
  const nav = (entries || []).map(topItemHtml).join('');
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

// Map the nav tree → buildList's {id, clean, children} shape: a page carries its slug as `id`
// (→ an `<a href="?page=slug">`); a group has NO id (→ a non-link `<span>` label, the S2b affordance).
function navToListEntries(entries) {
  return (entries || []).map((e) =>
    e.kind === 'group'
      ? { id: null, clean: e.title, children: navToListEntries(e.children) }
      : { id: e.slug, clean: e.title, children: navToListEntries(e.children) },
  );
}

/** The left sidebar: the FULL nav tree via the #226 buildList (a page → a `?page=` link; a group →
 *  a non-link label with its children nested beneath). */
export function buildWebsiteSidebar(entries) {
  const list = buildList(navToListEntries(entries), (e) => [{ type: 'text', value: e.clean }], (e) => `?page=${e.id}`);
  return `<nav class="enscribe-site-sidebar" aria-label="Site navigation">${toHtml(list)}</nav>`;
}

/** The frame of a website's page, on both shells (master-document.md; #1052): the top nav bar + the page content +
 *  the site-wide footer (site-footer.js). The shell's job is the NAV BAR; the PAGE owns its own layout (an article's
 *  `<config toc>` rail, a book's 3-col chapter-rail/reading-column/on-this-page) from default.css + WEBSITE_SHELL_CSS.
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
  // Only where the list hangs from its name: in a window 56.25em wide and up, the width WEBSITE_NAV_CSS asks. In a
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
// (WEBSITE_NAV_CSS states a one-row bar's height there for the time before this runs, and where scripts do not).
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
