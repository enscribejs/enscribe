// Names made from words: a page's file or route, and a heading's address. One rule makes both.

/** A name from words (website.md, "What a slug keeps"; #588, #643): the words in lower case, the letters and digits of
 *  every script kept (a vowel sign or an accent belongs to its letter), what shows nothing left out (SHOWS_NOTHING), a run
 *  of anything else one `-`, none at the ends, in NFC; '' when nothing is left. A page's file or route, a group's folder, and a page's own `<meta slug>`. */
export function slugifyPage(s) {
  return String(s ?? '').replace(SHOWS_NOTHING, '').normalize('NFC')
    // The Turkish İ's one lower-case letter is i, as a Turkish author types it (reply 39-80); JavaScript's lower case gives
    // i with a dot above (its full mapping). Pandoc's default rule gives i too, by dropping every mark, which this rule
    // does not: a vowel sign or an accent belongs to its letter.
    .replace(/\u0130/g, 'i')
    .toLowerCase().normalize('NFC')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');
}

/** What shows nothing in a name, and is left out of it, so it splits no word (reply 39-80, as Pandoc leaves it out):
 *  Unicode's default-ignorable characters (a zero-width joiner or non-joiner, a soft hyphen, an emoji's variation
 *  selector, a direction mark) and its other format characters. The rule of a name, and of a link's target read as one
 *  (places.js, pagePlaceOf). Only for String.replace: it is global. */
export const SHOWS_NOTHING = /[\p{Default_Ignorable_Code_Point}\p{Cf}]/gu;

// How long a name made from a title may be (#1054; website.md, "How long a name made from a title may be"; reply 39-81):
// lwarp's 80 characters, and a cap in bytes that leaves room under a file system's 255 for `-2` and `.html`.
const TITLE_NAME_CHARACTERS = 80;
const TITLE_NAME_BYTES = 200;
const GRAPHEMES = new Intl.Segmenter('und', { granularity: 'grapheme' });
const bytesOf = (text) => new TextEncoder().encode(text).length;

/**
 * A page's name made from its title (#1054): its name by the one rule (slugifyPage), keeping at most its first 80
 * characters (a letter with its marks is one), cut back to the end of a whole word, and never more than 200 bytes; a
 * name with no word break in what it keeps is cut at a whole character. A book's chapter page, a website's page named
 * from its title, and a group's folder take it; a name the author gives (`<meta slug>`, an id) and a heading's address
 * take slugifyPage whole. `whole` is the uncut name when it cut, so the run can say what it did, else null.
 * @param {string} title
 * @returns {{ name: string, whole: string|null }}
 */
export function titleName(title) {
  const whole = slugifyPage(title);
  const characters = [...GRAPHEMES.segment(whole)].map((g) => g.segment);
  if (characters.length <= TITLE_NAME_CHARACTERS && bytesOf(whole) <= TITLE_NAME_BYTES) return { name: whole, whole: null };
  const kept = characters.slice(0, TITLE_NAME_CHARACTERS);
  while (bytesOf(kept.join('')) > TITLE_NAME_BYTES) kept.pop();
  let name = kept.join('');
  // The end of a whole word: where the cut falls on a break, or back to the last break it keeps.
  if (characters[kept.length] !== '-' && name.includes('-')) name = name.slice(0, name.lastIndexOf('-'));
  return { name: name.replace(/-+$/, ''), whole };
}

/** A heading's address from the words of its title (#643; toc-and-numbering.md, "A heading's address"): `sec:`, then the
 *  name the words make (slugifyPage), whole however long (an address is no file, #1054). Null when the words hold no
 *  letter and no digit. */
export function headingAddress(words) {
  const kept = slugifyPage(words);
  return kept ? `sec:${kept}` : null;
}

/** `candidate`, or with `-2`, `-3`, … the first that is not in `used`; recorded there. */
export function uniqueId(candidate, used) {
  let id = candidate;
  let n = 2;
  while (used.has(id)) id = `${candidate}-${n++}`;
  used.add(id);
  return id;
}
