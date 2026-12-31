/* page-parts/abc-start.js — draws each abc tune on a page (core/dsl-registrations.js). abcjs does not look for the tunes
 * itself: this finds each marked element and calls ABCJS.renderAbc on its words. The page's scripts come before the
 * tunes, so it waits for the page to be read when it is not yet (as hover-preview.js does). `el.textContent` reads the
 * tune exactly as written, which the pre element it stands in keeps (a div would let the formatter reflow it). If the
 * library did not load, nothing runs: the onerror of the library's script element has already said so (#413). */
(function () {
  function renderAll() {
    if (typeof ABCJS === 'undefined') { return; }   /* #413 L6: CDN failed → the onerror flagged it; render nothing rather than throw */
    document.querySelectorAll('[data-enscribe-dsl="abc"]').forEach(function (el) {
      if (el.querySelector('svg')) { return; }   /* drawn already: its text is the drawing's */
      ABCJS.renderAbc(el, el.textContent);
    });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', renderAll);
  } else {
    renderAll();
  }
})();