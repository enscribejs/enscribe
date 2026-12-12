// Pandoc bridge for `enscribe import` (LaTeX / Quarto / DOCX / …).
//
// Enscribe shells out to pandoc to read the input into pandoc's JSON AST, through the
// one call below (`runPandoc`: in the input's folder, under a time and a memory limit,
// #538), then `convertPandoc` maps that AST to an
// Enscribe mdast tree — the same shape the `jats-import` module produces, ready
// for the interpreter pipeline (→ HTML) or the canonical serializer (→ .emd).
//
// The converter targets the pandoc-types schema of pandoc 2.10+ (the
// TableHead/TableBody table model; the `Figure` block of pandoc 3.0+ is also
// handled). It runs WITHOUT --citeproc so `Cite` nodes keep their keys, which we
// map to `<cite @key>` and back with the document's .bib file as `<library>`.
//
// Deliberately lossy where pandoc is: vanilla pandoc does not preserve LaTeX
// \label/\ref cross-references structurally, so those arrive as plain links or
// text (a documented limitation), not Enscribe `<ref>`s.

import { spawnSync } from 'node:child_process';
import { readFileSync, existsSync, readdirSync, realpathSync } from 'node:fs';
import { dirname, join, extname, basename, resolve, isAbsolute, relative } from 'node:path';
import { makeTag, makeOpaqueTag } from '@enscribejs/enscribe/core/tag';
import { VOCABULARY } from '@enscribejs/ehtml';
import { INTERCHANGE } from '@enscribejs/ehtml/interchange';
import { SECTION_TAGNAMES } from '@enscribejs/enscribe/interpreter/lib/section-kinds';
import { escapeHtml } from '@enscribejs/enscribe/core/escape-html'; // #263: shared 3-entity element-text escaper

// ─── pandoc invocation ──────────────────────────────────────────────────────

// Input extension → pandoc `--from` format. Override with the `from` option.
const EXT_TO_FORMAT = {
  '.tex': 'latex', '.latex': 'latex',
  '.qmd': 'markdown', '.md': 'markdown', '.markdown': 'markdown',
  '.docx': 'docx', '.odt': 'odt', '.epub': 'epub',
  '.rst': 'rst', '.adoc': 'asciidoc', '.asciidoc': 'asciidoc',
  '.org': 'org', '.textile': 'textile', '.html': 'html', '.htm': 'html',
  '.ipynb': 'ipynb', '.typ': 'typst', '.rtf': 'rtf',
};

/**
 * The limits every run of Pandoc is under, unless the caller gives others (`enscribe import
 * --pandoc-time <seconds> --pandoc-memory <size>`). The memory is Pandoc's heap, in the form
 * Pandoc's runtime reads (`+RTS -M2g`); its process holds about 1.4 times that when it stops.
 */
export const PANDOC_LIMITS = Object.freeze({ seconds: 120, memory: '2g' });

/**
 * How many different messages of Pandoc's are listed when its run did not finish (#538). A run that
 * finished imported a document, and its warnings are the account of what did not translate: all are
 * listed. A run that did not finish imported nothing; the author needs the one line that says why, and
 * enough of what Pandoc said before it to find the cause: the first this many, then how many more.
 */
export const UNFINISHED_MESSAGES_LISTED = 20;

/**
 * What each limit may be: a whole number of seconds above zero, and a size as Pandoc's runtime reads
 * it (a whole number and k, m or g). The one place below refuses anything else, and the CLI reads its
 * flags with the same forms.
 */
export const LIMIT_FORMS = Object.freeze({ seconds: /^[1-9]\d*$/, memory: /^[1-9]\d*[kKmMgG]$/ });

/** Pandoc's tree of a long document is large; Node's own default for captured output is 1 MB. */
const MAX_OUTPUT = 256 * 1024 * 1024;

/** The status GHC's runtime exits with when Pandoc's heap reaches its limit (`+RTS -M`). */
const EXIT_HEAP_EXHAUSTED = 251;

/**
 * THE one place in the repository that starts Pandoc (#538; interchange.md, "The call to Pandoc").
 * Every run is bounded twice:
 *   - memory: the limit goes to Pandoc's own runtime on its command line. Never through GHCRTS: a
 *     Pandoc built without runtime options ignores GHCRTS with a warning and reads on with no limit,
 *     but refuses `+RTS -M` and stops, so on the command line the call fails closed;
 *   - time: Node ends Pandoc with SIGKILL at the limit, and returns only once it has exited.
 * stdin is closed, so Pandoc never waits on a terminal. stdout and stderr are captured: nothing
 * Pandoc says reaches the terminal except through the caller.
 */
function startPandoc(args, { cwd, limits }) {
  // A limit that is not one of its forms could leave Pandoc unbounded (Node reads a timeout of 0 as
  // none), so it is refused here, before Pandoc starts.
  if (!LIMIT_FORMS.seconds.test(String(limits?.seconds)) || !LIMIT_FORMS.memory.test(String(limits?.memory))) {
    throw new TypeError(`Pandoc's limits must be whole seconds above zero and a size such as 2g (got ${JSON.stringify(limits)})`);
  }
  return spawnSync('pandoc', ['+RTS', `-M${limits.memory}`, '-RTS', ...args], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: limits.seconds * 1000,
    killSignal: 'SIGKILL',
    maxBuffer: MAX_OUTPUT,
  });
}

/** How a run that did not succeed ended (`{ ending, limit? }`), or null when it succeeded. */
function endingOf(run) {
  if (run.error?.code === 'ETIMEDOUT') return { ending: 'limit', limit: 'time' };
  if (run.status === EXIT_HEAP_EXHAUSTED) return { ending: 'limit', limit: 'memory' };
  if (run.error || run.status !== 0) return { ending: 'stopped' };
  return null;
}

// Pandoc prints each of its messages as one stderr line, `[WARNING] <text>` (the level in brackets).
const MESSAGE_LINE = /^\[([A-Z]+)\] (.*)$/;

// When Pandoc's heap reaches its limit, GHC's runtime writes its own lines, which begin with the
// program's name: `pandoc`, as the one place starts it.
const HEAP_EXHAUSTED = 'pandoc: Heap exhausted;';

/**
 * Pandoc's stderr, read: its messages, and (when the run failed) its error on one line. Pandoc prints
 * its error last, with no level in brackets: it starts at the first line that is neither a message nor
 * indented, and the rest of stderr is the error. Until then, an indented line continues the message
 * above it (Pandoc indents a warning's later lines), on a failed run as on one that finished; on a run
 * that finished, any line with no level continues the message above it. Under a parser error Pandoc
 * copies the source line (which may be blank) and points at the column with a caret; its first line
 * already names the line and column, so those two are left out.
 *
 * A message is `{ level, text, count }`: the same message said again is one message with a count, in
 * the order of its first appearance, because a looping input can repeat one warning without end.
 * Pandoc ends every line it writes, so a last line with no line ending was cut by a kill, and is dropped,
 * whatever the ending. On a memory ending the runtime's own text can land on the line Pandoc was cut in
 * the middle of: what stands before it on that line is the cut line, and is dropped.
 * On a run that finished, every different message is listed; on one that did not, the first
 * UNFINISHED_MESSAGES_LISTED, then one message saying how many more (an include whose file name grows
 * each turn makes Pandoc warn with a new text every time).
 */
function readStderr(stderr, end) {
  let text = String(stderr ?? '');
  if (end?.limit === 'memory') {
    const at = text.lastIndexOf(HEAP_EXHAUSTED);
    if (at > 0) text = text.slice(0, text.lastIndexOf('\n', at - 1) + 1) + text.slice(at);
  }
  const lines = text.split(/\r?\n/);
  if (!text.endsWith('\n')) lines.pop();
  const messages = [];
  const seen = new Map();
  let said = null; // the message being read: its continuation lines may follow
  const keep = () => {
    if (!said) return;
    const key = `${said.level} ${said.text}`;
    const known = seen.get(key);
    if (known) known.count += 1;
    else { said.count = 1; seen.set(key, said); messages.push(said); }
    said = null;
  };
  const error = [];
  for (const line of lines) {
    if (error.length > 0) { error.push(line.trim()); continue; } // Pandoc's error has started: the rest is it
    const m = MESSAGE_LINE.exec(line);
    if (m) { keep(); said = { level: m[1], text: m[2] }; }
    else if (line.trim() === '') continue;
    else if (said && (!end || /^\s/.test(line))) said.text += ` ${line.trim()}`;
    else if (end) error.push(line.trim());
    else said = { level: 'WARNING', text: line.trim() };
  }
  keep();
  const unlisted = end ? messages.length - UNFINISHED_MESSAGES_LISTED : 0;
  if (unlisted > 0) {
    messages.length = UNFINISHED_MESSAGES_LISTED;
    messages.push({ level: 'WARNING', text: `${unlisted.toLocaleString('en-US')} more different warning${unlisted === 1 ? '' : 's'}, not listed`, count: 1 });
  }
  while (error.length > 0 && error[error.length - 1] === '') error.pop();
  if (error.length >= 2 && error[error.length - 1] === '^') error.splice(-2);
  return { messages, error: error.filter((line) => line !== '').join(' ').replace(/\.$/, '') };
}

/** Why a failed run stopped, in Pandoc's words when it gave any. */
function reasonOf(run, error) {
  return error || run.error?.code || (run.signal ? `it was ended by ${run.signal}` : `exit status ${run.status}`);
}

/**
 * Pandoc stopped, or did not finish. `ending` is 'stopped' or 'limit'; `limit` is 'time' or
 * 'memory'. The message is the one line `enscribe import` prints (interchange.md states it).
 */
export class PandocError extends Error {
  constructor(message, { ending, limit }) {
    super(message);
    this.name = 'PandocError';
    this.ending = ending;
    if (limit) this.limit = limit;
  }
}

const LIMIT_ADVICE = 'Pandoc reads some inputs without end; in LaTeX, a macro that names itself after \\@ifnextchar is one. Simplify such a definition, or raise the limit.';

/** The one line for a read that did not succeed. */
function readFailure(input, end, reason, limits) {
  if (end.limit === 'memory') return `Pandoc did not finish reading ${input}: it reached its memory limit (--pandoc-memory ${limits.memory}) and was stopped. ${LIMIT_ADVICE}`;
  if (end.limit === 'time') return `Pandoc did not finish reading ${input}: it ran for its time limit (--pandoc-time ${limits.seconds}) and was stopped. ${LIMIT_ADVICE}`;
  return `Pandoc could not read ${input}: ${reason}. Change the source there, or try a newer Pandoc.`;
}

/** A message of Pandoc's as an author reads it: its text once, and how many times when more than once. */
export function pandocSaid({ text, count }) {
  return count > 1 ? `${text} (${count.toLocaleString('en-US')} times)` : text;
}

// A caller with no sink for Pandoc's messages (make-pandoc-trees.mjs) still sees them.
const messagesToConsole = (message) => console.warn(`[pandoc-import] Pandoc ${message.level.toLowerCase()}: ${pandocSaid(message)}`);

/**
 * The version of the Pandoc on PATH (`3.6.3`), or null when there is none. Read through the one
 * place, under the same limits, so a check on the version has nothing else to call.
 */
export function pandocVersion(limits = PANDOC_LIMITS) {
  const run = startPandoc(['--version'], { limits });
  if (run.error?.code === 'ENOENT') return null;
  const end = endingOf(run);
  if (end) throw new PandocError(`Pandoc did not report its version: ${reasonOf(run, readStderr(run.stderr, end).error)}`, end);
  return run.stdout.split('\n')[0].split(' ')[1];
}

/** True when Pandoc is on PATH. */
export function hasPandoc() {
  return pandocVersion() !== null;
}

export class PandocMissingError extends Error {
  constructor() {
    super(
      'pandoc is required for LaTeX / Quarto / DOCX import. ' +
        'Install it from https://pandoc.org/installing.html',
    );
    this.name = 'PandocMissingError';
    this.pandocMissing = true;
  }
}

/** Resolve the pandoc `--from` format for an input path (or honor an override). */
export function detectFormat(inputPath, override) {
  if (override) return override;
  const ext = extname(inputPath).toLowerCase();
  const fmt = EXT_TO_FORMAT[ext];
  if (!fmt) {
    throw new Error(
      `cannot detect the input format from extension '${ext || '(none)'}'. ` +
        'Pass --from <format> (e.g. latex, markdown, docx, rst).',
    );
  }
  return fmt;
}

// Pandoc's rule for a custom reader: a reader whose name, before any `+ext` / `-ext` modifiers, ends
// in `.lua` is the path of a Lua script, looked for from Pandoc's working folder, then in the
// `custom/` folder of Pandoc's data folder.
const CUSTOM_READER = /^(.+\.lua)((?:[+-][A-Za-z0-9_]+)*)$/;

/**
 * The reader as the caller meant it, for Pandoc running in `folder` (the input's). A custom reader's
 * relative path that is found from the caller's folder is given to Pandoc relative to `folder`,
 * computed between real folders so that a symlinked folder still resolves; the reader keeps the file
 * name it was given, so a link named `x.lua` stays a reader by Pandoc's rule. One not found from the
 * caller's folder is passed as given, so that Pandoc's own lookup still applies (from its working
 * folder, the input's, then in its data folder).
 */
function readerFromCaller(fromFormat, folder) {
  const m = CUSTOM_READER.exec(fromFormat);
  if (!m || isAbsolute(m[1]) || !existsSync(m[1])) return fromFormat;
  return relative(realpathSync(folder), join(realpathSync(dirname(resolve(m[1]))), basename(m[1]))) + m[2];
}

/**
 * Read `inputPath` with Pandoc's reader `fromFormat`, and return Pandoc's tree (its JSON AST).
 *
 * Pandoc runs in the input's folder, as LaTeX does, so `\input`, `\include` and a local `.sty`
 * resolve as the author's LaTeX resolves them; the file is named after `--`, so a name that starts
 * with `-` is never read as an option. A path the caller gives keeps the caller's meaning: the input's,
 * and a custom reader's (readerFromCaller). Pandoc's words name files by the paths Pandoc opened. Each
 * message Pandoc gives goes to `onMessage({ level, text, count })` (`pandocSaid` words it), however the
 * run ends.
 *
 * Throws PandocMissingError when there is no Pandoc (known from this run's own failure to start), and
 * PandocError when Pandoc stopped (`ending: 'stopped'`) or reached a limit (`ending: 'limit'`).
 */
export function runPandoc(inputPath, fromFormat, { limits = PANDOC_LIMITS, onMessage = messagesToConsole } = {}) {
  const folder = dirname(resolve(inputPath));
  const run = startPandoc(['-f', readerFromCaller(fromFormat, folder), '-t', 'json', '--', basename(inputPath)], { cwd: folder, limits });
  if (run.error?.code === 'ENOENT') throw new PandocMissingError();
  const end = endingOf(run);
  const { messages, error } = readStderr(run.stderr, end);
  for (const message of messages) onMessage(message);
  if (end) throw new PandocError(readFailure(inputPath, end, reasonOf(run, error), limits), end);
  return JSON.parse(run.stdout);
}

/**
 * Find the document's BibTeX file: the `bibliography` metadata field if present
 * (resolved against the input directory), else a single `.bib` beside the input.
 * Returns the raw .bib text, or null.
 */
export function findBibtex(inputPath, meta, onMiss = null) {
  const dir = dirname(resolve(inputPath));
  const candidates = [];
  const metaBib = meta && meta.bibliography;
  const explicit = [];
  if (metaBib) {
    for (const p of metaListPaths(metaBib)) {
      const abs = isAbsolute(p) ? p : join(dir, p);
      candidates.push(abs);
      explicit.push({ authored: p, abs });
    }
  }
  // #412: an EXPLICITLY named bibliography that cannot be read is a warned miss —
  // the import continues (heuristics may still find a sidecar .bib), but the author
  // hears that the file they named did not load, instead of a silent no-bibliography.
  for (const { authored, abs } of explicit) {
    if (!existsSync(abs)) onMiss?.(`bibliography "${authored}" (from the document metadata) was not found — looked at ${abs}`);
  }
  // basename.bib, then any single .bib in the directory.
  candidates.push(join(dir, basename(inputPath, extname(inputPath)) + '.bib'));
  for (const c of candidates) {
    if (existsSync(c)) { try { return readFileSync(c, 'utf8'); } catch { /* keep looking */ } }
  }
  try {
    const bibs = readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.bib'));
    if (bibs.length === 1) return readFileSync(join(dir, bibs[0]), 'utf8');
  } catch { /* dir unreadable */ }
  return null;
}

function metaListPaths(metaval) {
  if (!metaval) return [];
  if (metaval.t === 'MetaString') return [metaval.c];
  if (metaval.t === 'MetaInlines') return [inlineText(metaval.c)];
  if (metaval.t === 'MetaList') return metaval.c.flatMap(metaListPaths);
  return [];
}

// ─── Pandoc's tree, as the table of Pandoc's tree reads it ──────────────────
//
// Pandoc's schema (pandoc-types 1.23): which part of each kind of node holds blocks, and which
// inlines. Stated once, here: the guard of the disposition tables walks Pandoc's trees with it, and
// the mapper reads a node's content with it. It is Pandoc's definition, not a translation: what a
// kind of node becomes is a row of packages/ehtml/interchange/pandoc.yaml.

const BLOCKS = 'Block';
const INLINES = 'Inline';
/** kind → (content) → [[family, nodes]]: each list of nodes the kind holds, with its family. */
const PANDOC_CONTENT = {
  Plain: (c) => [[INLINES, c]],
  Para: (c) => [[INLINES, c]],
  LineBlock: (c) => c.map((line) => [INLINES, line]),
  CodeBlock: () => [],
  RawBlock: () => [],
  BlockQuote: (c) => [[BLOCKS, c]],
  OrderedList: (c) => c[1].map((item) => [BLOCKS, item]),
  BulletList: (c) => c.map((item) => [BLOCKS, item]),
  DefinitionList: (c) => c.flatMap(([term, defs]) => [[INLINES, term], ...defs.map((d) => [BLOCKS, d])]),
  Header: (c) => [[INLINES, c[2]]],
  HorizontalRule: () => [],
  Table: (c) => {
    const [, caption, , head, bodies, foot] = c;
    const cells = (rows) => rows.flatMap((row) => row[1].map((cell) => [BLOCKS, cell[4]]));
    return [[INLINES, caption[0] ?? []], [BLOCKS, caption[1] ?? []], ...cells(head[1]),
      ...bodies.flatMap((b) => [...cells(b[2]), ...cells(b[3])]), ...cells(foot[1])];
  },
  Figure: (c) => [[INLINES, c[1][0] ?? []], [BLOCKS, c[1][1] ?? []], [BLOCKS, c[2]]],
  Div: (c) => [[BLOCKS, c[1]]],
  Str: () => [], Space: () => [], SoftBreak: () => [], LineBreak: () => [],
  Emph: (c) => [[INLINES, c]], Underline: (c) => [[INLINES, c]], Strong: (c) => [[INLINES, c]],
  Strikeout: (c) => [[INLINES, c]], Superscript: (c) => [[INLINES, c]], Subscript: (c) => [[INLINES, c]],
  SmallCaps: (c) => [[INLINES, c]],
  Quoted: (c) => [[INLINES, c[1]]],
  // A citation's own content is its items' prefixes and suffixes; its second part is the citation as
  // the reader saw it written, which Enscribe generates again from the library, so it is not read.
  Cite: (c) => c[0].flatMap((cit) => [[INLINES, cit.citationPrefix], [INLINES, cit.citationSuffix]]),
  Code: () => [], Math: () => [], RawInline: () => [],
  Link: (c) => [[INLINES, c[1]]],
  Image: (c) => [[INLINES, c[1]]],
  Note: (c) => [[BLOCKS, c]],
  Span: (c) => [[INLINES, c[1]]],
};

/** The lists of nodes a metadata value holds, with their family. */
function metaContent(value) {
  if (!value || typeof value !== 'object') return [];
  if (value.t === 'MetaInlines') return [[INLINES, value.c]];
  if (value.t === 'MetaBlocks') return [[BLOCKS, value.c]];
  if (value.t === 'MetaList') return value.c.flatMap(metaContent);
  if (value.t === 'MetaMap') return Object.values(value.c).flatMap(metaContent);
  return [];
}

/**
 * Every node of a Pandoc tree, as `{ node, family }`, in document order: first each entry of the
 * metadata, as a node `{ t: 'Meta', key, value }` of the family 'Meta', then the blocks. The family
 * of a block or an inline is where it stands, so a kind Pandoc adds after this schema is still
 * known as a block or an inline; what it holds is not walked.
 */
export function* pandocNodes(tree) {
  function* walk(family, list) {
    for (const node of list ?? []) {
      if (!node || typeof node !== 'object') continue;
      yield { node, family };
      const content = PANDOC_CONTENT[node.t];
      if (content) for (const [f, nodes] of content(node.c)) yield* walk(f, nodes);
    }
  }
  for (const [key, value] of Object.entries(tree?.meta ?? {})) {
    yield { node: { t: 'Meta', key, value }, family: 'Meta' };
    for (const [f, nodes] of metaContent(value)) yield* walk(f, nodes);
  }
  yield* walk(BLOCKS, tree?.blocks);
}

/** The kinds of node pandoc-types 1.23 defines (the keys of the schema above). */
export const PANDOC_KINDS = Object.freeze(Object.keys(PANDOC_CONTENT));

/**
 * How a selector of the table of Pandoc's tree sees a node: its kind, its classes, and its attributes
 * (notes/specs/interchange.md, "Selectors"): the id, the key-value attributes, and the fields the
 * node carries with no attribute syntax, which win over a key-value attribute of the same name. A
 * metadata entry is `Meta`, with the attribute `key`. Stated once: the guard imports it.
 */
export function pandocView(node) {
  const attrs = new Map();
  let classes = [];
  const attr = (a) => {
    if (!Array.isArray(a)) return;
    if (a[0]) attrs.set('id', a[0]);
    classes = a[1] ?? [];
    for (const [k, v] of a[2] ?? []) attrs.set(k, v);
  };
  const c = node?.c;
  switch (node?.t) {
    case 'Meta': attrs.set('key', node.key); break;
    case 'Header': attr(c[1]); attrs.set('level', String(c[0])); break;
    case 'CodeBlock': case 'Code': case 'Div': case 'Span': case 'Table': case 'Figure': attr(c[0]); break;
    case 'Link': case 'Image':
      attr(c[0]);
      attrs.set('target', c[2][0]);
      if (c[2][1]) attrs.set('title', c[2][1]); else attrs.delete('title');
      break;
    case 'Math': case 'Quoted': attrs.set('type', c[0].t); break;
    case 'RawBlock': case 'RawInline': attrs.set('format', c[0]); break;
    case 'OrderedList': attrs.set('start', String(c[0][0])); attrs.set('style', c[0][1].t); attrs.set('delim', c[0][2].t); break;
    case 'Cite': {
      const modes = new Set((c[0] ?? []).map((cit) => cit.citationMode?.t));
      if (modes.size === 1) attrs.set('mode', [...modes][0]);
      break;
    }
    default:
  }
  return { name: node?.t, classes, attrs };
}

// ─── The rows, as the importer takes them ───────────────────────────────────
//
// notes/specs/interchange.md, "How rows combine on one node". A node meets every row of its kind whose
// `from` its view matches and, for a row with a `variant`, whose case holds; it takes the deciding row
// of highest rank it meets and every adding row it meets. Everything here is computed from the rows;
// the only code that names a row is CASES, one case for each row with a variant.

/** A Pandoc node's view matches a selector (`present`, `=` and `^=` tests; every class). */
export function meetsSelector(sel, view) {
  if (!view || sel.name !== view.name) return false;
  if (!sel.classes.every((c) => view.classes.includes(c))) return false;
  return sel.attrs.every(({ name, op, value }) => {
    if (!view.attrs.has(name)) return false;
    const v = view.attrs.get(name);
    return op === 'present' || (op === '=' ? v === value : v.startsWith(value));
  });
}

/** The tests of a selector that set a value: each class, and each `[attr=value]`. A presence test is not one. */
export const valueTests = (sel) => [...sel.classes.map((c) => `.${c}`), ...sel.attrs.filter((a) => a.op === '=').map((a) => `[${a.name}=${a.value}]`)];

/** A kind's main row: its `from` tests nothing, and it has no case. */
export const isMainRow = (row) => row.selectors.from.classes.length === 0 && row.selectors.from.attrs.length === 0 && row.variant === undefined;

/** One element, counting an alias as its target (they share one vocabulary entry). */
const sameElement = (a, b) => a === b || (VOCABULARY[a] !== undefined && VOCABULARY[a] === VOCABULARY[b]);

/**
 * Whether a row decides the element of a node of its kind, or adds to it: it adds when its `to` names
 * the element its kind's main row names, with every test of a value the main row's `to` has, and
 * perhaps more. A presence test is not compared. The main row decides; so does a row to `text` or to
 * nothing.
 */
export function rowDecides(row, main) {
  if (row === main || row.id === main.id) return true;
  if (!row.to || !main.to || row.to === 'text' || main.to === 'text') return true;
  if (!sameElement(row.selectors.to.name, main.selectors.to.name)) return true;
  const mine = new Set(valueTests(row.selectors.to));
  return !valueTests(main.selectors.to).every((t) => mine.has(t));
}

/** A row's rank: a row with a case above every row without one; then the number of its `from`'s tests. */
const rankOf = (row) => (row.variant !== undefined ? 1000 : 0) + row.selectors.from.classes.length + row.selectors.from.attrs.length;

/** Two selectors no node can both match: each tests one attribute with `=`, for different values. */
const excludeEachOther = (a, b) => a.attrs.some((x) => x.op === '=' && b.attrs.some((y) => y.op === '=' && y.name === x.name && y.value !== x.value));

/** What a deciding row decides, as one string: an element with its value tests, `text`, or nothing. */
function decision(row) {
  if (row.disposition === 'none' || !row.to) return 'nothing';
  if (row.to === 'text') return 'text';
  const to = row.selectors.to;
  const name = VOCABULARY[to.name] ? Object.keys(VOCABULARY).find((k) => VOCABULARY[k] === VOCABULARY[to.name]) : to.name;
  return [name, ...valueTests(to).sort()].join('');
}

/**
 * Whether an element takes an adding row's tests: it is the element the row names, or the vocabulary
 * gives it every attribute the row tests (`sub-section` takes `numbered`; `p` takes none).
 */
function takesTests(element, row) {
  const to = row.selectors.to;
  if (sameElement(element, to.name)) return true;
  const declared = VOCABULARY[element]?.enscribe_attributes ?? {};
  const has = (name) => name === 'id' || ['kwargs', 'booleans'].some((k) => declared[k]?.[name] !== undefined)
    || (declared.positional ?? []).some((p) => p.name === name);
  return to.attrs.every((a) => has(a.name));
}

/**
 * The rows of the table of Pandoc's tree, indexed for the importer, with the checks the spec puts on
 * loading them ("How rows combine on one node"; "The table of Pandoc's tree"): a tie between two rows
 * of one kind is refused, naming both; every row with a case of a kind in `kinds` has one in `cases`,
 * and every case names such a row.
 *
 * @param {object[]} rows - the table's import rows (INTERCHANGE.pandoc.import)
 * @param {Record<string, Function>} cases - row id → (node, at) => boolean
 * @param {Set<string>} kinds - the kinds whose cases are checked (every kind, once the importer is whole)
 */
export function loadPandocRows(rows, cases, kinds) {
  const byKind = new Map();
  for (const row of rows) {
    const kind = row.selectors.from.name;
    if (!byKind.has(kind)) byKind.set(kind, []);
    byKind.get(kind).push(row);
  }
  const deciding = new Map();
  for (const [kind, list] of byKind) {
    const main = list.find(isMainRow);
    if (!main) throw new Error(`the table of Pandoc's tree: the kind ${kind} has no main row (one with no test and no case)`);
    for (const row of list) deciding.set(row.id, rowDecides(row, main));
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const [a, b] = [list[i], list[j]];
        if (excludeEachOther(a.selectors.from, b.selectors.from)) continue;
        if (deciding.get(a.id) && deciding.get(b.id)) {
          // They decide differently: another element, value, `text` or nothing, or another disposition.
          // Two rows of one rank, or two rows with cases (a case cannot be shown to exclude another),
          // must then have selectors that exclude each other: else the order of the rows would decide.
          const differ = decision(a) !== decision(b) || a.disposition !== b.disposition;
          const cased = a.variant !== undefined && b.variant !== undefined;
          if (differ && (rankOf(a) === rankOf(b) || cased)) {
            throw new Error(`the table of Pandoc's tree: the rows ${a.id} and ${b.id} tie: ${cased ? 'both have a case' : 'one rank'}, and they decide ${decision(a)} (${a.disposition}) and ${decision(b)} (${b.disposition})`);
          }
        } else if (!deciding.get(a.id) && !deciding.get(b.id)) {
          for (const x of a.selectors.to.attrs) {
            const y = b.selectors.to.attrs.find((t) => t.name === x.name && t.op === '=' && x.op === '=' && t.value !== x.value);
            if (y) throw new Error(`the table of Pandoc's tree: the rows ${a.id} and ${b.id} tie: they set ${x.name} to ${x.value} and ${y.value}`);
          }
        }
      }
    }
  }
  const variants = rows.filter((r) => r.variant !== undefined && kinds.has(r.selectors.from.name));
  for (const row of variants) {
    if (typeof cases[row.id] !== 'function') throw new Error(`the table of Pandoc's tree: the row ${row.id} has a case ("${row.variant}") and the importer has none for it`);
  }
  for (const id of Object.keys(cases)) {
    if (!variants.some((r) => r.id === id)) throw new Error(`the importer has a case named ${id}, and the table of Pandoc's tree has no row with a case of that id`);
  }

  return {
    /** The rows of a kind, or undefined for a kind the table has no row for. */
    rowsOf: (kind) => byKind.get(kind),
    /**
     * The rows a node takes: `{ deciding, adding }`, or null for a kind with no row of its own. `at` is
     * where the node stands, for the cases.
     */
    take(node, at) {
      const list = byKind.get(node.t);
      if (!list) return null;
      const view = pandocView(node);
      const met = list.filter((r) => meetsSelector(r.selectors.from, view) && (r.variant === undefined || cases[r.id](node, at)));
      let top = null;
      for (const r of met) if (deciding.get(r.id) && (top === null || rankOf(r) > rankOf(top))) top = r;
      return { deciding: top, adding: met.filter((r) => !deciding.get(r.id)) };
    },
    /** The tests an adding row gives the element a node becomes, if the element takes them. */
    takesTests,
  };
}

// ─── The cases: what a node holds or where it sits, by row id ───────────────
//
// One case for each row with a `variant`; each names its row. `at` is where the node stands:
// `{ container, wrappers, paragraph }` — the nearest block quote, list item, definition, table cell or
// note holding it (null in the flow of the document), how many inline wrappers hold it, and the inlines
// of the paragraph it stands in.

/** A LaTeX math environment the vocabulary's `display-math` names (a starred one too), and its body. */
const MATH_ENVIRONMENTS = new Set((VOCABULARY['display-math'].enscribe_attributes.positional ?? [])
  .find((p) => p.name === 'environment')?.values ?? []);
const MATH_ENV = /^\s*\\begin\{([A-Za-z]+)(\*?)\}([\s\S]*)\\end\{\1\2\}\s*$/;
export function mathEnvironment(format, value) {
  if (format !== 'latex' && format !== 'tex') return null;
  const m = MATH_ENV.exec(value);
  return m && MATH_ENVIRONMENTS.has(m[1]) ? { word: m[1] + m[2], body: m[3] } : null;
}
/** Raw HTML holding only one comment. */
const onlyComment = (format, value) => format === 'html' && /^\s*<!--(?:(?!-->)[\s\S])*-->\s*$/.test(value);
const attrOf = (node) => (node.t === 'Header' ? node.c[1] : node.c[0]);
const kvs = (node) => attrOf(node)[2] ?? [];
const classesOf = (node) => attrOf(node)[1] ?? [];
/** A list's items are loose: Pandoc gives a loose item's paragraphs as Para, a tight one's as Plain. */
const looseItems = (items) => items.some((blocks) => blocks.some((b) => b.t === 'Para'));
/** Whether an inline list holds an image, at any depth of inline wrappers. */
const holdsImage = (inlines) => (inlines ?? []).some((n) => n.t === 'Image'
  || (PANDOC_CONTENT[n.t]?.(n.c) ?? []).some(([family, list]) => family === INLINES && holdsImage(list)));
/** A display equation: display math, or a raw LaTeX math environment. */
const isDisplay = (n) => (n.t === 'Math' && n.c[0].t === 'DisplayMath') || (n.t === 'RawInline' && mathEnvironment(n.c[0], n.c[1]) !== null);
/** Whether a paragraph's inlines are display equations only, with the space between them. */
const onlyDisplays = (inlines) => (inlines ?? []).some(isDisplay)
  && (inlines ?? []).every((n) => isDisplay(n) || n.t === 'Space' || n.t === 'SoftBreak' || n.t === 'LineBreak');
/** A node alone in its paragraph or tight block, with only display equations beside it. */
const alone = (at) => at.wrappers === 0 && onlyDisplays(at.paragraph);

/** The classes Pandoc gives an autolink of its own (`<https://…>`, `<name@host>`). */
const AUTOLINK_CLASSES = ['uri', 'email'];

const CASES = {
  'code-block-attributes': (n) => classesOf(n).length > 1 || kvs(n).length > 0,
  'raw-block-comment': (n) => onlyComment(n.c[0], n.c[1]),
  'raw-block-math-latex': (n) => mathEnvironment(n.c[0], n.c[1]) !== null,
  'raw-block-math-tex': (n) => mathEnvironment(n.c[0], n.c[1]) !== null,
  'bullet-list-loose': (n) => looseItems(n.c),
  'ordered-list-style': (n) => ['LowerAlpha', 'UpperAlpha', 'LowerRoman', 'UpperRoman'].includes(n.c[0][1].t),
  'ordered-list-loose': (n) => looseItems(n.c[1]),
  'definition-list-loose': (n) => n.c.some(([, defs]) => looseItems(defs)),
  'header-nested': (n, at) => at.container !== null,
  'header-attributes': (n) => classesOf(n).some((c) => c !== 'unnumbered' && c !== 'unlisted') || kvs(n).length > 0,
  'code-language': (n) => Boolean(attrOf(n)[0]) || classesOf(n).length > 0,
  'code-attributes': (n) => classesOf(n).length > 1 || kvs(n).length > 0,
  'math-display-alone': (n, at) => alone(at),
  'math-display-wrapped': (n, at) => at.wrappers > 0,
  'link-attributes': (n) => classesOf(n).some((c) => !AUTOLINK_CLASSES.includes(c)) || kvs(n).length > 0,
  'link-image': (n) => holdsImage(n.c[1]),
  'raw-inline-comment': (n) => onlyComment(n.c[0], n.c[1]),
  'raw-inline-math-tex': (n, at) => mathEnvironment(n.c[0], n.c[1]) !== null && !alone(at),
  'raw-inline-math-tex-alone': (n, at) => mathEnvironment(n.c[0], n.c[1]) !== null && alone(at),
  'raw-inline-math-latex': (n, at) => mathEnvironment(n.c[0], n.c[1]) !== null && !alone(at),
  'raw-inline-math-latex-alone': (n, at) => mathEnvironment(n.c[0], n.c[1]) !== null && alone(at),
};

// LIFESPAN: until part 3b of pandoc-mapper, the kinds below are taken by the rows; tables, figures,
// images, citations, the metadata and the Block / Inline defaults are still mapped by the code after
// this section, and their cases are 3b's. 3b deletes this list: every kind is the rows'.
const KINDS_BY_ROWS = new Set(['Para', 'Plain', 'LineBlock', 'CodeBlock', 'RawBlock', 'BlockQuote', 'BulletList',
  'OrderedList', 'DefinitionList', 'Header', 'HorizontalRule', 'Div', 'Emph', 'Strong', 'Underline', 'Strikeout',
  'Superscript', 'Subscript', 'SmallCaps', 'Quoted', 'Code', 'Math', 'Link', 'Note', 'Span', 'RawInline', 'LineBreak']);

export { KINDS_BY_ROWS as PANDOC_KINDS_BY_ROWS };

/** The table of Pandoc's tree, loaded: the importer refuses to load on a tie or on a case that names no row. */
export const PANDOC_ROWS = loadPandocRows(INTERCHANGE.pandoc.import, CASES, KINDS_BY_ROWS);
export { CASES as PANDOC_CASES };

// ─── AST → Enscribe mdast ───────────────────────────────────────────────────

// Track dropped (unmapped) pandoc node kinds. With a #412 sink installed
// (convertPandoc's onDropped — the CLI wires it to file.message), EVERY drop is
// reported (a complete account; pandoc's AST carries no source positions, so the
// provenance is the node kind — as much as the model allows). Without a sink, the
// legacy warn-once console note remains.
const _dropped = new Set();
let _onDropped = null; // per-run (#412); convertPandoc is synchronous and non-reentrant
let _onTaken = null; // per run: (node, { deciding, adding }) for each node the rows map (the guard reads it)
// LIFESPAN: the kinds part 3b moves to the rows (images, citations, tables, figures, the metadata, the
// defaults) report here by their kind's name, until their rows say it in their words.
function noteDropped(name) {
  if (_onDropped) { _onDropped(`dropped ${name}`, null); return; }
  if (_dropped.has(name)) return;
  _dropped.add(name);
  // eslint-disable-next-line no-console
  console.warn(`[pandoc-import] note: pandoc node '${name}' is not mapped (dropped)`);
}

/** #412: a visible loss-point placeholder (see jats-import's twin). */
function makeImportError(what, detail) {
  const kwargs = { what };
  if (detail) kwargs.detail = detail;
  return { type: 'enscribeTag', tagname: '__import-error', kwargs, content: null };
}

const text = (value) => ({ type: 'text', value });

/** Plain text of a pandoc *block* list (for table cells / captions). */
function pandocText(blocks) {
  return (blocks ?? []).map((b) => {
    if (b.t === 'Para' || b.t === 'Plain') return inlineText(b.c);
    if (Array.isArray(b.c)) return pandocText(b.c.filter((x) => x && x.t));
    return '';
  }).join(' ').replace(/\s+/g, ' ').trim();
}

/** Plain text of an inline list (for metadata / titles flattened to strings). */
function inlineText(inlines) {
  return (inlines ?? []).map((n) => {
    if (n.t === 'Str') return n.c;
    if (n.t === 'Space' || n.t === 'SoftBreak' || n.t === 'LineBreak') return ' ';
    if (n.t === 'Code' || n.t === 'Math') return n.c[1];
    if (Array.isArray(n.c)) return inlineText(n.c.find(Array.isArray) || n.c);
    return '';
  }).join('').replace(/\s+/g, ' ').trim();
}

// ─── The mapping: each node by the rows it takes ────────────────────────────
//
// A node of a kind the rows take (KINDS_BY_ROWS) is mapped by the rows it takes: the deciding row
// names the element (or `text`, or nothing), the adding rows add their tests, and every row that
// loses something is reported in its words. A builder makes an element in the shape the parser (or,
// where the gate keeps a Markdown node, the gate) gives it; it knows how an element is built, not
// that a kind becomes it. What a builder is built from takes no row of its own ("What a row takes
// in", notes/specs/interchange.md); what it holds as children is mapped by its own rows.

/** Where a node stands in the flow of the document: no container, no wrapper, no paragraph. */
const FLOW = Object.freeze({ container: null, wrappers: 0, paragraph: null });

/** The rows reported once in a run (`report: summary`). */
let _summarized = new Set();

/** A row a node takes, reported if it loses something: its message, for each node or once a run. */
function reportRow(row) {
  if (row.disposition === 'maps') return;
  if (row.report === 'summary') {
    if (_summarized.has(row.id)) return;
    _summarized.add(row.id);
  }
  if (_onDropped) { _onDropped(row.message, null); return; }
  if (_dropped.has(row.id)) return;
  _dropped.add(row.id);
  // eslint-disable-next-line no-console
  console.warn(`[pandoc-import] ${row.message}`);
}

/** The inlines a node holds, by Pandoc's schema; a line block's lines join with a space. */
function inlinesOf(n) {
  const lists = (PANDOC_CONTENT[n.t]?.(n.c) ?? []).filter(([family]) => family === INLINES).map(([, list]) => list);
  return lists.flatMap((list, i) => (i ? [{ t: 'Space' }, ...list] : list));
}
/** The blocks a node holds, by Pandoc's schema. */
const blocksOf = (n) => (PANDOC_CONTENT[n.t]?.(n.c) ?? []).filter(([family]) => family === BLOCKS).flatMap(([, list]) => list);

/** Adjacent text merged into one node, as the parser makes one node for each run of text. */
function merged(nodes) {
  const out = [];
  for (const n of nodes) {
    const last = out[out.length - 1];
    if (n.type === 'text' && last?.type === 'text') last.value += n.value;
    else out.push(n.type === 'text' ? { ...n } : n);
  }
  return out;
}

/**
 * A presence test's value, read from the node as the converter reads its kind (an attribute the
 * node does not carry has no value, and is left off).
 */
const VALUE_OF = {
  id: (n) => (['Header', 'CodeBlock', 'Code', 'Div', 'Span', 'Link', 'Image', 'Table', 'Figure'].includes(n.t) ? attrOf(n)[0] || null : null),
  href: (n) => (n.t === 'Link' ? n.c[2][0] || null : null),
  title: (n) => (n.t === 'Link' ? n.c[2][1] || null : null),
  start: (n) => (n.t === 'OrderedList' ? String(n.c[0][0]) : null),
  // Pandoc's number style, as the list-style word the vocabulary's lists take (LowerRoman → lower-roman).
  marker: (n) => (n.t === 'OrderedList' ? n.c[0][1].t.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase() : null),
  language: (n) => (n.t === 'Code' ? classesOf(n)[0] ?? null : null),
  environment: (n) => mathEnvironment(n.c?.[0], n.c?.[1])?.word ?? null,
};

/** The attributes the rows a node takes give the element it becomes: value tests set, presence tests read. */
function attributesFor(n, taken, element) {
  const tests = [taken.deciding.selectors.to, ...taken.adding.filter((r) => PANDOC_ROWS.takesTests(element, r)).map((r) => r.selectors.to)];
  const out = {};
  for (const sel of tests) {
    for (const a of sel.attrs) {
      const v = a.op === '=' ? a.value : VALUE_OF[a.name]?.(n) ?? null;
      if (v !== null && v !== '') out[a.name] = v;
    }
  }
  // A node's id is the id of the element it becomes, whatever row decides.
  const id = VALUE_OF.id(n);
  if (id) out.id = id;
  return out;
}

/**
 * An element's attributes placed as the vocabulary declares them: the id, its flags, its named
 * attributes, and a positional word only where the vocabulary declares the attribute as nothing else
 * (`display-math`'s environment; `a`'s address is also positional, and the gate makes it `href`).
 */
function placed(element, attrs) {
  const declared = VOCABULARY[element]?.enscribe_attributes ?? {};
  const words = (declared.positional ?? []).map((p) => p.name);
  const opts = { id: attrs.id ?? null, kwargs: {}, booleans: {}, positional: [] };
  for (const [name, value] of Object.entries(attrs)) {
    if (name === 'id') continue;
    if (declared.booleans?.[name] !== undefined) opts.booleans[name] = value === 'true';
    else if (declared.kwargs?.[name] === undefined && words.includes(name)) opts.positional[words.indexOf(name)] = value;
    else opts.kwargs[name] = value;
  }
  return opts;
}

/**
 * A paragraph's inlines as its nodes stand in it once mapped: a node that takes a row to `text` (a span,
 * small capitals) gives its content in its place. "Alone in a paragraph" is read on this list.
 */
function standingInlines(inlines, at) {
  return (inlines ?? []).flatMap((x) => {
    if (!KINDS_BY_ROWS.has(x.t)) return [x];
    const taken = PANDOC_ROWS.take(x, at);
    return taken.deciding.to === 'text' ? standingInlines(inlinesOf(x), at) : [x];
  });
}

/** The rows that take in the paragraph their node stands alone in: the node stands in its place. */
const TAKES_IN_PARAGRAPH = new Set(['math-display-alone', 'raw-inline-math-tex-alone', 'raw-inline-math-latex-alone', 'image-alone']);
const STANDS_ALONE = Symbol('stands alone in its paragraph');
const TAKEN_IN = Symbol('a paragraph taken in by the node standing alone in it');

/**
 * Builders by the element a deciding row names. Each is given the node, where it stands, the rows it
 * takes and the element's attributes, and says what of the node it is built from.
 */
const BUILDERS = {
  // A paragraph: built from the node's inlines (a line block's lines, a heading's title). When every
  // node it holds stands alone in it by its row, it is taken in, and they stand in its place.
  // It holds an id as the `<p>` tag, which a Markdown paragraph cannot (a heading inside a quotation
  // keeps its id). A paragraph that would hold nothing is not made: the parser makes none.
  p(n, at, taken, attrs) {
    const inlines = inlinesOf(n);
    const inner = { container: at.container, wrappers: 0, paragraph: n.t === 'Para' || n.t === 'Plain' ? standingInlines(inlines, at) : null };
    const children = mapInlines(inlines, inner);
    const shown = children.filter((c) => !(c.type === 'text' && /^\s*$/.test(c.value)));
    if (shown.length > 0 && shown.every((c) => c[STANDS_ALONE])) return Object.assign(shown.map(({ [STANDS_ALONE]: _, ...c }) => c), { [TAKEN_IN]: true });
    if (shown.length === 0) return null;
    if (attrs.id) return makeTag('p', children, placed('p', attrs));
    return { type: 'paragraph', children };
  },
  blockquote: (n) => ({ type: 'blockquote', children: mapBlocks(blocksOf(n), { ...FLOW, container: 'quote' }) }),
  // A list: built from its items. An item wraps its paragraphs when it holds more than one block, as
  // list-structuring makes the `<list>` construct the writer writes (lists.md says a second paragraph:
  // #484 settles it, and the read-back guard holds the two together); a number style is its marker.
  list(n, at, taken, attrs) {
    const items = n.t === 'BulletList' ? n.c : n.c[1];
    const node = {
      type: 'list',
      ordered: attrs.ordered === 'true',
      start: attrs.ordered === 'true' ? Number(attrs.start ?? 1) : null,
      spread: false,
      children: items.map((blocks) => {
        const children = mapBlocks(blocks, { ...FLOW, container: 'list' });
        return { type: 'listItem', spread: children.length > 1, children };
      }),
    };
    if (attrs.marker) node.data = { hProperties: { style: `list-style-type: ${attrs.marker}` } };
    return node;
  },
  // A definition list: built from its terms and definitions, as `<dt>` and `<dd>`.
  dl: (n) => makeTag('dl', n.c.flatMap(([term, defs]) => [
    makeTag('dt', mapInlines(term, { ...FLOW, container: 'definition' })),
    ...defs.map((blocks) => makeTag('dd', mapBlocks(blocks, { ...FLOW, container: 'definition' }))),
  ])),
  hr: () => ({ type: 'thematicBreak' }),
  // A code block: built from its text and its language (its first class, a format word). It is the
  // Markdown fence the gate keeps (#480), or the tag when it carries an id, which a fence cannot.
  'code-block'(n, at, taken, attrs) {
    const lang = classesOf(n)[0] ?? null;
    if (!attrs.id) return { type: 'code', lang, value: n.c[1] };
    return { ...makeOpaqueTag('code-block', `${n.c[1]}\n`, { contentHandler: 'code-block', id: attrs.id, positional: lang ? [lang] : [] }), form: 'long' };
  },
  'inline-code': (n) => ({ type: 'inlineCode', value: n.c[1] }),
  code: (n, at, taken, attrs) => ({ ...makeOpaqueTag('code', n.c[1], { contentHandler: 'code', ...placed('code', attrs) }), form: 'long' }),
  'inline-math': (n) => makeOpaqueTag('inline-math', n.c[1], { contentHandler: 'math' }),
  // Display mathematics: built from its TeX, or from a raw LaTeX math environment's body, whose name
  // is the display's environment word.
  'display-math'(n, at, taken, attrs) {
    const body = n.t === 'Math' ? n.c[1] : mathEnvironment(n.c[0], n.c[1]).body;
    const node = makeOpaqueTag('display-math', body, { contentHandler: 'math-display', ...placed('display-math', attrs) });
    if (TAKES_IN_PARAGRAPH.has(taken.deciding.id)) node[STANDS_ALONE] = true;
    return node;
  },
  // A comment: built from the raw HTML, which holds only the comment.
  comment: (n) => ({ type: 'html', value: n.c[1].trim() }),
  // A link: built from its inlines and its target. When it takes `link-image`, an image it holds is
  // taken in: its description stands in its place, and the image takes no row.
  a(n, at, taken, attrs) {
    const takesImages = taken.adding.some((r) => r.id === 'link-image');
    const inlines = takesImages ? withoutImages(n.c[1]) : n.c[1];
    return makeTag('a', mapInlines(inlines, { ...at, wrappers: at.wrappers + 1 }), placed('a', attrs));
  },
};

/** An inline list with each image replaced by its description, at any depth of inline wrappers. */
function withoutImages(inlines) {
  return (inlines ?? []).flatMap((x) => {
    if (x.t === 'Image') return withoutImages(x.c[1]);
    const lists = PANDOC_CONTENT[x.t]?.(x.c) ?? [];
    if (lists.length !== 1 || lists[0][0] !== INLINES) return [x];
    return [{ ...x, c: replaceInlines(x, withoutImages(lists[0][1])) }];
  });
}
/** A node's content with its list of inlines replaced, by Pandoc's schema for that kind. */
function replaceInlines(x, inlines) {
  switch (x.t) {
    case 'Quoted': case 'Span': return [x.c[0], inlines];
    case 'Link': case 'Image': return [x.c[0], inlines, x.c[2]];
    default: return inlines; // Emph, Strong, Underline, Strikeout, Superscript, Subscript, SmallCaps
  }
}

/** The section-like elements: built from a heading's title, its inlines held as the parser's short form holds them. */
for (const name of SECTION_TAGNAMES) {
  BUILDERS[name] = (n, at, taken, attrs) => ({
    ...makeTag(name, mapInlines(inlinesOf(n), { ...FLOW, container: at.container }), placed(name, attrs)),
    paragraphUnwrapped: true,
  });
}

/** Any other element of the vocabulary: a tag holding the node's content, mapped by its own rows. */
function buildTag(name, n, at, attrs) {
  const content = PANDOC_CONTENT[n.t]?.(n.c) ?? [];
  const holdsBlocks = content.some(([family]) => family === BLOCKS);
  const children = holdsBlocks
    ? mapBlocks(blocksOf(n), { ...FLOW, container: n.t === 'Note' ? 'note' : at.container })
    : mapInlines(inlinesOf(n), { ...at, wrappers: at.wrappers + 1 });
  return makeTag(name, children, placed(name, attrs));
}

/** A node mapped by the rows it takes: a node, a list of nodes, or nothing. */
function byRows(n, at) {
  const taken = PANDOC_ROWS.take(n, at);
  const built = buildByRows(n, at, taken);
  // A paragraph a node standing alone in it takes in takes no row of its own.
  if (!built?.[TAKEN_IN]) _onTaken?.(n, taken);
  return built;
}

function buildByRows(n, at, taken) {
  for (const row of [taken.deciding, ...taken.adding]) reportRow(row);
  const row = taken.deciding;
  if (row.disposition === 'none') {
    // A node a `none` row takes leaves a marker; a line break, which holds nothing, its space.
    if (n.t === 'LineBreak') return text(' ');
    const what = n.t === 'RawBlock' || n.t === 'RawInline' ? `${n.t}(${n.c[0]})` : n.t;
    return makeImportError(what, row.message);
  }
  if (row.to === 'text') {
    // Its content stands in its place: no element is made, so the node wraps nothing.
    const holdsBlocks = (PANDOC_CONTENT[n.t]?.(n.c) ?? []).some(([family]) => family === BLOCKS);
    return holdsBlocks ? mapBlocks(blocksOf(n), at) : mapInlines(inlinesOf(n), at);
  }
  const element = row.selectors.to.name;
  const attrs = attributesFor(n, taken, element);
  const build = BUILDERS[element];
  if (build) return build(n, at, taken, attrs);
  if (VOCABULARY[element]) return buildTag(element, n, at, attrs);
  throw new Error(`pandoc-import: the row ${row.id} names ${element}, which the importer has no builder for`);
}

/** Pandoc inlines to Enscribe inlines. */
function mapInlines(inlines, at = FLOW) {
  const out = [];
  for (const n of inlines ?? []) {
    if (n.t === 'Str') out.push(text(n.c));
    else if (n.t === 'Space' || n.t === 'SoftBreak') out.push(text(' '));
    else if (KINDS_BY_ROWS.has(n.t)) { const r = byRows(n, at); if (r) out.push(...(Array.isArray(r) ? r : [r])); }
    else out.push(...legacyInline(n, at));
  }
  return merged(out);
}

/** Pandoc blocks to Enscribe blocks. */
function mapBlocks(blocks, at = FLOW) {
  const out = [];
  for (const b of blocks ?? []) {
    // LIFESPAN: a lone image is a figure (the row image-alone), part 3b's; until then, the old code.
    const img = (b.t === 'Para' || b.t === 'Plain') ? loneImage(b.c) : null;
    const r = img ? imageFigure(img) : KINDS_BY_ROWS.has(b.t) ? byRows(b, at) : legacyBlock(b);
    if (r) out.push(...(Array.isArray(r) ? r : [r]));
  }
  return out;
}

// ─── LIFESPAN: the kinds part 3b moves to the rows ──────────────────────────
// Images, citations, tables, figures, the metadata and the Block / Inline defaults, mapped by the old
// code until part 3b of pandoc-mapper. Their content is mapped by the rows above.

function legacyInline(n, at) {
  switch (n.t) {
    case 'Image': {
      // Inline image → a link to the image (a standalone-figure image is lifted to <fig> at the block
      // level; this is the in-prose fallback).
      const url = n.c[2][0];
      const alt = mapInlines(n.c[1], at);
      return [makeTag('a', alt.length ? alt : [text(url)], { kwargs: { href: url } })];
    }
    case 'Cite': {
      const keys = (n.c[0] ?? []).map((cit) => cit.citationId).filter(Boolean);
      if (keys.length) return [{ ...makeTag('cite'), atRefs: keys, content: null }];
      return mapInlines(n.c[1], at);
    }
    default:
      noteDropped(n.t);
      return Array.isArray(n.c) ? mapInlines(n.c.find(Array.isArray) || [], at) : [];
  }
}

function legacyBlock(b) {
  switch (b.t) {
    case 'Table': return convertTable(b.c);
    case 'Figure': return convertFigureBlock(b.c);
    case 'Null': return null;
    default: noteDropped(b.t); return makeImportError(b.t, 'pandoc node is not mapped — its content was dropped');
  }
}

/** A single pandoc Image, possibly wrapped in spaces, from an inline list. */
function loneImage(inlines) {
  const sig = (inlines ?? []).filter((n) => n.t !== 'Space' && n.t !== 'SoftBreak');
  return sig.length === 1 && sig[0].t === 'Image' ? sig[0] : null;
}

/** `Image` → `<fig src=url | caption>`; id from the image attr when present. */
function imageFigure(img) {
  const [[id], alt, [url]] = img.c;
  return makeTag('fig', mapInlines(alt), { id: id || null, kwargs: url ? { src: url } : {} });
}

/** Depth-first search of a pandoc node (or list) for the first `Image`'s URL. */
function firstImageUrl(node) {
  if (Array.isArray(node)) {
    for (const n of node) { const u = firstImageUrl(n); if (u) return u; }
    return null;
  }
  if (!node || typeof node !== 'object') return null;
  if (node.t === 'Image') return node.c[2][0] || null;
  return Array.isArray(node.c) ? firstImageUrl(node.c) : null;
}

/** Pandoc 3.0 `Figure` block → `<fig>`: the graphic's src + the figure caption. */
function convertFigureBlock(c) {
  const [[id], caption, blocks] = c;
  const captionInline = mapBlocks(caption[1] ?? []).flatMap((p) => p.children ?? []);
  const src = firstImageUrl(blocks);
  if (!src) noteDropped('Figure(no image)');
  return makeTag('fig', captionInline, { id: id || null, kwargs: src ? { src } : {} });
}

// ─── tables ─────────────────────────────────────────────────────────────────

/** Pandoc Table → `<table csv>` (simple) or a no-format raw-HTML `<table>` (spans). */
function convertTable(c) {
  const [[id], caption, , thead, tbodies, tfoot] = c;
  const captionText = pandocText(caption[1] ?? []);
  const tabId = id || null;
  const headRows = thead[1] ?? [];
  const bodyRows = (tbodies ?? []).flatMap((tb) => (tb[2] ?? []).concat(tb[3] ?? []));
  const footRows = tfoot[1] ?? [];
  const allRows = headRows.concat(bodyRows, footRows);

  let complex = false;
  const grid = allRows.map((row) => (row[1] ?? []).map((cell) => {
    const [, , rowspan, colspan] = cell;
    if ((rowspan && rowspan > 1) || (colspan && colspan > 1)) complex = true;
    return pandocText(cell[4] ?? []);
  }));

  const kwargs = captionText ? { caption: captionText } : {};
  if (complex) {
    const rowsHtml = htmlRows(headRows, 'th') + htmlRows(bodyRows.concat(footRows), 'td');
    const cap = captionText ? '<caption>' + escapeHtml(captionText) + '</caption>' : '';
    return makeOpaqueTag('table', cap + rowsHtml, { contentHandler: 'table', id: tabId, kwargs });
  }
  const hasHeader = headRows.length > 0; // thead rows already lead `grid`
  const csv = grid.map((r) => r.map(csvCell).join(',')).join('\n');
  const booleans = hasHeader ? {} : { headers: false };
  return makeOpaqueTag('table', csv, { contentHandler: 'table', positional: ['csv'], id: tabId, kwargs, booleans });
}

function htmlRows(rows, cellTag) {
  return (rows ?? []).map((row) =>
    '<tr>' + (row[1] ?? []).map((cell) => {
      const [, , rowspan, colspan] = cell;
      const span = (rowspan > 1 ? ' rowspan="' + rowspan + '"' : '') + (colspan > 1 ? ' colspan="' + colspan + '"' : '');
      return '<' + cellTag + span + '>' + escapeHtml(pandocText(cell[4] ?? [])) + '</' + cellTag + '>';
    }).join('') + '</tr>',
  ).join('');
}

const csvCell = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

// ─── metadata + assembly ────────────────────────────────────────────────────

function metaInline(metaval) {
  if (!metaval) return [];
  if (metaval.t === 'MetaInlines') return mapInlines(metaval.c);
  if (metaval.t === 'MetaString') return [text(metaval.c)];
  if (metaval.t === 'MetaBlocks') return mapBlocks(metaval.c).flatMap((p) => p.children ?? []);
  return [];
}
function metaAuthors(metaval) {
  if (!metaval) return [];
  if (metaval.t === 'MetaList') return metaval.c.map(metaInline).filter((a) => a.length);
  const one = metaInline(metaval);
  return one.length ? [one] : [];
}

function buildMeta(meta) {
  if (!meta) return null;
  const children = [];
  if (meta.title) children.push(makeTag('title', metaInline(meta.title)));
  if (meta.subtitle) children.push(makeTag('subtitle', metaInline(meta.subtitle)));
  for (const a of metaAuthors(meta.author)) children.push(makeTag('author', a));
  if (meta.date) children.push(makeTag('date', metaInline(meta.date)));
  if (meta.abstract) {
    const blocks = meta.abstract.t === 'MetaBlocks' ? mapBlocks(meta.abstract.c) : [{ type: 'paragraph', children: metaInline(meta.abstract) }];
    children.push(makeTag('abstract', blocks));
  }
  if (!children.length) return null;
  return { ...makeTag('meta', children, { kwargs: { type: 'article' } }), form: 'long' };
}

/** Does the converted tree contain any `<cite>`? */
function hasCite(node) {
  if (!node || typeof node !== 'object') return false;
  if (node.type === 'enscribeTag' && node.tagname === 'cite') return true;
  for (const k of ['children', 'content']) {
    if (Array.isArray(node[k]) && node[k].some(hasCite)) return true;
  }
  return false;
}

/**
 * Convert a pandoc JSON AST to an Enscribe mdast tree. When `bibtex` (raw .bib
 * text) is supplied and the document cites anything, a `<bibliography>` + a
 * `<library>` (inside `<data>`) are appended so citations resolve.
 *
 * `onDropped(message)` hears each loss, in its row's words; `onTaken(node, { deciding, adding })` hears
 * the rows each node the rows map takes (the guard of the disposition tables reads it).
 *
 * @param {object} ast  parsed pandoc JSON AST
 * @param {{ bibtex?: string|null, onDropped?: Function, onTaken?: Function }} [opts]
 * @returns {import('mdast').Root}
 */
export function convertPandoc(ast, opts = {}) {
  _dropped.clear();
  _summarized = new Set();
  _onDropped = opts.onDropped ?? null; // #412: complete drop account via the CLI's file.message
  _onTaken = opts.onTaken ?? null;
  try {
    return convertPandocInner(ast, opts);
  } finally {
    _onDropped = null;
    _onTaken = null;
  }
}

function convertPandocInner(ast, opts) {
  const out = [];
  const meta = buildMeta(ast.meta);
  if (meta) out.push(meta);
  out.push(...mapBlocks(ast.blocks ?? []));

  if (opts.bibtex && out.some(hasCite)) {
    out.push({ ...makeTag('bibliography', []), form: 'long' });
    const library = makeOpaqueTag('library', '\n' + opts.bibtex.trim() + '\n', { contentHandler: 'library' });
    out.push({ ...makeTag('data', [library]), form: 'long' });
  }
  return { type: 'root', children: out };
}
