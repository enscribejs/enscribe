// The finder's table of tag forms (parser/syntax.js), which passes it on unchanged; the reading of a long form over
// lines (parser/long-form-container.js) reads it too.

// Void elements (#275): a void tag renders to a NATIVE HTML void element (no closing-tag form) —
// `<hr>` today. Its bare form (`<hr>`, `<hr type=scene-break>`) must self-close, NOT be read as a
// long-form opener awaiting a `</hr>` that never comes (which would greedily swallow the rest of the
// document and error). The long-form tokenizer rejects a void tag name so the named-tag tokenizer
// claims the short form (bare / slash / kwargs), exactly as it already does for the `<hr />` slash
// form. NOTE this is NARROWER than the vocab's `content: none` set: `<config>` is also content:none
// but is a NON-native apparatus element that IS authored in long-form (`<config attrs>…</config>`),
// so it must stay long-form-eligible — only native HTML voids (is_html_native + an HTML void element)
// belong here. Hardcoded (the boundary finder stays registry-free); `test/void-elements.test.js`
// guards it against the vocab so a newly-added native-HTML-void element fails loudly until listed.
export const VOID_ELEMENTS = new Set(['hr'])
