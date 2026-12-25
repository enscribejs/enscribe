// The licence's place on the page (#921; notes/specs/interpreter.md §4.1a; render-quality.md §4, "The licence"): the
// document's licence ends the page, after its list of notes and its list of references, as Quarto's page sets the
// licence named in its metadata under "Reuse" (reply 71 to session 39: "as Quarto").
//
// Where the licence stands is the page's choice, not the document's, so this pass changes only the page, after toHast,
// as splitBlockParagraphs and smartTypography do. The tree keeps the licence in <meta>, and every reader of the tree,
// the JATS export among them, finds it there. Each <license> of the document's title block (<article> or <book> > its
// front > <title-block>) goes to the end of the document's back region, which the pass makes when the page has none.
// A book part's title block and a box's keep their licence. The licence's handler makes its link; the stylesheet
// writes "Reuse".

const isElement = (node, name) => node?.type === 'element' && node.tagName === name;
const childNamed = (node, name) => (node?.children ?? []).find((child) => isElement(child, name));

/** Move the document's licences from its title block to the end of its back region, in place. */
export function placeLicense(hast) {
  const doc = (hast?.children ?? []).find((node) => isElement(node, 'article') || isElement(node, 'book'));
  const block = childNamed(childNamed(doc, `${doc?.tagName}-front`), 'title-block');
  if (!block) return;
  const licenses = block.children.filter((node) => isElement(node, 'license'));
  if (licenses.length === 0) return;
  block.children = block.children.filter((node) => !licenses.includes(node));
  let back = childNamed(doc, `${doc.tagName}-back`);
  if (!back) {
    back = { type: 'element', tagName: `${doc.tagName}-back`, properties: {}, children: [] };
    doc.children.push(back);
  }
  back.children.push(...licenses);
}
