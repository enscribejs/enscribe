// Characters shown as typed where they stand, in the one form the reader gives a tag it does not read where it stands
// (shorthand-syntax.md, "What each place reads"; design-typed-in-the-reader-1): a text marked `shownAsTyped`, which the
// page writes as its characters (interpreter/index.js, the text handler: `verbatim`), the exports write as typed, and
// `lift` writes as the author wrote it. A step after the reader that finds such characters (assembly, for a `<config>`
// in a part's own file or a title given twice; a tag's words it does not read, core/words-not-read.js) makes the same.

/**
 * Characters shown as typed, as a paragraph of their own.
 * @param {string} typed - the characters, as the file has them
 * @param {object} [position] - where they stand
 * @returns {object} an mdast paragraph holding one text marked shown as typed
 */
export const typedParagraphNode = (typed, position) =>
  ({ type: 'paragraph', children: [{ type: 'text', value: typed, data: { shownAsTyped: true } }], ...(position ? { position } : {}) });

/**
 * Whether a node holds a text marked shown as typed, or is one.
 * @param {object} node
 * @returns {boolean}
 */
export const holdsTypedText = (node) => Boolean(node?.data?.shownAsTyped) || (node?.children ?? []).some(holdsTypedText);
