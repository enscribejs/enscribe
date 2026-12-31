// Helper for reading boolean kwargs from enscribeTag nodes.
//
// An on/off setting is written `+key`, `-key`, `key=true` or `key=false` (shorthand-syntax.md, "Boolean argument
// naming"). The gate keeps every one of those forms in node.booleans, true or false, for every flag the tag it makes
// lists, a shorthand's host's included (reply 144 to session 29), so a flag is read there alone: every tag that reaches
// here after the gate lists the flag it is read for.
//
// Priority: booleans > config > default.

import { readConfigBool } from './config-helpers.js';

/**
 * Read a flag of a node, falling back to the document's setting then a
 * hardcoded default.
 *
 * @param {object} node       - enscribeTag node, after the gate
 * @param {string} key        - the flag's name (e.g. 'numbered')
 * @param {Map|null} config   - document config from file.data.enscribeConfig
 * @param {string} configKey  - config map key (e.g. 'number-equations')
 * @param {boolean} [defaultValue=true] - fallback if not set anywhere
 * @returns {boolean}
 */
export function readBoolKwarg(node, key, config, configKey, defaultValue = true) {
  // 1. The flag, in any form.
  if (node.booleans?.[key] !== undefined) {
    return node.booleans[key];
  }
  // 2. Document-level config override, then 3. the hardcoded default — both via the
  //    config-only boolean reader (F12), so the `!== 'false'` config coercion lives in
  //    exactly one place. Byte-identical: config.has true → `!== 'false'`; absent → default.
  return readConfigBool(config, configKey, defaultValue);
}
