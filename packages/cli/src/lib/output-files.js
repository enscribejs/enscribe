// What an output holds (website.md, "What a website's outputs hold"; design-website-builds-files-1.md): one list of the
// files, made from each reading's own list of the files it names (the run's record and its page writer's names) and the
// site's own files, and the one check that no two files are written at one place (#1092).
//
// Ariel, 29 December 2026 (reply 76): "Quarto has a master .yml file that defines what is in the website and ignores
// files not mentioned." So the list holds the files a reading names and the site's own, and no other file of a page's
// folder (#1088). Each way of building takes from it what it needs: the built site the pictures shown and the files
// linked to, the live folder every file, a one-file copy the files read and shown.

import { readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileAt } from '@enscribejs/enscribe/interpreter/lib/file-at';
import { isWebAddress } from '@enscribejs/enscribe/core/web-address';
import { placeOf } from './folder-names.js';
import { CliError } from './cli-error.js';
import { FILE_NOT_FOUND } from '@enscribejs/enscribe/core/read-failure';
import { lookedForFromTheTop } from '@enscribejs/enscribe/core/paths';

/**
 * The one sentence every build says of a file a page shows that is not there, on the run of the page that shows it
 * (delivery-modes.md, "Diagnostics"; principles.md, "A file that is not there is `file not found`", #919): it names no
 * folder of the computer, so a page's record may hold it. A name written from `/` adds where it was looked for, as every
 * run adds it to `file not found` (lookedForFromTheTop). `master`: the file that names it, as the build names it.
 */
export const notThere = (master, name) => `${master} names ${name}: ${FILE_NOT_FOUND}${lookedForFromTheTop(name)}; the page shows it missing`;

/**
 * The same sentence for a website's icon that is not there, on the site's record: `ending` says what the build does
 * without it (the built site's top bar shows none; the live folder does not hold it).
 */
export const iconNotThere = (master, icon, ending) => `${master} names the icon ${icon}: ${FILE_NOT_FOUND}${lookedForFromTheTop(icon)}; ${ending}`;

/**
 * One file an output holds.
 * @typedef {object} OutputFile
 * @property {string} name - the name as the document writes it (for a picture in PDF, the SVG's: `contour.pdf.svg`)
 * @property {'page'|'part'|'read'|'shown'|'linked'|'site'} kind - what the file is to its page
 * @property {string} by - the file that names it, by its path from the site's (or the document's) folder
 * @property {string|null} from - the file on this computer: for a picture in PDF, the PDF; null when the name addresses
 *   no file
 * @property {string|null} to - its place in the output; null when that would stand outside it
 * @property {'file'|'folder'|'missing'} there - what is at `from`
 * @property {string} [pdf] - a picture in PDF: the PDF's name, of which the build makes the SVG at `to`
 */

const thereOf = (path) => {
  if (path === null) return 'missing';
  try { return statSync(path).isFile() ? 'file' : 'folder'; } catch { return 'missing'; }
};

/**
 * The files one reading names (a page's, a book's, an article's, the footer's), as its own list holds them: `documents`
 * (the files it puts together), `read` (those and the libraries and tables' data its run read), `shown`, `linked` and
 * `pdfs` (its page writer's names; documentFiles, build-live.js). A web address names no file of the output: the page
 * holds what the command fetched under its address (delivery-modes.md, "What a page carries").
 * @param {{ documents?: string[], read?: string[], shown?: string[], linked?: string[], pdfs?: Map<string, string> }} names
 * @param {object} o
 * @param {string} o.dir - the folder its names are read in
 * @param {string} o.top - the project's folder, where a name from `/` is read
 * @param {string} [o.folder] - the folder of the output its names are placed in ('' for its top)
 * @param {string} o.by - the file that names them
 * @param {Array<OutputFile['kind']>} [o.kinds] - the kinds the way of building takes (default: every kind)
 * @returns {OutputFile[]} each name once, in the order the reading names them
 */
export function filesOfReading(names, { dir, top, folder = '', by, kinds = null }) {
  const out = [];
  const seen = new Set();
  const add = (name, kind) => {
    if (isWebAddress(name) || seen.has(name)) return;
    seen.add(name);
    if (kinds && !kinds.includes(kind)) return;
    const pdf = names.pdfs?.get(name);
    const from = fileAt(dir, pdf ?? name, top);
    out.push({ name, kind, by, from, to: placeOf(name, folder), there: thereOf(from), ...(pdf ? { pdf } : {}) });
  };
  for (const name of names.documents ?? []) add(name, 'part');
  for (const name of names.read ?? []) add(name, 'read');
  for (const name of names.shown ?? []) add(name, 'shown');
  for (const name of names.linked ?? []) add(name, 'linked');
  return out;
}

/**
 * One of the site's own files, or a page's own file, as the list holds it: `name` as the main file writes it, read in the
 * site's folder and placed from the output's top.
 * @param {string} name
 * @param {OutputFile['kind']} kind
 * @param {string} top - the site's folder
 * @param {string} by - the file that names it
 * @param {string} [folder] - the folder of the output it is placed in
 * @returns {OutputFile}
 */
export function fileOfTheSite(name, kind, top, by, folder = '') {
  const from = fileAt(top, name, top);
  return { name, kind, by, from, to: placeOf(name, folder), there: thereOf(from) };
}

/**
 * The files of the site's `assets/` folder, each at its place under `assets/` in the built site, which the command copies
 * whole (website.md, "A site's own `assets/` folder"). A link is read as the file it points to; one that points to
 * nothing, or to a folder that holds it, the copy says, and the list leaves out.
 * @param {string|null} assetsDir
 * @returns {OutputFile[]}
 */
export function filesOfTheAssetsFolder(assetsDir) {
  if (!assetsDir) return [];
  const out = [];
  const walk = (dir, seen) => {
    let entries;
    try { entries = readdirSync(dir); } catch { return; }
    for (const name of entries) {
      const path = join(dir, name);
      let st;
      try { st = statSync(path); } catch { continue; }   // a link to nothing: the copy says it
      if (st.isDirectory()) {
        if (seen.has(st.ino)) continue;   // a loop: the copy says it
        walk(path, new Set([...seen, st.ino]));
      } else if (st.isFile()) {
        const to = `assets/${relative(assetsDir, path).split(sep).join('/')}`;
        out.push({ name: to, kind: 'site', by: 'the site', from: path, to, there: 'file' });
      }
    }
  };
  let top;
  try { top = statSync(assetsDir); } catch { return out; }
  walk(assetsDir, new Set([top.ino]));
  return out;
}

/** What each of Enscribe's own files is, as a build says it (#1092). */
export const ENSCRIBE_FILE_WORDS = {
  'index.html': 'the live page',
  'default.css': "the live page's style sheet",
  'enscribe-shell.css': "the editor's style sheet",
  'editor-codemirror.js': "Enscribe's editor",
  'enscribe.browser.global.js': "Enscribe's engine",
};

/**
 * Two different files at one place stop the build before it writes anything (website.md, "Two files at one place stop
 * the build"; #1092, reply 75). Each file the build will write (there, with a place in the output: its callers list no
 * other) is compared with the others and with the places the build writes itself (`own`: place → what is written there, in words). Two names of one file at one place
 * are one file.
 * @param {OutputFile[]} files
 * @param {Map<string, string>} own
 * @param {string} top - the site's (or the document's) folder: each file is named by its path from it
 * @throws {CliError} naming both files and the place
 */
export function checkPlaces(files, own, top) {
  const at = new Map();   // place → the first file of the list there
  const named = (f) => `${relative(top, f.from).split(sep).join('/')} (named by ${f.by})`;
  const clash = (a, b, place) => new CliError(`${a} and ${b} would both be written at ${place}: rename the file, or name it from another folder`);
  for (const f of files) {
    if (own.has(f.to)) throw clash(named(f), own.get(f.to), f.to);
    const first = at.get(f.to);
    if (!first) at.set(f.to, f);
    else if (first.from !== f.from) throw clash(named(first), named(f), f.to);
  }
}
