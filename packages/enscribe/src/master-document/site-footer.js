// A website's footer (notes/specs/master-document.md, the footer's line; #1052). Written once in the site's main file,
// `<footer src="footer.emd">`, it is the site's content, not a document: every page of the built site and of the live
// copy shows the blocks of its file inside `<footer class="enscribe-site-footer">`, with no page around them (no
// layout, no `<main>`, none of the head's assets). One function makes it for every surface (`makeFooter`; the design
// for one maker of a website, design-one-site-maker-1.md, step 1): the built site, the live copy and a one-file copy of
// a page each give it only how they read a file, how they write a link, and where a message goes. All find the file
// with `siteFooterSource`. The frame they put it in is `composeWebsiteShell`'s (website-nav-asset.js).

import { DEFAULT_PREFIXES } from '../core/xref-prefixes.js';
import { partNotRead, pathFromTheTop } from '../core/paths.js';
import { readFailureReason } from '../core/read-failure.js';
import { isEnscribeTag } from '../core/tag.js';
import { DIRECTIVES } from '../core/directives.js';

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

/** The directive a website's build reads as its footer. */
const FOOTER_TAGNAME = 'footer';
const FOOTER = DIRECTIVES[FOOTER_TAGNAME];

/**
 * The footer's file, as the site's main file names it: the setting of its `<footer>` that names its file, by the footer's
 * row in the table of directives (core/directives.js; shorthand-syntax.md, "Authoring directives"), or null when it has
 * none.
 * @param {Array<object>} masterChildren - the main file's top-level nodes, as the engine reads it
 * @returns {string|null}
 */
export function siteFooterSource(masterChildren) {
  const node = (masterChildren ?? []).find((n) => isEnscribeTag(n, FOOTER_TAGNAME) && n.kwargs?.[FOOTER.file]);
  return node ? String(node.kwargs[FOOTER.file]) : null;
}

// What belongs to a page and not to the site, found in a footer's blocks, and what becomes of it there (master-document.md,
// "What a footer holds"). Each is named once. A numbered thing is known by its address's prefix, from the engine's one
// list of them (xref-prefixes.js). A link to a page, a link to a file and a picture are not here: they work in a footer,
// rendered for each page's place (#1062).
const NUMBERED_ID = new RegExp(`\\bid="(?:${Object.keys(DEFAULT_PREFIXES).filter((p) => !['sec', 'note', 'chapter', 'app', 'part'].includes(p)).join('|')}):`);
const PAGE_PARTS = [
  { name: 'a heading', its: 'its heading', found: (h) => /<section\b[^>]*\bid="/.test(h), fate: "keeps an address a page can also have, and enters no page's contents list" },
  { name: 'a note', its: 'its note', found: (h) => /\bid="noteref-|<note-list\b/.test(h), fate: 'keeps an address a page can also have' },
  { name: 'a numbered figure, table, equation or statement', its: 'its numbered figure, table, equation or statement', found: (h) => NUMBERED_ID.test(h), fate: 'keeps an address a page can also have' },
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
 * footer names (`readText`, `readWith`), how it writes the links of the footer for where it stands (`finish`), and where
 * a message goes (`say`, `ran`). A reader with every file in hand makes the footer at once; one that must fetch them
 * makes a promise of it.
 * @param {object} o
 * @param {string} o.src - the footer's file, as the site's main file names it
 * @param {(src: string) => string|Promise<string>} o.readText - the footer's text; throws, or rejects, when it cannot be
 *   read
 * @param {(text: string) => object|Promise<object>} o.readWith - the one reading of that text (readPage, through the
 *   surface's reader): its run, `{ tree, file, proc }`
 * @param {(html: string, file: import('vfile').VFile) => string} o.finish - the footer's HTML with its links written for
 *   where it stands (`file.data` holds the run's own places)
 * @param {(sentence: string) => void} o.say - says a sentence of the footer not shown (its kind: FOOTER_NOT_SHOWN), on
 *   the record of whoever speaks of the footer
 * @param {(file: import('vfile').VFile, made: boolean) => void} o.ran - given the footer's run once it has run, whether
 *   or not its footer could be made from it (`made`): the surface says its messages as it says a run's (what the
 *   footer holds of a page is among them), and does what else it does with a run that made its footer (the built site
 *   copies the pictures it shows)
 * @returns {string|Promise<string>} the footer's HTML, or its marker
 */
export function makeFooter({ src, readText, readWith, finish, say, ran }) {
  const notShown = (why) => { say(footerNotShown(src, why)); return FOOTER_ERROR_HTML; };
  const notRead = notAFooterFile(src);
  if (notRead) return notShown(notRead);
  return whenIn(() => readText(src), (text) => whenIn(() => readWith(text), (run) => {
    let footer = null;
    try {
      footer = siteFooter(finish(String(run.proc.stringify(run.tree, run.file)), run.file));
      if (footer.said) run.file.message(footer.said, undefined, 'footer:holds-a-page-part');
    } finally {
      ran(run.file, footer !== null);   // its messages are said whether or not its footer was made
    }
    return footer.html;
  }, (err) => notShown(`failed to render: ${err?.message ?? err}`)), (err) => notShown(readFailureReason(err)));
}

/**
 * The footer, from its file as the engine renders it alone (a whole document: a layout, a `<main>`, the head's
 * assets): the blocks of the document, inside `<footer class="enscribe-site-footer">`, with nothing of the page around
 * them. And, when the footer holds what belongs to a page, one line that says so, which makeFooter says on the footer's
 * own run (`footer:holds-a-page-part`).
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
      + `${found.map((p) => `${p.its} ${p.fate}`).join('; ')} (a footer holds what a page's words hold: text, links and pictures)`;
  }
  return { html: `<footer class="enscribe-site-footer">${inner}</footer>`, said };
}
