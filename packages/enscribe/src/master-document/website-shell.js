// The static website shell (#295) — one frame for every page.
//
// A website is built like a normal site: ONE shell owns the page frame (a universal head +
// the sticky top nav), and each page's CONTENT FRAGMENT is pasted into it. There is no
// body-extraction and no chrome stapled onto a finished page — the bug #295 fixes (the old
// decorateBookPage did `replace(/<body…>/, …topBar…)`, and the website's stylesheet carries the literal
// `<body>` inside a CSS comment, so the top bar was spliced into the stylesheet in <head> as
// dead text and the book top nav never rendered). With the shell wrapping a fragment, the top
// nav is the OUTER frame and is visible by construction.
//
// The two fragments hosted here are uniform:
//   - an ARTICLE fragment — what renderArticleDocument returns (a `<article>` content fragment,
//     carrying its own per-page asset <link>/<style>/<script> inline, as today);
//   - a BOOK fragment — the chapter body (chapter rail + reading column) that composeBookBody
//     builds, exposed by publishBookPageBodies BEFORE pageShell wraps it.
//
// This module is a PURE string builder (no fs), like composeBookBody / pageShell — the caller
// (the CLI static-website build) reads default.css and passes it in.

import { websiteNavCss, WEBSITE_DROPDOWN_JS, BAR_HEIGHT_JS, BAR_FOLDS_JS, composeWebsiteShell } from '../interpreter/assets/website-nav-asset.js';
import { SETTINGS_PANEL_JS } from '../interpreter/assets/settings-panel.js';
import { pageEditorScripts } from '../interpreter/assets/page-editor-asset.js';
import { BACK_TO_TOP_JS, COMBINED_NAV_JS } from '../interpreter/assets/book-nav-asset.js';
import { pagePart } from '../interpreter/assets/page-parts.js';
import { createLazyAsset } from '../interpreter/lib/lazy-asset.js';
import { HEAD_ASSET_LINKS } from '../interpreter/assets/font-loader.js';
import { getRegisteredDsls } from '../interpreter/dsl/registry.js';
import { escapeHtml } from './book-scaffold.js';

// The static shell's own CSS, page-parts/website-shell.css — the content region below the sticky top nav. The body
// itself is reset to full width by page-parts/website-nav.css's `body:has(.enscribe-site)` rule (every page is wrapped
// in `.enscribe-site`, so that reset still fires — unchanged from slice 1). These rules then:
//   - push what stays in place beside the text — the box of a margin's lists: an article's contents
//     sidebar, a book's chapter rail and on-this-page rail (notes/specs/page-columns.md) — BELOW the
//     sticky nav (default.css sticks them at `top: space-8` ≈ 2rem, which would slide them UNDER the
//     top bar — this clears it, by the bar's height, which the website states once: page-parts/website-nav.css,
//     #782; 0 where the bar scrolls away). It sets the box's top and bottom room (default.css, "The
//     page's columns"), which matter only while a box stays in place, beside the text; a higher
//     specificity (0,3,0 > 0,1,0) wins the cascade. A page's width and centring are its layout's own,
//     as on a page of its own: every page, a plain article too, stands in it.

/** The ONE universal website head — the union of every page type's current head-assets. Article
 *  heads carry default.css + the website's CSS (websiteNavCss); book heads (pageShell) carry default.css +
 *  page-parts/book-home.css (+ conditional book-nav CSS) and the website added its own. This union
 *  folds them all together: default.css, the nav/dropdown CSS (slice 1, unchanged), the book
 *  pageShell CSS (the #206 masthead + the chapter-rail / reading-column rules live in default.css),
 *  and the conditional book-nav CSS — each scoped to a class that only appears when its feature is
 *  active (`.enscribe-rail-sections`, `.enscribe-back-to-top`), so it is INERT on a
 *  page that does not use it and is safe to include on every page. website-shell.css is last so its
 *  content-region overrides win. (The KaTeX + document-fonts CSS are LINKED separately — see
 *  HEAD_ASSET_LINKS — not inlined here.) */
function universalHeadStyle(defaultCss) {
  return [
    defaultCss,
    websiteNavCss(),
    pagePart('book-home.css'),
    pagePart('book-nav-depth.css'),
    pagePart('back-to-top.css'),
    // #420: the #293 chapter-arrows CSS — its markup reaches website book pages via the
    // shared composeBookBody (gated there on bookNav.pageNavigation, the ONE gate), but
    // this union omitted the stylesheet, so the arrows rendered as raw ‹Prev›/‹Next›
    // text on every embedded-book chapter page. Like its three siblings above it is
    // fully class-scoped (.enscribe-chapter-arrow*) — inert on any page without the
    // markup — so it rides the universal head unconditionally (the BACK_TO_TOP
    // precedent: gated at emission in pageShell, unconditional-inert here).
    pagePart('chapter-arrows.css'),
    // #459 part 2: the combined expanding nav's expand/collapse layer — fully scoped to
    // .enscribe-chapter-rail--combined, inert on any page without a combined nav, so it rides the
    // union unconditionally like its siblings.
    pagePart('combined-nav.css'),
    // #467: the book+margin layering — fully class-scoped (.enscribe-layout--book.enscribe-layout--margin
    // …), inert on any page without a margin book, so it rides the union unconditionally like its
    // siblings (a chapter's page takes its layout from its frame: book-navigation.md, "What a chapter's page carries").
    pagePart('margin.css'),
    pagePart('website-shell.css'),
  ].join('\n');
}

// The universal head's LINKED assets (document fonts + KaTeX math CSS, in `'link'` form) come from the
// single source HEAD_ASSET_LINKS in font-loader.js — the SAME set the separate-pages page shell links and
// the consolidated injector emits as hast for the full single-page render. Emitted UNCONDITIONALLY (like
// the rest of the head) so the head stays byte-identical across pages: a page without math just carries an
// unused KaTeX stylesheet, harmless. This head is now the SOLE linker of these assets on a website page:
// #296 stripped the article fragment's own KaTeX/fonts links (the static builder renders article fragments
// with documentFontsCss/katexCss:'skip'), so each asset is linked exactly once, here.

// The shell's body-end scripts, appended once on EVERY page. The first three are the book
// reading-interface scripts — each guards on its target element (`nav.enscribe-toc` /
// `nav.enscribe-onthispage` / `[data-enscribe-back-to-top]`) and returns immediately when it is absent,
// so they are pure no-ops on a page without that chrome (e.g. a plain article). The last but one is the website
// bar's script (a group's hover, outside-click and Escape, and the folded bar's menu button, #1065) — the static
// counterpart of the live shell's direct bindWebsiteDropdowns() call, so a static page's bar works like the live
// one's. Its handlers find nothing to do on a page whose bar has no group open and no menu open.
// Uniform shell, no per-page-type branching.
const shellBodyScripts = createLazyAsset(() =>
  `<script>${pagePart('scroll-spy.js')}</script>\n` +
  `<script>${pagePart('on-this-page.js')}</script>\n` +
  `<script>${BACK_TO_TOP_JS}</script>\n` +
  `<script>${COMBINED_NAV_JS}</script>\n` +   // #459 part 2: guards on nav.enscribe-chapter-rail--combined; no-op otherwise
  `<script>${WEBSITE_DROPDOWN_JS}</script>\n` +
  `<script>${SETTINGS_PANEL_JS}</script>`);   // #430: the reader-tier gear (static delivery)

// The external-DSL contract marker the diagram handler emits on every diagram's `<pre>` container,
// regardless of render mode (the value is the DSL's registry name). collectDslNames reads it back
// from a rendered page to learn which DSLs it uses; the value space is the lowercase [a-z0-9-] of a
// registry name. It counts only as an attribute of a tag: a page that shows the marker in a listing holds
// no diagram, and there the tag's `<` is written `&lt;` or `&#x3C;`.
const DSL_MARKER_RE = /<[a-z][^<>]*\sdata-enscribe-dsl="([a-z0-9-]+)"/gi;

/**
 * Collect the `data-enscribe-dsl` marker names present in a rendered content fragment (#298). The marker
 * is mode-independent contract markup — it is present whether or not the live runtime is loaded — so
 * scanning the rendered body is the canonical "does this page use mermaid/abc" signal, independent of
 * which delivery the runtime takes.
 *
 * @param {string} contentHtml - a page's rendered content fragment.
 * @returns {Set<string>}
 */
export function collectDslNames(contentHtml) {
  return new Set([...String(contentHtml ?? '').matchAll(DSL_MARKER_RE)].map((m) => m[1].toLowerCase()));
}

/**
 * A page's live-diagram runtime (#298): for each REGISTERED external DSL named in `dslNames`, the DSL's
 * pinned-CDN `<script src>` (the library — browser-cached across pages, NEVER inlined)
 * followed by its init `<script>`, in registry order. '' for a page with no diagram.
 *
 * This is the live-link delivery (CDN `<script src>`), relocated from the per-document body — where
 * `injectDslAssets` prepends it — to the page shell: a website's pages compile with no diagram runtime (the library's
 * `dslMode` 'skip'), and the shell brings each page's, once, after its words. The CDN URL + init
 * script are REUSED from each DSL's `liveAssets` (the same pinned versions the standalone live-link
 * render emits — cdn-versions.test.js guards them), never hardcoded here.
 *
 * #717: the shell puts it at the END of the body, so a page's words never wait for a library (a
 * `<script src>` holds back everything after it). The page is still loading there, so both inits work as
 * written: mermaid's `startOnLoad` and abc's `document.readyState` guard each wait for the page's own event.
 * (Its name, and the shell's `dslHead`, are from when it stood in the head.)
 *
 * @param {Iterable<string>} dslNames - the page's `data-enscribe-dsl` names (collectDslNames output).
 * @returns {string} the page's diagram-runtime HTML, or '' if it holds no registered DSL's diagram.
 */
export function buildWebsiteDslHead(dslNames) {
  const present = new Set(dslNames);
  const blocks = [];
  for (const dsl of getRegisteredDsls()) {
    if (!present.has(dsl.name)) continue;
    const { cdnUrl, initScript } = dsl.liveAssets;
    blocks.push(
      `<script src="${escapeHtml(cdnUrl)}"></script>\n<script>${initScript}</script>`,
    );
  }
  return blocks.join('\n');
}

/**
 * Compose a full static website page: the universal head, the sticky top nav (the outer frame),
 * and the page's content fragment in `<div class="content">`.
 *
 * @param {object} o
 * @param {string} o.defaultCss - default.css text, inlined into the universal head.
 * @param {string} o.title      - the page `<title>`.
 * @param {string} o.topBar     - the website top bar (buildWebsiteTopBar output).
 * @param {string} o.content    - the page's content fragment (article or book body).
 * @param {string} [o.footer]  - the site's footer, the same on every page (site-footer.js, siteFooter; #1052); '' for a
 *        site that has none.
 * @param {string} [o.dslHead] - the runtime of the page's own diagrams (buildWebsiteDslHead output),
 *        put last in the body, after the shell's scripts; '' (the default) for a page with none. #298, #717.
 * @param {object} [o.pageEditor] - what the page's editor needs to know (pageEditorScripts), on a site whose author
 *        asks for one (#719); the buttons are the top bar's (`buildShellActions({ modes: true })`).
 * @param {string} [o.headMeta] - a pre-composed block of extra `<head>` tags (favicon links, meta
 *        description, OpenGraph/Twitter cards — #393/W12), emitted right after `<title>` and before
 *        HEAD_ASSET_LINKS. The caller owns the content (per-page title suffix, depth-relative favicon
 *        hrefs, absolute og:image URL); this stays a dumb string-builder. '' (default) ⇒ head unchanged.
 * @param {string} [o.themeVariant] - #431: the site's document-tier light/dark default
 *        (`<config theme-variant=…>` on the website master, uniform across every page — the same
 *        site-wide read as `repo`/`icon`). 'light'/'dark' stamp data-theme-variant on
 *        <html>, the hook the baked dark CSS keys on (`:root[data-theme-variant="dark"]`, and the auto
 *        media block's `:not([data-theme-variant="light"])` escape) — mirrors emitDocumentShell. Any
 *        other value ('auto'/absent/invalid) stamps nothing: the page follows prefers-color-scheme. The
 *        reader-tier switch overrides locally on top, unchanged.
 * @returns {string} a standalone `<html>` document.
 *
 * The top bar's height is measured right after the bar (#782; BAR_HEIGHT_JS, the static counterpart of the live
 * shell's bindBarHeight() call): the page below it is laid out, and scrolled to a heading's address, with that
 * height already said; a script at the end of the body ran after the browser had scrolled.
 */
export function composeWebsiteShellPage({ defaultCss, title, topBar, content, dslHead = '', headMeta = '', themeVariant, sidebar = '', themeCss = '', pageEditor = null, footer = '' }) {
  const variantAttr = themeVariant === 'light' || themeVariant === 'dark'
    ? ` data-theme-variant="${themeVariant}"` : '';
  // #452: the site MASTER's `<config theme>` tokens — a separate <style> AFTER the universal head style so its
  // `:root` overrides win the cascade (mirroring the compiler's injectTheme + the book pageShell). '' (default
  // / no master theme) ⇒ the head is byte-unchanged. A page's OWN theme, rendered inside its content fragment,
  // still wins locally over this site default.
  const themeStyle = themeCss ? `\n<style>\n${themeCss}\n</style>` : '';
  // The frame is the live shell's (composeWebsiteShell: the bar, the opt-in `<config sidebar>` left nav, the content,
  // the site's footer; #456, #1052), so one place decides where each stands. The built page gives its own content box,
  // the page in it, and the script that measures the bar right after the bar (#782). The caller writes the bar's and
  // the sidebar's links for the page's depth (buildWebsiteTopBar, buildWebsiteSidebar: `write`).
  const editor = pageEditor ? pageEditorScripts(pageEditor) : { content: (html) => html, open: '' };
  const contentBlock = `<div class="content">\n${editor.content(content)}\n</div>`;
  const frame = composeWebsiteShell({ topBar: `${topBar}\n<script>${BAR_FOLDS_JS}</script>\n<script>${BAR_HEIGHT_JS}</script>\n`, sidebar, content: contentBlock, footer });
  return `<!DOCTYPE html>
<html lang="en"${variantAttr}>
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
${headMeta ? headMeta + '\n' : ''}${HEAD_ASSET_LINKS}
<style>
${universalHeadStyle(defaultCss)}
</style>${themeStyle}
</head>
<body>
<div class="enscribe-site">
${frame}
</div>
${shellBodyScripts()}${editor.open ? `\n${editor.open}` : ''}${dslHead ? `\n${dslHead}` : ''}
</body>
</html>
`;
}
