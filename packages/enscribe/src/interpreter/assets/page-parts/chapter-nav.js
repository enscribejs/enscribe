/* page-parts/chapter-nav.js — a book written as one file shows one chapter at a time (the book's setting
 * `one-chapter-at-a-time`, on by default; chapter-nav-asset.js says when a page carries it, and fills in isPlainClick).
 * No words are lost (book-navigation.md, "A book built as one file"): where the browser can search a hidden part's
 * words, a part is hidden until found, and finding words there shows that part; printing prints the whole book
 * (default.css); with no script the file is the whole book. */
(function () {
  var isPlainClick = /* isPlainClick */ null;
  function init() {
  var parts = Array.prototype.slice.call(document.querySelectorAll('book-part'));
  if (parts.length < 2) return; // 0 or 1 chapter — nothing to navigate
  // Paging hides every part but one, so the page must offer a way to the others: the chapter rail or a contents
  // list (.enscribe-toc), or the chapters' own foot links (.enscribe-chapter-nav). With neither (chapter-nav=false and
  // page-navigation=false) it does not page, and the book stays one scroll (book-navigation.md; #996).
  if (!document.querySelector('.enscribe-toc, .enscribe-chapter-nav')) return;
  var ids = parts.map(function (p) { return p.id; });
  var showAll = false;
  // Where the browser searches a part hidden until found (it fires `beforematch` on the words it finds there), a part is
  // hidden so; elsewhere it is hidden by a class, as before, and find-in-page finds the words of the part shown only.
  var untilFound = 'onbeforematch' in document.body;
  function conceal(part, hide) {
    if (untilFound) {
      if (hide) part.setAttribute('hidden', 'until-found'); else if (part.getAttribute('hidden') === 'until-found') part.removeAttribute('hidden');
    } else part.classList.toggle('chapter-hidden', hide);
  }
  // While one part at a time is shown, the page says so: each part's arrows show then (default.css), and on one scroll,
  // where the parts' arrows would stand one under the other, they do not.
  function paging(on) { document.documentElement.classList.toggle('enscribe-one-chapter', on); }

  function indexOfId(id) { return ids.indexOf(id); }
  var shownIndex = 0;
  function activeIndex() { return shownIndex; }
  function enclosingPart(el) {
    while (el && el.nodeType === 1) {
      if (el.tagName && el.tagName.toLowerCase() === 'book-part') return el;
      el = el.parentNode;
    }
    return null;
  }
  // Show one chapter; optionally scroll to a specific element within it. The ToC
  // highlight is the scroll-spy script's job (the sole highlighter), so this no
  // longer writes its own active class onto ToC links.
  function apply(activeId, scrollTarget, stay) {
    var idx = indexOfId(activeId);
    if (idx < 0) { idx = 0; activeId = ids[0]; }
    shownIndex = idx;
    // A part that holds the shown chapter (#684) stays, with its own content hidden by the class ('chapter-around': its
    // title block has no box that could be hidden until found); every other book part but the shown one is hidden.
    parts.forEach(function (p, i) {
      var around = i !== idx && p.contains(parts[idx]);
      conceal(p, i !== idx && !around);
      p.classList.toggle('chapter-around', around);
    });
    paging(true);
    if (stay) return;   // the browser scrolls to what it found
    var el = scrollTarget ? document.getElementById(scrollTarget) : parts[idx];
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' });
  }
  // Find-in-page found words in a hidden part: show that part (the browser has shown the words, and scrolls to them).
  document.addEventListener('beforematch', function (e) {
    if (showAll) return;
    var part = enclosingPart(e.target);
    if (!part || !part.id) return;
    // The browser reveals each hidden part around the words it found, in turn: a part that holds the one now shown is
    // one of them, and shows it already.
    if (part !== parts[shownIndex] && part.contains(parts[shownIndex])) return;
    if (history.replaceState) history.replaceState(null, '', '#' + part.id);
    apply(part.id, null, true);
  }, true);
  function navigate(activeId, scrollTarget) {
    if (history.pushState) history.pushState(null, '', '#' + (scrollTarget || activeId));
    apply(activeId, scrollTarget);
  }
  function resolveHash(push) {
    var h = location.hash ? decodeURIComponent(location.hash.slice(1)) : '';
    var part = null, scroll = null;
    if (h) {
      var el = document.getElementById(h);
      part = el ? enclosingPart(el) : null;
      if (part) scroll = part.id === h ? null : h;
    }
    var id = part ? part.id : ids[0];
    if (push && history.replaceState) history.replaceState(null, '', '#' + (scroll || id));
    apply(id, scroll);
  }

  // Any in-page link: reveal its target's chapter, then scroll to the target.
  document.addEventListener('click', function (e) {
    if (showAll) return;
    var a = e.target.closest ? e.target.closest('a[href^="#"]') : null;
    if (!a || !isPlainClick(e)) return; // a click with a key held is the browser's (#1110)
    var href = a.getAttribute('href');
    if (!href || href === '#') return;
    var targetId = decodeURIComponent(href.slice(1));
    var targetEl = document.getElementById(targetId);
    if (!targetEl) return;
    var part = enclosingPart(targetEl);
    if (!part) return; // target lives outside any chapter (e.g. a shared bibliography)
    e.preventDefault();
    navigate(part.id, part.id === targetId ? null : targetId);
  });

  // Left/right arrows move between chapters (outside text inputs).
  document.addEventListener('keydown', function (e) {
    if (showAll || e.metaKey || e.ctrlKey || e.altKey) return;
    var t = e.target, tag = (t.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || t.isContentEditable) return;
    var i = activeIndex();
    if (e.key === 'ArrowRight' && i < parts.length - 1) { e.preventDefault(); navigate(ids[i + 1]); }
    else if (e.key === 'ArrowLeft' && i > 0) { e.preventDefault(); navigate(ids[i - 1]); }
  });

  window.addEventListener('popstate', function () { if (!showAll) resolveHash(false); });

  // "Show whole book" toggle, added to the ToC.
  var toc = document.querySelector('.enscribe-toc');
  if (toc) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'enscribe-chapter-showall';
    btn.textContent = 'Show whole book';
    btn.addEventListener('click', function () {
      showAll = !showAll;
      btn.textContent = showAll ? 'Read by chapter' : 'Show whole book';
      if (showAll) {
        parts.forEach(function (p) { conceal(p, false); p.classList.remove('chapter-around'); });
        paging(false);
      } else {
        resolveHash(true);
      }
    });
    toc.appendChild(btn);
  }

  resolveHash(true);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();