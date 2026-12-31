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