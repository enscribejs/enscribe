// <license> handler (#921) — a licence shows its name as a link to its `href`, marked rel="license", as Quarto's
// page does (packages/ehtml/elements/license.md, "On the page"). The document holds the name and the address; the
// link is made here, when the page is rendered, as an email's mailto: link is (handlers/email.js).
//
// A licence with no `href`, or with no words, shows its words alone. A link its words hold (a note's marker) is the
// page's one pass's to split around (lib/split-nested-links.js; #502): no tag's own code does, as the email's does not.

import { schemaDispatch } from '../interpret-plugin.js';

export function licenseHandler(state, node, vocab) {
  const el = schemaDispatch(state, node, vocab);
  const href = el.properties?.href;
  const words = el.children ?? [];
  if (!href || words.length === 0) return el;
  el.children = [{ type: 'element', tagName: 'a', properties: { rel: ['license'], href }, children: words }];
  return el;
}
