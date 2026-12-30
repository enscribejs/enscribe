// The one rule for a file a document names by a web address (#1050; delivery-modes.md, "A file named by a web
// address"; master-document.md, "A part is a file of the project"). What Enscribe does with such a file depends on what
// the file is to the document, and on nothing else:
//
//   part   — a file that holds part of the document (an included file, a section's or a book part's file, a website's
//            page): a file of the project, not read from the web, on any surface;
//   used   — a file the document uses (a library, a citation style's file, a table's or a dataset's data): fetched;
//   shown  — a file the page shows (a picture, a website's icon): its address kept, the reader's browser loads it;
//   linked — a file the page links to: its address kept.
//
// What a file is to the document is the vocabulary's: each attribute that names a file says it (`file:`), as a
// positional entry says `kind: word` or `kind: address` (source-constructs.md). Every reader asks `webAddressAnswer`
// with the role of what it reads, on the command line and in a browser alike. Both fetches ask `notTheFile` of what
// came back. Browser-safe: it reads the vocabulary's data and nothing else.

import { VOCABULARY } from '@enscribejs/ehtml';

/** A web address: a scheme and `//` (`https://…`), or `//` and a host, which a browser reads on the page's own scheme. A
 *  scheme without `//` (`data:`, `mailto:`) names no file on another site. */
export const WEB_ADDRESS = /^(?:[a-z][a-z0-9+.-]*:)?\/\//i;

/** Whether a name is a web address. */
export const isWebAddress = (name) => typeof name === 'string' && WEB_ADDRESS.test(name);

/**
 * What the file an attribute names is to the document, as the vocabulary says (`file:` on the attribute), or null for an
 * attribute that names no file.
 * @param {string} tagname
 * @param {string} attribute
 * @returns {'part'|'used'|'shown'|'linked'|null}
 */
export function fileRole(tagname, attribute) {
  return VOCABULARY[tagname]?.enscribe_attributes?.kwargs?.[attribute]?.file ?? null;
}

/**
 * What the vocabulary says a tag's positional at `n` is: `address` or `word` (its `kind`), or null.
 * @param {string} tagname
 * @param {number} n
 * @returns {'address'|'word'|null}
 */
export function positionalKind(tagname, n) {
  return VOCABULARY[tagname]?.enscribe_attributes?.positional?.[n]?.kind ?? null;
}

const ANSWERS = { part: 'refused', used: 'fetched', shown: 'kept', linked: 'kept' };

/**
 * What a file named by a web address gets, by what it is to the document: a part is refused, a file the document uses
 * is fetched, a file the page shows or links to keeps its address.
 * @param {'part'|'used'|'shown'|'linked'} role
 * @returns {'refused'|'fetched'|'kept'}
 */
export function webAddressAnswer(role) {
  return ANSWERS[role];
}

/** Why a part named by a web address is not read: the rule's own sentence, which the run and the page say. */
export const PART_NOT_READ = 'a part of the document is a file of the project, and is not read from the web: download it into the project, and name it there';

/** Why what a web address answered is not read as the file. */
export const WEB_PAGE_NOT_FILE = "the address gave a web page, not the file: name the file's own address";

/** The reader's words for an address with no scheme (`//` and a host), which a command does not fetch: a page reads it
 *  on its own scheme, and a command has no page (delivery-modes.md, "A file named by a web address"; reply 42-64).
 *  Enscribe does not guess the scheme. */
export const NO_SCHEME = 'a command cannot fetch an address without its scheme: write it with one, as https://…';

/** Whether a web address has no scheme: `//` and a host. */
export const hasNoScheme = (name) => typeof name === 'string' && name.startsWith('//');

// Where a web page's first tag would stand (reply 42-64): after white space, which in JavaScript holds a byte-order
// mark (U+FEFF), and HTML comments, each ending where HTML's parser ends it: `<!-->` and `<!--->` are whole comments,
// and any other ends at its first `-->` or `--!>`; `<?…>`, such as an XML declaration, ends at its first `>` (reply
// 42-66). A comment that never ends holds what follows it. Read by position, one comment at a time, so a long lead
// costs time in step with its length and no stack: a single pattern over the whole lead overflowed the stack on ten
// million spaces in the suite's runner.
const SPACE = /\s*/y;
const COMMENT_END = /--!?>/g;
const PAGE_BEGINS = /<(?:!doctype\s+html|html)\b/iy;
function pageStart(text) {
  let at = 0;
  for (;;) {
    SPACE.lastIndex = at;
    SPACE.test(text);
    at = SPACE.lastIndex;
    if (text.startsWith('<?', at)) {                            // <?xml …?>, which HTML reads as a comment
      const end = text.indexOf('>', at + 2);
      if (end === -1) return at;
      at = end + 1;
      continue;
    }
    if (!text.startsWith('<!--', at)) return at;
    if (text.startsWith('>', at + 4)) { at += 5; continue; }     // <!-->
    if (text.startsWith('->', at + 4)) { at += 6; continue; }    // <!--->
    COMMENT_END.lastIndex = at + 4;
    const end = COMMENT_END.exec(text);
    if (end === null) return at;
    at = end.index + end[0].length;
  }
}

/**
 * Whether what a web address answered is not the file: the server says it sent a web page (`text/html`), and what came
 * back begins as one (after any white space, byte-order mark and HTML comments, an XML declaration among them,
 * `<!doctype html` or `<html`, in any case; replies 42-64 and 42-66). No reader of a file a document uses reads HTML,
 * so such an answer is never the file; a server that sends data and calls it a web page, as a server program does by
 * default, has it read (reply 42-63). An answer of no type said is read as it comes. A name that is not a web address
 * is a file of the page's own folder, not judged here. Both fetches ask it, the command line's and the browser's; it
 * holds for every site alike.
 * @param {string} name - the name as the document writes it
 * @param {string|null} contentType - the answer's `content-type`
 * @param {string|{ toString(): string }} text - what came back: its text, or, for a picture on the command line, its
 *   bytes (a Buffer), read as UTF-8 only when the server says it sent a web page
 * @returns {string|null} why it is not the file, or null
 */
export function notTheFile(name, contentType, text) {
  if (!isWebAddress(name) || !/^\s*text\/html\b/i.test(contentType ?? '')) return null;
  const answer = String(text ?? '');
  PAGE_BEGINS.lastIndex = pageStart(answer);
  return PAGE_BEGINS.test(answer) ? WEB_PAGE_NOT_FILE : null;
}
