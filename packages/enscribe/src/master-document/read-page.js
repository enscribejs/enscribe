// One reading of a page, and the one loop that fetches what a read missed (website.md, "One reading of a page";
// design-website-builds-1.md, accepted in reply 70 to session 42).
//
// `readPage` reads a page ONCE: its main file parsed, the page put together through its reader (an article's included
// files, a book's chapter files), the menu's text added, one run with the data it is given, and what the run missed
// told to the reader. It does not loop: `readFetching` is the loop, and it wraps a read — one page's, or a whole
// site's. Only the reader differs between the ways of building (the disk, the fetches so far, the carried files), and
// only the writer of what was read.
//
// It imports no Node builtin itself: the pipeline and the reader are given. Through the run's record of reads
// (interpreter/lib/named-files.js) it reaches the reader of this computer's files, which the browser entry imports too
// and whose Node builtins the browser bundle aliases (tsup.config.js).

import { VFile } from 'vfile';
import { assembleMasterDocument, hasMasterSrcEntries, spliceBookInterstitial } from './assemble.js';
import { resolveAssemblyStrict } from '../interpreter/lib/strict-mode.js';
import { recordAssemblyRead, missedReads } from '../interpreter/lib/named-files.js';
import { classifyDocType } from '../interpreter/lib/classify-doc-type.js';
import { preloadSources } from '../interpreter/lib/preload-library-sources.js';

/**
 * Read a page once (website.md, "One reading of a page").
 *
 * The page's strict mode is settled as it is read, for every page, as a book's always was: its main file and each
 * file put together are parsed under it (resolveAssemblyStrict), and the run is told so. The run's file holds the main
 * file's text only when the tree is that text alone: a step that reads the text again (an unclosed tag's recovery)
 * must not read it in place of the files put together with it, or of the menu's text.
 *
 * @param {string|null} source - the page's main file's text; null for a page written in the menu (`body`)
 * @param {object} o
 * @param {string} [o.name] - the main file's name, where its include chain begins (#630)
 * @param {string|null} [o.here] - the folder its names are read in, from the project's top (#1060)
 * @param {string} [o.path] - the run file's path: the file its messages name
 * @param {{ readFile: (name: string) => string, ran: (file: VFile) => void }} o.reader - reads a file the page puts
 *   together (it throws for one it cannot read: the page shows the part's box), and is told what the run missed
 * @param {(isBook: boolean) => import('unified').Processor} o.pipelineFor - the pipeline a page of that kind runs in
 * @param {object} [o.data] - the run's data, given before the run (none in a site's Phase 1): the run's file holds this
 *   object, as a file made with it does
 * @param {string} [o.strictMode] - a strict mode given to the pipeline (`pipeOpts.strictMode`, a library caller's), which
 *   wins over the document's own
 * @param {object[]} [o.trailing] - the menu's text after the page's item: copied into the read, at an article's end
 *   or in a book's last chapter
 * @param {object[]} [o.body] - the text of a page written in the menu, which is the whole page
 * @param {(message: string, file: VFile, isBook: boolean) => void} [o.warn] - what assembly says (default: the run's
 *   file says it)
 * @returns {{ tree: object, file: VFile, proc: import('unified').Processor, isBook: boolean }} the run's tree and file
 */
export function readPage(source, { name = '', here = null, path, reader, pipelineFor, data, trailing, body, warn, strictMode } = {}) {
  const fileOf = (value) => new VFile({ ...(value != null ? { value } : {}), ...(path ? { path } : {}), ...(data ? { data } : {}) });
  if (source == null) {
    // A page written in the menu: its text is the page, an article.
    const proc = pipelineFor(false);
    const file = fileOf(null);
    const tree = proc.runSync({ type: 'root', children: structuredClone(body ?? []) }, file);
    reader.ran(file);
    return { tree, file, proc, isBook: false };
  }
  const parser = pipelineFor(false);
  const parsed = parser.parse(source);
  // Recovered with its own text before anything looks for the parts it puts together: a tag left open gives back the
  // entries it took (#1091; shorthand-syntax.md, "A tag that a blank line ends").
  parser.data('enscribeRecoverText')(parsed, source);
  const isBook = classifyDocType(parsed).type === 'book';
  const proc = isBook ? pipelineFor(true) : parser;
  const several = hasMasterSrcEntries(parsed);
  const menuText = trailing && trailing.length > 0 ? trailing : null;
  // The run's file holds the main file's text only when the tree is that text alone (above).
  const file = fileOf(several || menuText ? null : source);
  const { mode, parse } = resolveAssemblyStrict(proc, parsed, strictMode, file.data);
  let tree;
  if (!several) {
    tree = mode === 'off' ? parsed : parse(source);
  } else {
    let own = mode === 'off' ? parsed : null;   // the parse in hand serves as the main file's, once
    tree = assembleMasterDocument({
      source,
      readFile: reader.readFile,
      here,
      resolve: (rel) => rel,
      parse: (text, holders) => { if (own && text === source && !holders?.length) { const given = own; own = null; return given; } return parse(text, holders); },
      // A warning assembly gives a place and an origin (a <config> in a part's own file) keeps them in the run's record.
      warn: (m, place, origin) => (warn ? warn(m, file, isBook) : file.message(m, place, origin)),
      ...(name ? { selfSrc: name } : {}),
      onRead: (read) => recordAssemblyRead(file, read),   // #626: the run's record of what it read
    });
  }
  if (menuText) {
    // The menu's text joins the page (website.md, §Page identity, marker 7): a copy each read, as the run changes it.
    if (isBook) tree.children = spliceBookInterstitial(tree.children, menuText);
    else tree.children.push(...structuredClone(menuText));
  }
  const ran = proc.runSync(tree, file);
  reader.ran(file);
  return { tree: ran, file, proc, isBook };
}

/**
 * Throw on a file the fetches so far could not give, so that the assembler's own catch turns it into the part's
 * visible box (always-renders). A file that came returns its text.
 * @param {Record<string, { content: string } | { error: string }>} loaded
 * @param {string} src
 * @returns {string}
 */
export function readPreloadedChild(loaded, src) {
  const entry = loaded[src];
  if (!entry) throw new Error(`child source not preloaded: ${src}`);
  if (entry.error != null) throw new Error(entry.error);
  if (typeof entry.content !== 'string') throw new Error(`child source "${src}" loaded empty`);
  return entry.content;
}

/**
 * The one loop (master-document.md, "The files assembly reads"; delivery-modes.md, "Every command reads a file named
 * by a web address"): what a read needs, read with the files fetched so far. `read(reader)` reads from `loaded`. Its
 * reader records each file asked for and not fetched yet: in assembly (`readFile`), and in the run (`ran(file)`: a
 * library, a table's data); `lacks()` says whether it has recorded one, so that a read can stop before the run while
 * assembly still lacks a file. Those files are fetched with `load`, and `read` runs again, until nothing is missing;
 * then `done` gets what it read. A read that lacks nothing is done at once, synchronously. Each file is fetched once,
 * however many reads ask for it at a time (fetchInto): one that cannot be read keeps its reason, which the next read
 * shows, as the published page would. With no `load` (a built page: its files are the ones published with it), a read
 * reads from the files in hand, and a file it lacks is an error. `canFetch(name)` says which names `load` can fetch: the
 * command line's fetches a web address only, as a file of the computer that a run did not find is not there.
 *
 * An editor's page is drawn the same way after a pause (#629), with two more things. `current()` says whether the draw
 * is still the page's latest, on a page still in place: one that is not reads (so that what it names is fetched) but
 * shows nothing. `arrived()` is told when files the read asked for have come, shown or not, so that the page reads them
 * in its next draw.
 *
 * @param {object} o
 * @param {object} o.loaded - the files fetched so far, by name; the files fetched are added to it
 * @param {((src: string) => Promise<string>)|null} [o.load] - the reader's fetch
 * @param {(src: string) => boolean} [o.canFetch] - whether `load` can fetch this name (default: every name)
 * @param {(reader: { readFile: Function, ran: Function, lacks: Function }) => *} o.read
 * @param {(got: *) => *} o.done
 * @param {() => boolean} [o.current]
 * @param {() => void} [o.arrived]
 * @returns {*} what `done` returns, or a promise of it where a file was fetched first
 */
export function readFetching({ loaded, load = null, canFetch = () => true, read, done, current = () => true, arrived = () => {} }) {
  const missing = new Set();
  const reader = {
    readFile: (src) => {
      if (load && canFetch(src) && !(src in loaded)) { missing.add(src); throw new Error(`not fetched yet: ${src}`); }
      return readPreloadedChild(loaded, src);
    },
    ran: (file) => { if (load) for (const src of missedReads(file)) if (canFetch(src) && !(src in loaded)) missing.add(src); },
    lacks: () => missing.size > 0,
  };
  const got = read(reader);
  if (missing.size === 0) return current() ? done(got) : undefined;
  return fetchInto(loaded, load, [...missing]).then(() => {
    arrived();
    return current() ? readFetching({ loaded, load, canFetch, read, done, current, arrived }) : undefined;
  });
}

// A page's files (its `loaded` map) → the fetch of each file on its way into them.
const ON_THE_WAY = new WeakMap();

/** Fetch these files into `loaded` with `load`. A file already on its way is waited for, not fetched again. */
function fetchInto(loaded, load, names) {
  if (!ON_THE_WAY.has(loaded)) ON_THE_WAY.set(loaded, new Map());
  const going = ON_THE_WAY.get(loaded);
  const fresh = names.filter((name) => !(name in loaded) && !going.has(name));
  if (fresh.length > 0) {
    const fetching = preloadSources(fresh, load).then((got) => {
      Object.assign(loaded, got);
      for (const name of fresh) going.delete(name);
    });
    for (const name of fresh) going.set(name, fetching);
  }
  return Promise.all(names.map((name) => going.get(name)).filter(Boolean));
}
