/* Hover-preview initialization for enscribe note markers, cross-reference
 * links, and citation markers.
 *
 * Attaches Tippy.js tooltips to:
 *   - <sup data-note-id="..."> note markers (showing note content)
 *   - <a class="xref" href="#..."> cross-reference links (showing the target element); a link to a place on another
 *     page of the site, that page read the first time the reader points at it (a served page only)
 *   - <cite class="cite" data-keys="..."> citation markers (showing bib entries)
 *
 * Each preview reads its target when it is shown, not when the page starts: a diagram is drawn later
 * than that (#717).
 *
 * Requires: tippy.js (bundled by enscribe or loaded from CDN).
 * The tippy-bundle includes @popperjs/core so no separate Popper script needed.
 */
(function () {
  // The exhibits' label elements ("Figure 1.", "Table 1." …), filled in where this script is read
  // (hover-preview-assets.js, from frameable.js EXHIBIT_LABELS): a preview shows a figure or a table without its label.
  var EXHIBIT_LABELS = ["box-label","figure-label","minipage-label","table-label"];
  var EXHIBIT_LABEL_SELECTOR = EXHIBIT_LABELS.join(', ');

  /**
   * Extract clean note content from a <li> element, stripping the leading
   * <sup> marker and the trailing back-arrow link that appear in the list.
   * Tooltips should show only the note's prose content.
   *
   * @param {Element} noteEl  The <li> element from the note list.
   * @returns {string}  innerHTML of the cloned, stripped element.
   */
  function getNoteContent(noteEl) {
    var clone = noteEl.cloneNode(true);
    // Remove leading superscript marker (e.g. <sup>2</sup>).
    var sup = clone.querySelector('sup');
    if (sup) sup.remove();
    // Remove trailing back-arrow link (e.g. <a class="note-backref">↩</a>).
    var backref = clone.querySelector('.note-backref');
    if (backref) backref.remove();
    return clone.innerHTML.trim();
  }

  /**
   * Extract equation content from a display-math element, stripping the
   * equation-number span so the tooltip shows only the math itself.
   *
   * @param {Element} el  The display-math element.
   * @returns {string}  innerHTML of the cloned, stripped element.
   */
  function getEquationContent(el) {
    var clone = el.cloneNode(true);
    var numSpan = clone.querySelector('equation-number');
    if (numSpan) numSpan.remove();
    return clone.innerHTML.trim();
  }

  /**
   * Extract figure content from a <figure> element, stripping its first
   * exhibit label so the tooltip shows image + caption without "Figure N.".
   *
   * @param {Element} el  The <figure> element.
   * @returns {string}  outerHTML of the cloned, stripped element.
   */
  function getFigureContent(el) {
    var clone = el.cloneNode(true);
    var label = EXHIBIT_LABEL_SELECTOR ? clone.querySelector(EXHIBIT_LABEL_SELECTOR) : null;
    if (label) label.remove();
    return clone.outerHTML;
  }

  /**
   * Get tooltip content for a <table> cross-reference target.
   * Strips the "Table N." label span to keep the preview compact.
   *
   * @param {Element} el  The <table> element.
   * @returns {string}  outerHTML of the cloned, stripped element.
   */
  function getTableContent(el) {
    var clone = el.cloneNode(true);
    if (EXHIBIT_LABEL_SELECTOR) clone.querySelectorAll(EXHIBIT_LABEL_SELECTOR).forEach(function(n) { n.remove(); });
    return clone.outerHTML;
  }

  /**
   * Dispatch to the appropriate content extractor based on the target element type.
   *
   * @param {Element} targetEl  The element pointed to by a ref link.
   * @returns {string}  HTML string to use as tooltip content.
   */
  function getXrefTargetContent(targetEl) {
    var tagName = targetEl.tagName.toLowerCase();
    if (tagName === 'display-math') return getEquationContent(targetEl);
    if (tagName === 'figure') return getFigureContent(targetEl);
    if (tagName === 'table') return getTableContent(targetEl);
    if (tagName === 'li') return getNoteContent(targetEl);
    // A section: the sign beside its heading is the page's, not the section's (#643).
    var clone = targetEl.cloneNode(true);
    clone.querySelectorAll('.enscribe-heading-link').forEach(function(n) { n.remove(); });
    return clone.outerHTML;
  }

  // The widest a preview may be, in pixels, by what it shows: a box over the text no wider than about one line of
  // reading text (45 to 75 characters, the measure typographers give a line) where it holds words that wrap (a note, a
  // citation's reference, a figure's caption), and wider where what it holds does not wrap (a displayed formula, a
  // table). The values were set by eye against the default theme's body size.
  var PREVIEW_WIDTH = {
    note: 400,       // a note's words
    citation: 500,   // a citation's reference
    target: 420,     // what a cross-reference leads to: a heading, a figure's caption, a statement
    formula: 500,    // a displayed formula, which does not wrap
    table: 600,      // a table, whose columns do not wrap
  };

  /** The widest a cross-reference's preview may be, by what it leads to (PREVIEW_WIDTH): on this page or another. */
  function targetWidth(targetEl) {
    var t = targetEl.tagName.toLowerCase();
    if (t === 'display-math') return PREVIEW_WIDTH.formula;
    if (t === 'table') return PREVIEW_WIDTH.table;
    return PREVIEW_WIDTH.target;
  }

  /**
   * Attach a Tippy tooltip to a note marker <sup> element.
   *
   * @param {Element} marker  The <sup data-note-id="..."> element.
   */
  function attachNoteTooltip(marker) {
    var noteId = marker.getAttribute('data-note-id');
    var noteEl = document.getElementById(noteId);
    if (!noteEl) return;
    tippy(marker, {
      content: getNoteContent(noteEl),
      onShow: function (tip) { tip.setContent(getNoteContent(noteEl)); },
      allowHTML: true,
      interactive: true,
      placement: 'top',
      theme: 'light-border',
      maxWidth: PREVIEW_WIDTH.note,
      appendTo: document.body,
    });
  }

  /**
   * Attach a Tippy tooltip to an <a class="xref"> cross-reference link.
   * The tooltip shows the content of the element the ref points to.
   * Refs pointing to missing targets are silently skipped.
   *
   * @param {Element} linkEl  The <a class="xref" href="#..."> element.
   */
  function attachXrefTooltip(linkEl) {
    // -preview opt-out: xref-resolution.js / handlers/xref.js stamp
    // data-no-preview="true" when the author wrote -preview on the <xref>.
    if (linkEl.getAttribute('data-no-preview') === 'true') return;
    var href = linkEl.getAttribute('href');
    if (!href || href.charAt(0) !== '#') return;
    var targetId = href.slice(1);
    var targetEl = document.getElementById(targetId);
    if (!targetEl) return;
    var content = getXrefTargetContent(targetEl);
    if (!content) return;
    var maxWidth = targetWidth(targetEl);
    tippy(linkEl, {
      content: content,
      onShow: function (tip) { tip.setContent(getXrefTargetContent(targetEl)); },
      allowHTML: true,
      interactive: false,
      placement: 'top',
      theme: 'light-border',
      maxWidth: maxWidth,
      appendTo: document.body,
    });
  }

  /**
   * A place on another page of the site (interpreter.md §10.2, "A place on another page"): the page is read the first
   * time the reader points at a reference to it, as Quarto's preview of a place in another chapter is, and each page
   * once. The place's element is brought into this page, and its links and files point where they did on its own page.
   * Resolves to null where the page cannot be read or holds no such place.
   *
   * @param {URL} url  The reference's address: another page of this site, with the place's id after `#`.
   * @returns {Promise<Element|null>}
   */
  var pagesRead = {};
  function placeOnPage(url) {
    var page = url.href.split('#')[0];
    if (!pagesRead[page]) {
      pagesRead[page] = fetch(page)
        .then(function (r) { return r.ok ? r.text() : null; })
        .then(function (text) { return text == null ? null : new DOMParser().parseFromString(text, 'text/html'); })
        .catch(function () { return null; });
    }
    var id = url.hash.slice(1);
    try { id = decodeURIComponent(id); } catch (e) { /* an id with a stray % stands as written */ }
    return pagesRead[page].then(function (doc) {
      var found = doc && doc.getElementById(id);
      if (!found) return null;
      var el = document.importNode(found, true);
      [el].concat(Array.prototype.slice.call(el.querySelectorAll('[src], [href]'))).forEach(function (n) {
        ['src', 'href'].forEach(function (name) {
          var value = n.getAttribute(name);
          if (value != null) n.setAttribute(name, new URL(value, page).href);
        });
      });
      return el;
    });
  }

  /**
   * Attach a Tippy tooltip to a reference to a place on another page. The place is read when the reader first points at
   * the reference or moves to it with the keyboard (Tippy's own trigger), and shown then if the reader is still there,
   * and at once after that.
   *
   * @param {Element} linkEl  The <a class="xref"> element.
   * @param {URL} url  Its address (placeOnPage).
   */
  function attachPageXrefTooltip(linkEl, url) {
    var there = false;
    var asked = false;
    tippy(linkEl, {
      content: '',
      onShow: function (instance) { return !!instance.props.content; },   // only once the place is read
      onTrigger: function (instance) {
        there = true;
        if (asked) return;
        asked = true;
        placeOnPage(url).then(function (el) {
          var content = el ? getXrefTargetContent(el) : '';
          if (!content) return;
          instance.setProps({ maxWidth: targetWidth(el) });
          instance.setContent(content);
          if (there) instance.show();
        }).catch(function () { /* no preview: the reference stays a link */ });
      },
      onUntrigger: function () { there = false; },
      allowHTML: true,
      interactive: false,
      placement: 'top',
      theme: 'light-border',
      maxWidth: PREVIEW_WIDTH.target,
      appendTo: document.body,
    });
  }

  /**
   * A reference's place: on this page (`#id`), on another page of this site (attachPageXrefTooltip), or none to preview:
   * a page opened from the disk fetches nothing, a link to another site is not followed, and a link to this page's own
   * file with another query (a live book's chapter, `?chapter=…#…`) is no page to fetch.
   *
   * @param {Element} linkEl  The <a class="xref"> element.
   */
  function attachAnyXrefTooltip(linkEl) {
    var href = linkEl.getAttribute('href') || '';
    if (href.charAt(0) === '#') { attachXrefTooltip(linkEl); return; }
    if (linkEl.getAttribute('data-no-preview') === 'true' || location.protocol === 'file:') return;
    var url;
    try { url = new URL(linkEl.href); } catch (e) { return; }   // the link's address as the browser follows it
    if (url.origin !== location.origin || !url.hash || url.pathname === location.pathname) return;
    attachPageXrefTooltip(linkEl, url);
  }

  /**
   * Build tooltip content for a <cite class="cite"> element.
   * For each key in data-keys, shows the entry the citation names (data-refs) where the page holds it, else the work's
   * first entry on the page (data-csl-entry-id), returning its innerHTML. Keys missing from every list on the page get a
   * placeholder message.
   *
   * @param {Element} citeEl  The <cite class="cite"> element.
   * @returns {string}  HTML string for the tooltip, or '' if no keys found.
   */
  function getCiteContent(citeEl) {
    var keysAttr = citeEl.getAttribute('data-keys') || '';
    if (!keysAttr) return '';
    var keys = keysAttr.split(',').map(function(k) { return k.trim(); }).filter(Boolean);
    if (keys.length === 0) return '';
    // The entry each work goes to (`data-refs`, aligned with the keys: reply 29-109, Q2).
    var refs = (citeEl.getAttribute('data-refs') || '').split(',');

    var items = keys.map(function(key, n) {
      // The entry the citation names, where the page holds it; else the work's first entry on the page, by its key,
      // which every copy keeps (`ref-KEY`, `ref-KEY-2` in a later list: #989).
      var named = refs[n] && refs[n] !== '-' ? document.getElementById(refs[n]) : null;
      var refEl = named && named.getAttribute('data-csl-entry-id') === key ? named : null;
      var entries = refEl ? [] : document.querySelectorAll('[data-csl-entry-id]');
      for (var i = 0; i < entries.length && !refEl; i++) if (entries[i].getAttribute('data-csl-entry-id') === key) refEl = entries[i];
      if (refEl) {
        return '<li>' + refEl.innerHTML + '</li>';
      }
      return '<li class="cite-missing"><em>' + key + '</em> (not in bibliography)</li>';
    });
    return '<ul class="cite-tooltip-list">' + items.join('') + '</ul>';
  }

  /**
   * Attach a Tippy tooltip to a <cite class="cite"> citation marker.
   * Shows full bibliography entries for each cited key.
   * cite-error elements are deliberately excluded (no tooltip on errors).
   *
   * @param {Element} citeEl  The <cite class="cite"> element.
   */
  function attachCiteTooltip(citeEl) {
    var content = getCiteContent(citeEl);
    if (!content) return;
    tippy(citeEl, {
      content: content,
      onShow: function (tip) { tip.setContent(getCiteContent(citeEl)); },
      allowHTML: true,
      interactive: true,
      placement: 'top',
      theme: 'light-border',
      maxWidth: PREVIEW_WIDTH.citation,
      appendTo: document.body,
    });
  }

  function init() {
    document.querySelectorAll('sup[data-note-id]').forEach(attachNoteTooltip);
    document.querySelectorAll('a.xref[href]').forEach(attachAnyXrefTooltip);
    document.querySelectorAll('cite.cite').forEach(attachCiteTooltip);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
