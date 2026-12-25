// #33 / #333: margin-column CSS — margin notes (relocated numbered notes: `note-position=margin` for every note, or
// per-note `<note position=margin>`) in the page's right margin.
//
// Injected as a scoped <style> ONLY when a document uses the margin — i.e. when applySidenotes relocated ≥1 note into
// it. A default (bottom-footnote) document gets nothing added. A STRING CONSTANT, not an fs read, so the browser bundle
// stays fs-free (matching CHAPTER_NAV_JS / SCROLL_SPY_JS).
//
// The page's layout is default.css's ("The page's columns"; notes/specs/page-columns.md): three columns, and each
// margin as wide as what stands in it, the notes' width included (`--enscribe-margin-notes-width`), decided there in
// one place. What this adds is the notes' float into the right margin and the list entries it hides. Everything is
// scoped to `.enscribe-layout--margin`, so nothing here affects a page without margin notes.
//
// In one column the relocated `sidenote` copy hides and the bottom <note-list> shows (the fallback); with the page's
// three columns, the copy floats into the right margin beside its marker, and its entry in the list hides (#773: that
// one only). Which the page has is default.css's: the values it sets at each page's switch (page-columns.md).
// Precise top-alignment to a marker's line needs JS (deferred #33).

export const MARGIN_CSS = `/* Margin column (#33) — margin notes relocated beside their markers; injected only when used. */

/* The relocated margin copy stands in the margin only while the page has its three columns (default.css, "The page's
   columns": --enscribe-note-display and the list's values); in one column the page's list of notes shows instead. */
sidenote { display: none; }

/* The margin copy floats out of the text, across the gap, into the right margin, near its anchor. */
.enscribe-layout--margin sidenote {
  display: var(--enscribe-note-display);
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
.enscribe-layout--margin note-list li.in-margin { display: var(--enscribe-note-entry-display); }
.enscribe-layout--margin note-list:not(:has(li:not(.in-margin))) { display: var(--enscribe-note-list-display); }
`;
