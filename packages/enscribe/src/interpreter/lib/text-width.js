// The text's width (notes/specs/page-columns.md, "The text's width"): what `<config text-width>` may say, and the
// length it becomes. The one statement of it: config discovery asks it what is not a text width (validateConfigValue),
// and the writer of the document's stylesheet values (document-tokens.js) asks it for the length it writes.

/** The units of a line's width: the page's own sizes and a count of characters. A share (`%`, `vw`) is a share of a
 *  window, not a line's width, and a print unit (`cm`, `pt`) is not how a screen's text is measured. */
export const TEXT_WIDTH_UNITS = Object.freeze(['rem', 'px', 'em', 'ch']);

const LENGTH = new RegExp(`^(\\d+(?:\\.\\d+)?|\\.\\d+)(${TEXT_WIDTH_UNITS.join('|')})$`, 'i');

/**
 * The length a `text-width` says, written with its leading zero and its unit in small letters, or null when it says
 * none: a number with no unit, another unit, or zero (no text at all).
 * @param {unknown} value - the setting as written
 * @returns {string|null}
 */
export function textWidth(value) {
  if (value == null) return null;
  const m = String(value).trim().match(LENGTH);
  if (!m || Number(m[1]) === 0) return null;
  return `${m[1].startsWith('.') ? `0${m[1]}` : m[1]}${m[2].toLowerCase()}`;
}
