/**
 * The environment words of display math (#543): the one statement of what each word means.
 *
 * A display names its LaTeX environment as its leading word — `<$$ align | … $$>`,
 * `<math gather>` … `</math>` — and its content is the body of that environment. The word is a
 * member of the format-word convention (notes/specs/format-words.md, "The math environments"):
 * display math is the host, and this table is its accept-set. Every reader derives from it:
 *   - the gate puts the word in canonical form (the default dropped, a starred word read as the
 *     word with -numbered) and validates it (interpreter/plugins/normalize-to-canonical.js);
 *   - the host's accept-set is its keys (interpreter/lib/host-accept-sets.js), which also binds
 *     the element page's `environment` list to them at load;
 *   - the math handler and the JATS exporter both write the display's TeX with displayMathTex.
 *
 * Each row: the word; the environment KaTeX is given and JATS's <tex-math> holds; whether LaTeX
 * numbers the environment. A display has one number, Enscribe's (#541 tracks numbering rows), so
 * a word LaTeX numbers is handed over in the math-mode form that prints no number of its own
 * (`align` as `aligned`: KaTeX gives byte-identical HTML for `aligned` and `align*`). The last
 * column decides the star: LaTeX's `align*` is `align` unnumbered, while a mathtools star
 * (`matrix*`, a column alignment) is not a star of this kind and is no word.
 *
 * The rows are Ariel's ruling of 2026-12-11 (#543 Q3). Left out: a second spelling of a word
 * already in (`aligned`, `gathered`, `alignedat`, `split`), mathtools starred forms, `array`,
 * `darray`, `subarray`, `CD`, and what KaTeX lacks (`multline`, `flalign`). A new word is a row
 * here and its test (test/math-environments.test.js). Filesystem-free and dependency-free, as
 * everything in core/ is (notes/specs/core.md).
 */

const ROWS = [
  //  word            handed to KaTeX and JATS   LaTeX numbers it
  ['equation',        null,                      true],   // the default: the body as written
  ['align',           'aligned',                 true],
  ['gather',          'gathered',                true],
  ['alignat',         'alignedat',               true],   // its column count opens the body: `{2} …`
  ['eqnarray',        'aligned',                 true],   // KaTeX has no eqnarray; the <eqnarray> tag's substitute (#549)
  ['cases',           'cases',                   false],
  ['dcases',          'dcases',                  false],
  ['rcases',          'rcases',                  false],
  ['matrix',          'matrix',                  false],
  ['pmatrix',         'pmatrix',                 false],
  ['bmatrix',         'bmatrix',                 false],
  ['Bmatrix',         'Bmatrix',                 false],
  ['vmatrix',         'vmatrix',                 false],
  ['Vmatrix',         'Vmatrix',                 false],
  ['smallmatrix',     'smallmatrix',             false],
];

/** word → { tex: the environment handed over (null: none), latexNumbers: does LaTeX number it }. */
export const MATH_ENVIRONMENTS = new Map(
  ROWS.map(([word, tex, latexNumbers]) => [word, Object.freeze({ tex, latexNumbers })]),
);

/** No word means this one; the gate drops it when it is written (ehtml-naming.md Rule 4). */
export const DEFAULT_MATH_ENVIRONMENT = 'equation';

if (!MATH_ENVIRONMENTS.has(DEFAULT_MATH_ENVIRONMENT) || MATH_ENVIRONMENTS.get(DEFAULT_MATH_ENVIRONMENT).tex !== null) {
  throw new Error('math-environments: the default word must be a row that wraps nothing');
}

/** Is `word` an environment word of display math? */
export function isMathEnvironment(word) {
  return typeof word === 'string' && MATH_ENVIRONMENTS.has(word);
}

/**
 * The word a starred LaTeX environment names, when the star means "unnumbered": `align*` →
 * `align`. Null for anything else, a mathtools star (`matrix*`) included.
 */
export function starredMathEnvironment(word) {
  if (typeof word !== 'string' || !word.endsWith('*')) return null;
  const base = word.slice(0, -1);
  return MATH_ENVIRONMENTS.get(base)?.latexNumbers ? base : null;
}

/**
 * The TeX of a display: `body` set in the environment `word` names, or `body` alone when there
 * is no word, the word is `equation`, or the word is not in the table (the gate has warned, and
 * the handler renders its error block instead). The one writer of a display's TeX: the math
 * handler hands it to KaTeX and the JATS exporter puts it in <tex-math>.
 */
export function displayMathTex(word, body) {
  const env = isMathEnvironment(word) ? MATH_ENVIRONMENTS.get(word).tex : null;
  return env ? `\\begin{${env}}\n${body}\n\\end{${env}}` : body;
}
