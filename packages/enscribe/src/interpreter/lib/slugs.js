// Names made from words: a page's file or route, and a heading's address. One rule makes both.

/** A name from words (website.md, "What a slug keeps"; #588, #643): the words in lower case, the letters and digits of
 *  every script kept (a vowel sign or an accent belongs to its letter), a run of anything else one `-`, none at the
 *  ends; '' when nothing is left. A page's file or route, a group's folder, a page's own `<meta slug>`, and the file
 *  Save suggests (save-single-file.js). */
export function slugifyPage(s) {
  return String(s ?? '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');
}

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
