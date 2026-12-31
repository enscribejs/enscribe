// The page "Upgrading" is made from the changelog's tables "What breaks" (docs-gen/upgrade-page.mjs;
// notes/specs/documentation.md, the page table): for each version with such a part, newest first, a section, with one
// table for each group of rows, each row as the changelog writes it.
//
// Every changelog below was written for this test.

import assert from 'node:assert/strict';
import { upgradePage } from '../../../docs-gen/upgrade-page.mjs';

const changelog = (unreleased, older = '') => `# Changelog

Words about the file.

## Unreleased

${unreleased}
${older}
## 1.0.0 — 2026-01-01

### New

- Something.
`;

const TABLE = `### What breaks for a document written for 1.0.0

| In 1.0.0 you wrote | In 2.0 | What to do |
|---|---|---|
| **Settings** | | |
| \`<config toc />\` | \`<config +toc />\` | Add \`+\`. |
| **Tables** | | |
| \`a \\| b\` | one cell | Nothing. |

### Writing a book

- A line.
`;

export function run_tests() {
  {
    const page = upgradePage(changelog(TABLE), '2.0.0');
    assert.match(page, /<# From 1\.0\.0 to 2\.0\.0 #>/, 'the section names the version before and the version the package names');
    assert.ok(page.includes('<## Settings ##>\n\n<table md>\n| In 1.0.0 you wrote | In 2.0 | What to do |\n|---|---|---|\n| `<config toc />` | `<config +toc />` | Add `+`. |\n</table>'),
      `one table for each group, each row as written:\n${page}`);
    assert.ok(page.includes('| `a \\| b` | one cell | Nothing. |'), 'a row keeps its escaped bar as written');
    assert.ok(!page.includes('A line.'), 'the other parts of the changelog are not on the page');
    console.log('PASS: upgrade page — a version\'s table "What breaks", one table for each group, each row as written');
  }
  {
    const older = `## 1.5.0 — 2026-06-01

${TABLE.replaceAll('1.0.0', '1.2.0')}
## 1.2.0 — 2026-03-01

- Words.
`;
    const page = upgradePage(changelog(TABLE.replaceAll('1.0.0', '1.5.0'), older), '2.0.0');
    const first = page.indexOf('From 1.5.0 to 2.0.0');
    const second = page.indexOf('From 1.2.0 to 1.5.0');
    assert.ok(first > 0 && second > first, `newest first, each version from the one before it (${first}, ${second})`);
    assert.ok(!page.includes('From 1.0.0'), 'a version with no such part has no section');
    console.log('PASS: upgrade page — every version with a table, newest first, from the version before it');
  }
  {
    assert.throws(() => upgradePage(changelog('### Writing a book\n\n- A line.\n'), '2.0.0'), /no section of the changelog/, 'no table: the page is not made');
    assert.throws(() => upgradePage(changelog(TABLE.replace('| **Settings** | | |\n', '')), '2.0.0'), /a row before its first group/, 'a row before any group: the page is not made');
    console.log('PASS: upgrade page — a changelog with no table, or a row before any group, is refused');
  }
}
