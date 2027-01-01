// A tag shown as its characters where it has no meaning (principles.md: "Tags are printed in plain text possibly with a
// warning."; title.md, "A title is written in one place"). The step that finds such a tag marks it and says why; the
// page's writer and the exports write it as typed, as they write a tag the vocabulary does not hold
// (interpret-plugin.js, makeUnknownElement; packages/cli/src/pandoc-export.js), and no reader of a title takes it.
// `enscribe lift` writes it as the author wrote it: the mark is no part of the source.
// LIFESPAN: the reader's states (session 41's `reader-states-lines`) say from the vocabulary where each tag may stand,
// and show one that may not stand there as typed; this mark moves there when they are on `main`.

/** Mark a tag to be shown as typed. @param {object} node @returns {object} the node */
export const markAsTyped = (node) => {
  node.data = { ...(node.data ?? {}), asTyped: true };
  return node;
};

/** Whether a tag is shown as typed. @param {object} node @returns {boolean} */
export const isShownAsTyped = (node) => node?.data?.asTyped === true;
