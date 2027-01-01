// Where a group's list stands in a website's top bar (notes/specs/master-document.md, "A group's menu", "Where the
// list stands"; #1058). In a real browser, each group's list opened in turn: in a window narrower than 56.25em (a
// phone's, or any at a large text size) it stands just under the bar, across the bar's width within its padding, its
// titles wrap, and nothing runs past the window's right edge, wherever the group stands in the bar. From 56.25em up it
// hangs from the group's name, at least 12rem wide and as wide as its longest title, as before. The site has two
// groups, the second further right in the bar, each with a title too long for a phone's window on one line, and the
// second with a title holding a one-word name longer than a phone's line. Skipped by the one rule for a test with no
// browser (#874; delivery-browser.mjs, browserToUse).

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { browserToUse, openBrowser } from './delivery-browser.mjs';

const CLI = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'enscribe.js');
const MASTER = `<meta type=website>
<title | Tide tables>
</meta>

<nav>
<item src="home" +homepage | Home>
<nav-group +dropdown title="Guides">
<item src="reading" | Reading a tide table for a harbour you have never sailed into>
<item src="charts" | Charts>
</nav-group>
<nav-group +dropdown title="Background">
<item src="moon" | Why the moon and the sun together make the spring and neap tides>
<item src="menai" | Tides at Llanfairpwllgwyngyllgogerychwyndrobwllllantysiliogogogoch>
</nav-group>
<item src="about" | About>
</nav>
`;
const PAGES = {
  home: 'Tide tables, read and explained.',
  reading: 'How to read a table.',
  charts: 'Charts of the coast.',
  moon: 'The moon and the sun.',
  menai: 'A village on the Menai Strait, whose one-word name is longer than a phone\'s line.',
  about: 'Who wrote these pages.',
};
// [the browser's text size in px, the window's width]. 56.25em is 900 px at 16 px and 1350 px at 24 px.
const NARROW = [[16, 320], [16, 360], [16, 390], [16, 480], [16, 600], [16, 899], [24, 360], [24, 390], [24, 600], [24, 1200]];
const WIDE = [[16, 900], [16, 1200], [24, 1400]];

// Each group's list, opened in turn, measured, and closed again; and the bar's box within its padding. `width` is
// the window's width as the test set it: on a page opened as a phone, a page wider than its window can make the
// browser report a wider window (innerWidth), which would hide the fault this test is for.
function measure(width) {
  const header = document.querySelector('.enscribe-site-header');
  // In a narrow window the bar folds (#1065): its menu is opened first, as a reader opens it, and the group's list is
  // measured in it.
  const toggle = header.querySelector('.enscribe-site-menu-toggle');
  const folded = !!toggle && toggle.getClientRects().length > 0;
  if (folded && toggle.getAttribute('aria-expanded') !== 'true') toggle.click();
  const nb = header.querySelector('.enscribe-site-nav').getBoundingClientRect();
  const hb = header.getBoundingClientRect();
  const hs = getComputedStyle(header);
  const groups = [...document.querySelectorAll('details.enscribe-site-dropdown')].map((d) => {
    d.setAttribute('open', '');
    const panel = d.querySelector('.enscribe-site-dropdown-panel');
    const pb = panel.getBoundingClientRect();
    const out = {
      name: d.querySelector('summary').textContent.trim(),
      left: pb.left, right: pb.right, top: pb.top, bottom: pb.bottom, width: pb.width,
      nameLeft: d.getBoundingClientRect().left, nameBottom: d.querySelector('summary').getBoundingClientRect().bottom,
      next: d.nextElementSibling ? d.nextElementSibling.getBoundingClientRect().top : null,
      // A title cut off: past the list's own edge, or past the window's.
      cut: [...panel.querySelectorAll('.enscribe-site-dropdown-item')]
        .filter((a) => a.scrollWidth > a.clientWidth + 1 || a.getBoundingClientRect().right > width + 0.5)
        .map((a) => a.textContent.trim()),
      // A title on more than one line: the lines its words stand on.
      wrapped: [...panel.querySelectorAll('.enscribe-site-dropdown-item')]
        .filter((a) => { const r = document.createRange(); r.selectNodeContents(a); return new Set([...r.getClientRects()].map((b) => Math.round(b.top))).size > 1; })
        .map((a) => a.textContent.trim()),
      wider: document.documentElement.scrollWidth - width,
    };
    d.removeAttribute('open');
    return out;
  });
  return {
    innerWidth: width, folded, navLeft: nb.left, navRight: nb.right,
    barLeft: hb.left + parseFloat(hs.paddingLeft), barRight: hb.right - parseFloat(hs.paddingRight), barBottom: hb.bottom,
    rem: parseFloat(getComputedStyle(document.documentElement).fontSize),
    groups,
  };
}

const px = (n) => Math.round(n * 10) / 10;

// Below 56.25em. Where the bar's script runs the bar folds, and the list opens in place in the menu's column: under
// the group's name, within the column, the item after it pushed below it (#1065). Where it does not run, the bar wraps,
// and the list stands just under the bar, across the bar within its padding (#1058).
function narrowFaults(where, m, folds = true) {
  const faults = [];
  if (m.folded !== folds) faults.push(`${where}: the bar ${m.folded ? 'folds' : 'does not fold'}`);
  for (const g of m.groups) {
    const at = `${where}, ${g.name}`;
    if (g.left < -0.5 || g.right > m.innerWidth + 0.5) faults.push(`${at}: the list runs ${px(g.left)}–${px(g.right)} in a ${m.innerWidth} px window`);
    if (m.folded) {
      if (g.left < m.navLeft - 0.5 || g.right > m.navRight + 0.5) faults.push(`${at}: the list runs ${px(g.left)}–${px(g.right)}, outside the menu's column (${px(m.navLeft)}–${px(m.navRight)})`);
      if (g.top < g.nameBottom - 0.5) faults.push(`${at}: the list's top (${px(g.top)}) is not under the group's name (${px(g.nameBottom)})`);
      if (g.next != null && g.next < g.bottom - 0.5) faults.push(`${at}: the item after the group (top ${px(g.next)}) is not pushed below the list (${px(g.bottom)})`);
    } else {
      if (Math.abs(g.left - m.barLeft) > 1 || Math.abs(g.right - m.barRight) > 1) faults.push(`${at}: the list runs ${px(g.left)}–${px(g.right)}, not across the bar within its padding (${px(m.barLeft)}–${px(m.barRight)})`);
      if (g.top < m.barBottom - 0.5 || g.top > m.barBottom + m.rem) faults.push(`${at}: the list's top (${px(g.top)}) is not just under the bar's bottom (${px(m.barBottom)})`);
    }
    if (g.cut.length) faults.push(`${at}: titles cut off: ${JSON.stringify(g.cut)}`);
    if (g.wider > 0.5) faults.push(`${at}: the open list makes the page ${px(g.wider)} px wider than the window`);
  }
  return faults;
}

function wideFaults(where, m) {
  const faults = [];
  for (const g of m.groups) {
    const at = `${where}, ${g.name}`;
    if (Math.abs(g.left - g.nameLeft) > 1) faults.push(`${at}: the list's left edge (${px(g.left)}) is not the group's (${px(g.nameLeft)})`);
    if (g.width < 12 * m.rem - 0.5) faults.push(`${at}: the list is ${px(g.width)} px wide, less than 12rem (${12 * m.rem} px)`);
    // As wide as its longest title: no title wraps, and none runs past the list's edge.
    if (g.wrapped.length) faults.push(`${at}: titles on more than one line: ${JSON.stringify(g.wrapped)}`);
    if (g.cut.length) faults.push(`${at}: titles cut off: ${JSON.stringify(g.cut)}`);
  }
  return faults;
}

export async function run_tests() {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-group-menu-phone-'));
  let browser = null;
  try {
    writeFileSync(join(dir, 'site.emd'), MASTER, 'utf8');
    for (const [name, words] of Object.entries(PAGES)) writeFileSync(join(dir, `${name}.emd`), `<meta>\n<title | ${name}>\n</meta>\n\n${words}\n`, 'utf8');
    const r = spawnSync(process.execPath, [CLI, 'build', 'site.emd', '-o', 'out'], { encoding: 'utf8', cwd: dir });
    assert.equal(r.status, 0, r.stderr);
    const use = await browserToUse();
    if (!use) {
      console.log('SKIP: group-menu-phone in a real browser — no browser to run in (#874).');
      console.log('      Human check: on a phone, a group\'s list in the top bar opens under the bar, across its width, and its titles wrap inside the window.');
      return;
    }
    browser = await openBrowser(use.driver, use.executable);
    const url = pathToFileURL(join(dir, 'out', 'index.html')).href;
    const faults = [];
    // The text size is checked on the page, so a size that did not hold cannot pass for the one asked.
    const sized = (where, size, m) => { if (m.rem !== size) faults.push(`${where}: the page's text is ${m.rem} px, not ${size}`); return m; };
    const at = async (size, width) => {
      const p = await browser.page(false);
      if (size !== 16) await p.setDefaultFontSize(size);
      await p.setViewport({ width, height: 800 });
      await p.goto(url);
      return sized(`${width} px at ${size} px text`, size, await p.eval(measure, width));
    };
    for (const [size, width] of NARROW) faults.push(...narrowFaults(`${width} px at ${size} px text`, await at(size, width)));
    for (const [size, width] of WIDE) faults.push(...wideFaults(`${width} px at ${size} px text`, await at(size, width)));
    // A phone as a phone is: its own window (390 px), touch, and the page's viewport line read.
    const q = await browser.page(false, { phone: true });
    await q.goto(url);
    faults.push(...narrowFaults('a phone (390 px, touch)', await q.eval(measure, 390)));
    // Where scripts do not run, the bar does not fold, and the list stands under it (#1058).
    for (const [size, width] of [[16, 360], [24, 360]]) {
      const n = await browser.page(false, { script: false });
      if (size !== 16) await n.setDefaultFontSize(size);
      await n.setViewport({ width, height: 800 });
      await n.goto(url);
      faults.push(...narrowFaults(`${width} px at ${size} px text, no script`, sized(`${width} px at ${size} px text, no script`, size, await n.eval(measure, width)), false));
    }

    assert.deepEqual(faults, [], `where a group's list stands in the top bar:\n  ${faults.join('\n  ')}`);
    console.log(`PASS: group-menu-phone — below 56.25em the bar folds and each group's list opens in place in the menu's column, under its name, pushing the items below it down, with its titles wrapped inside the window, a one-word name too long for a line included (${NARROW.length} windows at 16 and 24 px text, and a phone); where scripts do not run, the list stands just under the bar, across its width; from 56.25em up it hangs from the group's name, at least 12rem wide and as wide as its longest title (${WIDE.length} windows) (Tier 2)`);
  } finally {
    if (browser) await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
