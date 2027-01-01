// The authoring directives (notes/specs/shorthand-syntax.md, "Authoring directives"; reply 90 to session 41, (B)): the
// tags that tell Enscribe to bring in a file. A step of the run reads each and puts the file's words where they go, so a
// directive never reaches eHTML and has no entry in the vocabulary, whose entries are eHTML's elements. This is the one
// table of them. It stands in the authoring package's core, which the reader, the interpreter and assembly each read
// already: the finder (core/tag-forms.js), the reader's states (READER_PLACES, interpreter/lib/content-model.js),
// assembly (master-document/assemble.js), the website's footer (master-document/site-footer.js) and the editor's list
// of known tags (interpreter/lib/known-tags.js) each ask it, and none keeps a list of its own. Browser-safe.

/**
 * @typedef {object} Directive
 * @property {'top'} place - where it stands, as the vocabulary's `source_position` says it: the top of a file
 * @property {'nothing'} holds - what it holds: no words, so its opener is never a long form
 * @property {string} file - the setting that names its file
 */

/** @type {Readonly<Record<string, Readonly<Directive>>>} */
export const DIRECTIVES = Object.freeze({
  // Read by assembly, which puts the file's words in its place; on a line of its own at the top of a file
  // (master-document.md §Transclusion, "Where an include is followed").
  include: Object.freeze({ place: 'top', holds: 'nothing', file: 'src' }),
  // Read by the website's build, which shows the file's words below every page; at the top of a website's main file
  // (master-document.md, the footer's line).
  footer: Object.freeze({ place: 'top', holds: 'nothing', file: 'src' }),
});

/** Whether a tag, by its name, is an authoring directive. */
export const isDirective = (name) => Object.hasOwn(DIRECTIVES, name);
