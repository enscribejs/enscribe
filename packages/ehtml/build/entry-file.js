// The one reader of a vocabulary entry's file, `packages/ehtml/elements/<name>.md` (review 4, row 18.7).
//
// An entry's file opens with its frontmatter: a first line `---`, the entry as YAML, and a line `---` that closes it;
// the Markdown after it is the entry's prose. Every file of `elements/` is an entry, so a file that does not open so
// is not passed over: the reader stops and names it. The data-module generator reads each entry through it, and the
// test of the prose's links (test/cross-refs.test.js) reads each body through it.

import yaml from 'js-yaml';

const FENCE = '---';

/**
 * An entry's file, read: its frontmatter as data, and the Markdown after it.
 *
 * @param {string} text - the file's text
 * @param {string} file - its name, for the message (`fig.md`)
 * @returns {{ data: object, body: string }}
 */
export function readEntryFile(text, file) {
  const lines = text.split('\n').map((line) => line.replace(/\r$/, ''));
  const said = (what) => new Error(`[ehtml] elements/${file} ${what}. Every file of elements/ is a vocabulary entry: its first line is \`---\`, then the entry in YAML, then a line \`---\`.`);
  if (lines[0] !== FENCE) throw said(`does not open with its frontmatter (its first line is ${JSON.stringify(lines[0].slice(0, 40))})`);
  const end = lines.indexOf(FENCE, 1);
  if (end === -1) throw said('has no line `---` that closes its frontmatter');
  let data;
  try {
    data = yaml.load(lines.slice(1, end).join('\n'));
  } catch (err) {
    throw new Error(`[ehtml] YAML parse failed in ${file}: ${err.message?.split('\n')[0] ?? err}\n` +
      'Build-time generator fails loudly on malformed YAML — fix the source file and re-run `npm run build`.');
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) throw said('holds no entry between its two lines `---`');
  return { data, body: lines.slice(end + 1).join('\n') };
}
