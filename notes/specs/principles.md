# Enscribe project principles

This document holds the principles that every design decision in Enscribe follows. A session reads it first, with `notes/decisions.md`, before it designs or builds anything (`CLAUDE.md`).

It opens with the three questions about a tag, the design principle Ariel asked to have written down on 1 January 2027. Then come two parts. "Ariel's principles" were gathered on 31 December 2026 from his rulings of December, and a new one is added when he states it. The older principles follow them, and each still holds; "How the older principles sit with Ariel's" says where each fits. The three decision lenses of `CLAUDE.md` are how a session weighs a choice. The principles are what Ariel has chosen.

**Where a ruling is written.**
- A ruling that holds everywhere is written here, as a principle or as a ruling a principle gathers.
- A decision about the project, such as what import covers or what a release holds, is written in `notes/decisions.md`.
- A ruling that settles one case is written in the spec of that case, beside it, with its date and where Ariel said it. Where it applies a principle, it may name the principle.

## The three questions about a tag

> "We need to document this three question ontology design principle in the repository and should also discuss it in the documentation. It should make it much easier for authors to figure out how different tags will work." (1 January 2027, 1:51 PM; reply 36-33)

Every tag is described by its answers to three questions:

1. **What does it carry?** Any of a **title**, a **caption** and a **label** (with its number). A tag that carries a title and a caption is an **exhibit**, and every exhibit also carries a label.
2. **What is its body?** One of two. **Text**: ordinary Enscribe writing, part of the page. **Embedded**: the body is in a named format, and it is handed whole to the reader of that format. The format can be a picture, CSV, Markdown rows, Mermaid, LaTeX mathematics, a programming language, or Enscribe itself (the minipage: a document inside a document).
3. **Where does the body come from?** It is written in the tag, read from a file or the data block, or computed by running code.

What it is for, in Ariel's words: "I think implementing this idea should simplify a lot of things and lead to way fewer questions. We can modularize how tags and settings are parsed and processed." and "We are basically working out a better ontology of document elements that will help make the code better." (both 1:20 PM). For eHTML: "We are also going to apply this ontology to eHTML, right? Hopefully it will simplify the work we plan to do in v0.7. It should help us modularize the code for the custom HTML tags in eHTML as well as simplify the translation process from .emd" (1:42 PM).

**What it asks of a session:** a setting or a piece of content belongs to an answer, not to a tag. Whatever is decided for exhibits holds for every exhibit; whatever is decided for an embedded body holds for every embedded body.

**The code does not yet follow it everywhere.** Session 39's note `design-traits-1.md` is checking it against every tag. Nothing below is described as done that the code does not do.

**Decided** (1 January 2027; reply 36-33):
- "Exhibit" is the name for a tag that carries a title and a caption: "Exhibit is perfect, and we're already using it. A lot of discussion went into pinning down that name. It's good." (1:22 PM)
- Every exhibit works the same way: "So, let's make every exhibit operate in a similar way and have the same settings and options." (1:05 PM). Which settings the exhibits share is a proposal Ariel is reading.
- An aside can carry a title, a caption and a label, and none is there unless the author writes it: "I was wrong about asides. Callouts have titles, as you told me. / So asides can have titles and captions and labels. But probably the default is not using them." (4:49 PM; reply 36-36). The text after an aside's bar is its content, and its title and its caption are written as `<title | …>` and `<caption | …>` tags at the start of it: "<aside | This is the content of the aside, not it's caption or title. Those would have to be put in tags>" (4:50 PM). This replaces his sentence of 1:05 PM (`decisions.md`).
- A Markdown table is embedded, and a minipage is an embedded document: "A <table> that contains markdown is only not-embedded by accident, since we happen to allow some kinds of markdown. I think it's reasonable to think of it the same way. Yes, <minipage> is recursive. But that just makes it an embedded document, right?" (1:32 PM)
- The picture tag is renamed once, for 0.7: "Yup. We can rename <figure> for v0.7. Your recommendation." (1:37 PM), with Ariel's lean for its name: "I'm inclined to go with <image>. I feel like it's less ambiguous. And less likely for people to confuse with html <figure> or latex \fig." (1:36 PM). What `<figure>` means, decided for 0.7: `<figure>` is the exhibit that can hold anything (today's `<frame>`), `<image>` is a picture, and `<frame>` retires. "Exhibit" stays the design word for the class: "I just looked up definitions of "figure" and I think i've too strongly associated it with the a visual image. But it really is the right word, and people know it." and "You can have a "figure of speech" or ask an accountant for the "final figure". It really means something along the lines of exhibit, and not necessary a visual object." (4:47 PM; reply 36-36). In 0.6, `<fig>` and `<figure>` both keep working.
- Content and setting are the two design words for what a tag holds: "Why not just say settings vs content?" (1:02 PM; reply 36-32). Content is what a reader reads: a caption, a title, a name. A setting says how a tag behaves: a file, a size, a choice from a fixed list, an on/off switch.
- Five kinds of content still written as settings lose that form, with the one-release warning, as the caption did: a title on an exhibit, the subtitle in `<meta>`, an author's or an editor's name, an affiliation, and the text before and after a citation. The rule is the morning's: content is not a setting ("we are using kwargs for settings but not content", 9:48 AM), and it is to hold everywhere (9:52 AM). Asked whether it covers these five, Ariel: "I think we have settled this, right?" (2:23 PM; reply 36-35). He can still overrule it. Session 40 builds it after `retired-caption-name`.

**Open** (said, and not yet ruled):
- A code block as a full exhibit: "If we allow a code block to have a label and caption, then it fully fits." (1:32 PM)
- The word "Figure" as a setting of an exhibit: "The way "Figure" is used in writing is really what we mean by "exhibit", so what we have is a default setting for the reference label for an exhibit being "Figure"." (1:34 PM)
- A video tag: "Maybe at some point we will have <video> as well." (1:36 PM). In eHTML, the picture tag's name would be `<emd-image>`: "We can have <emd-image>, right?" (1:44 PM); yes.
- Code and its output: "For code, we need to think about both code and code output. In addition, we will need to think about allowing code to create content like `r 2*side_length` or "The value is `r value` +/- `r range/2`."" (1:27 PM)
- Whether a callout keeps an optional title.
- The names "labeled" and "embedded" for two of the answers, which the project manager proposed: Ariel has not objected to them, and has not confirmed them.
- Running code inside a document. Ariel's position: Enscribe is a static document format by choice, and the third answer to "Where does the body come from?", computed by running code, is a place held for later: "Yup. These issues is why I've completely avoided it for new and focused on Enscribe as a static document format. I also feel that has value of its own. / But I've kept in the back of my mind that it will be possible to enable self-referential Javascript at some point." (2:18 PM; reply 36-34)

## Ariel's principles

Each principle gives Ariel's words, with their date and the reply that records them. Then one sentence says what the principle asks of a session, and a list gives the rulings it gathers. A reply is a file the project manager writes to a session: "reply 41-33" is reply 33 to session 41. "Q1" to "Q10" are the questions of the design review of 31 December, which Ariel answered that day (reply 36-8). Where a spec still says what a principle rules out, the principle lists it under "Not yet". A file named alone is a spec in `notes/specs/`, or, for an element (`title.md`, `xref.md`, `config.md`), its vocabulary entry in `packages/ehtml/elements/`.

### 1. The author's request holds

> "Try to follow the author's instructions, whatever they are. If it's impossible, then we just need to record it somewhere" (24 December; reply 41-33)
>
> "Whatever the author asks for unless it would cause an error." (24 December; reply 29-106)

**What it asks of a session:** do what the author wrote, where the author wrote it; when that cannot be done, say so in the run.

**The rulings it gathers:**
- A list of references stands where the author writes it, and Enscribe adds no list the author did not write: "if they choose it, that's where it goes. That's the consistent logic I've used." (24 December; reply 29-90; `interpreter.md` §3.12).
- A chapter with no title is allowed: "Allowed. It's what the author write." (30 December; reply 42-84).
- A title the author writes is shown: "If the author writes a title tag, then the rendering program must display a title. Period." (31 December; reply 41-87).
- Where the title goes is the author's choice, made once: "I think what we are converging on is giving the author a choice between where to specify the title, but they can only choose one. So, when they choose both, they immediately see it, so can choose." (31 December, evening; reply 36-13; `title.md`, "Semantic intent"). A second title is printed as plain text, with a warning, by the rule of one ("Where only one is allowed, the first one stands", below).
- A document's settings are its main file's; a `<config>` in a chapter's own file has no meaning there, is shown as typed, and the run says so: "if this tag is nonsensical here, then we just read it as plain text" and "Tags are printed in plain text possibly with a warning." (31 December, 16:26 and 16:35; reply 39-114; `master-document.md`, §`<config>`). Ariel, of a chapter's own settings: "The alternative is that &lt;config ......... &gt; is printed." (reply 36-12; principle 9). This replaces Q2's "keep the settings written in them". A file brought in by `<include>` counts as typed where it stands.
- A tag with no words of its own shows what its target is called wherever it can, as a link with no words shows its address (Q3: "Yes").

**Not yet:** a cross-reference with no words, to a target with no number, shows a blank link (`xref.md`).

### 2. Say what actually happened

> "Why be clever. Just report what actually happened." (12 and 18 December; quoted in reply 29-92)
>
> "Having unimplemented features is forgivable. Making mistakes is not." (23 December; reply 29-83)

**What it asks of a session:** every message says what Enscribe did, and a fault that loses an author's words comes before any new feature.

**The rulings it gathers:**
- Every message of a run is said in one way, to the run (`delivery-modes.md`, "A message is said in one way, to the run").
- A tag left open: "A parser needs to be able to decide which tag is the one that is not closed. It will have to do the best it can. Make that call and issue a warning." (29 December; reply 41-70).
- Everything that is dropped, or put somewhere other than where it was written, gets a page warning and is said in the run, a rare combination included (Q4: "Yes").
- A page warning is for something the author needs to fix. Anything else is said in the run only: "a warning should be issued somewhere (command line, console). It doesn't need a warning in the document if there isn't a problem that needs to be fixed." (Q6, 31 December).
- A setting written in a document it does not apply to is said in the run (Q8: "Yes"): a book's setting in an article, a website's off a website, at its tag, and it is not used (`config:other-kind`; `interpreter.md` §3.2).
- A loss that Enscribe does not warn about yet is listed for authors: a loss of an import or an export on the page "What translates" (`docs-gen/known-problems.json`), any other on the page "Known rough edges" (`notes/decisions.md`, "Rare cases and missing warnings").

**Not yet:** a list of references written in a table's cell is said in the run and gets no page warning (`interpreter.md`, "the rule on rare combinations"). In a document written in HTML, the warning for a `<config>` inside a box says the setting is "silently ignored", and the setting is applied (#1137; in Enscribe's own form, such a `<config>` is shown as typed and not applied: `shorthand-syntax.md`, "What each place reads"). A setting such as `+chapter-nav` in an article is accepted and does nothing, with no message.

### 3. One rule for every case, the one an author expects

> "I want the rules to be based on what authors will expect" (23 December; reply 41-15)
>
> "The main thing is no fragile or local rules. It should be something global and consistent." (22 December; reply 29-66)
>
> "I think I prefer explicit over implicit. The author knows what is going to happen by what they type, not a feature they look up." (26 December; reply 39-85)

**What it asks of a session:** before writing a rule for one case, find the rule that covers every case like it, and let what the author types say what happens.

**The rulings it gathers:**
- A switch is written with a sign, `+toc` or `-toc`, and a bare name sets nothing (29 December; `shorthand-syntax.md`, "Boolean argument naming"). "Let's try to keep things boolean." (by 23 December; reply 39-40).
- A list of references has a heading only when the author writes one (26 December; `interpreter.md` §3.12).
- Which tags pair, and which may hold a tag of their own kind, is one rule for every tag: "The parsing rule shoudl apply to ALL tags everywhere." (30 December; reply 41-81; `shorthand-syntax.md`).
- A thing with no title follows two rules everywhere: "We should try for a comprehensive principle." and "I agree with your rules for missing titles" (31 December; reply 42-97). On the page, nothing is invented: a thing with no title shows no title. Where a name is needed for something to work (a tab, a menu entry, a link's words, an arrow to the next page), one order is used everywhere: words the author wrote for that place, the thing's own title, another name the author gave it (its menu label, its number), its file's name, and one fixed word last. Their home is `title.md`, "Names where they are needed".
- Where only one of a thing is allowed, the first one stands, and a later one is not used (31 December, evening; "Where only one is allowed, the first one stands", below). This replaces the morning's "the later one wins" (Q6).
- Each thing has one name in the design, and the documents use that name only (Q7: "Yes"). What an author writes has one spelling too (principle 10).

**Not yet:** which setting wins when one is given in two places is answered differently from case to case (principle 9).

### 4. A file is read once, into a tree

> "It makes no sense that a parser would go fishing for something called "title", or anything else for that matter. That's text mining, not parsing." (30 December; reply 42-86)

**What it asks of a session:** code that needs something of a document asks the document's tree for it, by where it stands, and never searches the file's text for a tag or a setting.

**The rulings it gathers:**
- A document's title is the title of its title block, read from the tree (`title.md`; #1117).
- The editor's settings panel takes each setting's place from the parse: "Nothing reads the source a second time to find them" (`source-constructs.md`).
- A step that handles every tag of a kind, such as every citation, is not fishing. Taking the first tag found to stand for the document's is.

### 5. Where nothing is ruled, do what Quarto and LaTeX do

> "But really, just do what quarto and latex do." (24 December; reply 29-111)
>
> "I'm ok with whatever the others do." (24 December; reply 39-68)
>
> "Accept standard spellings." (by 23 December; reply 42-15)

**What it asks of a session:** where no ruling settles how something looks or behaves, measure what Quarto and LaTeX do with an input you write, follow them where they agree, and ask only where they differ in a way an author would notice.

**The rulings it gathers:**
- The title block sets its authors as Quarto's default title block does (`render-quality.md`).
- `eqnarray` is set as LaTeX sets it (`format-words.md`, "The math environments").
- An article's notes are gathered in one list at its end: "Yes, until we implement paged output. Then notes can be collected at the bottom of a page if requested." (Q9, 31 December; `interpreter.md` §3.11).
- A book built as pages shows one chapter on each page: "Yes, until we implement paged output." (Q10, 31 December; `book-navigation.md`, "Pagination").

### 6. Rare cases and other programs' limits get no work

> "We can just skip rare cases. In fact, I'm totally ok if we limit support to what Pandoc provides." (24 December; reply 29-101)
>
> "let's keep an eye out for edge cases that we don't need to put effort into supporting right now." (28 December; reply 41-65)

**What it asks of a session:** before building support for an unusual combination, write one sentence that says what an author would plausibly be doing; if you cannot, build nothing more than a page warning and a run warning that say what was not done (principle 2).

**The rulings it gathers:**
- The rule on rare combinations, which the specs apply (`interpreter.md`, `table.md`, `website.md`).
- The page "Known rough edges" (`documentation.md`).
- How far import and export go (`notes/decisions.md`, "How far import and export go").

### 7. Meaning, not typesetting

> "LaTeX mixes semantics and typesetting. Enscribe does not." (by 12 December; reply 29-72)
>
> Structural tags "are delimiters as in latex, not containers. The containers are implicit." (11 December; `interpreter.md`, where it is quoted)

**What it asks of a session:** a tag says what a thing is, and how it looks is the job of the stylesheet and of the settings; a structural tag such as `<section>` opens a part that the next one of its rank ends.

**The rulings it gathers:**
- Implicit closing (`DESIGN.md`, "Implicit closing").
- An export writes what each thing is, not how it looks (`interchange.md`).

### 8. One design for each cause

> "I think all issues that can be reduced to one design each should be done that way." (26 December; reply 39-90)
>
> "Assuming we are building against a design, that design needs to be self-consistent and explicit." (31 December; reply 36-6)
>
> "We are looking for bandaids, redundencies, wasted effort, and anything that doesn't reflect the core design principles." (29 December; reply 29-136)

**What it asks of a session:** before fixing a bug, name the place in the code where the wrong answer is made; when other issues share that place, or it was mended before, write one design for the cause instead of another mend.

**The rulings it gathers:**
- The code review looks for mends and copies (`notes/coding-conventions.md`).
- The design documents are reviewed as the code is (31 December; reply 36-6).

### 9. The setting written nearest to what it governs wins

> "Those settings probably should do something and are waiting to be implemented. I think they are also local overrides to global settings." (31 December; reply 40-112)
>
> Q1, "When the same setting is given in two places, should the one written nearest to what it governs always win?": "Yes" (31 December).

**What it asks of a session:** when one setting is given in two places, follow the one written nearest to what it governs. An option given on the command line wins over every file, a setting on a tag over its document's, a website page's over its main file's, and anything written over Enscribe's default. A document's settings belong to the whole document: a chapter has none of its own.

**Beside the rule of one** ("Where only one is allowed, the first one stands", below). This principle is about one setting written in two places, the document and a tag, or a website and one of its pages: the nearer one wins. That rule is about two of one thing in one place, a setting written twice in one tag or two `<meta>` blocks: the first stands. Ariel drew the line himself: "It is different from the case where a later setting, such as a local one, overrides a global setting. But I think different in an intuitive way." (31 December, 16:26; reply 36-12).

**The rulings it gathers:**
- A document's settings belong to the whole document. A chapter's own settings are "not now": a `<config>` in a part's own file is printed as typed, with a run warning ("The alternative is that &lt;config ......... &gt; is printed."; 31 December, evening; reply 36-12; `master-document.md`, §`<config>`).
- An element's own numbering wins over its document's: "Locally always wins" (`interpreter.md`).
- A note's own place wins over its document's: `<note position=foot>` stays at the foot in a document with `note-position=margin` (`note.md`).
- Each page of a website is its own document, and the website's main file reaches its pages (the project manager's rule from Ariel's rulings, reply 39-114). A setting of the main file holds on every page that does not set it, and a page's own wins (`master-document.md`, "A website's settings reach its pages").
- Four settings hold for the whole website only: `sidebar`, `repo`, `editable` and `theme-variant`, the light or dark mode. A page that sets one is told, with a run warning, and its value is not used (`config:website-setting`).
- A minipage takes its document's settings, and may have settings of its own, written on its tag: "B2: Yes is fine." (1 January, 01:08; reply 36-17) and "B2: Let's give a minipage the option to have it's own settings. By default it carries the page's. I mean, why not? As long as it doesn't cause any problems." (1 January, 01:15; reply 36-18). A `<config>` inside the box is shown as typed (the rule of one, below).
- The command line is the nearest place: an option given for one build wins over every file, for that build ("S2: Yes", 31 December, 13:27; reply 39-112). A setting is written there as `--name=value`, with the same name, values and meaning as in `<config>`: "It should probably use the long form, like --toc=true. Let's think through what is maximally consistent." and, to that rule, "Yes to the command line options." (31 December, 13:27 and 13:32; reply 39-112).
- A book built as one page shows its lists by its settings, as a book built as pages does, with no option of the command: "C1: Agree yes." (1 January, 01:08; reply 36-17).
- A book opens showing one chapter at a time, and the long scroll is a setting: "The default view of a book should be one chapter at a time like bookdown, quarto, epub. I think if someone wants a long scroll instead of arrows, then that can be a setting." (1 January, 01:21; reply 36-20).
- A setting of the whole document is written in one place: "S7: I think those should be document-wide settings. So probably in meta or config. But one place." (31 December, 13:27; reply 39-112). So `note-position` and `numbering-style` come off `<article>` and `<book>`; on a part they stay, as its own setting (the project manager's reading, reply 39-112).
- On import, an entry's setting wins over the document's (`interchange.md`).

**Not yet:**
- `note-position` and `numbering-style` are still taken on `<article>` and `<book>`. There, and on a part, they do nothing (#1121).
- Nothing of the document's settings reaches into a minipage: a heading in one has no number in a document with `+number-sections` (#585). A minipage's tag takes no setting but `title`, `caption`, `numbered` and `border`; another is warned about and not used.
- The command line takes no setting as `--name=value`: `--number-sections=true` is an unknown option, and the build stops. The command's own options win for the theme and not for the contents list (`interpreter.md`; `toc-and-numbering.md`).
- A book built as one page shows none of its lists, the chapter rail, the links between chapters and "on this page", unless the command is given `--toc` (`book-navigation.md`).
- A book built as one page shows the whole book, one chapter after another. It shows one chapter at a time only with `--toc --chapter-nav`, and no setting asks for it.

### 10. One spelling for each thing

> "Agree that enscribe should have single spellings. Where there are multiple, I'd like to decide." (31 December; reply 36-9)
>
> On a short name and the archival name it stands for, such as `<chapter>` and `<book-part type=chapter>`, `<math>` and `<display-math>`, `<quote>` and `<blockquote>`, `<csv>` and `<table csv>`: "I think those are all good to have. Explicit and shorthand. I don't count those as actual extra spellings." (31 December; reply 36-9)

**What it asks of a session:** give each thing an author writes one spelling, add no second one, and where you find two, ask Ariel which one stays. A short name and the archival name it stands for are not two spellings.

**The list of spellings.** "We need to keep a list of alternate spellings so they can be reviewed at any point, rather than only when they cause a problem." (31 December, 16:26; reply 36-12). Every thing written more than one way has a row in `packages/ehtml/spellings.yaml`, with its ruling or the question it waits on. A check (`packages/enscribe/test/spellings.test.js`) holds the list to the second spellings that the vocabulary and the gate hold as data: a short name, a sign, a word's named spelling. A second spelling added there without a row fails the check. A second spelling written in code, not in data, is a row kept by hand, and the check cannot find a new one (`packages/ehtml/SPEC.md`).

**The design's words.** The design documents give each thing one name, with one meaning (31 December, reply 36-10; 1 January, replies 36-32 and 36-33):
- **label**: what a numbered thing prints, "Figure 1.";
- **id**: what a reference points to, `#fig:cup`;
- **caption**: an exhibit's content under or over it;
- **the link's words**: what a link shows;
- **box**: an `<aside>`, which can carry a title, a caption and a label, none of them unless its author writes it;
- **minipage**: a `<minipage>`, a document inside the page, whose body is embedded;
- **exhibit**: a tag that carries a title and a caption, and so a label too ("The three questions about a tag");
- **switch**: a setting that is on or off, `+toc`;
- **page warning**: a warning the page shows where the mistake stands;
- **run warning**: a warning the command line or the browser's console prints;
- **option**: what a command takes, `--toc`;
- **text**: a body of ordinary Enscribe writing, part of the page; also what an author writes inside a tag;
- **embedded**: a body in a named format, handed whole to the reader of that format;
- **content**: what a reader reads, a caption, a title, a name;
- **setting**: what says how a tag behaves, written `name=value`: a file, a size, a choice from a fixed list, a switch.

**A change of spelling.** A retired spelling keeps working for one release, with a run warning that names the spelling to write, and the release after no longer reads it. Asked "should the old one keep working for one more release, with a warning that names the new one?", Ariel answered "X1: Agree" (1 January, 01:21; reply 36-20). He had written at 01:08: "We could have a rule that changes lead to warnings for the next N releases."

"Accept standard spellings" (principle 5) does not keep a second spelling of a thing: where accepting one would give a thing two, Ariel decides, as for any other.

**The rulings it gathers** (31 December, 12:59 to 13:21; reply 36-9):
- A figure is written `<figure>`: "`<fig>` is shorter to write. `<figure>` is more explicit. I think ultimately tab complete will make it not matter. So `<figure>`" (`ehtml-spelling.md`).
- A note's place is `position`, not `placement`, and a note in the margin is `margin`, not `side` (`interpreter.md` §3.6).
- What a list of references holds is `references-from`, not `type=full` (`interpreter.md` §3.12).
- A date written as year, month and day is `ymd`, not `iso`: "ymd. It's explicit." (`date.md`, `publication-date.md`).
- A switch keeps both spellings, `+toc` and `toc=true`: "keep both" (`shorthand-syntax.md`, "Boolean argument naming").
- A positional word keeps both spellings, `<table csv>` and `<table format=csv>`: "Keep both. Same as booleans" (`shorthand-syntax.md`, "A positional word's named spelling").
- What a cross-reference points to is written with `@` only, not `target=`: "@ form only" (`interpreter.md`, "Target id extraction").
- A caption keeps two spellings, the words after the bar and a `<caption>` tag: "Both." The third, the `caption=` setting, goes: "I think it's ok to have two ways to create a caption. At least for now." (31 December, evening; reply 36-12; `frameable.md`).
- The archival name of a figure stays `<emd-fig>` for now: "We can leave it for now. But we need to keep a list of alternate spellings so they can be reviewed at any point, rather than only when they cause a problem." (31 December, 16:26; reply 36-12). The list is "The list of spellings", above.
- An ORCID keeps both spellings, its number and its web address: "Both." (`orcid.md`).
- A document's title: "Title goes in `<meta>` and should be able to have whatever characters you want in it, math, etc." (`title.md`; `interpreter.md`, "Title promotion"). On the evening of 31 December a `<meta>` block became required for a title, and the kind of a document became the first word of `<meta>`, `<meta book>`, with `<meta type=book>` meaning the same; `<article | …>` goes (reply 36-13; `title.md`, "Semantic intent").
- The `title="…"` setting on `<meta>` goes, and a title is always written as a `<title>` tag. To "Should the `title="…"` setting on `<meta>` be dropped, so that a title is always written as a `<title>` tag?", Ariel answered "Yes" (31 December, 13:34; reply 36-10).
- A divider stays as it is: `<hr>` and its five words, `decorative` included. It is not a second spelling to take out. A semantic divider or break is planned for the vocabulary instead: "A proper semantic divider or break should become part of the vocabulary with necessary options." (31 December, 13:40; reply 36-10; #1139).
- The word `fig` stays in ids and settings (`#fig:cup`, `+number-figures`): "X2: Agree yes." (1 January, 01:08; reply 36-17).
- A document's author, date, DOI, licence, language, version and keywords are written as tags inside `<meta>`, `<author | Ida Lark>`, and the same fields written as settings on the `<meta>` tag go, as `title=` did. Asked whether the one-line form `<meta author="Ida Lark" doi="…">` should go: "… So the feeling that the first is somehow easier to type is an illusion. So yes." (1 January, 01:15; reply 36-18).
- A document's date is `<date>`, not `<publication-date>`: "X4: … <date> is enough. A publication date is truly something determined by when a document is actually published, not when an author wrote it." (1 January, 01:08; reply 36-17).
- A citation's key is written with its `@`, `<cite @lark2020>`: "X5: Yes. Requires @." (1 January, 01:08; reply 36-17).
- A citation's page is written in its words, `<cite @lark2020, p. 42>`, not as `page=42`: "X7: Yes to the first only." (1 January, 01:08; reply 36-17).
- Enscribe's own code language is `enscribe`, not `emd`: "X8: Agree." (1 January, 01:08; reply 36-17).
- `<code>` is display code, the tag that three backticks stand for, and `<inline-code>` is code in a line, the tag that one backtick stands for, as `<math>` and `<inline-math>` are: "`` <code> == ``` / <inline-code> == ` ``" (1 January, 01:24; reply 36-21).

**Not yet:**
- The vocabulary's name for a figure is `fig`, and `<figure>` is an alias that the gate writes as `fig` (`fig.md`). The specs and the docs write `<fig>`.
- `placement` and `side` are accepted, and the gate writes them as `position` and `margin`. Where a note gives both `placement` and `position`, `placement` is followed (`interpreter.md` §3.6; `note.md`).
- `type=full` is accepted, and the gate writes it as `references-from=library` (`interpreter.md` §3.12; `bibliography.md`).
- `iso` is the date's word, and `ymd` is an alias of it (`date.md`, `publication-date.md`).
- `target=` is accepted on a cross-reference, and the gate writes it as `@` (`interpreter.md`; `xref.md`).
- A title is also taken from two places outside `<meta>`, both ruled out on the evening of 31 December (`title.md`, "Semantic intent"): after the bar of `<article | …>`, which goes (`interpreter.md`, "Title-after-pipe"; its tab shows the file's name, #1136), and from a `<title>` at a file's top level, which is to be printed as typed, with a warning. `<meta book>` does not yet set the kind.
- `<meta title="…">` is accepted, and gives the page its title (`tag-forms-reference.md`, the row of `<meta>`). So are the fields written as settings on `<meta>`: `<meta author="Ida Lark" doi="…">` shows the author and the DOI (`core/structured-elements.js`).
- `<publication-date>` is accepted beside `<date>` (`publication-date.md`).
- `<cite lark2020>`, with no `@`, is read as the same citation as `<cite @lark2020>` (`interpreter/lib/cite-items.js`).
- `<cite @lark2020 page=42>` is read, and gives the same page as `<cite @lark2020, p. 42>`.
- Code in the language `emd` is read as `enscribe` (`core/dsl-registry.js`).
- `<code>` is code in a line, as `<inline-code>` is, even written on lines of its own; display code is `<code-block>` (`code.md`, `code-block.md`).
- No retired spelling warns yet: `<note placement=foot>` and `<bibliography type=full />` are read, and the run says nothing of the spelling to write.
- The `caption=` setting is still accepted (`frameable.md`).

## How the older principles sit with Ariel's

- **The always-renders principle**, and its doctrine of how a mistake reaches the author, is how principle 2 is kept. Two of its rules were corrected on 31 December to follow Ariel's answers: "Where only one is allowed, the first one stands" (the evening's rule, which replaced the morning's Q6) and "A placement element that produces nothing" (Q5).
- **The delegation principle** is principles 5 and 6 seen from the code: Enscribe hands a form to the program that already reads it, and goes as far as that program goes.
- **The spec-first principle** goes with principle 8: the design is written before the code, one design for each cause.
- **The maximum-correct-output principle** is principle 1 seen from the page: every correct part of what the author wrote reaches the page.
- **The parser-knows-nothing-about-meaning principle** goes with principles 4 and 7: the parser reads a file once into a tree of tags, and knows no tag's meaning. Its last paragraph names the few tags the parser knows by name. The ruling on which tags pair and nest (principle 3) changes that list, and its home is `shorthand-syntax.md`.

## The always-renders principle

The product-shape decision behind this principle — *why* Enscribe never blocks the build — is recorded in `notes/decisions.md` ("Always renders — never block the build on an error"); this section holds the mechanics.

**The parser always produces a tree. The document always renders to something. Nothing an author writes silently vanishes — every authored construct either renders as itself, resolves to a sensible placement (loose or out-of-order structure is interpreted the way a reasonable reader would read it), or leaves a page warning where it stood; content is never dropped without a trace. Every error in the content is reported visibly at the location in the rendered output where it occurred. The author never sees a "compilation failed, no output" state with raw error messages, and the author never has to hunt for where an error happened.**

This is the hard requirement, and it is one requirement with two inseparable halves: **everything the author wrote reaches the output** — as itself, a sensible placement, or a page warning, never a silent drop — *and* **the rendered output is where the author finds out about errors**. The two are distinct: a construct can be *preserved* (its content survives) yet its *failure* still be reported (a page warning names what could not resolve), and a failure that renders a page warning must still not swallow the content around it. Neither half implies the other; the guarantee owes both. A bad setting is the one exception to the second half (see "Always both channels", below). Errors are represented as `enscribeTagError` or `enscribeParseError` nodes inline in the AST. These nodes render visibly — as page warnings at their source location, in the same house style the interpreter uses for the other "the author wrote a reference the system couldn't resolve" cases (`??xref: id??` for an unresolved cross-reference, `??cite: key??` for an unresolved citation, an inline page warning for a malformed table body). Surrounding content continues to render normally; the page warning localizes the problem to where it occurred.

The principle holds throughout the pipeline: parse errors, grammar errors, and semantic errors all produce AST nodes, never exceptions that halt output, and every such node has a visible rendering in the document at its location.

### Localized recovery is part of the guarantee

Localized error recovery — each error contained to its immediate construct, with content after the error rendering normally — is the machinery by which the guarantee's "at the location where it occurred" half is honored. It is not an optional refinement. If a single early error consumes the rest of the document, the document does not render *at the location of the error*; an entire downstream region renders as "consumed by the error" rather than as the content the author wrote. The author may still see *some* output, but they cannot tell from the output where the actual problem is, and the rest of the document is silently suppressed. That violates the second half of the guarantee even though it preserves the first half in a degenerate sense.

Where localized recovery is genuinely hard to implement, the resulting shortfall is a **known gap** against the guarantee — not a permitted exception — tracked as a backlog item, with the long-run direction to close it even when the route is unclear. (The instance once cited here — a tag opened before a blank line consuming to EOF — was *resolved* rather than left open: the EOF-only termination design makes it an acknowledged bounded tradeoff, not a gap. See *Current known gaps against the guarantee* below.)

### Current known gaps against the guarantee

**Open gaps.** Each is open work:

- **A misspelt document type or book-part type** is warned about, but no page warning shows (#586).
- **A misspelt field in `<meta>` or `<author>`** drops its value with a warning, and no page warning shows (#589).
- **A tag written later on the line of an open formula tag whose words stay on that line** is hidden from the reading at each line's end, so a note opened there cannot hold its paragraph past the blank line that ends the formula (#1049). Such a formula tag holds no lines, so it gets no page warning (#958) and is not read again. (After an open `$$`, or a formula tag that held lines, the document is read again from the top-level block that holds the page warning, and such a note holds its paragraph.)
- **A warning raised inside a `<minipage>`** does not reach the document's warnings (#583). A mistake in the minipage's content keeps its page warning; a bad setting in the minipage reaches the author on neither channel.

**Closed gaps.** The previously-tracked gaps are closed:

- **The parser-error-node renderer** — closed as of `e17a892`. `enscribeParseError` and `enscribeTagError` nodes now render as visible `<parse-error>??parse: …??</parse-error>` and `<tag-error>??tag: …??</tag-error>` page warnings via the compile-step handlers in `packages/enscribe/src/interpreter/handlers/parser-errors.js`.

- **Blank-line / EOF consumption** — resolved per the Option A design (decided 2026-05-26). A blank line inside an open tag is a paragraph break, not a terminator; multi-paragraph tag content is allowed; a tag terminates only on its explicit closing `>` or at EOF; an unclosed tag is detected at EOF and produces a visible `enscribeTagError` at its opening position. The previous "the tag consumes across the blank line" framing was based on the opposite design (blank-line-terminates) being assumed correct — the Option A ruling resolved the open question and confirmed the existing tokenizer behavior is the right behavior. Integration fixtures `document-23-multi-paragraph-tag-content.emd` and `document-24-unclosed-tag-at-eof.emd` pin both halves against regression. The design itself is recorded in `DESIGN.md`.

**The EOF-only design no longer costs the rest of the document.** An unclosed tag, long form or short form, at block position or inside a paragraph, still takes everything after its opener as its content at the finder; the always-render recovery (`plugins/recover-unclosed-tags.js`) gives it a page warning at its opener and reads what it took again as document flow, so the rest of the document renders in place (#562). A structural-boundary terminator earlier than EOF was considered and rejected: it would require detecting blank-line-followed-by-a-tag-opener, reintroducing exactly the blank-line-as-signal heuristic Option A was chosen to avoid. One cost remains, by the same rule: a `>` left out of a tag is not seen as missing when another `>` comes later; the tag ends there, and what lies between renders as its content. A tag that holds words within one paragraph and so comes to hold paragraphs gets a page warning at its start, naming the likely missing `>` (#571; `shape-tokens.md`, "What a tag may hold is checked").

With those two closed, the always-renders guarantee holds in the current implementation except for the open gaps above.

### The always-renders doctrine — how a mistake reaches the author (#413/#465)

The guarantee above says *what* must hold; this is the operational **doctrine** for *how* every mistake
is surfaced, so the treatment is uniform wherever a construct can fail (Ariel, 2026-07-17):

> The document never fails. Nothing fails silently. Mistakes render as transparently and intuitively as
> possible — the author gets a document, and by reading it can see the errors and usually infer what
> they did wrong.

The rules that follow from it:

- **Always both channels.** A mistake in the content is surfaced in **two** places at once: a **page warning**
  (shown where the construct stood) *and* a more descriptive **run warning** —
  printed to the CLI (`stderr` + the end-of-run summary) or, for a live/browser render, the console.
  The run warning's carrier is the vfile message seam (`file.message(reason, node, ruleId)`); the CLI seam
  (`packages/cli/src/diagnostics.js`) also recapitulates it into every emitted page. A control that
  ships one channel without the other is a defect (the #443/#465 failure). A command reports a
  document's message stream (`file.messages`) once it has made the document's pages. No message is put
  on the stream after that. So every message on the stream reaches every channel (#465, #1002).

- **A bad setting is warned about only.** A setting is a `<config>` key, or an attribute of a
  tag, such as a figure's `width`, or one that picks one of several forms for an element that is
  otherwise correct: a reference's `format`, a citation's `style`, a note's `position`. A setting the
  tag does not know, on any tag as on `<config>` (`<fig src=cup.png widht=50%>`), a value the
  setting does not accept, or a form it cannot give for that element (a number asked of a target that
  has none) gets one run warning. The warning for a setting the tag does not know has the same words on
  every tag, and it names the settings the tag takes. The unknown key of a `<config>` or a `<meta>` is
  dropped, and another tag's is left unread. A bad value gets the default. No page warning shows
  (#401, #561; `interpreter.md`, "A setting a tag does not know"). *Not yet:* a word that a tag's setting does not
  list (`<fig align=middle>`, or `numbered=no` for a switch) is said by no check, and `numbered=no` numbers the figure
  (comment 2 of #958). The words each setting takes are listed in its vocabulary entry (`values`) and, for some of them,
  again in the code (`NOTE_PLACES`, `CITE_FORMS`, the hosts' accept-sets), so one check needs one list first (reply
  36-24, group B). A few `<config>` keys decide
  how the source is read rather than how it looks (`strict-mode`, which chooses the registers read,
  is one): a bad value there also gets only the warning, and the page shows the source as the default
  reads it. A value that was warned about is no setting at all (#529), so every reader applies its
  default, as the warning says. A document's type and a book part's type are not settings: they say what the
  document is, so a mistyped one is a mistake in the content and owes both channels (#586).

- **Text a tag does not read is shown as typed.** A tag whose text is read as something else, and that is given
  text it cannot read, keeps none of it from the page: it is shown as typed where the tag stands, and the run says so
  in one sentence, the same for every such tag (`core/words-not-read.js`): "text — not read inside `<include>`; shown
  as typed. An `<include>` takes no text: it brings its file in where it stands." The text after an `<include>`'s bar
  (#695) and the text of a table with no format word and no rows (#892) are two such. The project manager's answer for
  group F of #958, in the plan Ariel was told of (reply 36-24): "One answer for all: the words are shown as typed, with
  the one sentence that they are not read there." The sentence says "text", what an author writes inside a tag, as
  Ariel's words of 1 January have it (reply 36-35). Text typed inside a `<config>` or a `<data>` is another (#1135):
  such a tag is not shown, and takes from its text only the tags its entry names, so the reader keeps the rest as
  typed, where it has the file's text, and the page shows it where the tag stands; `lift` and `lower` write the file as
  it was (reply 36-30; `shorthand-syntax.md`, "What each place reads").

- **Something a tag may not hold → a page warning, and nothing refused.** A tag given content its declaration
  does not allow keeps it: the content still renders, with one page warning where the first such thing
  begins and one run warning at the tag (`content-model:not-allowed`). The one thing not built as written
  is a heading where no section may stand: its words show as an ordinary line, with no number and no
  contents entry (`shape-tokens.md`, "What a tag may hold is checked"; #571, #590).

- **Where only one is allowed, the first one stands.** This is the global rule of 31 December, evening,
  and it replaces that morning's rule, "The same thing defined twice → the later one wins" (Q6), which
  comments in the code still cite. Ariel, 16:26:

  > I'm starting to wonder if we just need a global rule. As elements go into the stack--ids, `<meta>`
  > blocks, `<config>` blocks, libraries, etc.--we could have a rule for ones that there should only be
  > one of. And when a 2nd one is found, any subsequent ones are just plain text. This is the same rule
  > for nested tags that can't next. The rule is--if this tag is nonsensical here, then we just read it
  > as plain text. Basically, wrap it in `<pre>` or escape `&lt;...%gt;`. That could go for repeated
  > settings as well. / It is different from the case where a later setting, such as a local one,
  > overrides a global setting. But I think different in an intuitive way.

  To the wording "Where only one is allowed, the first one stands. A later one is not used, and the
  author is told", he answered at 16:35: "Yes. That's the new rule. I think it's good. Tags are printed
  in plain text possibly with a warning. Repeated settings draw a warning." (reply 36-12).

  - "First" is first in reading order.
  - A tag of which only one is allowed, found again, is printed as plain text, as typed, possibly with
    a warning. Ariel answered "YEs" to the list of these tags (31 December, 21:15; reply 36-15):
    - `<meta>`, `<config>` and `<abstract>`, once at the top level of a file: anywhere between its
      parts, not only at its start (the project manager's reading, reply 36-16);
    - `<title>` and `<subtitle>`, once in their `<meta>`;
    - `<caption>`, once in its exhibit;
    - `<summary>`, once in its `<details>`;
    - `<name>`, once in its statement.
  - A tag that means nothing where it stands is printed as plain text the same way: a tag that may not
    hold its own kind, inside one (principle 3), and a `<chapter>` outside a book.
  - A `<config>` stands at a file's top level, between its parts. One written inside `<meta>` is not
    read: it is shown as typed, with a run warning (the project manager's call of 31 December, so that
    two branches agree, which Ariel can overrule; reply 36-14; `master-document.md`, §`<config>`). So
    is one written in an aside or a quotation, and one written in a minipage: "B1: Agree no."
    (1 January, 01:08; reply 36-17). A minipage's own settings are written on its tag (principle 9).
  - The `<config>` of a file brought in with `<include>` is not used: "I1. Agree no. An include should
    not override a master document." (1 January, 01:08; reply 36-17).
  - A file brought in need not say what it is: "X9: The file doesn't need to say what kind of part it
    is. It just needs to be valid .emd. Maybe a book wants to use the include. Maybe an article wants
    to. It's just source code to place as if written." (1 January, 01:08; reply 36-17).
  - A setting repeated in one tag draws a warning, and the first one stands. A second `<config>` is
    shown as typed (the list above), so none of its settings is read.
  - An id given to a second element: the second element is shown without the id, and the author is
    told.
  - A key repeated inside a library: the first entry stands, and the author is told.
  - This is not principle 9. There, one setting is written in two places, and the nearer one wins.
    Here, two of one thing stand in one place, and the first stands.

  The three cases that kept the first before this rule follow it already: a `<fig>` with both `src=`
  and words of its own keeps `src`; the first page marked `+homepage` is the home page (`website.md`);
  a table's first caption is kept (`table.md`). So do a citation key, a library file and a library's
  label given again, and an asset id and an element's id given twice (`interpreter.md` §3.5 and §3.7).
  So does every tag of the list above: a second one in its place is shown as typed, with a run warning
  (`allowed-once`; `shape-tokens.md`, "How many a place holds"; `shorthand-syntax.md`, "A tag allowed
  once"). So does a setting written twice in one tag: the first stands, with a run warning
  (`written-twice`; `shorthand-syntax.md`). So, since `box-settings` and `include-config-not-read`, does a
  `<config>` in a minipage or in a file brought in with `<include>`: it is shown as typed, and none of its settings is
  used. So does what stands beside a `<table md>`'s rows, a second `<caption>` among it: it is shown as typed after the
  table (reply 36-30). *Not yet*, the code still does the old way:
  - A part kept in its own file may say what it is, `<meta type=book-part book-part-type=appendix>`
    (`book-part.md`, `meta.md`). Brought in with `<chapter src>`, it is a chapter all the same, and
    the run says nothing of its `appendix`.

- **Missing information → a page warning.** A reference to something that isn't there (a missing format on a
  dataset→table, an unresolved `@id` / `<xref>` / `<cite>`, an unsupported format word) leaves a visible
  page warning naming the miss + the run warning — never a silent fallthrough or a misleading auto-detect.

- **A placement element that produces nothing → a visible placeholder.** A deferred master-scope
  `<toc>`, an authored `<bibliography>` that resolved no citations, or an authored `<endnotes>` in a
  document with no notes, leaves a small visible placeholder where it stood (+ the warning), rather
  than vanishing (Ariel, 31 December, Q5: "Yes, and yes to placeholdr"; reply 36-8). An empty list's
  placeholder is plain words, and both lists ask one place for them (`interpreter/lib/empty-list.js`:
  "No citations resolved.", "No notes."): nothing is wrong, so the page does not look as if something
  were (reply 40-114, B). A placement that is not built, the deferred `<toc>`, keeps the error family's
  page-warning **voice**, and its word "deferred" says it is not a mistake. (Gated on the element
  being *authored*: a document that wrote nothing still renders nothing.)

- **Structure never fails the build.** A declared `<chapter/section/… src>` whose file is missing does
  **not** abort the build. The chapter **keeps its number** (the assembler preserves the numbered
  structure marker), renders a **placeholder with a page warning** in its place, and the CLI **names the missing
  path**. This holds on every build surface (static separate-pages, single-page, and the `--live`
  folder copy, #413 C2). The recommended pairing is that the reader still gets a navigable, numbered
  book with a hole with a clear page warning, not a "compilation failed" with no output. A book with no part
  of any kind yet (no chapter, preface, appendix or other part) is built too, on every surface, the
  live book and a website's page included: it is its cover alone (as separate pages, `index.html`),
  and the run warns once, at the book's `<meta>`, that it has no chapters (#931). Where its words cite a
  work, its list of references is a page of its own after the cover, as in any book cut into pages
  (`book-navigation.md`, "Pagination"; #764), and the warning says so: "its pages are its cover and its
  list of references". The cover is shown
  even when the book's `cover` setting is off, since there is no page to open on. The cover says that
  the book has no chapters yet, where it would ask the reader to choose one, and draws no empty list
  of chapters or contents.

- **No CLI path leaks a stack.** At the CLI boundary a filesystem failure surfaces as one clean,
  named line, never a raw Node stack: every write, and every folder the command makes, routes through
  the shared guarded writer (`packages/cli/src/lib/safe-write.js`), the temporary folder of a call to
  Pandoc included. Every throw in `cli.js`, `build-live.js` and `static-website.js` is a `CliError`.
  The command reads the document it is given through one reader, which says a name that is not there.
  An error that stops a command is said as the next rule says (#579, #918). When whoever reads the
  command's output stops reading, as `enscribe render paper.emd | head -1` does, the command says
  nothing of it: what it writes after that is dropped, what was read is what was asked for, and the
  exit code is the one its work gave. Any other failure to write the output is one line, and exit 1. A standing guard (`packages/cli/test/no-stack.test.js`) keeps this true.

- **A refusal is one line; a fault says it is one.** An error that stops a command is one of two
  kinds (#918).
  - A **refusal** says what Enscribe will not do, so that the author can act: a file given to
    `import-jats` that is not XML, an option given with no value. A refusal is a `Refusal`
    (`packages/enscribe/src/core/refusal.js`). The command's own `CliError`, the export's
    `ExportRefusal` and the three Pandoc errors are refusals too. The command prints a refusal as one
    line, `enscribe: <its message>`, and exits 1.
  - Any other error is a **fault** inside Enscribe, and the author did nothing wrong. The command
    prints its message, or its kind (`TypeError`) when it has no message. Then it prints a second line:
    `enscribe: this is a fault inside Enscribe, not in your document. Please report it at
    https://github.com/enscribejs/enscribe/issues with the command you ran; ENSCRIBE_STACK=1 shows
    where it happened.` The address is the `bugs` field of the command's `package.json`. The command
    exits 1.
  - The environment variable `ENSCRIBE_STACK` is one switch. Set to `1`, it makes the command print the
    error's stack after its lines, for a refusal as for a fault. Any other value, or none, leaves it
    off.
  - A throw is a `Refusal` only where a document or a command can reach it. A check that only a fault
    in Enscribe can fail stays a plain `Error`, so that the command calls it a fault if it is ever
    thrown. Code that catches an error to add words to it keeps its kind: a refusal stays a refusal,
    and any other error passes on as it is.
  - A live page in the browser says a failure its own way for now (#928).

- **A refusal, or a message at a line.** A mistake in a document is a message at a line. The run
  says it at the file and line of the mistake, the page shows a page warning where it stood ("Always both
  channels", above), and the command goes on, makes its output and exits 0. An `<xref>` to an id that
  no element has is one such mistake. A message at a line never stops the run. A refusal is for a
  command that cannot go on at all. `enscribe import-jats shelf.xml`, where
  `shelf.xml` holds a book in BITS, which the importer does not read yet, is one. A mistake that still
  leaves a page to make is a message at a line, never a refusal.

- **A file that cannot be read is said in plain words.** Every reader of a file that a document
  names gives the reason without Node's error code and without the path Node tried (#713, #574).
  One function makes the reason, `readFailureReason` in `packages/enscribe/src/core/read-failure.js`;
  the one reader of named files (`lib/named-files.js`), the assembler, the website's published
  sources, the fetch of a file named by its web address, and the command's own reads and copies all
  use it. The message names the file as the author wrote it. A library's and a table's message stands
  at the line of the tag that names the file, in a document the run reads from its text.

- **A file that is not there is `file not found`, wherever it is said** (#919). A file is not there
  when the disk has none at its path, or a fetch is answered "not found" (HTTP 404). The reason is
  then `file not found`, from the disk as from the web: not `ENOENT: no such file or directory, open
  '/home/…/refs.bib'`, and not `HTTP 404 Not Found`. Any other reason is said in its own words, such
  as `permission denied`. Each message keeps its own sentence around the reason: `could not load
  library source "teas.bib": file not found`, `Table: could not load cups.csv: file not found.`,
  `could not load <chapter src=leaves.emd>: file not found`, `tea.emd names pot.png: file not found;
  the page shows it missing`. The import, the export and the Quarto reader say it in the same words,
  and so does a website's page that is not there, on the built site and on the live one
  (`could not load "absent.emd": file not found`). A folder that is not there is `folder not found`
  in the same way: `cannot write drafts/paper.html: folder not found`, for every file the command
  writes, an export's included (#930). A reason never repeats the name its sentence already holds.
- **Where "not found" keeps its own sentence.** A few messages said "not found" before #919, and keep
  their sentences: the command's own input (`input file not found: paper.emd`), a website's picture or
  icon that is not under its folder (`… not found under …`), and LaTeX's line for a file the document
  reads in. A file of Enscribe's own that is not there (the engine's bundle before it is built, a
  diagram's library on the web) is said in that message's own words: it is no file of the author's.

**Where the shared machinery lives** (so a new failure joins the family instead of inventing its own):

- **The error/placeholder CSS family.** Inline page warnings (`parse-error`, `tag-error`, `xref-error`,
  `cite-error`, `import-error`) and one **name-agnostic block selector**
  `[role="alert"][class*="enscribe-"][class*="-error"]` (`default.css`) style the whole family. A new
  block page warning inherits the look *for free* by rendering `<div class="enscribe-<x>-error" role="alert">⚠
  ??…??</div>` — **do not add a new named CSS rule** (it would re-baseline every inlined-CSS golden).
- **The marker taxonomy.** Internal marker tagnames dispatched by the interpreter's `INTERNAL_REGISTRY`
  (`interpret-plugin.js`): `__asset-error` / `__library-error` (resolution failures), `__include-error`
  (a failed `<include>` splice, or one not at the top of its file, which is not followed), `__master-src-error` (a missing structural child, #413 S1),
  `__placement-placeholder` (a produces-nothing placement, #413 S3), and the parser's
  `<parse-error>` / `<tag-error>`. The assembler mints its markers straight into the pre-pipeline tree;
  resolution plugins mint via `makeErrorNode` + `injectBodyErrors` (`lib/error-injection.js`).
- **The diagnostics seam** (`packages/cli/src/diagnostics.js`) and the vfile message stream carry the
  second channel; `notes/specs/settings.md` governs the display-settings controls that must obey the
  "no control ships ahead of its read path" corollary.

## The delegation principle

Enscribe does not re-implement what existing parsers already do well. Wherever an existing parser can handle work enscribe would otherwise need to do, enscribe delegates. Bare `$x$` is parsed by `remark-math`. Bare `` `code` `` is parsed by remark's code-span tokenizer. Bare `# Heading` is parsed by remark's heading tokenizer. Enscribe only does novel work — the tagged shorthand and the eHTML vocabulary.

See `notes/specs/idioms.md` for the full statement of this principle including its two-layer form.

**A command prints only Enscribe's lines.** When a package Enscribe uses makes Node print a warning, the fix is where
that package is asked for, never a switch that silences Node (#738; Ariel, 15 December). Node's two lines about
`punycode` came from the old fetching program of citation-js 0.7's core; citation-js 0.9's core has none, and the
Node floor (`engines.node` in the root `package.json`) is the Node it and jsdom 28 need. citation-js is loaded as its
core and the plugins Enscribe reads and writes with (`interpreter.md` §3.5): its readers of DOIs and Wikidata ids,
which fetch from the web, are not, so that nothing is fetched while a page is made (reply 36 to session 39).

## The spec-first principle

When implementation reveals a question that the existing specs don't answer, the spec is updated before coding. Ambiguity buried in code is expensive. Ambiguity surfaced in specs is cheap.

Corollary: if a prompt asks for X but X raises a design question, the question is surfaced rather than resolved by guessing. Guesses in the parser are load-bearing and propagate.

## The maximum-correct-output principle

Where a document contains both correct and erroneous constructs, the parser produces the maximum possible correct output. Errors are represented inline; they do not suppress surrounding correct content.

This principle is the counterpart of the always-renders guarantee viewed from the output side: always-renders says the document and its errors must both reach the reader, at their actual locations; maximum-correct-output says the correct parts of the document must reach the reader in full, never traded away to simplify error handling. Both halves of always-renders (the rendering half and the localized half) are what make maximum-correct-output achievable in practice — see the *current known gaps* note in the always-renders section for the places where the practice currently falls short of the principle.

## The parser-knows-nothing-about-meaning principle

The shorthand parser produces generic `enscribeTag` nodes. A separate interpretation pass converts those nodes into specific HTML based on tag name and the eHTML vocabulary entry for that tag. Parsing and interpretation are kept separate because:

- New tags can be added without touching the parser.
- Tag semantics can evolve without parser changes.
- Alternative interpretations (a different output dialect, a different downstream target) can reuse the parser unchanged.
- Bugs in interpretation do not cascade into parsing.

This principle is the structural reason new vocabulary entries are added by registering a vocabulary `.md` file under `packages/ehtml/elements/`, not by modifying any parser file. The parser is closed for modification when adding ordinary vocabulary; the interpretation layer is open.

Where reading a document needs a fact about tags, the parser is handed it: the interpreter derives it from the vocabulary and passes it in, and the parser knows no tag by name. Three facts are handed in today: which tags hold flow content (the single-paragraph gate of recursive content, from `content.shape.contains`), which tags sit in a line of text (the whole-line constructs decline them, so a line holding only such a tag is a paragraph, from `source_position`; `shorthand-syntax.md`, §"A tag that sits in a line of text"), and what each place reads (the tags each holder recognizes, from `source_position`, `shows_as`, `contains`, `excludes` and `becomes`: `READER_PLACES`, `interpreter/lib/content-model.js`; `shorthand-syntax.md`, §"What each place reads"). The few names the parser does know are stated in `shorthand-syntax.md`: the void element `hr`, the item marker's `li`, the tags a Markdown quotation and a Markdown list item read as (`blockquote`, `li`), the `^{}`/`_{}` shortcuts' `sup`/`sub`, and the footnote sigil's `note`.
