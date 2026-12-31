// Chapter-navigation client script (Phase 8 Slice 3).
//
// OPT-IN paging view. As of Slice C, the book + ToC DEFAULT is the one-scroll
// reading interface (left chapter rail, per-chapter prev/next, right "on this
// page" rail — built statically in lib/toc.js); this paging script is injected
// ONLY when `chapterNav: true` is passed explicitly (index.js). It is the
// "single-chapter-at-a-time" alternative, not the book default.
//
// The program is page-parts/chapter-nav.js (page-parts.js reads it, in Node and in the browser bundle);
// chapterNavJs fills it with isPlainClick's source, which the live router imports (plain-click.js), so the two cannot differ.
//
// It is a progressive enhancement: if it never runs, the book renders as one
// long page. When it runs it shows one <book-part> (a chapter, a preface, an appendix) at a time, with the ToC as
// the chapter selector, ←/→ keys, URL-hash deep links (with working
// back/forward), and a "show whole book" toggle. Cross-chapter links (a <xref>
// in one chapter pointing at a figure in another) work: any in-page link
// reveals its target's chapter before scrolling. The chapter shown keeps its own
// prev/next links, which the build writes at its foot (lib/toc.js, chapterLink;
// `page-navigation`): this script adds none of its own, so they name each
// chapter as every list does (book-navigation.md, "The opt-in paging view"; #996).
//
// Highlighting the active chapter in the ToC is left to the scroll-spy script
// (the SOLE highlighter, #20 / Slice C) — this script no longer writes its own
// `.active`/aria-current onto ToC links, so the two never compete.

import { isPlainClick } from './plain-click.js';
import { pagePart } from './page-parts.js';

// The place in the program for isPlainClick: a program with none, or with two, is an error, not a program without it.
const PLAIN_CLICK_PLACE = '/* isPlainClick */ null';

/** The chapter-navigation program, filled with isPlainClick. */
export function chapterNavJs() {
  const js = pagePart('chapter-nav.js');
  if (js.split(PLAIN_CLICK_PLACE).length !== 2) throw new Error(`chapter-nav.js: no single "${PLAIN_CLICK_PLACE}" to fill with isPlainClick`);
  return js.replace(PLAIN_CLICK_PLACE, () => isPlainClick.toString());
}
