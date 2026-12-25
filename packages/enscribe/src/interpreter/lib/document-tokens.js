// The values a document sets for the stylesheet's tokens (notes/specs/page-columns.md, "The text's width"): its
// theme's (`<config theme>`), then its text's width (`<config text-width>`). One `<style>`, after default.css, so they
// win over its defaults; the reader's own settings, set on the page's root element, still win over them.
//
// Every surface that gives a page its document's theme gives it through this function, so the width goes wherever the
// theme goes: the compiler (index.js, injectTheme), a book's own pages (publish-pages.js), a website's pages and the
// one-file copy of one (static-website.js, from the site's main file), and a live book or one-file copy (browser.js,
// applyDocumentTheme).

import { KNOWN_THEMES, getThemeCss } from '../assets/theme-css.js';
import { textWidth } from './text-width.js';

/**
 * The CSS of a document's own token values, or '' when it sets none (a default document's page is unchanged).
 *
 * @param {Map<string, string>|null|undefined} configMap - the document's settings (config discovery's map)
 * @param {string} [theme] - the theme's name, when the caller decides it otherwise (the compiler's `theme` option wins
 *   over `<config theme>`); by default the map's
 * @returns {string}
 */
export function documentTokensCss(configMap, theme = configMap?.get?.('theme')) {
  const parts = [];
  if (KNOWN_THEMES.has(theme)) parts.push(getThemeCss(theme));
  const width = textWidth(configMap?.get?.('text-width'));
  // The text is exactly the width written: the page's padding stands on each side of it, inside the value a theme
  // sets (page-columns.md, "The rule": the layout's padding comes out of the text width). `html:root` weighs more
  // than a theme's `:root`, so a width a document sets holds over any theme's wherever each stands: a website's width,
  // in the head, over a page's own theme in its body; a page's own width, later, over the website's. The reader's
  // own width, inline on the root element, still wins over both.
  if (width) parts.push(`html:root { --enscribe-content-width: calc(${width} + 2 * var(--enscribe-content-padding)); }`);
  return parts.join('\n');
}
