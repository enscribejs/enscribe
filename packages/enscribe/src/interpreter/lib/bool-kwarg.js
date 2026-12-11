// Helper for reading boolean kwargs from enscribeTag nodes.
//
// Boolean attributes can be expressed in three ways in the authoring syntax:
//   +kwarg        → node.booleans.kwarg === true  (canonical boolean form)
//   -kwarg        → node.booleans.kwarg === false (canonical boolean form)
//   kwarg=true    → node.kwargs.kwarg === 'true'  (string form; less preferred)
//   kwarg=false   → node.kwargs.kwarg === 'false' (string form; less preferred)
//
// Priority: booleans > kwargs > config > default.
//
// The config step reads true/false, and — only when the caller says what they mean for THIS node —
// the words a key's declaration admits besides (#499: `labeled` on the numbering keys). This
// helper does not know what any word means; the caller passes `configWords`, e.g.
// `{ labeled: Boolean(node.id) }`.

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
 * @param {Object<string, boolean>|null} [configWords=null] - what each admitted config word
 *   (beyond true/false) means for this node, e.g. `{ labeled: Boolean(node.id) }` (#499)
 * @returns {boolean}
 */
export function readBoolKwarg(node, key, config, configKey, defaultValue = true, configWords = null) {
  // 1. +key / -key form — already stored as a real boolean.
  if (node.booleans?.[key] !== undefined) {
    return node.booleans[key];
  }
  // 2. key=true / key=false form — stored as the string 'true' or 'false'.
  if (node.kwargs?.[key] !== undefined) {
    return node.kwargs[key] !== 'false';
  }
  // 3a. A config word the caller gave a meaning for this node (#499: `labeled`).
  const configValue = config?.get?.(configKey);
  if (configWords && typeof configValue === 'string' && Object.hasOwn(configWords, configValue)) {
    return configWords[configValue];
  }
  // 3. Document-level config override, then 4. the hardcoded default — both via the
  //    config-only boolean reader (F12), so the `!== 'false'` config coercion lives in
  //    exactly one place. Byte-identical: config.has true → `!== 'false'`; absent → default.
  return readConfigBool(config, configKey, defaultValue);
}
