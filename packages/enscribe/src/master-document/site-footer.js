// A website's footer (notes/specs/master-document.md, the footer's line; #1052). Written once in the site's main file,
// `<footer src="footer.emd">`, it is the site's content, not a document: every page of the built site and of the live
// copy shows the blocks of its file inside `<footer class="enscribe-site-footer">`, with no page around them (no
// layout, no `<main>`, none of the head's assets). One function makes it for every surface (`makeFooter`; the design
// for one maker of a website, design-one-site-maker-1.md, step 1): the built site, the live copy and a one-file copy of
// a page each give it only how they read a file, how they write a link, and where a message goes. All find the file
// with `siteFooterSource`. The frame they put it in is `composeWebsiteShell`'s (website-nav-asset.js).

import { partNotRead, pathFromTheTop } from '../core/paths.js';
import { ENSCRIBE_WRITTEN_TREE, ENSCRIBE_PAGE_DIAGRAMS } from '../core/file-data-keys.js';
import { discover } from '../core/walkers/discover.js';
import { NUMBERED_TAGNAMES } from '../interpreter/plugins/numbering.js';
import { SECTION_TAGNAMES } from '../interpreter/lib/section-kinds.js';
import { writePage } from '../interpreter/lib/page-writer.js';
import { readFailureReason } from '../core/read-failure.js';

/** What a footer that is not shown shows in its place, on every surface (website.md; #405): one the site does not
 *  read, or whose file is not there, cannot be read or fails to render. */
export const FOOTER_ERROR_HTML = '<div class="enscribe-footer-error" role="alert">⚠ footer failed to load</div>';

/**
 * The footer's folder as the main file names it ('' at the site's top, `parts/` for `parts/footer.emd`): where its names
 * are read, and where both shells hold its files (#1062). One answer, for the built site, the live copy and the live
 * folder's build.
 * @param {string} src - the footer's `src`
 * @returns {string}
 */
export function footerFolderOf(src) {
  return String(src).replace(/^\/+/, '').replace(/^(?:\.\/)+/, '').replace(/[^/]*$/, '');
}

/**
 * The footer's file, as the site's main file names it: the `src` of its `<footer>`, or null when it has none.
 * @param {Array<object>} masterChildren - the main file's top-level nodes, as the engine reads it
 * @returns {string|null}
 */
export function siteFooterSource(masterChildren) {
  const node = (masterChildren ?? []).find((n) => n?.type === 'enscribeTag' && n.tagname === 'footer' && n.kwargs?.src);
  return node ? String(node.kwargs.src) : null;
}

// What belongs to a page and not to the site, found in a footer, and what becomes of it there (master-document.md, "What a
// footer holds"). Each is named once, and asked of the footer's trees where it stands (design-page-from-its-own-tree-1.md,
// step 5): a heading is a section the footer's words make, at any of its levels; a note is a note's marker; a numbered
// figure, table, equation or statement is one of the things the numbering counts (NUMBERED_TAGNAMES) that has an
// address, whatever the address is (`#logo` as `#fig:logo`); a diagram is a kind of diagram its compile found. A link to
// a page, a link to a file and a picture are not here: they work in a footer, rendered for each page's place (#1062).
const PAGE_PARTS = [
  { name: 'a heading', its: 'its heading', tags: SECTION_TAGNAMES, fate: "keeps an address a page can also have, and enters no page's contents list" },
  { name: 'a note', its: 'its note', tags: ['__note-marker'], fate: 'keeps an address a page can also have' },
  { name: 'a numbered figure, table, equation or statement', its: 'its numbered figure, table, equation or statement', tags: [...NUMBERED_TAGNAMES.keys()], addressed: true, fate: 'keeps an address a page can also have' },
  { name: 'a diagram', its: 'its diagram', drawn: true, fate: 'is drawn only on a page that draws a diagram of its kind' },
];

/** What of PAGE_PARTS a footer holds: its run's numbered tree walked once, and the kinds of diagram its compile found. */
function pagePartsIn(tree, file) {
  const found = new Set();
  const visitors = new Map();
  for (const part of PAGE_PARTS) {
    for (const tag of part.tags ?? []) visitors.set(tag, (node) => { if (!part.addressed || node.id) found.add(part); });
  }
  discover(tree, visitors);
  if ((file.data[ENSCRIBE_PAGE_DIAGRAMS] ?? []).length > 0) found.add(PAGE_PARTS.find((part) => part.drawn));
  return PAGE_PARTS.filter((part) => found.has(part));
}

/** The outermost `<article>` of a written tree, or null. */
function articleOf(node) {
  for (const child of node?.children ?? []) {
    if (child.type !== 'element') continue;
    if (child.tagName === 'article') return child;
    const found = articleOf(child);
    if (found) return found;
  }
  return null;
}

/** Why a footer whose file stands outside the site's folder is not read (master-document.md, the footer's line). */
export const FOOTER_OUTSIDE_THE_SITE = "its file stands outside the site's folder";

/**
 * Why the main file's footer is not read, or null. The footer is a part of the site, so it asks what every part asks
 * (partNotRead, core/paths.js; master-document.md, "A part is a file of the project", "A part's name names a file";
 * #1050, #1072): a web address is not read, and neither is a name that names no file. And a website reads its files
 * from its own folder, its footer as its pages: a name that climbs out of the folder of the main file, which is the
 * site's, is not read either (`../footer.emd`). The built site, the live copy, a one-file copy and the live folder's
 * build then show the footer's marker and say why.
 * @param {string} src
 * @returns {string|null}
 */
export function notAFooterFile(src) {
  const notRead = partNotRead(src);
  if (notRead) return notRead;
  return pathFromTheTop(src, '').startsWith('../') ? FOOTER_OUTSIDE_THE_SITE : null;
}

/**
 * The one sentence for a footer that is not shown, on every surface, whatever the reason: the rule's for a name the
 * site does not read, the reader's for a file it could not read, the run's for one that failed to render.
 * @param {string} src - the footer's file, as the site's main file names it
 * @param {string} why
 * @returns {string}
 */
export function footerNotShown(src, why) {
  return `<footer src="${src}">: ${why} — every page shows the footer's marker`;
}

/** The kind of that sentence, on whichever record says it: `footer:not-shown`. */
export const FOOTER_NOT_SHOWN = 'footer:not-shown';

// A value, or a promise of it: `next` is given it at once when it is in hand, or when it comes; what `get` or `next`
// throws, or rejects with, goes to `fail`. So one making serves a reader that has every file in hand (the disk) and one
// that must fetch them first, as the one reading does (readFetching, read-page.js).
function whenIn(get, next, fail) {
  const step = (value) => { try { return next(value); } catch (err) { return fail(err); } };
  let got;
  try { got = get(); } catch (err) { return fail(err); }
  return got !== null && typeof got?.then === 'function' ? got.then(step, fail) : step(got);
}

/**
 * The site's footer, made once for every surface (master-document.md, the footer's line): the built site, the live copy
 * and a one-file copy of a page. Each gives only what is its own: how it reads the footer's file and the files the
 * footer names (`readText`, `readWith`, whose run's data writes the footer's links for where it stands, on its tree:
 * siteLinks), and where a message goes (`say`, `ran`). A reader with every file in hand makes the footer at once; one that must fetch them
 * makes a promise of it.
 * @param {object} o
 * @param {string} o.src - the footer's file, as the site's main file names it
 * @param {(src: string) => string|Promise<string>} o.readText - the footer's text; throws, or rejects, when it cannot be
 *   read
 * @param {(text: string) => object|Promise<object>} o.readWith - the one reading of that text (readPage, through the
 *   surface's reader): its run, `{ tree, file, proc }`
 * @param {(sentence: string) => void} o.say - says a sentence of the footer not shown (its kind: FOOTER_NOT_SHOWN), on
 *   the record of whoever speaks of the footer
 * @param {(file: import('vfile').VFile, made: boolean) => void} o.ran - given the footer's run once it has run, whether
 *   or not its footer could be made from it (`made`): the surface says its messages as it says a run's (what the
 *   footer holds of a page is among them), and does what else it does with a run that made its footer (the built site
 *   copies the pictures it shows)
 * @returns {string|Promise<string>} the footer's HTML, or its marker
 */
export function makeFooter({ src, readText, readWith, say, ran }) {
  const notShown = (why) => { say(footerNotShown(src, why)); return FOOTER_ERROR_HTML; };
  const notRead = notAFooterFile(src);
  if (notRead) return notShown(notRead);
  return whenIn(() => readText(src), (text) => whenIn(() => readWith(text), (run) => {
    let footer = null;
    try {
      footer = footerOf(run);
      if (footer.said) run.file.message(footer.said, undefined, 'footer:holds-a-page-part');
    } finally {
      ran(run.file, footer !== null);   // its messages are said whether or not its footer was made
    }
    return footer.html;
  }, (err) => notShown(`failed to render: ${err?.message ?? err}`)), (err) => notShown(readFailureReason(err)));
}

/**
 * The footer, from the one compile of its file, as the engine renders it alone (a whole document: a layout, a `<main>`,
 * the head's assets), asked of its trees (design-page-from-its-own-tree-1.md, step 5): the blocks of the document, the
 * written tree's article's, written with the compiler's own writer, inside `<footer class="enscribe-site-footer">`, with
 * nothing of the page around them. And, when the footer holds what belongs to a page, asked of the tree its run numbered,
 * one line that says so, which makeFooter says on the footer's own run (`footer:holds-a-page-part`).
 * @param {{ proc: object, tree: object, file: import('vfile').VFile }} run - the footer's run (readPage)
 * @returns {{ html: string, said: string|null }}
 */
export function footerOf({ proc, tree, file }) {
  const asked = {};
  file.data[ENSCRIBE_WRITTEN_TREE] = asked;   // the compiler gives the tree it writes (render-chapter.js, pageTree)
  try {
    proc.stringify(tree, file);
  } finally {
    delete file.data[ENSCRIBE_WRITTEN_TREE];
  }
  const article = articleOf(asked.tree);
  if (article === null) {
    return { html: '<footer class="enscribe-site-footer"></footer>', said: "the site's footer file renders no article (it is a book, say): the footer shows nothing" };
  }
  const inner = writePage({ type: 'root', children: article.children }).trim();
  const found = pagePartsIn(tree, file);
  let said = null;
  if (found.length) {
    const names = found.map((p) => p.name);
    const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
    said = `the site's footer holds ${list}, which belong to a page: the footer stands outside every page, so `
      + `${found.map((p) => `${p.its} ${p.fate}`).join('; ')} (a footer holds what a page's words hold: text, links and pictures)`;
  }
  return { html: `<footer class="enscribe-site-footer">${inner}</footer>`, said };
}
