// Loaded with rendered notes, independent of optional hover previews.
export const NOTE_LIST_CSS = `
/* Paragraph notes keep their prose at the same edge on every line. */
note-list > ol > li {
  position: relative;
}

note-list > ol > li > p {
  text-indent: 0;
}

note-list > ol > li > p > .note-number {
  position: absolute;
  inset-inline-start: 0;
}
`;
