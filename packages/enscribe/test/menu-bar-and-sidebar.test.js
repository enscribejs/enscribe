// The top bar and the sidebar show one menu (#1108; master-document.md, "A group inside a group"): a group's list in the
// bar and the sidebar draw one reading of the menu's tree, so they show the same entries, in the same order, with the
// same words, at the same depth. A group inside a group stands in its group's list in the bar as a heading, its name,
// with its entries under it; before, the bar kept only a group's pages, so a group inside it, and its pages, were
// missing from the bar, with no word. The one difference is at the top of the bar, where a group's name is never empty:
// a group with no title is "Untitled" there, and has no name in the sidebar.

import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { VFile } from 'vfile';
import { buildEnscribePipeline, buildWebsiteTopBar, buildWebsiteSidebar } from '../src/interpreter/index.js';
import { ENSCRIBE_NAV_MODEL } from '../src/core/file-data-keys.js';

// A menu with every kind of entry the reading gives: groups inside groups, a page with no label (named by its file), a
// page written in the menu, a page whose file is not read (a web address), a group with no title inside a group, an
// empty group, a group of groups, and a group with no title at the top.
const SITE = [
  '<meta type=website>',
  '<title | Shore>',
  '</meta>',
  '',
  '<nav>',
  '<item src="home.emd" +homepage | Home>',
  '<nav-group title="Outer">',
  '<item src="a.emd" | A>',
  '<nav-group title="Inner">',
  '<item src="b.emd" | B>',
  '<nav-group title="Deeper">',
  '<item src="c.emd" | C>',
  '</nav-group>',
  '</nav-group>',
  '<item src="d.emd" />',
  '<item | Written here>',
  'Words of the page written in the menu.',
  '<item src="https://example.com/far.emd" | Far>',
  '<nav-group>',
  '<item src="e.emd" | E>',
  '</nav-group>',
  '<nav-group title="Empty">',
  '</nav-group>',
  '<nav-group title="Only groups">',
  '<nav-group title="One">',
  '<item src="f.emd" | F>',
  '</nav-group>',
  '</nav-group>',
  '</nav-group>',
  '<nav-group>',
  '<item src="g.emd" | G>',
  '</nav-group>',
  '<item src="last.emd" | Last>',
  '</nav>',
].join('\n');

function modelOf(src) {
  const proc = buildEnscribePipeline({});
  const file = new VFile({ path: 'site.emd', value: src });
  proc.runSync(proc.parse(src), file);
  return { model: file.data[ENSCRIBE_NAV_MODEL], messages: file.messages };
}

const write = ({ slug }) => `${slug}.html`;
const domOf = (html) => new JSDOM(`<!DOCTYPE html><body>${html}</body>`).window.document;

// The sidebar's entries, in order: a page is its link, a group its label, each at the depth of its list.
function sidebarEntries(html) {
  const nav = domOf(html).querySelector('nav.enscribe-site-sidebar');
  const out = [];
  (function walk(ul, depth) {
    for (const li of ul.children) {
      const link = li.querySelector(':scope > a');
      const label = li.querySelector(':scope > nav-label');
      if (link) out.push(['page', link.textContent, link.getAttribute('href'), depth]);
      else if (label) out.push(['group', label.textContent, null, depth]);
      const inner = li.querySelector(':scope > ul');
      if (inner) walk(inner, depth + 1);
    }
  })(nav.querySelector(':scope > ul'), 0);
  return out;
}

// The bar's entries, in order: a top-level page is its link, a top-level group its dropdown's name; in a group's list, a
// page is its link and a group inside it its heading, each one level deeper than the group that holds it.
function barEntries(html) {
  const nav = domOf(html).querySelector('nav.enscribe-site-nav');
  const out = [];
  (function walk(parent, depth) {
    for (const el of parent.children) {
      if (el.matches('a.enscribe-site-nav-link, a.enscribe-site-dropdown-item')) out.push(['page', el.textContent, el.getAttribute('href'), depth]);
      else if (el.matches('details.enscribe-site-dropdown')) {
        out.push(['group', el.querySelector(':scope > summary').textContent, null, depth]);
        walk(el.querySelector(':scope > .enscribe-site-dropdown-panel'), depth + 1);
      } else if (el.matches('.enscribe-site-dropdown-group')) {
        // A group with no title has no heading: its name is '' as in the sidebar.
        const heading = el.querySelector(':scope > .enscribe-site-dropdown-heading');
        out.push(['group', heading?.textContent ?? '', null, depth]);
        walk(el, depth + 1);
      }
    }
  })(nav, 0);
  return out;
}

export async function run() {
  const { model } = modelOf(SITE);
  const bar = buildWebsiteTopBar({ title: 'Shore', homeSlug: 'home' }, model.entries, '', write);
  const sidebar = buildWebsiteSidebar(model.entries, write);

  const shown = sidebarEntries(sidebar);
  assert.deepEqual(shown, [
    ['page', 'Home', 'home.html', 0],
    ['group', 'Outer', null, 0],
    ['page', 'A', 'a.html', 1],
    ['group', 'Inner', null, 1],
    ['page', 'B', 'b.html', 2],
    ['group', 'Deeper', null, 2],
    ['page', 'C', 'c.html', 3],
    ['page', 'd', 'd.html', 1],                      // no label: named by its file
    ['page', 'Written here', 'written-here.html', 1], // written in the menu
    ['page', 'Far', 'far.html', 1],                  // not read: its address shows its failed page
    ['group', '', null, 1],                          // no title
    ['page', 'E', 'e.html', 2],
    ['group', 'Empty', null, 1],
    ['group', 'Only groups', null, 1],
    ['group', 'One', null, 2],
    ['page', 'F', 'f.html', 3],
    ['group', '', null, 0],                          // no title, at the top
    ['page', 'G', 'g.html', 1],
    ['page', 'Last', 'last.html', 0],
  ], 'the sidebar shows the whole menu, as before');
  // The bar shows the same, but where a group's name is never empty: at the top of the bar (title.md, "Names where they
  // are needed").
  const expected = shown.map((e) => (e[0] === 'group' && e[3] === 0 && e[1] === '' ? ['group', 'Untitled', null, 0] : e));
  assert.deepEqual(barEntries(bar), expected,
    '#1108: the bar shows the same entries as the sidebar, in the same order, with the same words, at the same depth: a group inside a group is in its group\'s list, with its pages');
  console.log('PASS: menu-bar-and-sidebar — the bar and the sidebar show one menu: a group inside a group at any depth, with its pages, a page of each kind, an empty group');

  // A group inside a group is a heading, not a link; one with no title has none.
  const doc = domOf(bar);
  const headings = [...doc.querySelectorAll('.enscribe-site-dropdown-heading')];
  assert.deepEqual(headings.map((h) => [h.tagName, h.textContent]), [['SPAN', 'Inner'], ['SPAN', 'Deeper'], ['SPAN', 'Empty'], ['SPAN', 'Only groups'], ['SPAN', 'One']],
    'each group inside a group with a title is a heading, no link; a group with no title has no heading');
  console.log('PASS: menu-bar-and-sidebar — a group inside a group is a heading over its entries; one with no title has none');
}
