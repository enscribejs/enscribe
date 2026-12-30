// Helper for reading boolean kwargs from enscribeTag nodes.
//
// An on/off setting is written `+key`, `-key`, `key=true` or `key=false` (shorthand-syntax.md, "Boolean argument
// naming"). For a name the tag lists as a flag, the gate keeps every one of those forms in node.booleans, true or
// false. A name the tag does not list stays as written: a sign in node.booleans, `key=true|false` in node.kwargs as the
// string 'true' or 'false' (`<diagram numbered=false>`: the diagram's entry lists no `numbered`; a shorthand such as
// `<csv>` has no entry, and the gate reads a tag's flags by its name as written).
//
// Priority: booleans > kwargs > config > default.

import { readConfigBool } from './config-helpers.js';

/**
 * Read a boolean kwarg from a node, falling back to document config then a
 * hardcoded default.
 *
 * @param {object} node       - enscribeTag node
 * @param {string} key        - kwarg name (e.g. 'numbered')
 * @param {Map|null} config   - document config from file.data.enscribeConfig
 * @param {string} configKey  - config map key (e.g. 'number-equations')
 * @param {boolean} [defaultValue=true] - fallback if not set anywhere
 * @returns {boolean}
 */
export function readBoolKwarg(node, key, config, configKey, defaultValue = true) {
  // 1. A flag, in any form, on a tag that lists it; a sign on one that does not.
  if (node.booleans?.[key] !== undefined) {
    return node.booleans[key];
  }
  // 2. key=true / key=false on a tag that does not list key as a flag — the string 'true' or 'false'.
  if (node.kwargs?.[key] !== undefined) {
    return node.kwargs[key] !== 'false';
  }
  // 3. Document-level config override, then 4. the hardcoded default — both via the
  //    config-only boolean reader (F12), so the `!== 'false'` config coercion lives in
  //    exactly one place. Byte-identical: config.has true → `!== 'false'`; absent → default.
  return readConfigBool(config, configKey, defaultValue);
}
