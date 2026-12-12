// The compiler of the disposition tables (#491; notes/specs/interchange.md, "The disposition
// tables"). Build-time only: generate-data-module.js reads packages/ehtml/interchange/*.yaml,
// calls compileInterchange on the parsed files, and refuses to write src/interchange.js when it
// returns an error. Each error carries the number the spec gives its check, the file and the row.
//
// Nothing here runs at runtime: the compiled module holds every selector both as written and
// parsed, so no consumer parses one.

// ─── selectors ────────────────────────────────────────────────────────────────
//
// Six forms, on every side: `name`, `.class`, `[attr]`, `[attr=value]`, `[attr^=value]`,
// `[attr>=number]`. This parser is the package's own rather than a general CSS parser (one is in
// the dependency tree, under jats-xml): the package has no runtime dependency, and a general parser
// accepts far more than these forms, all of which would have to be refused. What each form tests is
// stated once, in src/selector.js (meetsSelector, excludeEachOther), which the compiled module exports.

// A name may carry a namespace prefix (`mml:math`), as an XML name does.
const NAME = /^[A-Za-z_][A-Za-z0-9_-]*(?::[A-Za-z_][A-Za-z0-9_-]*)?/;
const CLASS = /^[A-Za-z0-9_-]+/;
const ATTR = /^[A-Za-z_][A-Za-z0-9_:.-]*/;
const BARE_VALUE = /^[^\]\s"]+/;
// The value of a `>=` test: a whole number.
const WHOLE_NUMBER = /^[0-9]+$/;

/** Parse a selector into { name, classes, attrs: [{ name, op: 'present' | '=' | '^=' | '>=', value? }] }; throws otherwise. */
export function parseSelector(text) {
  if (typeof text !== 'string') throw new Error(`a selector is a string, not ${JSON.stringify(text)}`);
  let rest = text;
  const take = (re) => { const m = re.exec(rest); if (!m) return null; rest = rest.slice(m[0].length); return m[0]; };
  const fail = (why) => { throw new Error(`not a selector of the six forms: "${text}" (${why})`); };
  const name = take(NAME);
  if (!name) fail('it must start with a name');
  const classes = [];
  const attrs = [];
  while (rest.length > 0) {
    if (rest[0] === '.') {
      rest = rest.slice(1);
      const c = take(CLASS);
      if (!c) fail('a class name must follow "."');
      classes.push(c);
    } else if (rest[0] === '[') {
      rest = rest.slice(1);
      const a = take(ATTR);
      if (!a) fail('an attribute name must follow "["');
      if (rest[0] === ']') { rest = rest.slice(1); attrs.push({ name: a, op: 'present' }); continue; }
      let op;
      if (rest.startsWith('^=')) { op = '^='; rest = rest.slice(2); }
      else if (rest.startsWith('>=')) { op = '>='; rest = rest.slice(2); }
      else if (rest[0] === '=') { op = '='; rest = rest.slice(1); }
      else fail(`"${rest[0] ?? 'the end'}" after an attribute name: only "]", "=", "^=" and ">=" may follow`);
      let value;
      if (rest[0] === '"') {
        const end = rest.indexOf('"', 1);
        if (end === -1) fail('an unclosed quote');
        value = rest.slice(1, end);
        rest = rest.slice(end + 1);
      } else {
        value = take(BARE_VALUE);
        if (value === null) fail('a value must follow the operator');
      }
      if (rest[0] !== ']') fail('"]" must close an attribute test');
      rest = rest.slice(1);
      if (op === '>=' && !WHOLE_NUMBER.test(value)) fail(`">=" takes a whole number, not "${value}"`);
      attrs.push({ name: a, op, value });
    } else {
      fail(`"${rest[0]}" begins no form`);
    }
  }
  return { name, classes, attrs };
}

/** One spelling per selector, to compare two rows' keys. */
function canonicalSelector(s) {
  return s.name + s.classes.map((c) => `.${c}`).join('')
    + s.attrs.map((a) => (a.op === 'present' ? `[${a.name}]` : `[${a.name}${a.op}"${a.value}"]`)).join('');
}

// ─── the table ────────────────────────────────────────────────────────────────

const LISTS = ['export', 'import'];

/**
 * Compile the parsed table files ({ <file name>: <parsed YAML> }) against the vocabulary (the
 * generated VOCABULARY's shape: every element and alias, an alias sharing its target's entry).
 * Returns { tables, errors }: `tables` holds, per file, its rows with their selectors parsed, and
 * with `extends`, the rows of the file it extends that it does not override.
 */
export function compileInterchange(files, vocabulary) {
  const errors = [];
  const tables = {};
  const parsed = {};
  for (const [file, src] of Object.entries(files)) {
    parsed[file] = {};
    for (const list of LISTS) {
      parsed[file][list] = (Array.isArray(src?.[list]) ? src[list] : []).map((row) => {
        const selectors = {};
        for (const field of ['from', 'to', 'back']) {
          if (typeof row?.[field] !== 'string' || row[field] === 'text') continue;
          try { selectors[field] = parseSelector(row[field]); } catch { /* reported by the checks */ }
        }
        return { ...row, frame: row?.frame ?? 'body', selectors };
      });
    }
  }
  for (const [file, src] of Object.entries(files)) {
    const base = typeof src?.extends === 'string' && parsed[src.extends] && files[src.extends] ? src.extends : null;
    const table = { format: src?.format, name: src?.name };
    if (base) table.extends = base;
    // A row's example sits in a frame of its own file: an inherited row (`inherited: <file>`)
    // keeps the frames of the file it comes from.
    table.frames = src?.frames;
    table.choices = compileChoices({ ...(base ? files[base].choices : {}), ...src?.choices });
    for (const list of LISTS) {
      const own = parsed[file][list];
      if (!base) { table[list] = own; continue; }
      const key = (r) => `${r.selectors.from ? canonicalSelector(r.selectors.from) : r.from}\u0000${r.variant ?? ''}`;
      const overridden = new Map(own.map((r) => [key(r), r]));
      table[list] = [
        ...parsed[base][list].filter((r) => !overridden.has(key(r))).map((r) => ({ ...r, inherited: base })),
        ...own,
      ];
    }
    tables[file] = table;
  }
  for (const [file, src] of Object.entries(files)) checkFile(file, src, files, tables, vocabulary, errors);
  return { tables, errors };
}

/** Each option of each choice, with its `writes` selector parsed beside it (`selectors.writes`). */
function compileChoices(choices) {
  const out = {};
  for (const [key, c] of Object.entries(choices ?? {})) {
    if (!isObject(c) || !isObject(c.options)) { out[key] = c; continue; }
    const options = {};
    for (const [name, o] of Object.entries(c.options)) {
      let writes = null;
      try { writes = parseSelector(o?.writes); } catch { /* reported by check 1 */ }
      options[name] = isObject(o) ? { ...o, selectors: { writes } } : o;
    }
    out[key] = { ...c, options };
  }
  return out;
}

// ─── the checks, numbered as notes/specs/interchange.md numbers them ──────────

const FILE_KEYS = new Set(['format', 'name', 'extends', 'frames', 'choices', 'export', 'import']);
const ROW_FIELDS = {
  export: new Set(['id', 'from', 'variant', 'example', 'frame', 'disposition', 'to', 'choice', 'message', 'report', 'limit', 'note', 'back', 'round-trip', 'vocabulary']),
  import: new Set(['id', 'from', 'variant', 'example', 'frame', 'disposition', 'to', 'choice', 'message', 'report', 'limit', 'note']),
};
const REQUIRED = ['id', 'from', 'example', 'disposition'];
const VALUES = {
  disposition: ['maps', 'choice', 'degrades', 'none'],
  report: ['each', 'summary'],
  limit: ['format', 'reader', 'language'],
  'round-trip': ['maps', 'degrades', 'none'],
};
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function checkFile(file, src, files, tables, vocabulary, errors) {
  const err = (check, message, row = null) => errors.push({ file, row, check, message });
  const rowName = (r, i) => (typeof r?.id === 'string' ? r.id : `#${i + 1}`);

  // 1 — shape.
  if (!isObject(src)) { err(1, 'the file is not a map'); return; }
  for (const k of Object.keys(src)) if (!FILE_KEYS.has(k)) err(1, `"${k}" is not a key of a table file`);
  if (src.format !== file) err(1, `"format" must be the file's name, "${file}"`);
  if (typeof src.name !== 'string' || !src.name) err(1, '"name" is missing');
  if (!isObject(src.frames)) err(1, '"frames" is missing');
  else for (const [dir, frames] of Object.entries(src.frames)) {
    if (!LISTS.includes(dir)) err(1, `"frames" has "${dir}", which is not a direction`);
    else if (!isObject(frames) || Object.values(frames).some((f) => typeof f !== 'string')) err(1, `"frames.${dir}" must map names to strings`);
  }
  if (src.choices !== undefined) {
    if (!isObject(src.choices)) err(1, '"choices" must be a map');
    else for (const [key, c] of Object.entries(src.choices)) {
      if (!isObject(c) || Object.keys(c).some((k) => k !== 'default' && k !== 'options') || typeof c.default !== 'string' || !isObject(c.options)) {
        err(1, `the choice "${key}" must have a "default" and "options", and nothing else`);
        continue;
      }
      for (const [name, o] of Object.entries(c.options)) {
        if (!isObject(o) || Object.keys(o).some((k) => k !== 'description' && k !== 'writes')
          || typeof o.description !== 'string' || typeof o.writes !== 'string') {
          err(1, `the option "${name}" of the choice "${key}" must have a "description" (a sentence) and "writes" (a selector), and nothing else`);
          continue;
        }
        try { parseSelector(o.writes); } catch (e) { err(1, `the option "${name}" of the choice "${key}": writes: ${e.message}`); }
      }
    }
  }
  if (src.extends !== undefined && typeof src.extends !== 'string') err(1, '"extends" must name a file');
  for (const list of LISTS) {
    if (src[list] === undefined) continue;
    if (!Array.isArray(src[list])) { err(1, `"${list}" must be a list of rows`); continue; }
    src[list].forEach((r, i) => {
      const name = rowName(r, i);
      if (!isObject(r)) { err(1, 'a row must be a map', name); return; }
      for (const k of Object.keys(r)) if (!ROW_FIELDS[list].has(k)) err(1, `"${k}" is not a field of an ${list} row`, name);
      for (const k of REQUIRED) if (r[k] === undefined) err(1, `"${k}" is missing`, name);
      for (const [k, v] of Object.entries(r)) if (typeof v !== 'string') err(1, `"${k}" must be a string`, name);
      for (const [k, allowed] of Object.entries(VALUES)) {
        if (r[k] !== undefined && !allowed.includes(r[k])) err(1, `"${k}: ${r[k]}" is not one of ${allowed.join(', ')}`, name);
      }
      for (const k of ['from', 'to', 'back']) {
        if (typeof r[k] !== 'string' || (k !== 'from' && r[k] === 'text')) continue;
        try { parseSelector(r[k]); } catch (e) { err(1, `${k}: ${e.message}`, name); }
      }
    });
  }

  // 2 — ids unique in their list (the two lists are keyed from opposite sides; each consumer
  // reads one of them).
  for (const list of LISTS) {
    const seenIds = new Set();
    for (const r of (Array.isArray(src[list]) ? src[list] : [])) {
      if (typeof r?.id !== 'string') continue;
      if (seenIds.has(r.id)) err(2, `two rows of the ${list} list have the id "${r.id}"`, r.id);
      seenIds.add(r.id);
    }
  }

  // 12 — extends.
  const extendedBy = Object.entries(files).filter(([, f]) => f?.extends === file).map(([n]) => n);
  if (typeof src.extends === 'string') {
    if (!files[src.extends]) err(12, `"extends" names "${src.extends}", and there is no such table`);
    else if (files[src.extends].extends !== undefined) err(12, `"extends" names "${src.extends}", which itself extends "${files[src.extends].extends}"`);
  }
  const base = typeof src.extends === 'string' && files[src.extends] ? files[src.extends] : null;
  const hasOutsideReader = Boolean(src.extends) || extendedBy.length > 0;

  // 11 — frames.
  for (const [dir, frames] of Object.entries(isObject(src.frames) ? src.frames : {})) {
    for (const [name, f] of Object.entries(isObject(frames) ? frames : {})) {
      if (typeof f !== 'string') continue;
      if (f.split('{example}').length !== 2) err(11, `the frame "${dir}.${name}" must hold {example} exactly once`);
    }
  }
  const table = tables[file];
  for (const list of LISTS) {
    for (const r of (Array.isArray(src[list]) ? src[list] : [])) {
      if (!isObject(r)) continue;
      const frame = r.frame ?? 'body';
      if (!isObject(table.frames?.[list]) || typeof table.frames[list][frame] !== 'string') {
        err(11, `the frame "${frame}" is not a frame of the ${list} direction`, r.id);
      }
    }
  }

  // 7 — choices: declared once, named by a row, two options or more, a default among them.
  const declared = isObject(src.choices) ? src.choices : {};
  const baseChoices = base && isObject(base.choices) ? base.choices : {};
  const readers = [file, ...extendedBy];
  for (const [key, c] of Object.entries(declared)) {
    if (key in baseChoices) err(7, `the choice "${key}" is declared here and in "${src.extends}"`);
    const named = readers.some((f) => LISTS.some((l) => (Array.isArray(files[f]?.[l]) ? files[f][l] : []).some((r) => r?.choice === key)));
    if (!named) err(7, `the choice "${key}" is named by no row`);
    if (!isObject(c?.options)) continue;
    if (Object.keys(c.options).length < 2) err(7, `the choice "${key}" has fewer than two options`);
    if (!(c.default in c.options)) err(7, `the choice "${key}" has the default "${c.default}", which is not one of its options`);
    const own = c.options[c.default]?.writes;
    for (const [name, o] of Object.entries(c.options)) {
      if (name !== c.default && typeof own === 'string' && o?.writes === own) err(7, `the choice "${key}": the option "${name}" writes "${own}", as the default does, so the guard cannot tell them apart`);
    }
  }

  // Row by row: 3, 4, 7, 8, 9, 10.
  const importRows = table.import ?? [];
  for (const list of LISTS) {
    for (const r of (Array.isArray(src[list]) ? src[list] : [])) {
      if (!isObject(r)) continue;
      const id = r.id;
      const sel = (() => { try { return parseSelector(r.from); } catch { return null; } })();

      if (list === 'export' && sel) {
        // 3 — `vocabulary` exactly when `from` names no vocabulary element.
        const inVocabulary = Object.hasOwn(vocabulary, sel.name);
        if (!inVocabulary && r.vocabulary === undefined) err(3, `"${sel.name}" is not a vocabulary element, and the row has no "vocabulary"`, id);
        if (inVocabulary && r.vocabulary !== undefined) err(3, `"${sel.name}" is a vocabulary element, and the row has "vocabulary"`, id);

        // 4 — the attributes tested are declared, with a value the element lists.
        if (inVocabulary) {
          const a = vocabulary[sel.name]?.enscribe_attributes ?? {};
          for (const t of sel.attrs) {
            if (t.name === 'id') continue;
            const kw = a.kwargs?.[t.name];
            const flag = a.booleans?.[t.name];
            const pos = (a.positional ?? []).find((p) => p?.name === t.name);
            const spec = kw ?? flag ?? pos;
            if (!spec) { err(4, `"${sel.name}" declares no attribute "${t.name}"`, id); continue; }
            if (t.op !== '=') continue;
            const listed = flag ? ['true', 'false'] : (Array.isArray(spec.values) ? spec.values.map(String) : null);
            if (listed && !listed.includes(t.value)) err(4, `"${sel.name}" lists no value "${t.value}" for "${t.name}" (${listed.join(', ')})`, id);
          }
        }
      }

      // 7 — a row's choice.
      if (r.choice !== undefined && !(r.choice in declared) && !(r.choice in baseChoices)) err(7, `the choice "${r.choice}" is not declared`, id);
      if ((r.choice !== undefined) !== (r.disposition === 'choice')) err(7, '"choice" and "disposition: choice" go together', id);

      // 8 — the disposition against the fields.
      if (r.disposition === 'none' && r.to !== undefined) err(8, 'a "none" row has a "to"', id);
      if (r.disposition !== undefined && r.disposition !== 'none' && r.to === undefined) err(8, `a "${r.disposition}" row has no "to"`, id);
      if (r.to === 'text' && (r.disposition === 'maps' || r.disposition === 'choice')) err(8, `"to: text" keeps only the words, so the row cannot be "${r.disposition}"`, id);
      if ((r.disposition === 'degrades' || r.disposition === 'none') && r.message === undefined) err(8, `a "${r.disposition}" row has no "message"`, id);
      if (r.report !== undefined && r.disposition !== 'none') err(8, '"report" is only on a "none" row', id);
      if (r.limit !== undefined && r.disposition !== 'degrades' && r.disposition !== 'none') err(8, '"limit" is only on a "degrades" or "none" row', id);
      if (r.limit === 'reader' && !hasOutsideReader) err(8, '"limit: reader", and this format has no outside reader', id);

      if (list === 'export') {
        // 9 — export against round trip.
        const rt = r['round-trip'];
        if (importRows.length > 0 && rt === undefined) err(9, 'the format has an import list, and the row has no "round-trip"', id);
        if (importRows.length === 0 && rt !== undefined) err(9, 'the format has no import list, so nothing comes back', id);
        if (r.disposition === 'none' && rt !== undefined && rt !== 'none') err(9, 'a "none" export cannot come back', id);
        if (r.disposition === 'degrades' && rt === 'maps') err(9, 'a "degrades" export cannot round-trip "maps"', id);
        if ((rt === 'maps' || rt === 'degrades') && r.back === undefined) err(9, 'something comes back, and the row has no "back"', id);
        if ((rt === 'none' || rt === undefined) && r.back !== undefined) err(9, 'nothing comes back, and the row has a "back"', id);

        // 10 — maps both ways: the same element comes back (an alias is its target).
        if (rt === 'maps' && sel && typeof r.back === 'string') {
          let backName = null;
          try { backName = r.back === 'text' ? 'text' : parseSelector(r.back).name; } catch { /* reported by 1 */ }
          const same = backName === sel.name
            || (backName && vocabulary[backName] !== undefined && vocabulary[backName] === vocabulary[sel.name]);
          if (backName !== null && !same) err(10, `"round-trip: maps", and "${r.back}" comes back for "${sel.name}"`, id);
        }
      }
    }
  }

  // 5 — coverage: with an export list, every vocabulary key has an export row.
  const exportRows = table.export ?? [];
  if (exportRows.length > 0) {
    const named = new Set(exportRows.map((r) => r.selectors.from?.name).filter(Boolean));
    for (const key of Object.keys(vocabulary)) if (!named.has(key)) err(5, `"${key}" is in the vocabulary and has no export row`);
  }

  // 6 — one main row per element; rows with one `from` differ in `variant`.
  for (const list of LISTS) {
    const rows = table[list] ?? [];
    const main = new Map();
    const keys = new Map();
    for (const r of rows) {
      const s = r.selectors.from;
      if (!s) continue;
      if (!main.has(s.name)) main.set(s.name, []);
      if (s.classes.length === 0 && s.attrs.length === 0 && r.variant === undefined) main.get(s.name).push(r.id);
      const k = `${canonicalSelector(s)}\u0000${r.variant ?? ''}`;
      if (keys.has(k)) err(6, `"${r.id}" and "${keys.get(k)}" have the same "from" and "variant"`, r.id);
      else keys.set(k, r.id);
    }
    for (const [name, ids] of main) {
      if (ids.length === 0) err(6, `"${name}" has no main row (a row with no attribute tests and no "variant") in the ${list} list`);
      if (ids.length > 1) err(6, `"${name}" has ${ids.length} main rows in the ${list} list: ${ids.join(', ')}`);
    }
  }
}
