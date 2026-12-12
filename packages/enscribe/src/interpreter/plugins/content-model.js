// The content-model check (#571, #590): step 5.6 of the plugin roster.
//
// A tag whose own vocabulary entry declares a list of the three kinds (`contains: [inline]`,
// `[block]`, `[block, section]`) has its content checked against that list. A tag holding a kind
// its declaration does not allow gets one mark in the page and one warning on the stream; what it
// holds still renders. The rule, the marks and the wording are notes/specs/shape-tokens.md
// §"What a tag may hold is checked".
//
// Where it runs: after enscribeTableCellParse, so a data table's cells hold nodes, and so after
// enscribeHeadingLevelsAndLists, so a `<list>` is already the Markdown list a `- item` list is (one
// node type per construct); before numbering. Render pipeline only: the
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
import { SECTION_TITLE_MAP } from '../lib/section-kinds.js';
import { extractPlainText } from '../lib/ast-helpers.js';
import { isPassThroughHeading } from './normalize-to-canonical.js';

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
      // A Markdown heading of depth 4 to 6 is a heading too; the gate says which paragraph is one.
      // LIFESPAN: #481 (see isPassThroughHeading).
      if (isPassThroughHeading(node)) return 'section';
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
 * A section held where sections may not stand, as an ordinary line (#590): a paragraph of its
 * title's words, keeping the id the author gave it (so a link still lands; it is no numbered
 * target). A section that section nesting already filled (its title element, then the blocks it
 * absorbed) gives those blocks back, after the line.
 */
function sectionAsLine(section) {
  if (isPassThroughHeading(section)) {   // a heading of depth 4 to 6: the same words, as a plain line
    const line = { type: 'paragraph', children: section.children ?? [] };
    if (section.position) line.position = section.position;
    return { line, givenBack: [], text: extractPlainText(line.children) };
  }
  const own = Array.isArray(section.content) ? section.content : [];
  const head = own[0];
  const nested = head?.type === 'enscribeTag' && head.tagname === SECTION_TITLE_MAP.get(section.tagname);
  const titleNodes = nested ? (Array.isArray(head.content) ? head.content : []) : own;
  const words = titleNodes.flatMap((n) => (n?.type === 'paragraph' ? (n.children ?? []) : [n]));
  const line = { type: 'paragraph', children: words };
  if (section.position) line.position = section.position;
  if (section.id) line.data = { hProperties: { id: section.id } };
  return { line, givenBack: nested ? own.slice(1) : [], text: extractPlainText(words) };
}

// The headings shown as lines, quoted; a heading with no words is named so.
const quoted = (texts) => {
  const q = texts.map((t) => (t ? `"${t}"` : 'a heading with no words'));
  const joined = q.length === 1 ? q[0] : `${q.slice(0, -1).join(', ')} and ${q.at(-1)}`;
  return joined.charAt(0).toUpperCase() + joined.slice(1);
};

/**
 * The one wording of a flag: what the page mark says and what the warning says, made together.
 * The page words depend only on what the tag holds, never on its form or line breaks, so a document
 * written back (which may re-lay both) shows the same mark. The likely cause goes on the stream: a
 * tag in its pipe form that runs across lines closes at a `>`, and a forgotten `>` is how it comes
 * to hold paragraphs; a long form closes at its own closing tag. `lines` are the words of the
 * headings shown as lines.
 */
function wording(holder, things, allowed, lines) {
  const name = `<${holder.tagname}>`;
  const what = describe(things);
  const linesSentence = lines.length === 0 ? ''
    : ` ${quoted(lines)} ${lines.length === 1 ? 'is shown as an ordinary line' : 'are shown as ordinary lines'}`;
  if (!allowed.has('block')) {
    const pos = holder.position;
    const ranOn = holder.form === 'short' && !!pos && pos.end.line > pos.start.line;
    const cause = ranOn ? ' A closing > is probably missing: the tag ran on to the next >, where this range ends.' : '';
    return {
      page: `holds ${what}, which it may not hold`,
      stream: `${name} holds ${what}, which it may not hold: it holds only words.${cause}${linesSentence ? `${linesSentence}.` : ''}`,
    };
  }
  const one = things.length === 1;
  return {
    page: `may not hold ${what}; ${one ? 'it is shown as a line' : 'they are shown as lines'}`,
    stream: `${name} may not hold ${what}.${linesSentence}, with no number and no entry in the contents.`,
  };
}

/**
 * Mark one tag that holds what it may not. Where it may not hold a section, each section it holds
 * becomes an ordinary line first; then the page mark goes at the first thing it may not hold (inside
 * it when that is a paragraph or a line, before it otherwise), and the warning goes on the stream.
 */
function flag({ holder, things, allowed }, file) {
  const lines = [];
  let first = things[0];
  if (!allowed.has('section')) {
    const content = holder.content;
    for (let i = 0; i < content.length; i++) {
      if (kindOf(content[i]) !== 'section') continue;
      const { line, givenBack, text } = sectionAsLine(content[i]);
      if (content[i] === first) first = line;
      lines.push(text);
      content.splice(i, 1, line, ...givenBack);   // a deeper section given back is met next, in turn
    }
  }
  const { page, stream } = wording(holder, things, allowed, lines);
  const mark = { type: 'enscribeTagError', source: `<${holder.tagname}>`, error: page, warnedAs: CONTENT_MODEL_RULE };
  if (first.type === 'paragraph' && Array.isArray(first.children)) first.children.unshift(mark);
  else holder.content.splice(holder.content.indexOf(first), 0, mark);
  file?.message?.(stream, placeOf(holder, things), CONTENT_MODEL_RULE);
}

/** The first source range in a node or its descendants, or undefined. */
function firstPosition(node) {
  if (!node || typeof node !== 'object') return undefined;
  if (node.position) return node.position;
  for (const c of [...(Array.isArray(node.content) ? node.content : []), ...(node.children ?? [])]) {
    const p = firstPosition(c);
    if (p) return p;
  }
  return undefined;
}

/** Where the warning stands: the tag's own range; a tag the gate made from a Markdown idiom has none,
 *  so the range of the first thing it may not hold. */
function placeOf(holder, things) {
  if (holder.position) return holder.position;
  for (const t of things) {
    const p = firstPosition(t);
    if (p) return p;
  }
  return undefined;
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
