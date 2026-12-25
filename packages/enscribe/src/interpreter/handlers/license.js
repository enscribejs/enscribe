// <license> handler (#921) — a licence shows its name as a link to its `href`, marked rel="license", as Quarto's
// page does (packages/ehtml/elements/license.md, "On the page"). The document holds the name and the address; the
// link is made here, when the page is rendered, as an email's mailto: link is (handlers/email.js).
//
// A licence with no `href`, or with no words, shows its words alone. Words that hold a link of their own are left as
// they are, so no link is put inside a link.

import { schemaDispatch } from '../interpret-plugin.js';

export function licenseHandler(state, node, vocab) {
  const el = schemaDispatch(state, node, vocab);
  const href = el.properties?.href;
  const words = el.children ?? [];
  if (!href || words.length === 0 || holdsLink(words)) return el;
  el.children = [{ type: 'element', tagName: 'a', properties: { rel: ['license'], href }, children: words }];
  return el;
}

/** Whether any of the nodes is, or holds, a link. */
function holdsLink(nodes) {
  return nodes.some((n) => n.type === 'element' && (n.tagName === 'a' || holdsLink(n.children ?? [])));
}
