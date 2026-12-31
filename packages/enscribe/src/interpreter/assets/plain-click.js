// A plain click on a link (website.md, "URL schemes and the parity contract"; #1110): the main button, with no key
// held. Any other click is the browser's, as on every link: Ctrl (Cmd on a Mac) opens the page in a new tab, Shift in a
// new window, Alt saves it. (A browser sends a middle press as `auxclick`, not `click`; the button is checked all the
// same, so the rule says what it means.)
//
// The live router (browser.js, bindRouteNav) and the paging script of a book (page-parts/chapter-nav.js) take a plain
// click only. The router imports this function, and the paging script, which a page carries as text, is filled with its
// source (`isPlainClick.toString()`, chapter-nav-asset.js), so the two cannot differ. It is written for that: no closure, no newer syntax.

/**
 * Is `ev` a plain click: the main button, with no Ctrl, Cmd, Shift or Alt?
 * @param {MouseEvent} ev
 * @returns {boolean}
 */
export function isPlainClick(ev) {
  return ev.button === 0 && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey && !ev.altKey;
}
