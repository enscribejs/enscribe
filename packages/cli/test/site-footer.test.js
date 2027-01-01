// A website's footer on every page of both shells (notes/specs/master-document.md, the footer's line; #1052). The
// footer is the site's content: the blocks of the footer's file inside `<footer class="enscribe-site-footer">`, with
// no layout, no `<main>` and no head assets of its own, on the built site and in the live copy alike.
//
// - Built, with and without a sidebar: every page holds the footer once, holding the file's words and none of a
//   page's parts, and the page holds one `<main>`.
// - The same sites built without the footer: every page is the same as with it, but for the footer (the footer adds
//   itself and nothing else; whitespace between tags aside).
// - The live build copies the footer's file into the live folder; in a real browser the live copy shows the same
//   footer, in the same form; and on both shells the footer stands in the page's room, beside a sidebar too.
// - A footer that holds what belongs to a page and not to the site (a heading, a note, a numbered thing) is said in one
//   line of the build's warnings; its links to pages and files, its pictures and its cross-references work on every page
//   (#1062), its own warnings said once; a footer whose file is not there shows its marker on every built page, with a
//   warning.
//
// The live copy's part is skipped, by the one rule for a test with no browser (#874; delivery-browser.mjs,
// browserToUse). Every input below was written for this test.

import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, statSync, existsSync, rmSync } from 'node:fs';
import { join, relative, extname, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';
import { run } from '../src/cli.js';
import { PART_NOT_READ } from '@enscribejs/enscribe/core/web-address';
import { PART_NAMES_NO_FILE } from '@enscribejs/enscribe/core/paths';
import { footerNotShown } from '@enscribejs/enscribe';
import { FILE_NOT_FOUND } from '@enscribejs/enscribe/core/read-failure';
import { browserToUse, openBrowser } from './delivery-browser.mjs';

/** Run the command; its error stream and its warnings (a website's build says them with console.warn, cli.js). */
function invoke(argv) {
  const out = []; const err = [];
  const warn = console.warn;
  console.warn = (...words) => err.push(`${words.join(' ')}\n`);
  try {
    const code = run(argv, { stdout: { write: (s) => out.push(s) }, stderr: { write: (s) => err.push(s) } });
    return { code, out: out.join(''), err: err.join('') };
  } finally { console.warn = warn; }
}

const FOOTER_WORDS = 'The footer of the site, written once';
// A picture of one pixel, for a footer that shows one.
const ONE_PIXEL_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const page = (title, body) => `<meta type=article>\n<title | ${title}>\n</meta>\n\n${body}\n`;
/** A website in `dir`: a home page, a page with a contents list and a note, a book; its main file with or without a
 *  sidebar and with or without the footer line, written with its slash or without it. */
function writeSite(dir, { sidebar, footer, footerLine = '<footer src="footer.emd" />', footerSource = `${FOOTER_WORDS}: <a https://example.org | a web address>, *emphasis* and \`code\`.\n` }) {
  for (const d of ['home', 'tides', 'book']) mkdirSync(join(dir, d), { recursive: true });
  writeFileSync(join(dir, 'home', 'index.emd'), page('Home', 'Words on the home page.'));
  writeFileSync(join(dir, 'tides', 'index.emd'), page('Tides', '<config +toc toc-location=left />\n\n<# One #>\n\nWords about the tides.<note | A note.>\n\n<# Two #>\n\nMore words.'));
  writeFileSync(join(dir, 'book', 'index.emd'), '<meta type=book>\n<title | A book>\n</meta>\n\n<chapter | The first chapter>\n\nWords of the first chapter.\n\n<chapter | The second chapter>\n\nWords of the second.\n');
  if (footerSource != null) writeFileSync(join(dir, 'footer.emd'), footerSource);
  writeFileSync(join(dir, 'site.emd'), '<meta type=website>\n<title | A site>\n</meta>\n\n' + (sidebar ? '<config +sidebar />\n\n' : '')
    + '<nav>\n<item src="home" +homepage | Home>\n<item src="tides" | Tides>\n<item src="book" | The book>\n</nav>\n'
    + (footer ? `\n${footerLine}\n` : ''));
}
const pagesOf = (dir) => { const out = []; (function walk(d) { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (f.endsWith('.html')) out.push(relative(dir, p)); } })(dir); return out.sort(); };
const FOOTER = /<footer class="enscribe-site-footer">([\s\S]*?)<\/footer>/g;
/** A page's HTML with its footer taken out and the whitespace between tags dropped. */
const withoutFooter = (html) => html.replace(FOOTER, '').replace(/>\s+</g, '><').trim();

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.emd': 'text/plain', '.json': 'application/json', '.svg': 'image/svg+xml' };
const serve = async (root) => {
  const server = createServer((req, res) => {
    let p = join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
    if (!p.startsWith(root) || !existsSync(p) || !statSync(p).isFile()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[extname(p)] ?? 'application/octet-stream' });
    res.end(readFileSync(p));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return server;
};

export async function run_tests() {
  const dir = mkdtempSync(join(tmpdir(), 'enscribe-site-footer-'));
  let browser = null;
  let server = null;
  try {
    const faults = [];
    for (const sidebar of [false, true]) {
      const kind = sidebar ? 'a website with a sidebar' : 'a website';
      const withF = join(dir, `${sidebar ? 'side' : 'plain'}-with`), without = join(dir, `${sidebar ? 'side' : 'plain'}-without`);
      writeSite(withF, { sidebar, footer: true });
      writeSite(without, { sidebar, footer: false });
      for (const [src, args] of [[withF, ['-o', join(withF, 'out')]], [without, ['-o', join(without, 'out')]], [withF, ['--live', '-o', join(withF, 'live')]]]) {
        const r = invoke(['build', join(src, 'site.emd'), ...args]);
        assert.equal(r.code, 0, `${kind}: build ${args.join(' ')}: ${r.err}`);
      }
      const pages = pagesOf(join(withF, 'out'));
      assert.ok(pages.length >= 4, `${kind}: the built site has its pages`);
      for (const p of pages) {
        const html = readFileSync(join(withF, 'out', p), 'utf8');
        const footers = [...html.matchAll(FOOTER)];
        if (footers.length !== 1) { faults.push(`${kind}, ${p}: ${footers.length} footers, not 1`); continue; }
        const inner = footers[0][1];
        // Its place: after the content, the last thing in the box that holds the content: the sidebar's frame, beside a
        // sidebar (whose next end tag closes the site's box too), or the site's box.
        const afterContent = html.indexOf('<footer class="enscribe-site-footer">') > html.indexOf('<div class="content"');
        const last = sidebar ? /<\/footer><\/div>\s*<\/div>/.test(html) && html.indexOf('<div class="enscribe-site-withsidebar">') < html.indexOf('<footer class="enscribe-site-footer">')
          : /<\/footer>\s*<\/div>/.test(html) && !html.includes('enscribe-site-withsidebar">');
        if (!(afterContent && last)) faults.push(`${kind}, ${p}: the footer does not stand after the content, last in the box that holds it`);
        if (!inner.includes(FOOTER_WORDS)) faults.push(`${kind}, ${p}: the footer does not hold its file's words`);
        for (const [what, re] of [['a <main>', /<main\b/], ['a page layout', /enscribe-layout/], ['a head asset', /<(link|style)\b/]]) {
          if (re.test(inner)) faults.push(`${kind}, ${p}: the footer holds ${what}`);
        }
        const mains = (html.match(/<main\b/g) ?? []).length;
        if (mains !== 1) faults.push(`${kind}, ${p}: the page holds ${mains} <main>, not 1`);
        // The footer adds itself and nothing else.
        const plain = join(without, 'out', p);
        if (!existsSync(plain)) faults.push(`${kind}, ${p}: no such page without the footer`);
        else if (withoutFooter(html) !== withoutFooter(readFileSync(plain, 'utf8'))) faults.push(`${kind}, ${p}: the page differs from the one built without the footer, besides the footer`);
      }
      if (!existsSync(join(withF, 'live', 'footer.emd'))) faults.push(`${kind}: the live build does not copy footer.emd`);
    }

    // The footer line written without its slash is the same footer (shorthand-syntax.md, "Authoring directives"): each
    // page is the page the footer with its slash gives.
    {
      const open = join(dir, 'open');
      writeSite(open, { sidebar: false, footer: true, footerLine: '<footer src="footer.emd">' });
      const r = invoke(['build', join(open, 'site.emd'), '-o', join(open, 'out')]);
      assert.equal(r.code, 0, r.err);
      const slashed = join(dir, 'plain-with', 'out');
      for (const p of pagesOf(slashed)) {
        const there = join(open, 'out', p);
        if (!existsSync(there) || readFileSync(there, 'utf8') !== readFileSync(join(slashed, p), 'utf8')) faults.push(`a footer written without its slash, ${p}: not the page the footer with its slash gives`);
      }
    }

    // A footer that holds what belongs to a page, and one whose file is not there.
    const parts = join(dir, 'parts');
    writeSite(parts, { sidebar: false, footer: true, footerSource: `${FOOTER_WORDS}.\n\n<# A heading #>\n\nWords.<note | A note.> <a home | Home>, [the CV](cv.pdf).\n\n<display-math #eqn:euler>\ne^{i\\pi} + 1 = 0\n</display-math>\n\n<fig src=mark.png | A mark.>\n` });
    const partsRun = invoke(['build', join(parts, 'site.emd'), '-o', join(parts, 'out')]);
    assert.equal(partsRun.code, 0, partsRun.err);
    const said = partsRun.err.split('\n').filter((l) => l.includes("the site's footer holds"));
    if (said.length !== 1) faults.push(`a footer with a heading, a note, a page link, a file link, an equation and a picture: ${said.length} warning lines name them, not 1:\n${partsRun.err}`);
    else {
      for (const w of ['a heading', 'a note', 'a numbered figure, table, equation or statement']) if (!said[0].includes(w)) faults.push(`the footer's warning does not name ${w}: ${said[0]}`);
      // A link to a page, a link to a file and a picture work in a footer (#1062): the line does not name them.
      for (const w of ['a link to a page', 'a picture', 'a link to a file']) if (said[0].includes(w)) faults.push(`the footer's warning names ${w}, which works in a footer: ${said[0]}`);
    }
    // A link to a page by its name, alone in a footer, and a link whose target is written in braces (an ordinary address,
    // a link to a file of that name: the braces in the specs' `<a {slug}>` only mark a place to fill in, #1071): neither
    // is a page's part, so neither is said (#1062).
    const footerSaid = (name, source) => {
      const site = join(dir, name);
      writeSite(site, { sidebar: false, footer: true, footerSource: source });
      const ran = invoke(['build', join(site, 'site.emd'), '-o', join(site, 'out')]);
      assert.equal(ran.code, 0, ran.err);
      return ran.err.split('\n').find((l) => l.includes("the site's footer holds")) ?? '';
    };
    const pageLinkSaid = footerSaid('page-link', `${FOOTER_WORDS}: <a home | the home page>.\n`);
    if (pageLinkSaid) faults.push(`a footer with only a link to a page by its name is said to hold a page's part: ${pageLinkSaid}`);
    const bracedSaid = footerSaid('braced-link', `${FOOTER_WORDS}: <a {home} | a file named in braces>.\n`);
    if (bracedSaid) faults.push(`a footer with only a link to a file named {home} is said to hold a page's part: ${bracedSaid}`);

    // A footer that links to a page and to a file and shows a picture (#1062): on every built page, at the site's top and a
    // folder deep (a page, a book's cover and its chapters; a website places each page by its menu), the link to the page
    // leads to that page, the link to the file to its name in the footer's folder in
    // the built site (a linked file is not copied, as a page's is not), and the picture to its one copy there. The live
    // folder holds the files where the live page asks for them; the live copy's check is below, in a browser.
    const links = join(dir, 'links');
    writeSite(links, { sidebar: false, footer: true, footerSource: `${FOOTER_WORDS}: <a tides | the tides page>, the <a files/table.txt | table>, <xref @eqn:tide>, and a wave.\n\n<fig src=files/wave.png | A wave>\n` });
    // The tides page holds the equation the footer refers to.
    writeFileSync(join(links, 'tides', 'index.emd'), readFileSync(join(links, 'tides', 'index.emd'), 'utf8') + '\n<display-math #eqn:tide>\nh = a \\cos(\\omega t)\n</display-math>\n');
    mkdirSync(join(links, 'files'), { recursive: true });
    writeFileSync(join(links, 'files', 'table.txt'), 'A table of the tides.\n');
    writeFileSync(join(links, 'files', 'wave.png'), Buffer.from(ONE_PIXEL_PNG, 'base64'));
    const linksRun = invoke(['build', join(links, 'site.emd'), '-o', join(links, 'out')]);
    assert.equal(linksRun.code, 0, linksRun.err);
    if (linksRun.err.includes("the site's footer holds")) faults.push(`a footer of a link to a page, a link to a file and a picture is said to hold a page's parts:\n${linksRun.err}`);
    // The footer's own warnings are said once, under its file, by its run (website.md, "What a link by name says"): its
    // link to a page whose name was made from its title.
    const lines = linksRun.err.split('\n');
    const tidesAt = lines.flatMap((l, i) => (l.includes('the link to the page `tides` names it by a name made from its title') ? [i] : []));
    const heading = tidesAt.length === 1 ? lines.slice(0, tidesAt[0]).reverse().find((l) => l && !/^\s/.test(l) && !/^\d+:\d+/.test(l)) : null;
    if (tidesAt.length !== 1 || !heading?.trim().endsWith('footer.emd')) faults.push(`the footer's warning about its link to tides is said ${tidesAt.length} times, not once under the footer's file (${heading}):\n${tidesAt.map((i) => lines[i]).join('\n')}`);
    const linksOut = join(links, 'out');
    const linksPages = pagesOf(linksOut);
    const tidesPage = linksPages.find((q) => readFileSync(join(linksOut, q), 'utf8').includes('Words about the tides.'));
    const landsOn = (from, address) => {
      if (address == null) return null;
      const target = resolve(dirname(join(linksOut, from)), decodeURIComponent(address.split(/[?#]/)[0]));
      return relative(linksOut, existsSync(target) && statSync(target).isDirectory() ? join(target, 'index.html') : target);
    };
    if (!linksPages.some((q) => q.includes('/'))) faults.push(`the site with the footer's links has no page a folder deep: ${linksPages.join(', ')}`);
    for (const q of linksPages) {
      const foot = [...readFileSync(join(linksOut, q), 'utf8').matchAll(FOOTER)].map((m) => m[1]).join('');
      const page = landsOn(q, foot.match(/<a\b[^>]*\shref="([^"]*)"[^>]*>the tides page</)?.[1]);
      if (page !== tidesPage) faults.push(`${q}: the footer's link to the tides page leads to ${page}, not ${tidesPage}`);
      const table = landsOn(q, foot.match(/<a\b[^>]*\shref="([^"]*)"[^>]*>table</)?.[1]);
      if (table !== 'files/table.txt') faults.push(`${q}: the footer's link to the table leads to ${table}, not files/table.txt`);
      const wave = landsOn(q, foot.match(/<img\b[^>]*\ssrc="([^"]*)"/)?.[1]);
      if (wave !== 'files/wave.png') faults.push(`${q}: the footer's picture is at ${wave}, not files/wave.png`);
      // The cross-reference leads to the equation on the tides page, from every page.
      const xrefHref = foot.match(/<a\b[^>]*\shref="([^"]*)"[^>]*class="xref"|<a\b[^>]*class="xref"[^>]*\shref="([^"]*)"/);
      const xref = xrefHref?.[1] ?? xrefHref?.[2];
      if (landsOn(q, xref) !== tidesPage || !/#eqn:tide$/.test(xref ?? '')) faults.push(`${q}: the footer's cross-reference leads to ${xref}, not to the equation on ${tidesPage}`);
    }
    const waves = [];
    (function walk(d) { for (const f of readdirSync(d)) { const q = join(d, f); if (statSync(q).isDirectory()) walk(q); else if (f === 'wave.png') waves.push(relative(linksOut, q)); } })(linksOut);
    if (waves.join() !== 'files/wave.png') faults.push(`the footer's picture is copied to ${waves.join(', ') || 'nowhere'}, not once to files/wave.png`);
    // A footer in a folder of its own (`parts/`): its names read there, written from every page; a name from `/` read from
    // the site's top. Each picture copied once, to its name in the built site.
    const inParts = join(dir, 'in-parts');
    writeSite(inParts, { sidebar: false, footer: false });
    mkdirSync(join(inParts, 'parts', 'files'), { recursive: true });
    mkdirSync(join(inParts, 'files'), { recursive: true });
    writeFileSync(join(inParts, 'parts', 'files', 'wave.png'), Buffer.from(ONE_PIXEL_PNG, 'base64'));
    writeFileSync(join(inParts, 'files', 'mark.png'), Buffer.from(ONE_PIXEL_PNG, 'base64'));
    writeFileSync(join(inParts, 'parts', 'footer.emd'), `${FOOTER_WORDS}.\n\n<fig src=files/wave.png | A wave>\n\n<fig src=/files/mark.png | A mark>\n`);
    writeFileSync(join(inParts, 'site.emd'), readFileSync(join(inParts, 'site.emd'), 'utf8') + '\n<footer src="parts/footer.emd" />\n');
    const inPartsRun = invoke(['build', join(inParts, 'site.emd'), '-o', join(inParts, 'out')]);
    assert.equal(inPartsRun.code, 0, inPartsRun.err);
    const inPartsOut = join(inParts, 'out');
    for (const q of pagesOf(inPartsOut)) {
      const foot = [...readFileSync(join(inPartsOut, q), 'utf8').matchAll(FOOTER)].map((m) => m[1]).join('');
      const srcs = [...foot.matchAll(/<img\b[^>]*\ssrc="([^"]*)"/g)].map((m) => relative(inPartsOut, resolve(dirname(join(inPartsOut, q)), m[1])));
      if (srcs.join() !== 'parts/files/wave.png,files/mark.png') faults.push(`${q}: a footer in parts/ shows its pictures at ${srcs.join(', ')}, not parts/files/wave.png and files/mark.png`);
    }
    for (const f of ['parts/files/wave.png', 'files/mark.png']) if (!existsSync(join(inPartsOut, f))) faults.push(`a footer in parts/: ${f} is not copied into the built site`);
    const inPartsLive = invoke(['build', join(inParts, 'site.emd'), '--live', '-o', join(inParts, 'live')]);
    assert.equal(inPartsLive.code, 0, inPartsLive.err);
    for (const f of ['parts/files/wave.png', 'files/mark.png']) if (!existsSync(join(inParts, 'live', f))) faults.push(`a footer in parts/: the live folder does not hold ${f}`);
    const linksLive = invoke(['build', join(links, 'site.emd'), '--live', '-o', join(links, 'live')]);
    assert.equal(linksLive.code, 0, linksLive.err);
    for (const f of ['files/table.txt', 'files/wave.png']) if (!existsSync(join(links, 'live', f))) faults.push(`the live folder does not hold the footer's ${f}`);
    // Links and pictures at web addresses are a footer's own: nothing is said of them.
    const web = join(dir, 'web');
    writeSite(web, { sidebar: false, footer: true, footerSource: `${FOOTER_WORDS}: <a https://example.org | a web address>, ![a badge](https://example.org/badge.png).\n` });
    const webRun = invoke(['build', join(web, 'site.emd'), '-o', join(web, 'out')]);
    assert.equal(webRun.code, 0, webRun.err);
    if (webRun.err.includes("the site's footer holds")) faults.push(`a footer of links and a picture at web addresses is said to hold a page's parts:\n${webRun.err}`);
    const missing = join(dir, 'missing');
    writeSite(missing, { sidebar: false, footer: true, footerSource: null });
    const missingRun = invoke(['build', join(missing, 'site.emd'), '-o', join(missing, 'out')]);
    assert.equal(missingRun.code, 0, missingRun.err);
    if (!missingRun.err.includes(footerNotShown('footer.emd', FILE_NOT_FOUND))) faults.push(`a footer whose file is not there: the build does not say so, in the one sentence:\n${missingRun.err}`);
    for (const p of pagesOf(join(missing, 'out'))) {
      if (!readFileSync(join(missing, 'out', p), 'utf8').includes('enscribe-footer-error')) faults.push(`a footer whose file is not there: ${p} does not show the marker`);
    }
    // A footer named by a web address is a part of the site, which is not read from the web (#1050): the marker, and the
    // rule's own sentence, on the built site and from the live folder's build (the live copy says it too:
    // packages/enscribe/test/web-address.test.js).
    const remote = join(dir, 'remote');
    writeSite(remote, { sidebar: false, footer: false });
    writeFileSync(join(remote, 'site.emd'), readFileSync(join(remote, 'site.emd'), 'utf8') + '\n<footer src="https://example.org/footer.emd" />\n');
    const remoteRun = invoke(['build', join(remote, 'site.emd'), '-o', join(remote, 'out')]);
    assert.equal(remoteRun.code, 0, remoteRun.err);
    if (!remoteRun.err.includes(PART_NOT_READ)) faults.push(`a footer named by a web address: the build does not say the rule:\n${remoteRun.err}`);
    if (!readFileSync(join(remote, 'out', 'index.html'), 'utf8').includes('enscribe-footer-error')) faults.push('a footer named by a web address: the home page does not show the marker');
    const remoteLive = invoke(['build', join(remote, 'site.emd'), '--live', '-o', join(remote, 'live')]);
    assert.equal(remoteLive.code, 0, remoteLive.err);
    if (!remoteLive.err.includes(PART_NOT_READ)) faults.push(`a footer named by a web address: the live folder's build does not say the rule:\n${remoteLive.err}`);
    // A footer whose name names no file (#1072): not read either, on the built site and in the live folder's build.
    const nameless = join(dir, 'nameless');
    writeSite(nameless, { sidebar: false, footer: false });
    writeFileSync(join(nameless, 'site.emd'), readFileSync(join(nameless, 'site.emd'), 'utf8') + '\n<footer src="#x" />\n');
    const namelessRun = invoke(['build', join(nameless, 'site.emd'), '-o', join(nameless, 'out')]);
    assert.equal(namelessRun.code, 0, namelessRun.err);
    if (!namelessRun.err.includes(PART_NAMES_NO_FILE)) faults.push(`a footer named #x: the build does not say the name names no file:\n${namelessRun.err}`);
    if (!readFileSync(join(nameless, 'out', 'index.html'), 'utf8').includes('enscribe-footer-error')) faults.push('a footer named #x: the home page does not show the marker');
    const namelessLive = invoke(['build', join(nameless, 'site.emd'), '--live', '-o', join(nameless, 'live')]);
    assert.equal(namelessLive.code, 0, namelessLive.err);
    if (!namelessLive.err.includes(PART_NAMES_NO_FILE)) faults.push(`a footer named #x: the live folder's build does not say the name names no file:\n${namelessLive.err}`);

    // The live copy shows the same footer, in a real browser.
    const use = await browserToUse();
    if (!use) {
      console.log('SKIP: site-footer, the live copy in a real browser — no browser to run in (#874).');
    } else {
      server = await serve(dir);
      browser = await openBrowser(use.driver, use.executable);
      const p = await browser.page(false);
      for (const folder of ['plain-with', 'side-with']) {
        await p.goto(`http://127.0.0.1:${server.address().port}/${folder}/live/`);
        await p.waitFor('.enscribe-body', 8000);
        await p.waitFor('.enscribe-site-footer, .enscribe-footer-error', 8000);
        const got = await p.eval(() => {
          const f = document.querySelector('footer.enscribe-site-footer');
          return { footer: !!f, words: f?.textContent ?? '', main: f ? !!f.querySelector('main') : null, layout: f ? !!f.querySelector('.enscribe-layout') : null,
            assets: f ? f.querySelectorAll('link, style').length : null, mains: document.querySelectorAll('main').length };
        });
        const where = `the live copy of ${folder.startsWith('side') ? 'a website with a sidebar' : 'a website'}`;
        if (!got.footer) { faults.push(`${where}: no footer`); continue; }
        if (!got.words.includes(FOOTER_WORDS)) faults.push(`${where}: the footer does not hold its file's words`);
        if (got.main || got.layout || got.assets) faults.push(`${where}: the footer holds ${[got.main && 'a <main>', got.layout && 'a page layout', got.assets && 'head assets'].filter(Boolean).join(', ')}`);
        if (got.mains !== 1) faults.push(`${where}: the page holds ${got.mains} <main>, not 1`);
      }
      // The footer stands in the page's room (master-document.md, the footer's line): in its middle, as wide as the room
      // or 84rem (1344 px), whichever is less; beside a sidebar, the room the sidebar leaves; and its own margin (2.5rem,
      // 40 px) below the page, also beside a sidebar taller than the page (the site `tall-with`: 25 pages in its menu).
      const tall = join(dir, 'tall-with');
      writeSite(tall, { sidebar: true, footer: true });
      writeFileSync(join(tall, 'home', 'index.emd'), page('Home', 'A short page.'));
      const items = Array.from({ length: 25 }, (_, i) => `p${i + 1}`);
      for (const it of items) { mkdirSync(join(tall, it), { recursive: true }); writeFileSync(join(tall, it, 'index.emd'), page(`Page ${it}`, 'Words.')); }
      writeFileSync(join(tall, 'site.emd'), readFileSync(join(tall, 'site.emd'), 'utf8').replace('</nav>', `${items.map((it) => `<item src="${it}" | Page ${it}>`).join('\n')}\n</nav>`));
      for (const args of [['-o', join(tall, 'out')], ['--live', '-o', join(tall, 'live')]]) {
        const r = invoke(['build', join(tall, 'site.emd'), ...args]);
        assert.equal(r.code, 0, `the site with a tall sidebar: build ${args.join(' ')}: ${r.err}`);
      }
      for (const folder of ['plain-with', 'side-with', 'tall-with']) {
        for (const surface of ['out', 'live']) {
          for (const width of [800, 1100, 1600, 1920]) {
            await p.setViewport({ width, height: 900 });
            await p.goto(`http://127.0.0.1:${server.address().port}/${folder}/${surface}/`);
            await p.waitFor('.enscribe-site-footer', 8000);
            const box = await p.eval(() => {
              const r = (el) => { const b = el.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom }; };
              return { room: r(document.querySelector('.enscribe-site > .content, .enscribe-site-withsidebar > .content')), footer: r(document.querySelector('.enscribe-site-footer')) };
            });
            const where = `${{ 'plain-with': 'a website', 'side-with': 'a website with a sidebar', 'tall-with': 'a short page beside a tall sidebar' }[folder]}, ${surface === 'out' ? 'built' : 'live'}, ${width} px`;
            if (Math.abs((box.footer.top - box.room.bottom) - 40) > 1) faults.push(`${where}: the footer stands ${Math.round(box.footer.top - box.room.bottom)} px below the page, not 40 (its margin)`);
            const want = Math.min(1344, box.room.right - box.room.left);
            const middle = (b) => (b.left + b.right) / 2;
            if (Math.abs((box.footer.right - box.footer.left) - want) > 1 || Math.abs(middle(box.footer) - middle(box.room)) > 1) {
              faults.push(`${where}: the footer stands at ${Math.round(box.footer.left)}–${Math.round(box.footer.right)}, not ${want} px wide in the middle of its room (${Math.round(box.room.left)}–${Math.round(box.room.right)})`);
            }
          }
        }
      }
      // The live copy of the site whose footer links to a page and a file and shows a picture (#1062): each works.
      await p.setViewport({ width: 1100, height: 900 });
      await p.goto(`http://127.0.0.1:${server.address().port}/links/live/`);
      await p.waitFor('.enscribe-site-footer', 8000);
      const live = await p.eval(async () => {
        const f = document.querySelector('.enscribe-site-footer');
        const a = [...f.querySelectorAll('a')];
        const tides = a.find((x) => x.textContent.trim() === 'the tides page');
        const table = a.find((x) => x.textContent.trim() === 'table');
        const img = f.querySelector('img');
        if (img && !img.complete) await new Promise((r) => { img.onload = r; img.onerror = r; });
        const reached = table?.getAttribute('href') ? await fetch(table.href).then((r) => (r.ok ? r.text() : ''), () => '') : '';
        const xref = f.querySelector('a.xref')?.getAttribute('href') ?? null;
        return { tides: tides?.getAttribute('href') ?? null, table: reached.includes('A table of the tides.') && new URL(table.href).pathname.endsWith('/files/table.txt'), picture: img ? img.naturalWidth : null, xref };
      });
      if (!/[?&]page=tides(?:[&#]|$)/.test(live.xref ?? '') || !/#eqn:tide$/.test(live.xref ?? '')) faults.push(`the live copy: the footer's cross-reference is ${live.xref}, not the tides page's equation`);
      if (!/[?&]page=tides(?:[&#]|$)/.test(live.tides ?? '')) faults.push(`the live copy: the footer's link to the tides page is ${live.tides}`);
      if (!live.table) faults.push("the live copy: the footer's link to the table does not reach its file");
      if (!(live.picture > 0)) faults.push(`the live copy: the footer's picture does not load (its width ${live.picture})`);
    }
    assert.deepEqual(faults, [], `a website's footer:\n  ${faults.join('\n  ')}`);
    console.log('PASS: site-footer — on every page of a built website, with and without a sidebar, the footer holds its file\'s blocks and none of a page\'s parts, and adds itself and nothing else; the live build copies its file and the live copy shows it alike; the footer stands in the page\'s room beside a sidebar too; its links to pages and files and its pictures work on every page, built and live, a picture copied once; a footer holding a page\'s parts is said in one line, and a missing one shows its marker (Tier 2)');
  } finally {
    if (browser) await browser.close();
    if (server) server.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
