// Makes the stored Pandoc trees that the import read-back guard (import-readback.test.js, #187)
// imports, so that the guard runs on a machine with no Pandoc.
//
// Each Pandoc source under packages/cli/test/fixtures has the tree Pandoc printed for it
// stored beside it, as `<source>.pandoc.json`:
//
//   { "pandoc": <version>, "from": <Pandoc reader>, "source-sha256": <hash of the source>,
//     "tree": <Pandoc's JSON, unchanged> }
//
// The tree is made by the importer's own runPandoc, so it is what `enscribe import` gets.
//
//   node packages/cli/test/make-pandoc-trees.mjs <source>... [--from <reader>]
//       makes the tree of each source, read with --from, else with the reader `import` picks;
//   node packages/cli/test/make-pandoc-trees.mjs
//       remakes every stored tree, each with the reader written in it.
//
// The guard reads the trees through the helpers exported here, so what a stored tree is, and
// how one is made, is stated once.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runPandoc, detectFormat, pandocVersion } from '../src/pandoc-import.js';

// The version of the Pandoc on this machine (`3.6.3`), or null when there is none: read by the
// importer's one call to Pandoc (#538), and passed on to the guard.
export { pandocVersion };

export const TREE_SUFFIX = '.pandoc.json';
export const FIXTURES_DIR = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');

export function sourceSha256(source) {
  return createHash('sha256').update(readFileSync(source)).digest('hex');
}

/** The stored-tree record of `source`, made now. Needs Pandoc. */
export function makeTree(source, from) {
  return {
    'pandoc': pandocVersion(),
    'from': from,
    'source-sha256': sourceSha256(source),
    'tree': runPandoc(resolve(source), from),
  };
}

/** The text of a stored-tree file. Indented, so that a remade tree shows as a readable diff. */
export function treeText(record) {
  return JSON.stringify(record, null, 1) + '\n';
}

/** Every file under `dir` whose name `keep` accepts: the paths, sorted. */
export function filesUnder(dir, keep) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const abs = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...filesUnder(abs, keep));
    else if (keep(entry.name)) out.push(abs);
  }
  return out.sort();
}

/** Every stored tree under `dir`: the paths of the `.pandoc.json` files, sorted. */
export function storedTrees(dir = FIXTURES_DIR) {
  return filesUnder(dir, (name) => name.endsWith(TREE_SUFFIX));
}

function main(args) {
  const at = args.indexOf('--from');
  if (at >= 0 && !args[at + 1]) throw new Error('--from needs a Pandoc reader (e.g. markdown)');
  const from = at >= 0 ? args[at + 1] : undefined;
  const sources = at >= 0 ? [...args.slice(0, at), ...args.slice(at + 2)] : args;
  const jobs = sources.length > 0
    ? sources.map((source) => ({ source, from: from ?? detectFormat(source) }))
    : storedTrees().map((tree) => ({
      source: tree.slice(0, -TREE_SUFFIX.length),
      from: JSON.parse(readFileSync(tree, 'utf8')).from,
    }));
  for (const { source, from: reader } of jobs) {
    writeFileSync(source + TREE_SUFFIX, treeText(makeTree(source, reader)));
    console.log(`${source}${TREE_SUFFIX}  (pandoc ${pandocVersion()}, -f ${reader})`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(`make-pandoc-trees: ${err?.message ?? err}`);
    process.exit(1);
  }
}
