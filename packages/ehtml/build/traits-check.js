// The check of every vocabulary entry's answers against traits.md (SPEC.md, "What a tag carries, what its body is,
// where its body comes from"). The data-module generator runs it before it writes data.js, and fails the build on a
// problem; test/data.test.js gives it entries that are wrong, to see that it says so.

/**
 * Check every primary entry's answers against traits.md: each value is one the file defines, `carries` and `from` are
 * lists, `reader` stands where the body is embedded and only there, `from` stands where there is a body, a reserved
 * value is taken by no entry, and `series` names a series. Returns the problems found, one line each.
 */
export function checkTraits(entries, traits) {
  const problems = [];
  const defined = (field, value) => Object.hasOwn(traits[field] ?? {}, value);
  for (const [key, spec] of entries) {
    const say = (what) => problems.push(`elements/${key}.md: ${what}`);
    for (const field of ['carries', 'body', 'shown']) if (!(field in spec)) say(`gives no \`${field}\``);
    if (!Array.isArray(spec.carries)) say('`carries` is not a list');
    else for (const v of spec.carries) if (!defined('carries', v)) say(`carries \`${v}\`, which traits.md does not define`);
    if ('body' in spec && !defined('body', spec.body)) say(`body \`${spec.body}\`, which traits.md does not define`);
    if ((spec.body === 'embedded') !== ('reader' in spec)) say(spec.body === 'embedded' ? 'has an embedded body and no `reader`' : 'gives a `reader` and no embedded body');
    if ('reader' in spec && !Object.hasOwn(traits.readers ?? {}, spec.reader)) say(`reader \`${spec.reader}\`, which traits.md does not define`);
    if ((spec.body !== 'none') !== ('from' in spec)) say(spec.body === 'none' ? 'has no body and gives `from`' : 'has a body and gives no `from`');
    if ('from' in spec) {
      if (!Array.isArray(spec.from)) say('`from` is not a list');
      else for (const v of spec.from) {
        if (!defined('from', v)) say(`from \`${v}\`, which traits.md does not define`);
        else if (traits.from[v].reserved) say(`from \`${v}\`, which traits.md holds for later`);
      }
    }
    if ('shown' in spec && !defined('shown', spec.shown)) say(`shown \`${spec.shown}\`, which traits.md does not define`);
    if ('series' in spec && !Object.hasOwn(traits.series ?? {}, spec.series)) say(`series \`${spec.series}\`, which traits.md does not define`);
  }
  return problems;
}
