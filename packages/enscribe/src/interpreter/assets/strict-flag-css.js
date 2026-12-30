// #36 strict mode — CSS for the markdown/sigil-lint flag.
//
// Injected as a scoped <style> ONLY when a document is in a non-`off` strict mode
// (`sigil` / `canonical`), so the default (`off`) output is byte-identical (the
// sidenote / margin CSS-injection model). A STRING CONSTANT (not an fs read) so the browser bundle
// stays fs-free, matching MARGIN_CSS / CHAPTER_NAV_JS. Reuses the warning-callout
// tokens from the consumer's default.css with literal fallbacks so the flag is
// visible even without it.

export const STRICT_FLAG_CSS = `/* Strict mode (#36): visible lint on would-be-markdown / would-be-sigil text. Injected only in sigil/canonical. */
md-flag {
  background: var(--enscribe-callout-warning-bg);
  color: var(--enscribe-callout-warning-accent);
  border-bottom: 1px dotted var(--enscribe-callout-warning-accent);
  border-radius: var(--enscribe-radius-sm);
  cursor: help;
}
`;
