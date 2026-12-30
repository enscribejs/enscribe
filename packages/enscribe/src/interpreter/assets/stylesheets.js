// Every stylesheet Enscribe ships (docs-source/theming, "The token reference"; #1106): its stylesheet files, by their
// path from this folder, and the CSS its scripts carry, as each module exports it. The token check reads this list
// (scripts/gen-theme-tokens.mjs --check), so every stylesheet holds to the tokens: defined tokens only, with no
// fallback value, and every colour and shadow through a token. A module that exports a `…_CSS` string this list does
// not name fails the token check, so a new one cannot escape it.
//
// It is for the checks: no page, and not the browser's bundle, imports it.

import { BOOK_NAV_DEPTH_CSS, CHAPTER_ARROWS_CSS, COMBINED_NAV_CSS, BACK_TO_TOP_CSS } from './book-nav-asset.js';
import { SHELL_ACTIONS_CSS, WEBSITE_NAV_CSS } from './website-nav-asset.js';
import { SETTINGS_PANEL_CSS } from './settings-panel.js';
import { MARGIN_CSS } from './margin-css.js';
import { TOC_CONFIG_CSS } from './toc-config-css.js';
import { STRICT_FLAG_CSS } from './strict-flag-css.js';
import { BOOK_HOME_CSS } from '../../master-document/publish-pages.js';
import { WEBSITE_SHELL_CSS } from '../../master-document/website-shell.js';

/** The stylesheet files, by their path from this folder; `themes/` stands for every `.css` file in it. */
export const STYLESHEET_FILES = Object.freeze(['default.css', 'themes/', 'hover-preview.css', '../../shell/enscribe-shell.css']);

/** The CSS the scripts carry, by the name each module exports it under. */
export const SCRIPT_CSS = Object.freeze({
  BOOK_NAV_DEPTH_CSS, CHAPTER_ARROWS_CSS, COMBINED_NAV_CSS, BACK_TO_TOP_CSS,
  SHELL_ACTIONS_CSS, WEBSITE_NAV_CSS,
  SETTINGS_PANEL_CSS,
  MARGIN_CSS,
  TOC_CONFIG_CSS,
  STRICT_FLAG_CSS,
  BOOK_HOME_CSS,
  WEBSITE_SHELL_CSS,
});
