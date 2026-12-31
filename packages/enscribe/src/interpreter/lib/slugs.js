// Names made from words: a page's file or route, and a heading's address. One rule makes both. The letters every name
// keeps, a box's slug made from its id among them, are one function's (keptLetters).

/** The letters a name keeps, as a character class's inside: a letter, a mark (a vowel sign, an accent) or a digit of any
 *  script. The one statement of them (reply 127): keptLetters folds by it, and places.js reads a page's name by it. It
 *  holds only in a pattern with the `u` flag (without it, `\p{L}` is the letters `p`, `{`, `L`, `}`). */
export const NAME_LETTERS = '\\p{L}\\p{M}\\p{N}';
const NOT_NAME_LETTERS = new RegExp(`[^${NAME_LETTERS}]+`, 'gu');

/**
 * The letters a name keeps (reply 127; #1053 came from two copies of this rule): the letters, marks and digits of every
 * script (a vowel sign or an accent belongs to its letter), a run of anything else one `-`, none at the ends; '' when
 * nothing is left. A page's name and a heading's address (slugifyPage) and a box's slug (minipageScopeSlug) ask it; what
 * each does besides is its own: a name from words leaves out what shows nothing, lower-cases and normalizes, and a box's
 * slug keeps its id as written.
 * @param {string} s
 * @returns {string}
 */
export function keptLetters(s) {
  return String(s ?? '').replace(NOT_NAME_LETTERS, '-').replace(/^-+|-+$/g, '');
}

/** A name from words (website.md, "What a slug keeps"; #588, #643): the words in lower case, the letters and digits of
 *  every script kept (a vowel sign or an accent belongs to its letter), what shows nothing left out (SHOWS_NOTHING), a run
 *  of anything else one `-`, none at the ends, in NFC; '' when nothing is left. A page's file or route and a page's own
 *  `<meta slug>`; a name made from a title is then cut to its length (titleName). */
export function slugifyPage(s) {
  return keptLetters(String(s ?? '').replace(SHOWS_NOTHING, '').normalize('NFC')
    // The Turkish İ's one lower-case letter is i, as a Turkish author types it (reply 39-80); JavaScript's lower case gives
    // i with a dot above (its full mapping). Pandoc's default rule gives i too, by dropping every mark, which this rule
    // does not: a vowel sign or an accent belongs to its letter.
    .replace(/\u0130/g, 'i')
    .toLowerCase().normalize('NFC'));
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

// How much of a title a message about it quotes (wordsInASentence): its first 40 letters, half of what a name may hold,
// then `…`. Enough to tell which title it is, and short enough that the message, which also gives the name, fits a
// terminal's line.
const TITLE_LETTERS_QUOTED = 40;

// A character of a name: a letter, a digit or a `-`, with the marks that belong to it (website.md: "a letter with its
// marks is one"). Read by this pattern, not by Intl.Segmenter, so Node and every browser count alike (Firefox has the
// segmenter only from 125, and an older ICU counts some conjuncts otherwise).
const CHARACTER = /\P{M}\p{M}*/gu;
// The scripts written without spaces between words, where every letter ends a word: Chinese, Japanese, Thai, Lao,
// Khmer, Burmese (session 42's note: such a name "is cut at a whole character").
const SPACELESS = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const bytesOf = (text) => new TextEncoder().encode(text).length;

/**
 * A page's name made from its title (#1054): its name by the one rule (slugifyPage), keeping at most its first 80
 * characters (a letter with its marks is one), cut back to the end of a whole word, and never more than 200 bytes; a
 * name with no word break in what it keeps, and one cut beside a letter of a script written without spaces, is cut at a
 * whole character. A book's chapter page, a website's page named from its title, a group's folder and the file Save
 * suggests for a page kept as one file (save-single-file.js) take it;
 * a name the author gives (`<meta slug>`, an id) and a heading's address
 * take slugifyPage whole. `whole` is the uncut name when it cut, so the run can say what it did, else null.
 * @param {string} title
 * @returns {{ name: string, whole: string|null }}
 */
export function titleName(title) {
  const whole = slugifyPage(title);
  const characters = whole.match(CHARACTER) ?? [];
  if (characters.length <= TITLE_NAME_CHARACTERS && bytesOf(whole) <= TITLE_NAME_BYTES) return { name: whole, whole: null };
  const kept = characters.slice(0, TITLE_NAME_CHARACTERS);
  while (bytesOf(kept.join('')) > TITLE_NAME_BYTES) kept.pop();
  let name = kept.join('');
  // The end of a whole word: where the cut falls on a break or beside a letter of a script written without spaces, else
  // back to the last break it keeps.
  const next = characters[kept.length] ?? '';
  const endsWord = next === '-' || SPACELESS.test(kept[kept.length - 1] ?? '') || SPACELESS.test(next);
  if (!endsWord && name.includes('-')) name = name.slice(0, name.lastIndexOf('-'));
  return { name: name.replace(/-+$/, ''), whole };
}

/**
 * The one sentence of a name a long title gave (#1054; website.md, "How long a name made from a title may be"): the
 * title's first 40 letters, the name written and how to choose another. A book's chapter says it (sayCutNames), and so
 * does a website's page (settlePageNames).
 * @param {string} words - the title, or the label, the name was made from
 * @param {string} name - the name written
 * @param {string} choose - how to choose another name ("shorten the title")
 * @returns {string}
 */
export function tooLongForAName(words, name, choose) {
  return `"${wordsInASentence(words)}" is too long for a name: its page is named "${name}". To choose another name, ${choose}.`;
}

/** A title or a label as a sentence about a name quotes it: its first letters (TITLE_LETTERS_QUOTED), then `…` where it
 *  is longer. */
export function wordsInASentence(words) {
  const letters = [...String(words)];
  return letters.length > TITLE_LETTERS_QUOTED ? `${letters.slice(0, TITLE_LETTERS_QUOTED).join('')}…` : String(words);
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
