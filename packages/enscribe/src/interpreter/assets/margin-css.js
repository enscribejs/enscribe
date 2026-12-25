// #33 / #333: margin-column CSS — margin notes (relocated numbered notes: `note-position=margin` for every note, or
// per-note `<note position=margin>`) in the page's right margin.
//
// Injected as a scoped <style> ONLY when a document uses the margin — i.e. when applySidenotes relocated ≥1 note into
// it. A default (bottom-footnote) document gets nothing added. A STRING CONSTANT, not an fs read, so the browser bundle
// stays fs-free (matching CHAPTER_NAV_JS / SCROLL_SPY_JS).
//
// The page's layout is default.css's ("The page's columns"; notes/specs/page-columns.md): three columns, and each
// margin as wide as what stands in it. The notes stand in the right margin, so what this adds is their width, the
// right margin as wide as them, and their float into it. Everything is scoped to `.enscribe-layout--margin`, so
// nothing here affects a page without margin notes.
//
// Below the breakpoint the relocated `sidenote` copy hides and the bottom <note-list> shows (the fallback); at/above
// it, the copy floats into the right margin beside its marker, and its entry in the list hides (#773: that one only).
// Precise top-alignment to a marker's line needs JS (deferred #33).

export const MARGIN_CSS = `/* Margin column (#33) — margin notes relocated beside their markers; injected only when used. */

/* ── Default / narrow (the mobile fallback) ────────────────────────────────── */
/* The relocated margin copy hides here; the bottom note-list shows instead. */
sidenote { display: none; }

/* The notes' width, said once. The right margin of a page with margin notes is as wide as them, with the gap beside
   the text (default.css, "The page's columns"), whatever else stands in it: a box of lists there stands over the
   notes, which pass behind it (book-navigation.md, "The stacking rule"). */
.enscribe-layout--margin { --enscribe-margin-notes-width: 18rem; }
.enscribe-layout--columns.enscribe-layout--margin {
  --enscribe-margin-right: calc(var(--enscribe-margin-notes-width) + var(--enscribe-space-12));
}

@media (min-width: 900px) {
  /* The margin copy floats out of the text, across the gap, into the right margin, near its anchor. */
  .enscribe-layout--margin sidenote {
    display: block;
    float: right;
    clear: right;
    width: var(--enscribe-margin-notes-width);
    margin-right: calc(-1 * (var(--enscribe-margin-notes-width) + var(--enscribe-space-12)));
    margin-bottom: var(--enscribe-space-3);
    font-size: var(--enscribe-text-sm);
    line-height: var(--enscribe-line-height-tight);
    color: var(--enscribe-text-secondary);
    text-indent: 0;
  }

  /* The note number, carried verbatim from the bottom-list <sup>. */
  .enscribe-layout--margin sidenote > sup {
    font-family: var(--enscribe-font-sans);
    font-size: var(--enscribe-text-xs);
    color: var(--enscribe-link);
    margin-right: var(--enscribe-space-1);
  }

  /* An entry of the list whose own copy stands in the margin; and a list with nothing else in it. */
  .enscribe-layout--margin note-list li.in-margin,
  .enscribe-layout--margin note-list:not(:has(li:not(.in-margin))) { display: none; }
}
`;
