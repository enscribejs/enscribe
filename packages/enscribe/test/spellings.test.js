// The list of spellings (packages/ehtml/spellings.yaml) holds a row for every second spelling the vocabulary and the gate
// hold as data, and no row for one that is gone (principle 10; Ariel, 31 December 2026: "we need to keep a list of
// alternate spellings so they can be reviewed at any point, rather than only when they cause a problem"; reply 40-117).
//
// Found as data, each by one key:
//   tag:<short name>  — a tag name read as another tag: the gate's aliases and shorthands (tagSpellings), and the
//                       vocabulary's shorthand_expansions;
//   sign:<sign>       — a sign read as a tag (core/tagname-sigil-map.js): the map's signs, the footnote's, the list
//                       item's, the two shortcuts (written `^{}` and `_{}`);
//   word:<tag>.<name> — a tag's word that has a named spelling (a positional item with a `name` in its entry).
// A second spelling written in code, not data, is a row held by hand (`where`), which this check cannot find.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import { VOCABULARY } from '@enscribejs/ehtml';
import { tagSpellings } from '../src/interpreter/plugins/normalize-to-canonical.js';
import { SIGIL_TO_TAGNAME, FOOTNOTE_SIGN, ITEM_SIGNS, SHORTCUT_SIGNS } from '../src/core/tagname-sigil-map.js';

const LIST = fileURLToPath(new URL('../../ehtml/spellings.yaml', import.meta.url));

/** Every second spelling held as data, by its key. */
export function foundSpellings() {
  const keys = new Set();
  for (const { written } of tagSpellings()) keys.add(`tag:${written}`);
  for (const entry of Object.values(VOCABULARY)) {
    for (const { shorthand } of entry?.shorthand_expansions ?? []) keys.add(`tag:${shorthand}`);
  }
  for (const sign of Object.keys(SIGIL_TO_TAGNAME)) keys.add(`sign:${sign}`);
  keys.add(`sign:${FOOTNOTE_SIGN}`);
  for (const sign of ITEM_SIGNS) keys.add(`sign:${sign}`);
  for (const sign of Object.keys(SHORTCUT_SIGNS)) keys.add(`sign:${sign}{}`);
  // Each entry once, by its first name: an alias (`math`, `figure`, `quote`) is the same entry as the tag it stands for,
  // and its row is the short name's, above (the interchange guard counts entries so too).
  const seen = new Set();
  for (const [tagname, entry] of Object.entries(VOCABULARY)) {
    if (!entry || seen.has(entry)) continue;
    seen.add(entry);
    const words = entry.enscribe_attributes?.positional;
    for (const word of Array.isArray(words) ? words : []) if (word?.name) keys.add(`word:${tagname}.${word.name}`);
    for (const { written } of entry.retired_spellings ?? []) keys.add(`retired:${tagname}.${written}`);
  }
  return keys;
}

/** What the list lacks (`missing`: a spelling found with no row) and what it holds in vain (`stale`: a row's key that is
 *  found no more), with any key two rows name (`twice`). */
export function listProblems(rows, found) {
  const listed = new Map();
  const twice = [];
  for (const row of rows) for (const key of row.found ?? []) {
    if (listed.has(key)) twice.push(key);
    listed.set(key, row.thing);
  }
  return { missing: [...found].filter((key) => !listed.has(key)), stale: [...listed.keys()].filter((key) => !found.has(key)), twice };
}

const STATUSES = new Set(['ruled-one', 'ruled-both', 'open']);
const KINDS = new Set(['tag', 'sign', 'word', 'setting', 'value', 'form', 'option']);

export function run() {
  const rows = yaml.load(readFileSync(LIST, 'utf8'));
  assert.ok(Array.isArray(rows) && rows.length > 0, 'the list holds rows');

  // Each row says what it is, how it is written, and where it stands.
  for (const row of rows) {
    const name = row?.thing ?? JSON.stringify(row);
    assert.ok(typeof row.thing === 'string' && row.thing, `a row names its thing: ${name}`);
    assert.ok(Array.isArray(row.spellings) && row.spellings.length >= 1, `${name}: its spellings`);
    assert.ok(KINDS.has(row.kind), `${name}: a kind of ${[...KINDS].join(', ')}`);
    assert.ok(STATUSES.has(row.status), `${name}: a status of ${[...STATUSES].join(', ')}`);
    if (row.status === 'ruled-one') assert.ok(typeof row.keep === 'string' && row.keep, `${name}: ruled one, so it names the one kept`);
    assert.ok(typeof row.ruling === 'string' && row.ruling, `${name}: who ruled, or the question it waits on`);
    assert.ok((Array.isArray(row.found) && row.found.length) || (typeof row.where === 'string' && row.where),
      `${name}: the keys the check finds, or where the code reads it`);
  }
  console.log(`PASS: spellings — each of the ${rows.length} rows names its thing, spellings, kind, status and ruling, and its keys or where it is read`);

  // Every second spelling held as data has a row, and every row's key is still found: no row is missing, none is stale.
  const found = foundSpellings();
  const { missing, stale, twice } = listProblems(rows, found);
  assert.deepEqual(twice, [], `a key in two rows: ${twice.join(', ')}`);
  assert.deepEqual(missing, [], `a second spelling with no row in packages/ehtml/spellings.yaml: ${missing.join(', ')}`);
  assert.deepEqual(stale, [], `a row whose spelling is gone: ${stale.join(', ')}`);
  console.log(`PASS: spellings — the ${found.size} second spellings held as data each have a row, and no row names one that is gone`);

  // And it fails as it should: a spelling whose row is taken out is missing, and a row for a spelling that is gone is
  // stale, so a short name, a sign or a named word added later without a row cannot pass.
  const withoutFigure = rows.map((row) => ({ ...row, found: (row.found ?? []).filter((key) => key !== 'tag:figure') }));
  assert.deepEqual(listProblems(withoutFigure, found).missing, ['tag:figure'], 'a spelling with its row taken out is missing');
  const withGhost = [...rows, { thing: 'a spelling that is gone', found: ['tag:ghost'] }];
  assert.deepEqual(listProblems(withGhost, found).stale, ['tag:ghost'], 'a row whose spelling is gone is stale');
  console.log('PASS: spellings — a spelling with no row, and a row whose spelling is gone, each fail the check');
}
