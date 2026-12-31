// The issue numbers of the generated pages "What translates" and "What Markdown works" link to their issues
// (notes/specs/documentation.md, "What translates"; docs-gen/issue-links.mjs). The page is read as the parser reads it
// (review 4, row 18.3): a number in the page's words is linked, and one in code, in a setting's value or in an id is
// left as typed. Inside a table with bars, the link's own bar is written `\|`.
//
// Every page below was written for this test.

import assert from 'node:assert/strict';
import { linkIssues } from '../../../docs-gen/issue-links.mjs';

const REPO = 'https://example.org/owner/project';
const link = (n, bar = '|') => `<a href="${REPO}/issues/${n}" ${bar} #${n}>`;

export function run_tests() {
  {
    const { page, linked } = linkIssues('A ruling will change it (#480).\n', REPO);
    assert.equal(page, `A ruling will change it (${link(480)}).\n`);
    assert.equal(linked, 1);
    console.log('PASS: issue links — a number in the words is a link to its issue');
  }
  {
    const text = 'In code: `#12` and <`#13`>.\n\n<``` |\n#14\n```>\n\nAn address: <a https://example.org/x#15 | there>. Bold: **(#16)**.\n';
    const { page, linked } = linkIssues(text, REPO);
    assert.equal(linked, 1, `only the number in bold words is linked: ${page}`);
    assert.ok(page.includes(`**(${link(16)})**`), 'a number in bold words is linked');
    for (const n of [12, 13, 14, 15]) assert.ok(page.includes(`#${n}`) && !page.includes(`issues/${n}"`), `#${n} is left as typed`);
    console.log('PASS: issue links — a number in code, a code block or an address is left as typed');
  }
  {
    const bare = '| Row | Note |\n|---|---|\n| one | see #480 and `#9` |\n';
    assert.equal(linkIssues(bare, REPO).page, `| Row | Note |\n|---|---|\n| one | see ${link(480, '\\|')} and \`#9\` |\n`,
      'in a table with bars, the link\'s bar is written \\|');
    const tagged = '<table md>\n| Row | Note |\n|---|---|\n| one | see #480 |\n</table>\n\nAfter #7.\n';
    assert.equal(linkIssues(tagged, REPO).page, `<table md>\n| Row | Note |\n|---|---|\n| one | see ${link(480, '\\|')} |\n</table>\n\nAfter ${link(7)}.\n`,
      'in a <table md> too, and not after it');
    console.log('PASS: issue links — in a table with bars, the link\'s bar is written \\|');
  }
}
