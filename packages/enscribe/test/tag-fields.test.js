// The vocabulary's tag fields (carries, body, reader, from, shown, series; packages/ehtml/SPEC.md, "What a tag carries,
// what its body is, where its body comes from") against every list of tag names the code types by hand that a field
// could replace (design-traits-1.md, step 1; reply 39-138). No code reads the fields yet. Each difference between a
// list and the fields is named below (DIFFERENCES), with what an author sees; the test fails on a difference not
// named there, and on a named one that is gone, so each later step that makes a list read the fields takes its lines
// out of DIFFERENCES.

import assert from 'node:assert/strict';
import { VOCABULARY, TRAITS } from '@enscribejs/ehtml';
import { FRAMEABLE_ELEMENTS } from '../src/core/frameable-elements.js';
import { KIND_META } from '../src/interpreter/lib/frameable.js';
import { NUMBERED_TAGNAMES, CONFIG_KEY } from '../src/interpreter/plugins/numbering.js';
import { THEOREM_PREFIXES } from '../src/interpreter/handlers/theorem.js';
import { DEFAULT_PREFIXES } from '../src/core/xref-prefixes.js';
import { HOST_NAMES, FORMAT_WORD_HOSTS, tagSpellings } from '../src/interpreter/plugins/normalize-to-canonical.js';
import { ENGINE_HANDLERS } from '../src/interpreter/handlers/diagram.js';
import { XREF_KIND } from '../src/shell/editor-codemirror.js';

// Every difference the lists hold against the fields, in the words the test makes. Each is a finding of
// slice-report-tag-fields-checked-1.md.
const DIFFERENCES = [
  // Second spellings the gate renames before any of these lists is read (`<csv>` is `<table csv>`, `<mermaid>` is
  // `<diagram mermaid>`, `<figure>` is `<fig>`): entries no tag reaches. An author sees nothing of them. KIND_META's
  // `mermaid` and `abc` are the exception: the diagram's handler looks its label up by the engine's word, which is why
  // KIND_META has no `diagram`.
  'FRAMEABLE_ELEMENTS holds csv, a second spelling of table',
  'FRAMEABLE_ELEMENTS holds tsv, a second spelling of table',
  'FRAMEABLE_ELEMENTS holds mermaid, a second spelling of diagram',
  'FRAMEABLE_ELEMENTS holds abc, a second spelling of diagram',
  'KIND_META holds csv, a second spelling of table',
  'KIND_META holds tsv, a second spelling of table',
  'KIND_META holds mermaid, a second spelling of diagram',
  'KIND_META holds abc, a second spelling of diagram',
  'KIND_META lacks diagram, which carries a title and a caption',
  'NUMBERED_TAGNAMES holds figure, a second spelling of fig',
  'NUMBERED_TAGNAMES holds mermaid, a second spelling of diagram',
  'NUMBERED_TAGNAMES holds abc, a second spelling of diagram',
  'NUMBERED_TAGNAMES holds csv, a second spelling of table',
  'NUMBERED_TAGNAMES holds tsv, a second spelling of table',
  // A note is counted by the notes' own step (plugins/notes.js), always, and not by the numbering's list. An author
  // sees nothing of it.
  'NUMBERED_TAGNAMES lacks note, which the series note counts on note',
  // A book part's reference word follows its type (chapter, appendix, part); the vocabulary gives a book part no series,
  // since which series is its type's. An author sees "chapter 1" and "appendix A", as today.
  'DEFAULT_PREFIXES names the prefix chapter (chapter), which no series has',
  'DEFAULT_PREFIXES names the prefix app (appendix), which no series has',
  'DEFAULT_PREFIXES names the prefix part (part), which no series has',
  // The editor's completions of a reference (shell/editor-codemirror.js) name five prefixes no series has and lack five
  // a series has. An author typing `<xref @` in the editor is offered `tbl:` and `lst:` labels as tables and listings,
  // which the page does not read so, and is offered no kind for a `prop:`, `ex:`, `prf:`, `box:` or `code:` label.
  'XREF_KIND names the prefix eq (equation), which no series has',
  'XREF_KIND names the prefix tbl (table), which no series has',
  'XREF_KIND names the prefix lst (listing), which no series has',
  'XREF_KIND names the prefix term (term), which no series has',
  'XREF_KIND names the prefix music (music), which no series has',
  'XREF_KIND lacks the prefix prop (proposition)',
  'XREF_KIND lacks the prefix ex (example)',
  'XREF_KIND lacks the prefix prf (proof)',
  'XREF_KIND lacks the prefix box (box)',
  'XREF_KIND lacks the prefix code (listing)',
  // HOST_NAMES is not the embedded tags: it is names reserved against a shorthand, all of them vocabulary keys already,
  // so it adds nothing to the reserved names (design-traits-1.md, §2). An author sees nothing of it.
  'HOST_NAMES holds data, which has no embedded body',
  'HOST_NAMES lacks code-block, which has an embedded body',
  'HOST_NAMES lacks dataset, which has an embedded body',
  'HOST_NAMES lacks inline-code, which has an embedded body',
  'HOST_NAMES lacks inline-math, which has an embedded body',
  'HOST_NAMES lacks minipage, which has an embedded body',
  'HOST_NAMES lacks svg, which has an embedded body',
  // FORMAT_WORD_HOSTS is the tags whose first word the gate checks against the words they take. A display's first word
  // is a LaTeX environment (`align`), which traits.md does not count as a format. A picture's format words and a
  // dataset's are read in the data block, not checked here: an author who writes `<dataset xls>` is not told by this
  // check.
  'FORMAT_WORD_HOSTS holds display-math, which is read by no reader with format words',
  'FORMAT_WORD_HOSTS lacks dataset, which is read by a reader with format words',
  'FORMAT_WORD_HOSTS lacks fig, which is read by a reader with format words',
];

/** The entries of the vocabulary, by key (not its aliases). */
const ENTRIES = new Map(Object.entries(VOCABULARY).filter(([key, spec]) => spec._sourceFile === `${key}.md`));
/** The entry a name stands for: an entry's own key, or a second spelling the gate reads as it. */
const SPELLINGS = new Map(tagSpellings().map(({ written, tagname }) => [written, tagname]));
const entryOf = (name) => (ENTRIES.has(name) ? name : SPELLINGS.get(name) ?? null);
const seriesOf = (key) => TRAITS.series[ENTRIES.get(key)?.series] ?? null;
const keysWhere = (test) => [...ENTRIES].filter(([, spec]) => test(spec)).map(([key]) => key);

/** The differences between a list of names and the entries the fields give for it. */
function membership(listName, list, wanted, what) {
  const names = [...list];   // a Set, a Map's keys or an array: read once, as an array
  const found = [];
  for (const name of names) {
    const entry = entryOf(name);
    if (entry !== name) found.push(`${listName} holds ${name}, ${entry ? `a second spelling of ${entry}` : 'no entry of the vocabulary'}`);
    else if (!wanted.includes(name)) found.push(`${listName} holds ${name}, which ${what.not}`);
  }
  for (const key of wanted) if (!names.includes(key)) found.push(`${listName} lacks ${key}, which ${what.is}`);
  return found;
}

export async function run() {
  const found = [];
  const exhibits = keysWhere((spec) => spec.carries.includes('title') && spec.carries.includes('caption'));
  const exhibitWhat = { is: 'carries a title and a caption', not: 'does not carry a title and a caption' };

  // The exhibit tags: FRAMEABLE_ELEMENTS, and KIND_META with each one's label word.
  found.push(...membership('FRAMEABLE_ELEMENTS', FRAMEABLE_ELEMENTS, exhibits, exhibitWhat));
  found.push(...membership('KIND_META', KIND_META.keys(), exhibits, exhibitWhat));
  for (const [name, { prefix }] of KIND_META) {
    const series = seriesOf(entryOf(name));
    if (series && series.label !== prefix) found.push(`KIND_META gives ${name} the label word ${prefix}, its series ${series.label}`);
  }

  // The counters: NUMBERED_TAGNAMES, tag → counter; CONFIG_KEY, counter → setting.
  const counted = [...ENTRIES.keys()].filter((key) => seriesOf(key)?.counter);
  for (const [name, counter] of NUMBERED_TAGNAMES) {
    const entry = entryOf(name);
    if (entry !== name) { found.push(`NUMBERED_TAGNAMES holds ${name}, ${entry ? `a second spelling of ${entry}` : 'no entry of the vocabulary'}`); continue; }
    const series = seriesOf(name);
    if (!series) found.push(`NUMBERED_TAGNAMES counts ${name} (${counter}), which is in no series`);
    else if (series.counter !== counter) found.push(`NUMBERED_TAGNAMES counts ${name} on ${counter}, its series on ${series.counter}`);
  }
  for (const key of counted) if (!NUMBERED_TAGNAMES.has(key)) found.push(`NUMBERED_TAGNAMES lacks ${key}, which the series ${ENTRIES.get(key).series} counts on ${seriesOf(key).counter}`);
  const settingOfCounter = new Map();
  for (const { counter, setting } of Object.values(TRAITS.series)) if (counter && setting) settingOfCounter.set(counter, setting);
  for (const [counter, setting] of Object.entries(CONFIG_KEY)) {
    if (settingOfCounter.get(counter) !== setting) found.push(`CONFIG_KEY numbers the counter ${counter} by ${setting}, the series by ${settingOfCounter.get(counter) ?? 'no setting'}`);
  }
  for (const [counter, setting] of settingOfCounter) if (!(counter in CONFIG_KEY)) found.push(`CONFIG_KEY lacks the counter ${counter}, which the series number by ${setting}`);

  // The label words of the statements, and the reference words.
  for (const [name, word] of THEOREM_PREFIXES) {
    if (seriesOf(name)?.label !== word) found.push(`THEOREM_PREFIXES gives ${name} the word ${word}, its series ${seriesOf(name)?.label}`);
  }
  const referenceOfPrefix = new Map(Object.values(TRAITS.series).map(({ prefix, reference }) => [prefix, reference]));
  for (const [prefix, word] of Object.entries(DEFAULT_PREFIXES)) {
    if (!referenceOfPrefix.has(prefix)) found.push(`DEFAULT_PREFIXES names the prefix ${prefix} (${word}), which no series has`);
    else if (referenceOfPrefix.get(prefix) !== word) found.push(`DEFAULT_PREFIXES gives ${prefix} the word ${word}, its series ${referenceOfPrefix.get(prefix)}`);
  }
  for (const [prefix, word] of referenceOfPrefix) if (!(prefix in DEFAULT_PREFIXES)) found.push(`DEFAULT_PREFIXES lacks the prefix ${prefix} (${word})`);
  for (const [prefix, word] of Object.entries(XREF_KIND)) {
    if (!referenceOfPrefix.has(prefix)) found.push(`XREF_KIND names the prefix ${prefix} (${word}), which no series has`);
    else if (referenceOfPrefix.get(prefix) !== word) found.push(`XREF_KIND gives ${prefix} the word ${word}, its series ${referenceOfPrefix.get(prefix)}`);
  }
  for (const [prefix, word] of referenceOfPrefix) if (!(prefix in XREF_KIND)) found.push(`XREF_KIND lacks the prefix ${prefix} (${word})`);

  // The embedded bodies: the hosts, the tags that take a format word, the diagram engines.
  const embedded = keysWhere((spec) => spec.body === 'embedded');
  found.push(...membership('HOST_NAMES', HOST_NAMES, embedded, { is: 'has an embedded body', not: 'has no embedded body' }));
  const formatted = keysWhere((spec) => TRAITS.readers[spec.reader]?.formats);
  found.push(...membership('FORMAT_WORD_HOSTS', FORMAT_WORD_HOSTS, formatted, { is: "is read by a reader with format words", not: "is read by no reader with format words" }));
  const engines = [...TRAITS.readers.diagram.formats];
  for (const name of Object.keys(ENGINE_HANDLERS)) if (!engines.includes(name)) found.push(`ENGINE_HANDLERS holds ${name}, which the diagram reader does not name`);
  for (const name of engines) if (!(name in ENGINE_HANDLERS)) found.push(`ENGINE_HANDLERS lacks ${name}, which the diagram reader names`);

  if (process.env.TAG_FIELDS_PRINT === '1') for (const line of found) console.log(`  ${line}`);
  const sorted = (list) => [...list].sort();
  assert.deepEqual(sorted(found), sorted(DIFFERENCES),
    'every difference between a list typed by hand and the vocabulary\'s fields is named in DIFFERENCES, and every one named there still holds');
  console.log(`PASS: tag-fields — ${found.length} differences between the lists typed by hand and the vocabulary's fields, each named`);
}

if (import.meta.url === `file://${process.argv[1]}`) run();
