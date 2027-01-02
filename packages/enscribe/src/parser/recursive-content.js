/**
 * remarkRecursiveContent — remark transform plugin.
 *
 * A tag's words written in the file are read in the one reading of it (recursive-content-spec.md, "A tag's words are
 * read once"; parser/words-as-content.js, and a box's lines by the container of lines): such a tag holds the children
 * that reading made (`contentRead`). This step walks the mdast tree and, on each such tag, applies the paragraph rule
 * and reads in turn the tags inside whose words are still a string, with the tag among their holders. It reads from a
 * string what is still one: a setting that is content (`caption="…"`), the leading child of a body kept as written, and
 * an `enscribeTag` node whose `contentHandler` is `"default"` and whose content a program built as a string or a mixed
 * array (an importer). After this transform, those nodes' `content` field is `Node[]`. Nodes with DSL or opaque
 * handlers are left untouched.
 *
 * Usage:
 *   import remarkRecursiveContent from './recursive-content.js'
 *   const inner = unified().use(remarkParse).use(enscribeParser())
 *   unified()
 *     .use(remarkParse)
 *     .use(enscribeParser())
 *     .use(remarkRecursiveContent, { processor: inner })
 *     .process(source)
 *
 * The `processor` option is the inner unified pipeline used for re-parsing
 * content strings. It should include the same parser plugins as the outer
 * pipeline but NOT include remarkRecursiveContent itself (recursion is handled
 * by this plugin's own tree walk, not by nesting plugin instances).
 *
 * Content-as-array handling: when escape rules have produced a
 * `(string | enscribeParseError)[]` value, each string segment is parsed
 * independently and the error nodes are preserved in-place. Prose between
 * errors renders correctly; errors don't cascade.
 *
 * Option `inlineTags`: the tags that sit in a line of text, the one set the parser is handed
 * (`enscribeParser({ inlineTags })`). In a content array that is already built and holds no bare
 * words, a tag stands where the parser puts a tag that fills its line: one of these in a paragraph,
 * any other as a block (#666). No tag is named here.
 *
 * Where a node stands (#524; recursive-content-spec.md, "Where a node stands"): what is read from a
 * tag's words is moved into the frame of the tag's record of where they stand (`contentPlaces`), right
 * after it is read and before the tags in it are read in turn, so each level maps into its parent and
 * a node at any depth stands in the file. The record goes with the words it describes. A tag with no
 * record (one an importer built, or one whose words were read already) is read as before.
 *
 * Option `recover`: a function `(tree, processor, source)` run on each tree the inner pipeline parses,
 * before its nodes are placed. The render pipeline passes the always-render recovery
 * (interpreter/plugins/recover-unclosed-tags.js `recoverUnclosed`), so an unclosed tag inside a
 * tag's content flags at its opener and the rest of that content renders after it, as at the top
 * level (#562). Without it (the lift path), an unclosed tag keeps its whole source, as it is written
 * back.
 *
 * Option `contentAttributesOf`: `(tagname) => [attribute, child][]`, the attributes that are content (a caption, a title,
 * a name), which the vocabulary names (notes/specs/recursive-content-spec.md, "Attributes that are content"). This is
 * the one place one becomes content: on every tag, whatever its body, before its body is parsed or skipped, the value is
 * parsed as a tag's content is, into the child of that name, which stands first in a content body or is carried beside a
 * body kept as written (`parts`). What is read from an attribute stands where the file has it: the parse records where
 * each setting's value stands (`valuePlaces`), and the value is read by that record, as a tag's words are by theirs.
 * Without the option, attributes are left as they are.
 *
 * Option `leadingChildrenOf`: `(node) => names`, the children a tag's body may open with, each read as the tag's content
 * attribute of that name (an exhibit opens with its `<title>` and its `<caption>`, a statement with its `<name>`; #515,
 * #676, rule A): each taken out of a body kept as written, whatever follows it on its line, and read the same
 * way, into `parts`; in a body that is content, lifted to stand first (liftOpeningChildren). It is read from the tag's words, so it stands where the file has it (#524). An element has one
 * child of each name: where its attribute already gave one, the child is taken out all the same, so the body holds
 * only what the body is, and set aside (`setAside`), for the gate to flag and the writer to write back. The caller
 * says which tag and which child, as it says which attributes: no tag is named here.
 *
 * @param {{ processor: import('unified').Processor, inlineTags?: ReadonlySet<string>, recover?: (tree: object, processor: import('unified').Processor, source: string) => void }} options
 * @returns {(tree: import('mdast').Root) => void}
 */

import { visit, SKIP } from 'unist-util-visit'
import { phrasing } from 'mdast-util-phrasing'
import { ENSCRIBE_STRICT_MODE } from '../core/file-data-keys.js'
import { makeTag, opensWithTag } from '../core/tag.js'
import { placeIn, placesFrom, withoutPlaces } from '../core/content-places.js'

export default function remarkRecursiveContent(options = {}) {
  const { processor, processorSigil, processorCanonical, flowTagnames, inlineTags, recover, contentAttributesOf, leadingChildrenOf } = options
  if (!processor) {
    throw new Error(
      'remarkRecursiveContent requires a { processor } option — ' +
      'pass the inner unified pipeline to use for re-parsing content strings.',
    )
  }

  return (tree, file) => {
    // #36 strict mode: in sigil/canonical the sub-parses must run with the same
    // register(s) off, so the markdown (and, in canonical, the sigil) register is
    // off inside tag pipe bodies too. Select the matching inner processor for the
    // mode resolveStrictMode flagged on file.data.
    const mode = file?.data?.[ENSCRIBE_STRICT_MODE]
    const proc =
      mode === 'canonical' && processorCanonical ? processorCanonical :
      mode === 'sigil' && processorSigil ? processorSigil :
      processor
    const parser = recover
      ? { parse: (source) => { const parsed = proc.parse(source); recover(parsed, proc, source); return parsed } }
      : proc
    // The tags whose words are being read, which the reader's states start from (parser/index.js, `enscribeReading`;
    // shorthand-syntax.md, "What each place reads"). Until a box keeps its children (design-reader-states-1.md, step 3).
    // The processor's plugins make it when it is frozen, as a parse freezes it: freeze it first, to read the one it holds.
    proc.freeze?.()
    const reading = proc.data?.('enscribeReading') ?? { holders: [] }
    processNodes(tree, parser, flowTagnames, inlineTags, { attributesOf: contentAttributesOf, leadingChildrenOf, reading })
  }
}

/**
 * Walk `subtree` and recursively parse string content on default-handler nodes.
 *
 * @param {object} subtree - any unist node with `.children`
 * @param {import('unified').Processor} processor
 * @param {Set<string>} [flowTagnames] - tagnames whose content model is flow
 *   (a <p> is valid inside): their single-paragraph pipe body KEEPS its <p>
 *   wrapper (#326). Absent/non-member tagnames unwrap, the prior behavior.
 */
function processNodes(subtree, processor, flowTagnames, inlineTags, given = {}) {
  visit(subtree, 'enscribeTag', (node) => {
    // The attributes that are content are read first, on every tag, whatever its body ("Attributes that are content").
    const read = readContentAttributes(node, processor, flowTagnames, inlineTags, given)
    if (node.contentHandler !== 'default') {
      // A body kept as written: what was read is carried beside it, and a body that may open with children of content
      // attributes' names (`leadingChildrenOf`) gives each up, read the same way, in the order written. An element has
      // one of each: with one read from its attribute, the one taken from its body is set aside, not carried
      // (recursive-content-spec.md, "One of each"): no walker finds what it holds, the page does not show it, the gate
      // flags it, and `lower` writes it back.
      const names = given.leadingChildrenOf?.(node) ?? []
      const carried = [...read]
      const taken = new Set()
      for (;;) {
        const child = names.find((name) => !taken.has(name) && opensWithTag(node.content, name))
        const before = typeof node.content === 'string' ? node.content : ''
        const leading = child ? takeLeadingChild(node, child, processor, flowTagnames, inlineTags, given) : null
        if (!leading) break
        taken.add(child)
        if (read.some((tag) => tag.tagname === child)) {
          // Its words as the author wrote them, which `lower` writes back: the gate does not read a child no page shows.
          leading.writtenAs = before.slice(0, before.length - node.content.length).trim()
          node.setAside = [...(node.setAside ?? []), leading]
        } else carried.push(leading)
      }
      if (carried.length) node.parts = [...(node.parts ?? []), ...carried]
      return SKIP
    }
    if (node.content === null) {
      if (read.length) node.content = read
      return SKIP
    }
    // A long form over lines was read once, in the one reading of the file: its children are its words (recursive-
    // content-spec.md, "A long form over lines is read once"). The paragraph rule applies to them as to words read here,
    // and the tags inside them whose words are a string are read in turn, with this tag among their holders.
    if (node.contentRead) {
      delete node.contentRead
      const { content, paragraphUnwrapped, marks } = applyContentModel(node.content, flowTagnames ? flowTagnames.has(node.tagname) : false)
      node.content = liftOpeningChildren(content, given.leadingChildrenOf?.(node) ?? [])
      keepMarks(node, marks)
      if (paragraphUnwrapped) node.paragraphUnwrapped = true
      const holders = given.reading?.holders
      holders?.push(node.tagname)
      try {
        processNodes({ type: 'root', children: toChildren(node.content) }, processor, flowTagnames, inlineTags, given)
      } finally {
        holders?.pop()
      }
      if (read.length) node.content = [...read, ...node.content]
      return SKIP
    }

    // #326 content-model gate: a flow element's single-paragraph pipe body
    // KEEPS its <p> (wrap); phrasing (and everything else) unwraps to inline
    // children. This parse-time central unwrap is the single seam — the
    // per-handler unwrap calls downstream do not re-decide it.
    const keepParagraph = flowTagnames ? flowTagnames.has(node.tagname) : false
    const holders = given.reading?.holders
    holders?.push(node.tagname)
    try {
    const { content, paragraphUnwrapped, marks } = parseContent(node.content, processor, keepParagraph, inlineTags, node.contentPlaces)
    node.content = liftOpeningChildren(content, given.leadingChildrenOf?.(node) ?? [])
    keepMarks(node, marks)
    // The record said where the words stand; what was read from them stands in the file now. A tree read again (a
    // website's page body, run through the pipeline once more) has no words here to place a second time (#524).
    delete node.contentPlaces
    node.isOpaqueContent = false
    // The one place the parser records what happened to a tag's content (#506): it was one
    // paragraph of running text, which the decision above unwrapped to its inline children.
    // Set on every tag alike; absent when nothing was unwrapped. The title rule of a
    // glossary's long form reads it (interpreter.md §3.4; recursive-content-spec.md).
    if (paragraphUnwrapped) node.paragraphUnwrapped = true

    // Recurse into the newly-revealed content nodes to handle any nested
    // enscribeTag nodes that themselves have string content.
    processNodes(
      { type: 'root', children: toChildren(node.content) },
      processor,
      flowTagnames,
      inlineTags,
      given,
    )
    } finally {
      holders?.pop()
    }
    // What was read from an attribute stands first, as the child of its name would, written there.
    if (read.length) node.content = [...read, ...node.content]

    return SKIP
  })
}

/**
/**
 * Read a tag's attributes that are content (`given.attributesOf`) as the children of their names: each value is parsed as a
 * tag's content is (the same pipeline, the child's own content model), the tags in it parsed in turn; the attribute
 * leaves the tag.
 *
 * @returns {object[]} the children read, in the order the attributes were written
 */
function readContentAttributes(node, processor, flowTagnames, inlineTags, given) {
  const pairs = given.attributesOf ? given.attributesOf(node.tagname) : []
  if (!pairs.length || !node.kwargs) return []
  const childOf = new Map(pairs)
  const read = []
  // In the order they were written, as children written in that order are read: a note in each is numbered so.
  for (const attribute of Object.keys(node.kwargs)) {
    const child = childOf.get(attribute)
    const value = node.kwargs[attribute]
    if (child === undefined || typeof value !== 'string') continue
    delete node.kwargs[attribute]
    const tag = readAsChild(child, value, processor, flowTagnames, inlineTags, given, node.valuePlaces?.[attribute])
    // The setting it came from, for the gate's reader of retired spellings, which says a retired one (`title=` on a
    // <meta>) where the gate meets the tag (interpreter/lib/retired-spellings.js): the setting has left the tag by then.
    tag.fromSetting = { name: attribute, value }
    read.push(tag)
    // The record goes with the value it describes.
    if (node.valuePlaces) {
      delete node.valuePlaces[attribute]
      if (Object.keys(node.valuePlaces).length === 0) delete node.valuePlaces
    }
  }
  return read
}

/**
 * The child `child` holding `source`, parsed as its content and placed by `places`, the value's record
 * (recursive-content-spec.md, "valuePlaces"): what is read from it stands where the file has it. The child itself is
 * the setting's, not written as a tag, and has no place of its own. A setting with no record was not read from a file
 * (an importer set it: pandoc-import.js copies a block's attributes into its tag's settings), and what is read from it
 * has no place ("What is not placed").
 */
function readAsChild(child, source, processor, flowTagnames, inlineTags, given, places) {
  const keepParagraph = flowTagnames ? flowTagnames.has(child) : false
  // An attribute that is content is read as its child's words (the reader's states start from that child).
  given.reading?.holders.push(child)
  try {
    const { content, paragraphUnwrapped, marks } = parseContent(source, processor, keepParagraph, inlineTags, places)
    const tag = makeTag(child, content)
    keepMarks(tag, marks)
    if (paragraphUnwrapped) tag.paragraphUnwrapped = true
    processNodes({ type: 'root', children: tag.content }, processor, flowTagnames, inlineTags, given)
    return places ? tag : withoutPlaces([tag])[0]
  } finally {
    given.reading?.holders.pop()
  }
}

/**
 * Text that is content and opens with children of the names given (an exhibit's `<title>` and `<caption>`, a statement's
 * `<name>`: `leadingChildrenOf`) gives them up, as a body kept as written does (takeLeadingChild), in the short form as
 * in the long form (rule A, reply 40-132; recursive-content-spec.md, "A child that opens the text"): each child the text
 * opens with, in the paragraph it opens, leaves it and stands first, where a child on a line of its own stands already;
 * then the next, in either order, one of each name. What follows them on their line stays the body's, with the space
 * after each child gone. A second child of a name (one read from the attribute as well) is the gate's to say, as a
 * second one written on its own line is.
 *
 * @param {Array} content - the text, read: blocks, or a paragraph's inline children where it was unwrapped
 * @param {ReadonlyArray<string>} names - the names of the children it may open with
 * @returns {Array} the content, the children first where the text opened with them
 */
function liftOpeningChildren(content, names) {
  if (!names.length || !Array.isArray(content) || content.length === 0) return content
  const taken = new Set()
  const opens = (n) => n?.type === 'enscribeTag' && names.includes(n.tagname) && !taken.has(n.tagname)
  const first = []
  let rest = content
  for (;;) {
    const head = rest[0]
    // A child on a line of its own stands first already.
    if (opens(head)) { taken.add(head.tagname); first.push(head); rest = rest.slice(1); continue }
    // A child that opens a paragraph leaves it. Text in no paragraph (a phrasing tag's, unwrapped) stands as it is.
    if (head?.type !== 'paragraph' || !opens(head.children?.[0])) break
    const [tag, ...words] = head.children
    taken.add(tag.tagname)
    first.push(tag)
    if (words[0]?.type === 'text') {
      const trimmed = words[0].value.replace(/^\s+/, '')
      if (trimmed === '') words.shift()
      else words[0] = withoutLeading(words[0], words[0].value.length - trimmed.length, trimmed)
    }
    if (!words.length) { rest = rest.slice(1); continue }
    const start = words[0].position?.start
    const position = start && head.position ? { ...head.position, start } : head.position
    rest = [{ ...head, children: words, position }, ...rest.slice(1)]
  }
  return first.length ? [...first, ...rest] : content
}

/** A text node with its first `count` characters gone, its place moved past them. */
function withoutLeading(text, count, value) {
  const start = text.position?.start
  if (!start) return { ...text, value }
  const cut = text.value.slice(0, count)
  const lines = cut.split('\n')
  const moved = lines.length > 1
    ? { line: start.line + lines.length - 1, column: lines[lines.length - 1].length + 1, offset: start.offset + count }
    : { line: start.line, column: start.column + count, offset: start.offset + count }
  return { ...text, value, position: { ...text.position, start: moved } }
}

/**
 * A body that opens with `child` gives it up (#515, #676: an exhibit kept as written, its `<caption>`): it is read as
 * that child written as a child is, and leaves the body. The child is the first thing in the body, a whole tag; what
 * follows it on its line stays in the body (reply 12 to session 41: `<svg | <caption | A dot><circle r="4" />>`). It
 * is read from the tag's words, so it stands where the file has it (#524): moved into the frame of the tag's record,
 * which then holds the rest of its words (placesFrom).
 *
 * @returns {object|null} the child read, or null
 */
function takeLeadingChild(node, child, processor, flowTagnames, inlineTags, given) {
  if (!opensWithTag(node.content, child)) return null
  // The words are the tag's, read for the child it names (the reader's states start from the tag).
  given.reading?.holders.push(node.tagname)
  let first
  try {
    first = processor.parse(node.content).children?.[0]
  } finally {
    given.reading?.holders.pop()
  }
  // A tag on lines of its own is a block; one with more after it on its line opens a paragraph.
  const tag = first?.type === 'paragraph' ? first.children?.[0] : first
  // Where the child ends in the tag's words (the parse counts its places in them).
  const end = tag?.position?.end?.offset
  if (tag?.type !== 'enscribeTag' || tag.tagname !== child || typeof end !== 'number') return null
  if (node.contentPlaces) {
    placeIn([tag], node.contentPlaces)
    node.contentPlaces = placesFrom(node.contentPlaces, end)
  }
  node.content = node.content.slice(end)
  processNodes({ type: 'root', children: [tag] }, processor, flowTagnames, inlineTags, given)
  return tag
}

/**
 * Parse a content value (string or mixed array) through the inner pipeline, and place what it reads.
 *
 * @param {string | Array} content
 * @param {import('unified').Processor} processor
 * @param {boolean} keepParagraph - when true (flow content model), a single
 *   paragraph is kept wrapped; when false, it is unwrapped to inline children.
 * @param {ReadonlySet<string>} [inlineTags]
 * @param {Array<object>} [places] - the tag's record of where its words stand (`contentPlaces`)
 * @returns {{ content: Array, paragraphUnwrapped: boolean }} the flat array of mdast
 *   nodes (and preserved error nodes), and whether a lone paragraph was unwrapped
 */
function parseContent(content, processor, keepParagraph, inlineTags, places) {
  if (typeof content === 'string') {
    const root = processor.parse(content)
    if (places) placeIn(root.children, places)
    return extractFromRoot(root, keepParagraph)
  }
  // content is a (string | node)[] mix: the OUTER parse already tokenized inline
  // constructs inside the pipe body (escape-error markers; a `^{}`/`_{}` is kept
  // as typed since #799), fragmenting the raw string AROUND already-resolved
  // INLINE nodes. Those nodes are terminal — they must NOT be re-tokenized, and
  // the fragments around them form ONE inline run per paragraph. Parsing each
  // string segment INDEPENDENTLY and (for flow) wrapping each in its own <p>
  // would split one inline run across paragraphs — the #326 bug where an
  // `<aside>` holding a resolved node between two words rendered each word in a <p> of its own.
  // Assemble the fragments + resolved nodes into coherent paragraph(s), merging
  // inline content across the boundaries, then apply the content-model decision
  // ONCE to the whole — so the run stays a single <p> (flow) or bare inline
  // (phrasing), exactly as the all-string case does.
  return applyContentModel(assembleMixedContent(content, processor, inlineTags, places), keepParagraph)
}

/**
 * Assemble a `(string | node)[]` pipe-content array into block nodes, merging
 * inline content across fragment / resolved-node boundaries. String fragments
 * are parsed through the inner pipeline; already-resolved nodes (inline tags,
 * escape-error markers) are spliced into the open
 * inline run AS-IS — terminal, never re-tokenized — so an inline node between
 * two text fragments stays inside one paragraph. A resolved node that is a block
 * (an importer's built paragraph, list, …: isBuiltBlock) closes the run and stands
 * as a block (#609). A blank-line break inside a
 * fragment (a non-final parsed paragraph) closes the current paragraph and
 * starts the next, so a genuinely multi-paragraph body still yields multiple
 * paragraphs (each correctly carrying its inline nodes).
 *
 * Where each part stands (#524): a string of words begins where the part before it ends, and a piece the
 * grammar built stands where its place, counted in the words, says. With the tag's record (`places`),
 * both are moved into its frame.
 *
 * @param {Array} content - the `(string | node)[]` mixed content
 * @param {import('unified').Processor} processor
 * @param {ReadonlySet<string>} [inlineTags] - the tags that sit in a line of text (the parser's set)
 * @param {Array<object>} [places] - the tag's record of where its words stand (`contentPlaces`)
 * @returns {import('mdast').Content[]} block nodes (paragraphs + any block passthrough)
 */
function assembleMixedContent(content, processor, inlineTags, places) {
  const blocks = []
  // A content array all built, with no bare words, is the container's list of blocks (an importer's, or
  // what a parse left): there a tag stands where the parser puts a tag that fills its line, by the set
  // the parser is handed (#666; recursive-content-spec.md, "A tag that is already built stands where the
  // parser would put it"). Where built words stand, it is a run, and every tag joins it.
  const blockList = !!inlineTags && content.every((item) => typeof item !== 'string' && !isBuiltWords(item))
  const standsAsBlock = (item) => isBuiltBlock(item) || (blockList && item.type === 'enscribeTag' && !inlineTags.has(item.tagname))
  let run = null
  const closeRun = () => {
    if (run) {
      blocks.push({ type: 'paragraph', children: run })
      run = null
    }
  }
  // Place one collapsed seam space onto the open run, merging into a trailing text node
  // when present (else a lone space node) so no adjacent-text-node split is introduced.
  const appendSeamSpace = (r) => {
    const last = r[r.length - 1]
    if (last && last.type === 'text') last.value += ' '
    else r.push({ type: 'text', value: ' ' })
  }
  // Where the next string of words begins in the tag's words.
  let cursor = 0
  for (let idx = 0; idx < content.length; idx += 1) {
    const item = content[idx]
    if (typeof item !== 'string') {
      if (places) {
        cursor = item.position.end.offset
        placeIn([item], places)
      }
      // A block that is already built ends the run of words before it, and stands as a block.
      if (standsAsBlock(item)) {
        closeRun()
        blocks.push(item)
        continue
      }
      // an already-resolved inline node — append to the open inline run (terminal)
      if (!run) run = []
      run.push(item)
      continue
    }
    // SEAM WHITESPACE — ROOT FIX (#348, retiring the #330 reconstruction). A string
    // fragment abuts resolved inline nodes at a SEAM, and its MEANINGFUL edge whitespace
    // (the space in `x \q y`, round an escape's error mark) sits right at that seam. `processor.parse`
    // parses each fragment as a paragraph and correctly trims paragraph-edge whitespace —
    // which is right for a paragraph but would swallow the seam space. So we EXTRACT the
    // fragment's edge whitespace HERE, before the parse, and place it explicitly across the
    // seam: the parser only ever sees the fragment CORE, never a meaningful space to lose,
    // so there is nothing to reconstruct afterwards (no transform-then-reverse). Rules, by
    // construction:
    //   - a BLANK-LINE edge is a paragraph break, not a seam space — it closes the run;
    //   - a lone space / soft break is a SEAM space only when a resolved node abuts that
    //     edge (leading: content already precedes in the run; trailing: a node follows) —
    //     otherwise it is a paragraph / body edge and stays trimmed;
    //   - the core (fragment minus its edge whitespace) is what the parser receives.
    // Keyed on the seam, not the sigil, so any mixed-array node is covered.
    const nextIsNode = idx + 1 < content.length && typeof content[idx + 1] !== 'string'
    const from = cursor
    cursor += item.length
    const leadWs = /^\s+/.exec(item)?.[0] ?? ''
    const rest = item.slice(leadWs.length)
    const trailWs = /\s+$/.exec(rest)?.[0] ?? ''
    const core = rest.slice(0, rest.length - trailWs.length)
    const leadBreak = /\r?\n[ \t]*\r?\n/.test(leadWs)
    const trailBreak = /\r?\n[ \t]*\r?\n/.test(trailWs)
    // A leading paragraph break ends the preceding node's paragraph.
    if (leadBreak) closeRun()
    // A seam space survives only when a resolved node abuts that edge.
    const leadSeam = !leadBreak && leadWs !== '' && run != null && run.length > 0
    const trailSeam = !trailBreak && trailWs !== '' && nextIsNode

    if (core === '') {
      // A whitespace-only fragment has no content to parse — it is purely the seam between
      // two nodes. A blank line closes the run; otherwise one collapsed seam space rides
      // across to the following node (a body-edge space, with no open run, is dropped).
      if (trailBreak) closeRun()
      else if (nextIsNode && run && run.length && !leadBreak) appendSeamSpace(run)
      continue
    }

    const parsed = processor.parse(core).children
    if (places) placeIn(parsed, places, from + leadWs.length)
    for (let i = 0; i < parsed.length; i += 1) {
      const block = parsed[i]
      if (block.type === 'paragraph') {
        // continue (or open) the inline run with this paragraph's inline children
        if (!run) run = []
        // place the leading seam space on the FIRST paragraph only (a later paragraph
        // begins after an internal blank line — a real edge). Merge into the first text
        // child so no adjacent-text-node split is introduced.
        if (i === 0 && leadSeam) {
          const first = block.children[0]
          if (first && first.type === 'text') first.value = ` ${first.value}`
          else block.children.unshift({ type: 'text', value: ' ' })
        }
        run.push(...block.children)
        // a paragraph that is not the last parsed block ends at an internal blank line
        if (i < parsed.length - 1) closeRun()
      } else {
        // a non-paragraph block (rare in inline pipe context) — flush + emit as-is
        closeRun()
        blocks.push(block)
      }
    }

    // Place the trailing seam space onto the still-open run (a resolved node follows).
    if (trailBreak) closeRun()
    else if (trailSeam && run && run.length) appendSeamSpace(run)
  }
  closeRun()
  return blocks
}

/**
 * Whether an already-built node is a block (recursive-content-spec.md, "A block that is already
 * built ends the run"; #609): Markdown's own answer for Markdown's own nodes (mdast-util-phrasing:
 * phrasing content is words, anything else — a paragraph, a list, a code block, a quotation — a
 * block), as the content-model check reads them. A tag, an error mark and raw HTML get no answer
 * from Markdown, and the parser does not know what kind a tag is: they join the run of words, as a
 * tag the outer parse resolved inside a pipe body always has.
 *
 * @param {object} node
 * @returns {boolean}
 */
function isBuiltBlock(node) {
  switch (node?.type) {
    case 'enscribeTag':
    case 'enscribeParseError':
    case 'enscribeTagError':
    case 'html':
      return false
    default:
      return !phrasing(node)
  }
}

/**
 * Whether an already-built node is words: phrasing content by Markdown's own answer (text that is not
 * only whitespace, emphasis, inline code, …). A tag, an error mark and raw HTML are not (#666).
 *
 * @param {object} node
 * @returns {boolean}
 */
function isBuiltWords(node) {
  switch (node?.type) {
    case 'enscribeTag':
    case 'enscribeParseError':
    case 'enscribeTagError':
    case 'html':
      return false
    case 'text':
      return node.value.trim() !== ''
    default:
      return phrasing(node)
  }
}

/**
 * Extract usable content nodes from a parsed mdast root, gated by the
 * element's content model (#326).
 *
 * Single-paragraph root, PHRASING content (`keepParagraph` false) → return the
 * paragraph's inline children directly (unwrap). A <p> is invalid inside a
 * phrasing element (e.g. `<em><p>x</p></em>`), so this is a correctness
 * requirement. Matches constructs like `<em | text>` → `<em>text</em>`.
 *
 * Single-paragraph root, FLOW content (`keepParagraph` true) → return the
 * root's children (the single `paragraph`), keeping the <p> wrapper so a
 * single-paragraph `<abstract | text>` renders `<abstract><p>text</p></abstract>`,
 * consistent with the multi-paragraph case.
 *
 * Multi-child root → return the root's children (block-level structure).
 * This handles multi-paragraph content like `<aside | para1\n\npara2>`.
 *
 * @param {import('mdast').Root} root
 * @param {boolean} keepParagraph - flow content model keeps the single <p>.
 * @returns {{ content: import('mdast').Content[], paragraphUnwrapped: boolean }}
 */
function extractFromRoot(root, keepParagraph) {
  return applyContentModel(root.children, keepParagraph)
}

/**
 * Apply the #326 content-model decision to a list of block nodes. PHRASING
 * (`keepParagraph` false) unwraps a lone paragraph to its inline children — a
 * `<p>` is invalid inside a phrasing element, so this is a correctness
 * requirement. FLOW (`keepParagraph` true) keeps the `<p>` wrapper so a
 * single paragraph matches the multi-paragraph case. Multi-block content is
 * returned unchanged. The all-string and mixed-array paths share this single
 * decision, so an inline run wraps (or unwraps) identically however the outer
 * parse fragmented it. It also reports whether it unwrapped, which the caller
 * records on the tag (`paragraphUnwrapped`, #506).
 *
 * @param {import('mdast').Content[]} blocks
 * @param {boolean} keepParagraph - flow keeps the single `<p>`.
 * @returns {{ content: import('mdast').Content[], paragraphUnwrapped: boolean }}
 */
function applyContentModel(blocks, keepParagraph) {
  if (!keepParagraph && blocks.length === 1 && blocks[0].type === 'paragraph') {
    // The paragraph goes, and Markdown's marks recorded on it (a quotation's `>` on a later line of a tag's words, read
    // in the one reading) go to the tag that holds its words: they stand where they stood (#815; source-constructs.md).
    return { content: blocks[0].children, paragraphUnwrapped: true, marks: blocks[0].constructs ?? [] }
  }
  return { content: blocks, paragraphUnwrapped: false, marks: [] }
}

/** Markdown's marks of a paragraph the rule unwrapped, put on the tag that held it (applyContentModel). */
function keepMarks(node, marks) {
  if (marks?.length) node.constructs = [...(node.constructs ?? []), ...marks]
}

/**
 * Return the content array as a children-compatible array for `visit`.
 * Handles both inline arrays (from single-paragraph unwrap) and block arrays.
 *
 * @param {Array|null} content
 * @returns {Array}
 */
function toChildren(content) {
  return Array.isArray(content) ? content : []
}
