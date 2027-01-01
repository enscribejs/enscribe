// The values a document sets for the stylesheet's tokens (notes/specs/page-columns.md, "The text's width"): its
// theme's (`<config theme>`), then its text's width (`<config text-width>`). One `<style>`, after default.css, so they
// win over its defaults; the reader's own settings, set on the page's root element, still win over them.
//
// Every surface that gives a page its document's theme gives it through this function, so the width goes wherever the
// theme goes: the compiler (index.js, injectTheme), and through it a book's own pages and a live book's views, which
// carry what their compile put on their page (render-chapter.js, chapterPage); on a website, every surface writes a
// page's look in its head with it, read from the run that drew the page: the built site (static-website.js), and the
// live site, the editor on a built page and a one-file copy at each draw (browser.js, showRunLook). Both settings are
// read through the one reader of settings (settingAt), so on a page of a website they are the page's own, else its
// website's main file's (master-document.md, "A website's settings reach its pages"; reply 77: "the author's own
// setting holds").

import { KNOWN_THEMES, getThemeCss } from '../assets/theme-css.js';
import { textWidth } from './text-width.js';
import { settingAt } from './config-helpers.js';

/**
 * The CSS of a document's own token values, or '' when it sets none (a default document's page is unchanged).
 * `theme=default` is a document's own choice too: no theme, whatever its website sets.
 *
 * @param {import('vfile').VFile|{data?: object}|null|undefined} file - the run's file, whose settings the one reader reads
 * @param {string} [theme] - the theme's name, when the caller decides it otherwise (the compiler's `theme` option wins
 *   over `<config theme>`); by default the one reader's
 * @returns {string}
 */
export function documentTokensCss(file, theme = settingAt(file, 'theme')) {
  const parts = [];
  if (KNOWN_THEMES.has(theme)) parts.push(getThemeCss(theme));
  const width = textWidth(settingAt(file, 'text-width'));
  // The text is exactly the width written: the page's padding stands on each side of it, inside the value a theme
  // sets (page-columns.md, "The rule": the layout's padding comes out of the text width). `html:root` weighs more
  // than a theme's `:root`, so a width a document sets holds over any theme's wherever each stands. The reader's own
  // width, inline on the root element, still wins over it.
  if (width) parts.push(`html:root { --enscribe-content-width: calc(${width} + 2 * var(--enscribe-content-padding)); }`);
  return parts.join('\n');
}
