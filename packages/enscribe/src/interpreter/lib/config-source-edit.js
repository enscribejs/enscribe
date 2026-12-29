// #430 — the document tier's source rewrite: set / remove a single <config> setting in the .emd SOURCE.
//
// The settings panel's document tier is "a friendly editor over document state" (#398 Q4): changing the
// theme or default variant rewrites the document's <config> block, visible in the source pane. The rewrite
// must be SURGICAL — reformat nothing, never touch prose or a <config> shown inside a code example. So it
// takes every place from the parse (settings.md, "How it applies"; #1099): the parse records each part of a
// tag with its place in the file (source-constructs.md, #815) — a setting's name and value, a flag with its
// name, a bare word, the tag's closer — and the rewrite changes those places and nothing else. A <config>
// inside a ``` fence is no node, so it is invisible here by construction, and where a value ends is the
// grammar's to say, never a pattern of this file's. The value is written by the one writer of a setting's
// value (core/setting-value.js), as the converters' writer writes it.

import { kwargValue } from '../../core/setting-value.js';

/** Collect the real <config> nodes (with source positions), document order. */
function collectConfigNodes(tree) {
  const out = [];
  const visit = (nodes) => {
    for (const n of nodes ?? []) {
      if (!n || typeof n !== 'object') continue;
      if (n.tagname === 'config' && n.position) out.push(n);
      if (Array.isArray(n.children)) visit(n.children);
      if (Array.isArray(n.content)) visit(n.content);
    }
  };
  visit(tree.children ?? []);
  return out;
}

// A tag's arguments, by the kinds of the parts the grammar records for them (source-constructs.md).
const ARGUMENT_PARTS = new Set(['id', 'class', 'flag', 'reference-key', 'positional', 'setting-name', 'setting-value', 'setting-words', 'escape']);

/**
 * Every form the setting `key` is written in within the <config> `node`, as [start, end) offsets in the file: `key=value`
 * (the setting's name and its value), and for a flag the signed `+key` and `-key` and the bare `key` (a positional word,
 * which the gate makes a flag) (#977). A flag in either form wins over `key=value` (shorthand-syntax.md, "Boolean
 * argument naming"), so the rewrite replaces whichever forms the tag holds, not only `key=value`.
 */
function formsOf(node, key) {
  const parts = node.constructs ?? [];
  const forms = [];
  parts.forEach((part, i) => {
    const value = parts[i + 1];
    if (part.kind === 'setting-name' && value?.kind === 'setting-value' && value.name === key) forms.push([part.start.offset, value.end.offset]);
    else if ((part.kind === 'flag' && part.name === key) || (part.kind === 'positional' && node.positional?.[part.n] === key)) {
      forms.push([part.start.offset, part.end.offset]);
    }
  });
  return forms;
}

/**
 * `source` with the opening of the <config> `node` rewritten: the setting's first form replaced by `written`, its other
 * forms taken out with the space before each, or, where the tag holds none, `written` put after its last argument; with
 * `written` null, every form taken out. Where the last argument changes, a tag that closes itself gets its closer as the
 * writer writes one, ` />`: a value written against a `/` would take the `/` in (`<config a=b/>` reads `a` as `b/`).
 */
function rewriteOpening(source, node, key, written) {
  const parts = node.constructs ?? [];
  const nameEnd = parts.find((part) => part.kind === 'tag-name').end.offset;
  const argumentEnds = parts.filter((part) => ARGUMENT_PARTS.has(part.kind)).map((part) => part.end.offset);
  const argumentsEnd = Math.max(nameEnd, ...argumentEnds);
  const endBefore = (start) => Math.max(nameEnd, ...argumentEnds.filter((end) => end <= start));
  const forms = formsOf(node, key);
  let text = '';
  let at = nameEnd;
  forms.forEach(([start, end], i) => {
    const kept = i === 0 && written !== null;
    text += source.slice(at, kept ? start : endBefore(start)) + (kept ? written : '');
    at = end;
  });
  text += source.slice(at, argumentsEnd);
  if (forms.length === 0) text += ` ${written}`;
  const lastChanges = forms.length === 0 || forms[forms.length - 1][1] === argumentsEnd;
  if (!(node.selfClosing && lastChanges)) return source.slice(0, nameEnd) + text + source.slice(argumentsEnd);
  const closer = parts.find((part) => part.start.offset >= argumentsEnd);
  return source.slice(0, nameEnd) + text + ' />' + source.slice(closer.end.offset);
}

/** A fresh `<config>`, `line`, on its own line after the document's <meta> (the author-lens home for document
 *  metadata), the node the parse found in either of its forms, else at the very top. */
function insertFreshConfig(tree, source, line) {
  const meta = (tree.children ?? []).find((n) => n?.tagname === 'meta' && n.position);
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
 * @param {string|null} value - the new value, or null/'' to remove the setting.
 * @returns {string} the rewritten source (unchanged if there is nothing to do).
 */
export function editConfigKwarg(proc, source, key, value) {
  const written = value == null || value === '' ? null : `${key}=${kwargValue(value)}`;
  const tree = proc.parse(source);
  const configs = collectConfigNodes(tree);
  if (configs.length === 0) return written === null ? source : insertFreshConfig(tree, source, `<config ${written} />`);
  // Prefer the LAST config carrying the key (config-discovery's last-wins semantics); else, to SET, the
  // last config; to REMOVE, nothing to do if none carries it.
  const carriers = configs.filter((node) => formsOf(node, key).length > 0);
  const node = carriers.length ? carriers[carriers.length - 1] : (written === null ? null : configs[configs.length - 1]);
  if (!node) return source; // removing a key no config has → nothing to do
  return rewriteOpening(source, node, key, written);
}
