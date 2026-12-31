// Helper for reading boolean kwargs from enscribeTag nodes.
//
// An on/off setting is written `+key`, `-key`, `key=true` or `key=false` (shorthand-syntax.md, "Boolean argument
// naming"). The gate keeps every one of those forms in node.booleans, true or false, for every flag the tag it makes
// lists, a shorthand's host's included (reply 144 to session 29), so a flag is read there alone: every tag that reaches
// here after the gate lists the flag it is read for.
//
// Priority: the tag's flag > the nearest file's setting (settingAt) > default.

import { settingAt } from './config-helpers.js';

/**
 * Read a flag of a node, falling back to the setting of the nearest file that sets it, where the node stands
 * (settingAt; master-document.md, §<config>), then a hardcoded default.
 *
 * @param {object} node       - enscribeTag node, after the gate
 * @param {string} key        - the flag's name (e.g. 'numbered')
 * @param {import('vfile').VFile|{data?: object}|null} file - the run's file, which holds the settings; null for a flag
 *   with no setting behind it
 * @param {string|null} configKey - the setting's name (e.g. 'number-equations')
 * @param {boolean} [defaultValue=true] - fallback if not set anywhere
 * @returns {boolean}
 */
export function readBoolKwarg(node, key, file, configKey, defaultValue = true) {
  // 1. The flag, in any form.
  if (node.booleans?.[key] !== undefined) {
    return node.booleans[key];
  }
  // 2. The setting where the node stands, as the gate gave it (`true` or `false`), then 3. the hardcoded default.
  const setting = file && configKey ? settingAt(file, configKey, node) : undefined;
  return setting === undefined ? defaultValue : setting === true;
}
