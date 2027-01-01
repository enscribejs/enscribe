// Where a tag's words stand, and the one function that moves what is read from them (#524).
//
// notes/specs/recursive-content-spec.md, "Where a node stands". A tag that holds words carries `contentPlaces`:
// a list of entries `{ at, line, column, offset }`, `at` rising from 0. The character at index `at` of the words
// stands at that line, column and offset; each character after it, up to the next entry, stands one column and
// one offset further on, on the same line. The parse makes the record (parser/from-markdown.js); a reading of the
// words gives places counted in the words, and `placeIn` moves them into the frame of the tag's record. Each
// reading of a tag's words calls it: recursive content, the always-render recovery, a minipage's box, a
// <table md>'s rows. Each level maps into its parent, so a node at any depth stands in the file.
//
// A place says its file (#619; "A place says its file"): assembly writes the one name of each file it reads into every
// place of what it read (`placesInFile`). A point made from another keeps everything the first says about where it is,
// its file too: each function here that makes a point copies the point it starts from and changes its line, its
// column and its offset. Every reader of a name a setting gives asks `nameAsRead`, which reads the name from the
// folder of the file its place says (master-document.md §Path resolution, "A name is read where it stands"; #968).

import { nameWrittenIn } from './paths.js';

/**
 * The file a record of places says its words stand in: the one name assembly wrote into it, or '' for the master's
 * own text and for a record that has no place.
 * @param {Array<{file?: string}>|null|undefined} record
 * @returns {string}
 */
export const fileOfRecord = (record) => record?.[0]?.file ?? '';

/**
 * The file a node's words stand in, by its one name: the one its place says, else, for a node with no place, the one it
 * carries (what was read from a data table's cell, `data.file`: withoutPlaces; #1087); '' for the main file's own text
 * and for a node that says no file.
 * @param {object} node
 * @returns {string}
 */
export const fileOf = (node) => node?.position?.start?.file ?? node?.data?.file ?? '';

/**
 * The name a node's setting gives, as every reader of it reads it: the name as written, from the folder of the file
 * it stands in (`nameWrittenIn`). That file is the one the record of the setting's value says (`valuePlaces`), which a
 * step that puts another tag's value in its place moves with it (the data store's `<fig src="@id">`), else the one
 * the node says (fileOf): its place's, or, in a cell of a data table, the file the cell's words stand in (#1087).
 * @param {object} node - a tag
 * @param {string} [setting='src']
 * @returns {*} the name in the one spelling; a value that is not a string as it is
 */
export function nameAsRead(node, setting = 'src') {
  const value = node?.kwargs?.[setting];
  if (typeof value !== 'string') return value;
  const record = node.valuePlaces?.[setting];
  return nameWrittenIn(record?.length ? fileOfRecord(record) : fileOf(node), value);
}

import { descendCarried } from './walkers/cell-descent.js';

/**
 * Where a table cell's words stand (#1077, #898; recursive-content-spec.md, "What is not placed"): the record of words a
 * reader cut from a longer text and changed as it read them. `record` is the record of that text; `indexes[w]` is the
 * index in it of the character the words hold at `w`, for each character the reader kept, in order (the table's `\|` is
 * read as its `|`, a quote around a value as nothing, an entity as the one character it stands for). The record made
 * has an entry where the words begin, where they skip a character of the text, and where the text's record has one (a
 * line's start, or a piece of the text's), so each character between entries stands one column after the one before,
 * as every record says. One function for every
 * kind of table whose cells stand in the document's file; each reader gives the indexes its own reading kept.
 *
 * @param {Array<{at: number, line: number, column: number, offset: number, file?: string}>} record
 * @param {Array<number>} indexes
 * @returns {Array<{at: number, line: number, column: number, offset: number, file?: string}>}
 */
export function placesOfWords(record, indexes) {
  // The text's own entries among the words' characters. The indexes rise, so only entries from where the words begin to
  // where they end can be among them: found from there, a cell's record costs its own lines, not the whole text's (a
  // table of thousands of rows has as many cells, each cut from the one text; #968).
  const entries = new Set();
  const last = indexes[indexes.length - 1];
  for (let k = firstEntryFrom(record, indexes[0]); k < record.length && record[k].at <= last; k++) entries.add(record[k].at);
  const places = [];
  indexes.forEach((index, at) => {
    if (at === 0 || index !== indexes[at - 1] + 1 || entries.has(index)) places.push({ ...placeAt(record, index), at });
  });
  return places;
}

/** The index of the record's first entry at or after `at` (the record's length when there is none). */
function firstEntryFrom(record, at) {
  let low = 0;
  let high = record.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (record[middle].at < at) low = middle + 1;
    else high = middle;
  }
  return low;
}

/**
 * Where the character at index `at` of the words stands, by their record. An index before the first entry stands
 * before it on its line (what the recovery reads ahead of the words: their escaped opener). The point keeps the rest
 * of the entry it is counted from: its file.
 *
 * @param {Array<{at: number, line: number, column: number, offset: number, file?: string}>} places
 * @param {number} at
 * @returns {{line: number, column: number, offset: number, file?: string}}
 */
export function placeAt(places, at) {
  // The last entry at or before `at`.
  let low = 0;
  let high = places.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (places[middle].at <= at) low = middle;
    else high = middle - 1;
  }
  const { at: entryAt, ...entry } = places[low];
  const step = at - entryAt;
  return { ...entry, column: entry.column + step, offset: entry.offset + step };
}

/**
 * Where a stretch of the words that ends before index `at` ends: just after its last character, `at - 1`. The
 * character at `at` may stand further on, past what the parser took out between the two (the backslash of a value's
 * escape or of a table's `\|`, a quotation's `>` on the next line); the stretch does not take that in. After a line
 * ending, it ends at the start of the next line.
 *
 * @param {Array<{at: number, line: number, column: number, offset: number}>} places
 * @param {number} at
 * @returns {{line: number, column: number, offset: number}}
 */
export function endAt(places, at) {
  if (at <= 0) return placeAt(places, at);
  const last = placeAt(places, at - 1);
  const next = placeAt(places, at);
  if (next.offset === last.offset + 1) return next;
  if (next.line !== last.line) return { ...last, line: last.line + 1, column: 1, offset: last.offset + 1 };
  return { ...last, column: last.column + 1, offset: last.offset + 1 };
}

/**
 * The record of words read from index `from` of other words whose record is `outer`, given the record they have
 * counted in the text that was read: each entry's offset is an index into that text. Each run of the inner record
 * is split where the outer record has an entry inside it (a line of the outer words begins there). The last run
 * ends at `until`, where the inner words end in the text that was read: past it the outer entries are not theirs.
 *
 * @param {Array<{at: number, offset: number}>} inner
 * @param {Array<{at: number, line: number, column: number, offset: number}>} outer
 * @param {number} from - the index of the outer words where the text that was read begins
 * @param {number} [until] - where the inner words end, in the text that was read
 * @returns {Array<{at: number, line: number, column: number, offset: number}>}
 */
export function placesWithin(inner, outer, from = 0, until = Infinity) {
  const result = [];
  for (let k = 0; k < inner.length; k++) {
    const entry = inner[k];
    const start = from + entry.offset;
    const end = k + 1 < inner.length ? start + (inner[k + 1].at - entry.at) : from + until;
    result.push({ at: entry.at, ...placeAt(outer, start) });
    for (const split of outer) {
      if (split.at > start && split.at < end) result.push({ ...split, at: entry.at + (split.at - start) });
    }
  }
  return result;
}

/**
 * Move every place in `nodes`, read from the words whose record is `places` starting at their index `from`, into
 * the frame of that record: the `position` of each node, its parts (`constructs`), and the `contentPlaces` and `valuePlaces`
 * of each tag, through the
 * children of what was read. A place read from those words gives its offset as an index into the text that was
 * read; its line and column are taken from the record. What a tag in it holds is not moved: its words, and the
 * pieces the grammar built from them, are counted in the tag's own words until they are read in turn. A box read once
 * is the exception: its children were read with the words around it (shorthand-syntax.md, "What is read is kept"), so
 * they move with them.
 *
 * @param {Array<object>} nodes - what the reading made
 * @param {Array<{at: number, line: number, column: number, offset: number}>} places - the words' record
 * @param {number} [from=0] - the index of the words where the text that was read begins
 */
export function placeIn(nodes, places, from = 0) {
  const move = (point) => placeAt(places, from + point.offset);
  // An end stands after its last character (endAt).
  const moveEnd = (point) => endAt(places, from + point.offset);
  const visit = (node) => {
    if (!node || typeof node !== 'object') return;
    // A tag's words end before the tag does.
    if (Array.isArray(node.contentPlaces)) node.contentPlaces = placesWithin(node.contentPlaces, places, from, node.position?.end.offset);
    // Each setting's value ends with its last character, on its one line.
    if (node.valuePlaces) {
      for (const [name, record] of Object.entries(node.valuePlaces)) {
        const last = record[record.length - 1];
        const value = node.kwargs?.[name];
        node.valuePlaces[name] = last && typeof value === 'string' ? placesWithin(record, places, from, last.offset + (value.length - last.at)) : [];
      }
    }
    if (node.position) node.position = { start: move(node.position.start), end: moveEnd(node.position.end) };
    // A node's parts are places too (#815; source-constructs.md).
    if (Array.isArray(node.constructs)) node.constructs = node.constructs.map((part) => ({ ...part, start: move(part.start), end: moveEnd(part.end) }));
    if (Array.isArray(node.children)) node.children.forEach(visit);
    if (node.contentRead && Array.isArray(node.content)) node.content.forEach(visit);
  };
  nodes.forEach(visit);
}

/**
 * Write the one name of the file a tree was read from into each of its places (#619): each point of each node's
 * `position` and `constructs`, and each entry of each tag's `contentPlaces` and `valuePlaces`, through children and a
 * tag's content. Assembly calls it once for each file it reads (master-document.md, "The files assembly reads"); the
 * master's own text is not given a name, as it stands in the file the run was given. What is read from a tag's words
 * later takes the name from the tag's record (`placeIn`).
 *
 * @param {Array<object>} nodes - what the parse of the file made
 * @param {string} name - the file's one name (core/paths.js)
 * @returns {Array<object>} the same nodes
 */
export function placesInFile(nodes, name) {
  const mark = (point) => { if (point && typeof point === 'object') point.file = name; };
  const visit = (node) => {
    if (!node || typeof node !== 'object') return;
    mark(node.position?.start);
    mark(node.position?.end);
    for (const part of Array.isArray(node.constructs) ? node.constructs : []) { mark(part.start); mark(part.end); }
    for (const entry of Array.isArray(node.contentPlaces) ? node.contentPlaces : []) mark(entry);
    for (const record of Object.values(node.valuePlaces ?? {})) for (const entry of record ?? []) mark(entry);
    if (Array.isArray(node.children)) node.children.forEach(visit);
    if (Array.isArray(node.content)) node.content.forEach(visit);
  };
  nodes.forEach(visit);
  return nodes;
}

/**
 * Take every place off what was read from text whose place in the file is not known (a data table's cell, read by
 * the table's own reader, or from another file): a place that is not the file's is not kept. Through children, a
 * tag's content, what a node carries beside its body, as every walker reaches it (a part read from a setting, such as
 * a caption, and a table's cells: descendCarried), and a child set aside: all of them are read from the same words.
 * `file`: the file those words stand in, when it is known but their line is not (a data table's cell; #1087): each
 * node carries it in its `data` (`data.file`, the file's one name; a unist point needs a line, so it is no place),
 * which fileOf and messageName read.
 *
 * @param {Array<object>} nodes
 * @param {string} [file] - the file the words stand in; '' for the main file's own text, or none known
 * @returns {Array<object>} the same nodes
 */
export function withoutPlaces(nodes, file = '') {
  const visit = (node) => {
    if (!node || typeof node !== 'object') return;
    delete node.position;
    delete node.contentPlaces;
    delete node.valuePlaces;
    delete node.constructs;
    if (file && typeof node.type === 'string') node.data = { ...node.data, file };
    if (Array.isArray(node.children)) node.children.forEach(visit);
    if (Array.isArray(node.content)) node.content.forEach(visit);
    descendCarried(node, (carried) => carried.forEach(visit));
    if (Array.isArray(node.setAside)) node.setAside.forEach(visit);
  };
  nodes.forEach(visit);
  return nodes;
}

/**
 * The record of the words that begin at index `start` of the words whose record is `places`: what a tag keeps
 * when a step takes the front of its words off (a code block's first line).
 *
 * @param {Array<{at: number, line: number, column: number, offset: number}>} places
 * @param {number} start
 * @returns {Array<{at: number, line: number, column: number, offset: number}>}
 */
export function placesFrom(places, start) {
  return placesWithin([{ at: 0, offset: 0 }], places, start);
}
