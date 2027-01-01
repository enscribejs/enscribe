// src/browser.js — browser entry façade.
//
// The library's browser-facing API: turn enscribe source into HTML with one
// call, using browser-safe defaults so nothing tries to read the filesystem.
// This is the tsup entry point (see tsup.config.js); the package.json "browser"
// field swaps hover-preview assets to their build-inlined variant transparently
// inside index.js, so this file stays a thin wrapper over buildEnscribePipeline.
//
// Defaults rationale (Phase 14 Slice 1, "external-by-default" per the ratified
// embedResources design):
//   embedResources: false  → fonts + KaTeX CSS link to CDNs rather than inlining
//                            base64 (avoids fs reads; smaller HTML).
//   hoverPreviewMode: 'link' → third-party Tippy/Popper load from CDN; enscribe's
//                            own hover CSS/JS come from the build-inlined bundle.
//   dslMode: 'live-link'   → mermaid/abc render client-side from CDN scripts
//                            instead of being statically rendered via jsdom.
// A caller can override any of these (e.g. render(src, { embedResources: true })
// for self-contained output), and the finer-grained per-resource options
// (katexCss / documentFontsCss / per-DSL *Mode) still take precedence.

import {
  buildEnscribePipeline,
  assembleRecordingReads,
  isIncludeEntry,
  hasMasterSrcEntries,
  buildLiveBook,
  renderLiveChapterView,
  renderLiveCoverView,
  coverHref,
  buildEditFrame,
  SAVE_STATUS,
  createIncrementalRebuilder,
  resolveRoute,
  composeSiteRegistry,
  seedOf,
  resolveAssemblyStrict,
  siteLinks,
  addressWriter,
  settlePageNames,
  pageFileStem,
  notNumbered,
  NOT_NUMBERED,
  sayOnSite,
  pageNotRead,
  pageFailed,
  PAGE_NOT_READ,
  pageTabName,
  siteTab,
  NOT_FOUND_TAB,
  tabTitle,
  renderNotFoundView,
  pageErrorViewHtml,
  notFoundViewHtml,
  flattenNavPages,
  menuPages,
  buildReadingPipeline,
  readSourceConstructs,
  detectStrictMode,
} from './index.js';
import { readFailureReason } from '../core/read-failure.js';
import { routeMessagesToConsole, formatDiagnostic } from './lib/diagnostics-format.js';
// The names a book's pages take are given when its live view is built, after the load's messages are printed: the names
// a long title gave (#1054) are said then, once.
const isCutName = (m) => m.source === 'page-name' && m.ruleId === 'cut';
const sayCutNamesOnce = (file) => routeMessagesToConsole({ messages: (file?.messages ?? []).filter(isCutName) });
import { serializeSavedFile, writeSavedFile, suggestedFileName } from '../master-document/save-single-file.js';
import { COVER_STEM, editedText, renderLiveNotFoundView } from '../master-document/live-book.js';
import { buildWebsiteDslHead } from '../master-document/website-shell.js';
import { bookPageTab } from '../master-document/publish-pages.js';
import { fileOfChapter } from '../master-document/book-scaffold.js';
import { TWO_COLUMNS } from '../master-document/live-edit-view.js';
import { readFetching, readPreloadedChild, readPage } from '../master-document/read-page.js';   // the one loop (website.md, "One reading of a page")
import { VFile } from 'vfile';
// The library of HTML documents (ehtml-spelling.md, "Where Enscribe's added parts go"): `enscribe.defineElements()`.
export { defineElements } from '../elements/library.js';
import { makeFooter, siteFooterSource, footerFolderOf, FOOTER_NOT_SHOWN } from '../master-document/site-footer.js';   // a website's footer (#1052)
import { ENSCRIBE_LOADED_SOURCES, ENSCRIBE_FILES_READ, ENSCRIBE_NAV_MODEL, ENSCRIBE_SITE_MENU, ENSCRIBE_CONFIG, ENSCRIBE_SITE_SETTINGS, ENSCRIBE_PAGE_PLACE, ENSCRIBE_PAGE_DIAGRAMS, ENSCRIBE_TITLE } from '../core/file-data-keys.js';
import { pageAddressOf, fromTheTop, dirOf, pathFromTheTop, addressOfPath } from '../core/paths.js';
import { notTheFile, isWebAddress } from '../core/web-address.js';
import { readSettingBool, readThemeVariant, settingAt } from './lib/config-helpers.js';
import { runStrictMode } from './lib/strict-mode.js';
import { classifyDocType } from './lib/classify-doc-type.js';
import { isPlainClick } from './assets/plain-click.js';
import { injectBookNavStyles, bindBackToTop } from './assets/book-nav-asset.js';
import { pagePart } from './assets/page-parts.js';
import {
  injectWebsiteNavStyles, buildWebsiteTopBar, buildWebsiteSidebar, composeWebsiteShell,
  setActivePage, bindWebsiteDropdowns, bindBarHeight, buildShellActions, shellActionsCss,
} from './assets/website-nav-asset.js';
import { bindSettingsPanel, buildDocumentTier, gearControlSpecs, readerVariant } from './assets/settings-panel.js';
import { readersState, readersChange, sayStatus } from './assets/page-editor-asset.js';
import { documentTokensCss } from './lib/document-tokens.js';
import { editConfigKwarg } from './lib/config-source-edit.js';
import { isEnscribeTag } from '../core/tag.js';

// ── The one control: View, Edit, Side by side (#718; delivery-modes.md §"One control: …") ─────────────────
// The control offers Side by side only where two columns fit (TWO_COLUMNS), and the stylesheet draws whatever mode
// the frame carries.
// The state is the reader's, and one for the whole site: assets/page-editor-asset.js `readersState` keeps it (#765).
// A view of the work, never written into the document.

/**
 * The control of one mount. Each page it shows has an editor or has none (`show`); the control decides the mode,
 * fetches the editor at the first press that needs it, and draws: the buttons, the frame, the address.
 * Nothing is ever loaded again, so no press can lose a change.
 *
 * @param {object} o
 * @param {Element|null} o.corner - the chrome corner that holds the buttons, Save and the status
 * @param {() => (object|Promise<object>)} o.editorFactory - builds the editor adapter; called once, on demand
 * @param {string} [o.up] - the way from the page up to the site's folder, whose state this is (readersState)
 * @param {'view'|'edit'|'side'} o.mode - the state the page opens in
 * @param {object|null} [o.editor] - an adapter already built
 */
function createModeControl({ corner, editorFactory, up, mode, editor = null }) {
  const readers = readersState(up);
  const group = corner?.querySelector('.enscribe-modes') ?? null;
  const wide = typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(TWO_COLUMNS) : null;
  let page = {};
  let open = null;      // the shown page's editor, once it stands in its frame (editInPlace)
  let loading = null;   // the editor on its way: one load, however many presses wait for it
  let place = null;     // where the reader last saw the page

  // Side by side where the screen allows it, else Edit.
  const inForce = () => (mode === 'side' && !wide?.matches ? 'edit' : mode);
  const shown = () => (open ? inForce() : 'view');
  // Where the reader's change is, and what else there is to say.
  const say = (more) => sayStatus(corner, page.changes?.words() ?? SAVE_STATUS.nothing, more);

  // Make a `change`, and draw the mode that is then in force. The page stays where the reader sees it.
  const draw = (change = () => {}) => {
    const was = shown();
    if (was !== 'edit') { open?.settle(); place = placeIn(page.region); }
    change();
    const now = shown();
    open?.frame.setAttribute('data-enscribe-mode', now);
    if (group) {
      const focused = document.activeElement;
      group.hidden = !page.begin;
      for (const b of group.querySelectorAll('[data-enscribe-mode]')) {
        const is = b.getAttribute('data-enscribe-mode');
        b.hidden = is === 'side' && !wide?.matches;
        b.setAttribute('aria-pressed', String(is === inForce()));
      }
      if (focused?.hidden && group.contains(focused)) group.querySelector('[data-enscribe-mode="edit"]').focus();
    }
    if (now !== 'edit') {
      open?.settle();
      if (now !== was) returnTo(place);
    }
    // An editor laid out while hidden, or in another width, measures itself again on a resize.
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') window.dispatchEvent(new window.Event('resize'));
  };

  const sayInAddress = () => {
    try {
      const u = new URL(location.href);
      if (mode === 'view') u.searchParams.delete('edit'); else u.searchParams.set('edit', '');
      if (u.href !== location.href) history.replaceState(history.state, '', u.href);
    } catch { /* a browser that does not let this page change its address: the buttons work without it */ }
  };

  // Put the editor into the page shown now, if its mode needs one and none stands there yet.
  const begin = async () => {
    const asked = page;
    const wanted = () => page === asked && (mode !== 'view' || page.undrawn) && !open && !!page.begin;
    if (!wanted()) return;
    if (!editor) {
      loading ??= (async () => editorFactory())();
      say(SAVE_STATUS.opening);
      try {
        editor = await loading;
      } catch (err) {
        loading = null;   // the next press tries again
        if (!wanted()) return;
        // eslint-disable-next-line no-console
        console.error('enscribe: the editor could not be loaded:', err);
        mode = 'view';
        sayInAddress();
        say(SAVE_STATUS.notLoaded);
        draw();
        return;
      }
      if (!wanted()) {   // the reader went on while it loaded, or another press has put it there
        if (page === asked && !open) say();
        return;
      }
    }
    draw(() => { open = page.begin(editor); });
  };

  const choose = (next) => {
    draw(() => { mode = next; });
    sayInAddress();
    return begin();
  };

  corner?.addEventListener('click', (e) => {
    const b = e.target?.closest?.('button[data-enscribe-mode]');
    if (!b) return;
    readers.pick(b.getAttribute('data-enscribe-mode'));
    choose(b.getAttribute('data-enscribe-mode'));
  });
  wide?.addEventListener?.('change', () => draw());
  // Back and forward bring an address from before, which may say another state than the page is in; or a page the browser
  // has kept as it stood, when the reader has gone into another state meanwhile.
  if (typeof window !== 'undefined') {
    window.addEventListener?.('popstate', sayInAddress);
    window.addEventListener?.('pageshow', (e) => { const now = readers.kept(); if (e.persisted && now && now !== mode) choose(now); });
  }
  // Paper shows the page in every state (enscribe-shell.css), so it must be drawn by then.
  if (typeof window !== 'undefined') window.addEventListener?.('beforeprint', () => open?.settle());

  return {
    corner, say,
    /** Bring the element with this id into sight, or with no id the page's top: now, or when the page comes into
     *  sight. */
    goTo(id) {
      if (shown() !== 'edit') { goToId(id); return; }
      place = id ? { id } : { height: 0 };
      if (!id) goToId();   // the source of another page or chapter scrolls with the window: it starts at its top too
    },
    /** Keep the place an address names, with no id the page's top, for a page out of sight (the editor shows), where the
     *  browser cannot take the reader: it goes there when the page comes into sight. A page in sight is left where it
     *  is: on an address whose page stays, the browser has put the reader there already (#963). */
    note(id) {
      if (shown() === 'edit') place = id ? { id } : { height: 0 };
    },
    /**
     * The page shown from now on, in the place of the last one: what that one put into the chrome is taken back.
     * `region`: the element that holds the page. `begin(editor)` puts the editor into it (editInPlace). A page that
     * cannot be edited has neither, and no buttons. `changes`: the reader's, as `pageChanges` has them; a page that
     * shows one says so from here on. `undrawn`: it has one it does not show yet, so it needs its editor in every mode.
     * Resolves once the page is in its mode.
     */
    show(next) {
      open?.teardown();
      open = null;
      page = next;
      mode = readers.kept() ?? mode;   // also after a page whose editor could not be had
      sayInAddress();
      say();
      draw();
      return begin();
    },
  };
}

/** The `#…` of the page's address, as the ids of the page are written: a browser hands over `#sec:μέθοδοι` escaped. */
function placeInAddress() {
  const hash = (typeof location !== 'undefined' && location.hash) || '';
  try { return decodeURIComponent(hash); } catch { return hash; /* a stray % stays as written */ }
}

/**
 * Bring the element with this id into sight; with no id, the top of the page. Where a live router stands the reader
 * when it shows another page or chapter (notes/specs/website.md, "The routing invariant", point 3; #774).
 */
function goToId(id) {
  if (!id) {
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') window.scrollTo(0, 0);
    return;
  }
  const el = typeof document !== 'undefined' ? document.getElementById(id) : null;
  if (typeof el?.scrollIntoView === 'function') el.scrollIntoView();
}

/**
 * Bring the place the address names into sight, or the page's top where it names nothing on the page: what a live page
 * does once it stands, since the browser looked for the place before it did (website.md, "The routing invariant", point
 * 3; delivery-modes.md, "A live page opens at the place its address names"; #734). With the control of a page that can
 * be edited, the control's way: it keeps the place until the page comes into sight.
 *
 * @param {{ goTo: (id: string|null) => void }|null} [control]
 */
function goToAddress(control = null) {
  (control?.goTo ?? goToId)(placeNamed());   // the place the address names, or the page's top
}

/** The place the address names on the page shown, or null for the page's top (a `#` that names nothing there). */
function placeNamed() {
  const anchor = placeInAddress().replace(/^#/, '');
  return anchor && typeof document !== 'undefined' && document.getElementById(anchor) ? anchor : null;
}

/**
 * Where a router goes on an address (website.md, "The routing invariant", point 3; #774, #963): to the place the address
 * names, or the page's top, when it shows another page or chapter, or for a link it followed (bindRouteNav), as a built
 * page opens; else, on an address whose page and chapter stay (Back, Forward, a plain `#` link), it leaves the place to
 * the browser, which keeps each entry's place and scrolls to a section a link names, and only notes the place for a
 * page out of sight (control.note). One rule for the live website's pages and the live book's chapters.
 * @param {object|null} control
 * @param {boolean} moves - another page or chapter is shown, or a link was followed
 */
function goOnAddress(control, moves) {
  if (moves) goToAddress(control);
  else control?.note?.(placeNamed());
}

/**
 * Where the reader is in the page `region` holds: the block at the top of the window, and how far down the window
 * it begins. After a change of layout the same block stands at another height of the page; after a change of the
 * text it may be gone, and the height is all there is.
 */
function placeIn(region) {
  const scroller = typeof document !== 'undefined' ? document.scrollingElement : null;
  if (!scroller || !region) return null;
  const block = [...region.querySelectorAll('p, h1, h2, h3, h4, h5, h6, li, pre, table, img')].find((el) => {
    const box = el.getBoundingClientRect();
    return box.height > 0 && box.bottom > 0 && !el.closest('nav, [data-edit-pane="source"]');
  });
  return { height: scroller.scrollTop, block, top: block?.getBoundingClientRect().top };
}

function returnTo(place) {
  if (place?.id) { goToId(place.id); return; }
  const scroller = typeof document !== 'undefined' ? document.scrollingElement : null;
  if (!scroller || !place) return;
  if (place.height > 0 && place.block?.isConnected) scroller.scrollTop += place.block.getBoundingClientRect().top - place.top;
  else scroller.scrollTop = place.height;
}

/** The control of a standalone article or book, in the floating corner; null for a page with no editor. */
function standaloneControl({ editor = null, editorFactory, edit = !!editor }) {
  if (!editor && typeof editorFactory !== 'function') return null;
  injectFloatingShellActions({ modes: true });
  return createModeControl({ corner: document.getElementById('enscribe-shell-actions-floating'), editorFactory, mode: readersState().atLoad(edit), editor });
}

// #430: read the master's own settings for the live variant stamp below. config-discovery gathers them
// during the transform (it needs the NORMALIZED tree — a raw parse has not yet turned `<config …>` into a
// node with kwargs), so this runs the pipeline transform on a throwaway file, whose settings the one reader
// then answers from (settingAt). One extra transform at mount (not per-render) — tolerant: any failure
// yields null (OS stays in charge). `data`: what the run is given before it (a page of a website: its website's
// settings, which the one reader asks after the page's own).
function readMasterRun(proc, source, data = {}) {
  try {
    const file = new VFile({ data: { ...data } });   // a run file of its own (delivery-modes.md, "Live surfaces"; #973)
    const tree = proc.parse(source);
    proc.data('enscribeRecoverText')(tree, source);   // recovered with its own text as it is read
    proc.runSync(tree, file);
    return file;
  } catch { return null; }
}

// Stamp (or clear) the root `data-theme-variant` — the ROOT attribute the baked dark CSS keys on
// (`:root[data-theme-variant]`, default.css). 'light'/'dark' pin the variant; anything else (auto/absent)
// removes the attribute so `prefers-color-scheme` governs. Set-OR-remove (not set-only) so it can also
// RESET the root to a new default — used when a website edit session leaves one page's pin for the next.
function stampRootVariant(v) {
  if (typeof document === 'undefined') return;
  if (v === 'light' || v === 'dark') document.documentElement.setAttribute('data-theme-variant', v);
  else document.documentElement.removeAttribute('data-theme-variant');
}

// The same while a page is edited, once the panel has applied the reader's own choice: that choice stays on top.
const showVariant = (documentDefault) => stampRootVariant(readerVariant() ?? documentDefault);

// Honor the document-tier `<config theme-variant>` default on the LIVE path (the variant-drop fix, #430):
// stamp it on documentElement at mount BEFORE the corner's bindSettingsPanel reads it as the document
// default. The static document shell stamps this server-side; the live shell renders a fragment into the
// mount root, which cannot set the ROOT attribute the baked dark CSS keys on. 'light'/'dark' pin the
// variant; 'auto'/absent leave prefers-color-scheme in charge (and preserve any prior reader override).
// #443: the LIVE website now ALSO stamps the MASTER's config variant at mount (mountLiveWebsite) — the
// site-wide read-mode default, matching the STATIC website (static-website.js) so live≡static per
// render-parity.md. (This closes the residual gap #431 left and #443 tracked.) The reader-tier switch is
// the visitor's local override on top, either way.
function applyDocumentThemeVariant(file) {
  if (typeof document === 'undefined' || !file) return;
  stampRootVariant(readThemeVariant(file));
}

/**
 * A page of a website shows its look in the head (documentTokensCss; page-columns.md, "Where it is built"), from the run
 * that drew it: the page's own theme and width, else its website's. Each draw calls it, so a theme the author changes in
 * the editor shows at once.
 */
const showRunLook = (run) => showTokens(documentTokensCss(run));

/** The head's one `#enscribe-doc-theme` style, holding `css` (a look's tokens: documentTokensCss), or none when it is ''. */
function showTokens(css) {
  if (typeof document === 'undefined') return;
  const existing = document.getElementById('enscribe-doc-theme');
  if (!css) { if (existing) existing.remove(); return; }
  const style = existing ?? document.createElement('style');
  style.id = 'enscribe-doc-theme';
  style.textContent = css;
  if (!existing) document.head.appendChild(style);
}

// The floating corner for STANDALONE live shells (article/book — no top bar): fixed top-right, the
// same corner the website has in its bar. Injected OUTSIDE the mount root (the routers innerHTML-swap the
// root's content), CSS style-injected idempotently (standalone shells never load the website chrome CSS).
// No repository mark: a standalone shell's document is the page (repo linkage is the website chrome's
// `<config repo>` concern). `modes`: the page can be edited (#718).
function injectFloatingShellActions({ modes = false } = {}) {
  // No document → nothing to inject; no location → no address for the control to speak in (a jsdom
  // harness without a URL, or a non-browser host) — the corner is chrome for a real navigable page.
  if (typeof document === 'undefined' || typeof location === 'undefined') return;
  if (document.getElementById('enscribe-shell-actions-floating')) return;
  if (!document.getElementById('enscribe-shell-actions-style')) {
    const s = document.createElement('style');
    s.id = 'enscribe-shell-actions-style';
    s.textContent = shellActionsCss();
    document.head.appendChild(s);
  }
  const holder = document.createElement('div');
  holder.id = 'enscribe-shell-actions-floating';
  holder.className = 'enscribe-shell-actions-holder';
  holder.innerHTML = buildShellActions({ modes, floating: true, settings: true });
  document.body.appendChild(holder);
  bindSettingsPanel();   // reader tier + the panel's Escape/outside-click dismissal
}

/**
 * The document tier of the gear, for the article in the editor (#430, #434, #445): its settings, as the source's
 * `<config>` has them, and a change of one rewrites the `<config>` in the source (editConfigKwarg: span-bounded,
 * idempotent) and pushes it to the editor, so the SOURCE PANE shows the edit and the page follows through the same
 * onChange a keystroke uses. Only an article has it: a book's editor holds its chapters' files, not the main file
 * where its `<config>` is.
 *
 * The tier is built when the gear is opened, so it shows what the source says then, and a page whose gear nobody
 * opens is not read for it.
 *
 * @param {object} o
 * @param {() => string} o.getSource
 * @param {(source: string) => void} o.setSource
 * @param {boolean} [o.onWebsite] - the article is a page of a website: a setting of the whole website (`sitewide`, light
 *   or dark among them) has no control here, since the page's is not used (settings.md, "While editing")
 * @returns {() => void} takes the tier out again
 */
function wireDocumentTier({ proc, getSource, setSource, onWebsite = false }) {
  const gear = typeof document !== 'undefined' ? document.querySelector('details.enscribe-shell-settings') : null;
  const panel = gear?.querySelector('.enscribe-settings-panel');
  if (!panel) return () => {};
  const takeOut = () => panel.querySelector('.enscribe-settings-tier--doc')?.remove();
  const onToggle = () => {
    if (!gear.open) return;
    takeOut();
    panel.insertAdjacentHTML('beforeend', buildDocumentTier({ onWebsite }));
    fillDocumentTier(panel, { proc, getSource, setSource, onWebsite });
  };
  gear.addEventListener('toggle', onToggle);
  onToggle();
  return () => { gear.removeEventListener('toggle', onToggle); takeOut(); };
}

function fillDocumentTier(panel, { proc, getSource, setSource, onWebsite }) {
  const run = readMasterRun(proc, getSource());
  // #445: one generic wire per gear control, from the SAME spec list the markup generated from. Read-back
  // reflects the source truthfully: a flag, written with its sign or `=`, is in the map as the gate gave it, true or false,
  // and the select shows its word,
  // a retired word (#836: a numbering key's `labeled`) is no setting and shows as Default, since config
  // discovery leaves it out of the map, and a pinned value OUTSIDE the offered set (e.g. toc-depth=9) gets a one-off option rather than the
  // select silently showing "Default" over a real pin — see-what-you-set holds in both directions. Writes:
  // the '' Default sentinel removes the kwarg; any other pick writes the value (editConfigKwarg,
  // into the <config> whose setting stands, the first; Default takes it out of every one). theme-variant keeps its #443
  // extra: the root re-stamp the preview needs.
  for (const spec of gearControlSpecs({ onWebsite })) {
    const sel = panel.querySelector(`select[data-doc="${spec.key}"]`);
    if (!sel) continue;
    const setting = settingAt(run, spec.key);
    const has = setting !== undefined;
    const raw = has ? String(setting) : null;
    let value;
    if (!has) value = spec.gear.noUnset ? (sel.options[0]?.value ?? '') : '';
    else if (spec.type === 'boolean') value = setting === true ? 'true' : 'false';
    else value = raw;
    if (value !== '' && !Array.prototype.some.call(sel.options, (o) => o.value === value)) {
      const extra = document.createElement('option');
      extra.value = value;
      extra.textContent = value;
      sel.appendChild(extra);
    }
    sel.value = value;
    if (spec.key === 'theme-variant') {
      sel.addEventListener('change', () => {
        const v = sel.value;
        setSource(editConfigKwarg(proc, getSource(), 'theme-variant', v));
        // Reflect the new document default immediately (the reader switch still overrides). Only a document that is no
        // page of a website has this control, so 'auto' leaves it to the reader's computer.
        showVariant(v === 'light' || v === 'dark' ? v : null);
      });
    } else {
      sel.addEventListener('change', () => {
        setSource(editConfigKwarg(proc, getSource(), spec.key, sel.value === '' ? null : sel.value));
      });
    }
  }
}

const BROWSER_DEFAULTS = {
  embedResources: false,
  hoverPreviewMode: 'link',
  dslMode: 'live-link',
};

// How long the editor waits after the last key before it draws the page again, in milliseconds (`editDebounceMs` sets
// another): a quarter of a second, long enough that typing a word does not redraw the page at each key, and short enough
// that the page follows the words.
const EDIT_DEBOUNCE_MS = 250;

// #48: memoize the built pipeline. The pipeline build depends only on the
// resolved options (the plugin set is fixed; options configure the interpreter),
// NOT on the source — which arrives later, per call, via processSync. So one
// processor can be reused across every render() that shares options. The
// playground re-renders on each debounced keystroke with stable options, so this
// turns N pipeline builds into 1. A unified processor is reusable across
// processSync calls — per-render state lives on the VFile, never the processor —
// and this was verified output-identical to a fresh build per call. The cache is
// keyed on the resolved options, so changing any option uses (and caches) a
// distinct pipeline; a stale pipeline is never served. Unbounded by design: the
// key space is the set of distinct option combinations a session uses, which is
// tiny (the playground uses one).
const _pipelineCache = new Map();

/**
 * Stable string key for a resolved-options object: entries sorted by name, then
 * JSON-encoded. The documented option values are primitives (booleans / strings
 * / null), so this is a faithful, collision-free key.
 */
function pipelineKey(resolvedOptions) {
  const entries = Object.entries(resolvedOptions).sort(([a], [b]) =>
    a < b ? -1 : a > b ? 1 : 0,
  );
  // The run's settings may be a Map (`settings`), which JSON would write as {}: its entries are its key.
  return JSON.stringify(entries, (key, value) => (value instanceof Map ? [...value] : value));
}

/**
 * The memoized render pipeline for these options, built (and cached) on first
 * use and reused thereafter. render() and renderInto() go through it. Exported
 * for tests (a reuse / instance-identity check); not part of the documented
 * public surface.
 *
 * @param {object} [options] - pipeline options; override BROWSER_DEFAULTS as needed.
 * @returns {import('unified').Processor}
 */
export function getPipeline(options = {}) {
  const resolved = { ...BROWSER_DEFAULTS, ...options };
  const key = pipelineKey(resolved);
  let processor = _pipelineCache.get(key);
  if (!processor) {
    processor = buildEnscribePipeline(resolved);
    _pipelineCache.set(key, processor);
  }
  return processor;
}

/**
 * Render enscribe source to an HTML string.
 *
 * @param {string} source - enscribe/markdown source text.
 * @param {object} [options] - pipeline options; override BROWSER_DEFAULTS as needed.
 * @returns {string} Serialized HTML.
 */
export function render(source, options = {}) {
  // #402: a live render's diagnostics channel is the console — route the run's
  // messages when it completes (the browser half of the CLI's reporting seam).
  // The document goes into another program's page: a book there is one scroll (book-navigation.md, "A book in another
  // page"). So do renderAsync's and renderMasterAsync's, and the functions that write into an element.
  return String(routeMessagesToConsole(getPipeline({ ...options, intoAnotherPage: true }).processSync(source)));
}

/**
 * Fetch a file a document names: the second of the four places a name meets a folder or a page (#625;
 * master-document.md §Path resolution, "A name from `/`"). A relative name is fetched against `baseUrl`, the folder it
 * is read in; a name from `/` from the page's own folder, the top of the live folder (the document's base), never from
 * the top of the server the folder is published on. Throws (→ a visible error) on a non-OK response or a
 * network/CORS failure — a runtime fact for cross-origin URLs, surfaced, not gated. Every read asks the server whether
 * the file changed (`cache: 'no-cache'`: the browser keeps its copy, and an unchanged file costs a 304 with no body),
 * so an ordinary reload shows a file edited since the page was loaded (delivery-modes.md §Mode: Live).
 */
async function fetchSourceText(src, baseUrl) {
  const top = (typeof document !== 'undefined' && document.baseURI) || undefined;
  const url = fromTheTop(src) && top ? new URL(src.slice(1), top).href : baseUrl ? new URL(src, baseUrl).href : src;
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}${res.statusText ? ' ' + res.statusText : ''}`), { status: res.status });
  // What a web address answered must be the file (#1050; core/web-address.js, the command line's fetch asks the same).
  const text = await res.text();
  const wrong = notTheFile(src, res.headers.get('content-type'), text);
  if (wrong) throw new Error(wrong);
  return text;
}

/** The default reader of a live page: fetch, relative to the document's base URL. */
function fetchReader() {
  const baseUrl = (typeof document !== 'undefined' && document.baseURI) || undefined;
  return (src) => fetchSourceText(src, baseUrl);
}

/**
 * Render enscribe source to HTML, reading the files its data names — a library, a table's data
 * (#133, #195, #626; delivery-modes.md §"What travels with a document"). The async counterpart of
 * render(): it runs the global pass, fetches each file the run's record says it asked for and did not
 * have (relative names against `document.baseURI`; cross-origin URLs are CORS-limited and surface a
 * visible error), and runs again until nothing is missing; then it compiles. A file that fails to load
 * renders a visible error block; the document still renders (always-renders). A document that names no
 * file runs once, as render() does.
 *
 * @param {string} source - enscribe/markdown source text.
 * @param {object} [options] - pipeline options (see render()); `loadSource` reads a named file
 *   (default: fetch) — the source-provider seam a one-file page fills with its carried files.
 * @returns {Promise<string>} Serialized HTML.
 */
export async function renderAsync(source, options = {}) {
  return (await readDocument(source, { ...options, intoAnotherPage: true })).html;
}

/** renderAsync, and the files it read (the library's public render; the live mounts read through readPage). */
async function readDocument(source, options) {
  const { loadSource, data = {}, ...pipelineOptions } = options;
  const proc = getPipeline(pipelineOptions);
  const load = loadSource ?? fetchReader();
  const loaded = {};
  let parsed = null;   // parsed once; each pass runs on a copy (the global pass changes its tree in place)
  return readFetching({
    loaded, load,
    read: (reader) => {
      const file = new VFile({ value: source, data: { ...data, [ENSCRIBE_LOADED_SOURCES]: loaded } });
      if (!parsed) parsed = proc.parse(file);
      const numbered = proc.runSync(structuredClone(parsed), file);
      reader.ran(file);
      return { file, numbered };
    },
    done: ({ file, numbered }) => {
      file.value = String(proc.stringify(numbered, file));
      return { html: String(routeMessagesToConsole(file)), loaded, load };
    },
  });
}

/**
 * renderAsync + write into a DOM element (the async counterpart of renderInto).
 * Like renderInto, the result is assigned via innerHTML, so call executeAssets
 * after this to activate any injected interactive scripts.
 *
 * @param {string|Element} target - a CSS selector or an Element to fill.
 * @param {string} source - enscribe/markdown source text.
 * @param {object} [options] - pipeline options (see render()).
 * @returns {Promise<Element>} The element that was written into.
 */
export async function renderIntoAsync(target, source, options = {}) {
  const el = typeof target === 'string' ? document.querySelector(target) : target;
  if (!el) {
    throw new Error(`renderIntoAsync: target not found: ${String(target)}`);
  }
  el.innerHTML = await renderAsync(source, options);
  return el;
}

// #194/#426: the master-src gate (hasMasterSrcEntries, shared with the assembler) —
// true only if the PARSED tree carries a `<section src>` / `<chapter src>` / … / `<include src>`
// entry, so renderMasterAsync can short-circuit a non-master source to the ordinary
// (library-aware) async render. The gate is STRUCTURAL: a src-form inside a code fence is
// a text node, never an entry, so a page documenting the syntax never trips assembly.


// The browser's reader is the engine's one loop (readFetching, master-document/read-page.js; master-document.md, "The
// files assembly reads").

/**
 * Fetch every file a master's assembly reads, and assemble it (#633; master-document.md §"The files
 * assembly reads"). A document of one file is read as it is, not assembled (#783). The loader is the discovery: assemble with the files fetched so far; a file
 * assembly asks for that is not there yet is recorded as missing; fetch the missing files and
 * assemble again, until nothing is missing — one pass per level of depth. Only the last pass's
 * warnings are said. Nothing parses a file only to find the files it names, and nothing reads a
 * library or a table's data as a document. Then the files the document's data names — a library, a
 * table's data, in any of its files (#626; delivery-modes.md §"What travels with a document"): the
 * global pass runs, the files its record says it missed are fetched, and it runs again, until nothing
 * is missing. The browser counterpart of the CLI's read-then-assemble — `fetch` vs the disk is just
 * the injected reader (#194/#201).
 *
 * Shared by renderMasterAsync (whole-book stringify), mountLiveBook (per-chapter live render), the
 * article editor and each website page: all need the assembled tree + the loaded-sources carrier.
 *
 * @param {object} proc - the pipeline.
 * @param {string} source - the master's source.
 * @param {(src: string) => Promise<string>} [loadSource] - how a named file is read (default: fetch
 *   relative to `document.baseURI`) — the source-provider seam (single-file / #288).
 * @param {string} [selfSrc] - the master's own name (heads the include chain, #630).
 * @param {object} [masterTree] - the master already parsed by the caller (its gate, where it has one); used once.
 * @param {string|null} [here] - the master's folder from the project's top, from which the include chain compares names
 *   (#1060; assembleMasterDocument): '' for a page at its document's top; none, and names are compared as written.
 * @returns {Promise<{ numbered: object, file: import('vfile').VFile, loaded: object, assemble: () => object, load: Function }>}
 *   the assembled tree after the global pass and the run file it ran on (its file.data carries every file
 *   read, for the compile); the map of every file read; `assemble()`, a fresh, not-yet-run tree over
 *   those files, for a caller that runs its own pass; and `load`, the reader that fetched them, which an
 *   editor on the page reads a file named while typing with (#629).
 */
async function loadAndAssembleMaster(proc, source, loadSource, selfSrc = '', masterTree = null, here = null) {
  const baseUrl = (typeof document !== 'undefined' && document.baseURI) || undefined;
  const load = loadSource ?? ((src) => fetchSourceText(src, baseUrl));
  const loaded = {};
  // Each file is parsed once, however many passes run: a pass takes a copy of the kept parse (the global
  // pass changes its tree in place), as the book editor's rebuilder does. The master the caller parsed
  // for its gate is the master's kept parse, unless the document is strict (#460).
  const plain = masterTree ?? proc.parse(source);
  // Recovered with its own text before anything looks for the parts it puts together (#1091).
  proc.freeze().data('enscribeRecoverText')(plain, source);
  const strict = {};
  const { mode, parse: read } = resolveAssemblyStrict(proc, plain, undefined, strict);
  const parses = new Map(mode === 'off' ? [[source, plain]] : []);
  const parse = (s) => {
    if (!parses.has(s)) parses.set(s, read(s));
    return structuredClone(parses.get(s));
  };
  // A document of one file is read as it is, not through assembly, as the one reading reads it (readPage): a placement
  // marker it holds stands where the author put it (master-document.md, "A book written in one file opens live"; #783).
  const several = hasMasterSrcEntries(plain);
  const assemble = (readFile = (src) => readPreloadedChild(loaded, src), warn = () => {}) => (several
    ? assembleRecordingReads({ source, selfSrc, parse, readFile, warn, here }).tree
    : parse(source));
  // Assembly, then the global pass on a fresh tree each time (runSync works in place), by the browser's reader: what
  // either asks for and does not have yet is fetched, and both run again (readFetching). The global pass waits until
  // assembly lacks nothing: it would number a document that is not whole. Only the last assembly's warnings are said.
  return readFetching({
    loaded, load,
    read: (reader) => {
      // #626: the files the document's data names — a library, a table's data, in any of its files.
      // A run file of its own, so the messages on it are the run's (delivery-modes.md, "Live surfaces"; #973): what the
      // assembly says among them, as the one reading says it (readPage), printed with the rest. It is named for the main
      // file it reads, as a website's page's is: a message about a place the main file holds, a duplicate id's "first
      // declared at" among them, names that file (core/message-file.js; comment 13 of #958).
      const file = new VFile({ ...(selfSrc ? { path: selfSrc } : {}), data: { ...strict, [ENSCRIBE_LOADED_SOURCES]: loaded } });
      const tree = assemble(reader.readFile, (m) => file.message(m));
      if (reader.lacks()) return null;
      const numbered = proc.runSync(tree, file);
      reader.ran(file);
      return { numbered, file };
    },
    done: ({ numbered, file }) => ({ numbered, file, loaded, assemble: () => assemble(), load }),
  });
}

/**
 * Render a multi-file MASTER document live (#194). The browser counterpart of the
 * CLI `enscribe build`: fetch every file the master's assembly reads (loadAndAssembleMaster —
 * relative paths resolve against `document.baseURI`, exactly as <library src> does: the
 * source-agnostic principle, fetch vs fs is just the injected reader), stitched by the SAME pure
 * `assembleMasterDocument` the CLI uses into one flat tree, and render it through the standard
 * synchronous pipeline (which structures it as an article or book per `<meta type>`).
 *
 * always-renders: a child that fails to fetch (404 / network / CORS) renders a
 * visible "(could not load … source …)" note in place; the document still renders.
 * A source with no `src` structure entry is not a master — it falls back to
 * renderAsync (which itself falls back to render() when there is nothing to fetch).
 *
 * @param {string} source - the master document's enscribe source.
 * @param {object} [options] - pipeline options (see render()), and three of the read's own: `masterName`, the master's
 *   file name, which heads the include chain (#630); `loadSource`, how a named file is read (default: fetched beside the
 *   page); and `here`, the master's folder from the project's top, from which the include chain compares names (#1060):
 *   '' (the default) for a master at the top of the files it names, as a live page is. A host whose reader reads a name
 *   from `/` from elsewhere than the master's folder passes its folder, or `null`, and names are compared as written.
 * @returns {Promise<string>} Serialized HTML of the assembled document.
 */
export async function renderMasterAsync(source, options = {}) {
  return (await readMaster(source, { ...options, intoAnotherPage: true })).html;
}

/** renderMasterAsync, and the files it read (as readDocument; the library's public render). */
async function readMaster(source, options) {
  // #630: `masterName` — the master's own file name — heads the include chain exactly as the command
  // line's `basename(path)` does, so a cycle through the master is caught at the same step live and
  // built. It is not a pipeline option.
  // `here`: the master's folder from the project's top (#1060): a live page stands at its document's top. It is not a
  // pipeline option.
  const { masterName = '', loadSource, data = {}, here = '', ...pipelineOptions } = options;
  const proc = getPipeline(pipelineOptions);
  // #426: structural gate — parse once, then ask the parsed tree. A fenced/inline src-form
  // is literal text, never an entry, so a page that TEACHES `<include src>` renders as the
  // plain article it is. The parsed master is the first pass's master (no second parse).
  const masterTree = proc.parse(source);
  // Recovered with its own text before anything looks for the parts it puts together (#1091).
  proc.data('enscribeRecoverText')(masterTree, source);
  if (!hasMasterSrcEntries(masterTree)) return readDocument(source, { ...pipelineOptions, loadSource, data });
  const { numbered, file, loaded, load } = await loadAndAssembleMaster(proc, source, loadSource, masterName, masterTree, here);
  Object.assign(file.data, data);
  // The run file carries the files read through BOTH the global pass (library-load resolves the
  // bibliographies; numbering and cross-reference/cite resolution) AND stringify (the table handler reads the data
  // via the compiler, which has the file — handlers do not), so config set during the pass is
  // consistent at stringify too. Mirrors the CLI build path, fetched instead of read from disk.
  // #402: the assembled master's run is printed, what its assembly says among it, even when writing the page fails.
  try {
    return { html: String(proc.stringify(numbered, file)), loaded, load };
  } finally {
    routeMessagesToConsole(file);
  }
}

/**
 * renderMasterAsync + write into a DOM element (the master-document counterpart of
 * renderIntoAsync). As with renderInto, the HTML is assigned via innerHTML, so call
 * executeAssets afterward to activate any injected interactive scripts.
 *
 * @param {string|Element} target - a CSS selector or an Element to fill.
 * @param {string} source - the master document's enscribe source.
 * @param {object} [options] - pipeline options (see render()).
 * @returns {Promise<Element>} The element that was written into.
 */
export async function renderMasterIntoAsync(target, source, options = {}) {
  const el = typeof target === 'string' ? document.querySelector(target) : target;
  if (!el) {
    throw new Error(`renderMasterIntoAsync: target not found: ${String(target)}`);
  }
  el.innerHTML = await renderMasterAsync(source, options);
  return el;
}

// ─── Chapter-as-page routing helpers (shared by the three live book routers) ─────────────────────────
// A chapter is addressed by the `?chapter=<stem>` QUERY (not the hash); the hash is purely a section
// anchor. These read the current route and intercept query-nav clicks so a chapter link is an SPA nav
// (a history entry → Back walks chapters) rather than a full reload.

/** The current route: the `?chapter=` stem (‹empty› = cover) + the `#` section hash. */
function currentRoute() {
  const search = (typeof location !== 'undefined' && location.search) || '';
  const hash = placeInAddress();
  return { chapter: new URLSearchParams(search).get('chapter') || '', hash };
}

/** Bind the shared query-nav click interceptor on `root`: a `<a href="?…">` (a chapter route, the cover
 *  link, or a cross-chapter / cross-page cross-reference) → pushState the MERGED URL — preserve the current query
 *  (notably `&edit`, and in a website `&page`), overlay the link's `page`/`chapter` (a link without
 *  `chapter` CLEARS it → the cover), carry the link's hash — then `route()`. Without this a `?chapter=`
 *  href would reload the page. `onNav` runs after the pushState (the website closes an open nav dropdown
 *  — the rider). One interceptor, both contexts: a standalone book's links carry no `page` (untouched);
 *  a website's links carry `page` (overlaid). */
function bindRouteNav(root, route, onNav) {
  if (typeof window === 'undefined' || !root || typeof root.addEventListener !== 'function') return;
  root.addEventListener('click', (ev) => {
    const a = ev.target && ev.target.closest && ev.target.closest('a[href^="?"]');
    if (!a || !isPlainClick(ev)) return;   // a click with a key held is the browser's (#1110)
    ev.preventDefault();
    const here = (typeof location !== 'undefined' && location.href) || 'http://localhost/';
    const link = new URL(a.getAttribute('href'), here);
    const next = new URLSearchParams((typeof location !== 'undefined' && location.search) || '');
    const pg = link.searchParams.get('page');
    if (pg != null) next.set('page', pg);                       // website: overlay the target page
    const ch = link.searchParams.get('chapter');
    if (ch) next.set('chapter', ch); else next.delete('chapter'); // a link without chapter → the cover
    if (typeof history !== 'undefined' && typeof history.pushState === 'function') {
      history.pushState(null, '', `?${next}${link.hash}`);
    }
    if (typeof onNav === 'function') onNav();
    route({ followed: true });   // a link followed: the router goes to its place (the browser does not, for pushState)
  });
}

/**
 * Mount a BOOK as a LIVE, hash-routed reading app, written in one file or several (#783) (live track, L2 —
 * #208). The live counterpart of `enscribe build`'s separate-pages output (P1, #205):
 * where P1 pre-bakes one standalone `.html` per chapter, this fetches the master + its
 * chapter `.emd` children, runs the cheap GLOBAL pass ONCE (numbering + cross-reference
 * resolution — L1, #204; no DOM), then renders + mounts the current VIEW via the SAME
 * renderChapter projection P1 publishes, wrapped in C's reading chrome (#202). The URL
 * hash routes between the cover and the chapters; each view is rendered LAZILY on first
 * view and cached.
 *
 * The chapter render IS renderChapter — so its content matches what P1 publishes for the
 * same chapter (the parity gate). Routing (#209): an empty/root hash lands on the COVER
 * (book-title hero + lede, the live counterpart of P1's `index.html`); a `#stem` hash is a
 * chapter route; a `#anchor` hash routes to the chapter that owns the anchor and scrolls to
 * it. A cross-chapter `<xref>` carries its owning chapter's address. Every view carries a
 * return-to-cover masthead (the book title) → the cover route, so a chapter round-trips to
 * the cover exactly as a P1 chapter page round-trips to `index.html`.
 *
 * EDITING (#203): pass an `editorFactory` (or an `editor`) and a chapter has the one control (#718). Editing a
 * chapter's source re-parses ONLY that chapter, re-runs the cheap global pass (so cross-chapter cross-references stay
 * consistent), and renders ONLY the chapter shown — never the whole book (liveBook). Edits live in memory and
 * are lost on reload (no save). Without one, the view is
 * read-only and byte-identical to #209. Served over HTTP (the shell fetches; `file://` won't):
 * children resolve against `document.baseURI`, like `<library src>`.
 *
 * @param {string|Element} target - a CSS selector or the Element to mount into.
 * @param {string} source - the BOOK's enscribe source (a `<meta type=book>`), its chapters written in it or named in
 *   files of their own (`<chapter src>` / `<preface src>` / `<appendix src>`).
 * @param {object} [options] - pipeline options (see render()), plus the live-book options:
 * @param {() => (object|Promise<object>)} [options.editorFactory] - builds the editor ADAPTER, on demand:
 *   `editor.mount(paneEl, { value, onChange }) → { destroy?() }`. The engine owns the loop
 *   (source map, debounce, rebuild, preview re-render, the control); the adapter only creates the
 *   editing surface (e.g. a CodeMirror 6 instance) and calls `onChange(newSource)` on edits.
 * @param {boolean} [options.edit] - open the page editing.
 * @param {object} [options.editor] - an adapter already built: the same as a factory for it, with `edit`.
 * @param {number} [options.editDebounceMs=EDIT_DEBOUNCE_MS] - debounce (ms) before a rebuild on edit.
 * @returns {Promise<Element>} the mounted element (after the initial view renders).
 */
export async function mountLiveBook(target, source, options = {}) {
  const { editor, editorFactory, edit, editDebounceMs, masterName = '', loadSource, files = null, site = null, ...pipelineOptions } = options;
  const root = typeof target === 'string' ? document.querySelector(target) : target;
  if (!root) {
    throw new Error(`mountLiveBook: target not found: ${String(target)}`);
  }
  const proc = getPipeline(pipelineOptions);
  // A book written in one file opens as one of several files does (#783): each chapter knows the file it is written in,
  // and one written in the main file has none to edit. #633: the files are the ones assembly reads.
  const here = hereOfPage(site);
  const links = linksOfCopy(site, files);
  const loaded = {};
  const load = loadSource ?? fetchReader();
  // The book read once, by the one reading (readPage; website.md, "One reading of a page"), its chapters with it, what
  // the read lacks fetched first: the global pass runs over the whole book, numbering every target and resolving every
  // cross-reference before any chapter compiles. What the run starts from is given before it: a copy's links to its site
  // (#1081), and the menu's text, in its last chapter (the design's question 2).
  const { numbered, file: loadedFile } = await readFetching({
    loaded, load,
    read: (reader) => readPage(source, {
      name: masterName, here, reader, pipelineFor: () => proc,
      data: { ...links.data(), [ENSCRIBE_LOADED_SOURCES]: loaded }, ...(site?.trailing ? { trailing: site.trailing } : {}),
    }),
    done: (run) => ({ numbered: run.tree, file: run.file }),
  });
  // The messages of the run that loads the book, once; a chapter opened later prints nothing more (#973, #402).
  routeMessagesToConsole(loadedFile);
  const book = liveBook({
    region: root, proc, source, masterName, numbered, file: loadedFile,
    loaded, load, here,
    control: standaloneControl({ editor, editorFactory, edit }),
    debounceMs: editDebounceMs, fileData: links.data, trailing: site?.trailing,
    cover: coverAt(site?.references.pages[site.slug]),   // a copy of a website's page names its chapters as the site does
    said: (messages) => routeMessagesToConsole({ messages }),   // what writing a chapter says, as the load's messages are
    // A book shown alone names each view in the tab, as its built pages do; a one-file copy of a website's page keeps its
    // shell's tab.
    ...(site ? {} : { tabOf: (part, bookTitle, { notFound = false } = {}) => (notFound ? NOT_FOUND_TAB : part ? bookPageTab(part, bookTitle) : tabTitle(bookTitle, masterName)) }),
  });
  sayCutNamesOnce(loadedFile);
  // #221: inject the active book-nav CSS once (no-op at defaults — a default book adds none).
  injectBookNavStyles(book.bookNav);
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('popstate', () => book.route());   // back/forward over the ?chapter= route (pushState is silent)
    window.addEventListener('hashchange', () => book.route()); // a #section anchor change: the browser keeps the place
    bindRouteNav(root, book.route);                    // ?chapter= links are query nav → intercept (no reload)
  }
  await book.route();                                  // initial render from the current ?chapter= + #section
  return root;
}

/** A trailing-edge debounce: coalesce a burst of calls (keystrokes) into one, `ms` after
 *  the last. `.cancel()` drops a pending call (used when navigating away mid-edit). */
function debounce(fn, ms) {
  let timer = null;
  const wrapped = (...args) => {
    if (timer != null) clearTimeout(timer);
    timer = setTimeout(() => { timer = null; fn(...args); }, ms);
  };
  wrapped.cancel = () => { if (timer != null) { clearTimeout(timer); timer = null; } };
  return wrapped;
}

/** A reader of the files in hand, which fetches nothing: a built page's editor, Phase 1 of a live website, a draw that
 *  needs nothing fetched (readPage's reader). */
const filesInHand = (loaded) => ({ readFile: (name) => readPreloadedChild(loaded, name), ran: () => {} });

/** The names of the files a run put together (its record of assembly's reads, #626), as assembly wrote them. */
const partsRead = (file) => [...(file?.data?.[ENSCRIBE_FILES_READ] ?? [])].filter(([, read]) => read?.document).map(([name]) => name);

/** The text of each file in `loaded`, as it was read; null for one that could not be. */
const textsIn = (loaded) => (file) => { try { return readPreloadedChild(loaded, file); } catch { return null; } };

/**
 * The reader's changes of one page (#469): the text of each file they have changed, an article's one or the files of a
 * book's chapters. The editor writes them here, whatever draws the page reads them here, and the status says where they
 * are. They outlast the editor: a live website has one of these for each page, as long as it is loaded, and a built
 * page, loaded anew each time, has the tab `keep` its change.
 *
 * @param {(file: string) => string|null} published - the text a file was read with
 * @param {object} [o]
 * @param {object|null} [o.tab] - where a built page's change is kept (readersChange)
 * @param {boolean} [o.gone] - the page was published anew, and the change the tab had kept is gone
 * @param {Map<string,string>|null} [o.store] - a live website's one store of edited texts (#1095; master-document.md, "The
 *   editors"): every page's changes are kept there, each under its name from the site's top (`/` and its path from the
 *   top), so a page in any folder finds a text by any of its names (editedText)
 * @param {string} [o.here] - the page's folder from the site's top, which its names are read from
 * @param {() => void} [o.onSet] - told of each change, so that a draw kept for another page is not shown stale
 * @param {string[]} [o.own] - with a site's store: the page's own file, whose text an edit on any page changes
 * @param {() => string[]} [o.reads] - with a site's store: the files the page's last read put together, which show an
 *   edit made on any page, so the page says so (delivery-modes.md, "A change stays when the reader goes to another page")
 */
function pageChanges(published, { tab = null, gone = false, store = null, here = '', onSet = () => {}, own: ownFiles = [], reads = () => [] } = {}) {
  const texts = store ?? new Map();
  const keyOf = (file) => (store ? `/${pathFromTheTop(file, here)}` : file);
  const mine = new Set(ownFiles);   // the page's own files and those its editor changed: a site's store holds every page's
  let atRest = gone ? SAVE_STATUS.gone : SAVE_STATUS.nothing;
  let where = SAVE_STATUS.here;
  // A page's own store holds only its changes, a change the tab kept among them (put back in `texts`); a site's holds
  // every page's, so a page asks only of the files its editor changed.
  const own = () => (store
    ? [...new Set([...mine, ...reads()])].filter((file) => texts.has(keyOf(file))).map((file) => [file, texts.get(keyOf(file))])
    : [...texts]);
  const any = () => own().some(([file, text]) => text !== published(file));
  return {
    texts, any,
    textOf: (file) => (store ? editedText(texts, file, here) : texts.get(file)) ?? published(file),
    set(file, text) {
      texts.set(keyOf(file), text);
      mine.add(file);
      onSet();
      atRest = SAVE_STATUS.nothing;
      if (!tab) return;
      if (!any()) tab.drop();
      else where = tab.keep(text) ? SAVE_STATUS.here : SAVE_STATUS.untilYouLeave;
    },
    /**
     * The page shows `file` as it is now, drawn as `html`. The tab keeps that as the browser reads it, every tag closed:
     * what a half-written drawing leaves open would take in the rest of the page it is put back into.
     */
    drawn(file, html) {
      if (!tab || !any()) return;
      const read = document.createElement('template');
      read.innerHTML = html;
      tab.keep(texts.get(keyOf(file)), read.innerHTML);
    },
    words: () => (any() ? where : atRest),
  };
}

/**
 * Save, and the status of a page that has it (#351, #708, #718): a one-file page. `pristine` is a copy of its tree as it
 * was before anything was drawn into it. On click: write that copy with the CURRENT edited source in it (reusing the
 * exact structure — asset-delivery mode preserved) and write it out via the File System Access API (in place,
 * overwriting a persisted handle after the first save, until a save to it fails) or a download fallback.
 *
 * The status compares the editor's text with the text last written, after each edit (the function returned, called from
 * the editor's onChange) and each save: they differ, `unsaved`; else where that text is (SAVE_STATUS). So a cancelled
 * save picker stays unsaved, and so does an edit made while the file was being written. A save that failed is said
 * beside where the text stands, whatever that is, until a save works (#1111).
 *
 * While it says `unsaved`, the page asks before it is left — the browser's own question, so a reload, closing
 * the tab and a link are one rule, held here and not at any of them. Only a page with Save asks: where nothing
 * can be saved there is no better answer than leaving.
 *
 * @param {Element} corner - the chrome corner (holds `[data-edit-save]` / `[data-edit-status]`)
 * @param {{getSource:() => string, pristine:Element}} ctx - the current text, and a copy of the page's tree as it was loaded
 * @returns {() => void} says where the text stands now
 */
function wireSave(corner, { getSource, pristine }) {
  const btn = corner.querySelector('[data-edit-save]');
  // `returnValue` is the form Chrome and Edge before 119 need; the rest read `preventDefault`.
  const askBeforeLeaving = (e) => { e.preventDefault(); e.returnValue = true; };
  const ownText = getSource();           // what this page's own file holds, unless a save replaced it
  let written = ownText;                 // the text last written: at first, the page's own
  let whereWritten = SAVE_STATUS.unchanged;
  let failed = null;                     // the last save's failure, said beside the status until a save works (#1111)
  const setStatus = () => {
    const differs = getSource() !== written;
    sayStatus(corner, differs ? SAVE_STATUS.unsaved : whereWritten, failed);
    if (differs) window.addEventListener('beforeunload', askBeforeLeaving);
    else window.removeEventListener('beforeunload', askBeforeLeaving);
  };
  setStatus();

  btn.hidden = false;
  let fileHandle = null;   // persisted after the first File System Access save → in-place overwrite next time, until a save to it fails
  const docTitle = (typeof document !== 'undefined' && document.title) || '';
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    try {
      const source = getSource();
      const html = serializeSavedFile(pristine, source);
      const res = await writeSavedFile(html, { fileHandle, suggestedName: suggestedFileName(docTitle, typeof location !== 'undefined' ? location.href : '') });
      // A save picker the reader closed wrote nothing and is no failure: everything stays as it was.
      if (res.method !== 'cancelled') {
        if (res.method === 'fsa' && res.handle) fileHandle = res.handle;
        written = source;
        failed = null;
        if (res.method !== 'download') whereWritten = SAVE_STATUS.chosen(res.handle?.name);
        else whereWritten = source === ownText ? SAVE_STATUS.unchanged : SAVE_STATUS.downloaded;
      }
      setStatus();
    } catch (err) {
      // A save that failed is said, and the file that could not be written is forgotten, so the next Save asks where to
      // save (with the browser's file picker; the download fallback downloads again).
      fileHandle = null;
      failed = SAVE_STATUS.failed(err?.message);
      setStatus();
    } finally {
      btn.disabled = false;
    }
  });
  return setStatus;
}

const paneOf = (region, name) => region.querySelector(`[data-edit-pane="${name}"]`);
const editError = (err) => `<p class="enscribe-edit-error">live edit error: ${String((err && err.message) || err).replace(/</g, '&lt;')}</p>`;
/** always-renders: what a changed source is drawn as, or the error that keeps it from being drawn; the next edit draws again. */
const htmlOf = (render, source) => { try { return render(source); } catch (err) { return editError(err); } };

/**
 * Put the editor beside the page that `region` holds (#718): an article, or a chapter's text. The page's own nodes
 * move into the editor's frame as they stand, so nothing is drawn again; then the editor is mounted beside them.
 * Each edit is `drawn` again, after a pause in typing, while the page is in sight; else when it comes into sight
 * (`settle`, which the control calls).
 *
 * @param {object} o
 * @param {Element} o.region - the element whose content is the page
 * @param {string} o.source - the page's source
 * @param {boolean} [o.undrawn] - the page that stands is not drawn from that source
 * @param {object} o.editor - the editor adapter
 * @param {(source: string) => void} o.onChange - keeps the edited source
 * @param {(pane: Element, current: () => boolean) => (void|Promise<void>)} o.draw - draws the page into its pane, from
 *   the source kept. A draw may wait for a file the source names (readFetching, #629): `current()` says whether it is
 *   still the latest draw of an editor still open, and only then may it show what it drew
 * @param {number} o.debounceMs
 * @param {string} [o.strictMode] - the strict mode the page reads this file in, where the page decides it (the
 *   run's `strict-mode` setting, or the mode a book's run read it in); otherwise the file's own, else on a page of a website its
 *   website's (`siteSettings`)
 * @param {string} [o.documentType] - the kind of document the page reads this file in, where it is not the file's own:
 *   `book` for a book's chapter (#875)
 * @param {Map<string, *>|null} [o.siteSettings] - on a page of a website, its website's settings, which every reading of
 *   the page is given (master-document.md, "A website's settings reach its pages")
 * @returns {{ frame: Element, handle: object|undefined, settle: () => void, teardown: () => void }}
 */
function editInPlace({ region, source, undrawn = false, editor, onChange, draw, debounceMs, strictMode, documentType, siteSettings = null }) {
  const page = [...region.childNodes];
  region.insertAdjacentHTML('beforeend', buildEditFrame());
  const frame = region.lastElementChild;
  const pane = paneOf(frame, 'preview');
  pane.append(...page);
  let drawn = !undrawn;
  let latest = 0;                 // the latest draw; a draw that waited is shown only if it is still the latest
  let open = true;
  const drawNow = (show = true) => {
    const mine = ++latest;
    Promise.resolve(draw(pane, () => show && open && mine === latest))
      // eslint-disable-next-line no-console
      .catch((err) => console.error('enscribe: the page could not be drawn again:', err));
  };
  const settle = () => {
    if (drawn) return;
    drawn = true;
    later.cancel();
    drawNow();
  };
  // The colours of the source (#815; delivery-modes.md, "One control"): the parts the reading stage finds in the text of
  // the file being edited, alone, in the strict mode the page reads it in, when the editor opens and after each pause,
  // in every state. They have their pause of their own, which a draw does not cancel (settle cancels the draw's). The
  // parts are places in the text the editor holds, so the editor gives that text (its line endings are its own). An
  // editor that cannot show them (no setPlaces, no text) is given none.
  const reading = buildReadingPipeline(strictMode ? { settings: { 'strict-mode': strictMode } } : {});
  const colour = () => {
    if (typeof handle?.setPlaces === 'function' && typeof handle.text === 'function') handle.setPlaces(readSourceConstructs(handle.text(), { documentType, siteSettings }, reading));
  };
  const colourLater = debounce(colour, debounceMs);
  const later = debounce(() => { if (frame.getAttribute('data-enscribe-mode') !== 'edit') settle(); }, debounceMs);
  const handle = editor.mount(paneOf(frame, 'source'), {
    value: source,
    onChange: (next) => { onChange(next); drawn = false; later(); colourLater(); },
  });
  colour();
  return {
    frame, handle, settle,
    teardown() {
      later.cancel();
      colourLater.cancel();
      // A change not drawn yet is read as the editor closes, so that the files it names are fetched (#629): the page
      // shows them when it is next drawn. Nothing is drawn now; nor is any draw still waiting.
      open = false;
      if (!drawn) drawNow(false);
      if (handle && typeof handle.destroy === 'function') { try { handle.destroy(); } catch { /* adapter destroy is best-effort */ } }
    },
  };
}

/**
 * Edit an ARTICLE that stands in `region` (#216, #718) — a standalone article, or a page of a live website: one
 * editable source, one rendered unit. Each edit renders the whole article again by `render`, the render reading uses.
 *
 * @param {object} o
 * @param {Element} o.region - the element whose content is the page
 * @param {string} o.file - the article's main file, and
 * @param {object} o.changes - the reader's of it (pageChanges)
 * @param {boolean} [o.undrawn] - they have one that the page does not show yet
 * @param {(source: string, reader?: object) => string} o.render - the reading render of a source; with readFetching's
 *   reader where the page can fetch a file named while typing
 * @param {{ loaded: object, load: Function }|null} [o.reading] - the files the page read and its reader (#629), so
 *   that a file named since the last pause is fetched before the page is drawn; none on a built page
 * @param {object} o.editor - the editor adapter
 * @param {number} o.debounceMs
 * @param {object} o.control - the one control
 * @param {Element|null} [o.pristine] - a copy of a one-file page's tree as it was loaded, which gives it Save
 * @param {object} o.documentTier - what wireDocumentTier needs besides the source
 * @param {Map<string, *>|null} [o.siteSettings] - on a page of a website, its website's settings (editInPlace)
 * @returns {object} editInPlace's
 */
function editArticle({ region, file, changes, undrawn, render, reading = null, editor, debounceMs, control, pristine = null, documentTier, strictMode, siteSettings = null }) {
  const getSource = () => changes.textOf(file);
  const say = pristine == null ? control.say : wireSave(control.corner, { getSource, pristine });
  say();
  const open = editInPlace({
    region, source: getSource(), undrawn, editor, debounceMs, strictMode, siteSettings,
    onChange: (next) => { changes.set(file, next); say(); },
    draw: (pane, current) => {
      const show = (html) => { swapLiveContent(pane, html); changes.drawn(file, html); };
      if (!reading) return current() ? show(htmlOf(render, getSource())) : undefined;
      return readFetching({ ...reading, current, read: (reader) => htmlOf((source) => render(source, reader), getSource()), done: show });
    },
  });
  // #430: the document tier (theme picker + variant) rewrites the <config> and pushes it into the source pane
  // via setValue — which fires the same onChange above, so there is one source of truth. Guarded: setValue is
  // an optional adapter capability, so a host-supplied editor without it has the reader tier only.
  if (!open.handle || typeof open.handle.setValue !== 'function') return open;
  const unwire = wireDocumentTier({ ...documentTier, getSource, setSource: (next) => open.handle.setValue(next) });
  return { ...open, teardown() { open.teardown(); unwire(); } };
}

/**
 * A live BOOK in `region` (#208, #203, #718): one router and one model, for reading and for editing, alone or as a
 * page of a website. `?chapter=` and the `#section` in the address say what is shown; each view is rendered when
 * it is first asked for, and kept.
 *
 * The model is a function of the book's sources. An edit changes one of them, and the next view drawn is drawn from
 * a model built again: only the edited chapter is parsed, the global pass numbers the whole book, and only the view
 * shown is rendered (createIncrementalRebuilder). So what View shows is the reading render, in every chapter. The
 * sources live in memory; nothing is written back.
 *
 * The engine owns everything except the editing surface itself: the `editor` adapter only turns an element into an
 * editor (`mount(el, {value, onChange}) → {destroy?()}`), which keeps CodeMirror, a browser-only dependency, out of
 * the engine and out of jsdom.
 *
 * @param {object} o
 * @param {Element} o.region - the element that holds the book
 * @param {object} o.proc - the pipeline
 * @param {string} o.source - the book's main file
 * @param {string} o.masterName - its own name, which heads the include chain (#630)
 * @param {object} [o.numbered] - the numbered tree, and
 * @param {object} [o.file] - the run file it was numbered with. Without them the book is put together when it is
 *   first needed: after a change of the page that stands (`standing`)
 * @param {object} o.loaded - every file the book reads, as fetched
 * @param {(src: string) => Promise<string>} [o.load] - the page's reader, which fetches a file named while typing
 *   (#629); none on a built page
 * @param {object} [o.changes] - the reader's of those files (pageChanges), where they outlast this book
 * @param {object|null} o.control - the one control, where the book can be edited
 * @param {number} [o.debounceMs]
 * @param {string|null} [o.pageSlug] - the book's page, in a website; so are the next three
 * @param {() => object} [o.fileData] - what each run file carries besides (the site's numbers and links)
 * @param {object[]} [o.trailing] - content the site's main file adds to the last chapter (#433)
 * @param {(html: string, diagrams: string[]) => string} [o.finish] - what the surface adds to each view it draws, given
 *   the kinds of diagram the view draws: a built page's editor, what draws its diagrams (editBuiltPage)
 * @param {Function|null} [o.write] - how the surface writes where a link of the book leads, where it is not the route
 *   (buildLiveBook): a built page's editor writes the built site's address
 * @param {Map<string, string>} [o.addresses] - the chapters' addresses, where they are given already (assignSlugStems)
 * @param {string|null} [o.standing] - the chapter `region` shows already, on a built page
 * @param {boolean} [o.undrawn] - it has a change that `region` does not show yet
 * @param {string|null} [o.here] - the book's folder from the project's top, for the include chain (#1060)
 * @param {string} [o.cover] - the cover's name, which no chapter takes (buildLiveBook): a website's page's own file's
 *   (pageFileStem), so its chapters are named as on the built site (#1125)
 * @param {(messages: object[]) => void} [o.said] - what writing a view of the book, as published, adds to its run's
 *   messages (a link by name's sentence, a place a link names that no page holds): the book's run was printed before its
 *   chapters are written. None by default: a draw of an edited book is the editor's.
 * @param {(part: object|null, bookTitle: string, o?: { notFound?: boolean }) => string} [o.tabOf] - the browser's tab for a
 *   view (the cover with `part` null, or the "not found" view), set on each route that shows another view; none leaves
 *   the tab as it is (a built page's editor, a one-file copy of a website's page)
 * @returns {{ route: (o?: { followed?: boolean }) => (Promise<void>|undefined), edit: () => Promise<void>, bookNav: object|undefined }}
 *   `route`: show what the address says (`followed`: a link the router followed, bindRouteNav); `edit`: show the
 *   standing chapter to the control
 */
function liveBook({
  region, proc, source, masterName, numbered = null, file = null, loaded, load = null, changes = pageChanges(textsIn(loaded)), control, debounceMs = EDIT_DEBOUNCE_MS,
  pageSlug = null, fileData = () => ({}), trailing, finish = (html) => html, write = null, addresses = new Map(), standing = null, undrawn = false,
  here = null, cover = undefined, said = () => {}, tabOf = null,
}) {
  // `addresses`, the chapters' addresses, stay while the book is edited.
  let model = numbered ? buildLiveBook({ numbered, file, pageSlug, addresses, bookFile: masterName, cover, write }) : null;
  let ctx = { proc, file };
  const views = new Map();        // COVER_STEM | a chapter's stem → its reading view, until a source changes
  const viewOf = (stem) => {
    if (!views.has(stem)) {
      const before = ctx.file?.messages?.length ?? 0;
      const view = stem === COVER_STEM ? renderLiveCoverView(model, ctx) : renderLiveChapterView(model, model.stemToIndex.get(stem), ctx);
      // The view is written by one compile on the book's run (chapterPage, frontPage), which records the kinds of diagram
      // it draws there (ENSCRIBE_PAGE_DIAGRAMS).
      views.set(stem, finish(view, ctx.file?.data?.[ENSCRIBE_PAGE_DIAGRAMS] ?? []));
      // What writing the view said, once a view: of the book as published.
      const made = ctx.file?.messages?.slice(before) ?? [];
      if (made.length > 0 && !changes.any()) said(made);
    }
    return views.get(stem);
  };

  // ── The sources. A chapter knows the file it is written in. One written in the main file has no source to show,
  //    and neither has one whose file could not be read.
  const textIn = (src) => (src == null ? null : changes.textOf(src));
  let rebuilder = null;
  let stale = !model || changes.any();   // a source changed since the model was built
  let failed = null;              // why the last build failed; the model before it stays
  // The files the book is put together from, as reading reads them (#620): through the reader of the read that builds
  // it, which records a file named since the last pause and not fetched yet (readFetching, #629).
  const inHand = filesInHand(loaded);
  let reader = inHand;
  /** The book built again from its sources, by this reader; kept only by `keep`. */
  const build = (by) => {
    rebuilder ??= createIncrementalRebuilder({
      masterSource: source, sources: changes.texts, proc, loadedSources: loaded, pageSlug, masterName, fileData, trailing, addresses,
      readFallback: (src) => reader.readFile(src), here, cover, write,
    });
    reader = by;
    try {
      const next = rebuilder.rebuild();
      by.ran(next.file);
      return { next };
    } catch (err) { return { err }; } finally { reader = inHand; }
  };
  const keep = ({ next, err }) => {
    stale = false;
    failed = err ?? null;
    if (err) return;
    model = next.model;
    ctx = { proc, file: next.file };
    views.clear();
  };
  const refresh = () => { if (stale) keep(build(inHand)); };

  let current = standing;         // COVER_STEM | a chapter's stem | 'not found'
  const parsed = (html) => { const t = document.createElement('template'); t.innerHTML = html; return t.content; };
  const textOf = (root) => root.querySelector('main.enscribe-body');
  // What stands beside a chapter's text: the list of chapters, the list of its sections.
  const besideOf = (text) => [...text.parentNode.children].filter((el) => el !== text && el.tagName !== 'SCRIPT');
  const asHtml = (els) => els.map((el) => el.outerHTML).join('');

  const begin = (editor) => {
    const src = fileOfChapter(addresses, current);
    control.say();
    let beside = model && asHtml(besideOf(textOf(parsed(viewOf(current)))));
    const text = textOf(region);   // in the book's layout, whatever lists it shows (#952)
    // In the frame the chapter stands in a layout of its own, as an article does. Side by side it is laid out by it,
    // and the book's own layout, around the frame, steps aside (enscribe-shell.css). Otherwise it changes nothing.
    const own = document.createElement('div');
    own.className = 'enscribe-layout';
    own.append(...text.childNodes);
    text.append(own);
    return editInPlace({
      region: text, source: textIn(src), undrawn, editor, debounceMs,
      // A chapter is read in the strict mode of the book's main file, as assembly reads it (resolveAssemblyStrict): the
      // run's (runStrictMode), else the book's own, else on a website its website's, from the settings the book's runs
      // are given; and as part of a book (#875). Read from the main file here, since a built page's book is not read
      // again when its editor opens.
      strictMode: detectStrictMode(proc.parse(source), runStrictMode(proc), fileData()[ENSCRIBE_SITE_SETTINGS]),
      documentType: 'book',
      onChange: (next) => { changes.set(src, next); stale = true; control.say(); },
      // The chapter's reading view again, around the editor: its text into the page's pane, and the lists beside
      // it in their places when they changed (a list keeps its place and what the reader opened in it). A file the
      // change names that the page has not fetched yet is fetched first, where the page has a reader (#629): the book
      // is built again after it, and kept when it is shown. Files that arrive make the book stale, shown or not, so
      // that the next view drawn reads them.
      draw: (pane, current) => readFetching({
        loaded, load, current, arrived: () => { stale = true; }, read: build, done: (built) => { keep(built); show(); },
      }),
    });
    // What the draw shows, from the book as it was last built.
    function show() {
      if (!failed && !model.stemToIndex.has(current)) failed = new Error('the book has no such chapter any more');
      if (failed) { own.innerHTML = editError(failed); return; }
      const view = parsed(viewOf(current));
      const fresh = textOf(view);
      const lists = besideOf(fresh);
      if (asHtml(lists) !== beside) {
        beside = asHtml(lists);
        for (const el of besideOf(text)) el.remove();
        const after = lists.filter((el) => fresh.compareDocumentPosition(el) & 4 /* Node.DOCUMENT_POSITION_FOLLOWING */);
        text.parentNode.className = fresh.parentNode.className;   // the book's layout, as the view writes it
        text.before(...lists.filter((el) => !after.includes(el)));
        text.after(...after);
      }
      own.replaceChildren(...fresh.childNodes);
      markUnbuiltPdfPictures(own);
      // The view's files are its own, as it writes them (withItsFiles): its styles before it, and its scripts, the lists'
      // and its words', after it. They come with each draw, so a style a change needs (a first note's preview) is there
      // too, and the scripts run for all of it.
      const filesOf = (el, tags) => [...el.children].filter((child) => tags.includes(child.tagName));
      for (const file of filesOf(region, ['STYLE', 'LINK', 'SCRIPT'])) file.remove();
      region.prepend(...filesOf(view, ['STYLE', 'LINK']));
      region.append(...filesOf(view, ['SCRIPT']));
      executeAssets(region).catch(() => {});
      if (model.bookNav.backToTop) bindBackToTop();
      changes.drawn(src, viewOf(current));
    }
  };

  const route = ({ followed = false } = {}) => {
    const { chapter, hash } = currentRoute();
    refresh();
    const dest = resolveRoute(chapter, hash, model);
    let shown;
    if (dest == null) {
      // #404: an unknown ?chapter= stem shows the graceful not-found view, as an address no page has does (the shared
      // body the website router uses) — never a silent stale view, never the cover. Home = the no-chapter route.
      region.innerHTML = renderLiveNotFoundView(ctx, notFoundViewHtml(`chapter "${String(chapter)}"`, coverHref(pageSlug)));   // with the book's look
      if (tabOf && typeof document !== 'undefined') document.title = tabOf(null, model?.bookTitle ?? '', { notFound: true });
      current = 'not found';
      shown = control?.show({});
      goToAddress(control);   // another view: it starts at its top (website.md, "The routing invariant", point 3)
      return shown;
    }
    const stem = dest.cover ? COVER_STEM : model.parts[dest.index].stem;
    const another = stem !== current;
    if (another) {
      current = stem;
      swapLiveContent(region, viewOf(stem));   // #462: swap AND run the view's scripts
      // The browser's tab names the view, as each built page's own does (book-navigation.md, "One maker of a book's
      // pages, built and live"): the host that shows the book gives how (`tabOf`).
      if (tabOf && typeof document !== 'undefined') document.title = tabOf(dest.cover ? null : model.parts[dest.index], model.bookTitle);
      if (model.bookNav.backToTop) bindBackToTop();
      const can = textIn(fileOfChapter(addresses, stem)) != null;
      shown = control?.show({ changes, ...(can && { region, begin }) });   // the book is changed when any of its files is
    }
    // A section anchor: scroll to it once its owning page — a chapter OR the cover (#404: front-region anchors
    // live there) — is mounted. Another chapter with none, or with an anchor it does not hold, starts at its top, as
    // its own page does (website.md, "The routing invariant", point 3; #774). Back and Forward then put the reader
    // back: the browser restores the place after this handler, so everything up to here must stay synchronous (an
    // await before the swap would let the browser restore first, and Back would land at the top). On the same chapter
    // the router goes to the place only for a link it followed (`followed`, bindRouteNav): the browser scrolls to a
    // section a plain link names, and keeps each entry's place on Back and Forward, so the router would undo it (#963);
    // it notes the place for the chapter out of sight (goOnAddress).
    goOnAddress(control, another || followed);
    return shown;
  };
  return { route, edit: () => control.show({ changes, undrawn, region, begin }), bookNav: model?.bookNav };
}

/**
 * Mount a single-document (ARTICLE) master as a LIVE view (#216) — the simple case the book live
 * mount (mountLiveBook) is the complex counterpart of. An article is ONE unit: there is no cover,
 * no chapter rail, no hash routing, no per-chapter lazy cache — a single render resolves every
 * cross-reference (the standard pipeline's global pass), so the document just renders into the mount.
 *
 * The article is assembled and mounted as renderMasterIntoAsync does (fetch every file its assembly reads,
 * assemble, render). With an `editorFactory` (or an `editor`) the page has the one control (#718), and the first
 * press of Edit or Side by side opens the editor on it: one editable unit, the master source. Editing it
 * (debounced) re-assembles + re-renders the WHOLE article; references within it stay correct because the single
 * global pass renumbers + re-resolves on every edit.
 *
 * Served over HTTP (the shell fetches; `file://` won't): any `<section src>` children resolve
 * against `document.baseURI`, like `<library src>`. A single-file article (no `src` children) needs
 * no fetch beyond the master itself.
 *
 * @param {string|Element} target - a CSS selector or the Element to mount into.
 * @param {string} source - the ARTICLE master's enscribe source (a `<meta type=article>` — or an
 *   absent/other type, which the pipeline structures as an article — optionally with `<section src>`).
 * @param {object} [options] - pipeline options (see render()), plus the live edit options:
 * @param {() => (object|Promise<object>)} [options.editorFactory] - builds the editor adapter (see mountLiveBook).
 * @param {boolean} [options.edit] - open the page editing.
 * @param {object} [options.editor] - an adapter already built: the same as a factory for it, with `edit`.
 * @param {Element|null} [options.pristine] - a copy of a one-file page's tree, as it was before anything was drawn
 *   into it: what Save writes the edited source into (#351).
 * @param {number} [options.editDebounceMs=EDIT_DEBOUNCE_MS] - debounce (ms) before a re-render on edit.
 * @returns {Promise<Element>} the mounted element (after the article renders).
 */
export async function mountLiveArticle(target, source, options = {}) {
  const { editor, editorFactory, edit, editDebounceMs, pristine = null, masterName = '', loadSource, files = null, site = null, ...pipelineOptions } = options;
  const root = typeof target === 'string' ? document.querySelector(target) : target;
  if (!root) {
    throw new Error(`mountLiveArticle: target not found: ${String(target)}`);
  }
  const links = linksOfCopy(site, files);
  const here = hereOfPage(site);
  const proc = getPipeline(pipelineOptions);
  const loaded = {};
  const load = loadSource ?? fetchReader();
  // The article read once, by the one reading (readPage; website.md, "One reading of a page"), from what `reader` has,
  // with what its run starts from given before the run: a copy's links to its site (#1081), and the menu's text after
  // the page's item (the design's question 2). Its links are written by its run's own places (#920).
  const readOne = (text, reader) => readPage(text, {
    name: masterName, here, reader, pipelineFor: () => proc,
    data: { ...links.data(), [ENSCRIBE_LOADED_SOURCES]: loaded }, ...(site?.trailing ? { trailing: site.trailing } : {}),
  });
  const written = (run) => String(run.proc.stringify(run.tree, run.file));
  // Read when the page opens, what the read lacks fetched first (readFetching); the run's messages are said once, after
  // the page is written, for writing it says some (a link to a place no page holds, a list's marker).
  const html = await readFetching({
    loaded, load, read: (reader) => readOne(source, reader),
    done: (run) => { const page = written(run); routeMessagesToConsole(run.file); return page; },
  });
  // #462: swap AND activate — read mode formerly assigned innerHTML and returned, leaving
  // every injected script (hover previews, mermaid) dead.
  swapLiveContent(root, html);

  const control = standaloneControl({ editor, editorFactory, edit });
  // The article stands: the place its address names is there now (#734).
  if (!control) { goToAddress(); return root; }
  const render = (edited, reader = filesInHand(loaded)) => {
    const run = readOne(edited, reader);
    if (site) showRunLook(run.file);
    return written(run);
  };
  const changes = pageChanges(() => source);
  const shown = control.show({
    region: root, changes,
    begin: (adapter) => editArticle({
      region: root, file: masterName, changes, render, reading: { loaded, load }, editor: adapter, debounceMs: editDebounceMs ?? EDIT_DEBOUNCE_MS,
      control, pristine, documentTier: { proc, onWebsite: site != null }, strictMode: runStrictMode(proc),   // a copy of a website's page is one
      siteSettings: links.settings,
    }),
  });
  // At once, as the routers do, not when the editor has come: the reader may be reading by then.
  goToAddress(control);
  await shown;
  return root;
}

/**
 * mountLiveBook starting from a master URL: fetch the master source, then mount. The
 * one-call bootstrap an app-shell `index.html` uses
 * (`enscribe.mountLiveBookFromUrl('#root', 'master-book.emd')`). The master URL resolves
 * against the page; its children resolve against `document.baseURI` inside mountLiveBook.
 *
 * @param {string|Element} target - a CSS selector or the Element to mount into.
 * @param {string} url - the master document's URL (relative to the page).
 * @param {object} [options] - pipeline options (see render()).
 * @returns {Promise<Element>} the mounted element.
 */
export async function mountLiveBookFromUrl(target, url, options = {}) {
  const source = await fetchMasterSource(url, 'mountLiveBookFromUrl');
  return mountLiveBook(target, source, options);
}

/**
 * Fetch a master document's source text by URL (page-relative, like an `index.html` bootstrap uses).
 * Throws a `who`-labeled error on a non-OK response. Shared by mountLiveBookFromUrl and the unified
 * mountLiveShell so the one-call bootstraps fetch the master the same way.
 */
async function fetchMasterSource(url, who) {
  const res = await fetch(url, { cache: 'no-cache' });   // every read asks the server (fetchSourceText)
  if (!res.ok) {
    // The reason in plain words: a main file the server answers "not found" is `file not found` (#919).
    const answer = Object.assign(new Error(`HTTP ${res.status}${res.statusText ? ' ' + res.statusText : ''}`), { status: res.status });
    throw new Error(`${who}: could not fetch master "${url}": ${readFailureReason(answer)}`);
  }
  return res.text();
}

/** Read the `data-enscribe-edit` host switch off a mount element: present = on, UNLESS the
 *  value is an explicit off (`false` / `off` / `0`). Absent (or no element) = off. */
function editAttrOn(el) {
  const v = el && el.dataset ? el.dataset.enscribeEdit : undefined;
  if (v == null) return false;
  const s = String(v).toLowerCase();
  return s !== 'false' && s !== 'off' && s !== '0';
}

/**
 * Read a master's document class from its `<meta type>` — the cheap pre-structuring read the shell
 * dispatch needs. Delegates the rule to the shared classifier (1-C from #316); the book/website/
 * article DISPATCH (mountLiveShell, below) stays local — that is a routing concern, not classification.
 * Absent/unknown falls to `article` (the classifier's validated fallback), as before — only an explicit
 * `type=book` / `type=website` routes to the book / website mount. Parses the source only (no pipeline run).
 *
 * @param {import('unified').Processor} proc - a configured pipeline (its `.parse`)
 * @param {string} source - the master document's enscribe source
 * @returns {string} the document class: 'article' | 'book' | 'website'
 */
function masterType(proc, source) {
  return classifyDocType(proc.parse(source)).type;
}

// ── A page of a website: one set of rules for a live site and for an editor on a built page (#719) ──────────────
// What differs between the two is where the facts come from (fetched and numbered here; or written out by the build)
// and how an address looks (`?page=…`; or the built site's, which builtSiteLinks writes).

/**
 * Show an article page of a website to the control. `render` is its reading render (#718). Its gear has no control for
 * a setting of the whole website, light or dark among them (settings.md, "While editing").
 */
function showSiteArticle({ control, region, proc, file, changes, undrawn, render, reading = null, debounceMs, strictMode, siteSettings }) {
  return control.show({
    region, changes, undrawn,
    begin: (editor) => editArticle({
      region, file, changes, undrawn, render, reading, editor, debounceMs, control, documentTier: { proc, onWebsite: true }, strictMode, siteSettings,
    }),
  });
}

/**
 * Open the editor on a page of a BUILT website (#719; delivery-modes.md §"An editor on a built page"). The page stands
 * already. Its own script (assets/page-editor-asset.js) has fetched this engine, the editor, the page's source and the
 * site's references, and calls this at the first press, or at once for a reader who is editing. The build (the command's static-website.js) writes all three.
 *
 * @param {object} o
 * @param {{slug: string, chapter: string|null, mark: string, up: string, settings: object}} o.page - which page this
 *   is: its slug; in a book the chapter's stem; the mark of what it shows; the way up to the site's root; the settings
 *   of the website's main file, by name, which the page's runs take after its own
 * @param {{main: string, files: Record<string, string>, trailing?: object[], chapters?: Array}} o.source - the page's
 *   main file's name and every file it reads, by its one name; what the site's main file adds to the page; a book's
 *   chapters' addresses (assignSlugStems)
 * @param {{pages: Record<string, {title, address, folder, isDerived}>, targets: Record<string, {owner, number, title, type}>}} o.references
 * @param {'view'|'edit'|'side'} o.mode - the reader's state; in View, to draw a change that was not drawn
 * @param {{text: string, html?: string}|null} [o.kept] - the change the page was opened with (readersChange), drawn or not
 * @param {boolean} [o.gone] - it had one, and was published anew
 * @param {() => (object|Promise<object>)} o.editorFactory - builds the editor adapter
 * @returns {Promise<void>} once the page is in its mode
 */
export async function editBuiltPage({ page, source, references, mode, kept = null, gone = false, editorFactory }) {
  const proc = getPipeline({ documentFontsCss: 'skip', katexCss: 'skip', dslMode: 'skip' });   // the page's head has the first two
  // The page stands where it was built: a name from `/` is written from there to the site's top (#625).
  const links = builtSiteLinks(references, (slug, stem) => {
    const to = references.pages[slug];
    if (slug === page.slug && page.chapter != null) return stem ? `${stem}.html` : coverFileOf(to);   // within this book
    return to ? `${page.up}${builtAddress(to, stem)}` || './' : null;
  }, page.settings, { top: page.up, ...(page.here ? { here: page.here } : {}) });   // a home page kept in a folder writes its names from the top to it
  const loaded = Object.fromEntries(Object.entries(source.files).map(([name, file]) => [name, typeof file === 'string' ? { content: file } : file]));
  const region = document.querySelector('.enscribe-site .content');
  const control = createModeControl({ corner: document.querySelector('.enscribe-shell-actions'), editorFactory, up: page.up, mode });
  // `here`: the folder the page's names are read in, from the site's top, as its build wrote it beside the source (#1060);
  // none from an older build.
  const book = { proc, masterName: source.main, loaded, trailing: source.trailing, here: source.folder ?? null };
  const addresses = new Map(source.chapters);
  const file = page.chapter == null ? source.main : fileOfChapter(addresses, page.chapter);   // the one whose source it shows
  const changes = pageChanges(textsIn(loaded), { tab: readersChange(page.mark), gone });
  if (kept) changes.texts.set(file, kept.text);
  const shown = { control, region, changes, undrawn: !!kept && kept.html === undefined, debounceMs: EDIT_DEBOUNCE_MS };   // the files a page shows stand beside it
  // Each draw is the built page's: what draws its diagrams comes after its words, as the website's shell brings it on the
  // built page, by the kinds of diagram the draw's compile found (ENSCRIBE_PAGE_DIAGRAMS; #298, #717; render-quality.md,
  // the static website's diagrams), for an article and for a view of a book alike.
  const finish = (html, diagrams) => html + buildWebsiteDslHead(diagrams);
  if (page.chapter == null) {
    // Each draw reads the page by the one reading (readPage; website.md, "One reading of a page"), from the files the page
    // was published with and the menu's text after its item, and writes its links by its run's own places (#920).
    await showSiteArticle({
      ...shown, file, proc, siteSettings: links.settings,
      render: (edited) => {
        const run = readPage(edited, {
          name: book.masterName, here: book.here, reader: filesInHand(loaded), pipelineFor: () => proc,
          data: { ...links.data(page.slug), [ENSCRIBE_LOADED_SOURCES]: loaded }, ...(book.trailing ? { trailing: book.trailing } : {}),
        });
        showRunLook(run.file);
        const html = String(run.proc.stringify(run.tree, run.file));
        return finish(html, run.file.data[ENSCRIBE_PAGE_DIAGRAMS] ?? []);
      },
    });
  } else {
    await liveBook({
      ...shown, ...book, source: source.files[source.main], pageSlug: page.slug, fileData: () => links.data(page.slug), finish, write: links.write, addresses, standing: page.chapter,
      cover: coverAt(references.pages[page.slug]),   // a chapter it gains is named as the build names one (#1125)
    }).edit();
  }
}

/**
 * Swap rendered document HTML into a live region and ACTIVATE its injected scripts.
 *
 * `innerHTML` never runs a `<script>` (HTML spec), so `executeAssets` re-creates each
 * injected script so it executes — the rails (scroll-spy, on-this-page), hover previews,
 * mermaid/abc, and paging. This is the ONE place a content-bearing region is swapped in
 * the live shells: every read/revisit swap that can carry scripts goes through here, so a
 * future mount path cannot reintroduce the "scripts dead after the swap" hole that left
 * book read, article read, and website revisits inert (#462; pass-map §3.1 items 4–6).
 * The `no-raw-content-swap` lint (browser-live-swap.test.js) enforces that no read-view
 * producer is assigned to `.innerHTML` directly.
 *
 * On a revisit the swap re-creates fresh DOM and this re-runs the region's inits. Those are
 * idempotent (mermaid re-renders, the rails re-observe), which is the point — the previous
 * visit's nodes are gone. It does not itself accumulate listeners: the rail scripts' own
 * lack of teardown is a separate, pre-existing concern (pass-map fragile list) that this
 * change brings book/article read to exact parity with the already-correct website-book
 * path — it does not make it worse.
 *
 * The addresses of the files the page shows and links to were written as the page was written, from where the page
 * stands (its run's ENSCRIBE_PAGE_PLACE; lib/page-addresses.js, #625): a website's page's behind its own folder (#352),
 * a one-file page's carried files as their bytes (#626). `executeAssets` is fire-and-forget with a swallowed
 * rejection, matching the edit-preview call sites — a failed external script load must not break the mount.
 *
 * @param {Element} region  the DOM region to swap
 * @param {string}  html    rendered document HTML (may carry `<script>` nodes)
 */
function swapLiveContent(region, html) {
  region.innerHTML = html;
  markUnbuiltPdfPictures(region);
  executeAssets(region).catch(() => {});
}

/**
 * A picture in PDF whose SVG no build has made (#907; delivery-modes.md, "A picture in PDF"): the engine in a browser
 * cannot make one, so where the page cannot load it, the mark of a picture that is not shown takes its place: the
 * picture's words, then what makes it shown, in a box the stylesheet draws. A one-file page carries the SVGs its build
 * made, and a live folder holds them: there each loads. The same words serve where a build ran without pdftocairo.
 */
function markUnbuiltPdfPictures(region) {
  for (const img of region.querySelectorAll('img[data-enscribe-pdf]')) {
    const mark = () => {
      const box = document.createElement('span');
      box.className = 'picture-not-shown';
      box.setAttribute('role', 'img');
      const words = img.getAttribute('alt') || img.getAttribute('data-enscribe-pdf');
      box.setAttribute('aria-label', words);
      box.textContent = `${words} — A picture in PDF: the page shows it once a build has made its SVG, with Poppler's pdftocairo.`;
      img.replaceWith(box);
    };
    if (img.complete && img.naturalWidth === 0 && img.getAttribute('src')) mark();
    else img.addEventListener('error', mark, { once: true });
  }
}

/** Where a page of a site is published, for a one-file copy of one of its pages (#824): its address, or a book's chapter. */
const publishedAt = (site, slug, stem = null) => {
  const page = site.references.pages[slug];
  return page ? new URL(builtAddress(page, stem), site.base).href : null;
};

/**
 * Where a built site's page, or one of its book's chapter pages, stands, from the site's top (spec-internal-links.md,
 * "Output URLs — a page stands where its file stands"): the page at its address (`guide/`, `notes/intro.html`, '' for
 * the home page), a chapter page in the page's folder. `to`: the page, as the site's references give it.
 */
function builtAddress(to, stem = null) {
  return stem ? `${addressOfPath(to.folder)}${stem}.html` : to.address;
}

/** The name a built site's book page keeps for its cover, which none of its chapters takes (#1125): the file its page
 *  stands at, by its place in the site's references (the build's pagePlace, which pageFileStem names), without `.html`.
 *  The built page's editor and a one-file copy of the page name the book's chapters with it, as the build did. */
const coverAt = (at) => (at ? at.file.replace(/\.html$/, '') : undefined);

/** A book's cover, from one of its chapter pages beside it: its file, `index.html` or, for a book written in a file of its
 *  own, that file's (`thesis.html`), as a web address. */
function coverFileOf(to) {
  return addressOfPath(to.file);
}

/**
 * What a page of a built site refers to in the others, from the site's references (`enscribe-references.json`: each
 * page's place and each target's): the run file's start (`data`), and `write`, which writes where a link to another
 * page leads as the address `pageAddress` gives. The editor on a built page (#719) and a one-file copy of a
 * page (#824) both read the site so, and both give the website's settings (by name, as they carry them), which the
 * page's run takes after its own as it did when the site was built. `place`: where the page stands, which its page writer writes each name's address from (#625).
 */
function builtSiteLinks(references, pageAddress, settings, place = {}) {
  const targets = new Map(Object.entries(references.targets));
  // Each page's places; a site built before they were written has none, and its links to places stay as they were.
  const places = new Map(Object.entries(references.places ?? {}).map(([slug, held]) => [slug, new Map(Object.entries(held))]));
  // The places the site's links name on each page (#915); a site built before they were written has none.
  const linkedPlaces = new Map(Object.entries(references.linked ?? {}).map(([slug, spellings]) => [slug, new Set(spellings)]));
  const siteSettings = new Map(Object.entries(settings));   // carried by name, in the page's JSON
  const site = siteLinks({
    seedRegistry: seedOf(targets), idToOwner: new Map([...targets].map(([id, t]) => [id, t.owner])), places, linkedPlaces, pageOf: (slug) => references.pages[slug],
    settings: siteSettings, placeOf: () => place,
  });
  // Each link to another page, and to a place on one, is written as the address `pageAddress` gives, where it is made: a
  // run's on its tree (siteLinks, `write`), a live book's lists as it draws them (buildLiveBook, `write`).
  const write = addressWriter(pageAddress);
  return { data: (slug) => site.data(slug, write), write, settings: siteSettings };
}

/**
 * What a page drawn in a browser from one file of its own starts its run with: a one-file page (#626), whose page writer
 * shows each file it carries from its bytes, and a one-file copy of a website's page (#824; delivery-modes.md §Mode:
 * Single-file), which carries where the site is published: its references to the site's pages lead there, as they lead
 * on the site itself, and so does a name of a file it does not carry, a name from `/` from the site's top (#625). Its own
 * routes stay its own. A live folder's page carries nothing, and stands at the live folder's top.
 * @param {object|null} site - the site a copy of one of its pages carries
 * @param {object|null} [files] - the files the page carries, by name
 * @returns {{data: () => object, settings: Map|null}} `data`: a fresh start for each run (a read-through registry is not
 *   shared between runs, compose-site.js), whose links the run writes on its tree by its own places (#920); `settings`:
 *   the website's settings a copy carries, which every reading of the page is given (none off a site)
 */
function linksOfCopy(site, files = null) {
  const carried = files ? { carried: files } : {};
  if (!site) return { data: () => ({ [ENSCRIBE_PAGE_PLACE]: carried }), settings: null };
  // The copy's names are written from the folder its page's files stand in on the published site: the page's own, or for a
  // home page kept in a folder of its own, that folder (`here`; spec-internal-links.md, "Output URLs").
  const at = site.references.pages[site.slug];
  const place = { ...carried, here: new URL(addressOfPath(at.here ?? at.folder), site.base).href, top: site.base };
  const links = builtSiteLinks(site.references, (slug, stem) => (slug === site.slug ? null : publishedAt(site, slug, stem)), site.settings, place);
  return { data: () => links.data(site.slug), settings: links.settings };
}

// #626: the reader of a one-file page — a carried file by its one name, as text; a URL from the web;
// any other name is not in the page (its read fails visibly, as a missing file's does). A live folder's page (#1050)
// gives `otherwise`, its reader of the folder: a name it does not hold is fetched as it always is.
function carriedFilesReader(files, otherwise = null) {
  const fromWeb = fetchReader();
  return async (src) => {
    const carried = files[src];
    if (!carried) {
      if (otherwise) return otherwise(src);
      if (isWebAddress(src)) return fromWeb(src);
      throw Object.assign(new Error(`"${src}" is not in this page`), { status: 404 });   // not found, as on the command line
    }
    const bin = atob(carried.b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
  };
}

/**
 * The ONE configurable live-shell entry (#213/#216): read↔edit from a HOST-side switch, dispatching
 * book ↔ article by the master's own `<meta type>`. Editability is a property of the DEPLOYMENT, not
 * the document — the same `.emd` is read-only when published and editable while authored, the
 * difference being WHERE it is served. And mechanically only the host can turn editing on: CodeMirror
 * loads host-side by design (#211, kept out of the engine bundle), so a document `<config>` flag
 * could not load it. So the switch lives here, where the editor is loaded — never in the document.
 *
 * With an `editorFactory` a page has the one control (#718): it opens in the reader's state (#765), and the factory is
 * called when that first needs the editor, so a reader who never edits never loads it. Without one it is read-only.
 *
 * The switch opens the page editing instead (one knob, two equivalent forms):
 *   - `options.edit` (explicit boolean) wins when provided — the testable core; else
 *   - the `data-enscribe-edit` attribute on the mount element (presence = on; `="false"`/`"off"`/
 *     `"0"` = off) — a declarative, per-mount, build.js-friendly knob with no global mutable state.
 *
 * DISPATCH (#216 / #246 S2c): the shell fetches the master ONCE, reads `<meta type>` (masterType), and
 * routes 3-way — a book → mountLiveBook (unchanged), a website → mountLiveWebsite (#246), else an
 * article → mountLiveArticle. All three receive the same `editorFactory`/`edit`/`editDebounceMs`. The detection is at
 * RUNTIME here, so the emitter that writes the shell stays pure and type-agnostic (no emit-time master
 * read): one emitted shell drives any kind of master, and a document that changes type never needs a re-emit.
 *
 * @param {string|Element} target - a CSS selector or the Element to mount into.
 * @param {string} url - the master's URL (relative to the page) — a book, website, or article master.
 * @param {object} [options] - mountLiveBook / mountLiveArticle options (see render()), plus the switch:
 * @param {boolean} [options.edit] - explicit edit flag; overrides the `data-enscribe-edit` attribute.
 * @param {() => (object|Promise<object>)} [options.editorFactory] - builds the editor adapter
 *   (#211: `mount(el,{value,onChange}) → {destroy?()}`), once, when the editor is first needed, so the host
 *   can lazy-load CodeMirror and a page that is only read never pulls it in.
 * @returns {Promise<Element>} the mounted element.
 */
// A live website holds each file at its own path (#1069, build-live.js): a page's file stands where the site's folder
// holds it. What heads the page's include chain (#630) is the name the static build gives the page master
// (static-website.js, `basename(resolvePageSource(…).sourcePath)`), the name its own files use for it: its file name for
// a page given as a file (`<item src=home.emd>` → `home.emd`, and `<item src=home>` when the site holds `home.emd`),
// `index.emd` for a page given as a folder (`<item src=bk>`). The live build says which, and the page's folder
// (mountLiveWebsite's `pages`, #1060).
const PAGE_MASTER_FILE = 'index.emd';
/**
 * The folder from the project's top that a page's include chain compares names from (#1060): '' for a page at its
 * document's top; for a one-file copy of a website's page (`site`), the folder the build wrote in the copy, and none in a
 * copy made before, whose chain compares names as written.
 */
const hereOfPage = (site) => (site ? site.folder ?? null : '');
/** The file a page is read from, as the site's main file names it: the `.emd` file it names, or a folder's `index.emd`. */
function pageFileName(pageSrc) {
  return String(pageSrc).endsWith('.emd') ? String(pageSrc) : `${pageSrc}/${PAGE_MASTER_FILE}`;
}

/**
 * Mount a multi-file WEBSITE master as a LIVE, `?page=`-routed site (#246 S2a). A website is
 * "the book with pages instead of chapters": persistent chrome (top bar / dropdowns / sidebar) over a
 * swapped content region, with a `?page=slug` History router (back/forward) in place of the book's hash
 * router. This slice handles EXTERNAL `<item src>` pages (inline `<item | Title>` body pages are a
 * documented follow-on).
 *
 * Composition is the SHARED browser-pure core composeSiteRegistry (#300/#320 — the SAME core the static
 * build calls): Pass 1 harvests the S1 nav model (the page list), then each external page is fetched FRESH
 * (base-relative) and numbered in its OWN native scope, merged into ONE site cross-reference registry — a book
 * page keeps BOOK numbering ("figure 2.1"), an article its own — so a cross-page `<xref>` resolves to the
 * target's native number, its href rewritten to `?page=owner#anchor`. (The page-scope flatten that once
 * assembled every page under a synthetic `<book>` was DELETED by #320; there is no flatten.)
 *
 * Each page is rendered natively (article → article, book → a book sub-view with its own `#hash` chapter
 * routing). With an `editorFactory` (or an `editor`) the bar holds the one control (#718), and a page whose source is
 * in hand can be edited: an article as ONE unit, a book PER-CHAPTER (the same machinery the standalone book
 * mount uses). Persistent chrome + a swapped content region: `route()` swaps
 * ONLY the content region, never `root`.
 *
 * @param {string|Element} target - a CSS selector or the Element to mount into.
 * @param {string} source - the website master's enscribe source (`<meta type=website>` + `<nav>`).
 * @param {object} [options] - pipeline options (see render()).
 * @returns {Promise<Element>} the mounted element (after the initial view renders).
 */
export async function mountLiveWebsite(target, source, options = {}) {
  // #246 S2c, #718: an `editorFactory` (or an `editor`) gives each page the one control — the CURRENT page
  // edits inside the persistent chrome (only [data-enscribe-content] holds the editor's frame). Without one,
  // the site is read-only.
  // `masterName` (the site master's own name, from the shell) heads no include chain here: each page
  // is assembled from its own page master, named by pageMasterName (#630).
  // `held`: the texts a website's live folder holds, by the address the pages name (#1066): every page's reader, and the
  // footer's, reads them before it fetches.
  const { editor = null, editorFactory, edit = !!editor, editDebounceMs, masterName: siteMasterName, pages = null, held = null, ...pipelineOptions } = options;
  // Where each page's include chain begins and what it compares names from, as the site's build has them (`enscribe-pages`,
  // #1060; emitLiveShell, pageReading): its main file's name (#630), and the folder its names are read in, from the
  // site's top. A live folder built without them gives what the page's `src` names (pageFileName).
  const pageMasterName = (src) => pages?.[src]?.main ?? pageFileName(src).split('/').pop();
  const pageFolder = (src) => pages?.[src]?.folder ?? dirOf(pageFileName(src));
  // Where the live copy holds a page's file (#1069): its folder and its name, from the live folder's top. With no page
  // list (a website mounted by a page the live build did not write), the file the page's `src` names: a `.emd` file as
  // named, any other name a folder's `index.emd`; a page a site holds as `<src>.emd` is then not found.
  const pagePath = (src) => (pages?.[src] ? [pageFolder(src), pageMasterName(src)].filter(Boolean).join('/') : pageFileName(src));
  const editable = !!editor || typeof editorFactory === 'function';
  const debounceMs = editDebounceMs ?? EDIT_DEBOUNCE_MS;
  const root = typeof target === 'string' ? document.querySelector(target) : target;
  if (!root) throw new Error(`mountLiveWebsite: target not found: ${String(target)}`);
  const proc = getPipeline(pipelineOptions);

  // Pass 1 (cheap — the master is just `<meta>` + `<nav>`): harvest the S1 nav model (page list).
  // Read the brand's icon and classes and the site-wide <footer src> off the master BEFORE runSync mutates it; the
  // brand's title is the one the run reads (ENSCRIBE_TITLE, below).
  const masterTree = proc.parse(source);
  // Recovered with its own text as it is read: a tag or an HTML block left open hides no page from the menu.
  proc.data('enscribeRecoverText')(masterTree, source);
  const masterChildren = masterTree.children ?? [];
  const metaNode = masterChildren.find((n) => isEnscribeTag(n, 'meta'));
  const footerSrc = siteFooterSource(masterChildren);   // the site's footer, its file (site-footer.js; #1052)
  const brandIcon = metaNode?.kwargs?.icon ?? null;
  const brandClasses = metaNode?.classes ?? [];   // #829: the <meta>'s classes go on the brand (`.logo`)
  // The site prints the messages of the runs that load it, once each (delivery-modes.md, "Live surfaces"; #995): its
  // menu's and its footer's now, and a page's the first time the page is drawn to be read (`tell`, below). Each run
  // file is named for the file it reads (`pageFileName`), so each line names the file it is about.
  const named = (name) => (name ? { path: name } : {});
  const navFile = new VFile({ ...named(siteMasterName), data: { [ENSCRIBE_SITE_MENU]: true } });   // a run file of its own (#973), read for its menu
  proc.runSync(masterTree, navFile);
  routeMessagesToConsole(navFile);
  // What the site says of itself goes on this run, its record, and is printed as it is said, each fact in the built site's
  // sentence and with its kind (sayOnSite; website.md, "What a site says of itself").
  const tellSite = (message) => routeMessagesToConsole({ messages: [message] });
  const saySite = sayOnSite({ record: navFile, told: tellSite });
  const navModel = navFile.data[ENSCRIBE_NAV_MODEL] ?? { entries: [] };
  // The site's name: its main file's title, or none, as the built site reads it (website.md, "Page head metadata"): the
  // bar shows it, and each page's tab says it after the page's name (siteTab).
  const siteTitle = navFile.data[ENSCRIBE_TITLE];
  /** A page's tab, as the built site frames it (siteTab): `name`, its name there, then the site's; `mayBeHome`: the view
   *  is the page itself (an article, a book's cover), the home page's when the page is. */
  const pageTab = (pd, name, mayBeHome) => siteTab(pageTabName(name, pd.p), siteTitle, mayBeHome && pd.p === home);
  // #246 S1.5: the left sidebar is a master opt-in (<config sidebar>), default OFF. The top bar is the
  // website's primary nav; the sidebar is a second surface a larger site asks for. Read off the master's
  // config (config-discovery populated it during the pass-1 runSync above), like the book's nav config.
  const showSidebar = readSettingBool(navFile, 'sidebar', null, false);
  // #443: the master's `<config theme-variant>` is the site-wide READ-MODE default — stamp it on the root
  // at mount, exactly as the STATIC website does server-side (static-website.js), so live≡static. Reading never changes
  // it per page — the master governs, and a page's own is said and not used (the reader-tier switch is the visitor's
  // local override on top).
  // The website's settings reach every page (master-document.md, "A website's settings reach its pages"): each read of
  // a page is given them, in both passes, and the one reader asks them after the page's own. The site's look is its main
  // file's, on every page, as on the built site (settings.md, "Read mode"; #993): light or dark on the root, the theme and
  // the width in the head. A page that sets its own has its own look in the head instead, from its draw (showRunLook).
  // Here the theme's <style> stands before the chrome's, where a built page has it after; no chrome stylesheet sets what
  // a theme sets (theming, "The chrome is the shell's, not the theme's"), so the order changes nothing.
  const siteSettings = navFile.data[ENSCRIBE_CONFIG];
  const siteTokens = documentTokensCss(navFile);
  applyDocumentThemeVariant(navFile);
  showTokens(siteTokens);
  const allPages = flattenNavPages(navModel.entries);
  // The menu read for its pages (menuPages), as the site's build reads it. A file is one page (spec-internal-links.md, "A
  // file is one page"): an item that names a page's file again, by the file the live page fetches (pagePath: from the
  // live build's page list, else the name as written), is not fetched; it takes the page's slug below, so its link in the
  // menu leads there. The home page (website.md, "The home page") is the page the site's own address shows, and the
  // site's name links to; its slug is read once each page's slug is settled, below. What the reading finds (the menu's
  // text after an item named again is not shown; two pages marked +homepage) is said on the site's record, at the item.
  const { again, home } = menuPages(allPages, (p) => (p.src == null || p.refused ? null : pagePath(p.src)), { record: navFile, told: tellSite });
  // #419: an inline `<item | Title>` page is the zero-length-splice case (master-document.md §"Scope note:
  // websites") — a legal page whose BODY is its content, in-hand, with no `src` to fetch. Each read of it is
  // readPage's of its body, as on the built site (readOnePage, below); its `fetched` entry short-circuits the fetch.

  // EAGER PRE-FETCH (the live #300, step 2 — #324). The composition core is SYNCHRONOUS but browser I/O is
  // async, so all fetching happens HERE, up front: every external page source, and for a BOOK page its
  // `<chapter src>` children too (loadAndAssembleMaster — the new fetch level, the #314 substance). For a
  // large site this is the eager-fetch cost: a later progressive/lazy-fill follow-up (noted, not solved here).
  const baseUrl = (typeof document !== 'undefined' && document.baseURI) || undefined;
  // A page's reader: a file its main file names is read next to it (#331, below), when the page is loaded and when a
  // file is named in its editor (#629).
  const pageReader = (pageSrc) => {
    const masterUrl = baseUrl ? new URL(pagePath(pageSrc), baseUrl) : undefined;
    const fetched = (childSrc) => fetchSourceText(childSrc, masterUrl);
    return held ? carriedFilesReader(held, fetched) : fetched;   // what the folder holds first (#1066)
  };
  // #405 (always-renders at website scale): each page settles INDEPENDENTLY — one bad page
  // must never take down the whole mount. A failed fetch/parse records {p, error}; the model
  // marks the slug as an error page, the router renders the shared failed-page view for it,
  // and every other page mounts normally.
  // #405: a page that cannot be loaded is said at its item, in the built site's sentence (pageFailed); the rest of the
  // site mounts. `reason` is what its failed page shows.
  const failedToLoad = (p, reason) => {
    saySite(pageFailed(reason), PAGE_NOT_READ, { place: p.place });
    return { p, error: reason };
  };
  const fetched = await Promise.all(allPages.filter((p) => !again.has(p)).map((p) => (async () => {
    if (p.src == null) return { p, inline: true };   // #419: an inline page's body is in-hand — nothing to fetch
    // A page named by a web address is not read (#1050): the website's step gave it the rule's sentence.
    if (p.refused) return failedToLoad(p, p.refused);
    // #1069: each file is held at its own path (build-live.js). Fetch the page's file there, and resolve the names it
    // writes (a book page's chapters among them) from its folder (`new URL(childSrc, pageUrl)`) via the
    // loadAndAssembleMaster `loadSource` seam — NOT against `document.baseURI`. Same `new URL(rel, base)` rule
    // everywhere; no fork in fetchSourceText. The page writer writes a page's `<img src>` behind its folder as the page
    // is written (#352), and a name from `/` from the live folder's top (#625).
    const masterPath = pagePath(p.src);
    const src = await fetchSourceText(masterPath, baseUrl);
    const srcTree = proc.parse(src);   // #426: one parse — the kind of page, and the structural gate
    // Recovered with its own text before the gate asks for its parts: a tag left open hides none (#1091).
    proc.data('enscribeRecoverText')(srcTree, src);
    const isBook = classifyDocType(srcTree).type === 'book';
    // A book page's chapter children are fetched up front; we cache the LOADED child sources (not an
    // assembled tree) and re-assemble a FRESH tree per use — runSync mutates the tree in place, and the
    // book is numbered TWICE (Phase 1 native, then Phase 2 over the seed), so a shared tree would bake
    // Phase 1's results (incl. unresolved cross-page cross-references) into Phase 2. Same as the static build, which
    // re-reads + re-assembles per phase. The children load MASTER-RELATIVE (the loadSource seam).
    // #424, #633: the files a page with parts puts together (a book's chapters, an article's includes) are fetched at
    // load, for the site's numbering (Phase 1), by the page's one reading in its loop. Its reader fetches only what
    // assembly asks for: a library or a table's data waits for the page's first show (#1070). It says nothing: the
    // page's messages are said once, by the read that shows it (delivery-modes.md, "Live surfaces").
    let loaded = null;
    if (hasMasterSrcEntries(srcTree)) {
      loaded = {};
      await readFetching({
        loaded, load: pageReader(p.src),
        read: (reader) => readPage(src, {
          name: pageMasterName(p.src), here: pageFolder(p.src),   // #630, #1060
          reader: { ...reader, ran: () => {} }, pipelineFor: () => proc, warn: () => {},
          data: { [ENSCRIBE_SITE_SETTINGS]: siteSettings },   // read as every read of a page is: in its website's mode too
        }),
        done: () => loaded,
      });
    }
    return { p, src, isBook, loaded };
  })().catch((err) => failedToLoad(p, pageNotRead(p.src, readFailureReason(err))))));
  // Each page as the site keeps it, before it is named: a page that failed to fetch or parse, a page written in the menu,
  // or a page and its source.
  const dirOfSrc = (s) => { const i = String(s).lastIndexOf('/'); return i < 0 ? '' : String(s).slice(0, i); };
  const loadedBySrc = new Map();               // a page's src → the files it read, and those its editor fetched since (#629)
  const pageData = fetched.map(({ p, src, isBook, loaded, error, inline }) => {
    // #405: a page that failed to fetch/parse becomes an ERROR PAGE in the model — its nav
    // entry stays (the universal shell keeps routing), the router renders the shared
    // failed-page view for its slug, and it is excluded from Phase-1 composition.
    if (error != null) return { p, isError: true, errorReason: error };
    // #419: an inline `<item | Title>` page — the zero-length-splice case. Its authored body IS its content (no source
    // file), isBook is false. Each read of it is readPage's of its body (website.md, "One reading of a page"). Its files
    // are read from the site's top, where its name (`<name>.emd`, as the menu names it, which no file has) stands, as on
    // the built site.
    if (inline) return { p, resolved: { sourcePath: `${p.slug}.emd`, pageDir: '' }, source: '', body: p.body ?? [], isBook: false, inline: true };
    loadedBySrc.set(p.src, loaded ?? {});   // every page's files, kept: what a read fetches later joins them (#629, #1070)
    // #404 marker 7 (live surface, as the static build): the menu's text after this page's item JOINS the page; each
    // read adds it (readPage: at an article's end, `trailing`; in a book's last chapter, `bookTrailing`, #433).
    // #433: a BOOK page's trailing interstitial (p.body) rides `bookTrailing` into the book assembly on
    // BOTH phases (composeSiteRegistry harvest + renderPageInto render), splicing into the last chapter —
    // the live mirror of the static path. No longer dropped/warned.
    const bookTrailing = isBook && p.body && p.body.length > 0 ? p.body : undefined;
    // `trailing`: the interstitial an ARTICLE page ends with, for a render of its edited source (#718).
    const trailing = !isBook && p.body && p.body.length > 0 ? p.body : undefined;
    return { p, resolved: { sourcePath: p.src, pageDir: dirOfSrc(p.src) }, source: src, isBook, bookTrailing, trailing };
  });

  // A page read once (readPage; website.md, "One reading of a page"): its main file, or its text in the menu, put together
  // from the files `reader` has, with the menu's text after its item, in the pipeline `pipe`. Every read of a page is
  // this one: Phase 1's, the reading draw's, the editor's.
  const readOnePage = (pd, { source = pd.source, reader, path, data, pipe = proc }) => {
    const src = pd.resolved.sourcePath;
    return readPage(pd.inline ? null : source, {
      name: pd.inline ? '' : pageMasterName(src),   // #630: the page's own name heads its include chain
      here: pageFolder(src),   // #1060
      path,
      reader,
      pipelineFor: () => pipe,
      ...(data ? { data } : {}),
      ...(pd.inline ? { body: pd.body } : { trailing: pd.isBook ? pd.bookTrailing : pd.trailing }),
    });
  };

  // PHASE 1 — each page read once, with no site data, from the files fetched for it at load (website.md, "One reading
  // of a page"); a read that fails is said under the page's name, once the pages are named, and adds nothing. The runs
  // are held on no page: they are let go once the site's records are kept from them, below.
  const runs = new Map();
  const readFailed = new Map();
  for (const pd of pageData) {
    if (pd.isError) continue;
    const loaded = loadedBySrc.get(pd.resolved.sourcePath) ?? {};
    try {
      runs.set(pd, readOnePage(pd, {
        reader: filesInHand(loaded), path: pd.resolved.sourcePath, data: { [ENSCRIBE_SITE_SETTINGS]: siteSettings, [ENSCRIBE_LOADED_SOURCES]: loaded },
        pipe: getPipeline({ ...pipelineOptions, assetsDir: pd.resolved.pageDir }),
      }));
    } catch (err) { readFailed.set(pd, err); }
  }
  // SLUG IDENTITY (#318; website.md, "Page identity"): every page named from its run, by the one namer the built site
  // asks too (settlePageNames): its `<meta slug>`, else its title, else its label in the menu, else its file's name; a
  // page written in the menu, or one that failed, by its label. The nav model's entries take the names, so the chrome's
  // links and the router key on them, and each item that names a page's file again takes its page's. What the namer
  // finds is said on the site's record, the main file's run, printed as a run's messages are, naming the page's file.
  const names = settlePageNames(pageData.map((pd) => {
    const ownFile = !pd.isError && !pd.inline;
    return { entry: pd.p, run: ownFile ? runs.get(pd)?.file ?? null : null, file: ownFile ? pagePath(pd.p.src) : null };
  }), { again, record: navFile, told: tellSite });
  pageData.forEach((pd, i) => {
    // title + isDerived back the authored `<a {slug}>` auto-label + derived-slug warning (#318), the same as on the
    // built site: the page's name where a name is needed; a name not from a `<meta slug>` is derived, a failed page's
    // is not said to be (the built site keeps no word of one).
    Object.assign(pd, { slug: names[i].slug, title: names[i].title, ...(pd.isError ? {} : { isDerived: !names[i].pinned }) });
    if (readFailed.has(pd)) saySite(notNumbered(pd.slug, readFailed.get(pd)), NOT_NUMBERED);
  });

  // Then each page's records are kept under its name, and MERGED into one site cross-reference registry + the
  // read-through seed: the SAME browser-pure composition core the static build calls (master-document/compose-site.js,
  // #324 step 1). A book's cover keeps the name its page's own file is built at (pageFileStem), so its chapters are
  // named as on the built site (#1125); the rest of the live owner→URL is the owner KEY (?page=slug), not a path.
  const coverOf = (pd) => pageFileStem(pageMasterName(pd.resolved.sourcePath), pd.p === home);
  const { idToOwner, places, linkedPlaces, seedRegistry } = composeSiteRegistry({
    pages: pageData.filter((pd) => !pd.isError).map((pd) => ({ ...pd, run: runs.get(pd) })),
    pageAt: (pd) => ({ folder: '', file: `${coverOf(pd)}.html` }),
    say: saySite,
  });
  runs.clear();   // the records are kept: no first reading of a page stays while the site is shown
  const homeSlug = home?.slug ?? null;
  const pageBySlug = new Map(pageData.map((pd) => [pd.slug, pd]));

  // Each page is drawn at the live folder's top, and its files stand at their own paths there, its own beside its file
  // (build-live.js, #1069): its page writer writes a name behind the page's folder, and a name from `/` from the top
  // (#352, #625). A page written in the main file names its files from the site's top.
  const links = siteLinks({ seedRegistry, idToOwner, places, linkedPlaces, pageOf: (slug) => pageBySlug.get(slug), settings: siteSettings,
    placeOf: (slug) => { const pd = pageBySlug.get(slug); return { here: pd && !pd.inline ? pageFolder(pd.resolved.sourcePath) : '' }; } });
  // Resolve `?page=` → a page (empty → the home page; unknown → not-found).
  const resolvePage = (search) => {
    const requested = new URLSearchParams(search || '').get('page');
    if (!requested) return { slug: homeSlug, notFound: false };
    return pageBySlug.has(requested) ? { slug: requested, notFound: false } : { slug: requested, notFound: true };
  };

  // The site-wide <footer src>, made by the one maker every surface asks (makeFooter, site-footer.js; master-document.md,
  // the footer's line; #1052): read ONCE (base-relative), rendered OUTSIDE the content region so it survives a page swap.
  // This page gives it the fetch to read with, the site's links, and the site's record (the main file's run) to say a
  // footer not shown on; what the footer holds of a page is said with its run's messages. Read as a page with no menu
  // text (readPage; website.md, "One reading of a page"), inside the loop, so the files it names are fetched first and
  // its includes are followed (#1076), with the site's links, as a page's run has them, and its names read in its own
  // folder, where the live folder holds its files (build-live.js): every page stands at the live folder's top, so one
  // footer serves them all (#1062).
  let footerHtml = '';
  if (footerSrc) {
    const footerLoaded = {};
    footerHtml = await makeFooter({
      src: footerSrc,
      readText: (src) => fetchSourceText(src, baseUrl),
      readWith: (text) => {
        // Its folder, where a name it writes is read: from the site's top for a name from `/`, as fetchSourceText reads
        // it. Worked out here, once the maker has asked whether the site reads the footer at all.
        const footerUrl = baseUrl ? new URL(fromTheTop(footerSrc) ? footerSrc.slice(1) : footerSrc, baseUrl) : undefined;
        return readFetching({
          loaded: footerLoaded, load: held ? carriedFilesReader(held, (child) => fetchSourceText(child, footerUrl)) : (child) => fetchSourceText(child, footerUrl),
          read: (reader) => readPage(text, {
            name: footerSrc.split('/').pop(), here: footerFolderOf(footerSrc).replace(/\/$/, ''), path: footerSrc, reader, pipelineFor: () => proc,
            data: { ...links.data('the footer'), [ENSCRIBE_PAGE_PLACE]: { here: footerFolderOf(footerSrc) }, [ENSCRIBE_LOADED_SOURCES]: footerLoaded },
          }),
          done: (run) => run,
        });
      },
      // #405: a footer not shown degrades VISIBLY in its slot, and is said on the site's record, printed as its run's are.
      say: (sentence) => saySite(sentence, FOOTER_NOT_SHOWN),
      ran: routeMessagesToConsole,
    });
  }

  // Persistent shell built ONCE from the nav TREE (with groups): the top bar (brand + nav, a
  // <nav-group> → a dropdown), the sidebar (the full tree via buildList), and the footer.
  // route() swaps ONLY `[data-enscribe-content]`, so the chrome survives every page swap.
  injectWebsiteNavStyles();
  // Converge the live shell onto the STATIC website shell: inject the static `.content` region CSS
  // (page-parts/website-shell.css) so a live page's content lays out identically — a bare article constrained to
  // the reading column, a book/config-toc page carrying its OWN layout untouched. The shell is now
  // nav + content (the page owns its layout); no shell rail, no content-column grid. Idempotent (id).
  if (typeof document !== 'undefined' && !document.getElementById('enscribe-website-shell-style')) {
    const s = document.createElement('style');
    s.id = 'enscribe-website-shell-style';
    s.textContent = pagePart('website-shell.css');
    document.head.appendChild(s);
  }
  // The icon's address from the live folder's top, where the page stands and the main file names it (#625).
  const brand = { title: siteTitle, icon: brandIcon && pageAddressOf(brandIcon), homeSlug, classes: brandClasses };
  // #392 chrome corner (the live SPA): the one control (#718) when the site can be edited, the GitHub mark
  // when the master carries `<config repo=…>`, and the gear. The controls stand in the persistent chrome; each
  // page it shows has an editor or has none (control.show, below).
  const repoUrl = settingAt(navFile, 'repo') ?? null;
  root.innerHTML = composeWebsiteShell({
    topBar: buildWebsiteTopBar(brand, navModel.entries, buildShellActions({ modes: editable, repoUrl, settings: true })),
    sidebar: showSidebar ? buildWebsiteSidebar(navModel.entries) : '',
    footer: footerHtml,
  });
  const corner = root.querySelector('.enscribe-shell-actions');
  const control = editable ? createModeControl({ corner, editorFactory, mode: readersState().atLoad(edit), editor }) : null;
  if (root.classList && typeof root.classList.add === 'function') root.classList.add('enscribe-site');
  // The top-bar dropdown opens natively (<details>/<summary>); wire its script — the hover, and the closing on
  // outside-click + Escape — once for the persistent chrome. Document-level + idempotent, so it stays live
  // across every content swap and never double-binds (the static shell gets the same via WEBSITE_DROPDOWN_JS).
  bindWebsiteDropdowns();
  bindSettingsPanel();   // #430: the reader-tier gear (settings live on documentElement → survive page swaps)
  bindBarHeight();   // #782: the persistent bar's height, measured, for the scroll padding and the rails (the static shell runs BAR_HEIGHT_JS)
  const contentRegion = root.querySelector('[data-enscribe-content]');

  // Per-page render (website.md Phase 2, lazy). An ARTICLE page renders its source over a FRESH read-through
  // seed (its own numbering shadows; a cross-page anchor reads the merged registry's NATIVE number), cached
  // (hash-independent). A BOOK page renders as a native book SUB-VIEW (#314): the book read over the seed
  // (readOnePage) → buildLiveBook → render the chapter/cover the `?chapter=` selects (resolveRoute),
  // each chapter cached. Every content swap re-activates its scripts via swapLiveContent (innerHTML
  // does not run <script>); the HTML string is cached, never the live (script-activated) DOM (#462).
  const articleCache = new Map();              // slug → an article's source, and what it was last rendered as (hash-independent)
  const told = new Set();                      // the pages whose messages the console has: each is told once (#995)
  const tell = (slug, file) => { if (!told.has(slug)) { told.add(slug); routeMessagesToConsole(file); } };
  // What writing a book page's chapter says (liveBook's `said`), each message once a page, however often it is shown.
  const toldLines = new Set();
  const tellMore = (slug, messages) => routeMessagesToConsole({ messages: messages.filter((m) => {
    const line = `${slug}\u0000${formatDiagnostic(m)}`;
    return toldLines.has(line) ? false : toldLines.add(line);
  }) });
  const changesOf = new Map();                 // slug → the reader's changes of that page (#469)
  // The site's one store of edited texts (#1095; master-document.md, "The editors"): an edit made on one page shows on
  // every page that reads the edited file. `edits` counts them, so a page's kept draw is read again after one.
  const siteTexts = new Map();
  let edits = 0;
  // A page's reader that reads an edited text first, by any of the file's names, then the files it has.
  const withEdits = (reader, here) => ({ ...reader, readFile: (name) => editedText(siteTexts, name, here) ?? reader.readFile(name) });
  let currentBook = null;                      // the active page's liveBook, when it is a book

  const changesFor = (slug, published, here, { own = [], reads = () => [] } = {}) => {
    if (!changesOf.has(slug)) changesOf.set(slug, pageChanges(published, { store: siteTexts, here, own, reads, onSet: () => { edits += 1; } }));
    return changesOf.get(slug);
  };

  // Each change of page counts (route): a read that ends after the reader has left its page shows nothing.
  let draws = 0;

  const renderArticleInto = (pd) => {
    const src = pd.resolved.sourcePath;
    // The page's files: kept, so that a file a read or its editor fetches stays read (#629, #1070).
    if (!loadedBySrc.has(src)) loadedBySrc.set(src, {});
    const loaded = loadedBySrc.get(src);
    // A page written in the main file names its messages by that file's name.
    const path = pd.inline ? siteMasterName : pagePath(src);
    // A read of the page (readOnePage) with what `reader` has: the files fetched so far, a reading draw's and the editor's
    // alike. Each read shows the page's look in the head (showRunLook) and keeps it with the page, for a draw from the cache.
    const draw = (source, reader) => {
      const run = readOnePage(pd, { source, reader: withEdits(reader, pageFolder(src)), path, data: { ...links.data(pd.slug), [ENSCRIBE_LOADED_SOURCES]: loaded } });
      const html = String(run.proc.stringify(run.tree, run.file));   // its links written by its run's own places (#920; siteLinks)
      if (!reader.lacks?.()) pd.reads = partsRead(run.file);   // what it put together, which its status asks of (#1095)
      const tokens = documentTokensCss(run.file);
      showTokens(tokens);
      return { html, tokens, run: run.file };
    };
    // Read and edited alike, so the page a reader comes back to is the page they left. A render is of its source and
    // of the files in hand: one fetched since (#629), or an edit made on any page (#1095), makes it again. A read that
    // lacked a file is not kept, and only a
    // read that lacked nothing is given to `said`: a reading draw prints that run's messages (delivery-modes.md, "Live
    // surfaces"), once.
    const render = (source, reader = filesInHand(loaded), said) => {
      const files = Object.keys(loaded).length;
      const kept = articleCache.get(pd.slug);
      if (kept && kept.source === source && kept.files === files && kept.edits === edits) { showTokens(kept.tokens); return kept.html; }
      const { html, tokens, run } = draw(source, reader);
      if (!reader.lacks?.()) { articleCache.set(pd.slug, { source, files, edits, html, tokens }); said?.(run); }
      return html;
    };
    const file = pageMasterName(src);
    // The page's own text and its parts' as the site has them: an edit made on any page first (#1095).
    const changes = changesFor(pd.slug, (f) => (f === file ? pd.source : textsIn(loaded)(f)), pageFolder(src), { own: pd.inline ? [] : [file], reads: () => pd.reads ?? [] });
    const reading = { loaded, load: pageReader(src) };
    const edited = changes.any();
    const drawn = draws;
    // The page is read when it is shown (website.md, "One reading of a page"; way B): what the read lacks, a part, a
    // library, a table's data, is fetched first, and the page is shown once nothing is missing (#1070). A page read
    // with a change in it is read the same way, and prints nothing (an edited page's draws are the editor's).
    // #462: swap AND activate on EVERY visit: innerHTML re-creates fresh (inert) script nodes on every revisit, so the
    // page's scripts are run again each time. The page's run wrote its files' addresses behind its own folder already
    // (#352, #625: siteLinks' placeOf).
    return readFetching({
      ...reading,
      current: () => draws === drawn,
      read: (reader) => (edited ? htmlOf((source) => render(source, reader, (run) => tell(pd.slug, run)), changes.textOf(file)) : render(pd.source, reader, (run) => tell(pd.slug, run))),
      done: (html) => {
        swapLiveContent(contentRegion, html);
        return showArticle();
      },
    });
    function showArticle() {
      // No shell on-this-page rail (maintainer decision): the article owns its layout. A `<config toc>`
      // article renders its OWN contents rail inside the content (exactly as the static site does); a
      // no-config-toc article has no ToC. The shell renders only the nav bar + this content slot.
      if (!control) return undefined;
      // A page written inside the main file has no source of its own to show (#718).
      if (pd.inline) return control.show({});
      return showSiteArticle({
        control, region: contentRegion, proc, file, changes, render, reading, siteSettings,
        debounceMs,
        strictMode: runStrictMode(proc),
      });
    }
  };

  const renderPageInto = (pd) => {
    currentBook = null;
    if (!pd.isBook) return renderArticleInto(pd);
    // A book page is the same live book that stands alone, with what a site adds: the numbers of its other pages
    // (the read-through SEED, so an OUTBOUND cross-page `<xref>` resolves to the target's native number), its authored
    // `<a {slug}>` links (#318), and the interstitial (#433) that joins the last chapter. It is assembled and
    // numbered here on a FRESH tree, not Phase 1's. Its links are fully qualified, `?page=<slug>&chapter=…`.
    const src = pd.resolved.sourcePath;
    if (!loadedBySrc.has(src)) loadedBySrc.set(src, {});
    const loaded = loadedBySrc.get(src);
    const fileData = () => links.data(pd.slug);
    const drawn = draws;
    // The book is read each time its page is shown, its chapters with it (website.md, "One reading of a page"): what
    // the read lacks, a chapter, a library, a table's data, is fetched first; a chapter the reader turns to while the
    // book is shown reads nothing more.
    return readFetching({
      loaded, load: pageReader(src), current: () => draws === drawn,
      read: (reader) => readOnePage(pd, { reader: withEdits(reader, pageFolder(src)), path: pagePath(src), data: { ...fileData(), [ENSCRIBE_LOADED_SOURCES]: loaded } }),   // #973; an edit made on any page first (#1095)
      done: ({ tree: numbered, file }) => {
        pd.reads = partsRead(file);   // its chapters and parts, which its status asks of (#1095)
        showRunLook(file);   // the book's look in the head, as on the built site
        const firstShown = !told.has(pd.slug);
        tell(pd.slug, file);   // the book's reading of its whole text, the first time the page is shown (#995)
        currentBook = liveBook({
          region: contentRegion, proc, source: pd.source, masterName: pageMasterName(src),
          numbered, file, loaded, load: pageReader(src), here: pageFolder(src), changes: changesFor(pd.slug, textsIn(loaded), pageFolder(src), { reads: () => pd.reads ?? [] }),
          control, debounceMs,
          pageSlug: pd.slug, fileData, trailing: pd.bookTrailing,
          cover: coverOf(pd),   // its chapters named as Phase 1 named them (#1125)
          said: (messages) => tellMore(pd.slug, messages),
          // The tab, as the built site frames each book page's: the view's name, then the site's (only a home book's
          // cover is the home page's).
          tabOf: (part, bookTitle, { notFound = false } = {}) => (notFound ? siteTab(NOT_FOUND_TAB, siteTitle, false) : pageTab(pd, bookPageTab(part, bookTitle), !part)),
        });
        if (firstShown) sayCutNamesOnce(file);
        // #420: the conditional book-nav CSS, as the standalone mount injects it. Idempotent-update: navigating between
        // books with different nav configs refreshes the one style element.
        injectBookNavStyles(currentBook.bookNav);
        return currentBook.route();
      },
    });
  };

  let currentSlug = null;
  const route = ({ followed = false } = {}) => {
    const dest = resolvePage((typeof location !== 'undefined' && location.search) || '');
    const { slug } = dest;
    let shown;                                                     // resolves once the page is in its mode (#718)
    const another = slug !== currentSlug;
    if (another) {
      draws += 1;                                                  // a read still on its way for the page left shows nothing
      currentBook = null;                                          // leaving any prior page (book or article)
      showTokens(siteTokens);                                      // the site's look, until the page's draw shows its own
      const pd = pageBySlug.get(slug);
      if (dest.notFound || slug == null || pd?.isError) {
        // Nothing of the reader's to show, so nothing to edit: the not-found view; an empty site; #405: the page
        // exists but failed to load — the graceful failed-page view, this page only.
        contentRegion.innerHTML = dest.notFound ? renderNotFoundView(slug, { homeSlug })
          : slug == null ? ''
            : pageErrorViewHtml(slug, pd.errorReason, homeSlug ? `?page=${homeSlug}` : '');
        // The tab: the live site's "page not found" view's, or a failed page's, as the built site's failed page has it.
        if (slug != null && typeof document !== 'undefined') {
          document.title = dest.notFound ? siteTab(NOT_FOUND_TAB, siteTitle, false) : pageTab(pd, pd.p.ownTitle, true);
        }
        shown = control?.show({});
      } else {
        // An article's tab is its page's name, as the built page's (a book's view names itself: liveBook's tabOf).
        if (!pd.isBook && typeof document !== 'undefined') document.title = pageTab(pd, pd.p.ownTitle, true);
        // Render the page NATIVELY — an article as an article, a book as a book sub-view (#314). The
        // render helpers own executeAssets + the page's own layout (a book carries its own rail), and give
        // the control the page's editor, which it opens when the reader is editing.
        shown = renderPageInto(pd);
      }
      currentSlug = slug;
      // move aria-current to the active page in the (persistent) chrome — no rebuild.
      setActivePage(root, dest.notFound ? null : slug);
    } else if (currentBook) {
      // SAME book page: the `?chapter=` and/or `#section` changed → the book's own router reads both from the URL.
      shown = currentBook.route({ followed });
    }
    // An ARTICLE `?page=…#anchor` deep-link scrolls here, once the page is shown (a read that fetched first shows it
    // later); a BOOK page scrolls to its section anchor inside its own router once the chapter mounts. On the same
    // article the router goes to the place only for a link it followed: the browser scrolls to a section a plain link
    // names, and keeps each entry's place on Back and Forward (#963).
    const routed = draws;   // a read the reader has left by the time it is shown moves nothing
    if (typeof shown?.then === 'function') return shown.then((done) => { if (draws === routed && !currentBook) goToAddress(control); return done; });
    if (!currentBook) goOnAddress(control, another || followed);
    return shown;
  };

  // The rider: a dropdown item is a `?page=` link INSIDE the open `<details>` panel, so the outside-click /
  // Escape dismissal (bindWebsiteDropdowns) correctly does NOT fire on it — close any open nav dropdown
  // after a route nav so picking an item navigates AND closes the panel. (Static is moot: a full reload
  // resets the dropdown.) Single dismissal action, shared by every query-nav click via bindRouteNav.
  const closeOpenDropdowns = () => {
    if (typeof document === 'undefined') return;
    // A list the hover opened carries data-hover-open (bindWebsiteDropdowns): it goes with the open state.
    document.querySelectorAll('details.enscribe-site-dropdown[open]').forEach((d) => { d.removeAttribute('open'); d.removeAttribute('data-hover-open'); });
    // An open folded menu folds by its own button, as a reader folds it (bindWebsiteDropdowns; #1065): every page the
    // reader goes to, from the menu, the site's name, the sidebar, a link in the page or Back.
    document.querySelectorAll('.enscribe-site-header[data-menu-open] .enscribe-site-menu-toggle').forEach((t) => t.click());
  };

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('popstate', () => { closeOpenDropdowns(); route(); });   // back/forward — pushState does NOT fire popstate
    // hashchange: an address whose page stays (a `#anchor` link, Back, Forward): the browser keeps the place; the
    // router notes it for a page out of sight (goOnAddress).
    window.addEventListener('hashchange', () => route());
    // Delegated internal nav: any `?…` route link (a `?page=` page link, a `?page=…&chapter=…` chapter route,
    // a cross-page/cross-chapter cross-reference) → pushState (preserving &edit) + route. The shared bindRouteNav owns the
    // merge; the rider closes an open dropdown after the nav.
    bindRouteNav(root, route, closeOpenDropdowns);
  }

  // Initial deep-link: normalize the URL with replaceState (no duplicate history entry), then render.
  if (typeof history !== 'undefined' && typeof history.replaceState === 'function') {
    const init = resolvePage((typeof location !== 'undefined' && location.search) || '');
    const params = new URLSearchParams((typeof location !== 'undefined' && location.search) || '');
    if (init.slug != null) {
      params.set('page', init.slug);
      history.replaceState(null, '', `?${params}${(typeof location !== 'undefined' && location.hash) || ''}`);
    }
  }
  await route();                                    // initial render from the current ?page=
  return root;
}

export async function mountLiveShell(target, url, options = {}) {
  // The SERVED Live entry: fetch the master ONCE, then mount it via the shared dispatch below. The
  // single-file mode (embedded content) skips the fetch — it reads its carried source and calls
  // `mountLiveDocument` directly. One dispatch, two source providers (fetch here; embedded there).
  const source = await fetchMasterSource(url, 'mountLiveShell');
  // #630: the master's own name (the path it was fetched by, relative to the page — the base its
  // children resolve against) heads the include chain, as the command line's `basename(path)` does.
  return mountLiveDocument(target, source, { masterName: url, ...options });
}

/**
 * Mount a master document from SOURCE ALREADY IN HAND — the read-from-provided-source entry that does
 * NOT fetch the master. The shared core `mountLiveShell` delegates to after its fetch, and the entry
 * the single-file shell calls with the `.emd` it carries embedded (a `<template>` it reads at mount).
 * The 3-way `<meta type>` dispatch and the #213 edit switch are identical to the served path — only
 * WHERE the master source comes from differs (the source-provider seam: fetch vs embedded).
 *
 * @param {string|Element} target - a CSS selector or the Element to mount into.
 * @param {string} source - the master document's enscribe source (already read; not a URL).
 * @param {object} [options] - mountLiveShell options (edit switch, editorFactory, pipeline options).
 * @returns {Promise<Element>} the mounted element.
 */
export async function mountLiveDocument(target, source, options = {}) {
  // `pages`: a live website's page files, from its shell (emitLiveShell, #1060); for the website's mount only.
  const { edit: asked, editorFactory, editDebounceMs, masterName, files = null, held = null, site = null, pages = null, ...pipelineOptions } = options;
  const el = typeof target === 'string'
    ? (typeof document !== 'undefined' ? document.querySelector(target) : null)
    : target;
  const edit = asked !== undefined ? !!asked : editAttrOn(el);
  const editable = typeof editorFactory === 'function';
  if (edit && !editable) {
    throw new Error('mountLiveDocument: editing is on but no `editorFactory` was provided to build/load the editor');
  }
  // #351 — the SAVE context of a single-file vessel. The embedded-source `<template id="enscribe-source">`
  // is present ONLY in emitSingleFileShell's output (a served shell fetches its master instead), so it is
  // the definitive "this is a self-contained, saveable single-file document" signal. Keep a copy of the page's
  // tree NOW — before the render fills `#enscribe-book-root` — so SAVE reuses the exact pristine structure
  // (its asset-delivery mode preserved) and swaps ONLY the embedded source, whenever the reader starts to
  // edit. Only an article single-file is editable (editable ⟺ self-contained ⟺ no `<… src>` children; a
  // book's edit loop is a per-`<chapter src>` source map, which a self-contained file has none of), so only
  // the article branch receives it.
  const pristine = (editable && typeof document !== 'undefined' && document.getElementById('enscribe-source'))
    ? document.documentElement.cloneNode(true)
    : null;
  const proc = getPipeline(pipelineOptions);
  const type = masterType(proc, source);
  const mountOptions = { ...pipelineOptions, editorFactory, edit, editDebounceMs, masterName };
  // #626: a one-file page passes the files it carries; its reader reads them, and its display pass shows
  // its pictures from them (delivery-modes.md §Mode: Single-file). A website's pages are not carried. A live folder
  // passes the texts its build fetched (#1050, "What a page carries"): its reader reads a held name first, and fetches
  // any other from the folder, as it always does.
  const carried = { ...(files && { files, loadSource: carriedFilesReader(files) }),
    ...(held && !files && { loadSource: carriedFilesReader(held, fetchReader()) }), ...(site && { site }) };
  // #392: standalone shells (article/book — no top bar) get the FLOATING chrome corner (the website type
  // renders the corner inside its own top bar instead). #430: first honor the document's <config
  // theme-variant> default on the root (the live variant-drop fix) so the corner's bindSettingsPanel captures
  // it as the document default the reader tier falls back to.
  if (type !== 'website') {
    // A live standalone book's views, as an article's render, carry their theme themselves (chapterPage; book-navigation.md,
    // "What a chapter's page carries").
    // #824: a one-file copy of a website's page looks as the page does on the site: it is read with the website's
    // settings after its own, as every run of the copy is (linksOfCopy), so its root has the site's light or dark, and its
    // head the page's look, its own theme and width, else the site's (reply 77). An edit of an article's copy shows its
    // look again at each draw (showRunLook).
    const run = readMasterRun(proc, source, linksOfCopy(site).data());
    applyDocumentThemeVariant(run);
    if (site) showRunLook(run);
    // An article that can be edited gets its corner from its own mount, with the control (standaloneControl), and
    // so does a book; a page that cannot has the gear alone. The gear's document tier is an article's: a BOOK is
    // deliberately excluded on BOTH surfaces, and this narrowing is kept on purpose: a book's live loop edits its
    // <chapter src> files, while the theme lives in the MASTER <config> — which is not in any editor buffer, so a
    // theme rewrite would either target a chapter file (wrong) or the unseen master, breaking the tier's whole
    // point (the author watching `<config theme=…>` appear in the source pane). Editing a book's theme is a
    // master-<config> affordance the per-chapter loop doesn't offer — a follow-on (#468), not this wiring.
    if (!editable) injectFloatingShellActions();
  }
  const mounted = await (type === 'book' ? mountLiveBook(target, source, { ...mountOptions, ...carried })
    : type === 'website' ? mountLiveWebsite(target, source, { ...mountOptions, pages, held })
    : mountLiveArticle(target, source, { ...mountOptions, ...carried, pristine }));
  // A one-file copy of a website's page shows the site's footer under the page, as the built page does (the design's
  // question 2, reply 70).
  if (site?.footer && type !== 'website') await showCopyFooter(mounted, site, files, proc);
  return mounted;
}

/**
 * The site's footer in a one-file copy of one of its pages (delivery-modes.md, "A page of a website, as one file"): read
 * as a page with no menu text, by the one reading (readPage; website.md, "One reading of a page"), from the files the copy
 * carries, each under its name from the site's top (`/footer.emd`, `/credits.emd`), as the copy's build carries them; and
 * drawn under the page, where the built page has it. A footer that cannot be read shows the footer's marker, said once.
 * @param {Element} root - the page's element
 * @param {object} site - the site the copy carries: its `footer` is the footer's file as the site's main file names it
 * @param {object} files - the files the copy carries
 * @param {object} proc - the copy's pipeline
 */
async function showCopyFooter(root, site, files, proc) {
  // The footer's styles are the site's (the built page's shell holds them).
  injectWebsiteNavStyles();
  const folder = footerFolderOf(site.footer).replace(/\/$/, '');   // its folder from the site's top
  // A file the footer names, by the name the copy carries it under: from the site's top; a web address as it is.
  const fromTheSite = (name, here) => (isWebAddress(name) ? name : `/${pathFromTheTop(name, here)}`);
  const read = carriedFilesReader(files ?? {});
  const links = linksOfCopy(site, files);
  // What the copy says of the site's footer (its own record, delivery-modes.md, "Diagnostics"), printed as a run's are.
  const record = new VFile();
  const footerLoaded = {};
  // Made by the one maker every surface asks (makeFooter, site-footer.js), from the files the copy carries.
  const html = await makeFooter({
    src: site.footer,
    readText: (src) => read(fromTheSite(src, '')),
    readWith: (text) => {
      // Where the footer stands on the published site, which its page writer writes its names from, as the built page's
      // footer is written (`here`, its folder; `top`, the site's), with the files the copy carries read by the footer's
      // own names. Worked out here, once the maker has asked whether the site reads the footer at all.
      const carried = new Proxy({}, { get: (_, name) => (typeof name === 'string' ? files?.[fromTheSite(name, folder)] : undefined) });
      const place = { carried, here: new URL(footerFolderOf(site.footer), site.base).href, top: site.base };
      return readFetching({
        loaded: footerLoaded, load: (name) => read(fromTheSite(name, folder)),
        read: (reader) => readPage(text, {
          name: site.footer.split('/').pop(), here: folder, path: site.footer, reader, pipelineFor: () => proc,
          data: { ...links.data(), [ENSCRIBE_PAGE_PLACE]: place, [ENSCRIBE_LOADED_SOURCES]: footerLoaded },
        }),
        done: (got) => got,
      });
    },
    say: (sentence) => sayOnSite({ record, told: (message) => routeMessagesToConsole({ messages: [message] }) })(sentence, FOOTER_NOT_SHOWN),
    ran: routeMessagesToConsole,
  });
  root.insertAdjacentHTML('afterend', html);
}

/**
 * Render enscribe source and write it into a DOM element.
 *
 * @param {string|Element} target - a CSS selector or an Element to fill.
 * @param {string} source - enscribe/markdown source text.
 * @param {object} [options] - pipeline options (see render()).
 * @returns {Element} The element that was written into.
 *
 * LIMITATION (Phase 14 Slice 1): the rendered HTML is assigned via innerHTML,
 * which the HTML spec deliberately prevents from executing any injected
 * <script> elements. So the hover-preview init script and any DSL (mermaid/abc)
 * activation scripts emitted into the fragment will NOT run automatically here.
 * To make an interactive document live, call executeAssets(el) AFTER renderInto
 * (the two-step pattern, Phase 14 Slice 2); or render() a full HTML page the
 * browser parses normally, where the scripts run during parse.
 */
export function renderInto(target, source, options = {}) {
  const el = typeof target === 'string' ? document.querySelector(target) : target;
  if (!el) {
    throw new Error(`renderInto: target not found: ${String(target)}`);
  }
  el.innerHTML = render(source, options);
  return el;
}

/**
 * Activate the enscribe-injected <script> assets inside an element whose HTML
 * was set via innerHTML (renderInto, or a manual `el.innerHTML = render(...)`).
 *
 * Why this exists (Phase 14 Slice 2): innerHTML leaves injected <script>s inert
 * (see renderInto's LIMITATION). The interactive layer enscribe emits — Tippy/
 * Popper hover-previews and the live-link DSL bundles (mermaid/abc) — is a set
 * of <script> elements that therefore never run. executeAssets walks the subtree
 * and re-creates each so the browser executes it, completing the two-step
 * `render → executeAssets` pattern.
 *
 * Scope: this only handles scripts ENSCRIBE itself injects. It is not a general
 * "run every script in this HTML" facility — executing arbitrary markup-derived
 * JS is a consumer's decision, not ours.
 *
 * Three properties make it correct rather than a naive re-inject loop:
 *
 *   1. Order + readiness. The injected scripts have load-order dependencies:
 *      `mermaid.initialize(...)` needs the mermaid lib; the hover-preview init
 *      needs Tippy, which needs Popper. External (src) scripts load
 *      asynchronously, so we process the list in document order and AWAIT each
 *      external script's load before moving on — exactly the blocking, in-order
 *      semantics the browser gives parsed (non-async) scripts. A parallel
 *      Promise.all would run `mermaid.initialize` before `mermaid` exists.
 *      A script that does not load costs what needs it and nothing after it, as
 *      on a parsed page: with no network, a diagram stays undrawn and the hover
 *      previews still work (#690).
 *
 *   2. Dedup. In a live editor this runs on every edit. Re-fetching and
 *      re-evaluating the multi-megabyte mermaid/Tippy/Popper bundles each
 *      keystroke is wasteful and can re-clobber globals, so an external src
 *      already loaded into <head> is skipped (its global is already there). The
 *      check is <head>-scoped, not whole-document, so the inert original still in
 *      the target subtree is not mistaken for a completed load (see
 *      externalAlreadyLoaded). A library inside the page (hoverPreviewMode
 *      'inline') is an inline script and does run again: 1.4 ms an edit.
 *
 *   3. DSL re-render kick. mermaid's init is `mermaid.initialize({ startOnLoad:
 *      true })`, which only renders on the initial DOMContentLoaded — correct for
 *      a parsed full-page file, but a no-op when markup is injected after load.
 *      So after the scripts run we call `mermaid.run()` to scan for unrendered
 *      diagrams. (abc's init self-renders via its readyState-`else` branch when
 *      re-executed, so it needs no kick.)
 *
 * @param {string|Element} target - a CSS selector or the Element written into.
 * @returns {Promise<Element>} resolves with the element once assets have run.
 */
export async function executeAssets(target) {
  const el = typeof target === 'string' ? document.querySelector(target) : target;
  if (!el) {
    throw new Error(`executeAssets: target not found: ${String(target)}`);
  }

  for (const original of [...el.querySelectorAll('script')]) {
    const src = original.getAttribute('src');
    if (src) {
      if (!externalAlreadyLoaded(src)) {
        await loadExternalScript(original);
      }
    } else {
      runInlineScript(original);
    }
  }

  // DSL re-render kick (property 3). Guarded: a mid-edit invalid diagram makes
  // mermaid.run() reject, which must not break the editor loop.
  if (window.mermaid && typeof window.mermaid.run === 'function') {
    try {
      await window.mermaid.run();
    } catch {
      /* invalid/in-progress diagram source — ignore until the next render */
    }
  }

  return el;
}

/**
 * True if this external src has already been loaded by a prior pass.
 *
 * Scoped to <head> ON PURPOSE: loadExternalScript appends loaded externals to
 * <head>, whereas the inert injected originals sit in the TARGET subtree (in
 * <body>). A whole-document query would match the original `<script src>` against
 * itself and wrongly report "already loaded", so the external library would never
 * actually run (the silent failure that left mermaid/Tippy dead in the editor).
 */
function externalAlreadyLoaded(src) {
  return [...document.head.querySelectorAll('script[src]')].some(
    (s) => s.getAttribute('src') === src || s.src === src,
  );
}

/**
 * Re-create an external <script src>, append to <head>, resolve when it has loaded or failed. Listeners,
 * not `onload`/`onerror`: a diagram's script carries an `onerror` of its own, which says in the page that the
 * library did not load. One that failed is taken out again, so it does not read as loaded at the next render.
 */
function loadExternalScript(original) {
  return new Promise((resolve) => {
    const s = document.createElement('script');
    for (const { name, value } of [...original.attributes]) {
      s.setAttribute(name, value);
    }
    s.addEventListener('load', () => resolve());
    s.addEventListener('error', () => { s.remove(); resolve(); });
    document.head.appendChild(s);
  });
}

/**
 * Re-create an inline <script> so it executes, replacing the inert original in
 * place (keeping it inside the target subtree, which the next render wipes).
 */
function runInlineScript(original) {
  const s = document.createElement('script');
  s.textContent = original.textContent;
  original.replaceWith(s);
}
