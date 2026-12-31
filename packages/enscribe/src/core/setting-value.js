// How a setting's value is written in source (escape-rules-spec.md, "Writing a value back"; #573), and an on/off
// setting's sign (flagSource). The one writer of a value and of a flag: the converters' writer (packages/cli/src/serialize-canonical.js) and the settings panel's rewrite of a
// `<config>` (interpreter/lib/config-source-edit.js) both write through it (#1099). It lives in the engine so that the
// panel, which runs in the browser, can use it.

// The grammar's generated parser: asked how a bracketed list's item reads back (grammarReads).
import { parse as parseTag } from '../parser/generated/parser.js';
// The reader, as a document is read (the tag finder, then the grammar): asked which values read back bare (readerReads).
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { languageParser } from '../interpreter/lib/content-model.js';

/**
 * Does the grammar read the attribute `source` back as exactly `expected` in the tag-node
 * field `field`? A spelling the parser cannot read makes it throw (that is how a Peggy
 * parser says "no"), or come back cut short (`a,b` → `a`) or as some other attribute
 * (`@fig:x` → an @ref); each is a "no".
 */
export function grammarReads(source, field, expected) {
  let tag;
  try {
    tag = parseTag(`<x ${source}>`);
  } catch {
    return false;
  }
  return JSON.stringify(tag[field]) === JSON.stringify(expected);
}

/**
 * An attribute value as source. Bare is the house style of canonical output
 * (`<meta type=article>`, `<list ordered start=3>`); a value is quoted only when its bare
 * spelling would not read back as itself. The reader is asked, as a document is read — the tag
 * finder, then the grammar; no copy of their rules is kept here to drift from them — and it is
 * asked about the place where a value is hardest to read: written last in a long form's opener,
 * before its `>`, with words after it. There a slash at the value's end and the `>` read as the
 * tag closing itself, and the tag's words fall out of it (#962). A value that reads back there
 * reads back after `name=` in every form the writer writes. (The writer asks about a bracketed
 * list's item too, with another item after it, of the grammar: grammarReads.)
 */
export const readsBareAfterEquals = (s) => readerReads(s);
export const kwargValue = (v) => bareOrQuoted(v, readsBareAfterEquals);

let READER = null;
const READ_BACK = new Map();
/** The words a tag holds, as the reader gives them: its text, kept as typed, or its nodes' text. */
const wordsIn = (content) => (typeof content === 'string' ? content
  : (Array.isArray(content) ? content : []).map((n) => (typeof n?.value === 'string' ? n.value : wordsIn(n?.children ?? n?.content))).join(''));
/** Does the reader read `<x k=VALUE>`, words, `</x>` back as one long form `x` holding its words, with `k` the value? */
function readerReads(s) {
  if (READ_BACK.has(s)) return READ_BACK.get(s);
  READER ??= unified().use(remarkParse).use(languageParser()).freeze();
  const [tag] = READER.parse(`<x k=${s}>\nw\n</x>\n`).children;
  const reads = tag?.type === 'enscribeTag' && tag.tagname === 'x' && tag.form === 'long' && !tag.selfClosing
    && wordsIn(tag.content).trim() === 'w' && JSON.stringify(tag.kwargs) === JSON.stringify({ k: s });
  READ_BACK.set(s, reads);
  return reads;
}

/**
 * An on/off setting as source: `+name` when it is on, `-name` when it is off (shorthand-syntax.md, "Boolean argument
 * naming"). The writer of a flag for the converters' writer and the settings panel's rewrite alike.
 */
export const flagSource = (name, on) => `${on === false ? '-' : '+'}${name}`;

/**
 * `v` bare where `readsBackBare` says it reads back so, else quoted (escape-rules-spec.md, "Writing a value back";
 * #573): with `"`, or `'` when the value holds `"` and no `'`. That quote mark, and a backslash before it, before
 * another backslash or at the end, take a backslash before them.
 */
export function bareOrQuoted(v, readsBackBare) {
  const s = String(v ?? '');
  if (readsBackBare(s)) return s;
  const q = s.includes('"') && !s.includes("'") ? "'" : '"';
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === q) out += '\\' + c;
    else if (c === '\\' && (i + 1 === s.length || s[i + 1] === '\\' || s[i + 1] === q)) out += '\\\\';
    else out += c;
  }
  return q + out + q;
}
