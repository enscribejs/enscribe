// A website's footer (notes/specs/master-document.md, the footer's line; #1052). Written once in the site's main file,
// `<footer src="footer.emd">`, it is the site's content, not a document: every page of the built site and of the live
// copy shows the blocks of its file inside `<footer class="enscribe-site-footer">`, with no page around them (no
// layout, no `<main>`, none of the head's assets). Both shells render the file with the engine as it renders any file
// alone, and make the footer from that with `siteFooter`; both find the file with `siteFooterSource`. The frame they put
// it in is `composeWebsiteShell`'s (website-nav-asset.js).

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
// holds"). Each is named once, in the order a reader meets them.
const PAGE_PARTS = [
  { name: 'a heading', found: /<section\b[^>]*\bid=|<h[1-6]\b/, keeps: 'address' },
  { name: 'a note', found: /\bid="noteref-|<note-list\b/, keeps: 'address' },
  { name: 'a numbered figure, table or equation', found: /\bid="(fig|tbl|tab|eq|lst):/, keeps: 'address' },
  { name: 'a link to a page by its name', found: /\bdata-page-slug=/, goes: 'goes nowhere' },
  { name: 'a picture', found: /<img\b/, goes: 'is not copied beside the pages' },
];

/** The inside of the outermost `<article>` of `html`: the document's blocks and, after them, its notes. */
function articleInner(html) {
  let start = -1;
  let depth = 0;
  for (const m of html.matchAll(/<(\/?)article\b[^>]*>/g)) {
    if (!m[1]) { if (depth++ === 0) start = m.index + m[0].length; }
    else if (--depth === 0 && start >= 0) return html.slice(start, m.index);
  }
  return html;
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
  const inner = articleInner(String(html)).trim();
  const found = PAGE_PARTS.filter((p) => p.found.test(inner));
  let said = null;
  if (found.length) {
    const names = found.map((p) => p.name);
    const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
    const keeps = found.filter((p) => p.keeps).map((p) => p.name.replace(/^an? /, ''));
    const fates = [
      ...(keeps.length ? [`${keeps.length === 1 ? `the ${keeps[0]} keeps an address` : `the ${keeps.join(' and the ')} keep addresses`} a page can also have, and enters no page's contents list`] : []),
      ...found.filter((p) => p.goes).map((p) => `${p.name.replace(/^an? /, 'the ')} ${p.goes}`),
    ];
    said = `the site's footer holds ${list}, which belong to a page: the footer stands outside every page, so ${fates.join('; ')} (a footer holds text and links to web addresses)`;
  }
  return { html: `<footer class="enscribe-site-footer">${inner}</footer>`, said };
}
