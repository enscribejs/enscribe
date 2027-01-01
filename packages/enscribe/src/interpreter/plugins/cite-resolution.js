// cite-resolution plugin — replace <cite> nodes with __cite-marker (resolved)
// or __cite-error (unresolvable) internal nodes before hast conversion.
//
// Also step 5.9, enscribeCitationNotes (#1079; cite.md, "A note style"): in a note style, before the notes are
// numbered, each citation that stands in no note becomes a note of its own. This step then gives each citation the
// number of the note it stands in, and marks one in the author's note.
//
// Runs after enscribeLibraryLoad (needs file.data.enscribeCitations) and
// before enscribeBibliography (which reads the citation order built here).
//
// For each <cite> node:
//   - Extract citation keys from node.positional (canonical), node.content
//     string (pipe form), or recursively-parsed content array (text extraction).
//   - No library in scope (file.data.enscribeCitations unset — no <library> is
//     declared in a <data> block; a declared one that failed still sets it, #539)
//     → __cite-error with the authored keys (#395). always-renders: an authored
//     cite never silently renders as an empty <cite></cite>; the same visible
//     ??cite: …?? marker a missing key gets.
//   - For each key: check file.data.enscribeCitations.cite.data.find(e => e.id === key).
//     Missing-key format() would throw — pre-check is required.
//   - Found keys → __cite-marker, its citation recorded in citing order (file.data.enscribeCiting). The
//     bibliography step words every recorded citation, after the notes move, from the group of the list that holds
//     it (#763; interpreter.md, "The citations are recorded in citing order").
//   - Missing keys → __cite-error node (visible error in output).
//   - Mixed (some found, some missing) → __cite-marker for found + __cite-error for missing.
//   - A box (<minipage>) met in the walk: its own run recorded its citations, which the walk takes where the box
//     stands (node.minipageCitations).
//   - Track citation order: first-cited order is written to citations.order from the record, once the walk is done
//     (the document's run; a box's run writes none).
//
// __cite-marker kwargs: { keys: 'all,original,keys', html: '<formatted citation>' }
// __cite-error kwargs:  { keys: 'missing,keys' }
//
// Both set 'keys' to the full original key list so authors can see what was cited.
// __cite-marker.keys = all keys (found+missing when mixed; found-only when all found).
// __cite-error.keys  = only the missing keys (or all if all missing).

import { makeInternalMarker, makeTag, isEnscribeTag } from '../../core/tag.js';
import { walkReplace } from '../../core/walkers/walk-replace.js';
import { ENSCRIBE_CITATIONS, ENSCRIBE_CITING, ENSCRIBE_MINIPAGE_SUBRUN, ENSCRIBE_NOTES_PENDING } from '../../core/file-data-keys.js';
import { citationFormOf } from '../lib/citation-styles.js';
import { parseCiteInterior, mergeKwargLocators } from '../lib/cite-items.js';
import { retiredForm, retiredWords, RETIRED_RULE } from '../lib/retired-spellings.js';
import { extractPlainText } from '../lib/ast-helpers.js';
import { educateProse } from '../smart-typography.js';

// ─── Key extraction ───────────────────────────────────────────────────────────

/**
 * Extract citation keys from a <cite> node.
 *
 * Tries three sources in order:
 *   1. node.atRefs — F1 canonical: <cite @Smith2020, @Jones2019>
 *      Grammar strips the @ prefix; returns plain key strings.
 *   2. node.positional — bracketed-list form: <cite [@smith2017, @jones2023]>
 *      BracketedList produces a nested array: node.positional = [['@s','@j']].
 *      Flatten and strip leading @ from each item.
 *   3. node.content string — pipe form: <cite | Smith2020,Jones2019>
 *   4. node.content array — recursively-parsed (defensive; currently unreachable)
 *
 * This rewrite also supersedes latent bug B-1: the old positional path called
 * .trim() on nested array items, crashing on bracketed-list input. That broken
 * path is replaced by the flatten+strip logic in path 2.
 */
function extractCiteKeys(node) {
  // Path 1: @-prefixed keys via AtRef grammar rule (grammar strips @).
  if (Array.isArray(node.atRefs) && node.atRefs.length > 0) {
    return node.atRefs;
  }
  // Path 2: bracketed-list form — node.positional = [['@smith2017', '@jones2023']]
  // Flatten the nested array and strip leading @ from each item.
  if (Array.isArray(node.positional) && node.positional.length > 0) {
    const flat = [];
    for (const k of node.positional) {
      if (Array.isArray(k)) flat.push(...k);
      else flat.push(k);
    }
    return flat.map(k => (typeof k === 'string' && k.startsWith('@')) ? k.slice(1) : k).filter(Boolean);
  }
  // Path 3: pipe-form content string.
  if (typeof node.content === 'string') {
    return node.content.split(',').map(k => k.trim()).filter(Boolean);
  }
  // Path 4: recursively-parsed content array (defensive; cite not in `LANGUAGES`).
  if (Array.isArray(node.content) && node.content.length > 0) {
    const text = extractPlainText(node.content, { trim: false });
    return text.split(',').map(k => k.trim()).filter(Boolean);
  }
  return [];
}

// ─── Internal node factories ──────────────────────────────────────────────────

function makeCiteMarker(keys, html, styleForm = null) {
  return makeInternalMarker('__cite-marker', {
    kwargs: { keys: keys.join(','), html, ...(styleForm ? { style: styleForm } : {}) },
  });
}

// #418: the per-citation FORM set — the rendering modes of the ONE document-wide
// citation style (never a per-cite CSL-style switch; Ariel 2026-07-13). Names per
// the LaTeX axis and APA/Zotero terminology: parenthetical = \citep (default),
// narrative = \citet (APA "narrative citation"), suppress-author = Zotero's
// Suppress Author / Pandoc [-@k]. year-only/author-only bare forms are parked.
const CITE_FORMS = new Set(['parenthetical', 'narrative', 'suppress-author']);

function makeCiteError(keys) {
  return makeInternalMarker('__cite-error', {
    kwargs: { keys: keys.join(',') },
  });
}

// ─── Plugin ───────────────────────────────────────────────────────────────────

/** Whether the run's citation style is a note style (#1079): its category says `citation-format="note"`. */
const isNoteStyle = (citations) => Boolean(citations) && citationFormOf(citations.style) === 'note';

/**
 * A `<cite>`'s items, as the citation item grammar reads its interior (cite.md, #409), and the words it could not read.
 * A node without its verbatim interior (a tree made by code) gives its keys. The one reading of a citation's items, for
 * its form (step 5.9) and for its citation (step 10).
 * @param {object} node - a `<cite>`
 * `legacy` says the keys were written with no `@`, a retired form the citation step says (step 10).
 * @returns {{ items: Array<{key: string, prefix: string, locator: string, label: string, suffix: string}>, malformed: string[], legacy?: true }}
 */
function itemsOf(node) {
  const bare = (key) => ({ key, prefix: '', locator: '', label: '', suffix: '' });
  if (typeof node.rawArgs === 'string' && node.rawArgs.trim() !== '') {
    const parsed = parseCiteInterior(node.rawArgs);
    return parsed.kind === 'legacy' ? { items: parsed.keys.map(bare), malformed: [], legacy: true } : { items: parsed.items, malformed: parsed.malformed };
  }
  return { items: extractCiteKeys(node).map(bare), malformed: [] };
}

// What follows a citation and moves before its note's mark: the sentence's punctuation (Pandoc's
// notes-after-punctuation; biblatex's autopunct).
const MOVES_BEFORE_THE_MARK = /^[.,;:!?]+/;

/**
 * Step 5.9 (#1079; cite.md, "A note style"; pipeline-contract.md): in a document whose citation style is a note style,
 * each citation that stands in no note becomes a note of its own, before the notes are registered and numbered (step
 * 6+7), so that it is numbered with the author's notes, in reading order, and goes where they go. The punctuation that
 * follows it moves before the note, and the space before it goes: "twice <cite @k>." reads "twice.¹". A narrative
 * citation keeps a citation of its name in the sentence, and the note, marked right after the name, holds the citation
 * whole, the name included: Enscribe leaves out nothing on its own, and an author who wants the name out of the note
 * writes `style=suppress-author` (Ariel, reply 29-168; `data.notePart`, cite resolution words each part). A citation in the author's note stays in its words, since a note
 * holds no note; a box's citations are its own run's. In any other style the step walks nothing.
 *
 * @returns {(tree: import('mdast').Root, file: import('vfile').VFile) => void}
 */
export function enscribeCitationNotes() {
  return (tree, file) => {
    if (!isNoteStyle(file?.data?.[ENSCRIBE_CITATIONS])) return;
    walkReplace(tree.children, ['cite', 'note', 'minipage'], (node, siblings, index) =>
      (isEnscribeTag(node, 'cite') ? citationAsNote(node, siblings, index) : [node]));
  };
}

/** A citation in the text of a note style, as a note of its own (enscribeCitationNotes). */
function citationAsNote(node, siblings, index) {
  // The note the step makes is a citation's (`data.citationNote`): cite resolution words the citation in it as the note's
  // words, where a citation in the author's note stands in parentheses.
  const noteOf = (cite) => ({ ...makeTag('note', [cite]), ...(node.position ? { position: node.position } : {}), data: { citationNote: true } });
  if (citationForm(node.kwargs?.style, itemsOf(node).items.length).form === 'narrative') {
    // The name stands where its note stands, for citeproc: it names the note it is marked with (`data.note`).
    const note = noteOf({ ...node, data: { ...node.data, notePart: 'whole' } });
    return [{ ...node, data: { ...node.data, notePart: 'name', note } }, note];
  }
  const before = siblings[index - 1];
  const after = siblings[index + 1];
  // One space before it goes, as one does before any note's mark (note-placement.js, takeFreeSpace; #613).
  if (before?.type === 'text') before.value = before.value.replace(/\s$/, '');
  const moved = after?.type === 'text' ? MOVES_BEFORE_THE_MARK.exec(after.value)?.[0] ?? '' : '';
  if (moved) after.value = after.value.slice(moved.length);
  return [...(moved ? [{ type: 'text', value: moved }] : []), noteOf(node)];
}

/**
 * The form a citation is written in (#418), from its `style=` and how many items it holds: one of
 * CITE_FORMS, the default (`parenthetical`) for a style it does not name (`unknown`), and
 * `parenthetical` for a narrative group, since narrative names one work (`group`). Shared with the
 * Pandoc export (#536), which writes the form the render writes.
 *
 * @param {unknown} styleRaw - the citation's `style=`, as authored (undefined when it has none)
 * @param {number} count - how many items it holds
 * @returns {{ form: string, authored: boolean, unknown: boolean, group: boolean }}
 */
export function citationForm(styleRaw, count) {
  let form = 'parenthetical';
  let authored = false;
  let unknown = false;
  if (styleRaw != null) {
    if (CITE_FORMS.has(String(styleRaw))) { form = String(styleRaw); authored = true; }
    else unknown = true;
  }
  const group = form === 'narrative' && count > 1;
  if (group) form = 'parenthetical';
  return { form, authored, unknown, group };
}

/**
 * Unified plugin. Replaces <cite> nodes with resolved markers or error nodes.
 *
 * @returns {(tree: import('mdast').Root, file: import('vfile').VFile) => void}
 */
export function enscribeCiteResolution({ smartTypography = true } = {}) {
  // A citation's prefix and suffix are words of the sentence (#492): they get the page's typography, which is the
  // pipeline's to turn off (`smartTypography: false`).
  const prose = smartTypography === false ? (text) => text : educateProse;
  return (tree, file) => {
    const citations = file?.data?.[ENSCRIBE_CITATIONS] ?? null;
    const { cite, order } = citations ?? {};
    // The run's citations, in citing order: each one's marker, its citeproc citations and the keys the library holds.
    // A note's counts where the note is marked, since the notes move later (step 11); a box's, where the box stands.
    const record = [];
    // In a note style (#1079) each citation knows the note it stands in: its number, by which citeproc words it (first,
    // subsequent), and whether the note is the author's, where its words stand in parentheses (the bibliography step).
    // In any other style every citation's note is none (noteIndex 0), as before.
    const noteStyle = isNoteStyle(citations);
    const numberOf = new Map(noteStyle ? (file?.data?.[ENSCRIBE_NOTES_PENDING] ?? []).map(({ node, entry }) => [node, entry.number]) : []);
    const IN_THE_TEXT = { noteIndex: 0, inAuthorsNote: false };

    function processCite(node, where = IN_THE_TEXT) {
      // The name of a narrative citation in a note style (step 5.9) is a copy of the author's one citation, which its
      // note holds: it stands where its note stands, for citeproc, and says nothing the note's citation says.
      const isName = node.data?.notePart === 'name';
      const noteIndex = isName ? numberOf.get(node.data.note) ?? 0 : where.noteIndex;
      const say = isName ? () => undefined : (...said) => file?.message?.(...said);
      const shown = (errors) => (isName ? [] : errors);
      // `mode`: a citation of the name alone (citeproc's author-only mode), which takes no place in citeproc's record of
      // positions, so the note's citation is the work's first where it is (#1079).
      const cluster = (citationItems, mode = null) => ({ citationItems, properties: { noteIndex, ...(mode ? { mode } : {}) } });
      // #409: the retired custom-text form — pipe/long content on <cite> was silently
      // read as a key list before; it now flags visibly (prefix/suffix carry the intent).
      const contentText = typeof node.content === 'string' ? node.content.trim()
        : Array.isArray(node.content) && node.content.length > 0 ? extractPlainText(node.content, { trim: true })
        : '';
      if (contentText) {
        say(`cite-resolution: custom text is not a citation form (use prefix/suffix): "${contentText}"`, node);
        return shown([makeCiteError([`${contentText} — custom text is not supported; use prefix/suffix`])]);
      }

      // #409: parse the interior under the citation item grammar (cite.md). rawArgs is
      // the parser's verbatim capture of the args region; a node without one (synthesized
      // trees) falls back to the legacy key channels.
      let { items, malformed, legacy } = itemsOf(node);
      // Keys with no `@` are a retired form (Ariel, 1 January 2027, "X5: Yes. Requires @."): read as the keys, and said
      // once for the tag, as it is to be written (packages/ehtml/SPEC.md, "A spelling that is retired").
      const retiredKeys = legacy ? retiredForm('cite', '<cite key>') : null;
      if (retiredKeys && items.length) {
        const now = `<cite ${items.map((item) => `@${item.key}`).join('; ')}>`;
        say(retiredWords(`<cite ${node.rawArgs.trim()}>`, null, now, retiredKeys.until), node, RETIRED_RULE);
      }

      // The kwarg long form (page=/chapter=/…, prefix=, suffix=) merges onto a
      // single-item cite; conflicts and multi-item ambiguity flag, never guess.
      const merged = mergeKwargLocators(items, node.kwargs);
      // A locator given as a setting is a retired form (Ariel, 1 January 2027, "X7: Yes to the first only."): merged as
      // before, and said, with the words to write (the field's pattern, with this citation's key and value).
      if (merged.conflicts.length === 0 && merged.items.length === 1) {
        for (const [name, value] of Object.entries(node.kwargs ?? {})) {
          const retired = retiredForm('cite', `${name}=`);
          if (!retired) continue;
          const now = retired.now.replace('key', merged.items[0].key).replace('N', String(value));
          say(retiredWords(`${name}=${value}`, 'cite', now, retired.until), node, RETIRED_RULE);
        }
      }
      items = merged.items;
      for (const conflict of merged.conflicts) {
        say(`cite-resolution: ${conflict}`, node);
        malformed.push(conflict);
      }
      for (const bad of malformed) {
        say(`cite-resolution: malformed citation item (see cite.md's item grammar): "${bad}"`, node);
      }

      const keys = items.map((it) => it.key);

      // #418: resolve the per-citation form. Unknown values are the #401 warned-default
      // (name the kwarg, the value, the accepted set; render parenthetical). narrative is
      // single-work by nature — a multi-key group warns and falls back (split the group
      // to mix forms; one form per <cite>).
      const styleRaw = node.kwargs?.style;
      const { form, authored: formAuthored, unknown, group } = citationForm(styleRaw, items.length);
      if (unknown) {
        say(
          `cite-resolution: style="${styleRaw}" is not a recognized citation form — expected ${[...CITE_FORMS].join(', ')}; the default applies`,
          node, 'cite:invalid-style');
      }
      if (group) {
        say(
          `cite-resolution: style=narrative is a single-work form — a ${items.length}-key group renders parenthetical (split the group to mix forms)`,
          node, 'cite:narrative-group');
      }

      if (keys.length === 0 && malformed.length === 0) {
        say('cite-resolution: <cite> has no keys', node);
        return shown([makeCiteError(['(empty)'])]);
      }
      if (keys.length === 0) {
        // Only malformed items: every one renders its visible marker.
        return shown(malformed.map((bad) => makeCiteError([bad])));
      }

      // #395 D1 (always-renders): no library in scope is not a no-op. The
      // authored keys render the same visible ??cite: …?? marker a missing key
      // gets — one marker system for both failure shapes, never an empty <cite>.
      if (!citations) {
        say(`cite-resolution: no <library> in scope for "${keys.join(', ')}"`, node);
        return shown([makeCiteError(keys)]);
      }

      // Partition into found and missing (by each item's key).
      const foundItems = [];
      const missingKeys = [];
      for (const item of items) {
        const entry = cite.data.find(e => e.id === item.key);
        if (entry) foundItems.push(item);
        else missingKeys.push(item.key);
      }
      const foundKeys = foundItems.map((it) => it.key);

      // Warn about missing keys. #539: when the library did not load completely, the key
      // may be in what was lost — point the author to the library-load warnings (they name
      // the source and the line), not to the key.
      const lossNote = citations.incomplete ? ' (the library did not load completely — see the library-load warnings)' : '';
      for (const key of missingKeys) {
        say(`cite-resolution: key not found in library: "${key}"${lossNote}`, node);
      }

      // Build replacement nodes.
      const replacements = [];

      if (foundKeys.length > 0) {
        // #409: an item with locator/prefix/suffix flows through citation-js as a full
        // citeproc citation item — the CSL style renders labels, punctuation, and order
        // (Phase 0: 0.7.22 supports this natively); a bare key is an item with its id alone. The suffix is passed
        // as the reader returned it, with the page's typography (prose): it carries its own comma or leading space (#492).
        // The prefix and the suffix are words of the sentence: they get the page's typography, which the typography
        // step cannot give them inside the citation's HTML (#492).
        const prefixOf = (it) => {
          if (!it.prefix) return {};
          const prefix = prose(it.prefix);
          return { prefix: prefix.endsWith(' ') ? prefix : prefix + ' ' };
        };
        const itemProps = (it, extra = {}) => ({
          id: it.key,
          ...(it.locator ? { locator: it.locator, label: it.label || 'page' } : {}),
          ...prefixOf(it),
          ...(it.suffix ? { suffix: prose(it.suffix) } : {}),
          ...extra,
        });
        // The citation's citeproc citations. The narrative form is two (#418), joined with one space once formatted:
        // its author part (author-only, carrying the prefix: "see Doe") and its year part (suppress-author, carrying
        // the locator and suffix: "(1999, p. 42)"); the CSL style owns each part's punctuation. Any other form is one.
        // The bibliography step formats them, with the others of the list that holds them (#763). A style that prints
        // no names, a numbered one, has the author part formatted there by the default style (#863).
        const suppress = form === 'suppress-author';
        const first = foundItems[0];
        const authorPart = (mode) => cluster([{ id: first.key, ...(mode ? {} : { 'author-only': true }), ...prefixOf(first) }], mode);
        const yearPart = () => cluster([itemProps({ ...first, prefix: '' }, { 'suppress-author': true })]);
        const whole = () => cluster(foundItems.map((it) => itemProps(it, suppress ? { 'suppress-author': true } : {})));
        // In a note style (cite.md, "A note style"): a narrative citation in the text is two citations (step 5.9), its
        // name in the sentence and the citation whole in its note, the name included (its prefix stays with the name);
        // one in the author's note is written whole, in the note's sentence, as Pandoc writes it.
        const part = node.data?.notePart;
        const inTheNotesWords = where.inAuthorsNote && form === 'narrative';
        const clusters = part === 'name' ? [authorPart('author-only')]
          : part === 'whole' ? [cluster([itemProps({ ...first, prefix: '' })])]
          : inTheNotesWords ? [whole()]
          : form === 'narrative' ? [authorPart(), yearPart()]
          : [whole()];
        const marker = makeCiteMarker(foundKeys, '', formAuthored ? form : null);
        // A citation in the author's note (a note style): its words stand in the note, without their full stop, in
        // parentheses or, a narrative one, in the note's sentence (the bibliography step writes them so).
        const entry = { marker, clusters, keys: foundKeys, ...(where.inAuthorsNote ? { inNote: inTheNotesWords ? 'in the sentence' : 'in parentheses' } : {}) };
        // citeproc reads the citations in the record's order. The name of a narrative citation (a note style) goes after
        // the citation its note holds: citeproc gives that one the work's place (first, or later), and then shows a name
        // alone that follows the same work in full (its author-only mode). Recorded when its note is.
        if (isName) namesOf.set(node.data.note, entry);
        else record.push(entry);
        replacements.push(marker);
      }

      if (missingKeys.length > 0) {
        replacements.push(...shown([makeCiteError(missingKeys)]));
      }
      for (const bad of malformed) {
        replacements.push(...shown([makeCiteError([bad])]));
      }

      // If all keys were missing, replacements = [__cite-error]. Good.
      // If some found, some missing: [__cite-marker, __cite-error]. Visible split.
      return replacements;
    }

    // A box met in the walk: its own run recorded its citations before its notes moved, and the walk takes that
    // record where the box stands; it does not descend the box, whose citations are markers already (#763).
    let lastNote = 0;   // the number of the last note met, in reading order (a note style)
    const namesOf = new Map();   // a narrative citation's note → its name's record, recorded after the note's citation
    const takeBox = (box) => {
      // A box numbers its own notes, so in a note style its citations stand, for citeproc, where the box stands: at the
      // last note before it. With the box's own numbers the sequence would go down, and citeproc would forget every
      // work cited before the box (#1079).
      const own = box.minipageCitations ?? [];
      const atTheBox = (r) => ({ ...r, clusters: r.clusters.map((c) => ({ ...c, properties: { ...c.properties, noteIndex: lastNote } })) });
      record.push(...(noteStyle ? own.map(atTheBox) : own));
      return [box];
    };
    // In a note style a note's citations are walked with the note they stand in, in reading order; in any other style a
    // note is walked through as before, so no walk is added there.
    const visit = (where) => (node) => {
      if (isEnscribeTag(node, 'minipage')) return takeBox(node);
      if (!isEnscribeTag(node, 'note')) return processCite(node, where);
      const number = numberOf.get(node) ?? 0;
      lastNote = Math.max(lastNote, number);
      const inside = { noteIndex: number, inAuthorsNote: !node.data?.citationNote };
      walkReplace(node.content ?? [], ['cite', 'minipage', 'note'], visit(inside));
      if (namesOf.has(node)) record.push(namesOf.get(node));
      return [node];
    };
    walkReplace(tree.children, noteStyle ? ['cite', 'minipage', 'note'] : ['cite', 'minipage'], visit(IN_THE_TEXT));
    if (file?.data) file.data[ENSCRIBE_CITING] = record;
    // The document's first-cited order, from the record. A box's run writes none: its citations join the order where
    // the box stands, when the document takes its record.
    if (order && !file?.data?.[ENSCRIBE_MINIPAGE_SUBRUN]) {
      for (const { keys } of record) for (const key of keys) if (!order.includes(key)) order.push(key);
    }
  };
}
