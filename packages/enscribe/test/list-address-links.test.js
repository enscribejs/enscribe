// #492, E10 — a DOI or a web address in the list of references is a link (cite.md, "The list's addresses are links").
//
// The list printed an entry's DOI as plain words. A Quarto page and LaTeX with hyperref print it as a link (measured
// 24 December, Quarto 1.11.9 and biblatex with hyperref), so the list does too: citeproc's own option, on the engine
// that formats the list.
//
// Every document below was written for this test.

import assert from 'node:assert/strict';
import { buildEnscribePipeline } from '../src/interpreter/index.js';

const LIBRARY = `
<data>
<library bibtex |
@article{kern2016, author = {Kern, Ivo and Lund, Pia}, title = {Field Notes on Wells}, journal = {Water Letters}, year = {2016}, doi = {10.5555/wells.2016}, url = {https://example.org/wells}}
@article{moss2021, author = {Moss, Ada}, title = {Rain on Dry Soil}, journal = {Water Letters}, year = {2021}, url = {https://example.org/rain}}
>
</data>
`;

/** The list of references' entries, and the page's citations. */
function page(style) {
  const html = String(buildEnscribePipeline({ embedResources: false }).processSync(
    `<config citation-style=${style} />\n\nIt rises <cite @kern2016>, and falls <cite @moss2021>.\n${LIBRARY}`));
  const article = (/<article\b[\s\S]*<\/article>/.exec(html) ?? [''])[0];
  return {
    entries: Object.fromEntries([...article.matchAll(/<div id="ref-([^"]+)"[^>]*class="csl-entry">([\s\S]*?)<\/div>\s*(?=<div id="ref-|<\/div>)/g)].map((m) => [m[1], m[2]])),
    citations: [...article.matchAll(/<cite class="cite"[^>]*>([\s\S]*?)<\/cite>/g)].map((m) => m[1]),
  };
}

export async function run() {
  for (const style of ['apa', 'vancouver']) {
    const { entries, citations } = page(style);
    assert.match(entries.kern2016 ?? '', /<a href="https:\/\/doi\.org\/10\.5555\/wells\.2016">/, `${style}: an entry's DOI is a link: ${entries.kern2016}`);
    assert.match(entries.moss2021 ?? '', /<a href="https:\/\/example\.org\/rain">https:\/\/example\.org\/rain<\/a>/, `${style}: an entry's web address is a link: ${entries.moss2021}`);
    assert.ok(citations.every((c) => !/<a\b/.test(c)), `${style}: a citation holds no link yet: ${JSON.stringify(citations)}`);
  }
  console.log("PASS: list-address-links — in apa and vancouver, an entry's DOI and web address in the list of references are links");
}
