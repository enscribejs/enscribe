// Helper for reading boolean kwargs from enscribeTag nodes.
//
// An on/off setting is written `+key`, `-key`, `key=true` or `key=false` (shorthand-syntax.md, "Boolean argument
// naming"). The gate keeps every one of those forms in node.booleans, true or false, for every flag the tag it makes
// lists, a shorthand's host's included (reply 144 to session 29), so a flag is read there alone: every tag that reaches
// here after the gate lists the flag it is read for.
//
// Priority, the one order of a setting (settingAt; master-document.md, "One order, the command line first"): the run's
// setting > the tag's flag > the nearest file's setting > default. A flag with no setting behind it: the tag's flag >
// default.

import { readSettingBool } from './config-helpers.js';

/**
 * Read a flag of a node where it has a setting behind it, as the tag's own value of that setting: the one reader asks the
 * run's setting first, then the flag, then the setting of the nearest file that sets it (settingAt), then a hardcoded
 * default. A flag with no setting behind it is the tag's, else the default.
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
  // The flag, in any form.
  const flag = node.booleans?.[key];
  if (!file || !configKey) return flag ?? defaultValue;
  // The flag is the tag's own value of the setting, which the one reader asks after the run's.
  return readSettingBool(file, configKey, flag === undefined ? null : new Map([[configKey, flag]]), defaultValue);
}
