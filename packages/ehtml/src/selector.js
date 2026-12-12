// What each form of a selector tests (notes/specs/interchange.md, "Selectors"): the one statement of
// it. The generator (build/interchange.js) parses a selector when the tables are compiled; these
// functions read the parsed form: whether a node meets it, and whether two selectors exclude each
// other (the tie rule of "How rows combine on one node"). The compiled module
// (`@enscribejs/ehtml/interchange`) exports both, so every converter that reads a table and the guard
// that runs the tables read a selector the same way.

import { VOCABULARY } from './data.js';

/** Names match, counting an alias as its target (they share one vocabulary entry). */
function sameName(a, b) {
  return a === b || (VOCABULARY[a] !== undefined && VOCABULARY[a] === VOCABULARY[b]);
}

const WHOLE_NUMBER = /^[0-9]+$/;

/**
 * Whether a node's view meets a parsed selector: its name (an alias counts as its target), every
 * class, and every attribute test. `[attr]`: the attribute is present; `[attr=value]`: it has this
 * value; `[attr^=value]`: its value starts with this; `[attr>=number]`: its value is a whole number,
 * and at least this one.
 *
 * @param {{ name: string, classes: string[], attrs: { name: string, op: string, value?: string }[] }} sel
 * @param {{ name: string, classes: string[], attrs: Map<string, string> } | null} view
 * @returns {boolean}
 */
export function meetsSelector(sel, view) {
  if (!view || !sameName(sel.name, view.name)) return false;
  if (!sel.classes.every((c) => view.classes.includes(c))) return false;
  return sel.attrs.every(({ name, op, value }) => {
    if (!view.attrs.has(name)) return false;
    const v = view.attrs.get(name);
    switch (op) {
      case 'present': return true;
      case '=': return v === value;
      case '^=': return v.startsWith(value);
      case '>=': return WHOLE_NUMBER.test(v) && Number(v) >= Number(value);
      default: throw new Error(`a selector test with the operator "${op}", which is not one of the six forms`);
    }
  });
}

/**
 * Two tests of one attribute that no value meets both: `=` for different values; or `>=` with `=` for
 * a value that is not a whole number of at least that one (`[level>=4]` and `[level=3]`). A `>=` test
 * does not exclude an `=` test at or above its number (`[level=5]`), nor another `>=` test. A presence
 * test and a `^=` test exclude nothing.
 */
function excludes(x, y) {
  if (x.name !== y.name) return false;
  if (x.op === '=' && y.op === '=') return x.value !== y.value;
  const [atLeast, equal] = x.op === '>=' && y.op === '=' ? [x, y] : y.op === '>=' && x.op === '=' ? [y, x] : [null, null];
  if (atLeast === null) return false;
  return !(WHOLE_NUMBER.test(equal.value) && Number(equal.value) >= Number(atLeast.value));
}

/**
 * Whether no node can meet both selectors: some test of one excludes some test of the other
 * (`Header[level=2]` and `Header[level=3]`; `Header[level>=4]` and `Header[level=3]`). Classes never
 * exclude each other: a node can carry both.
 *
 * @returns {boolean}
 */
export function excludeEachOther(a, b) {
  return a.attrs.some((x) => b.attrs.some((y) => excludes(x, y)));
}
