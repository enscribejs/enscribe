// Tests for the bibliography plugin.
//
// Covers:
//   - No list written: none is added, the works stay on the tree's root, and the run warns once (reply 39-87)
//   - Author-placed: <bibliography> in article-back replaced with __bibliography, with no heading (reply 39-85)
//   - Empty order: no citations resolved → no bibliography generated
//   - Author-placed with no citations: a placeholder where it stands, and a warning
//   - id="ref-KEY" injected into bibliography entries (regex transform)

import assert from 'node:assert/strict';
import { Cite } from '../../src/interpreter/lib/citation-js.js';
import { enscribeBibliography } from '../../src/interpreter/plugins/bibliography.js';
import { bibliographyHandler } from '../../src/interpreter/handlers/cite.js';
import { makeTag } from '../../src/core/tag.js';
import { isEnscribeTag } from '../../src/interpreter/lib/ast-helpers.js';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeFile(citeInstance, order = [], style = 'apa') {   // a style citation-js has: since 0.8 another name throws (the pipeline's guard never passes one)
  const _messages = [];
  return {
    data: {
      enscribeCitations: { cite: citeInstance, order, style },
    },
    // #413 L7: capture the second channel (the CLI/console warning) so tests can assert it.
    message: (m) => _messages.push(String(m)),
    _messages,
  };
}

function makeFileNoCitations() {
  return { data: {} };
}

/** Build an article tree with optional article-back and optional back children. */
function makeArticleTree({ backChildren = null } = {}) {
  const body = makeTag('article-body', []);
  const front = makeTag('article-front', []);
  const articleContent = [front, body];
  if (backChildren !== null) {
    const back = makeTag('article-back', backChildren);
    articleContent.push(back);
  }
  const article = makeTag('article', articleContent);
  return { type: 'root', children: [article] };
}

function getArticleBack(tree) {
  const article = tree.children[0];
  return article.content.find(n => isEnscribeTag(n, 'article-back'));
}

const TEST_BIBTEX = `
@article{Smith2020,
  author  = {Smith, John},
  title   = {A Study},
  journal = {Journal},
  year    = {2020}
}
@article{Jones2019,
  author  = {Jones, Kate},
  title   = {Another Study},
  journal = {Science},
  year    = {2019}
}
`.trim();

// ─── Tests ────────────────────────────────────────────────────────────────────

export function run() {

  // --- No list written: none is added, the works stay on the tree's root, and the run warns once (reply 39-87) ---
  {
    const cite = new Cite(TEST_BIBTEX);
    const file = makeFile(cite, ['Smith2020']);
    const tree = makeArticleTree({ backChildren: [] });
    enscribeBibliography()(tree, file);
    assert.equal(getArticleBack(tree).content.length, 0, 'no list is added to article-back');
    assert.deepEqual(tree.data?.worksInNoList?.map((e) => e.id), ['Smith2020'], 'the works cited stay on the tree\'s root, for JATS');
    assert.equal(file._messages.filter((m) => /cites works but has no list of references/.test(m)).length, 1, 'one warning');
    // A document with no back matter gets none.
    const bare = makeArticleTree({ backChildren: null });
    enscribeBibliography()(bare, makeFile(new Cite(TEST_BIBTEX), ['Jones2019']));
    assert.equal(getArticleBack(bare), undefined, 'no article-back is made');
    console.log('PASS: bibliography: no list written — none added, the works kept on the tree\'s root, one warning');
  }

  // --- Author-placed <bibliography> in article-back is replaced ---
  {
    const cite = new Cite(TEST_BIBTEX);
    const file = makeFile(cite, ['Smith2020']);
    // Author placed an explicit <bibliography> in article-back.
    const explicitBibTag = makeTag('bibliography');
    const tree = makeArticleTree({ backChildren: [explicitBibTag] });
    enscribeBibliography()(tree, file);

    const back = getArticleBack(tree);
    assert.equal(back.content.length, 1, 'still one node after replacement');
    assert.equal(back.content[0].tagname, '__bibliography', 'author-placed tag replaced');
    assert.equal(back.content[0].kwargs.headingHtml, undefined, 'with no heading: a list has none of its own');
    // Original makeTag object should be gone.
    assert.notEqual(back.content[0], explicitBibTag, 'original placeholder node replaced');
    console.log('PASS: bibliography: author-placed <bibliography> replaced');
  }

  // --- The rendered list takes its marker's id (#187, part 5b): a link or a reference to it reaches it ---
  {
    const file = makeFile(new Cite(TEST_BIBTEX), ['Smith2020']);
    const tree = makeArticleTree({ backChildren: [makeTag('bibliography', [], { id: 'references' })] });
    enscribeBibliography()(tree, file);
    const list = getArticleBack(tree).content[0];
    assert.equal(list.id, 'references', 'the rendered list takes the id of the marker it replaces');
    assert.equal(bibliographyHandler(null, list).properties.id, 'references', 'and the page writes it');
    // An authored marker with no citations: the placeholder takes its id too.
    const empty = makeArticleTree({ backChildren: [makeTag('bibliography', [], { id: 'references' })] });
    enscribeBibliography()(empty, makeFile(new Cite(TEST_BIBTEX), []));
    assert.equal(getArticleBack(empty).content[0].id, 'references', 'the empty list\'s placeholder takes the marker\'s id');
    // A marker with no id has none.
    const plain = makeArticleTree({ backChildren: [makeTag('bibliography')] });
    enscribeBibliography()(plain, makeFile(new Cite(TEST_BIBTEX), ['Smith2020']));
    assert.deepEqual(bibliographyHandler(null, getArticleBack(plain).content[0]).properties, {}, 'a marker with no id gives a list with none');
    console.log('PASS: bibliography: the rendered list takes its marker\'s id, and the page writes it');
  }

  // --- Author-placed preserved at same index (not moved to end) ---
  {
    const cite = new Cite(TEST_BIBTEX);
    const file = makeFile(cite, ['Smith2020']);
    // note-list before bibliography.
    const noteList = makeTag('note-list');
    const explicitBibTag = makeTag('bibliography');
    const tree = makeArticleTree({ backChildren: [noteList, explicitBibTag] });
    enscribeBibliography()(tree, file);

    const back = getArticleBack(tree);
    assert.equal(back.content.length, 2, 'two nodes in back');
    assert.equal(back.content[0].tagname, 'note-list', 'note-list still at index 0');
    assert.equal(back.content[1].tagname, '__bibliography', '__bibliography at index 1 (author position)');
    console.log('PASS: bibliography: author-placed position preserved');
  }

  // --- Empty order: no bibliography generated, no-op ---
  {
    const cite = new Cite(TEST_BIBTEX);
    const file = makeFile(cite, []); // empty order
    const tree = makeArticleTree({ backChildren: [] });
    enscribeBibliography()(tree, file);

    const back = getArticleBack(tree);
    assert.equal(back.content.length, 0, 'no bibliography when order empty');
    console.log('PASS: bibliography: no-op when order is empty');
  }

  // --- #413 L7: author-placed <bibliography> with no citations → a PLACEHOLDER where it stands + warn ---
  // (was: silently removed — assert content.length === 0. The doctrine: a produces-nothing AUTHORED
  //  placement element leaves a visible placeholder + a warning, never a silent splice-out.)
  {
    const cite = new Cite(TEST_BIBTEX);
    const file = makeFile(cite, []); // no citations resolved
    const explicitBibTag = makeTag('bibliography');
    const tree = makeArticleTree({ backChildren: [explicitBibTag] });
    enscribeBibliography()(tree, file);

    const back = getArticleBack(tree);
    // Channel 1: the placeholder is present (not removed) — a __bibliography node where the marker stood.
    assert.equal(back.content.length, 1, 'L7: an authored empty <bibliography> leaves a visible placeholder (not removed)');
    assert.equal(back.content[0].tagname, '__bibliography', 'L7: the placeholder is a __bibliography node');
    assert.equal(back.content[0].kwargs.bibBodyHtml, '', 'L7: the list holds no work; its placeholder is the handler\'s, from lib/empty-list.js');
    // Channel 2: the CLI/console warning fired.
    assert.ok(file._messages.some((m) => /authored <bibliography> resolved no citations/.test(m)),
      'L7: a warning names the empty authored bibliography (second channel)');
    console.log('PASS: #413 L7 — an authored empty <bibliography> renders a placeholder + warns (both channels)');
  }

  // --- #413 L7: the DEFAULT no-cites path (no <bibliography> authored) still renders NOTHING ---
  {
    const cite = new Cite(TEST_BIBTEX);
    const file = makeFile(cite, []); // no citations resolved
    const tree = makeArticleTree({ backChildren: [] }); // author wrote NO bibliography
    enscribeBibliography()(tree, file);
    const back = getArticleBack(tree);
    assert.equal(back.content.length, 0, 'L7: no placeholder when the author wrote no <bibliography> (gated on authored)');
    assert.equal(file._messages.length, 0, 'L7: no warning when nothing was authored');
    console.log('PASS: #413 L7 — the default (unauthored) no-cites path stays silent');
  }

  // --- No citations: no-op ---
  {
    const file = makeFileNoCitations();
    const tree = makeArticleTree({ backChildren: [] });
    enscribeBibliography()(tree, file);

    const back = getArticleBack(tree);
    assert.equal(back.content.length, 0, 'no bibliography when no citations loaded');
    console.log('PASS: bibliography: no-op when no citations loaded at all');
  }

  // --- id="ref-KEY" injected into bibliography entries ---
  {
    const cite = new Cite(TEST_BIBTEX);
    const file = makeFile(cite, ['Smith2020', 'Jones2019']);
    const tree = makeArticleTree({ backChildren: [makeTag('bibliography')] });
    enscribeBibliography()(tree, file);

    const back = getArticleBack(tree);
    const bibNode = back.content[0];
    const html = bibNode.kwargs.bibBodyHtml;

    // Each entry should have id="ref-KEY" injected.
    assert.ok(html.includes('id="ref-Smith2020"'), 'id="ref-Smith2020" injected');
    assert.ok(html.includes('id="ref-Jones2019"'), 'id="ref-Jones2019" injected');
    // data-csl-entry-id should still be present alongside.
    assert.ok(html.includes('data-csl-entry-id="Smith2020"'), 'data-csl-entry-id preserved');
    console.log('PASS: bibliography: id="ref-KEY" injected into entries');
  }
}
