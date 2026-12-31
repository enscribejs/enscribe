// Phase 1 — Configuration discovery plugin.
//
// Walks the entire mdast tree (recursively through both mdast `children` and
// enscribeTag `content` arrays) finding every <config> block — at root,
// inside <meta>, inside sections, anywhere. Extracts their kwargs and
// populates a settings Map on the unified VFile (file.data.enscribeConfig).
// The AST is not modified.
//
// Recursive walk: closes formerly-PG-9 ("deeply-nested <config> not read");
// before that fix, a <config> nested inside <meta> or a section was silently
// ignored. The walk visits the entire tree because <config> blocks should be
// findable in any authoring position — the spec says configuration declared
// anywhere is available everywhere.
//
// Kwarg validation (AUD-13): performed at the normalize-to-canonical gate
// (plugins/normalize-to-canonical.js) per the apparatus-tag reconciliation
// (2026-05-25). By the time this plugin runs, every <config> node's kwargs
// have been validated against the allowlist; unknown kwargs are already
// dropped with diagnostics emitted at the gate. This plugin checks each
// value against its key (#401): what its key takes goes into the settings Map;
// a retired word and a warned value are no setting (#836, #529).
//
// Multiple <config> blocks merge; later entries override earlier ones for
// the same key. Document-order traversal is preserved.
//
// Each <config>'s settings are the file's it is written in (master-document.md, §<config>): the main file's go into
// file.data.enscribeConfig, as always; a part's own file's (the nearest of the parts its place says: partFiles) into
// its own map, which settingAt (lib/config-helpers.js) reads. A setting a part's own file may not set
// (settingHoldsForPart) is said there, `config:not-in-part`, and goes into no map. A box's own run (a minipage's
// words, read in a run of their own) is no file: every <config> in it is the box's own (minipage.md), as before.

import { isEnscribeTag } from '../../core/tag.js';
import { ENSCRIBE_CONFIG, ENSCRIBE_PART_SETTINGS, ENSCRIBE_MINIPAGE_SUBRUN } from '../../core/file-data-keys.js';
import { placeParts } from '../../core/message-file.js';
import { settingHoldsForPart } from '../lib/config-options-doc.js';
import { tagnamesInCategory } from '../lib/vocab-categories.js';
import { validateConfigValue, isRetiredConfigValue, isBooleanConfigKwarg } from '../lib/apparatus-allowlists.js';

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
    // Each part's own file's settings, by the file (master-document.md, §<config>).
    const parts = new Map();
    const box = Boolean(file?.data?.[ENSCRIBE_MINIPAGE_SUBRUN]);

    visitConfigs(tree.children ?? [], (node) => {
      const part = box ? '' : (placeParts(node.position)[0] ?? '');
      const settings = part ? (parts.get(part) ?? parts.set(part, new Map()).get(part)) : config;
      // A flag is kept with the tag's flags (shorthand-syntax.md, "Boolean argument naming"), whichever way it was written
      // (`+toc`, `toc=true`): it is the setting, `true` or `false`, in the one form the gate gave it, which every reader of
      // the settings reads (cause 6 of review 4: a setting has one form below the gate). A signed name that is not one of
      // <config>'s flags is no setting (`+flooble`).
      const flags = Object.entries(node.booleans ?? {}).filter(([key]) => isBooleanConfigKwarg(key));
      const kwargs = { ...(node.kwargs ?? {}), ...Object.fromEntries(flags) };
      for (const [key, value] of Object.entries(kwargs)) {
        // A setting for the whole document, written in a part's own file, is said there and not used.
        if (part && !settingHoldsForPart(key)) { file?.message?.(notInPartWords(key), node, 'config:not-in-part'); continue; }
        // #836: a word the key once took and no longer means anything by (the numbering keys'
        // `labeled` and its spelling `labelled`) is accepted, says nothing, and is no setting:
        // like any later entry it replaces an earlier one, leaving the key unset. The tree is not
        // touched, so lift / lower write it back.
        if (isRetiredConfigValue(key, value)) { settings.delete(key); continue; }
        // #401: value validation, at the one place config enters the system. A recognized
        // key with an unusable value is a WARNED default — the message rides the #402
        // seam with the authored position. #529: and it is no setting, as a retired word is,
        // so every reader applies its own default, as the warning says, and no reader is
        // ever given a value its key does not accept. Key validation stays at the normalize
        // gate; xref-prefix-* wildcards and free-valued keys pass untouched.
        const problem = validateConfigValue(key, value);
        if (problem) { file?.message?.(problem, node, 'config:invalid-value'); settings.delete(key); continue; }
        // Later entries override earlier entries for the same key.
        settings.set(key, value);
      }
    });

    if (file) {
      file.data ??= {};
      file.data[ENSCRIBE_CONFIG] = config;
      if (parts.size) file.data[ENSCRIBE_PART_SETTINGS] = parts;
      else delete file.data[ENSCRIBE_PART_SETTINGS];
    }
  };
}

/** What the run says of a setting for the whole document written in a part's own file (master-document.md, §<config>). */
function notInPartWords(key) {
  return `\`${key}\` holds for the whole document, so a part's own file does not set it: it is not used here. Write it in the main file's <config>.`;
}
