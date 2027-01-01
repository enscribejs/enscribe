// A website's bar folds in a narrow window (notes/specs/master-document.md, "The bar folds in a narrow window"; #1065).
// Below 56.25em, where the bar's script runs, the bar is one row: the menu button (three lines, left of the site's
// name), the name and the corner with the gear; the bar's own <nav> is not drawn. The button opens it as a column
// under the bar, across its width, in the page's flow, and says so (aria-expanded); a group's list opens in place in
// the column and pushes the items below it down; Escape folds the menu and gives the focus back to the button. From
// 56.25em up the button is not drawn and the bar is as it was, its items on one row. Where scripts do not run, the
// bar does not fold. In the live copy, choosing a page from the open menu changes the page and folds the menu. One
// bar shown two ways: the folded bar's links are the wide bar's own. Skipped by the one rule for a test with no browser
// (#874; delivery-browser.mjs, browserToUse). Every input below was written for this test.

import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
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
</nav-group>
<item src="about" | About>
</nav>
`;
const PAGES = {
  home: ['Tide tables', 'Tide tables, read and explained.'],
  reading: ['Reading a table', 'How to read a table.'],
  charts: ['Charts', 'Charts of the coast.'],
  moon: ['The moon', 'The moon and the sun.'],
  about: ['About', 'Who wrote these pages.'],
};
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.emd': 'text/plain', '.json': 'application/json', '.svg': 'image/svg+xml' };

// What the bar shows: the boxes of its button, name, corner and menu, whether each is drawn, and the button's state.
function bar() {
  const header = document.querySelector('.enscribe-site-header');
  const box = (el) => { if (!el || !el.getClientRects().length) return null; const b = el.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom }; };
  const toggle = header.querySelector('.enscribe-site-menu-toggle');
  const nav = header.querySelector('.enscribe-site-nav');
  const items = [...nav.children].map((el) => ({ name: (el.querySelector('summary') ?? el).textContent.trim(), box: box(el.querySelector('summary') ?? el) }));
  const hs = getComputedStyle(header);
  const hb = header.getBoundingClientRect();
  return {
    header: { left: hb.left + parseFloat(hs.paddingLeft), right: hb.right - parseFloat(hs.paddingRight), top: hb.top, bottom: hb.bottom },
    toggle: box(toggle), expanded: toggle?.getAttribute('aria-expanded') ?? null, label: toggle?.getAttribute('aria-label') ?? null,
    brand: box(header.querySelector('.enscribe-site-brand')), corner: box(header.querySelector('.enscribe-shell-actions')),
    nav: box(nav), items, focusOnToggle: document.activeElement === toggle,
    controls: !!toggle && document.getElementById(toggle.getAttribute('aria-controls')) === nav,
    focus: document.activeElement?.className ?? '',
    wider: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
}
// One row: the boxes share a band of height.
const oneRow = (boxes) => Math.max(...boxes.map((b) => b.top)) < Math.min(...boxes.map((b) => b.bottom));
const px = (n) => Math.round(n * 10) / 10;

async function folds(p, where, faults, press = (sel) => p.click(sel)) {
  const closed = await p.eval(bar);
  if (!closed.toggle) { faults.push(`${where}: no menu button is drawn`); return; }
  if (closed.nav) faults.push(`${where}: the menu is drawn before the button is pressed`);
  if (closed.expanded !== 'false') faults.push(`${where}: the closed button says aria-expanded=${closed.expanded}`);
  if (closed.label !== 'Menu') faults.push(`${where}: the button is named ${closed.label}, not Menu`);
  if (!closed.controls) faults.push(`${where}: the button's aria-controls does not name the bar's <nav>`);
  if (!closed.brand || !closed.corner || !oneRow([closed.toggle, closed.brand, closed.corner])) faults.push(`${where}: the button, the name and the corner are not on one row`);
  if (closed.brand && closed.toggle.right > closed.brand.left + 0.5) faults.push(`${where}: the button does not stand left of the name`);
  // Opened: the menu, a column under the bar's row, across the bar within its padding, holding the bar's own items.
  await press('.enscribe-site-menu-toggle');
  const open = await p.eval(bar);
  if (open.expanded !== 'true') faults.push(`${where}: the open button says aria-expanded=${open.expanded}`);
  if (!open.nav) { faults.push(`${where}: the button does not open the menu`); return; }
  if (open.nav.top < Math.max(open.toggle.bottom, open.brand.bottom) - 0.5) faults.push(`${where}: the menu (top ${px(open.nav.top)}) is not under the bar's row`);
  if (Math.abs(open.nav.left - open.header.left) > 1 || Math.abs(open.nav.right - open.header.right) > 1) faults.push(`${where}: the menu runs ${px(open.nav.left)}–${px(open.nav.right)}, not across the bar (${px(open.header.left)}–${px(open.header.right)})`);
  const names = open.items.map((i) => i.name).join(', ');
  if (names !== 'Home, Guides, Background, About') faults.push(`${where}: the menu holds ${names}, not the bar's own items`);
  for (let i = 1; i < open.items.length; i++) {
    if (open.items[i].box && open.items[i - 1].box && open.items[i].box.top < open.items[i - 1].box.bottom - 0.5) faults.push(`${where}: ${open.items[i].name} does not stand under ${open.items[i - 1].name}`);
  }
  // A group's list opens in place: under its name, inside the menu's column, and the items below it move down.
  const aboutBefore = open.items.find((i) => i.name === 'About').box.top;
  await press('details.enscribe-site-dropdown > summary');
  const group = await p.eval(() => {
    const d = document.querySelector('details.enscribe-site-dropdown');
    const panel = d.querySelector('.enscribe-site-dropdown-panel');
    const b = panel.getBoundingClientRect();
    return { open: d.open, top: b.top, bottom: b.bottom, left: b.left, right: b.right, name: d.querySelector('summary').getBoundingClientRect().bottom,
      next: d.nextElementSibling.getBoundingClientRect().top, position: getComputedStyle(panel).position };
  });
  const after = await p.eval(bar);
  if (!group.open) faults.push(`${where}: a tap on the group's name does not open its list`);
  else {
    if (group.top < group.name - 0.5) faults.push(`${where}: the group's list (top ${px(group.top)}) is not under its name (${px(group.name)})`);
    if (group.left < after.nav.left - 0.5 || group.right > after.nav.right + 0.5) faults.push(`${where}: the group's list runs ${px(group.left)}–${px(group.right)}, outside the menu's column`);
    if (group.next < group.bottom - 0.5) faults.push(`${where}: the item after the group (top ${px(group.next)}) is not pushed below its list (${px(group.bottom)})`);
    if (after.items.find((i) => i.name === 'About').box.top <= aboutBefore) faults.push(`${where}: the items below the group did not move down`);
  }
  if (after.wider > 0.5) faults.push(`${where}: the open menu makes the page ${px(after.wider)} px wider than the window`);
  // Escape, one press, one layer: with the focus in the open group's list it closes the list and gives the focus back
  // to the group's name, and the menu stays open; the next press folds the menu and gives the focus back to the button.
  await p.eval(() => document.querySelector('details.enscribe-site-dropdown .enscribe-site-dropdown-item').focus());
  await p.press('Escape');
  const first = await p.eval(() => ({ group: document.querySelector('details.enscribe-site-dropdown').open, onName: document.activeElement === document.querySelector('details.enscribe-site-dropdown > summary') }));
  const firstBar = await p.eval(bar);
  if (first.group) faults.push(`${where}: Escape in the group's list does not close it`);
  if (!first.onName) faults.push(`${where}: after Escape in the group's list the focus is not on the group's name`);
  if (!firstBar.nav) faults.push(`${where}: Escape in the group's list also folds the menu (two layers in one press)`);
  await p.press('Escape');
  const escaped = await p.eval(bar);
  if (escaped.nav) faults.push(`${where}: Escape does not fold the menu`);
  if (escaped.expanded !== 'false') faults.push(`${where}: after Escape the button says aria-expanded=${escaped.expanded}`);
  if (!escaped.focusOnToggle) faults.push(`${where}: after Escape the focus is not on the button`);
  // With the focus outside the menu (on the site's name), Escape folds the menu and leaves the focus where it is.
  await press('.enscribe-site-menu-toggle');
  await p.eval(() => document.querySelector('.enscribe-site-brand').focus());
  await p.press('Escape');
  const fromName = await p.eval(bar);
  if (fromName.nav) faults.push(`${where}: Escape with the focus on the site's name does not fold the menu`);
  if (!/enscribe-site-brand/.test(fromName.focus)) faults.push(`${where}: Escape with the focus on the site's name moves it (to ${fromName.focus})`);
  // With the focus in the corner's open settings panel, Escape closes the panel, not the menu.
  await press('.enscribe-site-menu-toggle');
  const panel = await p.eval(() => {
    const d = document.querySelector('details.enscribe-shell-settings');
    if (!d) return false;
    d.open = true;
    d.querySelector('.enscribe-settings-panel input, .enscribe-settings-panel select, .enscribe-settings-panel button')?.focus();
    return true;
  });
  if (panel) {
    await p.press('Escape');
    const settings = await p.eval(() => document.querySelector('details.enscribe-shell-settings').open);
    const withPanel = await p.eval(bar);
    if (settings) faults.push(`${where}: Escape in the settings panel does not close it`);
    if (!withPanel.nav) faults.push(`${where}: Escape in the settings panel folds the menu too (two layers in one press)`);
  }
}

export async function run_tests() {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-phone-bar-'));
  let browser = null;
  let server = null;
  try {
    writeFileSync(join(dir, 'site.emd'), MASTER, 'utf8');
    for (const [name, [title, words]] of Object.entries(PAGES)) writeFileSync(join(dir, `${name}.emd`), `<meta>\n<title | ${title}>\n</meta>\n\n${words}\n`, 'utf8');
    for (const args of [['-o', 'out'], ['--live', '-o', 'live']]) {
      const r = spawnSync(process.execPath, [CLI, 'build', 'site.emd', ...args], { encoding: 'utf8', cwd: dir });
      assert.equal(r.status, 0, r.stderr);
    }
    const longDir = join(dir, 'long');
    mkdirSync(longDir);
    writeFileSync(join(longDir, 'site.emd'), MASTER.replace('<title | Tide tables>', '<title | The tide tables of the Menai Strait and the harbours around it>')
      .replace('</meta>', '</meta>\n\n<config repo="https://github.com/enscribejs/enscribe" />'), 'utf8');
    for (const [name, [title, words]] of Object.entries(PAGES)) writeFileSync(join(longDir, `${name}.emd`), `<meta>\n<title | ${title}>\n</meta>\n\n${words}\n`, 'utf8');
    const longRun = spawnSync(process.execPath, [CLI, 'build', 'site.emd', '-o', 'out'], { encoding: 'utf8', cwd: longDir });
    assert.equal(longRun.status, 0, longRun.stderr);
    const use = await browserToUse();
    if (!use) {
      console.log('SKIP: phone-bar in a real browser — no browser to run in (#874).');
      console.log('      Human check: on a phone, a website\'s bar is one row with a three-line menu button; pressing it shows the pages under the bar.');
      return;
    }
    server = createServer((req, res) => {
      let p = join(dir, decodeURIComponent(new URL(req.url, 'http://x').pathname));
      if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
      if (!p.startsWith(dir) || !existsSync(p) || !statSync(p).isFile()) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': TYPES[extname(p)] ?? 'application/octet-stream' }); res.end(readFileSync(p));
    });
    await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
    const base = `http://127.0.0.1:${server.address().port}`;
    browser = await openBrowser(use.driver, use.executable);
    const faults = [];
    const open = async (url, { size = 16, width = 360, phone = false, script = true } = {}) => {
      const p = await browser.page(false, { phone, script });
      if (size !== 16) await p.setDefaultFontSize(size);
      if (!phone) await p.setViewport({ width, height: 800 });
      await p.goto(url);
      return p;
    };
    // The built site, folded, at 16 and 24 px text, and on a phone as a phone is.
    for (const [size, width] of [[16, 360], [24, 360], [24, 600]]) await folds(await open(`${base}/out/`, { size, width }), `built, ${width} px at ${size} px text`, faults);
    const phone = await open(`${base}/out/`, { phone: true });
    await folds(phone, 'built, a phone (390 px, touch)', faults, (sel) => phone.tap(sel));
    // A long site name and a repository's mark in the corner: the button, the name and the corner still share one row,
    // the name's words wrapping in the room left, and nothing runs past the window.
    for (const size of [16, 24]) {
      const long = await (await open(`${base}/long/out/`, { size })).eval(bar);
      const where = `a long name and a repository, 360 px at ${size} px text`;
      if (!long.toggle || !long.brand || !long.corner || !oneRow([long.toggle, long.brand, long.corner])) faults.push(`${where}: the button, the name and the corner are not on one row`);
      else if (long.toggle.right > long.brand.left + 0.5 || long.brand.right > long.corner.left + 0.5) faults.push(`${where}: the button, the name and the corner do not stand in that order`);
      if (long.wider > 0.5) faults.push(`${where}: the bar makes the page ${px(long.wider)} px wider than the window`);
    }
    // Printed, the bar does not fold: no button, its items drawn.
    const printed = await open(`${base}/out/`);
    await printed.emulatePrint(true);
    const paper = await printed.eval(bar);
    if (paper.toggle || !paper.nav) faults.push(`printed: the bar folds (${paper.toggle ? 'the button is drawn' : 'its items are not drawn'})`);
    // From 56.25em up: no button, and the bar's items on one row, as before.
    for (const [size, width] of [[16, 1200], [24, 1400]]) {
      const wide = await (await open(`${base}/out/`, { size, width })).eval(bar);
      const where = `built, ${width} px at ${size} px text`;
      if (wide.toggle) faults.push(`${where}: the menu button is drawn in a wide window`);
      if (!wide.nav) faults.push(`${where}: the bar's items are not drawn`);
      else if (!oneRow(wide.items.map((i) => i.box).filter(Boolean))) faults.push(`${where}: the bar's items are not on one row`);
    }
    // Where scripts do not run, the bar does not fold: no button, its items drawn.
    const plain = await (await open(`${base}/out/`, { script: false })).eval(bar);
    if (plain.toggle) faults.push('built, 360 px, no script: the menu button is drawn');
    if (!plain.nav) faults.push('built, 360 px, no script: the bar\'s items are not drawn');
    // The live copy folds too, and choosing a page from the menu changes the page and folds the menu.
    const live = await open(`${base}/live/`);
    await live.waitFor('.enscribe-body', 8000);
    await folds(live, 'live, 360 px', faults);
    await live.eval(() => document.querySelector('.enscribe-site-menu-toggle')?.click());
    await live.eval(() => [...document.querySelectorAll('.enscribe-site-nav a')].find((a) => a.textContent.trim() === 'About')?.click());
    await new Promise((ok) => setTimeout(ok, 500));
    const chosen = await live.eval(() => ({ page: document.querySelector('.enscribe-body')?.textContent ?? '', expanded: document.querySelector('.enscribe-site-menu-toggle')?.getAttribute('aria-expanded'), nav: document.querySelector('.enscribe-site-nav').getClientRects().length > 0 }));
    if (!chosen.page.includes('Who wrote these pages.')) faults.push('live, 360 px: choosing About from the menu does not show its page');
    if (chosen.nav || chosen.expanded !== 'false') faults.push(`live, 360 px: after choosing a page the menu is still open (aria-expanded=${chosen.expanded})`);
    // Any page the reader goes to folds it: the site's name, outside the menu.
    await live.eval(() => document.querySelector('.enscribe-site-menu-toggle')?.click());
    await live.eval(() => document.querySelector('.enscribe-site-brand')?.click());
    await new Promise((ok) => setTimeout(ok, 500));
    const home = await live.eval(() => ({ page: document.querySelector('.enscribe-body')?.textContent ?? '', expanded: document.querySelector('.enscribe-site-menu-toggle')?.getAttribute('aria-expanded') }));
    if (!home.page.includes('Tide tables, read and explained.')) faults.push('live, 360 px: the site\'s name does not lead to the home page');
    if (home.expanded !== 'false') faults.push(`live, 360 px: after going to a page by the site's name the menu is still open (aria-expanded=${home.expanded})`);

    assert.deepEqual(faults, [], `a website's bar in a narrow window:\n  ${faults.join('\n  ')}`);
    console.log('PASS: phone-bar — below 56.25em a website\'s bar is one row, a menu button left of the name and the corner, its menu folded; the button opens the bar\'s own items as a column under the bar, a group opens in place pushing the items below it down, Escape closes one layer at a time (an open group\'s list, the settings panel, then the menu) and gives the focus back only from the menu; built and live, at 16 and 24 px text and on a phone, by a real tap; a long name and a repository\'s mark stay on one row; going to any page in the live copy folds it; from 56.25em up, printed, and where scripts do not run, the bar does not fold (Tier 2)');
  } finally {
    if (browser) await browser.close();
    if (server) server.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
