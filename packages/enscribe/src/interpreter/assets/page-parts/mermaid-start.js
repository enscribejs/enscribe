/* page-parts/mermaid-start.js — starts Mermaid on a page that holds a Mermaid diagram (core/dsl-registrations.js).
 * Mermaid starts itself from `startOnLoad: true` and finds every `class="mermaid"`, so nothing more is needed. If the
 * library did not load (offline, or its address blocked), nothing runs: the onerror of the library's script element has already
 * said so (#413). */
if (typeof mermaid !== 'undefined') { mermaid.initialize({ startOnLoad: true }); }