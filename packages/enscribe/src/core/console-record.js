// A run's record printed to a browser's console (delivery-modes.md, "Diagnostics", channel 3, "One printer in a
// browser"; review 4, row 15-D): one maker of an entry, one line for a message, one printer, and one rule for a
// message's level. A built page carries the text of `printRecord` and `recordLine` in its recap script
// (packages/cli/src/diagnostics.js), and a live page calls them (interpreter/lib/diagnostics-format.js), so a message
// prints the same line, at the same level, on a built page and a live one.

import { messageWords } from './message-file.js';

/**
 * A message's level on a console, the one rule, as the terminal labels it `error`, `info` and `warning`: 'error' for a
 * fatal message, 'info' for a note (a message with no `fatal`, as `file.info` makes it), 'warn' otherwise.
 * @param {object} m - a vfile message (or a plain object with `fatal`)
 * @returns {'error'|'info'|'warn'}
 */
export const consoleLevel = (m) => (m?.fatal ? 'error' : m?.fatal == null ? 'info' : 'warn');

/**
 * A message's kind, as its line writes it in brackets: `source:ruleId`, else the one of the two it has, else none.
 * @param {object} m - a vfile message
 * @returns {string|undefined}
 */
export const recordKind = (m) => (m?.source ? (m.ruleId ? `${m.source}:${m.ruleId}` : m.source) : m?.ruleId ?? undefined);

/**
 * A message as an entry of a record (delivery-modes.md, channel 3): its words, the file it is about as the channel names
 * it (`nameOf`: a built page's record by the name the document gives it, messageFileName; a live page as it read it,
 * messageFile), its line and column, its kind, and its level, as `fatal` or `info`. A message that carries an outside
 * program's words names the program in their place (#574).
 * @param {object} m - a vfile message (or a plain object with the same fields)
 * @param {(message: object) => string|undefined} nameOf - the channel's namer of the file a message is about
 * @returns {{ message: string, file?: string, line?: number, column?: number, kind?: string, fatal?: true, info?: true, program?: string }}
 */
export function recordEntry(m, nameOf) {
  const entry = { message: m.program ? `${m.program} warned while reading this file. The command prints what it said, unless it runs with --quiet.` : messageWords(m, nameOf) };
  const file = nameOf(m);
  if (file) entry.file = file;
  if (m.line != null) entry.line = m.line;
  if (m.column != null) entry.column = m.column;
  const kind = recordKind(m);
  if (kind) entry.kind = kind;
  const level = consoleLevel(m);
  if (level === 'error') entry.fatal = true;
  else if (level === 'info') entry.info = true;
  if (m.program) entry.program = String(m.program);
  return entry;
}

/**
 * An entry's line: "[enscribe] file:line:col — message [kind]". It names nothing outside itself: a built page carries
 * its text (printRecord).
 * @param {{ message: string, file?: string, line?: number, column?: number, kind?: string }} e
 * @returns {string}
 */
export function recordLine(e) {
  const where = e.file ? `${e.file}${e.line != null ? `:${e.line}${e.column != null ? `:${e.column}` : ''}` : ''} — ` : '';
  return `[enscribe] ${where}${e.message}${e.kind ? ` [${e.kind}]` : ''}`;
}

/**
 * Print a record's entries to the console, each at its level: console.error for an error, console.info for a note,
 * console.warn otherwise. It names nothing outside itself but the console and `lineOf` (recordLine): a built page
 * carries its text in its recap script, so it must stay so.
 * @param {Array<object>} entries - recordEntry's
 * @param {(entry: object) => string} lineOf - recordLine
 */
export function printRecord(entries, lineOf) {
  for (const e of entries) (e.fatal ? console.error : e.info ? console.info : console.warn)(lineOf(e));
}
