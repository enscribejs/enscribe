// #430 — the document tier's source rewrite: set / remove a single <config> setting in the .emd SOURCE.
//
// The settings panel's document tier is "a friendly editor over document state" (#398 Q4): changing the
// theme or default variant rewrites the document's <config> block, visible in the source pane. The rewrite
// must be SURGICAL — reformat nothing, never touch prose or a <config> shown inside a code example. So it
// takes every place from the parse (settings.md, "How it applies"; #1099): the parse records each part of a
// tag with its place in the file (source-constructs.md, #815) — a setting's name and value, a flag with its
// name, a bare word, the tag's brackets — and the rewrite changes those places and nothing else. A <config>
// inside a ``` fence is no node, so it is invisible here by construction, and where a value ends is the
// grammar's to say, never a pattern of this file's. The value is written by the one writer of a setting's
// value, and a flag by the one writer of its sign (core/setting-value.js), as the converters' writer writes them.

import { kwargValue, flagSource } from '../../core/setting-value.js';
import { isBareFlag, isKnownBoolean } from '../plugins/normalize-to-canonical.js';
import { isRetiredConfigValue, validateConfigValue } from './apparatus-allowlists.js';

/** Collect the real <config> nodes (with source positions), document order. A tag the parse could not close is no
 *  <config>. */
function collectConfigNodes(tree) {
  const out = [];
  const visit = (nodes) => {
    for (const n of nodes ?? []) {
      if (!n || typeof n !== 'object') continue;
      if (n.type === 'enscribeTag' && n.tagname === 'config' && n.position) out.push(n);
      if (Array.isArray(n.children)) visit(n.children);
      if (Array.isArray(n.content)) visit(n.content);
    }
  };
  visit(tree.children ?? []);
  return out;
}

/**
 * Every form the setting `key` is written in within the <config> `node`, as [start, end) offsets in the file: `key=value`
 * (the setting's name and its value), and for a flag the signed `+key` and `-key`, and the bare `key`, which sets nothing
 * and is said (isBareFlag) (#977). The sign wins over `key=value` (shorthand-syntax.md, "Boolean argument naming"), so the
 * rewrite replaces whichever forms the tag holds, not only `key=value`, and a bare `key` goes with them.
 */
function formsOf(node, key) {
  const parts = node.constructs;
  const forms = [];
  parts.forEach((part, i) => {
    const value = parts[i + 1];
    if (part.kind === 'setting-name' && value?.kind === 'setting-value' && value.name === key) forms.push([part.start.offset, value.end.offset]);
    else if ((part.kind === 'flag' && part.name === key)
      || (part.kind === 'positional' && node.positional[part.n] === key && isBareFlag(node, key))) forms.push([part.start.offset, part.end.offset]);
  });
  return forms;
}

/**
 * Two pieces the rewrite puts side by side get a space between them, unless one of them already has white space at that
 * side: arguments are set apart by white space, and a value written against what follows would take it in (`<config
 * a=b/>` reads `a` as `b/`, and `toc=false.cls` as one value).
 */
const join = (left, right) => (/\s$/.test(left) || /^\s/.test(right) ? left + right : `${left} ${right}`);

/**
 * `source` with the opening of the <config> `node` rewritten: the setting's first form replaced by `written`, its other
 * forms taken out with the space before each, or, where the tag holds none, `written` put after its last argument; with
 * `written` null, every form taken out. Everything else stands as the author wrote it; each place where two pieces meet
 * that did not meet before is joined by `join`.
 */
function rewriteOpening(source, node, key, written) {
  const parts = node.constructs;
  const name = parts.find((part) => part.kind === 'tag-name');
  const closer = parts.find((part) => part.kind === 'bracket' && part.start.offset >= name.end.offset);
  const ends = parts.filter((part) => part.start.offset >= name.end.offset && part.end.offset <= closer.start.offset).map((part) => part.end.offset);
  const endBefore = (start) => Math.max(name.end.offset, ...ends.filter((end) => end <= start));
  const forms = formsOf(node, key);
  let text = source.slice(0, name.end.offset);
  let at = name.end.offset;
  let meets = false; // the next piece meets the text in a place where they did not meet before
  const add = (piece) => {
    if (piece === '') return;
    text = meets ? join(text, piece) : text + piece;
    meets = false;
  };
  forms.forEach(([start, end], i) => {
    if (i === 0 && written !== null) {
      add(source.slice(at, start));
      text = join(text, written);
    } else add(source.slice(at, endBefore(start)));
    at = end;
    meets = true;
  });
  if (forms.length === 0) {
    const last = endBefore(closer.start.offset);
    add(source.slice(at, last));
    text = join(text, written);
    at = last;
    meets = true;
  }
  add(source.slice(at));
  return text;
}

/** A fresh `<config>`, `line`, on its own line after the document's <meta> (the author-lens home for document
 *  metadata), the node the parse found in either of its forms, else at the very top. */
function insertFreshConfig(tree, source, line) {
  const meta = tree.children.find((n) => n.type === 'enscribeTag' && n.tagname === 'meta' && n.position);
  if (!meta) return `${line}\n\n${source}`;
  const after = meta.position.end.offset;
  return source.slice(0, after) + `\n\n${line}` + source.slice(after);
}

/**
 * Return `source` with the `<config>` setting `key` set to `value` (or REMOVED when `value` is null/''),
 * editing only the located node's opening. When no <config> exists and a value is given, a fresh one is
 * inserted. Idempotent-safe: re-setting the same value is a no-op-shaped rewrite.
 *
 * @param {import('unified').Processor} proc - the pipeline (for `proc.parse` — the raw parse carries
 *   `<config>` as a positioned `enscribeTag` node, with its parts).
 * @param {string} source - the .emd source.
 * @param {string} key - the config setting (e.g. 'theme', 'theme-variant').
 * @param {string|null} value - the new value, or null/'' to remove the setting. A flag's 'true' or 'false' is written
 *   with its sign, `+key` or `-key`.
 * @returns {string} the rewritten source (unchanged if there is nothing to do).
 */
export function editConfigKwarg(proc, source, key, value) {
  const flag = isKnownBoolean('config', key) && (value === 'true' || value === 'false');
  const written = value == null || value === '' ? null : flag ? flagSource(key, value === 'true') : `${key}=${kwargValue(value)}`;
  const tree = proc.parse(source);
  const configs = collectConfigNodes(tree);
  if (configs.length === 0) return written === null ? source : insertFreshConfig(tree, source, `<config ${written} />`);
  const carriers = configs.filter((node) => formsOf(node, key).length > 0);
  // Default: the setting leaves every <config> that carries it, so that no later one comes to stand in its place and the
  // page shows the default the gear says (settings.md, "How it applies"). Each rewrite moves the places after it, so the
  // source is read again before the next.
  if (written === null) {
    let out = source;
    for (let left = carriers.length; left > 0; left--) {
      const carrier = collectConfigNodes(proc.parse(out)).find((node) => formsOf(node, key).length > 0);
      if (!carrier) break;
      out = rewriteOpening(out, carrier, key, null);
    }
    return out;
  }
  // A value: into the <config> whose setting stands, the first whose value is a setting (master-document.md, §<config>:
  // a setting written twice, the first stands), else the first that carries the key, else the last <config>.
  const node = carriers.find((carrier) => standsFor(carrier, key)) ?? carriers[0] ?? configs[configs.length - 1];
  return rewriteOpening(source, node, key, written);
}

/** Whether the <config> `node` sets `key`, as config discovery reads it: its value (the sign before `=`, as the gate
 *  reads it) is a setting, not a retired word nor a value the setting does not take. */
function standsFor(node, key) {
  const value = node.booleans?.[key] ?? node.kwargs?.[key];
  return value !== undefined && !isRetiredConfigValue(key, value) && !validateConfigValue(key, value);
}
