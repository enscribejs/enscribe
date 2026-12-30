/**
 * The environment words of display math (#543): the one statement of what each word means.
 *
 * A display names its LaTeX environment as its leading word, on the named tag — `<math align>`,
 * `<math gather>` … `</math>` (a math sign takes no word, #482) — and its content is the body of that environment. The word is a
 * member of the format-word convention (notes/specs/format-words.md, "The math environments"):
 * display math is the host, and this table is its accept-set. Every reader derives from it:
 *   - the gate puts the word in canonical form (the default dropped, a starred word read as the
 *     word with -numbered) and validates it (interpreter/plugins/normalize-to-canonical.js);
 *   - the host's accept-set is its keys (interpreter/lib/host-accept-sets.js), which also binds
 *     the element page's `environment` list to them at load;
 *   - the math handler and the JATS exporter both write the display's TeX with displayMathTex;
 *   - the four kept tags (MATH_ENVIRONMENT_TAGS) are the gate's shorthands and the parser's
 *     opaque rows (core/dsl-registry.js, through deriveMathShorthandLanguageEntries).
 *
 * Each row: the word; the math-mode form handed over, which KaTeX is given and JATS's <tex-math> and Pandoc's
 * display math hold; whether LaTeX numbers the environment; and, where LaTeX's math-mode form does not set it as
 * LaTeX sets the environment itself, the form KaTeX is given instead. A form is an environment's name
 * (`aligned` is `\begin{aligned}` … `\end{aligned}`), or, where it needs more, the TeX before the body and the TeX
 * after it. A display has one number, Enscribe's (numbering its rows is a known problem: #541, closed as not planned), so
 * a word LaTeX numbers is handed over in the math-mode form that prints no number of its own
 * (`align` as `aligned`: KaTeX gives byte-identical HTML for `aligned` and `align*`). The third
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
  //  word            handed over                LaTeX numbers it   KaTeX's form, where it lacks that one
  ['equation',        null,                      true],   // the default: the body as written
  ['align',           'aligned',                 true],
  ['gather',          'gathered',                true],
  ['alignat',         'alignedat',               true],   // its column count opens the body: `{2} …`
  // eqnarray (#549): LaTeX sets it in three columns, right, centre and left, the outer two in display style, with
  // \jot between its rows. LaTeX's nearest math-mode form is an array of those columns, whose cells are in text style.
  // The page gives KaTeX its array in display style, darray, which is no LaTeX, with the rows a quarter further apart,
  // as \jot sets them (1.5em, as `aligned` stands).
  ['eqnarray',        ['\\begin{array}{rcl}', '\\end{array}'], true,
                      ['{\\def\\arraystretch{1.25}\\begin{darray}{rcl}', '\\end{darray}}']],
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

/** word → { tex: the form handed over (null: none), katex: the form KaTeX is given, latexNumbers: does LaTeX number it }. */
export const MATH_ENVIRONMENTS = new Map(
  ROWS.map(([word, tex, latexNumbers, katex = tex]) => [word, Object.freeze({ tex, katex, latexNumbers })]),
);

/**
 * The words that keep a tag of their own, as a shorthand of display math (#543 Q2): `<align>` is
 * `<display-math align>`, and so on. Every other word has no tag: the word is the one way to name
 * it. The gate registers each as a shorthand, the parser holds each one's body opaque (the rows
 * deriveMathShorthandLanguageEntries gives core/dsl-registry.js), and the element page lists them
 * as `shorthand_expansions`, bound to this list at load by the gate.
 */
export const MATH_ENVIRONMENT_TAGS = Object.freeze(['align', 'cases', 'matrix', 'eqnarray']);

/** No word means this one; the gate drops it when it is written (ehtml-naming.md Rule 4). */
export const DEFAULT_MATH_ENVIRONMENT = 'equation';

if (!MATH_ENVIRONMENTS.has(DEFAULT_MATH_ENVIRONMENT) || MATH_ENVIRONMENTS.get(DEFAULT_MATH_ENVIRONMENT).tex !== null) {
  throw new Error('math-environments: the default word must be a row that wraps nothing');
}
for (const tag of MATH_ENVIRONMENT_TAGS) {
  if (!MATH_ENVIRONMENTS.has(tag)) throw new Error(`math-environments: the tag <${tag}> names no word of the table`);
}

/**
 * The parse-time rows of the shorthand tags, for LANGUAGES (core/dsl-registry.js): each tag holds
 * its body opaque, with the handler of the `$$` sigil it is a form of. Derived, as the external
 * DSLs' rows are from their seeds (notes/specs/registries.md).
 */
export function deriveMathShorthandLanguageEntries() {
  return MATH_ENVIRONMENT_TAGS.map((tag) => [tag, 'math-display']);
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
 * the handler renders its error block instead). The one writer of a display's TeX: the JATS exporter
 * puts it in <tex-math> and the Pandoc export in its display math (`reader` 'tex'); the math handler
 * hands KaTeX its own form (`reader` 'katex'), which differs only where the table says so (#549).
 *
 * @param {string|null} word - the display's environment word
 * @param {string} body - the display's TeX, as the author wrote it
 * @param {'tex'|'katex'} [reader] - who reads the TeX: a format that reads TeX, or KaTeX
 */
export function displayMathTex(word, body, reader = 'tex') {
  if (reader !== 'tex' && reader !== 'katex') throw new Error(`displayMathTex: no reader "${reader}"`);
  const row = isMathEnvironment(word) ? MATH_ENVIRONMENTS.get(word) : null;
  const form = reader === 'katex' ? row?.katex : row?.tex;
  if (!form) return body;
  const [open, close] = Array.isArray(form) ? form : [`\\begin{${form}}`, `\\end{${form}}`];
  return `${open}\n${body}\n${close}`;
}
