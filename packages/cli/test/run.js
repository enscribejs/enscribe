// Test runner for @enscribejs/cli — the CLI, lift, pandoc-import, and
// JATS-import suites. The JATS-export suite is a self-contained monolith that
// runs as a separate process (test/jats-export.test.js), chained after this one
// in the package `test` script.
import { run_tests as runCliTests } from './cli.test.js';
import { run_tests as runCommandLineSettingsTests } from './command-line-settings.test.js';
import { run_tests as runLiftTests } from './lift.test.js';
import { run_tests as runRegisterRoundtripTests } from './register-roundtrip.test.js';
import { run_tests as runImportReadbackTests } from './import-readback.test.js';
import { run_tests as runWalkthroughPageTests } from './walkthrough-page.test.js';
import { run_tests as runInterchangeRowsTests } from './interchange-rows.test.js';
import { run_tests as runSerializeCanonicalTests } from './serialize-canonical.test.js';
import { run_tests as runQuotedValuesTests } from './quoted-values.test.js';
import { run_tests as runTableIdentityTests } from './table-identity.test.js';
import { run_tests as runCodeBlockIdentityTests } from './code-block-identity.test.js';
import { run_tests as runPandocTests } from './pandoc-import.test.js';
import { run_tests as runImportLossesTests } from './import-losses.test.js';
import { run_tests as runPandocCallTests } from './pandoc-call.test.js';
import { run_tests as runLatexSourceTests } from './latex-source.test.js';
import { run_tests as runLatexInMarkdownTests } from './latex-in-markdown.test.js';
import { run_tests as runQuartoReaderTests } from './quarto-reader.test.js';
import { run_tests as runQuartoBlocksTests } from './quarto-blocks.test.js';
import { run_tests as runQuartoProjectTests } from './quarto-project.test.js';
import { run_tests as runPdfPicturesTests } from './pdf-pictures.test.js';
import { run_tests as runLatexPackageCommandsTests } from './latex-package-commands.test.js';
import { run_tests as runCellOptionsTests } from './cell-options.test.js';
import { run_tests as runNumberingImportTests } from './numbering-import.test.js';
import { run_tests as runMarkdownCaptionsTests } from './markdown-captions.test.js';
import { run_tests as runDisplayLabelTests } from './display-label.test.js';
import { run_tests as runCaptionAndNameTests } from './caption-and-name.test.js';
import { run_tests as runEhtmlBuildTests } from './ehtml-build.test.js';
import { run_tests as runBrowserRuleTests } from './browser-rule.test.js';
import { run_tests as runEhtmlBrowserTests } from './ehtml-browser.test.js';
import { run_tests as runPandocExportTests } from './pandoc-export.test.js';
import { run_tests as runJatsImportTests } from './import.test.js';
import { run_tests as runRoundtripComplexTests } from './roundtrip-complex.test.js';
import { run_tests as runLibrarySrcTests } from './library-src.test.js';
import { run_tests as runBuildFetchTests } from './build-fetch.test.js';
import { run_tests as runLibraryBadEntryTests } from './library-bad-entry.test.js';
import { run_tests as runUntitledBookPartTests } from './untitled-book-part.test.js';
import { run_tests as runWrappedTextJatsTests } from './wrapped-text-jats.test.js';
import { run_tests as runJatsExportSilentTests } from './jats-export-silent.test.js';
import { run_tests as runTableSrcTests } from './table-src.test.js';
import { run_tests as runDataTableSurfacesTests } from './data-table-surfaces.test.js';
import { run_tests as runDataTableCaptionTests } from './data-table-caption.test.js';
import { run_tests as runExhibitCaptionFirstTests } from './exhibit-caption-first.test.js';
import { run_tests as runMasterDocumentTests } from './master-document.test.js';
import { run_tests as runAssemblyTransclusionTests } from './assembly-transclusion.test.js';
import { run_tests as runIncludeNotFollowedTests } from './include-not-followed.test.js';
import { run_tests as runWordsNotReadTests } from './words-not-read.test.js';
import { run_tests as runEmbeddedAssetTests } from './embedded-asset.test.js';
import { run_tests as runFreshEngineTests } from './fresh-engine.test.js';
import { run_tests as runBuildLiveTests } from './build-live.test.js';
import { run_tests as runDeliveryModesTests } from './delivery-modes.test.js';
import { run_tests as runStaticWebsiteTests } from './static-website.test.js';
import { run_tests as runPageAddressTests } from './page-address.test.js';
import { run_tests as runSiteSettingsTests } from './site-settings.test.js';
import { run_tests as runFileTitleTests } from './file-title.test.js';
import { run_tests as runPlaceLinkTests } from './place-links.test.js';
import { run_tests as runHeadingAddressWebsiteTests } from './heading-address-website.test.js';
import { run_tests as runLiveChapterTopTests } from './live-chapter-top.test.js';
import { run_tests as runWebsiteXrefTests } from './website-xref.test.js';
import { run_tests as runLiveFolderReadsTests } from './live-folder-reads.test.js';
import { run_tests as runFilesTravelTests } from './files-travel.test.js';
import { run_tests as runOutputFilesTests } from './output-files.test.js';
import { run_tests as runStaticPageFilesTests } from './static-page-files.test.js';
import { run_tests as runNotFoundTests } from './not-found.test.js';
import { run_tests as runWebsiteAssetLinksTests } from './website-asset-links.test.js';
import { run_tests as runDiagnosticsTests } from './diagnostics.test.js';
import { run_tests as runBothChannelsTests } from './both-channels.test.js';
import { run_tests as runDarkVariantTests } from './dark-variant.test.js';
import { run_tests as runReaderTextSizeTests } from './reader-text-size.test.js';
import { run_tests as runGearSlidersTests } from './gear-sliders.test.js';
import { run_tests as runArrowsClearanceTests } from './arrows-clearance.test.js';
import { run_tests as runWideTablesTests } from './wide-tables.test.js';
import { run_tests as runTableAlignmentTests } from './table-alignment.test.js';
import { run_tests as runLongCodeBreaksTests } from './long-code-breaks.test.js';
import { run_tests as runDocsCleanGuardTests } from './docs-clean-guard.test.js';
import { run_tests as runExamplePairsTests } from './example-pairs.test.js';
import { run_tests as runSignsCheckTests } from './signs-check.test.js';
import { run_tests as runIssueLinksTests } from './issue-links.test.js';
import { run_tests as runUpgradePageTests } from './upgrade-page.test.js';
import { run_tests as runCodeLanguagesCheckTests } from './code-languages-check.test.js';
import { run_tests as runRegistersMarkdownTests } from './registers-markdown.test.js';
import { run_tests as runEhtmlBookNamesTests } from './ehtml-book-names.test.js';
import { run_tests as runNoStackTests } from './no-stack.test.js';
import { run_tests as runFaultLineTests } from './fault-line.test.js';
import { run_tests as runEmptyBookTests } from './empty-book.test.js';
import { run_tests as runQuietTests } from './quiet.test.js';
import { run_tests as runNotesInSightTests } from './notes-in-sight.test.js';
import { run_tests as runChapterPagePreviewTests } from './chapter-page-preview.test.js';
import { run_tests as runPreviewsAcrossPagesTests } from './previews-across-pages.test.js';
import { run_tests as runContentsBesideNotesTests } from './contents-beside-notes.test.js';
import { run_tests as runTocNumGapTests } from './toc-num-gap.test.js';
import { run_tests as runChapterNavBarTests } from './chapter-nav-bar.test.js';
import { run_tests as runContentsColumnsTests } from './contents-columns.test.js';
import { run_tests as runBookColumnsTests } from './book-columns.test.js';
import { run_tests as runArticleColumnsTests } from './article-columns.test.js';
import { run_tests as runColumnsSwitchTests } from './columns-switch.test.js';
import { run_tests as runTextWidthTests } from './text-width.test.js';
import { run_tests as runNotesInOneRunTests } from './notes-in-one-run.test.js';
import { run_tests as runOneFileSitePageTests } from './one-file-site-page.test.js';
import { run_tests as runFrontDoorTests } from './front-door.test.js';
import { run_tests as runTitleBlockLookTests } from './title-block-look.test.js';
import { run_tests as runLicenseReuseTests } from './license-reuse.test.js';
import { run_tests as runMenuHoverTests } from './menu-hover.test.js';
import { run_tests as runGroupMenuPhoneTests } from './group-menu-phone.test.js';
import { run_tests as runPhoneBarTests } from './phone-bar.test.js';
import { run_tests as runVisitedLinksTests } from './visited-links.test.js';
import { run_tests as runSiteFooterTests } from './site-footer.test.js';
import { run_tests as runOneSiteBothWaysTests } from './one-site-both-ways.test.js';
import { run_tests as runLinksOnTreeTests } from './links-on-tree.test.js';
import { run_tests as runPageQuestionsOnTreeTests } from './page-questions-on-tree.test.js';
import { run_tests as runSiteHeadTests } from './site-head.test.js';
import { run_tests as runPictureWidthTests } from './picture-width.test.js';
import { run_tests as runPictureWidthImportTests } from './picture-width-import.test.js';
import { run_tests as runHeadingBelowBarTests } from './heading-below-bar.test.js';
import { run_tests as runChangeStaysTests } from './change-stays.test.js';
import { run_tests as runEditableWebsiteTests } from './editable-website.test.js';
import { run_tests as runEditorColoursTests } from './editor-colours.test.js';
import { run_tests as runCodeBoxColoursTests } from './code-box-colours.test.js';
import { run_tests as runHeadingLinksTests } from './heading-links.test.js';
import { run_tests as runHeadingSizesTests } from './heading-sizes.test.js';
import { run_tests as runXrefNameTests } from './xref-name.test.js';

// ENSCRIBE_STACK=1 makes every failure print its stack (#918): a developer's own setting would change what the
// tests read on standard error, here and in every command they start, so the suite runs without it.
delete process.env.ENSCRIBE_STACK;

try {
  runCliTests();
  await runCommandLineSettingsTests(); // the command line's settings: --name=value for every setting, over every file
  runLiftTests();
  runRegisterRoundtripTests(); // #477: the register round-trip law — render(t) === render(serialize(parse(t)))
  runImportReadbackTests(); // #187: the read-back law — render(t) === render(parse(serialize(gate(t)))) for an imported tree
  runWalkthroughPageTests(); // the import pages' listings are the documents and what `enscribe import` prints and writes for them
  runInterchangeRowsTests(); // #491: every row of the disposition tables, run through its converter, holds
  runSerializeCanonicalTests(); // #477: the serializer's mechanisms, each bound to its single source
  runQuotedValuesTests(); // #573: a quoted value, read alike by every reader and written back by the rule
  runTableIdentityTests(); // #478: a Markdown table is one node in two spellings (node, eHTML, JATS, lift)
  runCodeBlockIdentityTests(); // #480: a code block is one node in three spellings (node, eHTML, JATS, lift / lower)
  runPandocTests();
  runImportLossesTests(); // #187 slice 3: nothing an imported document holds vanishes without a report
  runPandocCallTests(); // #538: the call to Pandoc — one place, two limits, the input's folder, its warnings on the seam
  runLatexSourceTests(); // #744–#747, #671: the reading of a LaTeX file before Pandoc's, and the forms it restates
  runLatexInMarkdownTests(); // #741: LaTeX written in a Quarto, R Markdown or Markdown file
  runQuartoBlocksTests(); // #820, #825, #826: Quarto's labelled blocks, callouts, passages for one output; a figure's body
  runQuartoProjectTests(); // #906: a Quarto document takes its project's metadata, as Quarto merges it
  await runPdfPicturesTests(); // #907: a picture in PDF is shown from the SVG a build makes of it (Tier 2: the mark)
  runLatexPackageCommandsTests(); // #908: a package's commands that print words, where the document uses the package
  runCellOptionsTests(); // #740: a cell labelled by its own options
  runNumberingImportTests(); // #836: no import loses a number its source showed
  runMarkdownCaptionsTests(); // #828: Markdown written in an attribute, read as Quarto reads it
  runDisplayLabelTests(); // #822: a \label in a display's TeX is its label, in every format
  runCaptionAndNameTests(); // #515, #850: a caption, a title and a name are content, in one reading
  runEhtmlBuildTests(); // first eHTML slice, test 3: enscribe build reads an HTML document; a message names its line
  await runBrowserRuleTests(); // #874, first eHTML slice test 4: the one rule for a browser test with no browser
  runQuartoReaderTests(); // #187 slice 7: the Quarto reader's pre-pass for cells and shortcodes, through the one call
  runPandocExportTests(); // #536: the Pandoc export — the tree its rows say, nothing vanishes in silence, the command, its refusals
  runJatsImportTests();
  runRoundtripComplexTests();
  runMasterDocumentTests(); // #190: multi-file master-document walking skeleton
  runAssemblyTransclusionTests(); // #404/#417: transclusion assembly — substitution-before-structure
  runIncludeNotFollowedTests(); // #627: an include not at the top of its file, on every way of building
  runWordsNotReadTests(); // #695, #892: words a tag does not read are shown as typed, and said once
  runEmbeddedAssetTests(); // #190: <data> embedded-png asset → numbered figure via src="@id"
  runFreshEngineTests(); // the browser tests run the engine built from the tree they sit in
  runBuildLiveTests(); // #215: enscribe build --live (the live-folder build helper)
  runNoStackTests(); // #413: no CLI path leaks a stack (source-grep + behavioral)
  await runFaultLineTests(); // #918: a refusal is one line, and a fault says it is one (ENSCRIBE_STACK=1 shows the stack)
  runEmptyBookTests(); // #931: a book with no chapters yet, as separate pages, is its cover
  runQuietTests(); // #738: no package Enscribe loads asks for Node's own punycode; a quiet render prints nothing
  await runDeliveryModesTests(); // #369: delivery-modes regression matrix + offline render/editor (async: Tier 2 browser)
  await runStaticWebsiteTests(); // #246/#278: enscribe build (static website — dir-per-page)
  await runPageAddressTests(); // #939, #1089: a built page stands where its file stands in the site's folder
  await runSiteSettingsTests(); // a website's main file's settings reach its pages; the website's own four are said on a page
  await runFileTitleTests(); // #1117, #1118: a file's title and a page's fixed name are its title block's, never a box's or a code example's
  await runPlaceLinkTests(); // a link to a place on a website and in a book cut into pages (reply 16)
  await runHeadingAddressWebsiteTests(); // #915: with the signs off, a link from another page of a website keeps the heading's address
  await runLiveChapterTopTests(); // #774: a page a link opens starts at its top, live as built; Back and Forward keep the place (Tier 2)
  await runEditableWebsiteTests(); // #719: an editor on every page of a built website
  await runEditorColoursTests(); // #815: in the editor, the source is coloured by the parse's parts (Tier 2)
  await runCodeBoxColoursTests(); // #17: an Enscribe example on a page takes the editor's colours; exports unchanged (Tier 2)
  await runHeadingLinksTests(); // #643: a heading's address and its sign — in no source and no export; hover, keyboard, phone, paper
  await runHeadingSizesTests(); // #1109: on a phone every heading is smaller by one rule, each level a step above the next (Tier 2)
  await runWebsiteXrefTests(); // #320: static ≡ live website parity (real mountLiveWebsite, all 4 directions)
  await runLiveFolderReadsTests(); // #633: a live folder holds every file its live page reads
  await runFilesTravelTests(); // #626: what travels with a document — the live folder, the one-file page, the run's words
  await runOutputFilesTests(); // #1088, #1092, #1093, #1104: what a website's outputs hold — the files its pages name, and the site's own
  await runStaticPageFilesTests(); // #626: a page built into another folder takes the files it shows
  await runNotFoundTests(); // #919, #930: a thing that is not there, files and folders alike
  await runDiagnosticsTests(); // #402/#415: the reporting seam (three channels; Tier 2 browser recap)
  runBothChannelsTests(); // #958 group D: a mistake is said and marked, both channels (#548, #568, #583, #586, #731)
  await runEhtmlBrowserTests(); // first eHTML slice, test 1 and conditions c, d: the library on tea.html in a browser
  await runDarkVariantTests(); // #398: derived dark variants (baked blocks; hook; Tier 2 computed styles ×4 themes)
  await runReaderTextSizeTests(); // #855: the browser's own text size is the base of every page (Tier 2)
  await runGearSlidersTests(); // #1055: each of the gear's sliders starts at the page's own value (Tier 2)
  await runArrowsClearanceTests(); // #420 follow-up: gutter chevrons clear ALL neighbors across the width sweep (Tier 2)
  await runNotesInSightTests(); // #773: every note a page marks is on it, and in sight once (Tier 2)
  await runChapterPagePreviewTests(); // cause 3 step 2: a chapter's page shows its note's preview, built, live and on a website (Tier 2)
  await runPreviewsAcrossPagesTests(); // cause 3 step 3: a chapter's citation and a reference to another chapter show their previews (Tier 2)
  await runContentsBesideNotesTests(); // #705: contents beside the text and notes in the margin, each in its own column (Tier 2)
  await runTocNumGapTests(); // #509: a space stands after a list entry's number, whatever its width (Tier 2)
  await runChapterNavBarTests(); // #996: the paging view keeps each chapter's own prev/next links (Tier 2)
  await runContentsColumnsTests(); // every contents sidebar's parts take their columns by name, not by their place in the page (Tier 2)
  await runBookColumnsTests(); // #952: a book's text keeps one width and one place in every combination of its lists (Tier 2)
  await runArticleColumnsTests(); // #975: an article's text, contents list and notes stand where the rule of every page puts them (Tier 2)
  await runColumnsSwitchTests(); // reply 72: a page becomes one column where its text would be narrower than 66 characters (Tier 2)
  await runTextWidthTests(); // reply 75: <config text-width> and <config +wide>, the text's two width settings (Tier 2)
  await runNotesInOneRunTests(); // #816: a note's number in the margin, its words at one edge (Tier 2)
  await runOneFileSitePageTests(); // #824: a page of a website as one file, which leads to the published site (Tier 2)
  await runFrontDoorTests(); // #829: the home page's words are the README's; the head, hidden title and one-colour mark rules (Tier 2)
  await runTitleBlockLookTests(); // #976: the title block sets its authors in rows and columns, as Quarto does (Tier 2)
  await runLicenseReuseTests(); // #921: the licence ends the page under "Reuse", its name a rel=license link, as Quarto does (Tier 2)
  await runMenuHoverTests(); // reply 46: a group's menu in the top bar opens on hover, keyboard and tap still open it (Tier 2)
  await runGroupMenuPhoneTests(); // #1058: on a phone a group's list stands under the bar, across its width, its titles wrapped (Tier 2)
  await runPhoneBarTests(); // #1065: in a narrow window a website's bar folds behind a menu button, one bar shown two ways (Tier 2)
  await runVisitedLinksTests(); // #769: what a reader has opened changes no colour of the bar, its menu, the sidebar or a book's arrows (Tier 2)
  await runSiteFooterTests(); // #1052: a website's footer, its file's blocks, on every page of the built site and the live copy (Tier 2)
  await runOneSiteBothWaysTests(); // design-one-site-maker-1: one site made both ways (the built site, the live site, a copy, the live folder's build) shows and says the same
  await runLinksOnTreeTests(); // cause 3 step 4: a built site's links written where they are made; an author's `?page=` words stay
  await runPageQuestionsOnTreeTests(); // cause 3 step 5: a page's description and the footer's check asked of the page's tree
  await runSiteHeadTests(); // #727: a built page names only the icons the site has, and a shared picture only at the address it was told
  await runPictureWidthTests(); // #832: a picture's width is a share of the column, and align places it (Tier 2)
  await runPictureWidthImportTests(); // #748: an imported width written as LaTeX's share of the line is read as that share
  await runHeadingBelowBarTests(); // #782: a heading opened by its address stands below a website's top bar, in a wide window
  await runChangeStaysTests(); // #469: a reader's change stays in the browser tab, and the page says so (Tier 2)
  await runWideTablesTests(); // #703: a wide table keeps to the reading column; still a table; keyboard reaches it (Tier 2)
  await runTableAlignmentTests(); // #514: a column's alignment reaches the JATS export, the Pandoc export and the page (Tier 2)
  await runLongCodeBreaksTests(); // #705: long code in a sentence breaks at the column's edge on a phone (Tier 2)
  runWebsiteAssetLinksTests(); // #296: a website article links each head asset (KaTeX + fonts) exactly once
  await runLibrarySrcTests(); // #133: async (mocked URL fetch via the render command)
  await runBuildFetchTests(); // #944: every command fetches a file named by a web address, from a server of the test's own
  runLibraryBadEntryTests(); // #539: a .bib with an entry the reader cannot read — render stderr, export-jats ref-list, import
  runUntitledBookPartTests(); // #506/#510: a book part with no title has an empty title element holding its number, on every surface; an empty one never stops
  runWrappedTextJatsTests(); // #572, #621: what a closed chapter, part or section holds is its text in JATS, never its title
  runJatsExportSilentTests(); // #576/#578/#591/#496: export-jats reads a document by render's route, and writes no empty or refused file in silence
  await runTableSrcTests(); // #413 L5: URL <table src> preload (mocked fetch), the library-src analog
  await runDataTableSurfacesTests(); // #860 #862 #871: a data table's one read, on the command line, a built page, the editor and both exports
  runDataTableCaptionTests(); // #676: a table's caption written first in its body, through lift and lower and the exports
  runExhibitCaptionFirstTests(); // #676: a drawing's, a diagram's and a minipage's caption written first, through lift and lower and the exports (reply 12)
  runDocsCleanGuardTests(); // #427: docs-clean guard rejects anonymous (input) messages categorically
  runExamplePairsTests(); // #808: a docs example's source block and its box must be alike
  runSignsCheckTests(); // #772: the docs pages hold Markdown only in a table's cells, an example's box, code and Try It!'s section
  runIssueLinksTests(); // the generated pages' issue numbers link to their issues, read as the parser reads the page (review 4, 18.3)
  runUpgradePageTests(); // the page "Upgrading" is made from the changelog's tables "What breaks" (documentation.md)
  runXrefNameTests(); // #355: an import writes <xref> and xref-prefix-<kind>; the JATS export reads <xref>
  runCodeLanguagesCheckTests(); // every code box on a docs page names its language (documentation.md)
  runRegistersMarkdownTests(); // the vocabulary's "Markdown:" lines come from the rows of Markdown forms (idioms.md)
  runEhtmlBookNamesTests(); // #933: each element's section in the eHTML Vocabulary says how it is written in HTML
  process.exit(0);
} catch (err) {
  console.error('FAIL:', err?.message ?? err);
  console.error(err?.stack ?? '');
  process.exit(1);
}
