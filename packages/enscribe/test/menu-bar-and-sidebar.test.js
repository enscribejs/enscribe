// The top bar and the sidebar show one menu (#1108; master-document.md, "A group inside a group"): the same entries, in
// the same order, with the same words, at the same depth, from one reading of the menu's tree. A group inside a group
// stands in its group's list in the bar as a heading, its name, with its entries under it; before, the bar kept only a
// group's pages, so a group inside it, and its pages, were missing from the bar, with no word.

import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { VFile } from 'vfile';
import { buildEnscribePipeline, buildWebsiteTopBar, buildWebsiteSidebar } from '../src/interpreter/index.js';
import { ENSCRIBE_NAV_MODEL } from '../src/core/file-data-keys.js';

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
  '<item src="d.emd" | D>',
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
        const heading = el.querySelector(':scope > .enscribe-site-dropdown-heading');
        out.push(['group', heading?.textContent ?? null, null, depth]);
        walk(el, depth + 1);
      }
    }
  })(nav, 0);
  return out;
}

export async function run() {
  const { model, messages } = modelOf(SITE);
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
    ['page', 'D', 'd.html', 1],
    ['page', 'Last', 'last.html', 0],
  ], 'the sidebar shows the whole menu, as before');
  assert.deepEqual(barEntries(bar), shown,
    '#1108: the bar shows the same entries as the sidebar, in the same order, at the same depth: a group inside a group is in its group\'s list, with its pages');
  console.log('PASS: menu-bar-and-sidebar — the bar and the sidebar show one menu: a group inside a group, at any depth, with its pages');

  // A group inside a group is a heading, not a link, and it names the entries under it for a screen reader.
  const doc = domOf(bar);
  const inner = [...doc.querySelectorAll('.enscribe-site-dropdown-group')].find((g) => g.querySelector(':scope > .enscribe-site-dropdown-heading')?.textContent === 'Inner');
  assert.ok(inner, 'the inner group stands in the list');
  assert.equal(inner.querySelector(':scope > .enscribe-site-dropdown-heading').tagName, 'SPAN', 'its heading is no link');
  assert.deepEqual([inner.getAttribute('role'), inner.getAttribute('aria-label')], ['group', 'Inner'], 'its entries are a group named by its heading');
  assert.equal(messages.filter((m) => /nav/i.test(m.ruleId ?? m.source ?? '')).length, 0, 'the menu is read without a word: nothing in it is left out');
  console.log('PASS: menu-bar-and-sidebar — a group inside a group is a heading over its entries, named for a screen reader');
}
