// Which tags Enscribe knows (#873; notes/specs/source-constructs.md, "The list the editor gets").
//
// A tag is known if the vocabulary has it, or if it is an authoring directive, which a step reads before the vocabulary
// is asked: assembly puts the file an `<include>` names in its place, and a website's build shows the file its `<footer
// src>` names below every page. The directives' table names them (core/directives.js; shorthand-syntax.md, "Authoring
// directives"), so no list of tag names stands here.

import { VOCABULARY } from '@enscribejs/ehtml';
import { canonicalTagnameIn } from '../plugins/normalize-to-canonical.js';
import { isDirective } from '../../core/directives.js';

/**
 * Whether Enscribe knows a tag, by the name the gate gives it in a document of this kind (canonicalTagnameIn, #875).
 *
 * @param {string} tagname - as written
 * @param {{ isBook: boolean }} [ctx] - the kind of document the tag stands in; with none, an article
 * @returns {boolean}
 */
export function isKnownTag(tagname, ctx) {
  const name = canonicalTagnameIn(tagname, ctx);
  return !!VOCABULARY[name] || isDirective(name);
}
