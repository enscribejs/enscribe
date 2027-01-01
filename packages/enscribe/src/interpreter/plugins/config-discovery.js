// Phase 1 — Configuration discovery plugin.
//
// Walks the entire mdast tree (recursively through both mdast `children` and
// enscribeTag `content` arrays) finding every <config> block the reading left
// as one, and extracts their kwargs into a settings Map on the unified VFile
// (file.data.enscribeConfig). The AST is not modified.
//
// The reading leaves a <config> only where the vocabulary places it, between a
// file's parts (after a heading, at the file's end); inside a tag (<meta>, an
// aside) it shows one as typed, so no setting of it reaches here
// (master-document.md, §<config>).
//
// Kwarg validation (AUD-13): performed at the normalize-to-canonical gate
// (plugins/normalize-to-canonical.js) per the apparatus-tag reconciliation
// (2026-05-25). By the time this plugin runs, every <config> node's kwargs
// have been validated against the allowlist; unknown kwargs are already
// dropped with diagnostics emitted at the gate. This plugin checks each
// value against its key (#401): what its key takes goes into the settings Map;
// a retired word and a warned value are no setting (#836, #529).
//
// A file holds one <config>: the reading shows a second one in a file as typed (shorthand-syntax.md, "A tag allowed
// once"), and the grammar keeps the first of a setting written twice in one tag. Assembly shows a <config> in a file it
// brings in as typed (master-document.md, §<config>), so the one found here is the main file's; a page of a website can
// hold two, its own file's and one in the menu's text after its item, and they merge. The first setting of a key stands (Ariel, 31 December
// 2026: "Where only one is allowed, the first one stands. A later one is not used, and the author is told.";
// master-document.md, §<config>): a later one is not used, and the run warning `config:set-twice` says so at its tag.
// Document-order traversal is preserved, so "first" is first in reading order.
//
// On a page of a website (a run given its website's settings, ENSCRIBE_SITE_SETTINGS), a setting that holds for the
// whole website only (`sitewide`, config-options-doc.js) is not the page's: the run warning `config:website-setting`
// says at its tag that the website's main file sets it, and it is left out of the map, so the one reader of settings
// gives the website's (master-document.md, "A website's settings reach its pages").

import { isEnscribeTag } from '../../core/tag.js';
import { ENSCRIBE_CONFIG, ENSCRIBE_DOC_TYPE, ENSCRIBE_SITE_SETTINGS } from '../../core/file-data-keys.js';
import { tagnamesInCategory } from '../lib/vocab-categories.js';
import { validateConfigValue, isRetiredConfigValue, isBooleanConfigKwarg } from '../lib/apparatus-allowlists.js';
import { isSitewideSetting, settingScope } from '../lib/config-options-doc.js';

// #251: "is this a <config>?" derives from the vocab `configuration` category —
// the single source the #232 capstone established (normalize-to-canonical.js's
// CONFIGURATION_TAGS). Today the category is exactly {config}, so this is
// byte-identical to the former `tagname === 'config'` side-check; a second
// configuration tag would be discovered automatically instead of silently missed.
const CONFIGURATION_TAGS = tagnamesInCategory('configuration');

/**
 * Recursively visit every enscribeTag in a configuration-category tag in the
 * tree, descending through both mdast `children` and enscribeTag `content` arrays.
 */
function visitConfigs(nodes, visit) {
  for (const node of (nodes ?? [])) {
    if (isEnscribeTag(node) && CONFIGURATION_TAGS.has(node.tagname)) {
      visit(node);
    }
    // Descend through mdast children.
    if (node && Array.isArray(node.children)) {
      visitConfigs(node.children, visit);
    }
    // Descend through enscribeTag content arrays (skip opaque content).
    if (isEnscribeTag(node) && Array.isArray(node.content) && !node.isOpaqueContent) {
      visitConfigs(node.content, visit);
    }
  }
}

/**
 * @returns {(tree: import('mdast').Root, file: import('vfile').VFile) => void}
 */
export function enscribeConfigDiscovery() {
  return (tree, file) => {
    const config = new Map();
    const onWebsite = file?.data?.[ENSCRIBE_SITE_SETTINGS] != null;   // a page of a website
    const type = file?.data?.[ENSCRIBE_DOC_TYPE] ?? null;               // the kind of document (doc-type.js, before this)

    visitConfigs(tree.children ?? [], (node) => {
      // A flag is kept with the tag's flags (shorthand-syntax.md, "Boolean argument naming"), whichever way it was written
      // (`+toc`, `toc=true`): it is the setting, `true` or `false`, in the one form the gate gave it, which every reader of
      // the settings reads (cause 6 of review 4: a setting has one form below the gate). A signed name that is not one of
      // <config>'s flags is no setting (`+flooble`).
      const flags = Object.entries(node.booleans ?? {}).filter(([key]) => isBooleanConfigKwarg(key));
      const kwargs = { ...(node.kwargs ?? {}), ...Object.fromEntries(flags) };
      for (const [key, value] of Object.entries(kwargs)) {
        // #836: a word the key once took and no longer means anything by (the numbering keys'
        // `labeled` and its spelling `labelled`) is accepted, says nothing, and is no setting: it sets
        // nothing and unsets nothing. The tree is not touched, so lift / lower write it back.
        if (isRetiredConfigValue(key, value)) continue;
        // #401: value validation, at the one place config enters the system. A recognized
        // key with an unusable value is a WARNED default — the message rides the #402
        // seam with the authored position. #529: and it is no setting, as a retired word is,
        // so it sets nothing and unsets nothing, and no reader is ever given a value its key does
        // not accept. Key validation stays at the normalize gate; xref-prefix-* wildcards and
        // free-valued keys pass untouched.
        const problem = validateConfigValue(key, value);
        if (problem) { file?.message?.(problem, node, 'config:invalid-value'); continue; }
        // A setting of another kind of document (Q8, 31 December: "Should a setting written in a document it does not
        // apply to be reported?" "Yes."): said where it stands, and not used (its `scope`, config-options-doc.js).
        const other = otherKindOf(key, type, onWebsite);
        if (other) { file?.message?.(otherKindWords(key, other, type), node, 'config:other-kind'); continue; }
        // A setting of the whole website, on one of its pages: said where it stands, and not the page's.
        if (onWebsite && isSitewideSetting(key)) { file?.message?.(websiteSettingWords(key), node, 'config:website-setting'); continue; }
        // The first setting of a key stands; a later one is said where it stands, and not used.
        if (config.has(key)) { file?.message?.(setTwiceWords(key, config.get(key)), node, 'config:set-twice'); continue; }
        config.set(key, value);
      }
    });

    if (file) {
      file.data ??= {};
      file.data[ENSCRIBE_CONFIG] = config;
    }
  };
}

/**
 * The kind of document a setting serves, when this document is not of it, or null. A book's setting is a book's and its
 * parts', and a website's main file gives it to every page, a book's pages among them; a website's setting is its main
 * file's and its pages' (where a page's own is said as the website's, `config:website-setting`).
 * @param {string} key
 * @param {string|null} type - the document's kind (ENSCRIBE_DOC_TYPE), null where no step said it
 * @param {boolean} onWebsite - a page of a website
 * @returns {'book'|'website'|null}
 */
function otherKindOf(key, type, onWebsite) {
  if (type == null) return null;
  const scope = settingScope(key);
  if (scope === 'book-only' && !['book', 'book-part', 'website'].includes(type)) return 'book';
  if (scope === 'website-only' && type !== 'website' && !onWebsite) return 'website';
  return null;
}

/** What the run says of a setting of another kind of document. */
function otherKindWords(key, kind, type) {
  return `\`${key}\` is a setting of a ${kind}, and this document is ${/^[aeiou]/.test(type) ? 'an' : 'a'} ${type}: it is not used.`;
}

/** What the run says of a setting of the whole website written in one of its pages, or in its footer (master-document.md,
 *  "A website's settings reach its pages"). */
function websiteSettingWords(key) {
  return `\`${key}\` holds for the whole website, and is set in the website's main file. This one is not used.`;
}

/** What the run says of a setting written again (master-document.md, §<config>): the setting and the value that stands. */
function setTwiceWords(key, standing) {
  return `\`${key}\` is already set, to \`${standing}\`, by an earlier <config>. The first setting stands: this one is not used.`;
}
