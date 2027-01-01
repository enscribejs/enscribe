// Browser-side diagnostics routing (#402) — the live half of the reporting seam.
//
// The CLI surfaces file.messages through vfile-reporter + the emitted recap script
// (packages/cli/src/diagnostics.js). A live render has no terminal and emits no file,
// so its channel is the browser console: every public render façade routes the run's
// messages here when it completes. One line per message, with every provenance field
// the producer supplied — the same "[enscribe] file:line:col — message [kind]" shape
// the CLI's embedded recap script prints, so an author sees one format whether the
// document was rendered at build time or live.

import { messageFile } from '../../core/message-file.js';
import { recordEntry, recordLine, printRecord } from '../../core/console-record.js';

/** One console line for a vfile message: "[enscribe] file:line:col — message [kind]", the one line a built page's record
 *  prints too (core/console-record.js). The file is the one the message is about (core/message-file.js; #619): a
 *  chapter's or an included file's own, as the page read it. */
export function formatDiagnostic(m) {
  return recordLine(recordEntry(m, messageFile));
}

/**
 * Route a completed run's messages to the console with the one printer (core/console-record.js): console.error for a
 * fatal message, console.info for a note, console.warn otherwise. A no-op for a clean run. Returns the file for chaining.
 */
export function routeMessagesToConsole(file) {
  printRecord((file?.messages ?? []).map((m) => recordEntry(m, messageFile)), recordLine);
  return file;
}
