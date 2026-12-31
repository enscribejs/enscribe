// Shared config-reading helpers for the interpreter plugins.
import { findTag } from './ast-helpers.js';
import { ENSCRIBE_CONFIG, ENSCRIBE_PART_SETTINGS } from '../../core/file-data-keys.js';
import { placeParts } from '../../core/message-file.js';

/**
 * The value of a setting where it governs (master-document.md, §<config>): the one reader every reader of a setting
 * that a part's own file may set asks, so that none decides on its own where a setting comes from. The nearest file
 * that sets it wins: the parts' own files the place says, nearest first (`partFiles`, which assembly writes for each
 * splice), then the main file. `undefined` where no file sets it: the reader's default applies.
 *
 * @param {import('vfile').VFile|{data?: object}|null|undefined} file - the run's file, which holds the settings
 * @param {string} key - the setting's name
 * @param {object|null|undefined} at - the node the setting governs (its place says its parts), or a place itself; none
 *   for the main file's setting
 * @returns {*} the setting's value (`true`/`false` for a flag), or undefined
 */
export function settingAt(file, key, at) {
  const parts = file?.data?.[ENSCRIBE_PART_SETTINGS];
  if (parts) {
    for (const part of placeParts(at?.position ?? at)) {
      const own = parts.get(part);
      if (own?.has(key)) return own.get(key);
    }
  }
  return file?.data?.[ENSCRIBE_CONFIG]?.get?.(key);
}

/**
 * An on/off setting where it governs (settingAt): `true` or `false` as the nearest file that sets it gives it (the gate
 * gives a flag in that one form), else `defaultValue`.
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
 * @param {Map|undefined} config - the config map (file.data[ENSCRIBE_CONFIG])
 * @param {string} key          - the config kwarg name
 * @param {Set<string>} allowed - the accepted enum values
 * @param {string} bookDefault  - default when the document is a book
 * @param {string} articleDefault - default otherwise
 * @returns {string}
 */
export function resolveConfigEnum(treeChildren, config, key, allowed, bookDefault, articleDefault) {
  const value = config?.get?.(key);
  if (allowed.has(value)) return value;
  return findTag(treeChildren ?? [], 'book') ? bookDefault : articleDefault;
}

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
