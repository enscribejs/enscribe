// String constants for the `file.data.*` keys plugins use to communicate
// during a pipeline run.
//
// Per `notes/specs/interpreter.md` §9 and `notes/specs/pipeline.md` §11, the
// VFile's `data` property is the plugin-communication bus. The keys below
// are the project-wide set; every plugin that reads or writes one should
// import the constant rather than the literal string, so the connections
// between writers and readers are grep-discoverable and so a typo in one
// place breaks a test rather than silently dropping the connection.

export const ENSCRIBE_CONFIG             = 'enscribeConfig';
export const ENSCRIBE_REGISTRY           = 'enscribeRegistry';
// Slice A: the resolved document class ('article' | 'book' | 'website'), computed
// ONCE by enscribeDocTypeResolve from <meta type> (validated against meta.md's declared
// set) before the structuring plugins. The structuring plugins and the gate's
// book-context detection read this instead of re-reading <meta type> ad-hoc; the
// <book>/<article> wrapper they build is the derived artifact downstream keys off.
export const ENSCRIBE_DOC_TYPE           = 'enscribeDocType';
// The document's title, in plain words ('' with none), as the run read it: the title of its title block, written by the
// step that settles the title block (plugins/title-block.js; title.md, "Semantic intent"). The tab of a page rendered
// alone, built as one page or live, a one-file copy's, and a website's name read it after the run, so none of them
// reads the file again for its title.
export const ENSCRIBE_TITLE           = 'enscribeTitle';
// A website page's fixed name as the reading found it: the `slug` of its title block (null with none), written beside its
// title by the same step (plugins/title-block.js). The page's run records it, and the site's namer reads it there
// (settlePageNames, master-document/live-website.js; website.md, "Page identity"). Unlike the retired
// ENSCRIBE_PAGE_SLUG (below), it has a reader.
export const ENSCRIBE_SLUG            = 'enscribeSlug';
// (#300/#299 slice 1) ENSCRIBE_PAGE_SLUG was retired: it was set by doc-type.js but read by nobody;
// a page's name now comes from the one namer of a site's pages (settlePageNames, master-document/live-website.js).
// #36 strict mode: the resolved strictness mode ('off' | 'sigil' | 'canonical'),
// set by resolveStrictMode before recursive-content so the sub-parse inner
// processor (and the strict lint) can read it.
export const ENSCRIBE_STRICT_MODE        = 'enscribeStrictMode';
// #460: set by the assembly caller (render-document.js) when a MULTI-FILE document's children were
// parsed with the registers-off processor at assembly (the master's document-wide strict-mode). It
// tells resolveStrictMode the register already applied — record the mode, do NOT reparse file.value
// (the master only). Its value is the master's resolved mode ('sigil' | 'canonical').
export const ENSCRIBE_STRICT_ASSEMBLED    = 'enscribeStrictAssembled';
export const ENSCRIBE_CITATIONS          = 'enscribeCitations';
// The run's citations, in citing order (interpreter.md, "The citations are recorded in citing order", #763): each
// { marker, clusters, keys }, written by cite-resolution. The document's bibliography step words them; a box's run
// hands its record up with its body (node.minipageCitations), and the document takes it where the box stands.
export const ENSCRIBE_CITING             = 'enscribeCiting';
// #190: the embedded-asset store — a Map(id → { format, base64 }) harvested by
// buildAssetIndex (plugins/asset-load.js) from <fig #id fmt>base64</fig>
// declarations inside <data>, and read by enscribeAssetResolution to rewrite a
// body <fig src="@id"> into a data: URI. The asset twin of ENSCRIBE_CITATIONS.
export const ENSCRIBE_ASSETS             = 'enscribeAssets';
// #133: files the caller has already read for the run (a browser's fetches, a one-file page's carried
// files, a URL the command line fetched), keyed by the file's one name:
//   { [src]: { content: string } | { error: string } }
// The one reader (interpreter/lib/named-files.js) looks here first, then — under Node — on disk.
export const ENSCRIBE_LOADED_SOURCES     = 'enscribeLoadedSources';
// The page's HTML tree, kept when the document was read from HTML (its tree's root carries a link;
// ehtml-spelling.md, "The link"): the library reads each tag's parts from it (elements/compartments.js).
// Set by the compiler just before it writes the page; a document read from the shorthand keeps none.
export const ENSCRIBE_PAGE_TREE          = 'enscribePageTree';
// The tree the compiler writes the page from, for a caller that asks for it: the caller puts an empty object here
// before the run is written, and the compiler gives it the tree as its `tree` (render-chapter.js, which writes a book's
// chapter page, or its cover's words, from its place in it, and takes the files the compile put on the page;
// design-page-from-its-own-tree-1.md, steps 1 and 2). A run that does not ask keeps none.
export const ENSCRIBE_WRITTEN_TREE       = 'enscribeWrittenTree';
// #626: the run's record of every file it read — a library, a table's data (the one reader) and the files
// assembly read (its callers) — keyed by the file's one name:
//   Map<name, { content: string } | { error: string, from: 'given' | 'disk' } | { missing: true, url: boolean }
//             | { document: true }>   (the last: a file assembly read, whose text is assembly's own)
// The live page fetches what the record says it missed; a build that moves a document copies or carries
// what it read (delivery-modes.md §"What travels with a document").
export const ENSCRIBE_FILES_READ         = 'enscribeFilesRead';
// #625 (master-document.md §Path resolution, "A name from `/`", the fourth place): where the page stands, which the
// page writer reads to write each name's address (core/paths.js `pageAddressOf`): `{ here, top, carried }`, each a way
// from the page's place ('' where it stands) or the address of a folder. A run given none writes a page that stands
// at the project's top, in the folder its names are read in.
export const ENSCRIBE_PAGE_PLACE         = 'enscribePagePlace';
// #625: the names the page writer wrote, as the document wrote them: `{ shown: string[], linked: string[],
// pdfs: Map<shown name, the PDF it is made of> }`, the files the page shows (each `src`) and links to (each `href`).
// Set by the compiler as it writes the page (delivery-modes.md §"What travels with a document").
export const ENSCRIBE_PAGE_NAMES         = 'enscribePageNames';
// The kinds of diagram the written page draws (each a registered diagram notation's name, `mermaid`, `abc`, in the
// registry's order), which the compiler finds once in the page's tree, draws by, and records here as it writes the page,
// beside the page's names: whoever frames the page asks it (a website's shell brings each kind's program; the live
// folder's build says whether a page needs the network to draw; design-page-from-its-own-tree-1.md, step 5).
export const ENSCRIBE_PAGE_DIAGRAMS      = 'enscribePageDiagrams';
export const ENSCRIBE_NOTES_PENDING      = 'enscribeNotesPending';
export const ENSCRIBE_NUMBERING_PENDING  = 'enscribeNumberingPending';
export const ENSCRIBE_COUNTER_RESET_SCOPE = 'enscribeCounterResetScope';
// Lazy live book rendering, L1 (#204): the harvested cross-reference registry —
// a Map(anchor -> { number, title, type }) read off the numbered tree + the
// numbering registry (ENSCRIBE_REGISTRY) by harvestXrefRegistry(). It is a
// READ-ONLY product of the global pass for the per-chapter render / L3 preview
// layer (a cross-chapter cross-reference whose target chapter was never rendered still has its
// number+title here). Built from numbering's output — never re-numbered.
export const ENSCRIBE_XREF_REGISTRY      = 'enscribeXrefRegistry';
// The chapter that marks each note, by its marker's id (`noteref-N`) → the id of the <book-part> that holds the marker,
// or null outside every one (a book's cover): where a note's way back leads (#793). Learned by harvestXrefRegistry in the
// walk that gives each note's own entry the same chapter (#999; spec-internal-links.md, "What is not a place").
export const ENSCRIBE_NOTE_MARKS         = 'enscribeNoteMarks';
// The references that say what their target is called (no words of their own, a target with no number), each marker →
// its target: set by enscribeXrefResolution, read and taken off by enscribeXrefNames once the page's citations are
// worded (after the bibliography step), so a name that holds a reference or a citation is said whole (xref-resolution.js; #1138).
export const ENSCRIBE_XREF_NAMES         = 'enscribeXrefNames';
// S1 (#246): the website navigation model — the ordered page/group tree built by
// enscribeWebsiteStructuring from the master's <nav> (the Quarto-style tree that is
// BOTH the site's page set and its menu). Shape: { entries: [...] } where each entry is
//   { kind: 'page',  title, slug, src, body, refused? } — an external page (<item src | Title>), with the menu's text
//                                          after it; `refused`: why its file is not read (a web address, #1050)
//   { kind: 'page',  title, slug, body }   — an inline page (<item | Title> + body)
//   either page may carry `homepage` (true or false), as its item writes the flag (homePage; website.md, "The home page")
//   { kind: 'group', title, children }     — a grouping (<nav-group title> … </nav-group>)
// The S2 live render reads this to build the ?page= router + the sidebar/top bar; no
// rendering happens in S1 (the model is the product). Per R1 the model lives here on
// file.data, not as a <website> hast wrapper, so both the live render and the later
// static projection consume a plain model rather than re-parsing hast.
export const ENSCRIBE_NAV_MODEL          = 'enscribeNavModel';
// A website's main file read for its menu (a site's build, the live site), not rendered as one document: the menu's
// step gives the menu's text to its pages, out of the menu's tree (website-structuring.js; website.md, "One reading of a
// page", #1082, #974).
export const ENSCRIBE_SITE_MENU          = 'enscribeSiteMenu';
// #643: with <config heading-links=false />, the addresses something outside the page names, which the page keeps
// (toc.js dropUnlistedAddresses): a website's builder gives each page the places the site's links name on it
// (compose-site.js, #915), and a book cut into pages adds those its lists and its other chapters' links name
// (book-scaffold.js tellListedAddresses).
export const ENSCRIBE_LISTED_ADDRESSES   = 'enscribeListedAddresses';
// #115: minipage sealed sub-interpret. ENSCRIBE_MINIPAGE_SUBRUN is a boolean flag
// the deferred phase sets on a child VFile so the guard pass (enscribeMinipageGuard)
// knows it is processing a minipage body — where @src/<data> external pulls are
// forbidden — and is a no-op on every normal document run (flag absent).
// ENSCRIBE_MINIPAGE_DEPTH is the nesting depth carried into each sealed sub-run so a
// minipage-in-a-minipage chain is bounded (each sub-run is a fresh parse, so
// nesting needs its own counter — the master's loop-guard role).
export const ENSCRIBE_MINIPAGE_SUBRUN    = 'enscribeMinipageSubrun';
export const ENSCRIBE_MINIPAGE_DEPTH     = 'enscribeMinipageDepth';
// #318: the render-time `<a {slug}>` internal-link resolver. The website BUILDER (static or live)
// injects a `(slug, { empty, place }) => { href, label, said?, kind? } | { broken, label, said?, kind? }` function here
// BEFORE a page renders (siteLinks, the one link layer); the compiler runs it over the in-memory hast
// `<a data-page-slug>` markers just before serialization (resolvePageSlugLinksInTree), and says what it says at the link,
// so the SAME mechanism serves every surface and no HTML is re-parsed. Its `href` is the address the surface writes, a
// `?page=` route on the live site, a built site's address on a built page (website.md, "One link layer, every
// surface"). Absent → the marker is left for a (non-website) caller, byte-identical to a document with no website
// resolver.
export const ENSCRIBE_PAGE_LINK_RESOLVER = 'enscribePageLinkResolver';
// A link to a place on another page, written on the page's tree beside a link to a page by its name
// (design-page-from-its-own-tree-1.md, step 4; spec-internal-links.md, "A link to a place"): `(file) => (place) => href |
// null`, asked with the run's file, whose places are the page's own (#920), and giving the address of each `#place`
// another page holds, or null for one that stays. A book's pages give the book's (publish-pages.js, live-book.js), which
// asks its website's for a place the book does not hold; a website's pages give the site's (siteLinks). Absent → every
// `#place` stays as written.
export const ENSCRIBE_PLACE_LINKS = 'enscribePlaceLinks';
// A link to a place (spec-internal-links.md, "A link to a place"). ENSCRIBE_PLACES: the run's places, what a link `#place`
// can land on: each chapter's, by the chapter's address (null outside every chapter, and for a page that has none), as
// a Map of Maps, each place → its kind ('id' the author wrote, or 'address' made from a heading's words). The address
// pass writes it (heading-addresses.js), from the walk that gathers the run's ids; the link handler, a book's pages and
// a website's Phase 1 read it (lib/places.js). ENSCRIBE_SITE_PLACES: the other pages' places, which a website's builder
// (static or live) gives each page it renders (cross-page-links.js sitePlacesOf).
export const ENSCRIBE_PLACES             = 'enscribePlaces';
// ENSCRIBE_LINKED_PLACES: the places that the links the author wrote name anywhere in the run, each in every spelling a
// browser tries (lib/places.js spellingsOf), as a Map from the page they name to a Set: null for the run's own
// (`<a href=#place>`), a page's name for `<a page#place>` on a website. The same walk writes it (heading-addresses.js).
// A book's pages read the run's own, so that with the heading signs off a heading another chapter links to keeps its
// address; a website's site pass reads them all, for the page each lands on (compose-site.js; #915).
export const ENSCRIBE_LINKED_PLACES      = 'enscribeLinkedPlaces';
export const ENSCRIBE_SITE_PLACES        = 'enscribeSitePlaces';
// The settings of a website's main file, given to each of its pages' runs (master-document.md, "A website's settings
// reach its pages"): a Map as config discovery keeps a document's (ENSCRIBE_CONFIG). The one reader of settings asks it
// after the page's own (lib/config-helpers.js settingAt); config discovery says a setting of the website's own the page
// sets; the strict mode is read from it where the page has none (lib/strict-mode.js detectStrictMode, in the page's
// reading and in the run). Every reading of a page is given it: a website's build, built or live, in both passes; a
// book's rebuild in the live editor; the editor's colours; the live folder's and a one-file copy's list of files; and
// the editor on a built page and a one-file copy of a page, from the settings they carry (siteLinks). Absent off a website.
export const ENSCRIBE_SITE_SETTINGS      = 'enscribeSiteSettings';
// The run's settings (master-document.md, "The command line's settings"): what the command line gives as
// `--name=value`, or a program as the pipeline's option `settings`, read by readRunSettings (lib/config-helpers.js). A Map
// as config discovery keeps a document's. The pipeline sets it on each run's file before any step reads a setting; the
// one reader of settings asks it first (settingAt).
export const ENSCRIBE_RUN_SETTINGS       = 'enscribeRunSettings';
// A minipage's settings (minipage.md, "What a minipage takes on its tag"): in the run that reads a box's words, the
// settings its contents take from around them, its tag's own numbering settings over its document's (a box in a box:
// its outer box's). A Map, as config discovery keeps a document's. The box's step sets it on the box's file
// (index.js, enscribeMinipageDeferred); the one reader of settings asks it after the box's own words' (settingAt).
export const ENSCRIBE_BOX_SETTINGS       = 'enscribeBoxSettings';
// A run that writes one page of a book built as pages (render-chapter.js, pageTree: every page of a book, built, on a
// website or live): its frame holds the book's lists, so the compiler writes none (book-navigation.md, "A book built as
// one file"). The library of HTML documents marks its run so too (elements/library.js, readRoot): the author's page is
// the frame (book-navigation.md, "A book written in HTML, in the browser"). Absent on every other run: a book the
// compiler writes whole shows its lists by its settings.
export const ENSCRIBE_BOOK_PAGE          = 'enscribeBookPage';

// #817: the tips the run has said in each file (core/markdown-forms.js, sayTipOnce): a Map from the file a tip's place
// stands in ('' for the file the run was given; #619) to each kind's first message and its count, and the forms already
// counted, so that a tip is said once for each kind in a file and a form the gate reads twice is counted once
// (notes/specs/idioms.md, "What the run says where a form is not read").
export const ENSCRIBE_TIPS_SAID = 'enscribeTipsSaid';
