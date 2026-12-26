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

/** A heading's address from the words of its title (#643; toc-and-numbering.md, "A heading's address"): `sec:`, then the
 *  name the words make (slugifyPage). Null when the words hold no letter and no digit. */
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
