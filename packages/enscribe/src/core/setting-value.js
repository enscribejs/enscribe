// How a setting's value is written in source (escape-rules-spec.md, "Writing a value back"; #573), and an on/off
// setting's sign (flagSource). The one writer of a value and of a flag: the converters' writer (packages/cli/src/serialize-canonical.js) and the settings panel's rewrite of a
// `<config>` (interpreter/lib/config-source-edit.js) both write through it (#1099). It lives in the engine so that the
// panel, which runs in the browser, can use it.

// The grammar's generated parser: asked which values read back bare (grammarReads).
import { parse as parseTag } from '../parser/generated/parser.js';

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
 * spelling would not read back as itself. The grammar's own parser is asked — no copy of
 * its value rules is kept here to drift from them — and it is asked about the place the
 * value will stand in: after `name=`. (The writer asks about a bracketed list's item too, with
 * another item after it; the list-item rule alone takes spaces, `|`, `<` and `>`, which the tag
 * finder — a stage ahead of the grammar — ends the attributes or the tag on.)
 */
export const readsBareAfterEquals = (s) => grammarReads(`k=${s}`, 'kwargs', { k: s });
export const kwargValue = (v) => bareOrQuoted(v, readsBareAfterEquals);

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
