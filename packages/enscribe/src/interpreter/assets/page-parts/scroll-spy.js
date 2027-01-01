/* page-parts/scroll-spy.js — the contents sidebar's "you are here" highlight (#20). The compiler adds it to a page
 * whenever the page has a contents sidebar, an article's or a book's (interpreter/index.js, injectBookScripts).
 *
 * It was Enscribe's first hand-written script for a page, and it set the rule such scripts follow: self-contained
 * JavaScript with no library; added inline, in a script element, so the page needs no other file; and a pure progressive
 * enhancement, so the page works fully without it. It adds only a highlight over markup already there (the contents'
 * links and the sections they lead to). With scripts off, the contents still lead to each section. The only thing it
 * adds is the active hook (aria-current and classes), set and cleared as the reader scrolls.
 *
 * The current section is the last section heading to cross a line near the top of the window. An IntersectionObserver
 * on the sections asks for a recompute; the recompute picks the last section whose top is above the line, with
 * graceful ends (the first section at the very top, the last at the bottom). The active entry and its ancestors light
 * up, the "you are here" path in a nested list, and aria-current="location" marks the active entry. */
(function () {
  function init() {
    var nav = document.querySelector('nav.enscribe-toc');
    if (!nav) return;
    var links = Array.prototype.slice.call(nav.querySelectorAll('a[href^="#"]'));
    if (!links.length) return;

    // Map each ToC link to its target section, in document order.
    var linkById = {};
    var targets = [];
    links.forEach(function (a) {
      var href = a.getAttribute('href') || '';
      if (href.charAt(0) !== '#') return;
      var id = decodeURIComponent(href.slice(1));
      var el = document.getElementById(id);
      if (el) { linkById[id] = a; targets.push(el); }
    });
    if (!targets.length) return;

    // False for display:none, and inside a part the paging script hides until found (content-visibility: hidden keeps
    // a box of no height, so offsetParent alone would count it; book-navigation.md, "A book built as one file").
    function visible(el) { return el.offsetParent !== null && !(el.closest && el.closest('[hidden="until-found"]')); }

    function directLink(li) {
      for (var i = 0; i < li.children.length; i++) {
        var c = li.children[i];
        if (c.tagName && c.tagName.toLowerCase() === 'a') return c;
      }
      return null;
    }

    var currentId = null;
    function setActive(id) {
      if (id === currentId) return;
      currentId = id;
      links.forEach(function (a) {
        a.removeAttribute('aria-current');
        a.classList.remove('enscribe-toc-active', 'enscribe-toc-active-trail');
      });
      var a = linkById[id];
      if (!a) return;
      a.classList.add('enscribe-toc-active');
      a.setAttribute('aria-current', 'location');
      // Ancestor trail: walk up the nested <li>/<ul> structure, marking each
      // ancestor entry's own <a> (the "you are here" path).
      var li = a.parentNode;
      while (li && li.tagName && li.tagName.toLowerCase() === 'li') {
        var ul = li.parentNode;                     // enclosing <ul>
        var parentLi = ul ? ul.parentNode : null;   // ancestor <li>, or the <details>
        if (parentLi && parentLi.tagName && parentLi.tagName.toLowerCase() === 'li') {
          var pa = directLink(parentLi);
          if (pa) pa.classList.add('enscribe-toc-active-trail');
          li = parentLi;
        } else {
          break;
        }
      }
    }

    function firstVisibleId() {
      for (var i = 0; i < targets.length; i++) { if (visible(targets[i])) return targets[i].id; }
      return targets[0].id;
    }
    function lastVisibleId() {
      for (var i = targets.length - 1; i >= 0; i--) { if (visible(targets[i])) return targets[i].id; }
      return null;
    }

    function update() {
      var marker = window.innerHeight * 0.2; // the "top threshold" line
      var activeId = null;
      for (var i = 0; i < targets.length; i++) {
        var el = targets[i];
        if (!visible(el)) continue;
        if (el.getBoundingClientRect().top <= marker) activeId = el.id; // last to cross the top wins
      }
      // Ends. Before the first heading crosses the line, the first section is
      // current; at the very bottom of the page, keep the last section active
      // even though its top sits below the line.
      if (activeId === null) activeId = firstVisibleId();
      var atBottom = (window.innerHeight + window.scrollY) >= (document.documentElement.scrollHeight - 2);
      if (atBottom) { var lastId = lastVisibleId(); if (lastId) activeId = lastId; }
      if (activeId) setActive(activeId);
    }

    if ('IntersectionObserver' in window) {
      // The observer is the efficient TRIGGER (no scroll-handler thrash); the
      // top band it watches brackets the threshold line, and update() does the
      // authoritative "last above the line" computation on each crossing.
      var io = new IntersectionObserver(update, { rootMargin: '0px 0px -70% 0px', threshold: 0 });
      targets.forEach(function (t) { io.observe(t); });
    }
    window.addEventListener('resize', update);
    update();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();