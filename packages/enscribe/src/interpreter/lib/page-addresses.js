// The page writer's step that writes the address of every file a page shows or links to: the fourth of the four places
// a name meets a folder or a page (#625; master-document.md §Path resolution, "A name from `/`").
//
// As a page is written (compileToHtml, once the page's own parts stand and before a website's links to its pages are
// written), this step visits every `src` and `href` of the page that names a file, and writes the address
// `pageAddressOf` gives it from the page's place (core/paths.js; file.data[ENSCRIBE_PAGE_PLACE]): a name from `/` from
// the page's place to the project's top, any other from the page's place to the folder its name is read in, a file a
// one-file page carries and shows as its bytes (a link to it is not: a browser does not follow a link to a `data:`
// address, and a one-file page carries no file it only links to). It lists each name as the document wrote it, a `?…`
// or `#…` tail left out: the files the page shows (a `src`) and links to (an `href`), and the PDF each picture's SVG is
// made of (`data-enscribe-pdf`, #907). That list is the one every build reads to copy, carry or make a page's files
// (delivery-modes.md §"What travels with a document"). Apart from it, it lists each picture the page shows by a web
// address, an `<img>`'s `src` as written (`web`, #1050), which a page that carries its files carries, and which it
// writes as its bytes when the page carries it; any other name on the web (a link, a video's, a frame's) keeps its
// address and is not listed.
//
// It visits Enscribe's elements and the HTML a document's text holds as written (a drawing, a table written in HTML) as
// one page: in that HTML it reads each tag by the one pattern of written HTML (core/html-tag.js), and each of its
// attributes as HTML spells it, and writes the value of its `src` or `href`. It writes nothing in code (`pre`, `code`),
// a script or a style. An element of a document written in HTML that is not one of Enscribe's tags is the author's own
// (htmlElementHandler marks it): the step leaves its addresses as written, and lists a name of it that is not from `/`,
// which a browser reads beside the page.

import { pageAddressOf, namesAFile, fromTheTop } from '../../core/paths.js';
import { isWebAddress } from '../../core/web-address.js';
import { TAGS } from '../../core/html-tag.js';

// What the page shows as written: code, and the text of a script or a style.
const AS_WRITTEN = new Set(['pre', 'code', 'script', 'style']);

const decodeAttr = (v) => v
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const encodeAttr = (v) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
const untailed = (value) => String(value).replace(/[?#].*$/, '');

/** A list of no names. `web`: the pictures the page shows by a web address, as written (#1050), which a page that
 *  carries its files carries; a link to one is not listed. */
export const noNames = () => ({ shown: [], linked: [], pdfs: new Map(), web: [] });

/** The names of several pages, each once, in their order: a book's pages, written from one run. */
export function joinNames(lists) {
  const all = noNames();
  for (const names of lists) {
    if (!names) continue;
    for (const name of names.shown) if (!all.shown.includes(name)) all.shown.push(name);
    for (const name of names.linked) if (!all.linked.includes(name)) all.linked.push(name);
    for (const [name, pdf] of names.pdfs) all.pdfs.set(name, pdf);
    for (const name of names.web ?? []) if (!all.web.includes(name)) all.web.push(name);
  }
  return all;
}

/**
 * Write the address of every file the page shows or links to, from the page's place, and list the names.
 * @param {object} tree - the page's HTML tree (hast), written in place.
 * @param {{ here?: string, top?: string, carried?: object|null }} [place] - where the page stands (`pageAddressOf`).
 * @returns {{ shown: string[], linked: string[], pdfs: Map<string, string>, web: string[] }} the names, as the document
 *   wrote them
 */
export function writePageAddresses(tree, place = {}) {
  const names = noNames();
  const placeOf = { src: place, href: place.carried ? { ...place, carried: null } : place };
  const list = (attr, value) => {
    const name = untailed(value);
    const into = attr === 'src' ? names.shown : names.linked;
    if (name && !into.includes(name)) into.push(name);
    return name;
  };
  // A picture the page shows by a web address keeps its address, unless the page carries it (#1050).
  const listWeb = (value) => { if (!names.web.includes(value)) names.web.push(value); };
  const visit = (node) => {
    if (node.type === 'raw') {
      node.value = writeWrittenHtml(String(node.value), placeOf, list, names, listWeb);
      return;
    }
    if (node.type === 'element') {
      if (AS_WRITTEN.has(node.tagName)) return;
      const own = node.data?.authorsOwn === true;
      const props = node.properties ?? {};
      for (const attr of ['src', 'href']) {
        const value = props[attr];
        if (isWebAddress(value)) {
          // A picture shown by a web address (#1050): listed apart, and written as its bytes where the page carries it.
          if (!own && attr === 'src' && node.tagName === 'img') {
            listWeb(value);
            props.src = pageAddressOf(value, placeOf.src);
          }
          continue;
        }
        if (typeof value !== 'string' || !namesAFile(value)) continue;
        if (own) {
          if (!fromTheTop(value)) list(attr, value);
          continue;
        }
        const name = list(attr, value);
        if (attr === 'src' && typeof props.dataEnscribePdf === 'string') names.pdfs.set(name, untailed(props.dataEnscribePdf));
        props[attr] = pageAddressOf(value, placeOf[attr]);
      }
    }
    for (const child of node.children ?? []) visit(child);
  };
  visit(tree);
  return names;
}

// An attribute of a tag written as text, as HTML writes one: the space before it, its name, and its value, in double
// quotes, in single quotes or in none. Read one after another from the tag's name on, so the words of one attribute's
// value (`alt="a src='x'"`) are never read as another attribute.
const ATTRIBUTE = /(\s+)([^\s"'>\/=]+)(?:(\s*=\s*)("[^"]*"|'[^']*'|[^\s"'=<>`]+))?/g;
const valueOf = (written) => decodeAttr(/^["']/.test(written) ? written.slice(1, -1) : written);

/**
 * The same step over HTML written as text: each tag's `src` and `href`, as HTML spells them (any space before them,
 * either quote or none, any case), outside code, a script and a style. A value the step writes anew is written in double
 * quotes; every other part of the tag stays as written.
 */
function writeWrittenHtml(html, placeOf, list, names, listWeb) {
  let out = '';
  let at = 0;
  let code = 0;
  for (const m of html.matchAll(TAGS)) {
    const [tag, , close, element] = m;
    const name = element?.toLowerCase();
    if (name === 'pre' || name === 'code') code += close ? -1 : 1;
    if (!element || close || code > 0) continue;
    const head = 1 + element.length;   // `<` and the tag's name
    const rest = tag.slice(head);
    const attributes = [...rest.matchAll(ATTRIBUTE)].filter((a) => a[4] !== undefined);
    const pdf = attributes.find((a) => a[2].toLowerCase() === 'data-enscribe-pdf');
    let written = '';
    let last = 0;
    for (const a of attributes) {
      const attr = a[2].toLowerCase();
      if (attr !== 'src' && attr !== 'href') continue;
      const value = valueOf(a[4]);
      if (isWebAddress(value)) {
        if (attr !== 'src' || name !== 'img') continue;   // only a picture is carried (#1050)
        listWeb(value);
      } else if (!namesAFile(value)) continue;
      else {
        const listedAs = list(attr, value);
        if (attr === 'src' && pdf) names.pdfs.set(listedAs, untailed(valueOf(pdf[4])));
      }
      const address = pageAddressOf(value, placeOf[attr]);
      if (address === value) continue;
      written += `${rest.slice(last, a.index)}${a[1]}${a[2]}${a[3]}"${encodeAttr(address)}"`;
      last = a.index + a[0].length;
    }
    if (last === 0) continue;
    out += html.slice(at, m.index) + tag.slice(0, head) + written + rest.slice(last);
    at = m.index + tag.length;
  }
  return at === 0 ? html : out + html.slice(at);
}
