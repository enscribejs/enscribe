// A spelling that is retired, read as the spelling it became (packages/ehtml/SPEC.md, "A spelling that is retired").
//
// When Ariel rules that one spelling of a thing stays, the others retire: each keeps working for one more release, read
// as the spelling it became, and the run says so, naming the spelling to write. The vocabulary lists each entry's retired
// spellings (`retired_spellings`: `written`, `now`, `until`), and this module is the one reader of that field. The gate
// calls it for every tag, where it writes a tag's settings in their one form, before any step after it reads them
// (normalize-to-canonical.js, `settingsInOneForm`), so no step after the gate meets an old spelling.

import { VOCABULARY } from '@enscribejs/ehtml';

/** One spelling as the field writes it: `name=` (any value), `name=value`, or `@`, the reference's sign. */
function spelling(written) {
  if (written === '@') return { sign: '@' };
  const at = written.indexOf('=');
  return { name: written.slice(0, at), value: at === written.length - 1 ? null : written.slice(at + 1) };
}

/** The retired spellings of each entry, by the entry's tag; an alias shares its entry, so it is read once, by its file. */
const RETIRED = new Map(Object.entries(VOCABULARY)
  .filter(([key, entry]) => entry._sourceFile === `${key}.md` && entry.retired_spellings?.length)
  .map(([key, entry]) => [key, entry.retired_spellings.map((r) => ({ from: spelling(r.written), to: spelling(r.now), until: r.until }))]));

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
    now = match.to.sign
      ? { sign: match.to.sign, value: now.value, until }
      : { name: match.to.name, value: match.to.value ?? now.value, until };
  }
  return now;
}

/** A spelling as an author writes it: `position=margin`, or the sign and its value, `@sec:a`. */
const shown = (s) => (s.sign ? `${s.sign}${s.value}` : `${s.name}=${s.value}`);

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
  const retired = RETIRED.get(tag);
  const written = node.tagname;
  if (!retired || !node.kwargs) return;
  const kwargs = {};
  const first = new Map();   // today's name, or the sign → { as: how the author wrote it, value: today's value }
  if (node.atRefs?.length) first.set('@', { as: `@${node.atRefs[0]}`, value: String(node.atRefs[0]) });
  for (const [name, raw] of Object.entries(node.kwargs)) {
    const now = todaysSpelling(retired, name, String(raw));
    const as = `${name}=${raw}`;
    if (now.until !== null) {
      say(`\`${as}\` on \`<${written}>\` is an old spelling, read as \`${shown(now)}\`; write \`${shown(now)}\`, `
        + `since Enscribe ${now.until} will not read it.`, node, 'normalize-to-canonical:retired-spelling');
    }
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
}
