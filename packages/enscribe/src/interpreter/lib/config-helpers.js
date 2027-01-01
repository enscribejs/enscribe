// Shared config-reading helpers for the interpreter plugins.
import { findTag } from './ast-helpers.js';
import { ENSCRIBE_CONFIG } from '../../core/file-data-keys.js';

/**
 * The value of a setting where it governs (master-document.md, §<config>): the one reader every reader of a setting asks,
 * so that none decides on its own where a setting comes from. A document's settings are its main file's (Ariel, 31
 * December 2026: a book is one document); a `<config>` in a part's own file is shown as typed and read by no one
 * (assemble.js). `undefined` where the document does not set it: the reader's default applies.
 *
 * `at` is the node the setting governs. The document is the one place built today; the places nearer a node that win
 * over it (a tag's own setting, a website's main file for its pages, the command line) are asked here as they are built,
 * so that no reader changes with them.
 *
 * @param {import('vfile').VFile|{data?: object}|null|undefined} file - the run's file, which holds the settings
 * @param {string} key - the setting's name
 * @param {object|null|undefined} [at] - the node the setting governs, or a place
 * @returns {*} the setting's value (`true`/`false` for a switch), or undefined
 */
export function settingAt(file, key, at) {
  return file?.data?.[ENSCRIBE_CONFIG]?.get?.(key);
}

/**
 * The light or dark a document pins (`theme-variant`), through the one reader: `light` or `dark`, else undefined, which
 * leaves the reader's system in charge (auto). The one rule for every page that stamps it (a page, a book's pages, the
 * live editor's preview).
 *
 * @param {import('vfile').VFile|{data?: object}|null|undefined} file - the run's file
 * @returns {'light'|'dark'|undefined}
 */
export function readThemeVariant(file) {
  const variant = settingAt(file, 'theme-variant');
  return variant === 'light' || variant === 'dark' ? variant : undefined;
}

/**
 * An on/off setting (a switch) where it governs (settingAt): `true` or `false` as the document gives it (the gate gives a
 * switch in that one form), else `defaultValue`.
 *
 * @param {import('vfile').VFile|{data?: object}|null|undefined} file - the run's file
 * @param {string} key - the setting's name
 * @param {object|null|undefined} at - the node the setting governs, or a place
 * @param {boolean} defaultValue - the value where no file sets it
 * @returns {boolean}
 */
export function readSettingBool(file, key, at, defaultValue) {
  const setting = settingAt(file, key, at);
  return setting === undefined ? defaultValue : setting === true;
}

/**
 * Resolve a config enum with a book-vs-article default (audit F8). The config value is
 * returned when it is in `allowed`; otherwise the default is chosen by whether the
 * document is a book (a `<book>` at root level in `treeChildren`). Shared by
 * counter-reset-scope (numbering.js) and note-scope (note-placement.js) — the same
 * shape, differing only in the allowed set and the two defaults.
 *
 * The `treeChildren ?? []` guard preserves both originals: numbering scanned
 * `treeChildren ?? []`, note-placement called `findTag(treeChildren, …)` (which assumes
 * a defined array) — `?? []` matches the former and is a safe no-op for the latter.
 *
 * @param {Array} treeChildren  - the tree's root children (scanned for a `<book>`)
 * @param {object} file         - the run's file, whose settings the one reader reads (settingAt)
 * @param {string} key          - the config kwarg name
 * @param {Set<string>} allowed - the accepted enum values
 * @param {string} bookDefault  - default when the document is a book
 * @param {string} articleDefault - default otherwise
 * @returns {string}
 */
export function resolveConfigEnum(treeChildren, file, key, allowed, bookDefault, articleDefault) {
  const value = settingAt(file, key);
  if (allowed.has(value)) return value;
  return findTag(treeChildren ?? [], 'book') ? bookDefault : articleDefault;
}

// LIFESPAN: read today only by the website's look (document-tokens.js, siteLook and pageLook), which combines a
// website's settings with a page's itself. It goes when the website's main file is a place the one reader asks
// (site-settings-reach-pages, branch 3 of the design on the nearest setting); every other reader asks settingAt.
/**
 * Read a CONFIG-only boolean setting (audit F12 — the one place "is this config value
 * true?" is answered, for config-only readers). Returns `defaultValue` when the key is
 * absent; otherwise the flag, `true` or `false`. `readBoolKwarg` reads its config tier through it.
 *
 * A flag is in the map as the gate gave it, `true` or `false` (config discovery keeps it so; `+X` and `=true` are true,
 * `-X` and `=false` false; a bare `<config X>` sets nothing). Any other word (`=yes`) never
 * reaches here: config discovery warns and leaves it out of the map (#529), so the
 * default applies, as the warning says.
 *
 * @param {Map|null|undefined} configMap
 * @param {string} key
 * @param {boolean} defaultValue - returned when the key is absent
 * @returns {boolean}
 */
export function readConfigBool(configMap, key, defaultValue) {
  if (!configMap || !configMap.has(key)) return defaultValue;
  return configMap.get(key) === true;
}
