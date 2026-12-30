// An article with its contents beside the text and its notes in the margin (notes/specs/sidenotes.md, "Beside a
// contents sidebar"; page-columns.md; #705): above the breakpoint the notes stand in the right margin, next to the
// text, and the contents in the margin the author chose. On the left: contents, text, notes. On the right the contents
// stand in the notes' margin, over the notes, which pass behind them, as a book's list does. In a real browser, for both
// sides, in a wide window (1600 px) and a narrower one (1100 px). Skipped, by the one rule for a test with no browser
// (#874; delivery-browser.mjs, browserToUse).

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { browserToUse, openBrowser } from './delivery-browser.mjs';

const CLI = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'enscribe.js');
const article = (side) => `<meta type=article>
<title | Two parts>
</meta>

<config +toc toc-location=${side} note-position=margin />

<# The first part #>

${'These words fill the first part of the page. '.repeat(8)}A note stands here.<note | The first note.>

<# The second part #>

${'These words fill the second part. '.repeat(10)}Another note stands here.<note | The second note.>
`;
// The columns, from left to right, for each side the contents can stand on; on the right the contents share the
// notes' margin.
const ORDER = { left: ['contents', 'text', 'notes'], right: ['text', 'notes'] };
const WIDTHS = [1600, 1100];   // wide enough for contents, text and notes (page-columns.md, "When a page becomes one column")

export async function run_tests() {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-contents-notes-'));
  let browser = null;
  try {
    for (const side of Object.keys(ORDER)) {
      writeFileSync(join(dir, `${side}.emd`), article(side), 'utf8');
      const r = spawnSync(process.execPath, [CLI, 'build', `${side}.emd`, '-o', `${side}.html`], { encoding: 'utf8', cwd: dir });
      assert.equal(r.status, 0, r.stderr);
    }
    const use = await browserToUse();
    if (!use) {
      console.log('SKIP: contents-beside-notes in a real browser — no browser to run in (#874).');
      console.log('      Human check: an article with toc-location=right and note-position=margin shows its text, then its notes with its contents over them.');
      return;
    }
    browser = await openBrowser(use.driver, use.executable);
    const p = await browser.page(false);
    const faults = [];
    for (const side of Object.keys(ORDER)) {
      await p.goto(pathToFileURL(join(dir, `${side}.html`)).href);
      for (const width of WIDTHS) {
        await p.setViewport({ width, height: 900 });
        // Each column's left and right edge; the notes' column runs from the leftmost note to the rightmost.
        const columns = await p.eval(() => {
          const edges = (els) => {
            const boxes = els.filter((el) => el.getClientRects().length > 0).map((el) => el.getBoundingClientRect());
            return boxes.length ? { left: Math.min(...boxes.map((b) => b.left)), right: Math.max(...boxes.map((b) => b.right)), count: boxes.length } : null;
          };
          return {
            text: edges([document.querySelector('.enscribe-body')].filter(Boolean)),
            contents: edges([document.querySelector('.enscribe-toc')].filter(Boolean)),
            notes: edges([...document.querySelectorAll('sidenote')]),
          };
        });
        const where = `toc-location=${side}, ${width} px`;
        const missing = Object.keys(columns).filter((name) => !columns[name]);
        if (missing.length) { faults.push(`${where}: no ${missing.join(', ')} shown`); continue; }
        if (columns.notes.count !== 2) faults.push(`${where}: ${columns.notes.count} notes in the margin, not 2`);
        const order = ORDER[side];
        for (let i = 1; i < order.length; i++) {
          const [a, b] = [columns[order[i - 1]], columns[order[i]]];
          if (a.right > b.left + 1) faults.push(`${where}: the ${order[i - 1]} (${Math.round(a.left)}–${Math.round(a.right)}) do not stand left of the ${order[i]} (${Math.round(b.left)}–${Math.round(b.right)})`);
        }
        const wide = (c) => c.right - c.left;
        if (wide(columns.text) <= Math.max(wide(columns.contents), wide(columns.notes))) faults.push(`${where}: the text (${Math.round(wide(columns.text))} px) is not the widest column (contents ${Math.round(wide(columns.contents))} px, notes ${Math.round(wide(columns.notes))} px)`);
        if (side === 'right' && (Math.abs(columns.contents.left - columns.notes.left) > 1 || columns.contents.right > columns.notes.right + 1)) {
          faults.push(`${where}: the contents (${Math.round(columns.contents.left)}–${Math.round(columns.contents.right)}) do not stand in the notes' margin (${Math.round(columns.notes.left)}–${Math.round(columns.notes.right)})`);
        }
        if (columns[order[0]].left < 0 || columns[order[order.length - 1]].right > width + 1) faults.push(`${where}: a column runs off the window`);
      }
    }
    assert.deepEqual(faults, [], `the columns of an article with its contents beside the text and its notes in the margin:\n  ${faults.join('\n  ')}`);
    console.log(`PASS: contents-beside-notes — with the contents on the left and on the right, at ${WIDTHS.join(' and ')} px, the notes stand next to the text, the contents in the chosen margin (on the right, over the notes), and the text is the widest column (Tier 2)`);
  } finally {
    if (browser) await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
