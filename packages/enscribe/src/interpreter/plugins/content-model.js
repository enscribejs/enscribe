// The content-model check (#571, #590): step 4.6 of the plugin roster.
//
// A tag whose own vocabulary entry declares a list of the three kinds (`contains: [inline]`,
// `[block]`, `[block, section]`) has its content checked against that list. A tag holding a kind
// its declaration does not allow gets one mark in the page and one warning on the stream; what it
// holds still renders. The rule, the marks and the wording are notes/specs/shape-tokens.md
// §"What a tag may hold is checked".
//
// Where it runs: after enscribeHeadingLevelsAndLists, so a `<list>` is already the Markdown list a
// `- item` list is (one node type per construct), and before numbering. Render pipeline only: the
// lift path (liftToCanonicalMdast) does not run it, so `lift` and `lower` write back what the author
// wrote.
//
// How: one `discover` walk (read-only; table cells included) records each tag that holds what it
// may not; the marks are applied after the walk, so the walk never sees a tree it changed. The
// mark is the parser's own error node, `enscribeTagError`, rendered `??tag: <b> — …??` by
// handlers/parser-errors.js and dropped by the JATS exporter like every tag error.

import { phrasing } from 'mdast-util-phrasing';
import { discover } from '../../core/walkers/discover.js';
import { allowedKinds, CHECKED_TAGNAMES, tagKind } from '../lib/content-model.js';

/** The warning's origin, `<source>:<ruleId>`; the mark carries it as `warnedAs` (#512). */
export const CONTENT_MODEL_RULE = 'content-model:not-allowed';

/**
 * The kind of one thing a tag holds, or null when it has none here (and so is not checked).
 * Markdown's own nodes take Markdown's own answer (mdast-util-phrasing: phrasing content is
 * inline, any other node a block); a tag asks `tagKind`; raw HTML and error nodes have no kind.
 */
function kindOf(node) {
  if (!node || typeof node !== 'object') return null;
  switch (node.type) {
    case 'enscribeTagError':
    case 'enscribeParseError':
    case 'html':
      return null;
    case 'text':
      return node.value.trim() === '' ? null : 'inline';
    case 'enscribeTag':
      return tagKind(node.tagname);
    default:
      return phrasing(node) ? 'inline' : 'block';
  }
}

// The words for what a tag holds, singular and plural. For wording only: the kind of each thing is
// decided by kindOf above.
const NOUNS = {
  paragraph: ['a paragraph', 'paragraphs'],
  list: ['a list', 'lists'],
  code: ['a code block', 'code blocks'],
  blockquote: ['a quotation', 'quotations'],
  thematicBreak: ['a rule', 'rules'],
};
function nounOf(node) {
  if (kindOf(node) === 'section') return ['a heading', 'headings'];
  if (node.type === 'enscribeTag') return [`the tag <${node.tagname}>`, `<${node.tagname}> tags`];
  return NOUNS[node.type] ?? ['a block', 'blocks'];
}

/** "2 paragraphs and a list": the things a tag may not hold, counted, in the order met. */
function describe(things) {
  const counts = new Map();
  for (const t of things) {
    const [one, many] = nounOf(t);
    const c = counts.get(one) ?? { many, n: 0 };
    c.n += 1;
    counts.set(one, c);
  }
  const parts = [...counts].map(([one, { many, n }]) => (n === 1 ? one : `${n} ${many}`));
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
}

/**
 * The one wording of a flag: what the page mark says and what the warning says, made together.
 * `spansLines` names a missing `>` only when the tag ran across lines: a forgotten `>` is the only
 * way a tag that holds words comes to hold blocks across lines.
 */
function wording(holder, things, allowed) {
  const name = `<${holder.tagname}>`;
  const what = describe(things);
  if (!allowed.has('block')) {
    const pos = holder.position;
    const spansLines = !!pos && pos.end.line > pos.start.line;
    return spansLines
      ? {
          page: `holds ${what}: a closing > may be missing`,
          stream: `${name} holds ${what}, but it holds only words within one paragraph. ` +
            'A closing > is probably missing: the tag ran on to the next >, where this range ends.',
        }
      : {
          page: `holds ${what}, which it may not hold`,
          stream: `${name} holds ${what}, but it holds only words within one paragraph.`,
        };
  }
  return { page: `may not hold ${what}`, stream: `${name} may not hold ${what}.` };
}

/** Mark one tag that holds what it may not: the page mark, at the first such thing, and the warning. */
function flag({ holder, things, allowed }, file) {
  const { page, stream } = wording(holder, things, allowed);
  const mark = { type: 'enscribeTagError', source: `<${holder.tagname}>`, error: page, warnedAs: CONTENT_MODEL_RULE };
  const first = things[0];
  if (first.type === 'paragraph' && Array.isArray(first.children)) first.children.unshift(mark);
  else holder.content.splice(holder.content.indexOf(first), 0, mark);
  file?.message?.(stream, holder.position ?? undefined, CONTENT_MODEL_RULE);
}

/**
 * The pass.
 *
 * @returns {(tree: import('mdast').Root, file: import('vfile').VFile) => void}
 */
export function enscribeContentModel() {
  return (tree, file) => {
    const found = [];
    const record = (holder) => {
      if (!Array.isArray(holder.content) || holder.isOpaqueContent) return;
      const allowed = allowedKinds(holder.tagname);
      const things = holder.content.filter((c) => {
        const k = kindOf(c);
        return k !== null && !allowed.has(k);
      });
      if (things.length) found.push({ holder, things, allowed });
    };
    discover(tree, new Map(CHECKED_TAGNAMES.map((t) => [t, record])));
    for (const f of found) flag(f, file);
  };
}
