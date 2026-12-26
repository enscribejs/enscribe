// A website's footer (notes/specs/master-document.md, the footer's line; #1052). Written once in the site's main file,
// `<footer src="footer.emd">`, it is the site's content, not a document: every page of the built site and of the live
// copy shows the blocks of its file inside `<footer class="enscribe-site-footer">`, with no page around them (no
// layout, no `<main>`, none of the head's assets). Both shells render the file with the engine as it renders any file
// alone, and make the footer from that with `siteFooter`; both find the file with `siteFooterSource`. The frame they put
// it in is `composeWebsiteShell`'s (website-nav-asset.js).

import { DEFAULT_PREFIXES } from '../core/xref-prefixes.js';
import { namesAFile } from '../core/paths.js';
import { isWebAddress, webAddressAnswer, PART_NOT_READ } from '../core/web-address.js';

/** What a footer whose file could not be read shows in its place, on both shells (website.md; #405). */
export const FOOTER_ERROR_HTML = '<div class="enscribe-footer-error" role="alert">⚠ footer failed to load</div>';

/**
 * The footer's file, as the site's main file names it: the `src` of its `<footer>`, or null when it has none.
 * @param {Array<object>} masterChildren - the main file's top-level nodes, as the engine reads it
 * @returns {string|null}
 */
export function siteFooterSource(masterChildren) {
  const node = (masterChildren ?? []).find((n) => n?.type === 'enscribeTag' && n.tagname === 'footer' && n.kwargs?.src);
  return node ? String(node.kwargs.src) : null;
}

// What belongs to a page, found in a footer's blocks, and what becomes of it there (master-document.md, "What a footer
// holds"). Each is named once. A numbered thing is known by its address's prefix, from the engine's one list of them
// (xref-prefixes.js); a file by its name, as every name is told from a web address (paths.js, namesAFile).
const NUMBERED_ID = new RegExp(`\\bid="(?:${Object.keys(DEFAULT_PREFIXES).filter((p) => !['sec', 'note', 'chapter', 'app', 'part'].includes(p)).join('|')}):`);
const PAGE_PARTS = [
  { name: 'a heading', its: 'its heading', found: (h) => /<section\b[^>]*\bid="/.test(h), fate: "keeps an address a page can also have, and enters no page's contents list" },
  { name: 'a note', its: 'its note', found: (h) => /\bid="noteref-|<note-list\b/.test(h), fate: 'keeps an address a page can also have' },
  { name: 'a numbered figure, table, equation or statement', its: 'its numbered figure, table, equation or statement', found: (h) => NUMBERED_ID.test(h), fate: 'keeps an address a page can also have' },
  // A link to a page by its name: resolved (data-page-slug), or, where the footer's run gives it no address, as written.
  { name: 'a link to a page by its name', its: 'its link to a page', found: (h) => /\sdata-page-slug="|\shref="\{/.test(h), fate: 'goes nowhere' },
  // A name written in braces is a page's name the footer's run gave no address (the line above), not a file's.
  { name: 'a picture or a link to a file', its: 'its picture or link to a file', found: (h) => [...h.matchAll(/\s(?:src|href)="([^"]*)"/g)].some((m) => !m[1].startsWith('{') && namesAFile(m[1])),
    fate: "is not copied with the footer, and its address is right only on the site's top page" },
  { name: 'a diagram', its: 'its diagram', found: (h) => /\sdata-enscribe-dsl="/.test(h), fate: 'is drawn only on a page that draws a diagram of its kind' },
];

/** The inside of the outermost `<article>` of `html`: the document's blocks and, after them, its notes; null when it
 *  renders no article (a book, say). */
function articleInner(html) {
  let start = -1;
  let depth = 0;
  for (const m of html.matchAll(/<(\/?)article\b[^>]*>/g)) {
    if (!m[1]) { if (depth++ === 0) start = m.index + m[0].length; }
    else if (--depth === 0 && start >= 0) return html.slice(start, m.index);
  }
  return null;
}

/**
 * Why the main file's footer is not read, or null. The footer is a part of the site, and a part named by a web address
 * is not read from the web: the one answer every reader asks (webAddressAnswer; master-document.md, "A part is a file of
 * the project"; #1050), and the rule's own sentence. The built site, the live copy and the live folder's build then
 * show the footer's marker and say it.
 * @param {string} src
 * @returns {string|null}
 */
export function notAFooterFile(src) {
  return isWebAddress(src) && webAddressAnswer('part') === 'refused' ? PART_NOT_READ : null;
}

/**
 * The footer, from its file as the engine renders it alone (a whole document: a layout, a `<main>`, the head's
 * assets): the blocks of the document, inside `<footer class="enscribe-site-footer">`, with nothing of the page around
 * them. And, when the footer holds what belongs to a page, one line that says so, for the shell to report as it reports
 * its runs (the built site's warnings, the live copy's console).
 * @param {string} html - the footer's file, rendered alone
 * @returns {{ html: string, said: string|null }}
 */
export function siteFooter(html) {
  const article = articleInner(String(html));
  if (article === null) {
    return { html: '<footer class="enscribe-site-footer"></footer>', said: "the site's footer file renders no article (it is a book, say): the footer shows nothing" };
  }
  const inner = article.trim();
  const found = PAGE_PARTS.filter((p) => p.found(inner));
  let said = null;
  if (found.length) {
    const names = found.map((p) => p.name);
    const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
    said = `the site's footer holds ${list}, which belong to a page: the footer stands outside every page, so `
      + `${found.map((p) => `${p.its} ${p.fate}`).join('; ')} (a footer holds text and links to web addresses)`;
  }
  return { html: `<footer class="enscribe-site-footer">${inner}</footer>`, said };
}
