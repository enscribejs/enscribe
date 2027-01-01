// Self-saving single-file document (#351) — serialize the edited source back into the single-file
// vessel and write it out.
//
// The single-file vessel (emitSingleFileShell, delivery-modes.md §Single-file) embeds its `.emd` in a
// `<template id="enscribe-source">` and self-renders from it at mount (`.content.textContent`). SAVE
// completes the one explicitly-marked gap ("edits are preview-only, no save"): it reuses that EXACT
// vessel structure — take a copy of the page's tree (the document as loaded, kept before mount mutated the
// DOM), set ONLY the `<template>`'s content to the edited source, and write the result.
// So the saved file is the original vessel with a new embedded source: it preserves the vessel's
// asset-delivery mode (inlined stays inlined, CDN stays CDN) and self-renders when reopened — no
// re-build, no re-render. This is NOT a new format or a new editor; it serializes specced machinery.

import { titleName } from '../interpreter/lib/slugs.js';

/**
 * Produce the saved single-file HTML: a copy of the page's tree as it was loaded (`pristine`, the document's root kept
 * before mount changed the DOM) with its embedded source set to `editedSource`, then written. The source's carrier is
 * found by its place in the tree, the one `<template id="enscribe-source">` element emitSingleFileShell writes; words
 * that only name it (a comment in the head, the engine's own text in an inlined script) are no element and are not
 * found (design-page-from-its-own-tree-1.md, step 7). The template holds the source as its one text: written, the text
 * is escaped, so the saved `<template>` round-trips back to the exact edited source via `.content.textContent` on reopen,
 * and `editedSource` containing `</template>`, `<` or `&` cannot end the template early. Nothing else of the page
 * changes: its delivery of the engine and its styles stays as loaded.
 *
 * @param {Element} pristine - the page's root element as loaded (`document.documentElement.cloneNode(true)`, taken
 *   before mount), which this leaves as it is
 * @param {string} editedSource - the edited `.emd` source to embed.
 * @returns {string} the saved self-contained HTML.
 */
export function serializeSavedFile(pristine, editedSource) {
  const page = pristine.cloneNode(true);
  const carrier = page.querySelector('template#enscribe-source');
  if (!carrier) {
    throw new Error('serializeSavedFile: no <template id="enscribe-source"> in the vessel (not a single-file document?)');
  }
  carrier.content.replaceChildren(carrier.ownerDocument.createTextNode(editedSource));
  return `<!DOCTYPE html>\n${page.outerHTML}`;
}

/**
 * The name Save suggests (the download name and the save-picker's suggested name): the page's own file
 * name, from its address, so the reader replaces the file they opened (#626; delivery-modes.md
 * §Mode: Single-file); else the name the one rule of a page's name makes of the document's title, cut as every name
 * made from a title is (titleName; website.md, "What a slug keeps" and "How long a name made from a title may be";
 * replies 39-80, 127), or a default when the title gives none.
 *
 * @param {string} [title] - the document title (e.g. `document.title`).
 * @param {string} [address] - the page's own address (e.g. `location.href`).
 * @returns {string} a `.html` filename.
 */
export function suggestedFileName(title, address = '') {
  const own = pageFileName(address);
  if (own) return own;
  return `${titleName(title).name || 'enscribe-document'}.html`;
}

/**
 * Write the saved HTML out — progressive enhancement, both paths, feature-detected (never hard-fails
 * where the File System Access API is absent):
 *   - PRIMARY (File System Access API — Chromium/Edge): the true self-saving experience. With a handle
 *     already held (a prior save this session), overwrite that file IN PLACE — no prompt. On the first
 *     save, a save picker chooses the target; the chosen handle is RETURNED so the caller can persist
 *     it and overwrite in place next time.
 *   - FALLBACK (Firefox/Safari and any non-secure context): download a fresh self-contained HTML file.
 *
 * @param {string} html - the saved single-file HTML (from `serializeSavedFile`).
 * @param {object} [opts]
 * @param {FileSystemFileHandle|null} [opts.fileHandle] - a handle from a prior save → overwrite in place.
 * @param {string} [opts.suggestedName] - the picker's suggested / download filename.
 * @returns {Promise<{method:'fsa'|'download'|'cancelled', handle?:object}>} how it wrote, and the FSA handle to persist;
 *   `cancelled` when the reader closed the save picker, which wrote nothing and is no failure. Any other error is thrown:
 *   the caller says it (#1111). Only the picker's own AbortError is a cancel, so one from writing the file is a failure.
 */
export async function writeSavedFile(html, { fileHandle = null, suggestedName = 'enscribe-document.html' } = {}) {
  // In-place overwrite: we already hold the target's handle from an earlier save this session.
  if (fileHandle && typeof fileHandle.createWritable === 'function') {
    const writable = await fileHandle.createWritable();
    await writable.write(html);
    await writable.close();
    return { method: 'fsa', handle: fileHandle };
  }
  // First save via the File System Access API: pick a target, then persist the handle for in-place saves.
  if (typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function') {
    let handle;
    try {
      handle = await window.showSaveFilePicker({
        suggestedName,
        types: [{ description: 'Enscribe self-contained document', accept: { 'text/html': ['.html', '.htm'] } }],
      });
    } catch (err) {
      if (err && err.name === 'AbortError') return { method: 'cancelled' };
      throw err;
    }
    const writable = await handle.createWritable();
    await writable.write(html);
    await writable.close();
    return { method: 'fsa', handle };
  }
  // Universal fallback: download a fresh self-contained artifact (a new file each time).
  const blob = new Blob([html], { type: 'text/html' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = suggestedName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return { method: 'download' };
}

/** The last part of a page's address when it names an HTML file (`paper.html`), else ''. */
function pageFileName(address) {
  let path;
  try { path = new URL(String(address)).pathname; } catch { return ''; }
  let last = path.slice(path.lastIndexOf('/') + 1);
  try { last = decodeURIComponent(last); } catch { /* a stray % stays as written */ }
  return /\.html?$/i.test(last) ? last : '';
}
