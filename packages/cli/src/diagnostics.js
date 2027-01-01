// The diagnostics seam (#402 + #415) — the ONE place `file.messages` becomes author-visible.
//
// The pipeline accumulates diagnostics on the vfile (the unified model) and, before this
// module, no surface ever printed them — the channel was write-only (#402). Every document-
// emitting command now surfaces the SAME message stream through three channels, all consumed
// here; no pipeline plugin knows channels exist:
//
//   1. Terminal, as they occur — each document's messages print to stderr when that
//      document's run completes (per-document granularity: the vfile model accumulates per
//      run, so "as they occur" means per page in a multi-page build, once for a single
//      document). Format: vfile-reporter, the unified ecosystem's off-the-shelf terminal
//      formatter (delegation principle — one convention authors already know from
//      remark/rehype tooling).
//   2. End-of-run summary — grouped by file, then by kind, with counts; SILENT when there
//      is nothing to say (zero messages ⇒ zero output).
//   Each message names the file it is about (#619): a chapter's or an included file's own. Channels
//   1 and 2 name the file the command read, which the one reader of a name says (fileTheCommandRead,
//   #1064); channel 3 names it as the document does (core/message-file.js). Channel 1 lists each
//   file's messages under its name, and channel 2 counts each file on its own line.
//   3. Carried into the rendered document (#415) — diagnosticsScript() serializes the same
//      stream into the emitted page as a <script data-enscribe-diagnostics> block that
//      recapitulates each message to the browser console when the document is viewed, with
//      as much provenance as the producer supplied (file, line:column, kind/rule, message —
//      Ariel's #412 principle), but no path the author did not write (#574): the file by the
//      name the document gives it, and an outside program's words left to the terminal.
//      Zero messages ⇒ zero bytes (no empty script blocks).
//      --fragment output carries no script (the shell furniture belongs to the host page).
//
// The commands that write source, not a page (lift, lower, the importers' --emd), use channels
// 1 + 2 only: there is no page to carry channel 3 (delivery-modes.md §Diagnostics, #489).
//
// Quiet semantics (two "quiet" notions, two scopes — spec: delivery-modes.md §Diagnostics):
//   - `<config quiet>` (per-document) clears file.messages IN-pipeline
//     (enscribeQuietSuppression), so all three channels are naturally silent for that
//     document — nothing here needs to know.
//   - `--quiet` (per-invocation) silences the TERMINAL channels (1 + 2). It does not touch
//     channel 3: the artifact keeps its record — #415's point is that the terminal can be
//     ignored, the artifact travels.

import { dirname, join, relative, resolve } from 'node:path';
import { reporter } from 'vfile-reporter';
import { VFile } from 'vfile';
import { messageFile, messageFileName, messageWords, messageName, runFile } from '@enscribejs/enscribe/core/message-file';
import { fileAt } from '@enscribejs/enscribe/interpreter/lib/file-at';

/**
 * The file a message is about, as the command read it (#1064; delivery-modes.md, "A message names its own file"). The
 * one reader of a name (`fileAt`) says which file the place's name addresses: in the folder of the run's file, or, for
 * a name from `/`, in the project's folder. So an escape is its letter and a `?…` or `#…` tail is no part of it. The
 * file's path from the folder of the run's file is joined to that folder as the command spelled it: `../x/paper` stays
 * `../x/paper`, and a full path stays full. A message whose place says no file, and a name that addresses no file on
 * this computer, are named as core/message-file.js joins them.
 *
 * @param {object} m - a vfile message
 * @param {string} [top] - the project's folder, spelled as the run's file is (createDiagnostics)
 * @returns {string|undefined}
 */
function fileTheCommandRead(m, top) {
  const joined = messageFile(m, top);
  const name = messageName(m);   // the place's, else the file a cell's words stand in (#1087)
  const given = runFile(m);
  if (!name || !given) return joined;
  const folder = dirname(given);
  const at = fileAt(resolve(folder), name, resolve(top ?? folder));
  return at === null ? joined : join(folder, relative(resolve(folder), at));
}

/**
 * A message as the terminal says it (#1074; delivery-modes.md, "A message names its own file"): another place its words
 * name is named as the terminal names a file, the file the command read (fileTheCommandRead). A message that names no
 * other place is itself; one that does is said by a copy, and the run keeps its own.
 * @param {object} m - a vfile message
 * @param {string} [top]
 * @returns {object}
 */
function asTheTerminalSays(m, top) {
  if (!m.words) return m;
  const words = messageWords(m, (other) => fileTheCommandRead(other, top));
  return Object.assign(Object.create(Object.getPrototypeOf(m)), m, { reason: words, message: words });
}

/**
 * A run's messages by the file each is about (#619; delivery-modes.md, "A message names its own file"): one file
 * object for each, which vfile-reporter lists under the file's name. A run whose messages are all about the file it
 * was given is that file itself, so its lines are what they were.
 *
 * @param {import('vfile').VFile} file - the run's file
 * @param {string} [top] - the project's folder (createDiagnostics)
 * @returns {import('vfile').VFile[]}
 */
function byFile(file, top) {
  const groups = new Map();
  for (const m of file.messages) {
    const name = fileTheCommandRead(m, top) ?? file.path;
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(asTheTerminalSays(m, top));
  }
  if (groups.size === 1 && groups.has(file.path) && !file.messages.some((m) => m.words)) return [file];
  return [...groups].map(([name, list]) => {
    const named = new VFile(name ? { path: name } : {});
    named.messages = list;
    return named;
  });
}

/** vfile-reporter's lines for a run's files: one file as one, as it always printed it. */
const linesFor = (files) => reporter(files.length === 1 ? files[0] : files);

/**
 * The grouping key for the summary (channel 2): the producer's `source[:ruleId]` when set;
 * else the `producer:` prefix convention most messages already carry ("cite-resolution: …",
 * "library-load: …"); else 'message'.
 */
export function messageKind(m) {
  if (m?.source) return m.ruleId ? `${m.source}:${m.ruleId}` : m.source;
  if (m?.ruleId) return m.ruleId;
  const prefix = /^([a-z][a-z0-9-]*):\s/.exec(String(m?.reason ?? ''));
  return prefix ? prefix[1] : 'message';
}

/**
 * A run-scoped collector for channels 1 + 2. One per CLI invocation.
 *
 * @param {object} [o]
 * @param {boolean} [o.quiet] - the --quiet flag: silence channels 1+2 (channel 3 unaffected).
 * @param {{ write: (s: string) => void }} [o.err] - the stderr sink (injected for tests).
 * @param {string} [o.top] - the project's folder, as the command spelled it: the folder of the main file it was given,
 *   which a file named from `/` is named from (#1061; core/message-file.js).
 */
export function createDiagnostics({ quiet = false, err = process.stderr, top } = {}) {
  const runs = [];
  return {
    /**
     * Channel 1: print this document's messages now; remember them for the summary.
     * @param {import('vfile').VFile} file - the run's file
     * @param {string} [runTop] - the project's folder spelled as this run spells its own file, when a builder gives its
     *   runs files spelled otherwise than the command was given its file: a website's build gives each page's run the
     *   page's path on the computer (delivery-modes.md, "A message names its own file"). The command's `top` otherwise.
     */
    report(file, runTop = top) {
      if (!file || !Array.isArray(file.messages) || file.messages.length === 0) return;
      runs.push([file, runTop]);
      if (!quiet) err.write(linesFor(byFile(file, runTop)) + '\n');
    },
    /** Channel 2: the grouped end-of-run summary. Silent when there is nothing to say. */
    summary() {
      if (quiet || runs.length === 0) return;
      const total = runs.reduce((n, [f]) => n + f.messages.length, 0);
      // Each file once, with the messages of every run about it (#619): two pages of a website can include one file.
      const named = new Map();
      for (const f of runs.flatMap(([run, runTop]) => byFile(run, runTop))) {
        const name = f.path || f.history?.[0] || '(input)';
        named.set(name, [...(named.get(name) ?? []), ...f.messages]);
      }
      const fileWord = named.size === 1 ? 'file' : 'files';
      const lines = [`enscribe: diagnostics summary — ${total} message${total === 1 ? '' : 's'} in ${named.size} ${fileWord}`];
      for (const [name, messages] of named) {
        const counts = new Map();
        for (const m of messages) counts.set(messageKind(m), (counts.get(messageKind(m)) ?? 0) + 1);
        lines.push(`  ${name}: ${messages.length}`);
        for (const [kind, n] of counts) lines.push(`    ${n} × ${kind}`);
      }
      err.write(lines.join('\n') + '\n');
    },
  };
}

/**
 * Channel 3 (#415): serialize a message stream into the emitted page. Returns '' for an
 * empty stream (zero bytes — no empty script blocks). The payload carries the provenance fields
 * the producer supplied, the file by the name the document gives it and, for a message that carries an outside
 * program's words, the program in place of the words (#574); the inline recap prints each to the viewer's console
 * (console.error for a fatal message, console.warn otherwise) in the same
 * "[enscribe] file:line:col — message [kind]" shape the browser engine uses live.
 * Escape-safe: every `<` in the JSON is emitted as <, so `</script>` and `<!--`
 * cannot occur inside the block regardless of message content.
 *
 * @param {Array} messages - vfile messages (or plain objects with the same fields).
 * @returns {string} a `<script>` block, or '' when there is nothing to carry.
 */
export function diagnosticsScript(messages) {
  const list = (messages ?? []).map((m) => {
    // #574 (delivery-modes.md, channel 3): a message that carries an outside program's words keeps its kind, its line
    // and the program; its words, which name files by the paths the program opened, stay in the terminal.
    // Another place the words name is named by the document's name, as the record names the message's file (#1074). For
    // the duplicate id this is its reason as made; the record asks the one function, so each channel names its own.
    const o = { message: m.program ? `${m.program} warned while reading this file. The command prints what it said, unless it runs with --quiet.` : messageWords(m, messageFileName) };
    // The file by the name the document gives it, never the path the command was given (#574).
    const file = messageFileName(m);
    if (file) o.file = file;
    if (m.line != null) o.line = m.line;
    if (m.column != null) o.column = m.column;
    const kind = m.source ? (m.ruleId ? `${m.source}:${m.ruleId}` : m.source) : m.ruleId;
    if (kind) o.kind = kind;
    if (m.fatal) o.fatal = true;
    // A note (a message with no `fatal`, as `file.info` makes): shown as information, not as a warning (#944).
    else if (m.fatal == null) o.info = true;
    if (m.program) o.program = String(m.program);
    return o;
  });
  if (list.length === 0) return '';
  const json = JSON.stringify(list).replace(/</g, '\\u003c');
  return `<script data-enscribe-diagnostics>(function(d){for(var i=0;i<d.length;i++){var m=d[i],w=m.file?m.file+(m.line!=null?":"+m.line+(m.column!=null?":"+m.column:""):"")+" — ":"";(m.fatal?console.error:m.info?console.info:console.warn)("[enscribe] "+w+m.message+(m.kind?" ["+m.kind+"]":""))}})(${json})</script>\n`;
}
