// A spelling that is retired, read as the spelling it became (packages/ehtml/SPEC.md, "A spelling that is retired").
//
// When Ariel rules that one spelling of a thing stays, the others retire: each keeps working for one more release, read
// as the spelling it became, and the run says so, naming the spelling to write. The vocabulary lists each entry's retired
// spellings (`retired_spellings`: `written`, `now`, `until`), and this module is the one reader of that field. The gate
// calls it for every tag, where it writes a tag's settings in their one form, before any step after it reads them
// (normalize-to-canonical.js, `settingsInOneForm`), so no step after the gate meets an old spelling.

import { VOCABULARY } from '@enscribejs/ehtml';

/** One spelling as the field writes it: `name=` (any value), `name=value`, `@`, the reference's sign, or `<name>`, a tag
 *  inside the tag, which holds the value. */
function spelling(written) {
  if (written === '@') return { sign: '@' };
  const tag = /^<([a-z][a-z0-9-]*)>$/.exec(written);
  if (tag) return { tag: tag[1] };
  // A form of a tag's own words (`<cite key>`, `<cite @key, p. N>`): read by the reader that parses those words, which
  // asks the field (`retiredForm`); the gate's reader leaves it.
  const words = /^<([a-z][a-z0-9-]*) (.+)>$/.exec(written);
  if (words) return { words: words[2], of: words[1] };
  const at = written.indexOf('=');
  return { name: written.slice(0, at), value: at === written.length - 1 ? null : written.slice(at + 1) };
}

/** The retired spellings of each entry, by the entry's tag; an alias shares its entry, so it is read once, by its file. */
const RETIRED = new Map(Object.entries(VOCABULARY)
  .filter(([key, entry]) => entry._sourceFile === `${key}.md` && entry.retired_spellings?.length)
  .map(([key, entry]) => [key, entry.retired_spellings.map((r) => ({ from: spelling(r.written), to: spelling(r.now), until: r.until }))]));

/**
 * A retired form of a tag's own words, for the reader that parses them (plugins/cite-resolution.js): the entry's `now`,
 * a pattern in which the reader puts what the author wrote (`<cite @key, p. N>`), and its `until`; or null.
 * @param {string} tag - the entry, by its one name
 * @param {string} written - the form as the field writes it: `<cite key>`, or a setting, `page=`
 * @returns {{ now: string, until: string } | null}
 */
export function retiredForm(tag, written) {
  const entry = VOCABULARY[tag];
  const found = entry?._sourceFile === `${tag}.md` ? (entry.retired_spellings ?? []).find((r) => r.written === written) : null;
  return found ? { now: String(found.now), until: String(found.until) } : null;
}

/** Whether a tag's own name is retired (`<publication-date>`): the gate visits such a tag whatever it holds. */
export function hasRetiredName(tag) {
  return (RETIRED.get(tag) ?? []).some((r) => r.from.tag === tag);
}

/** The earlier of two releases (`0.7.0`), by their numbers. */
function earlier(a, b) {
  if (a === null) return b;
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  return (x[0] - y[0] || x[1] - y[1] || x[2] - y[2]) <= 0 ? a : b;
}

/**
 * One setting as it is written today. The retired spellings compose: `placement=side` is `position=side`, which is
 * `position=margin`. A spelling whose value is named is found before one that takes any value. `until` is the earliest
 * release that no longer reads a spelling passed through, or null where the setting was written as today's.
 * @returns {{ name?: string, sign?: string, value: string, until: string|null }}
 */
function todaysSpelling(retired, name, value) {
  let now = { name, value, until: null };
  for (let step = 0; step < retired.length && now.name !== undefined; step += 1) {
    const match = retired.find((r) => r.from.name === now.name && r.from.value === now.value)
      ?? retired.find((r) => r.from.name === now.name && r.from.value === null);
    if (!match) break;
    const until = earlier(now.until, match.until);
    if (match.to.sign || match.to.tag || match.to.words) return { sign: match.to.sign, tag: match.to.tag, words: match.to.words, value: now.value, until };
    now = { name: match.to.name, value: match.to.value ?? now.value, until };
  }
  return now;
}

/** A spelling as an author writes it: `position=margin`, the sign and its value, `@sec:a`, or the tag, `<doi | 10.1/x>`. */
const shown = (s) => (s.tag ? `<${s.tag} | ${s.value}>` : s.sign ? `${s.sign}${s.value}` : `${s.name}=${s.value}`);

/**
 * The one sentence for every retired spelling (packages/ehtml/SPEC.md, "A spelling that is retired"): what the author
 * wrote, on which tag, what it is read as, and what to write. A reader that parses a tag's own words (a citation's)
 * says its old forms in these words too, with the field's `until`.
 * @param {string} written - as the author wrote it, `placement=foot`
 * @param {string} tag - the tag it stands on, as written
 * @param {string} now - the spelling of today, as an author writes it
 * @param {string} until - the first release that does not read it
 */
export function retiredWords(written, tag, now, until) {
  const on = tag ? ` on \`<${tag}>\`` : '';
  return `\`${written}\`${on} is an old spelling, read as \`${now}\`; write \`${now}\`, since Enscribe ${until} will not read it.`;
}

/**
 * A value as it is written today: `todaysValue('code-block', 'language', 'emd')` is `enscribe` while the field lists
 * `language=emd` as retired, and any other value is itself. For a reader that reads a tag's word before the gate writes
 * it in its one form (core/dsl-registry.js, `isEnscribeLanguage`), so that it keeps no list of old spellings of its own.
 * @param {string} tag - the entry, by its one name
 * @param {string} name - the setting, or the name of the word
 * @param {string} value
 */
export function todaysValue(tag, name, value) {
  const retired = RETIRED.get(tag);
  if (!retired) return value;
  const now = todaysSpelling(retired, name, String(value));
  return now.name === name ? now.value : value;
}

/** The one kind of the warning, whichever reader says it. */
export const RETIRED_RULE = 'normalize-to-canonical:retired-spelling';

/**
 * Write a tag's retired spellings as today's, and say each in the run, in one sentence for every retired spelling.
 *
 * Where the tag gives the thing twice, once in each spelling, with two values, the first one written stands, and the
 * run says the other is not used; a reference's `@` counts as written before its settings. Given twice with one value,
 * the thing is given once.
 *
 * @param {object} node - an Enscribe tag
 * @param {string} tag - the entry the tag is, by the gate's one name for it (`canonicalTagname`)
 * @param {(words: string, node: object, origin: string) => void} say - where a message goes: the run's file
 */
export function retiredSpellingsInOneForm(node, tag, say) {
  // A tag's own name retired (`<publication-date>` is `<date>`): the node takes the name of today, and its settings and
  // words are read by that entry's field.
  const renamed = RETIRED.get(tag)?.find((r) => r.from.tag === tag);
  if (renamed) {
    say(retiredWords(`<${node.tagname}>`, null, `<${renamed.to.tag}>`, renamed.until), node, RETIRED_RULE);
    node.tagname = renamed.to.tag;
    tag = renamed.to.tag;
  }
  const retired = RETIRED.get(tag);
  const written = node.tagname;
  if (!retired) return;
  // A tag's word that has a name (the language of a code box, `emd`) is read as its `name=value` is.
  const named = new Set((VOCABULARY[tag]?.enscribe_attributes?.positional ?? []).map((item) => item?.name).filter(Boolean));
  if (Array.isArray(node.positional) && named.size) {
    node.positional = node.positional.map((word) => {
      if (typeof word !== 'string') return word;
      const match = retired.find((r) => named.has(r.from.name) && r.from.value === word && r.to.name === r.from.name);
      if (!match) return word;
      say(retiredWords(word, written, match.to.value, match.until), node, RETIRED_RULE);
      return match.to.value;
    });
  }
  if (!node.kwargs) return;
  const kwargs = {};
  const first = new Map();   // today's name, or the sign → { as: how the author wrote it, value: today's value }
  if (node.atRefs?.length) first.set('@', { as: `@${node.atRefs[0]}`, value: String(node.atRefs[0]) });
  for (const [name, raw] of Object.entries(node.kwargs)) {
    const now = todaysSpelling(retired, name, String(raw));
    // A setting whose spelling of today is in the tag's own words is read and said by the reader of those words.
    if (now.words) { kwargs[name] = raw; continue; }
    const as = `${name}=${raw}`;
    if (now.until !== null) say(retiredWords(as, written, shown(now), now.until), node, RETIRED_RULE);
    // A setting whose spelling of today is a tag inside stays for the step that makes that tag (the structured lift of
    // core/structured-elements.js): the reader says it, and the move stays where it is.
    if (now.tag) { kwargs[name] = raw; continue; }
    const key = now.sign ?? now.name;
    const before = first.get(key);
    if (before) {
      if (before.value !== now.value) {
        say(`\`<${written}>\` gives \`${now.sign ?? `${key}=`}\` twice; the first, \`${before.as}\`, stands, and \`${as}\` is not used.`,
          node, 'normalize-to-canonical:given-twice');
      }
      continue;
    }
    first.set(key, { as, value: now.value });
    if (now.sign) node.atRefs = [now.value];
    else kwargs[now.name] = now.until === null ? raw : now.value;
  }
  node.kwargs = kwargs;
  // A setting that is content was read before the gate, as the child of its name, which the reading marks with the
  // setting it came from (parser/recursive-content.js, `fromSetting`): the reader says it here, as for any setting.
  for (const child of childrenReadFromSettings(node)) {
    const from = child.fromSetting;
    const now = todaysSpelling(retired, from.name, String(from.value));
    if (now.tag === child.tagname && now.until !== null) say(retiredWords(`${from.name}=${from.value}`, written, shown(now), now.until), node, RETIRED_RULE);
  }
}

/**
 * The children a tag holds that the reading made from its settings that are content (parser/recursive-content.js,
 * `fromSetting`): in its content, or, for a tag whose body is kept as written (a table's rows), carried beside it in
 * `parts`. The gate visits such a tag whatever else it holds, since the setting has left it (`needsGateVisit`).
 * @param {object} node
 * @returns {object[]}
 */
export function childrenReadFromSettings(node) {
  return [...(Array.isArray(node?.content) ? node.content : []), ...(Array.isArray(node?.parts) ? node.parts : [])]
    .filter((child) => child?.type === 'enscribeTag' && child.fromSetting);
}
