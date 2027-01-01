// The ONE book-navigation config reader (relocated here in #454 so the COMPILER can share it).
//
// resolveBookNavConfig reads the book-nav `<config>` family (chapter-nav, chapter-nav-depth,
// page-navigation, cover, back-to-top, on-this-page, split-by) into the plain object all three book
// renderers gate their chrome on: the separate-pages publisher (publish-pages.js), the live app-shell
// (live-book.js), AND the compiler's single-scroll interface (index.js injectToc → lib/toc.js
// applyBookToc). It used to live in master-document/book-scaffold.js, but book-scaffold imports from
// interpreter/lib/toc.js — so the compiler importing it from there would be a cycle. It lives at the
// interpreter/lib layer (its dep — the one reader of settings, settingAt — lives here too), and
// book-scaffold RE-EXPORTS it so publish-pages/live-book keep their existing imports unchanged.
//
// One reader, three surfaces: a book-nav key added here (or its default) reaches every book shape at
// once — the #454 fix that ended the compiler's single-page path silently ignoring chapter-nav /
// chapter-nav-depth / page-navigation while the other two shapes honored them.
//
// Authority: notes/specs/book-navigation.md.

import { readSettingBool, settingAt } from './config-helpers.js';

const SPLIT_BY_VALUES = new Set(['chapter', 'section', 'none']);
// #459 part 1: the two nav-placement enums. A bad value never reaches here: config discovery warns
// and leaves it out of the map (#529), so the default side applies; the default sides
// (rail left, on-this-page right) reproduce today's layout, so a book that sets neither is byte-stable.
const NAV_SIDE_VALUES = new Set(['left', 'right']);
const readNavSide = (file, key, dflt) => {
  const v = settingAt(file, key) ?? dflt;
  return NAV_SIDE_VALUES.has(v) ? v : dflt;
};

/**
 * Resolve the book-navigation settings from a numbered book's VFile (the config map populated by
 * config-discovery in the shared pipeline). Returns the plain object both the static and live book
 * renderers gate their chrome on. Only split-by=chapter is built; section is accepted but deferred.
 *
 * @param {object} file - the run's file, whose settings the one reader reads (settingAt)
 * @param {object} [o]
 * @param {boolean} [o.paginated=true] - whether the CONSUMING surface paginates the book into pages/
 *   routes. The separate-pages and live surfaces do (default), so a deferred split-by=section|none
 *   warns. The single-scroll surface (--single-page) does NOT paginate — it IS split-by=none (the whole
 *   book on one scroll) — so it passes `paginated:false` to suppress a warning that would be false there
 *   (#454; reconciles book-navigation.md's "split-by=none deferred" note with the single-page render).
 * @returns {{chapterNav:boolean, chapterNavDepth:number, chapterNavSide:string,
 *           pageNavigation:boolean, oneChapterAtATime:boolean, cover:boolean, backToTop:boolean, onThisPage:boolean,
 *           onThisPageSide:string, combined:boolean, wide:boolean, splitBy:string}}
 */
export function resolveBookNavConfig(file, { paginated = true } = {}) {
  const depthRaw = parseInt(settingAt(file, 'chapter-nav-depth'), 10);
  const chapterNavDepth = Number.isFinite(depthRaw) && depthRaw >= 1 ? depthRaw : 1;

  let splitBy = settingAt(file, 'split-by') ?? 'chapter';
  if (!SPLIT_BY_VALUES.has(splitBy)) splitBy = 'chapter';
  if (paginated && splitBy !== 'chapter' && typeof file?.message === 'function') {
    // #454: split-by=none IS built — it is exactly what `build --single-page` renders (the whole book
    // on one scroll) — so on a PAGINATED surface it isn't "not built", it's the wrong surface: point
    // the author at --single-page rather than claiming the feature is missing. split-by=section is the
    // one still genuinely deferred. Both fall back to the implemented chapter unit on this surface; one
    // message id ('split-by-deferred') keys the whole "split-by not honored here → using chapter" family.
    const detail = splitBy === 'none'
      ? 'split-by=none makes the whole book one file — build it with `enscribe build --single-page`, which shows one chapter ' +
        'at a time (`-one-chapter-at-a-time` gives one scroll); this paginated build renders split-by=chapter (the implemented pagination unit).'
      : `split-by=${splitBy} is named in notes/specs/book-navigation.md but not yet built; ` +
        'rendering split-by=chapter (the implemented pagination unit).';
    file.message(detail, undefined, 'book-navigation:split-by-deferred');
  }

  return {
    chapterNav:     readSettingBool(file, 'chapter-nav', null, true),
    chapterNavDepth,
    chapterNavSide: readNavSide(file, 'chapter-nav-side', 'left'),   // #459 part 1
    pageNavigation: readSettingBool(file, 'page-navigation', null, true),
    // A book written as one file shows one chapter at a time, and its arrows, by this setting (book-navigation.md, "A
    // book built as one file"); a book built as pages has one chapter on each page.
    oneChapterAtATime: readSettingBool(file, 'one-chapter-at-a-time', null, true),
    cover:          readSettingBool(file, 'cover', null, true),
    backToTop:      readSettingBool(file, 'back-to-top', null, false),
    onThisPage:     readSettingBool(file, 'on-this-page', null, true),
    onThisPageSide: readNavSide(file, 'on-this-page-side', 'right'),   // #459 part 1
    combined:       readSettingBool(file, 'combined-nav', null, false),   // #459 part 2
    // The book's text also takes each margin no list and no note uses, on every page (page-columns.md, "The text's
    // width"). Not navigation, but the book's page composer reads its settings here, as it reads the lists' sides. The
    // book's main file says it, else the website the book is a page of.
    wide:           readSettingBool(file, 'wide', null, false),   // on a page of a website, its website's too
    splitBy,
  };
}
