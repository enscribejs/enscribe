// #492, E10 — a DOI or a web address in the list of references is a link (cite.md, "The list's addresses are links").
//
// The list printed an entry's DOI as plain words. A Quarto page and LaTeX with hyperref print it as a link (measured
// on 24 December 2026, Quarto 1.11.9 and biblatex with hyperref), so the list does too: citation-js's option
// `hyperlinks`, which turns on citeproc's `wrap_url_and_doi`, on the engine that formats the list.
//
// citeproc writes the address into the link's `href="…"` and escapes only `&`, `<` and `>`. A `"` in a library's
// address would end the attribute, and the rest of the address would be read as the link's attributes. citation-js's
// BibTeX reader writes a `"` in a `url` field as `%22`, but not one in a `doi` field, and its CSL-JSON reader writes
// neither. So the libraries' merge writes a `"` in an entry's URL or DOI as `%22` (interpreter.md §3.5, "An entry's
// addresses"), in a copy, so each library's own entries keep what was read.
//
// Every document below was written for this test.

import assert from 'node:assert/strict';
import { buildEnscribePipeline } from '../src/interpreter/index.js';

const LIBRARY = `
<data>
<library bibtex |
@article{kern2016, author = {Kern, Ivo and Lund, Pia}, title = {Field Notes on Wells}, journal = {Water Letters}, year = {2016}, doi = {10.5555/wells.2016}, url = {https://example.org/wells}}
@article{moss2021, author = {Moss, Ada}, title = {Rain on Dry Soil}, journal = {Water Letters}, year = {2021}, url = {https://example.org/rain}}
@article{reed2019, author = {Reed, Cy}, title = {Dry Sand}, journal = {Water Letters}, year = {2019}, doi = {10.5555/dry"onfocus="alert(2)}}
>
<library csl-json |
[{"id": "quill2018", "type": "article-journal", "title": "Wet Sand", "container-title": "Water Letters", "author": [{"family": "Quill", "given": "Bo"}], "issued": {"date-parts": [[2018]]}, "URL": "https://example.org/sand\\"onmouseover=\\"alert(1)"}]
>
</data>
`;

/** The page's HTML, its list of references' entries by key, and the run's file. */
function page(style) {
  const file = buildEnscribePipeline({ embedResources: false }).processSync(
    `<config citation-style=${style} />\n\nIt rises <cite @kern2016>, falls <cite @moss2021>, and stays <cite @quill2018; @reed2019>.\n\n<bibliography />\n${LIBRARY}`);
  const html = String(file);
  const article = (/<article\b[\s\S]*<\/article>/.exec(html) ?? [''])[0];
  return {
    article,
    entries: Object.fromEntries([...article.matchAll(/<div id="ref-([^"]+)"[^>]*class="csl-entry">([\s\S]*?)<\/div>\s*(?=<div id="ref-|<\/div>)/g)].map((m) => [m[1], m[2]])),
    file,
  };
}

export async function run() {
  for (const style of ['apa', 'vancouver']) {
    const { article, entries, file } = page(style);
    assert.match(entries.kern2016 ?? '', /<a href="https:\/\/doi\.org\/10\.5555\/wells\.2016">/, `${style}: an entry's DOI is a link: ${entries.kern2016}`);
    assert.match(entries.moss2021 ?? '', /<a href="https:\/\/example\.org\/rain">https:\/\/example\.org\/rain<\/a>/, `${style}: an entry's web address is a link: ${entries.moss2021}`);

    // A `"` in an address stays inside the link's address.
    assert.match(entries.quill2018 ?? '', /<a href="https:\/\/example\.org\/sand%22onmouseover=%22alert\(1\)">/, `${style}: a " in a web address is written %22: ${entries.quill2018}`);
    assert.match(entries.reed2019 ?? '', /<a href="https:\/\/doi\.org\/10\.5555\/dry%22onfocus=%22alert\(2\)">/, `${style}: a " in a DOI is written %22: ${entries.reed2019}`);
    assert.doesNotMatch(article, /\son(?:mouseover|focus)=/, `${style}: no address becomes an attribute of the page`);

    // Each library's own entries keep what was read (the Pandoc export writes a library from them).
    const [bibtex, json] = file.data.enscribeCitations.sources.map((x) => x.cite.data);
    assert.equal(bibtex.find((e) => e.id === 'reed2019')?.DOI, '10.5555/dry"onfocus="alert(2)', `${style}: the BibTeX library's own entry keeps its DOI as read`);
    assert.equal(json.find((e) => e.id === 'quill2018')?.URL, 'https://example.org/sand"onmouseover="alert(1)', `${style}: the CSL-JSON library's own entry keeps its address as read`);
  }
  console.log("PASS: list-address-links — in apa and vancouver, an entry's DOI and web address in the list of references are links, and a \" in one stays inside the link's address");
}
