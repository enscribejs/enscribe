// Shared config-reading helpers for the interpreter plugins.
import { findTag } from './ast-helpers.js';
import { ENSCRIBE_CONFIG, ENSCRIBE_SITE_SETTINGS, ENSCRIBE_RUN_SETTINGS, ENSCRIBE_BOX_SETTINGS } from '../../core/file-data-keys.js';
import { isConfigKwarg, isBooleanConfigKwarg, isRetiredConfigValue, validateConfigValue, acceptedValueWords, isBoxSetting } from './apparatus-allowlists.js';

/**
 * The value of a setting where it governs (master-document.md, §<config>): the one reader every reader of a setting asks,
 * so that none decides on its own where a setting comes from. It asks, in one order, and the first place that gives the
 * setting decides (master-document.md, "One order, the command line first"; Ariel, reply 39-126):
 *   1. the run's settings: the command line's (`--name=value`) or a program's (the pipeline's option `settings`), which
 *      win over everything the files say for that one run (master-document.md, "The command line's settings";
 *      readRunSettings);
 *   2. the tag's own settings, `own`, where the reader of a tag gives them: a note's place, an element's `numbered`,
 *      a table's `parse-text`, each by the setting's name;
 *   3. the document's own settings: its main file's (Ariel, 31 December 2026: a book is one document; a `<config>` in a
 *      part's own file is shown as typed and read by no one, assemble.js);
 *   4. in a minipage's contents, the box's settings: its tag's own numbering settings over its document's (minipage.md,
 *      "What a minipage takes on its tag"; replies 39-120, 39-121). In a box's run, 3 holds nothing: a `<config>` in a
 *      box is shown as typed;
 *   5. on a page of a website, the website's main file's (master-document.md, "A website's settings reach its pages"),
 *      which the site's build gives the page's run. The settings that hold for the whole website only never come from
 *      the page: config discovery leaves them out of its map, and says so.
 * `undefined` where none sets it: the reader's default applies.
 *
 * @param {import('vfile').VFile|{data?: object}|null|undefined} file - the run's file, which holds the settings
 * @param {string} key - the setting's name
 * @param {Record<string, *>|null|undefined} [own] - the tag's own settings, by the settings' names, as the reader of the
 *   tag gives them (`{ 'note-position': 'bottom' }`): only it knows which of the tag's words is which setting (a note's
 *   `position` is its own `note-position`)
 * @returns {*} the setting's value (`true`/`false` for a switch), or undefined
 */
export function settingAt(file, key, own) {
  return settingFrom(file, key, own).value;
}

/** The place settingFrom names for a tag's own setting, which is written in its document. */
export const TAG_SETTINGS = 'the tag';

/**
 * The value of a setting where it governs, as settingAt gives it, and the place it came from: the key of the run's file
 * that holds it (ENSCRIBE_RUN_SETTINGS, ENSCRIBE_CONFIG, ENSCRIBE_BOX_SETTINGS, ENSCRIBE_SITE_SETTINGS), TAG_SETTINGS for
 * the tag's own, or null where none sets it. A name a setting gives is looked for from the folder of the file the
 * setting is written in (reply 39-119), so the reader of a named file asks where it came from (named-files.js,
 * readNamedFile's `from`).
 *
 * @param {import('vfile').VFile|{data?: object}|null|undefined} file
 * @param {string} key
 * @param {Record<string, *>|null|undefined} [own] - the tag's own settings (settingAt)
 * @returns {{ value: *, from: string|null }}
 */
export function settingFrom(file, key, own) {
  const places = [
    [ENSCRIBE_RUN_SETTINGS, file?.data?.[ENSCRIBE_RUN_SETTINGS]],
    [TAG_SETTINGS, own ? new Map(Object.entries(own)) : null],
    ...[ENSCRIBE_CONFIG, ENSCRIBE_BOX_SETTINGS, ENSCRIBE_SITE_SETTINGS].map((place) => [place, file?.data?.[place]]),
  ];
  for (const [from, settings] of places) {
    const value = settings?.get?.(key);
    if (value !== undefined) return { value, from };
  }
  return { value: undefined, from: null };
}

/**
 * The run's settings (master-document.md, "The command line's settings"): what the command line gives as `--name=value`,
 * or a program as the pipeline's option `settings`, read by the check a `<config>` is read by. A switch takes `true` or
 * `false`, as the values or as the words. A name that is no setting, a word its setting does not take, and a retired word
 * set nothing, and `say` is told of each but the last: the command line and the run's file each say them once.
 *
 * @param {Map<string, *>|Record<string, *>|null|undefined} given - the settings by their `<config>` names
 * @param {(words: string) => void} [say]
 * @returns {Map<string, *>}
 */
export function readRunSettings(given, say = () => {}) {
  return readGivenSettings(given, (words) => say(words), 'the run');
}

/**
 * A minipage's own settings, from its tag (minipage.md, "What a minipage takes on its tag"; reply 39-121): the
 * settings a box takes (isBoxSetting, the numbering settings), read as the run's are. A setting of the whole document
 * written on the tag is said, and not used (Ariel, 31 December 2026, Q8), and so is a word a setting does not take. The
 * tag's other words (its caption, `+numbered`) are the box's own, which the gate reads.
 *
 * @param {{ tagname: string, kwargs?: object, booleans?: object }} node - the `<minipage>` tag
 * @param {(words: string) => void} [say]
 * @returns {Map<string, *>}
 */
export function readBoxSettings(node, say = () => {}) {
  const written = (key, value) => `\`<${node.tagname} ${typeof value === 'boolean' ? `${value ? '+' : '-'}${key}` : `${key}=${value}`}>\``;
  const given = new Map();
  for (const [key, value] of [...Object.entries(node.kwargs ?? {}), ...Object.entries(node.booleans ?? {})]) {
    if (!isConfigKwarg(key)) continue;
    if (!isBoxSetting(key)) { say(`${written(key, value)}: \`${key}\` holds for the whole document, and is set in its \`<config>\`. This one is not used.`); continue; }
    given.set(key, value);
  }
  return readGivenSettings(given, (words, key, value) => say(`${written(key, value)}: ${words}`), 'the box');
}

/** Settings given by their `<config>` names, read by the check a `<config>` is read by: the run's or a box's. */
function readGivenSettings(given, say, whose) {
  const settings = new Map();
  for (const [key, written] of given instanceof Map ? given : Object.entries(given ?? {})) {
    if (!isConfigKwarg(key)) { say(`\`${key}\` is not a setting of a document, so it is not used`, key, written); continue; }
    const value = isBooleanConfigKwarg(key) && (written === 'true' || written === 'false') ? written === 'true' : written;
    if (isRetiredConfigValue(key, value)) continue;
    if (validateConfigValue(key, value)) { say(`\`${key}\` takes ${acceptedValueWords(key)}, not \`${written}\`, so this setting of ${whose} is not used`, key, written); continue; }
    settings.set(key, value);
  }
  return settings;
}

// Whether a word is the name of a document setting, whether that setting is a switch or takes any word, and whether a
// word is a value it takes: what the command line's reader asks of `--name=value`, a bare `--name` and the word after it
// (cli.js), by the one list of settings.
export { isConfigKwarg, isBooleanConfigKwarg, isConfigFreeValued, validateConfigValue } from './apparatus-allowlists.js';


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
 * An on/off setting (a switch) where it governs: `true` or `false`, from the first place that sets it (settingAt; the gate
 * gives a switch in that one form), else `defaultValue`.
 *
 * @param {import('vfile').VFile|{data?: object}|null|undefined} file - the run's file
 * @param {string} key - the setting's name
 * @param {Record<string, *>|null|undefined} own - the tag's own settings (settingAt), or null
 * @param {boolean} defaultValue - the value where no place sets it
 * @returns {boolean}
 */
export function readSettingBool(file, key, own, defaultValue) {
  const setting = settingAt(file, key, own);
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
