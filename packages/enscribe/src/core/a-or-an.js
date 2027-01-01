// "a" or "an" before a word or a tag's name, by its first sound, for the run's messages: a word that begins with a, e,
// i or o begins with a vowel's sound (a tag's name is said as letters where it is one: "an <a>", "an <i>"); one that
// begins with u is said "you" ("a <u>"). One rule for every message that names a tag or a kind.

/**
 * @param {string} word - the word or tag name the article goes before
 * @returns {'a'|'an'}
 */
export const aOrAn = (word) => (/^[aeio]/i.test(word) ? 'an' : 'a');
