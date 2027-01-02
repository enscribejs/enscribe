// Words a tag takes and does not read (notes/specs/principles.md, "Words a tag does not read are shown as typed"; reply
// 36-24, group F of #958). A tag whose words are read as something else (an <include>'s file, a table's rows) and that
// is given words it cannot read keeps no word from the page: the words are shown as typed where the tag stands, and the
// run says so in one sentence, the same for every such tag. The page's form is the one form of characters shown as
// typed: a paragraph holding a text marked shown as typed (core/as-typed.js, typedParagraphNode).

/** The rule of the run warning, after each reader's own origin (`assembly:`, `table:`). */
export const WORDS_NOT_READ_RULE = 'words-not-read';

/**
 * The one sentence of words a tag does not read: what the words are, where they stand, what the page does with them,
 * and why, in the words the reader gives. As the reader's sentence for a tag its place does not read ("config — not
 * read inside `<aside>`; shown as typed. …").
 * @param {string} tagname - the tag that holds the words
 * @param {string} why - one sentence: what the tag reads instead
 * @returns {string}
 */
export function wordsNotReadSentence(tagname, why) {
  return `words — not read inside <${tagname}>; shown as typed. ${why}`;
}

/**
 * The words as typed, their ASCII spacing at the ends aside (a bar is followed by a space; a body over lines by its
 * line breaks), or '' when the tag holds none.
 * @param {unknown} words - a tag's words as the file has them, while they are still one string
 * @returns {string}
 */
export function typedWords(words) {
  return typeof words === 'string' ? words.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, '') : '';
}

/**
 * A tag's words as the file has them. The one reading keeps a tag's words as the children it read, and no string of them
 * (recursive-content-spec.md, "A tag's words are read once"), but it says where they stand: the tag's `words` part
 * (from-markdown.js). So the words are read there, in the text of the file the tag was read from. A tag made by code, with
 * no such part, gives its words where they are still a string.
 * @param {object} node - the tag
 * @param {string} [text] - the text of the file it was read from
 * @returns {string} as `typedWords`
 */
export function typedWordsOf(node, text) {
  const part = (node?.constructs ?? []).find((construct) => construct.kind === 'words');
  const from = part?.start?.offset;
  const to = part?.end?.offset;
  if (typeof text === 'string' && typeof from === 'number' && typeof to === 'number') return typedWords(text.slice(from, to));
  return typedWords(node?.content);
}
