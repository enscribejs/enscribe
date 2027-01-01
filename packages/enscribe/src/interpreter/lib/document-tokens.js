// The values a document sets for the stylesheet's tokens (notes/specs/page-columns.md, "The text's width"): its
// theme's (`<config theme>`), then its text's width (`<config text-width>`). One `<style>`, after default.css, so they
// win over its defaults; the reader's own settings, set on the page's root element, still win over them.
//
// Every surface that gives a page its document's theme gives it through this function, so the width goes wherever the
// theme goes: the compiler (index.js, injectTheme), and through it a book's own pages and a live book's views, which
// carry what their compile put on their page (render-chapter.js, chapterPage). On a website a page's look is decided by pageLook (the page's own, else the site's, read by
// siteLook), and every surface writes it in the page's head with lookTokensCss: the built site (static-website.js), and
// the live site, the editor on a built page and a one-file copy at each draw (browser.js, showRunLook).

import { KNOWN_THEMES, getThemeCss } from '../assets/theme-css.js';
import { textWidth } from './text-width.js';
import { readConfigBool } from './config-helpers.js';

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

/**
 * The look a website's main file sets, which every page of the site takes (page-columns.md, "The text's width";
 * settings.md, "Read mode"): its theme (one Enscribe has, else none), its light or dark, and its text width and `wide`
 * when it sets them. The built site and the live one read it here, from the main file's settings; a one-file copy of a
 * page and the editor on a built page carry what the build read.
 *
 * @param {Map<string, string>|null|undefined} configMap - the website's main file's settings
 * @returns {{theme: string|null, variant: string|null, textWidth?: string, wide?: true}}
 */
export function siteLook(configMap) {
  const theme = configMap?.get?.('theme');
  const width = configMap?.get?.('text-width');
  return {
    theme: KNOWN_THEMES.has(theme) ? theme : null, variant: configMap?.get?.('theme-variant') ?? null,
    ...(width && { textWidth: width }), ...(readConfigBool(configMap, 'wide', false) && { wide: true }),
  };
}

/**
 * The look of a page (page-columns.md, "Where it is built"; reply 77: "the author's own setting holds, for all three"):
 * the document's own theme, text width and `wide`, an article's in its own file and a book's in its main file, else the
 * look of the website it is a page of. `theme=default` is the document's own choice, no theme, and holds as any other.
 * On a website, light or dark is the site's (settings.md, "Read mode"). Off a website (`site` absent) the document's
 * own alone. The one place that decides it: `readWide`, and every surface that writes a page of a website.
 *
 * @param {{theme, variant, textWidth?, wide?}|null|undefined} site - the website's look (siteLook)
 * @param {Map<string, string>|null|undefined} configMap - the document's own settings
 * @returns {{theme: string|null, variant: string|null, textWidth?: string, wide?: true}}
 */
export function pageLook(site, configMap) {
  const own = siteLook(configMap);
  const width = own.textWidth ?? site?.textWidth;
  return {
    theme: configMap?.get?.('theme') === 'default' ? null : own.theme ?? site?.theme ?? null,
    variant: site ? site.variant : own.variant,
    ...(width && { textWidth: width }), ...(readConfigBool(configMap, 'wide', site?.wide === true) && { wide: true }),
  };
}

/** The CSS of a look's theme and text width (documentTokensCss), or '' when it sets neither. */
export const lookTokensCss = (look) => documentTokensCss(new Map([['text-width', look?.textWidth]]), look?.theme ?? undefined);
