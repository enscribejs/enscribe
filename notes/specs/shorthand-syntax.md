# Enscribe Shorthand Syntax Specification

This document specifies the enscribe shorthand syntax precisely enough for a parser implementation. It defines what valid source looks like, how the parser tokenizes and structures it, and what the parser does *not* do (which is the interpreter's job).

This is the syntactic ground truth. Other notes in this directory are illustrative — they show *what* tags are useful and *how* they should be interpreted, but this document defines the underlying syntax those tags are written in.

## Scope

This document specifies:

- The lexical structure of the shorthand (what characters mean what).
- How tags, attributes, and content are recognized.
- How sigil tags and DSL tags are closed.
- The shape of the structured nodes the parser produces.

This document does *not* specify:

- What individual tag names mean (that's the interpreter's job).
- How positional arguments map to attributes for specific tags.
- How tags become HTML.
- Render-mode lowering, citation resolution, numbering, cross-references.

These belong to downstream plugins.

## Design principles

**The parser knows nothing about meaning.** It recognizes the syntax of tags and produces uniform structured nodes. Whether `<cite @jones2001>` means "lookup citation" or "format a reference" is the interpreter's call, not the parser's. Adding a new tag never requires modifying the parser.

**Every `<` matches a `>`.** The matching `>` ends the construct. Block-level vs. inline tags differ only in whether their content spans multiple lines — there is one closing rule.

**Attributes and content are separated by `|`.** No `|` means no content. This makes the boundary explicit and removes any need for the parser to guess.

**Sigil tags use mirrored closers.** `<$...$>`, `<#...#>`, `` <`...`> `` etc. The mirroring resolves verbatim-content ambiguity for math, code, and headings. The one exception is the footnote sigil `<^ … >` (#416), which closes with a bare `>` (a footnote body is a single leaf with no closer ambiguity); see §Sigils.

**Named DSL tags use HTML long form.** `<csv>...</csv>`, `<theorem>...</theorem>`, `<matrix>...</matrix>`. This is just standard HTML, and it aligns with LaTeX's environment model.

## Parser architecture

The parser is implemented as a hybrid: a small **micromark extension** locates tag boundaries in the source stream, and a **Peggy grammar** parses the attribute string inside each tag.

The split is chosen for what we call the *freeze property*. micromark's tokenizer is a hand-written state machine — fast, but expensive to extend, and easy to break in subtle ways when modified. Peggy, by contrast, is a declarative PEG grammar where each rule is local and readable, and incremental additions are bounded in scope. By restricting micromark to the narrow job of "find where a tag starts and ends" — and pushing everything *inside* the tag (attribute strings, identifiers, ids, classes, keywords, positionals, switches) into the Peggy grammar — the part of the parser that is hard to change is also the part that should rarely need to change. Future grammar evolution lives in Peggy, where it is visible and bounded.

**The Peggy parser is compiled with packrat memoization** (`cache: true` in
`build/compile-grammar.js`). The content rules `ContentItem` / `ContentChar` parse
a named tag's pipe content character by character, and their nested-tag
alternative overlaps the literal-character fallback (`[^>]` also matches `<`), so a
`<` inside content can begin a nested tag *or* be a literal — an ambiguity the
parser resolves by backtracking. Without memoization that backtracking is
exponential on a dense, multi-line tag carrying several nested inline tags (e.g. a
serialized `<sub | \n<i | i>,<i | j>,<i | k>\n>`), which hung the re-parse of
round-tripped dense documents (#141). Memoizing rule results by (rule, position)
makes parsing linear; it is purely a performance property — the parse result is
identical with or without it.

**The order of the parser's registers.** Enscribe's syntax extension is combined after the Markdown extensions (remark-math, remark-gfm). micromark tries the constructs of an extension combined later first, so wherever Enscribe and a Markdown extension register a construct for the same character, Enscribe's is tried first. That is how the tokenizer claims `<tag …>` constructs before any other parser sees them (`idioms.md`), and how a paragraph's first line is read before GFM's table reads it (§"A tag holds its paragraph open"). The order is stated once, `enscribeParser()` in `packages/enscribe/src/parser/index.js`, and every parser Enscribe assembles uses it.

## Grammar (EBNF)

```ebnf
construct       ::= sigil_tag | footnote_tag | named_tag

sigil_tag       ::= "<" sigil [ws+ attributes] ["|" content] sigil ">"
                    (* A math sign, "$" or "$$", takes no attributes and no "|": its whole
                       body is content, and a bar is a character of the formula. A label, a
                       class, a flag or an environment word is written on the named tag
                       (<display-math #eq:x> … </display-math>). Ruled 2026-12-24 (#482).
                       An inline code sign, "`", takes attributes only right after its
                       back-tick, with no ws: "<`python | f(n) `>". With ws after the back-tick
                       it takes none, and its whole body is content, a bar included. One
                       space at each side of its content is the sign's own. Ruled 2026-12-24. *)
sigil           ::= "#" | "##" | "###" | "$" | "$$" | "`" | "```"
                    (* currently registered levels; extensible, but only these
                       lengths are accepted — the `+` form is not open-ended *)

footnote_tag    ::= "<" "^" content ">"
                    (* #416: the footnote sigil. Unlike sigil_tag it does NOT
                       use a mirrored closer — the whole span after `<^` up to a
                       `>` at nesting depth 0 is content, closed by that bare `>`
                       (the same `>`-close / depth-aware content model named_tag
                       uses). v1 is content-only: no attributes, id, or `|` — an
                       `#id` / `|` inside the body is literal content. It is SUGAR
                       whose canonical expansion is `<note | content>` — a thin
                       parse-time rewrite (`<^` → `<note |`), so it reuses the
                       note machinery entirely and is byte-identical to the
                       longhand by construction. *)

named_tag       ::= short_form | long_form
short_form      ::= "<" tag_name [ws+ attributes] ["|" content] ">"
long_form       ::= multiline_long_form | sameline_long_form
multiline_long_form ::= "<" tag_name [ws+ attributes] ">" line_ending content "</" tag_name ">"
                    (* opener ends at a line boundary; content may span
                       multiple lines; line endings inside content are preserved.
                       Flow (block) position only. *)
sameline_long_form  ::= "<" tag_name [ws+ attributes] ">" line_content "</" tag_name ">"
                    (* opener and matching closer on one line; line_content
                       contains no line ending. Recognized in both flow and
                       text (inline) position. *)

tag_name         ::= [a-zA-Z] [a-zA-Z0-9_-]*
                     (* strict: for the word immediately after `<` and keyword keys *)
identifier       ::= identifier_start identifier_cont*
identifier_start ::= "\\" | "\|" | [^ \t\r\n<>|+\-#.@="'\[\],]
                     (* excludes structural delimiters AND syntactic prefixes
                        (+, -, #, ., @, =); these may appear mid-identifier only.
                        An escaped pipe `\|` is one unit of the word, kept as
                        written: it is never the separator (#482). An escaped
                        backslash `\\` is one unit too, so in `x\\|` the pipe
                        separates *)
identifier_cont  ::= "\\" | "\|" | [^ \t\r\n<>|"'\[\],]
                     (* excludes structural delimiters; `=` is allowed so that
                        URLs with query strings work as bare identifiers. A line
                        ending ends an identifier whichever way its file was
                        saved: `\r` is excluded as `\n` is *)

attributes      ::= attribute (ws+ attribute)*
attribute       ::= positional | bracketed_list | flag | id | class | keyword | atref

positional      ::= identifier
bracketed_list  ::= "[" ws* list_item (ws* "," ws* list_item)* ws* "]"
list_item       ::= quoted_string | item_char (ws* item_char)*
                    (* an unquoted item holds no ws at its edges: `[ a , b ]` is
                       `a` and `b`, and a list laid out over several lines is
                       the same list. Spaces inside an item are kept. A quoted
                       item keeps every character inside its quotes *)
item_char       ::= "\," | [^,\[\] \t\r\n]
                    (* `\,` is a comma that does not separate items *)
flag            ::= ("+" | "-") tag_name
id              ::= "#" identifier
atref           ::= "@" identifier
                    (* F1: @ in attribute position is a reference; grammar strips @,
                       stores the key in node.atRefs. Multiple atref attrs are
                       accumulated: <cite @a @b> → atRefs: ['a', 'b'] *)
class           ::= "." tag_name
keyword         ::= tag_name "=" value
value           ::= quoted_string | unquoted_value
unquoted_value  ::= (identifier_start | "#" | "." | "-" | "+" | "@") identifier_cont*
                    (* #291, #849: a keyword value may begin with "#", ".",
                       "-", "+" or "@" — href=#anchor, href=.foo,
                       href=-notes.pdf, n=+5, data=@x — matching the quoted
                       form. Scoped to value position: id and positional still
                       use identifier and may not start with them *)

quoted_string   ::= '"' ( '\' ( '"' | '\' ) | [^"\n] )* '"'
                  | "'" ( '\' ( "'" | '\' ) | [^'\n] )* "'"
                  (* a backslash escapes the value's own quote mark and a backslash; every other
                     backslash is kept as typed: escape-rules-spec.md, "Escapes in attributes" *)

content         ::= (text | construct)*
                    (* content is parsed normally for non-DSL tags *)
                    (* content is opaque text for sigil tags and DSL tags *)

ws              ::= " " | "\t" | "\r" | "\n"
                    (* a Windows line ending, `\r\n`, is read as a Unix one, `\n`, is *)
```

This grammar is intentionally informal in places — the precise behavior of `identifier`, content scanning, and DSL recognition is described in prose below where the formal grammar would be cumbersome.

## Lexical rules

### Tag names and identifiers

The grammar uses two distinct character-class rules for names:

A *tag name* (`tag_name`) is strict: starts with an ASCII letter, continues with letters, digits, underscores, or hyphens (`[a-zA-Z][a-zA-Z0-9_-]*`). Tag names appear as the word immediately after `<` and as the key in `key=value` attributes. Tag names are case-sensitive at the parser level (the interpreter may normalize).

An *identifier* uses a start-and-continue split: the first character must not be a syntactic prefix (`+`, `-`, `#`, `.`, `@`, `=`) or structural delimiter; subsequent characters may include those prefix characters as literal data, including `=`. This is encoded in two sub-rules (`identifier_start`, `identifier_cont`) that mirror the EBNF directly. Examples: `fig:body-cross-section` (starts with `f`; `:` and `-` are valid `identifier_cont` chars), `my-cool-id`, `v1.2.3`, `https://example.com`, `https://example.com?q=value` (`:`, `/`, `?`, `=` all valid `identifier_cont`). Whitespace and the structural delimiters (`<`, `>`, `|`, `"`, `'`, `[`, `]`, `,`) are never allowed in identifiers.

The asymmetric treatment of `=` is intentional: `=` excluded from `identifier_start` keeps keyword syntax (`key=value`) unambiguous — a `=` can never begin an identifier, so the first `=` after a tag-name token always signals a keyword. `=` allowed in `identifier_cont` lets URLs with query strings (`https://example.com?q=value`) appear as bare positionals or keyword values without quoting. Keyword parsing is unaffected because the attribute rule tries `Keyword` (`tag_name "=" value`) before `Positional`, and `tag_name` uses its own strict character class that stops at `=`.

A cross-reference is `<xref>`; `ehtml-naming.md`, "A cross-reference is `xref`", gives every name it has. The distinction matters for cross-references and ids: `<xref @fig:body-cross-section>` must produce `atRefs: ["fig:body-cross-section"]` with the `:` intact. Using `tag_name` for ref-key values would reject this. The start-and-continue split also makes disambiguation self-contained: `#elephant` is unambiguously an id form, `@fig:priority` is unambiguously an atref form (the `#` and `@` are syntactic prefixes, not identifier characters), while `section-one` is unambiguously a valid positional identifier.

### Sigils

A *sigil* is one or more occurrences of a registered sigil character. The current registered sigils are `#`, `$`, and `` ` `` (mirrored-closer tags, above), plus `^` — the footnote sigil (#416). The set is extensible; new sigils are registered alongside their tag-name expansion.

Sigil tags and named tags are distinguished by their first non-`<` character: if it's a sigil character, it's a sigil tag; otherwise, it's a named tag.

**The `^` footnote sigil (#416).** `<^ content>` is the ergonomic native footnote — the sugar that makes the disable of GFM's `[^1]` (#407) costless. It is a sigil (bannable in strict mode's `canonical` rung, like `<# … #>`; the canonical longhand `<note>` is its always-available fallback, so turning the sigil register off loses nothing), but it is **not** a mirrored-closer sigil: `<^ …>` closes with a bare `>`, not `^>`, because a footnote's content is a single leaf body with no ambiguity about where it ends. Its **canonical expansion is `<note | content>`** — everything after `<^ ` becomes the note's pipe content, so `<^ x>` and `<note | x>` produce byte-identical output (the expansion is a thin parse-time source rewrite, `<^` → `<note |`; it reuses the note machinery entirely, so numbering, placement via `note-position`, cross-references, and JATS `<fn>` export are exactly a note's). The note's rendered position follows the document's `note-position` config just as a longhand `<note>`'s does (bottom-of-document footnote by default; a margin sidenote under `note-position=margin`). **v1 is content-only:** there is no attribute/id/pipe form — an `#id` or `|` inside the body is literal content, not an attribute (`<note>` longhand remains the way to id or otherwise attribute a footnote). The `^{…}` / `_{…}` TeX sup/sub shortcuts are unrelated: they are text-position shortcuts (a `^` **not** after `<`), live in every mode, and never collide with the tag-position `<^`.

### Attribute forms

| Form              | Example                       | Parsed as                                                  |
|-------------------|-------------------------------|------------------------------------------------------------|
| Positional        | `jones2001`                   | Append to `positional` array                               |
| Bracketed list    | `[@smith2017, @jones2023]`    | Append to `positional` array as a single list (@ preserved)|
| Switch (true)  | `+wrap`                    | `booleans.wrap = true`                                     |
| Switch (false) | `-preview`                 | `booleans.preview = false`                                 |
| Id                | `#elephant`                   | `id = "elephant"`                                          |
| AtRef             | `@fig:priority`               | Append `"fig:priority"` to `atRefs` array (@ stripped)     |
| Class             | `.numbered`                   | Append `"numbered"` to `classes` array                     |
| Keyword (unquoted)| `align=right`                 | `kwargs.align = "right"`                                   |
| Keyword (quoted)  | `caption="An elephant"`       | `kwargs.caption = "An elephant"`                           |

Attributes can appear in any order. Multiple positional, multiple switches, multiple classes are all allowed. **A setting written twice in one opener keeps the first** (Ariel, 31 December 2026: "Repeated settings draw a warning."; the first stands): the same keyword twice, the same switch twice, or a switch and a keyword of one name (`+toc toc=false`), and so an id given twice. The grammar keeps the first, records each later one where it stands, and the gate says it at its place, once each (`setting:written-twice`): ``3:1 config — `toc` is written twice in this tag; the first, `true`, stands, and this one is not used.`` Before, the grammar kept the last, and nothing was said.

### Boolean argument naming (one rule)

An on/off setting is a **switch**: that is its one name in the design (Ariel, 31 December: "What about "switch"?";
reply 36-10). This section keeps its old heading because code and other documents cite it by that name.

A switch is always **named for its positive (on) sense**, and its value is written
`name=true` or `name=false`; `+name` and `-name` are its short spellings, and `lift` writes the sign (Ariel, 29 December
2026: "requiring a single character (+|-)" keeps the shorthand "as consistent as possible without being overbearing").
Both spellings stay, `+toc` and `toc=true` (Ariel, 31 December: "keep both"; reply 36-9; `principles.md`, principle 10).
**Never name a switch for its off/exception state** (no `unlisted`, no `nohover`), and never an ad-hoc spelling of a switch —
one uniform rule across the whole vocabulary. Examples: `+numbered`/`-numbered`, `+listed`/`-listed`, `+border`/`-border`,
`+open`/`-open`.

**A bare word is never a switch** (Ariel: "toc by itself is ambiguous. It should be toc=(true|false)"). A
lone word on a tag is a positional value where the tag's vocabulary gives it one (`csv` on `<table csv>`, the kind of a
list on `<list ordered>`), kept for a tag's most common setting. A bare word that is the name of one of the tag's
switches sets nothing, and one warning names the tag, its line and the one character to add: "`<details open>`:
a bare `open` sets nothing; write `+open`, or `open=true`." The rule is for switches only: positional values,
named values, ids and classes are read as before. HTML's own switches on HTML's own tags follow it too
(`<details +open>`, `<list ordered +reversed>`, `<a +download>`); a document written in HTML keeps HTML's own rule,
where an attribute present is on (`ehtml-spelling.md`), and every writer of HTML writes HTML's form.

**One reading on every tag, `<config>` included** (#977). A switch is a name the tag lists as a switch (`isKnownBoolean`):
an element's `booleans:` in the vocabulary, a `<config>`'s `boolean()` settings. A tag's switches are those of the tag the
gate makes of it, in a document of this kind (`canonicalTagnameIn`, the gate's own registry of shorthands; reply 144 to
session 29): a sign's element, an alias's, and a shorthand's host where the shorthand expands. So `<appendix
numbered=false | Extra>` is `<book-part type=appendix -numbered | Extra>`, `<chapter listed>` in a book is said as
`<book-part listed>` is, and `<csv numbered | …>` is said as `<table numbered>` is. A shorthand's words stay its own
(below). A shorthand that does not expand in this kind of document is a tag Enscribe does not know, and its switches are
kept as written: `<chapter numbered=false>` in an article. A switch written with its sign wins over
the same name written with `=`: `<details +open open=false>` is open, and `<config +toc toc=false />` has its contents
list. The gate keeps every switch of every tag in one place, `node.booleans`, `true` or `false`, whatever form it was
written in, `<config>`'s included; the document's settings take a `<config>`'s switches from there as `true` or `false`
(config discovery). A signed name that is not one of the tag's switches sets nothing, on any tag, and nothing says so yet
([#958](https://github.com/enscribejs/enscribe/issues/958)): `<config +flooble />`, `<config +toc-title />` and
`<section +flooble>` set nothing. One such name is said: a value of one of the tag's positional words (`<list +ordered>`,
below). The settings panel writes a switch with its sign (`settings.md`).

**A positional word's named spelling.** A vocabulary entry's `positional` item names the setting its word gives
(`name`), and the word is that setting's short spelling: `<table csv>` is `<table format=csv>`, and `<list ordered>` is
`<list type=ordered>`. Both spellings stay (Ariel, 31 December: "Keep both. Same as booleans"; reply 36-9;
`principles.md`, principle 10). The gate reads the named spelling as the word, by one rule for every item whose `kind` is
`word`, one with no list of values included: `<code-block language=python>` is `<code-block python>` (#1143). A link's
first word is an address, not a word: its one form is `href=`, which the link's own step makes ("A link's address as its
first word", `lift-lower-round-trip.md`). `lift` writes the word. A value the item does not list is read as the word too, so the word's own check says so: `<table format=xml>` is
said as `<table xml>` is. A word of such an item is not a switch, signed or with `=true|false`: `<list
+ordered>` and `<list ordered=true>` set nothing, and one warning says to write `<list ordered>` or `<list type=ordered>`;
`<list -ordered>`'s says to write `<list>`, the item's `default`. A word written both ways with two values is one
setting given twice: the one written first stands, and one warning says the other is not used (`<code-block python
language=r>`: "`<code-block>` gives `language=` twice; the first, `python`, stands, and `language=r` is not used."), as
for any setting given twice (Ariel, 31 December 2026, 16:35: the first one stands, and the later is said). Written both
ways with one value, it is one word, and nothing is said. The item's `default` word is not kept (`<list unordered>` is
`<list>`). A shorthand has no entry of its own, so its
words are its own: `<csv format=tsv>` is not read as `<table csv tsv>`.

The **default is chosen independently of the name** (naming ≠ default). A positively-named switch may default *on* — `listed`, `numbered` on a `<section>` (opt out with `-listed`/`-numbered`) — or *off* — `numbered` on a `<proof>`, `open` on `<details>` (opt in with `+numbered`/`+open`). The name records the axis; the vocabulary entry's `default` records the resting value. In the archival eHTML, a switch records the value only when it **deviates from that default**: a deviating `true` is the bare presence form (`<details open>`), a deviating `false` is the transparent valued form (`<section listed="false">`) — so what the author types corresponds to what the eHTML carries.

### Identifiers

Identifiers are the values of `#id` attributes, `@ref` attributes, `key=value` keyword values (when unquoted), and positional arguments. An identifier is a sequence of non-delimiter characters where the first character is not a syntactic prefix (`+`, `-`, `#`, `.`, `@`, `=`). Mid-identifier, prefix characters including `=` are allowed as literal data — so `fig:body-cross-section`, `my-cool-id`, `v1.2.3`, and `https://example.com?q=value` are all valid identifiers. Whitespace and the structural delimiters (`<`, `>`, `|`, `"`, `'`, `[`, `]`, `,`) are never allowed in identifiers; values containing those characters must be quoted. A line ending is whitespace whichever way the file was saved: an identifier ends at a Windows line ending (`\r\n`) exactly as at a Unix one (`\n`), and no value holds a carriage return because of how its file was saved.

The one exception is the **unquoted value in keyword position** (after `=`): it follows the identifier rule but may *additionally* begin with `#`, `.`, `-`, `+` or `@`, so `<a href=#section-2>`, `<a href=.foo>` and `<a href=-notes.pdf>` parse as `href="#section-2"` / `href=".foo"` / `href="-notes.pdf"` without quoting — matching the quoted form. A value begins straight after the `=` and ends at the first space, and `title = x`, with spaces round the `=`, is no setting at all, so a sign straight after `=` can only begin the value (#291; #849, ruled 2026-12-18). This relaxation is scoped to value position; a bare `#id`, `.class`, `-flag`, `+flag` or `@ref` (no `=`) is still what it was, never a value.

An unquoted item of a bracketed list is read by its own rule (`list_item` above; `escape-rules-spec.md`, "Bracketed list items"): any characters but `,`, `[` and `]`, with the spaces and line breaks inside it kept and none at its edges.

### Quoted strings

Either single (`'`) or double (`"`) quotes. Inside a quoted value, a backslash before the value's own quote mark or before another backslash stands for that character, and every other backslash is kept as typed: `escape-rules-spec.md`, "Escapes in attributes", states the rule (#573), and how a value is written back.

```
<figure caption="Smith's \"big\" run">
```

### Whitespace

Whitespace separates attributes from each other. Between attributes, any amount of whitespace (including newlines) is equivalent to a single space. This means attributes can be laid out across multiple lines for readability:

```
<figure
    src=elephant.jpg
    #adult-elephant
    align=right
    +wrap
    | An adult African elephant.>
```

### The `|` separator

`|` separates the attribute section from the content section. Exactly zero or one `|` per construct.

- No `|` and no closing tag: the tag has no content. Example: `<cite @jones2001>`.
- `|` followed by content, then `>`: short-form content. Example: `<a https://example.com | Click here>`.
- No `|` but a closing tag (`</tagname>`): long-form content. Example: `<csv>1,2,3\n4,5,6</csv>`.

A `|` cannot appear in long form. A construct uses one form or the other, not both.

**An escaped pipe is never the separator** (#482). In the arguments region, `\|` is part of the word it stands in, kept as written (see `escape-rules-spec.md`, "Escapes in attributes"); so is an escaped backslash `\\`, so in `x\\|` the pipe is not escaped and separates. So a sigil whose only pipes are escaped has no arguments, and its whole body is its content: `<# A title with a \| in it #>` is a heading titled "A title with a | in it". A math sign has no arguments, so no pipe in it separates, escaped or not: `<$ \|x\| $>` is the math `\|x\|`.

### Per-tag argument interiors (`rawArgs`)

Commas between attributes are optional separators (whitespace-equivalent), and the
generic attribute parse does not preserve them. Some tags give their **arguments
region** its own scoped mini-language where commas and semicolons carry meaning —
the same per-tag-interior move as opaque DSL content, applied to the args region.
To support this, the parser captures the arguments region's raw text verbatim on
every node (`rawArgs`, below); the tag's semantic layer re-reads it under the
tag's own grammar. The parser itself stays meaning-free — it captures, never
interprets. First consumer: `<cite>`'s citation item grammar (#409, Pandoc's
`prefix @key, locator suffix; …` — specified in `cite.md`).

## Closing rules

### Short form

A short-form construct ends at the first `>` that closes no nested construct. Its content is read by one rule, the same in the finder (`packages/enscribe/src/parser/syntax.js`) and in the grammar (`ContentItem` / `ContentChar` in `packages/enscribe/grammar/enscribe.peggy`), so the two agree on where every tag ends (#482):

- **A backslash and the character after it are one unit.** That character never opens, closes or balances anything: `\<` and `\>` are a bracket, not a tag's edge (see `escape-rules-spec.md`).
- **An opaque span is read whole**: `$…$`, `$$…$$`, `` `…` ``, ``` ``…`` ``` (§"Opaque inline spans inside prose content"). A span never crosses a `>`; a delimiter with no closer before the next `>` is literal. A `^{…}` / `_{…}` shortcut is no construct here: the finder and the grammar keep it as typed, so a span inside its braces is read whole as anywhere (#799).
- **A nested math or code sigil is read to its mirrored closer** (`<$ … $>`, `<$$ … $$>`, `` <` … `> ``, `` <``` … ```> ``). Its content is opaque: a `<` or `>` inside it means nothing to the outer tag. The longer sigil is tried first; when its closer is missing the shorter one is (`<$$ a $>` is a `<$` sigil whose body begins with `$`). A `<$` or `` <` `` with no mirrored closer at all opens a nested construct like any other, its `$` or backtick part of the opener.
- **The long form of a tag that keeps its words as written is read to its own closer, when that closer is on the same line** (#812). `<note | see <code>a > b</code> here>` is one footnote, and the code in it is `a > b`. These are the tags whose words are code, mathematics, data or another language: a diagram, a picture in SVG. The registry of content handlers says so once (`HANDLER_WORDS` in `core/dsl-registry.js`, `keepsWordsAsWritten`); a `<minipage>` is not one, since its words are the author's own writing. The opener is read as a long form's opener is (§"Long-form tags"): the tag's name, then its settings up to its `>`, where a quoted value is one unit and so is `\\`. A `|` makes it no long form, escaped or not (in a table's cell `\|` is the bar), and so does a `/` just before the `>`, spaces or tabs between allowed (that is the self-closing form). The content runs to the first closer of the tag's name, `</code>`, on the opener's line. Where the line ends first, the `<` is read as any other nested construct (the last point), and a `>` in the code ends the outer tag, as it does in any construct that a `>` closes.
- **A tag in backticks is words about the tag.** Prose about tags writes a tag in backticks: `` The <b | `<code>`> tag is closed by `</code>`. `` In a tag's words such backticks are often no span, because a span never crosses a `>` (above). So the long form is not read whole where its `<` stands in backticks, as Markdown reads backticks: where an odd number of backtick runs stands before it on its line, counted from the tag's own `<` (or from the start of the line, if the tag began on an earlier one). A run is one or more backticks in a row; a backslash and the character after it are one unit, so `` \` `` is no run. So `` Text<note | Use `<em>` or `<code>`.> more<note | Close with `</code>`.> end. `` is two footnotes, as are `` `<pre><code>` ``, `` `the <code> tag` `` and ``` ``<code>`` ``` written the same way. Both readers count with one function (`parser/in-backticks.js`) over the same text, and neither looks past the `<`.
- **Any other `<` followed by a letter, `#`, `^` or `/` opens a nested construct**, which a `>` closes. A `<` followed by anything else is a literal character.

```
<figure src=elephant.jpg | An <em>adult</em> elephant.>
                                                       ↑ this > closes figure
```

**A heading sign's body is read by the same rule, with the sign's closer in place of the `>`** (#796). A title means the same in every notation: `# The $\alpha$ test`, `<section | The <$\alpha$> test>` and `<# The <$\alpha$> test #>` are one title. So the finder and the grammar read the body of `<# … #>`, `<## … ##>` and `<### … ###>` by the points above, and it ends at the first closer of its own (`#>`, `##>`, `###>`) that is not escaped and sits in no opaque span, nested sign or nested construct. Two things differ from a named tag's content, and both come from the closer. A `>` that closes no nested construct is a character of the title (`<# Why a > b #>`), inside a `^{…}` or `_{…}` shortcut as outside it (`<# Bound 2^{n > 3} #>`); and the closer ends the title inside an open `^{` too, which is then an unterminated shortcut in the title, as a `>` ends a named tag's content there. And a nested math or code sign may hold the closer (`` <# Use <`#>`> now #> ``). A span cannot: as in a named tag, a span never crosses a `>`, so mathematics that holds one is written in its sign (`<# When <$a > \beta$> #>`).

Everything else is as in a named tag's content, the nested construct included. A `<` followed by a letter, `/`, `#` or `^`, or a `<$` or `` <` `` with no closer of its own, opens one, which a `>` closes; so `<# Why a<b holds #>` and `<# Price <$5 #>` do not close at their `#>`. The title runs on, across blank lines, to the next closer outside a nested construct or to the end of the document, as `<section | Why a<b holds>` does. Such a `<` is written `\<`, or with a space after it; `lower` writes `\<`.

The words before a heading sign's `|` are its settings where they read as settings (§"Sigil tags without `|`"), as a code block's sign's are (an inline code sign's only where they stand right after its back-tick, below); a math sign has none, and a bar in it is a character of the formula (#482, ruled 2026-12-24: "sigil math doesn't take arguments so "|" means "|""). The grammar decides by reading them as `Attributes`. The finder, which must know where a heading's title begins, reads them as it reads a named tag's settings: a quoted value is one unit, as is an escaped `|` or `\`; and it takes them for settings only if no `<` or `>` stands before the bar outside a quoted value, as none stands in `Attributes`. Otherwise the body begins at the sign. The two readings part only where a quote mark the grammar does not read as a value, an apostrophe, is closed by another on the same line before a bar, with the closer between them (`<# Bob's #> and Al's | notes #>`): a sign with words after it on its line, which is an error either way, here a tag error over both.

**Opaque content with a bare `>` must use the long form.** Because the short form ends at the first depth-0 `>` (above), it cannot carry an *opaque-content* tag — a DSL/host tag whose body is preserved verbatim (`<diagram>`, `<math>`, `<mermaid>`, `<csv>`, …) — when that body contains an unbalanced (bare) `>`: a mermaid arrow `-->`, a math comparison `a > b`. In `<diagram mermaid | graph TD; A-->B>` the `>` in `-->` sits at depth 0 (no preceding tag-like `<` opened a pair), so it closes the construct early and the body truncates to `graph TD; A--`. Such content uses the **long form** `<diagram mermaid>…</diagram>` instead — its `</tagname>` closer is a distinct token that cannot be mistaken for a content `>`. The **sigil forms** (`<$ … $>` and `` <` … `> ``) are unambiguous for the same reason: their mirrored closer is a distinct sequence, not a bare `>`. This is a permanent boundary of the short form — an opaque body cannot distinguish a content `>` from the closer, and redefining the closer would only trade one breakage for another (#269). Inside pipe content the long form of such a tag is read whole when its closer is on its opener's line (§"Closing rules — Short form", #812): `<note | see <code>a > b</code> here>` is one footnote. Over more than one line it is not: there the code is written in its sigil, which is read whole anywhere, or the outer tag takes the long form too: `<note>see <code>a > b</code> here</note>`.

### Sigil tags (mirrored closers)

Sigil tags close with the sigil sequence repeated immediately before `>`.

| Open       | Close      | Notes                            |
|------------|------------|----------------------------------|
| `<#`       | `#>`       | Section heading or similar       |
| `<##`      | `##>`      | Sub-section heading              |
| `<###`     | `###>`     | Sub-sub-section heading          |
| `<$`       | `$>`       | Inline math                      |
| `<$$`      | `$$>`      | Display math                     |
| `` <` ``   | `` `> ``   | Inline code                      |
| `` <``` `` | `` ```> `` | Code block                       |

The closing sigil must match the opening sigil exactly (same character, same count). Inside the content, the sigil character may appear freely except as a contiguous run matching the opener immediately before `>`. Content that holds that run, or begins with the sigil's own character, is written in the tag's long form: `` <inline-code><`x`></inline-code> `` (#488).

Sigil tag content is **opaque** — no nested-tag parsing happens inside. The whole content from after `|` to before the closing sigil is a literal string. The heading signs are the exception: their body is prose, read by the short form's rule (§"Closing rules — Short form"; §"Hash sigils are not opaque"). This is what makes sigil tags suitable for math (which contains `<`, `>`, `\`, etc.) and code (which contains anything).

A math sign has no `|` separator: the entire body is opaque content, a bar included. `<$ \frac{x}{2} $>` produces `content: " \\frac{x}{2} "` with `isOpaqueContent: true`, and `<$ |x| < 1 $>` is the formula `|x| < 1`. An id or another setting is written on the named tag: `<inline-math #myeq>\frac{x}{2}</inline-math>` (#482). **A code sign in a line of text takes settings only where they stand right after its back-tick** (Ariel, 2026-12-24: "Follow markdown in that the languaage name has no space after back-tic"): `` <`python | factorial(n) `> `` is Python, and `` <`python #code:fact .wide | factorial(n) `> `` has an id and a class too. With a space after the back-tick it takes none: everything up to its closer is code, and a bar in it is a character, as in a Markdown code span: `` <` ls | wc `> `` is the code `ls | wc`. At least one setting stands right after the back-tick, so `` <`|x|`> `` is the code `|x|`; and a `{` there is no setting (`` <`{js} 1 + 1`> `` is code, shown as written), since `` <`{js} `` is kept for code that runs (#353). The words before the bar are settings only where they read as settings, as before, so tight code that begins with `<` keeps its bar (`` <`<b | bold>`> `` is the code `<b | bold>`). **One space at each side of the code is the sign's own**, as Markdown reads a code span: where the code both begins and ends with a space and is not all spaces, one is dropped from each side, so `` <` ls | wc `> `` shows `ls | wc`, and code that begins or ends with a space is written with two. The rule lives in the grammar's rule for the sign (`SigilTagBt1`). A code block's sign is as before: its settings may follow a space (`` <``` #code:x enscribe | ``), as a Markdown fence's info string may, and its code begins on the next line.

When a math or code sigil appears nested inside the content of a named tag, it is read to its mirrored closer and its content is opaque (§"Short form" above). In `<figure | nested <$ x $>>` the inner `$>` does not close `figure`, and in `<aside | Let <$p > 0$> be prime.>` neither does the `>` inside the math (#482). A nested hash sigil (`<# … #>`) or footnote sigil (`<^ … >`) opens a nested construct that a `>` closes, like a named tag.

### Long-form tags

Long-form tags use HTML-shaped syntax for multi-line content:

```
<tagname attrs>
content line 1
content line 2
</tagname>
```

The same tag may also be written **same-line** — opener and matching closer on one line:

```
<tagname attrs>content</tagname>
```

This is the natural inline spelling: `<b>bold</b>`, `<q>a short quote</q>`, `<a href="...">link text</a>`. It produces the same node as the multi-line form (same `tagname`, attributes, and `content`), so the two spellings render identically. Same-line is the only long-form spelling recognized inside paragraphs; multi-line long-form is block-position only.

The opening tag follows the same attribute syntax as short-form named tags (positionals, ids, classes, kwargs, switches all permitted). The closing tag is `</tagname>` with the tag name matching the opener exactly; no whitespace is permitted inside the angle brackets of the closer, though the closer may carry **leading indentation** (whitespace before `</`), so an indented closer inside an indented block is recognized rather than mistaken for content (#276). Content between the opening and closing tags is preserved verbatim, including newlines, indentation, and any characters that look like enscribe constructs. Nodes with `contentHandler: "default"` have their content re-fed through remark by the recursive-content plugin (so `<b>$x$</b>` renders the math, `<blockquote>see <xref @fig>.</blockquote>` resolves the reference). In that inner re-parse the `codeIndented` micromark construct is **disabled**, so an indented container body — a tab-indented `<nav>`, an indented `<aside>` — re-parses its inner constructs instead of being swallowed whole as an indented code block; fenced code and the `<code>` tag still apply, and a literal indented (4-space / tab) code block is the one form that no longer works inside a container body. (This is the accepted narrowing that replaced the earlier source-dedent approach; the top-level document parse is unaffected — indented code still works there.) The same inner reader (`innerReader`) reads a tag's words, and a tagged Markdown table's rows, wherever Enscribe reads a source: the page's render, and the reading that `lift`, `lower`, the Pandoc export and a document's title come from (`liftToCanonicalMdast`). So an indented `<title>` line in a `<meta>` is the document's title on every path (#991). One reader still differs: a data table's cell is read by a reader of its own (`lib/parse-inline.js`), in which an indented line is code (#486). DSL-handler nodes (`contentHandler` other than `"default"`) keep their content permanently opaque.

**Position.** Same-line long-form is recognized in **both** flow and text (inline) position: as a block on its own line (`<blockquote>…</blockquote>`) and inline within a paragraph (`text with <b>bold</b> here`). A long form whose closer is not on its opener's line is read where its opener starts a line: at block position as a block (§"A long form whose closer starts a later line", below), and, for a tag that sits in a line of text, as part of a paragraph.

**A long form whose closer starts a later line** (#596). A long form holds everything from its opener to its closer, and the closer stands on the opener's line, at the start of a later line (after any indentation), or, for an opener in a line, anywhere later in its own paragraph; words may follow the closer. Beyond the opener's paragraph the closer is never looked for in the middle of a later line, because a tag written with no closer on purpose — `<cite @key>`, `<a https://example.org>` — would otherwise take everything up to some unrelated closer further on. Where the opener stands decides the rest:

- **At block position**, a tag that does not sit in a line of text, and whose words are read as Enscribe, is a **container of lines**, as Markdown's quotation is (`design-reader-states-1.md`, accepted in replies 86 and 88 to session 41). Its opener starts it, and every later line is read in it, in the one reading of the file, up to a line that begins with its closing tag. **What is read is kept** (`design-one-reading-1.md`, (A), accepted in reply 99 to session 41): the tag's content is the children that reading made, with their places in the file, and no later step reads its words again from a string. A container left open (its holder ends first) is the exception: its lines were read inside it, while nothing knew that its closer would never come, so the recovery reads its words again where it stands, as if its opener were not there (§"An opener whose closer never comes": the lines are read again with the call known). The lines a box holds are a tag's words, so Markdown's indented code is off in them for everything that measures a line's indentation: a line that would begin indented code, a paragraph's next line, a table's delimiter row, a fence's closing line, a quotation's or a list item's marker. A box whose words a run of their own reads (a minipage's) is the exception: that run reads them as a file. **Indentation** (#276): an opener's line and a closing line may be indented any amount, but where the line is Markdown's indented code, which is the code's line: four columns of indentation, where the reading has indented code on (at the top of a file; in a tag's words it is off), on a line that would begin indented code (nothing open above it that the line would go on, a paragraph say) or go on in it. A long form over lines takes its opener's indentation off each of its lines, as a Markdown list item takes its own, so what it holds is read from its own margin: a `<list>` indented with a tab inside a `<list>` holds items indented with the same tab, and its closing tag, indented so, is its own. The reading pairs in order: a closing line ends the innermost open long form of its name, so a tag holds one of its own name, a box a box (#895), and a `<dd>` holds a `<dl>` (#482, question 7). Words may follow the opener on its line: `<details><summary>Click</summary>`, a blank line, `Hidden text.`, a blank line, `</details>` is one collapsible section holding its summary and its text. (A closer of the tag's name later on the opener's own line makes it the same-line form instead.) Words may follow the closer on its line: they are read as if they began the next line, outside the tag, and the lines after them go on with them (#811): `<aside>`, `A side note.`, `</aside><b | Next> sentence.` is the box and then the paragraph `<b | Next> sentence.`, as it is with a space after the closer; `</aside># Heading` is the box and a heading, and a table, a thematic break, a sign, a comment or another block begins there as on a line of its own. A list item or a quotation only begins a line (it is a container of lines), so there its marker is a word of a paragraph. Spaces or tabs between the closer and the words are not part of either. The closing line ends everything still open inside the tag: a tag left open in it, a fence left open in it, ends with it.
  - **Inside code nothing is a tag** (§"What each place reads"). A closing line that stands inside code begun at the start of a block in the tag's lines is the code's line (#984): a fence, an HTML block, or a code tag written over lines (its long form, its sign `<``` … ```>`, or with a bar). So a tag written over lines can show its own closing tag in a code block. A paragraph is read after its lines: a code span, or any tag still open in a paragraph (a display formula too, which sits in a line of text, #483), is cut by the tag's closing line, as by the end of a quotation (§"A container ends first"), and the words after that line are read after the tag. So a fence left open in a tag over lines runs on to the next fence in the file, as it does anywhere in Markdown, and the tag, its closing line taken by the code, gets the page warning of an opener left open.
  - **A long form opened in a Markdown quotation or a list item ends with it** (#1114), as a paragraph opened there does. A line with no `>` after a long form opened in a quotation is Markdown's lazy line: it goes on in the quotation's paragraph, so a closing tag written on it is words in a line, which pairs with nothing and is shown as typed, and the long form gets the page warning of an opener left open.
  - **With no closing line**, the tag is unclosed: it gets a page warning where it opens, and the run warning of an opener left open. It ends where its holder ends: the end of the file, of a quotation, of a list item, of an outer long form. What it held is read again (§"Error nodes").
  - **A tag whose words are not read as Enscribe** (code, a formula, data, another language: the vocabulary's `contains: [opaque]`) is not a container: nothing inside it is a tag, so it holds everything up to the first line that begins with its closing tag, its words kept as written.
- **A tag that sits in a line of text** is never a block, in this form either (§"A tag that sits in a line of text"). Its opener alone on its line — wherever that line stands, at the start of a paragraph or within one — holds the paragraph open (§"A tag holds its paragraph open") up to its closer at the start of a later line, blank lines included, and the paragraph goes on after the closer: `<b>`, `Warning.`, `</b>` on lines of their own is a paragraph holding the bold, and a footnote written so between two paragraphs is a paragraph holding its marker. With no such closer, what was written after the tag's name decides. If anything was (`<cite @key>`, `<a https://example.org>`), its arguments say what it means: it is the tag with no content, as it is in a line of text, so `<cite @key>` alone on a line is a paragraph holding the citation. A tag whose content is a language of its own (a formula, code: `<display-math #eq:x>`, `<inline-math .k>`) is unfinished even so: its words are its content, and no argument stands for them (#482). If nothing was (`<note>`, `<b>`), it is unfinished: it gets a page warning where it opens, and that page warning and the words after it, up to a blank line, are one paragraph, as for a tag in its pipe form left unclosed (§"A tag that sits in a line of text"). Either way, what it held open is read again after it.
- **In a line**, a line break inside the paragraph means nothing: an opener with words after it holds everything up to its closer anywhere later in its paragraph, as a tag in its pipe form does (reply 35-1); so does an opener with words before it and none after, which ends its line in the middle of a paragraph (#810): `Four<note>`, then `long form`, then `</note> here.` is one footnote. `before <b>some bold words`, then `that wrap to the next line</b> and after.`, is one bold across the line break. The closer is its own, as on one line (§"Nested same-name tags": tags pair in order; #672). The opener does not hold its paragraph open: the paragraph ends where it would without it, so a closer after a blank line is not reached (#669). With no closer in its paragraph, the opener is a tag with no content (`<b>some text` is an empty bold), as before. A formula tag is the one exception (#967): `<display-math>`, `<math>`, `<inline-math>` and the environment tags, whose words are mathematics (the registry's `HANDLER_WORDS`, `core/dsl-registry.js`). Its words are its content and no setting stands for them. Its opener in a line is open from its opener, and holds its paragraph open up to its closer, as Markdown's `$$` does: a row of the formula that begins with `+`, `-`, `#` or `>` is the formula's, and a blank line ends it, as it ends a `$$`. With no closer by then, what it held decides (reply 57 to session 41). Where its words crossed a line ending, it held those lines, so it is unclosed: it gets a page warning where it opens, and the document is read again from where the top-level block that holds it begins, as it reads with its opening tag as a word whose characters mean nothing, as for `$$` (#1049). Where its words stayed on its opener's line, it is unclosed too, as one over lines is: a page warning at its opener, a run warning that names its line, and the words after it as words (`markdown-cell-in-place`; until then such a tag was a tag with no content, an empty formula, and nothing said so, #958). The same holds in a heading and in a table's cell, which are one line. A formula tag whose opener ends its text, with no words after it (spaces or tabs at most), is still a tag with no content: an empty formula, since a formula tag's words are its formula, which the vocabulary does not count as words ("An opener with no closer", below). Code and data tags keep the rule above: a `src=` stands for their words (`Alpha <code src="@snippet"> bravo.`).

**Three-form grammar; local disambiguation.** Updated 2026-05-27 by the DSL/long-form parser bug fix. An opening tag `<tagname attrs>` at the end of a line was previously syntactically identical to a long-form opener, and the finder used registry membership as a gate: registered tags became long-form openers, unregistered tags fell through to short-form. That conflated long-form-authoring with handler-dispatch eligibility, forced regular eHTML vocabulary tags like `<aside>` into the DSL registry as a workaround, and is now removed. The grammar has three locally-unambiguous syntactic forms:

| Form        | Shape                              | Disambiguator                                |
|-------------|------------------------------------|----------------------------------------------|
| Pipe form   | `<tag attrs | content>`            | The `|` rejects long-form at `scanOpenAttrs` |
| Slash form  | `<tag attrs />`, and `<tag attrs / >` with spaces or tabs between the `/` and the `>` (#482) | The `/` before `>` (via `prevWasSlash`, which spaces and tabs keep) rejects long-form; the grammar reads the same |
| Long form (multi-line) | `<tag attrs>`⏎`content`⏎`</tag>` | Opener `>` followed by a line ending; at block position, or followed by content with no `</tag>` on the line (the closer at the start of a later line) |
| Long form (same-line)  | `<tag attrs>content</tag>`        | Opener `>` followed by same-line content, with a matching `</tag>` later on the line (in a line: later in its paragraph) |

The finder decides locally — no registry consultation, no vocabulary lookup. A tag with neither `|` nor `/` before `>` is a long-form opener, regardless of tag name — with ONE exception: a tag that holds nothing. That is a **void element** (one that renders to a native HTML void element — `<hr>` today; the hardcoded `VOID_ELEMENTS` set in `packages/enscribe/src/core/tag-forms.js`), and each authoring directive (§"Authoring directives", read from its table). Such a tag has no closing-tag form, so its bare form is rejected here too and the named-tag tokenizer claims it as a self-closing short form (#275, #1119). Without that, a bare `<hr>` would be read as a long-form opener and greedily scan to end-of-document for a `</hr>` that cannot exist, erroring and swallowing the rest of the document. (This is the *only* place the finder is tag-name-aware, and it is a small fixed set of native HTML voids and the directives' table, not a vocabulary lookup — `<config>` is `content: none` too but is a non-native apparatus element authored in long form, so it is deliberately NOT in the set.) What the finder does next for a non-void long-form opener depends on the character after the opening `>`:

- **Multi-line** (opener `>` followed by a line ending; spaces or tabs before that line ending are not part of the construct, as at every closer — #482). A tag whose words are read as Enscribe starts a container of lines (§"A long form whose closer starts a later line"), which the reading keeps open while it reads the lines and pairs with its closing line in order. A tag whose words are not read commits and consumes content until it encounters a matching `</tagname>` at a line start. If end-of-document is reached without a closer, the node is emitted as `enscribeTagError` — there is no fallback to short-form at the finder level (unbounded lookahead — scanning forward across the whole document before committing — would be expensive in micromark's streaming model, and the page warning shows the mistake clearly; a `<csv>` opened on its own line with no `</csv>` is almost certainly an authoring mistake). But that error must NOT swallow the rest of the document: the always-render invariant requires malformed input to get a page warning inline *and* the rest of the document to still render. So a post-parse recovery (`plugins/recover-unclosed-tags.js`, run after strict-mode resolution and before recursive-content) splits each such error into the **opener's page warning** plus the swallowed content **re-parsed as document flow** and spliced in as siblings, carrying their places in the document — so the tag gets a page warning inline and everything after it renders. General to every unclosed tag, long form and short form (§"A tag holds its paragraph open"); recurses for nested unclosed tags. Multi-line long-form is recognized in flow (block) position, and, for a tag that sits in a line of text, in a paragraph where its opener stands alone on its line (§"A long form whose closer starts a later line").

- **Same-line** (opener `>` followed by non-line-ending content). The finder scans the **remainder of the current line** for the tag's own `</tagname>`, by the rule of §"Nested same-name tags" (in a line). If a matching closer is found on the line, the construct is same-line long-form. If the line ends first: at block position the content goes on to a closer at the start of a later line, as the multi-line form's does (§"A long form whose closer starts a later line"); in a line the scan reads on past the line ending, through the rest of its paragraph's words — the reading of the paragraph's words, which holds exactly the paragraph, so the scan is bounded by it. The line-by-line reading that decides where the paragraph ends (`held-paragraph.js`) does not wait on this scan: for it the opener is a tag with no content, so the paragraph's extent is what it would be without the long form. If the paragraph's words end first, the finder rejects (`nok`) and the named-tag tokenizer claims `<tag attrs>` as an **empty short-form** tag — `<b>` with no `</b>` in its paragraph is a bare empty tag, not an error. Same-line long-form is recognized in both flow and text (inline) position; in flow position a same-line tag followed by non-whitespace trailing content on the line is rejected so the paragraph forms and the inline (text-position) tokenizer claims it, keeping `<b>bold</b> and more` a single paragraph. That paragraph is Enscribe's, whatever the tag's name: Markdown's HTML block never takes the line (§"A tag holds its paragraph open"). The same-line long form of a tag that sits in a line of text is rejected in flow position whatever follows it, so `<b>Warning.</b>` alone on a line is a paragraph (§"A tag that sits in a line of text").

**Flow-position rejection applies to sigils too, and tolerates trailing whitespace.** The same flow-vs-text rule governs the sigil tokenizers: in flow (block) position a same-line sigil (`<# Heading #>`, `<$ … $>`) followed by **non-whitespace** trailing content on the line is rejected (`nok`), so the paragraph forms and the text-position tokenizer claims the sigil inline. Trailing *whitespace* (spaces or tabs) before the line ending is tolerated and does **not** disqualify flow recognition (PG-11) — without that tolerance, `<# Heading #> ` with a trailing space would be silently reclaimed as inline, which is rarely the author's intent. **The whitespace is not part of the construct: a construct's source ends at its closer** (#482). So `<b | x> ` reads exactly as `<b | x>`, and a title that is one lone tag (`<# <b | x> #>`, whose content ` <b | x> ` is re-parsed with a space at each edge) reads as that tag. The named-tag, sigil, footnote-sigil and same-line long-form tokenizers share this one close rule (`packages/enscribe/src/parser/syntax.js`). A tag that sits in a line of text never reaches it in flow position: each of these tokenizers declines it there once its name is read (§"A tag that sits in a line of text").

Authors who want a short-form empty tag (the slash form) write `<tag />` — covers void tags (`<hr />`, `<br />`) and attribute-only tags (`<cite @ref />`, `<xref @key />`, `<config attrs />`). A **void element** additionally accepts the BARE form `<hr>` / `<hr type=scene-break>` (no slash), which self-closes identically (#275) — the slash is optional for void elements, which have no closing-tag form. (Non-void tags still need the `/` to short-close; a bare non-void `<tag>` is a long-form opener.)

**Nested same-name tags.** Over lines, tags pair in order, every tag alike: a closing line ends the innermost open long form of its name (§"A long form whose closer starts a later line"), as HTML closes the nearest open element of the end tag's name. Ariel ruled it for every tag on 24 December 2026 (#895); the reading of lines as containers makes it so by construction, with no count. **In a line** (on one line, and across a paragraph's line breaks) a long form reads its words by the rule of a short form's words (§"Closing rules — Short form"), with its closing tag in place of the `>`: a backslash and the character after it are one unit; a tag in backticks is words about the tag, by the same count of backtick runs (`parser/in-backticks.js`), so a closing tag in backticks neither closes nor counts; the long form of a tag that keeps its words as written is read whole to its own closer on its line; and a long form of its own name opened in its words pairs with its own closing tag first. So a closing tag ends the innermost open long form of its name, in a line as over lines (#672): `<b>a <b>b</b> c</b>` is a bold holding a bold, and `` <b>see `</b>` here</b> `` is a bold holding a code span that shows `</b>`. An opener of the name with no closer of its own leaves the outer one without its closer, as over lines (§"An opener whose closer never comes"). A `$` is no span here: a price in a sentence (`<b>$5</b> and $6`) keeps its closing tag. The words of a tag that keeps its words as written are not read: `<code>` ends at its first `</code>`. Different-name nesting is unaffected: `<b>x<i>i</i>y</b>` captures `x<i>i</i>y`. A tag may not hold a tag its vocabulary entry excludes, however deep (`content.excludes`: a link holds no link or cross-reference, a note no note): there the inner tag is not read as a tag at all (§"What each place reads").

**Defensive error.** If a long-form opener is never closed (a container whose holder ends first, or a tag whose words are not read that reaches the end of the document), the reading emits `enscribeTagError` rather than producing a partial node. The long-form error node retains the `enscribeTag` fields populated from the opener (`tagname`, `form`, `content`, `kwargs`, etc.) and adds an `error` field — see the **Long-form error node** shape under "What the parser produces". This is a distinct shape from the grammar error node (which is sparse, with `source` instead of `tagname`/`content`); the two error paths reach their failure points at different stages and carry different information.

### A tag that sits in a line of text

**Only a blank line starts a new paragraph.** Whatever is on a line — words, bold, a citation, a footnote — a line directly under another belongs to the same paragraph. To set something apart, leave a blank line. (Ruled 2026-12-11, #483, widening the ruling of 2026-12-08 on formatting tags.) The reason is the author's, and consistency: where an author pressed Enter inside a sentence never changes the page. So

```
This was first shown by
<cite @knuth84 />
and later confirmed by two other groups.
```

is one sentence in one paragraph, and a footnote on the line under its sentence belongs to that sentence. Between blank lines such a tag is a paragraph of its own, because the words in it would be: `<b | Warning.>` alone there is a paragraph holding the bold, and a footnote alone there is a paragraph holding only its marker.

**Which tags.** A tag sits in a line of text when its vocabulary entry declares `source_position: inline` (`packages/ehtml/SPEC.md`, `shape-tokens.md`): the formatting tags (`<a>`, `<abbr>`, `<b>`, `<em>`, `<i>`, `<kbd>`, `<output>`, `<q>`, `<s>`, `<samp>`, `<strong>`, `<sub>`, `<sup>`, `<term>`, `<u>`, `<var>`), inline code, inline math and display math in their sigil and named spellings (`` <`…`> `` and `<inline-code>`, `<$ … $>` and `<inline-math>`, `<$$ … $$>`, `<display-math>` and `<math>`, and the environment tags `<align>`, `<cases>`, `<matrix>` and `<eqnarray>`), `<xref>`, `<cite>`, and a note (`<note | …>`, `<^ …>`). A display equation sits in a line of text and shows as a block (`shows_as: block`, `shape-tokens.md`): the words after it go on with its paragraph, as in LaTeX (ruled 2026-12-24: "Just as it would in Latex"), and a paragraph that holds nothing but a display is shown as the display alone. Markdown's spelling of a display, `$$ … $$`, is the sign `<$$ … $$>` written Markdown's way, and the sign's reader reads it (#1011): a display formula wherever it stands, in a sentence (`a $$x^2$$ b`), on lines of its own, and in a heading, a table's cell or a caption, as the sign is there. Inside a tag's words a `>` in it still ends the tag, as it does in `$x$` there (§"Short form": a span never crosses a `>`); the sign is read to its own closer there. Its opening `$$` holds its paragraph open as the sign's opener does (§"A tag holds its paragraph open"), except that a blank line ends it, as in Pandoc and in LaTeX, which stops there with an error: its closer is the same two characters as its opener, so a `$$` left out would pair every later one with the wrong partner, and its page warning would stand far from the mistake. So the formula between two `$$` lines, alone between blank lines, is a paragraph holding the display, as the sign alone on its line is, and a tag that holds only words drops that paragraph for it as for the sign. Words on the line just above or just under the `$$` lines go on with the paragraph, and so do words after the opening `$$` or the closing `$$` on its line. A row of the formula that begins with `+`, `-`, `#` or `>` is the formula's, as in the sign. A `$$` with no closing `$$` before the blank line, or before the end of what holds it, is unclosed: it gets a page warning where it stands, and the document is read again from where the top-level block that holds it begins, as it reads with the `$$` written `\$\$`, so a fence, a long form or a loose list opened in the lines it held is read whole, past the blank line (#1049; reply 56 to session 41; §"Error nodes", "A tag that a blank line ends"). The finder takes a run of exactly two dollar signs that no `$` stands before; a single `$` and a run of three or more are remark-math's formula in the line, as before, and money is written `\$5`. The construct is part of the Markdown register: the strict modes, which leave Markdown out, read `$$` as two characters, in a data table's cell read as words too (#1047). remark-math's display block, which ended the paragraph around it and lost the words after its opening `$$`, is not read (`parser/index.js`, `MARKDOWN_DISPLAY_CONSTRUCTS`). Finding `$$` is Enscribe's, by a recorded decision (`idioms.md`, "When enscribe supersedes the lexer"). (Before #1009, the formula between `$$` lines stood bare where the lines stood, and `lift` wrote a box holding only one as `<aside | <$$x^2$$>>`, which reads back as the paragraph. The JATS importer still gives such a box a bare formula, #1012.) Every other tag that fills its line is a block, as before: a box, a figure, a heading. `<code>` declares no position (it is also the tag that renders a listing from `src=`), so `<code | x>` alone on a line stays a block.

**Where it is decided: in one place.** Every whole-line flow construct — the named tag, the long form in each of its shapes, the math and code sigils, the footnote sigil — declines a tag that sits in a line as soon as it has read the tag's name. A tag's name is compared as written (the vocabulary's names are lowercase, and `<B>` is no tag the interpreter knows). A sigil's name is the one the tagname↔sigil map gives it (`core/tagname-sigil-map.js`), for the sigil the grammar reads: the longest registered sigil its run of characters begins with, so `` <``x``> `` is the one-backtick sigil holding `` `x` ``, inline code. The footnote sigil's is the one its desugar states (`<^` is `<note |`, `parser/from-markdown.js`, #416), read from that one statement. The line is then paragraph text: the paragraph construct takes it (§"A tag holds its paragraph open") and the text step reads the tag. The paragraph asks the same constructs whether its next line ends it, so a line that holds only such a tag never ends a paragraph. Nothing rewrites the tree afterwards. Every position is decided the same way: a document, a block quote, a list item, a tag's content (read as a document by recursive content, each fragment of a mixed content array included), a table cell, the strict modes, the recovery of an unclosed tag, and `lift`.

**The parser is told which tags.** It knows none of them by name. The interpreter derives the set from the vocabulary and hands it in, through one function that every parser it assembles uses (`enscribeSyntax({ inlineTags })` via `enscribeParser`; `principles.md`). Without the set — `enscribeParser()` alone — every tag that fills its line is a block, as before #483.

What follows from the rule, each as a line of words would do:

- On the line under a paragraph's line, or over one, such a tag continues that paragraph. In a block quote or a list item it continues the quote's or the item's paragraph.
- Over a line `---` it is a heading's title, as a line of words is, until Setext headings are turned off (#480).
- Unclosed and starting a line (`<b | Warning.` with no `>`), it is unclosed inside a paragraph: its page warning and the words it took are one paragraph (§"A tag holds its paragraph open", "A `>` left out").
- Holding blocks (`<b | One.⏎⏎Two.>` on a line of its own), it is inside a paragraph in the tree. How a tag that holds blocks renders is the interpreter's.
- Directly under a table's rows, it is part of the table, as a line of words is: a table holds its lines as a paragraph does, and a row is cut at its pipes before any tag in it is read (#478). So a table followed on the next line by `<note | Source: field survey.>` gets a row of two cells, `<note` and `Source: field survey.>`, and no note (ruled 2026-12-11, #483). This is the rule, not an oversight: to set something apart from a table, the author leaves a blank line first, as after a paragraph. A row that cuts a tag before its bar leaves its opener open, in its settings: its characters stand in the cell as typed, and the run says so (#1152, "An opener holds its lines too", below).

**The multi-line long form too.** `<b>`, then `Warning.`, then `</b>`, on lines of their own, is a paragraph holding the bold, as `<b | Warning.>` alone on a line is (#596; §"Long-form tags", "A long form whose closer starts a later line").

### A tag holds its paragraph open

Enscribe decides where a paragraph ends (#562). While a tag in the paragraph is open — from its `<` to its closer, in its settings as in its text (#1152; reply 104 to session 41), except a long form opened after text on its line, which holds nothing yet (#810) — the paragraph continues onto the next line, whatever that line begins with: a blank line, `>`, `#`, a list marker, a code fence, `***`, an HTML tag, a table row. A blank line ends an opener's settings, Markdown's `$$` and a formula tag's opener in a line (§"A tag that sits in a line of text"; §"A long form whose closer starts a later line"); it is data, beside the question (`held-paragraph.js`, `BLANK_LINE`). Those lines are the tag's content, read as its content is read: a tag whose content is parsed reads them as a document (a fence, a display equation or a heading inside `<note | …>` is the note's), and an opaque tag keeps them verbatim. Where no tag is open at the end of a line, the paragraph ends where a Markdown paragraph ends. This is `DESIGN.md`'s rule ("a tag terminates only on its explicit closing `>` or at EOF"), the same in every position.

- **A line that begins with an Enscribe opener is Enscribe's.** A line whose first character after its indentation is `<` followed by a letter, `#`, `$`, `` ` `` or `^` (no sigil character in `canonical` strict mode) is a block tag when the tag fills the line and does not sit in a line of text (§"A tag that sits in a line of text"), a table's head row when a table takes it (a table is asked first, below), and otherwise paragraph text: the start of a paragraph, or the continuation of the one before it. Markdown's HTML block never takes such a line. `<aside | x> more` is a paragraph holding the aside, as `<b | x> more` is a paragraph holding the bold; how a block-level element inside a paragraph renders is the interpreter's.
- **A container ends first.** A paragraph does not outlive the block quote, list item or long form over lines that holds it (a long form over lines ends at its closing line, §"A long form whose closer starts a later line"). A line that does not continue the container — a new list item (in a `<list>`, a line that begins with an item marker: `lists.md`, "Where an item ends"), a blank line without the quote's `>` (a line of nothing but spaces or tabs is blank, as in Markdown), or, after a blank line the tag held, a line without the quote's `>` or the item's indentation — ends the container, and a tag still open in it is unclosed there. (A line without them continues a container only as a paragraph's next line, and a blank line has ended that paragraph for Markdown.)
- **An opener holds its lines too** (#1152; reply 104 to session 41). A tag's settings run on to its `>`, over lines, as its text does: `Text <b`, then `   .wide`, then `> text</b> end.` is one bold, and a line that begins with the opener's `>` closes it and starts no quotation. A blank line ends the settings: an author does not mean one inside them. An opener whose settings reach the end of their paragraph before its `>` is left open: it is shown as typed, its characters where the author wrote them and no flag on the page, the run says so and what to write instead, and the paragraph's lines are read again as the document reads them without it (§"Error nodes", "A tag that a blank line ends"; reply 106 to session 41: "the page reads as if the `<` were plain text"). So `If x<y then`, then `- an item`, shows `If x<y then` and the list, and the run says `<y — tag has no closing '>', so it is shown as typed: write '\<' or a space after the '<' where it is no tag`. A tag whose `>` never comes after its bar keeps its page warning, until one rule shows every opener left open as typed (session 42's `opener-left-open-typed`).
- **A code span or a formula waiting for its closer hides nothing** (#1038; ruled in reply 54 to session 41, `design-waiting-span-1.md`). At each line's end, the question "is a tag open?" is asked of the paragraph as if it ended at that line: a code span or a formula in the paragraph's text (a backtick or a `$`, on that line or an earlier one) still waiting for its closer is its characters for the question, as Markdown reads one that never closes, and the words after it are read. The question's reading starts right after the opening run, in the state the reading has there, so what follows reads as it reads with the run escaped (`` \` ``, `\$`). The reading itself goes on, and a closer on a later line still closes the span. So ``Use the ` key and <note | x``, then `- y>`, is one footnote holding a list, as it is without the backtick, and `Cost $5.<note | Source:`, then `- a survey>`, is one footnote too. Where the closer does come on a later line, the lines a tag inside the span seemed to hold stay in the paragraph, and the tag is code: ``Write `<note | a``, then ``- b>` for a note.``, is one paragraph holding the code `<note | a - b>`, as Pandoc reads it; CommonMark, which decides blocks first, makes a list of the second line. **What always holds,** for code spans and formulas: a tag the full reading of the paragraph finds open at a line's end was found open by the question there, so no line that a tag holds starts a block; and the question keeps a line in the paragraph for a tag the full reading does not find open only where a code span or a formula, opened before that tag, closes on a later line. Markdown's inline HTML that waits for its end (`<!--`, `<?`, `<![CDATA[`, `<!` and a letter) still hides a later tag from the question (#1063).
- **A table is asked first.** A row is cut at its pipes before any tag in it is read (#478), so a line that may head a table is asked whether it does even where it ends inside a tag (`| T<Tc | phase |` heads a table), and the body rows of a table that continues are the table's, a row that begins with a tag included. While the table decides, the next line's block quotes and list items are held, so its answer cannot cut an open tag. A line that heads no table and ends inside a tag is held in the paragraph.
- **A link definition line is paragraph text.** Markdown's link definitions are not read (§"Markdown links and images are not read"), so `[x]: https://e.com "Price <$5"` is a line of words like any other, and its `<$` opens a tag as `<` does everywhere.
- **A `>` left out** is not seen as missing: the tag ends at the next `>` that closes no nested construct, anywhere later in the document, and everything before that `>` is its content. A tag that never closes is unclosed at the end of the document, or of its container: it gets a page warning at its opener, and what it took is read again after the page warning as the document would read it had the tag's `<` been plain text (§"What the parser produces", "Error nodes"; `plugins/recover-unclosed-tags.js`). The rest of the opener's line continues that line: a `#`, a `-`, an indent or three backticks right after `<b |` start nothing, and inside a paragraph those words join the page warning's paragraph. The lines after it are read as the document's lines.

The mechanism is the Markdown library's own (`packages/enscribe/src/parser/held-paragraph.js`): the paragraph construct emits the library's paragraph tokens and uses its resolver; where no tag is open it asks the library's question of the next line, and where one is open it asks nothing and is `concrete`, so no block quote or list item starts there. Whether a tag is open is asked of the library's own steps, written one line at a time: its content step (which would take link definitions off the paragraph's start; they are not read), and its inline step, written the text that step leaves; so a paragraph that holds a `<` is read twice (#582). The question is asked of the paragraph as if it ended at that line: where a code span or a formula waits for its closer, a second reading of the same kind, started after its opening run, answers it (#1038). GFM's table reads a line and waits for the next before it answers; where the line it is asked about ends inside a tag — a paragraph's first line, or the line the paragraph asks about — it is asked under a `concrete` construct, which holds the next line's containers while it decides.

**Who owns the line, for every line and every state.** `packages/enscribe/test/who-owns-the-line.test.js` holds this section's rule as a table made by a program, not written case by case (#1152; `design-who-owns-the-line-1.md`, accepted in reply 104 to session 41). Its rows are the ways Markdown starts or ends a block at the start of a line; its columns are the states a tag can be in when that line comes (in its settings, in its text after the bar, in a long form, shown as typed, in a body kept as written, in a line and as a block). Each cell is a small document, read by the pipeline's parser, and the parsed tree says whether the line is the tag's. The rule it checks is the one ruled in reply 104: a tag holds its lines from its `<` to its closer, in every state; a blank line ends Markdown's `$$`, a formula tag opened in a line, and an opener's settings. The cells that do not follow it yet are listed in the test with #1152; a new Markdown form is a new row, and a new state of a tag a new column.

### An opener whose closer never comes

Ariel's rule (reply 70 to session 41; `design-unclosed-openers-1.md`, accepted in reply 71): for each kind of opener, one stated call says which opener is the unclosed one; a warning names it and its line; then the reading goes on. The call can be made only once the reading has reached the end, because at a line's end the reading cannot know whether the closer comes on a later line. So the lines are read again with the call known, by a reading that is told the answer and never asks again. Today the reading by place does this for Markdown's `$$` and a formula tag in a document of one file ("A tag that a blank line ends", below; a document put together from several files is #1100); an Enscribe tag left open is read again behind its escaped opener (`reparse`, `recover-unclosed-tags.js`); the later branches of the design make the reading by place the one way. The reader by place is built fresh from the parser's plugins, never copied from a reader that has already read: a copy keeps the extensions its plugins registered, so running them again registers Enscribe's syntax twice, and two copies of the paragraph that holds a tag's lines then ask each other without end (#1083). It reads in the place the first reading stood in: it starts from the same tags around the words (the reader's holders), so a block read again in a box, a `<nav>` say, is read as the box's words are, and an `<item>` after it is the nav's (#1155).

| opener | where its closer is looked for | with no closer |
|---|---|---|
| an Enscribe tag, a sign form, a long form | to the end of the document (a tag's words may hold paragraphs); a long form over lines, to the end of its holder (the file, a quotation, a list item, an outer long form) | text, with a warning |
| an opener's settings, before its `>` | to the end of its paragraph (a blank line ends them, #1152) | text as typed, with a run warning that says what to write instead; the paragraph read again without it |
| Markdown's `$$`, a formula tag | to the end of its paragraph (a blank line ends it) | text, with a warning |
| `$`, a backtick | to the end of its paragraph (Markdown's rule) | text, with no warning |
| a fence | to the end of its container (CommonMark's rule) | code to the end, with a warning |
| `<!--` | to the end of its paragraph (inline HTML never crosses a blank line) | text, with a warning |
| `<!DOCTYPE`, `<?`, `<![CDATA[`, an HTML tag's quoted value | on its own line | text, with a warning |

"Text" means: the opener is read as words (the page's typography still treats them as it treats any words), a warning names it and its line, and the reading goes on right after it. What lies between an opener and its closer belongs to it and is not read as Enscribe, except a tag's words, which are read as Enscribe as always. **An opener with no closer** (#1096; reply 77 to session 41). Enscribe's grammar reads an opener with no closer after it, `<b>`, as a whole tag with no words, as it reads `<xref @fig:a>`. Such an opener is left open when its tag holds words (its vocabulary entry gives its `content` a shape) and the opener gives it nothing else to show: no address (a positional the vocabulary marks `kind: address`, as `<a https://…>`'s), no file (a setting the vocabulary marks `file:`, as `<fig src=…>`'s or `<a href=…>`'s), and no reference. A reference is something to show for a tag whose words are made from what it refers to, the vocabulary's category `citations-and-references`: `<xref @fig:a>`, `<cite @k>` and `<cite goodall2024>`, `<bibliography>`. Such a tag is whole with no closer, with its reference or without: with none, its own handler says what is missing, as `<xref #nope>`'s does. A reference written on another tag shows nothing (`<b @k>` is left open). It shows the page warning every opener left open shows, then the words after it, read as words; one warning names the tag and its line: `This is <b>bold text` shows `This is`, the page warning, and `bold text`, with `1:9 b — long-form tag has no closing tag`. An opener with something else to show is whole, as are a tag that holds no words (`<hr>`) and an opener written with its bar or its slash (`<b | >`, `<b/>`). The slash is the one the finder reads: an opener whose last character before its `>` is a slash closes itself, also where that slash ends the last value, which keeps it (`<aside width=a/>` closes itself, and its width is `a/`; #962). The grammar marks such a tag as closing itself (`selfClosing`), as the finder reads it, so no later step looks at the opener's text again. An opener alone on its line with no closer is asked the same question, whether its tag stands in a line of text or as a block: whole when it is, given a page warning when its words never came (`<b .warn>` and `<aside .x>` alone on their lines get a page warning; before, anything written after its name kept a tag of a line of text whole). A tag kept whole stands where it stands written with its slash: a tag of a line of text in the paragraph its line belongs to, and a tag that stands as a block as a block of its own, where its opener stood, between what comes before it and what comes after it (#1112). `<fig src=cup.png>` alone on its line, with blank lines around it or between two lines of text, and on the document's last line, is the picture `<fig src=cup.png />` gives there. So are `<bibliography>`, a `<config …>`, an `<item src=…>` and a `<license href=…>` alone on their lines. The question is asked of what the opener says against the vocabulary's own statements, not of a list of tag names: a tag's content shape and content handler, its category, a positional's `kind`, a setting's `file:` mark (`core/opener-shows.js`, through `positionalKind` and `fileRole` in `core/web-address.js`).

**Two readings, two jobs** (reply 77 to session 41; item 4 of `design-unclosed-openers-1.md` withdrawn, but for #967's fallback). The marked reading (below, "A tag that a blank line ends") is the one way for an opener that never closes: it reads the text again, told where each such opener stands. The second reading of a held paragraph ("A code span or a formula waiting for its closer hides nothing") is the way for a code span or a formula that closes on a later line: it decides where the paragraph ends while the paragraph is read, so the first reading is right and no page warning needs undoing. The marked reading alone could not do the second job: it marks what the first reading found unclosed, and cannot tell a page warning that an earlier lone opener caused from a real one. The six cases that showed it:
- `Price $5 and`, then `$$`, `x`, `+ y`, `$$` on lines of their own: the display holds its rows. Without the second reading the lone `$` made the first reading misread the `$$` lines, and marking it afterwards marked them too: the display was lost.
- ``Text `code <note | x``, then ``- more` after.``: one paragraph, the code span holding `code <note | x - more`. This is the table's rule, a backtick's closer looked for to the end of its paragraph, applied to the paragraph the second reading decided: the tag-like words inside the waiting span hold the paragraph, so the line that would start a list is the span's. Without those words the line starts a list, as in CommonMark, and the backtick is words.
- ``Press the ` key <note | x``, then `- y>`: the footnote holds its list.
- `It costs $5 <note | x`, then `- y>`: the footnote holds its list.
- ``Text `code <note | x``, then ``more` after.``: one paragraph with the span.
- ``Text `code` <note | x``, then `- y>`: the footnote holds its list.

**An HTML opener left open** (`unclosed-html`; #1063). The reading finds one once it has reached the end: an opener of the table's last two rows that stands in a line's words, where Markdown's reader left it as words because its closer never came; where a comment is left open so, and any other where its closer is not on its line, in the text (not only in the words of the node that holds it: a quoted value whose quote closes after an emphasis is closed); or a declaration, an instruction, a CDATA section or a quoted value that Markdown's reader closed on a later line of its paragraph, though its closer is looked for on its own line. The opener is on one line: from its `<` to its quote, for a quoted value. A backslash before it, or a code span around it, makes it no opener. The document is then read again from the top-level block that holds it, told its place, in the one reading every opener left open has (below): there the opener reads as a word whose characters mean nothing, so a tag after it written over lines holds its lines (a footnote that holds a list keeps it). Then the opener is text: it is put back as words of the page that carry their warning, so every step that reads words reads its characters (a heading's address keeps them), and the gate says the warning from the words where they stand, once, by its own rule (`enscribe:html-left-open`; `opens an HTML comment with no closing \`-->\` in its paragraph`, and so on for each kind), as it says its tips for the Markdown it shows as typed. The editor colours its characters as it colours Markdown shown as typed (`source-constructs.md`, `shown-as-typed`). **A fence left open** (#1097) stays as CommonMark reads it: code to the end of its container. The recovery finds it in the text it reads: a fenced code block whose last line is not a closing fence (the fence's own character, at least as many of them, and nothing else on the line) ran to the end of its container. Its block carries its warning, which the gate says where it starts, by its own rule (`enscribe:fence-left-open`; ``` ``` — opens a code block with no closing fence: the rest of its container is code ```), at the opening fence's line. **An HTML block left open** is read so too (reply 74 to session 41, question 3): a line that begins with `<!--`, `<?`, `<!` and a letter, or `<![CDATA[` starts Markdown's HTML block, which runs to its closer or to the end of its container, and may stop a paragraph; where its closer never comes, the second reading refuses that block at its opener's place (Markdown's HTML block there and nowhere else), so its line reads as words and the rest of the container reads, with one warning that names the opener and its line. A line that begins with `<pre`, `<script`, `<style` or `<textarea` stays as CommonMark reads it. The second reading starts at the block that holds the opener, so a line that stopped the paragraph above it starts a paragraph of its own.

### Authoring directives

An authoring directive is a tag that tells Enscribe to bring in a file. A step of the run reads it and puts the file's words where they go, so a directive never reaches eHTML. There are two (reply 90 to session 41, (B)):

| directive | where it stands | what it holds | its file | the step that reads it |
|---|---|---|---|---|
| `<include src=part.emd>` | the top of a file, on a line of its own (`master-document.md`, "Where an include is followed") | nothing | `src` | assembly, which puts the file's words in its place |
| `<footer src=footer.emd>` | the top of a website's main file (`master-document.md`, the footer's line) | nothing | `src` | the website's build, which shows the file's words below every page |

The table is one file, `packages/enscribe/src/core/directives.js`. It stands in the authoring package's core because the reader, the interpreter and assembly each read that core already, so none reaches up a layer to read it. A directive is a word of the authoring language and not an element of eHTML, so it has no entry in the vocabulary (`packages/ehtml/elements/`), whose entries are eHTML's elements. Each step that asks about a directive asks the table, and none keeps a list of its own:

- **The finder** reads a directive's opener as a whole tag, as it reads `<hr>` (§"Long-form tags"): a directive holds nothing, so it has no closer to look for. `<include src=part.emd>` alone on its line brings in its file, as `<include src=part.emd />` does (#1119). A website's `<footer src=footer.emd>` written without its slash is its footer too.
- **The reader's states** read a directive's place from its row: the top of a file (§"What each place reads"). Where a place does not read it, in a tag's words, a Markdown quotation or list item, or a line of text, it is shown as typed, with the run warning every such tag gets: `4:1 include — not read inside <aside>; shown as typed. An <include> stands at the top of a file.` (reply 88 to session 41).
- **Assembly** finds an include by the table's row: its name, and the setting that names its file.
- **The website's build** finds its footer among the blocks at the top of its main file by the table's row.
- **The editor** knows each directive as a tag (`source-constructs.md`, "The list the editor gets").

Where its step does not read it, a directive is an unknown tag to the run, as before: a `<footer>` in an article, an `<include>` that names no file.

### What each place reads

The reader reads a file once, and at every place it knows what it stands in: the top of the file, a tag's words, a Markdown quotation or list item, code, a formula or data. That is the place's **state**. Each state recognizes some tags and reads every other tag as words, shown as typed: Ariel, 31 December 2026, "for those tags, the rule is that tags are treated as plain text, i.e. not parsed" (`design-reader-states-1.md`, accepted in replies 86 and 88 to session 41). Which tags a state recognizes comes from the vocabulary, never from a list kept in the reader (`shape-tokens.md`, "Where an element sits", "What a holder names", "Words that are not read", "Tags a tag may never hold"):

| state | recognizes |
|---|---|
| the top of a file; a minipage's words, a website menu's words (the pages written in it, `website.md`), each a document of its own (`shape-tokens.md`, "Words that are a document of their own") | every tag, but one placed `named` that no region of a document, marker of its outline (a section, a book's part, and each kind of a book's part that is an element of its own, a glossary: their words follow the marker at the top of the file) or store names, a part placed `named` and allowed once, as itself or as the tag its entry counts it as, that a marker names (a `<title>`, a `<subtitle>`, a `<book-part-title>`: its title block's, written in the marker's own `<meta>`; in the marker's words, written closed around them, it is read, #621), one no place reads (`none`), and one the holder excludes (a minipage: a `<config>`); in a menu, also the items and groups it names |
| a tag's words | a tag of a kind the holder holds (its `contains`: inline, block, section), or one the holder names; never a tag placed `top`; never one that a tag around it excludes |
| a Markdown quotation, a list item | what a `<blockquote>`'s words, an `<li>`'s words recognize |
| a line of text: a paragraph's words, a heading's, a table cell's | a tag that sits in a line (a display too, unless the line's holder holds only words, as a bold or a caption does), a part that the tag holding the line names (a `<title>` in a `<meta>`'s words, a `<caption>` in a figure's), and a tag whose kind the vocabulary does not record; never a tag placed `top`, a part another tag names, or a section. At the top of a file a line's holder is no tag, so it names nothing: a `<title>` in a sentence is not read (#1120) |
| code, a formula, data, another language | nothing: its words are kept as written, up to its own closer |

A tag's kind, as the vocabulary records it: a tag that sits in a line of text is inline, unless it shows as a block (a display); a tag on the outline ladder is a section. For any other tag (a box, a figure, a list, `<code>`, which is also a listing from `src=`, #483) the vocabulary records no kind yet (#597): no place refuses it by its kind, and it is read in any tag's words, as before, as the content-model check gives it no kind either. A tag whose name the vocabulary does not hold is read as a tag, as before, and the run says later that it is unknown.

- **A heading** is a section. A Markdown heading, or a heading sign, in a place that holds no sections (a quotation, a list item, a note, a `<blockquote>`) is its line's words, shown as typed; so is a section tag or a heading sign written in a line of text, a sentence, where a section never begins (#787; Ariel, 30 December 2026: "it should simply be printed as plain text").
- **A sign** is asked of its place as its tag is (reply 91 to session 41, (A); Ariel, 30 December 2026: "The parsing rule shoudl apply to ALL tags everywhere"; a sign and its tag are one spelling, `principles.md`, principle 10). So `<$$ … $$>` in a bold is shown as typed, as `<math>` there is, and so is Markdown's `$$ … $$`, the sign written Markdown's way; a `<^ …>` inside a note is shown as typed, as a `<note>` there is; a heading sign in a note or a sentence, as a heading. A sign whose tag sits in a line (`<$ … $>`, `` <` … `> ``) or has no kind the vocabulary records (`` <``` … ```> ``, an item's `<->` and `<*>`) is read where its tag is. A sign shown as typed runs to its own closer on its line, as the sign reads (`$$>`, `` `> ``, the `>` of `<^ …>`). Markdown's blocks stay Markdown's: they are read, and the content-model check gives a page warning to one its holder may not hold (a list in a bold).
- **A tag allowed once** (the vocabulary's `occurs: once`; `shape-tokens.md`, "How many a place holds") is read once in each place, and a tag whose entry counts it as another (`counts_as`) is counted as that one: a `<book-part-title>` counts as a `<title>`, so a `<meta>` that holds a `<title>` and then a `<book-part-title>` holds one title, and the second is shown as typed (reply 111 to session 42). It is read once in each place: the first one the place reads stands, and a later one in the same place is shown as typed (Ariel, 31 December 2026: "Where only one is allowed, the first one stands. A later one is not used, and the author is told."). The place is the one that holds the tag: the top of a file, or the tag whose words hold it, whether on lines of their own or in a line. A tag's words read again later are a reading of their own, as their place is their own. At the top of a file, each part of its outline (a section, a book's part, a glossary, and a heading, which is a section) is a place of its own for the tags it names, since its words follow it there: a chapter's own `<meta>` after its tag is the chapter's, beside the book's (a `<title>` stands only in a `<meta>`: `title.md`, "A title is written in one place"). A tag that no part names, a `<config>` or an `<abstract>`, is counted for the whole file. A website's menu holds the pages written in it, and each page begins at its item (`website.md`, "One reading of a page"), so each page's text is a place of its own: each may hold its `<config>`. A file an `<include>` brings in is read in a reading of its own, and assembly shows its `<config>` as typed: settings go in the main file (`master-document.md`, §`<config>`). Where one such tag stands in a line's words and an earlier one on a line of its own, the one on its own line is read first and stands: the reader reads a line's words after the lines.
- **A tag no place reads** (`source_position: none`; `shape-tokens.md`, "Where an element sits"): `<article>`, `<book>` and the regions Enscribe makes of a document (`<article-front>`, `<article-body>`, `<article-back>`, `<book-front>`, `<book-body>`, `<book-back>`). Each is shown as typed wherever it is written, at the top of a file too, with one run warning, and the words after it are read where they stand, as if it were not there: a section written after `<article>` is the document's section, a chapter written after `<book>` the book's (Ariel, 31 December 2026: there are no `<article>` or `<book>` blocks; reply 111 to session 42). The warning says what the author writes instead, where the entry says it (`written_as`), and else that Enscribe makes the tag itself.
- **Text inside a tag that is not shown.** A `<config>` and a `<data>` are not shown, and no format's reader reads their text (the vocabulary's `shown: not-shown`, with a `body` that is not `embedded`). Each takes from its text only the tags its entry names: a `<data>` its `<library>`, `<bib-entry>`, `<fig>` and `<dataset>`, a `<config>` none, since its settings are written in its tag. The reader keeps the rest as typed (`principles.md`, "Text a tag does not read is shown as typed"; #1135): each block of it is its characters, as the file has them, in a paragraph shown as typed, and the first carries one run warning for the tag. A block that holds a tag the reader showed as typed (a `<library>` in a `<config>`) keeps it as the reader made it, with its own warning, and a comment stays a comment. The tag keeps what it kept as typed, so `lift` and `lower` write the file as it was; the page shows it where the tag stands, after it, before the structuring takes the tag out of the body (`interpreter/plugins/text-not-taken.js`).
- **A closing tag that pairs with no opener** is shown as typed, the mirror of an opener left open (§"An opener whose closer never comes"): `Words </b> more.` shows `</b>`, where a browser would drop it. A closing tag whose opener the reader showed as typed, in the same reading and before it, pairs with that opener: it is shown as typed too, with no warning of its own, since the opener's covers both (`</article>` after `<article>`; the `</meta>` of a second `<meta>`). Each closer takes the nearest such opener of its name that no closer has taken.
- **The author is told** at each place, with its line, through the run's record, one run warning each, and the summary counts them by kind (`not-read`, `no-opening-tag`):
  - `4:1 config — not read inside <aside>; shown as typed. A <config> stands at the top of a file.`
  - `2:5 caption — not read inside <blockquote>; shown as typed. A <caption> stands only in a tag that holds it.`
  - `3:1 library — not read inside <config>; shown as typed. A <library> stands only in a <data>.` (where one tag names it, the run warning names that tag: the place to move it to)
  - `1:9 math — not read inside <b>, which holds only words; shown as typed.`
  - `3:1 heading — not read inside a quotation; shown as typed.`
  - `1:7 title — not read in a line of text; shown as typed. A <title> stands only in a tag that holds it.`
  - `1:1 title — not read at the top of the file; shown as typed. A <title> stands only in a tag that holds it.` (a title is written in a `<meta>`: `title.md`, "A title is written in one place")
  - `1:1 article — not read; shown as typed. Write <meta article> instead.`
  - `5:1 article-body — not read; shown as typed. Enscribe makes <article-body> itself.`
  - `1:17 a — not read inside <a>, which may not hold it; shown as typed.`
  - `1:27 note — not read inside <note>, which may not hold it; shown as typed. To refer to another note, give that note an id and write <xref @id>.`
  - `1:7 b — closing tag with no opening tag; shown as typed.`
  - `9:1 meta — a second <meta> at the top of the file; shown as typed. A file holds one <meta>.`
  - `4:1 caption — a second <caption> inside <fig>; shown as typed. A <fig> holds one <caption>.`
  - `19:1 meta — a second <meta> in this <chapter>; shown as typed. A <chapter> holds one <meta>.`
  - `3:1 book-part-title — a second <title> inside <meta>; shown as typed. A <meta> holds one <title>.`
  - `6:1 text — not read inside <config>; shown as typed. A <config> takes no text: its settings are written in its tag.` (the summary counts it as `text-not-read`)
  - `8:1 text — not read inside <data>; shown as typed. A <data> holds only <library>, <bib-entry>, <fig> and <dataset>.`

  The content-model check's page warnings for a tag that stands where it may not (a display written as a tag in a bold, a heading in a note) give way to these: such a tag is not read as one (§"What a tag may hold is checked", `shape-tokens.md`).
- **Where the states apply.** Over lines (the lines read as containers), in every tag's words, in Markdown's quotations and list items, and in every line of text. In a line, tags pair in order, as over lines (§"Nested same-name tags").

## Sigil-tag and DSL-tag verbatim content

Two groups of sigil tags, the names they stand for and the registered DSL tags treat their content as opaque text:

- The **math sigils** `<$ … $>` and `<$$ … $$>`.
- The **code sigils** `` <` … `> `` and `` <``` … ``` > ``.
- **The names those four sigils stand for**, `<inline-math>`, `<display-math>`, `<inline-code>` and `<code-block>`. A sigil and its name spell one tag, so their content is read alike (#488).
- **Registered DSL tags** whose `contentHandler` is not `"default"` (e.g. `<csv>`, `<math>`, `<mermaid>`, `<library>`).

Inside opaque content:

- `<` and `>` are not special.
- `|` is not special.
- The closer is the only escape from opaque mode.
- Whitespace is preserved exactly, but for one line break: **a code block's text begins on the line after its opener.** Where the opener of a code block ends its line (`` <``` python | ``, `<code-block python>`), the line break after it (`\n`, or `\r\n` in a file whose lines end so) is not part of the text, in the sign as in the long form. It is one rule, asked by both (#480). Every other character is kept: a blank first line the author wrote, and the spaces around the text of a sign written on one line (#327). So the sign, the long form and a Markdown fence hold one text.

This is what allows enscribe to embed CSV, TSV, LaTeX, code, mermaid, and other DSLs without any escaping mechanism.

**Hash sigils are not opaque.** The `<#`, `<##`, `<###` heading sigils carry prose-bearing content (`contentHandler: "default"`, `isOpaqueContent: false`). Their content is recursively parsed via the same path as named-tag default content, so markdown idioms and nested enscribe constructs inside a heading body are processed normally. `<# *bold* heading #>` has its emphasis parsed; the result is the same as if the body appeared in any other prose-bearing context. The body is read by the rule a named tag's content is read by (§"Closing rules — Short form", #796), so a nested math or code sign and a bare `$…$` or `` `…` `` span in a title are read whole, their backslashes kept: `<# The <$\alpha$> test #>` and `<# The $\alpha$ test #>` are the title `# The $\alpha$ test` is. The mirrored closer (`#>` / `##>` / `###>`) ends the sigil at the source level; opacity is a separate property and hash sigils do not have it.

### Opaque inline spans inside prose content

Opacity above is a *tag-level* property — a whole sigil or DSL tag is opaque or not. There is also a finer-grained, *span-level* opacity inside prose-bearing (`contentHandler: "default"`) content. When the recursive content of a named tag or a heading sign is re-parsed, bare inline **math and code spans** are matched as opaque runs by the grammar's `OpaqueSpan` rule (`packages/enscribe/grammar/enscribe.peggy`):

- `$$ … $$` (display math), `$ … $` (inline math), `` `` … `` `` and `` ` … ` `` (code spans).

Their interior is returned **verbatim** (via Peggy's `text()`), so the grammar's escape processing is skipped and backslash sequences survive intact — `<b>$\mathbb{R}$</b>` and a code span containing `C:\new\folder` are preserved, then handed to remark-math / CommonMark to render downstream. This mirrors the always-opaque sigil forms (`<$ … $>`, `` <` … `> ``) for the bare-markdown spelling. Three mechanics matter:

- **Longest delimiter first** (`$$` before `$`, `` `` `` before `` ` ``).
- **A span stops at `>`** so it can never swallow the named-tag closer; a delimiter with no matching closer before `>` is not a span — the opening character falls through to a literal (a lone currency `$` stays literal).
- **The tag finder reads the same spans** (§"Short form"), so a `<` inside one (`<abstract | a $x<y$ b>`) opens nothing, and the finder and the grammar agree on where the tag ends (#482).
- **An escaped delimiter opens nothing.** The backslash pass-through (`\$`, `` \` ``) sits ahead of `OpaqueSpan` in the grammar, so an escaped delimiter is consumed as literal markdown before a span can begin.

This span-level opacity holds inside a super/subscript brace shortcut too (`^{…}` / `_{…}`): the finder and the grammar keep the shortcut as typed, and the prose reading of the content reads it (#799). It applies in a heading sign's body as in a named tag's content (#796; until then headings were left out, "deferred" and tracked by no issue): the span stops at a `>` there too, and a `>` outside a span is a character of the title (§"Closing rules — Short form").

## DSL handler-dispatch registry

The DSL registry (`packages/enscribe/src/core/dsl-registry.js`) assigns a **content handler** to every DSL tag — a tag whose content is a foreign language interpreted by an external processor (LaTeX math via KaTeX, Mermaid source via Mermaid renderer, CSV via the table data parser, BibTeX via citation-js, etc.). The registry's role is **handler dispatch** for these foreign-language tags. It does not gate long-form parsing — every named tag is long-form-eligible at the parser level, regardless of registry membership (see the three-form grammar above).

The `contentHandler` field on a node names which handler the interpreter should dispatch to. DSL-handler entries (`csv → "csv"`, `math → "math"`, `library → "library"`, etc.) name a specific embedded-language handler. The math and code sigils (`$ → "math"`, `$$ → "math-display"`, `` ` `` → `"code"`, ``` ``` ``` → `"code-block"`) are in the registry for the same content-handler lookup, even though sigils don't go through the long-form tokenizer. The name each sigil stands for has its sigil's handler; those rows are derived from the sigil ↔ name map (`core/tagname-sigil-map.js`), not typed beside it, so a name cannot be left out (#488).

For any tag *not* in the registry, `getContentHandler()` returns `"default"` (the fallback). The default handler means "recursively parse as enscribe" — content is re-fed through the regular remark pipeline by the recursive-content plugin. This is what regular eHTML vocabulary tags (`<aside>`, `<note>`, `<dl>`, the theorem family, etc.) use; they don't need to be in the registry because their default-handler value matches the fallback.

`from-markdown.js` derives `isOpaqueContent` from `contentHandler`: `isOpaqueContent = contentHandler !== "default"`. Non-default handlers receive verbatim content strings; default-handler tags have their content recursively parsed.

Current registry contents (all are DSLs):

| Entry            | `contentHandler` value | Role                                             |
|------------------|------------------------|--------------------------------------------------|
| `$`              | `"math"`               | Inline math sigil (KaTeX)                        |
| `$$`             | `"math-display"`       | Display math sigil (KaTeX)                       |
| `` ` ``          | `"code"`               | Inline code sigil (highlighter)                  |
| `` ``` ``        | `"code-block"`         | Code-block sigil (highlighter)                   |
| `inline-math`, `display-math`, `inline-code`, `code-block` | its sigil's | The four names those sigils stand for; rows derived from `core/tagname-sigil-map.js` |
| `csv`            | `"csv"`                | Comma-separated values (table.js)                |
| `tsv`            | `"tsv"`                | Tab-separated values (table.js)                  |
| `math`           | `"math"`               | LaTeX math (KaTeX)                               |
| `code`           | `"code"`               | Source code (highlighter)                        |
| `mermaid`        | `"mermaid"`            | Mermaid engine of `<diagram>` (`<mermaid>` is a gate shorthand → `<diagram mermaid>`) |
| `abc`            | `"abc"`                | ABC engine of `<diagram>` (`<abc>` is a gate shorthand → `<diagram abc>`)             |
| `diagram`        | `"diagram"`            | Diagram host — engine named by the format-word positional (`mermaid`, `abc`)          |
| `matrix`, `cases`, `align`, `eqnarray` | `"math-display"` | Shorthands of display math (`<align>` is a gate shorthand → `<display-math align>`); rows derived from `core/math-environments.js` |
| `table`          | `"table"`              | Table (a data string in CSV/TSV/JSON/YAML, or Markdown pipe rows) |
| `library`        | `"library"`            | BibTeX/CSL-JSON source (citation-js)             |
| `svg`            | `"svg"`                | Inline SVG — first-class exhibit; opaque XML source (passthrough) |

Regular eHTML vocabulary tags (`<section>`, `<aside>`, `<note>`, `<blockquote>`, `<ul>`/`<ol>`/`<li>`, `<dl>`/`<dt>`/`<dd>`, `<glossary>`, `<details>`, the theorem family, `<meta>`, `<author>`, `<data>`, every other tag) are **not** in this registry — they don't need handler dispatch, their content is regular enscribe (recursively parsed via the default handler), and they reach the parser through the language's regular three-form grammar.

The map currently uses identity keys (tag name = handler name) for the DSL entries. A future `<equation>` tag could map to `"math"` without changing the handler implementation.

**Historical note.** The registry previously also held regular-vocabulary tags (sections, `<aside>`, `<note>`, lists, definition lists, theorem family, `<meta>`, `<data>`) as a workaround for the parser's pre-2026-05-27 long-form gate, which required registry membership for `<tag>…</tag>` parsing. That conflation forced regular vocabulary into the DSL registry to be authorable in their natural long-form. The DSL/long-form parser bug fix (2026-05-27) removed the gate; the registry shrank to genuine DSLs only.

The qualifying-tag pattern (`<category language | content>`) means a generic host tag declares its content's language as the first positional. `<table csv | ...>` and `<table tsv | ...>` are valid because the **host tagname** `table` is itself a registered opaque language (the table above); the positional `csv` / `tsv` only names which engine the host's handler dispatches to — it does not decide opacity.

## Qualifying-tag pattern

The general form `<category language | content>` lets a structural tag declare its content's input format. Examples:

```
<table csv | A,B,C
1,2,3>

<code python | print("hello")>

<math align>x &= a \\ &= c</math>

<diagram mermaid | graph TD; A-->B >
```

**Content opacity is tagname-keyed, not positional-conditional.** The parser sets `node.contentHandler = getContentHandler(node.tagname)` and derives `isOpaqueContent = (contentHandler !== "default")` — it consults only the **opener's tag name**, never a positional (`packages/enscribe/src/parser/from-markdown.js`). The host tags `table` and `diagram` are themselves registered opaque languages (entries in the table above), so `<table csv | …>` and `<diagram mermaid | …>` keep their content opaque by virtue of the host tagname; the format-word positional (`csv`, `mermaid`) names the engine the host's handler dispatches to *after* parsing and plays no part in the opacity decision.

There is **no** "check whether the first positional matches a registered DSL identifier" mechanism. It was specified once but never built, and nothing needs it: every host that carries opaque content is itself a registered opaque language, and `<svg>` — the one tag that might have wanted a `<fig svg>` positional form — is instead a first-class exhibit (the `<fig svg>` route was retired, #81; see `format-words.md`).

## Nested tags inside content

For non-DSL, non-sigil tags, content can contain nested constructs:

```
<figure src=elephant.jpg | An adult elephant. <figure-caption | Photographed in Tanzania.> >
```

The parser tracks balanced `<...>` so that the inner `>` doesn't false-close the outer figure. It then recurses into the nested tag.

Markdown can also appear in content:

```
<aside | This is a *footnote* with **emphasis** and `inline code`.>
```

Markdown parsing is not the shorthand parser's job — it's done by remark, which the shorthand parser is built as an extension to. The shorthand parser produces nodes that remark then continues to process.

## What the parser produces

For each parsed construct, the parser produces a structured node with the following shape:

```
{
  type: "enscribeTag",
  form: "short",               // "short" | "long" — distinguishes short-form from long-form
  tagname: "figure",
  positional: ["csv"],         // array of strings or arrays
  booleans: { wrap: true },    // map of name → true/false
  kwargs: { align: "right" },  // map of name → string
  id: "elephant",              // string or null
  classes: ["numbered"],       // array of strings
  atRefs: ["smith2023"],       // array of strings — @-references (e.g. <xref @fig:x>)
  rawArgs: " csv align=right",  // the arguments region's raw text, verbatim (#409 —
                               // consumed by per-tag interior grammars, e.g. <cite>)
  content: <child nodes or opaque string>,
  isOpaqueContent: false,      // false for prose-bearing tags; true for DSL/math/code
  selfClosing: false           // true for `<tag />` self-closing form, else false
}
```

For sigil tags, `tagname` is the literal sigil string: `<#` → `"#"`, `<##` → `"##"`, `<###` → `"###"`, `<$` → `"$"`, `<$$` → `"$$"`, `` <` `` → `` "`" ``, etc. The `positional`, `booleans`, etc. fields all behave the same way as for named tags; a math sign's are always empty, as it takes no settings (#482). Sigil tags have `form: "short"`.

Defaults — when an attribute is absent from the source, the field is present on the node with its empty default:
`positional: []`, `booleans: {}`, `kwargs: {}`, `id: null`, `classes: []`, `atRefs: []`, `isOpaqueContent: false`, `selfClosing: false`.
`content` is `null` when there is no content (e.g. `<tag attr />`), the verbatim string for opaque-content tags, or the parsed `Node[]` after recursive-content parsing for prose tags. This matches the parser's grammar `makeNode` factory verbatim (`packages/enscribe/grammar/enscribe.peggy`), which is the ground-truth origin of the shape; downstream consumers should expect every field present on every parser-produced node.

For tags with opaque content, `content` is the raw string. For tags with parsed content, `content` is an array of child nodes (which may themselves be `enscribeTag` nodes, or markdown nodes, or plain text).

**Long-form nodes** have `form: "long"` and one additional field:

```
{
  type: "enscribeTag",
  form: "long",
  tagname: "theorem",
  contentHandler: "theorem",  // names the content handler; "default" for regular long-form
  isOpaqueContent: true,      // true for DSL/math/code; false for prose-bearing (default handler)
  content: "...",             // verbatim multi-line string until recursive-content plugin runs
  positional: [],
  booleans: {},
  kwargs: {},
  id: null,
  classes: [],
  atRefs: [],          // @-references (e.g. <xref @fig:x>), carried from the opener (#171)
  selfClosing: false,  // long-form is never self-closing
}
```

`contentHandler` names which handler the interpreter should dispatch to for this node's content. `"default"` is the fallback (returned by `getContentHandler()` for any tag not in the DSL registry) — it applies to every regular eHTML vocabulary tag (`<aside>`, `<note>`, `<blockquote>`, the theorem family, lists, sections, etc.) and means the content is recursively re-parsed through the regular remark pipeline by the recursive-content plugin. DSL-handler entries like `"math"` or `"csv"` name a specific embedded-language handler; non-default handlers keep content opaque. Every named tag is long-form-eligible at the parser level; the field is never absent on long-form nodes.

`isOpaqueContent` is set at parse time by `from-markdown.js`. Prose-bearing nodes (`contentHandler: "default"`) get `false`; their `content` starts as a string and becomes `Node[]` after the recursive-content plugin runs. DSL-handler nodes remain `isOpaqueContent: true` permanently.

`contentPlaces` is added by the parse to every tag that holds words (a string `content`, or the mixed array the grammar leaves; a long form too; `from-markdown.js`): a list of entries `{ at, line, column, offset }`, each saying where the character at index `at` of the words stands, the characters after it following one by one on its line. It is how a node read from the words gets its place in the file, at any depth (`recursive-content-spec.md`, "Where a node stands"; #524). The recursive-content plugin takes it off when it reads the words in place of them; a tag whose words are not read so (code, mathematics, data) keeps it. It is not part of the grammar's `makeNode` shape, so it is absent on a tag with no content (an item marker holds none) and on one an importer built, and the serializer does not write it. A piece the grammar builds inside a tag's words (a `^{…}`, an escape error) carries places counted in those words until they are read.

`valuePlaces` is added by the parse to every tag that has a setting written with `=`: for each setting's name, a record of the same form as `contentPlaces`, saying where each character of its value stands, the value counted as the grammar reads it (without its quotes, and with each escape's backslash taken off; `recursive-content-spec.md`, "Where a node stands"). The recursive-content plugin reads a setting that is content with it, and takes it off with the setting; a setting that is not content keeps its record. It is not part of the grammar's `makeNode` shape, and the serializer does not write it.

`constructs` is added by the parse to a node whose parts it records (`source-constructs.md`): a list of entries `{ kind, start, end }`, each a part of the source by its kind (a bracket, the tag's name or sign, an id, a class, a switch, a setting's name, a setting's `=` and value and the value's words between its quotes, a reference key, a positional word, the bar; Markdown's marks, on the Markdown node they belong to), with places like the node's `position`. The grammar records a tag's parts; the from-markdown extension places them in the file and records Markdown's marks from micromark's tokens. It is not part of the grammar's `makeNode` shape, and the serializer does not write it.

`paragraphUnwrapped: true` is added by the recursive-content plugin, and only there, to a prose-bearing tag whose content was one paragraph of running text — one paragraph, as the parser reads it — which it unwrapped to that paragraph's inline children (`recursive-content-spec.md`, "Single-paragraph unwrap"; that section says what the parser reads as one paragraph today). It records what happened to the content, not what the tag is: it is set on any tag alike, in either form, and is absent (never `false`) when nothing was unwrapped — a flow tag that keeps its one `<p>`, content of several blocks, a block alone, or no content. It is not part of the grammar's `makeNode` shape, so, like `marker` on a list item, it is not present on every node, and the serializer does not write it: `lift` and `lower` give the same source with or without it. Its one reader is the title rule of a glossary's long form, where it is what "a phrase alone" means (`interpreter.md` §3.4).

**Error nodes.** Three error-node shapes are produced, depending on what failed.

**Grammar error node.** When the finder found a construct's closer but the Peggy grammar rejects its interior, the node is an `enscribeTagError` with no `enscribeTag` fields populated, so the shape is sparse:

```
{
  type: "enscribeTagError",
  source: "<cite @k, p. 42,>",  // the raw span as the finder extracted it
  error: "...",                 // the Peggy parse-error message
  position: { ... }             // standard mdast position (added automatically)
}
```

**Unclosed short-form error node.** When the finder recognizes a short-form opener — a named tag's `|`, a sigil (`<#`, `<$`, `` <` `` etc.), the footnote sigil `<^` — and reaches the end of its input without the closer, it commits the span from the opener to that end as a token (rather than falling through to remark's tokenizer, which can produce runaway fenced-code-block parsing for backtick sigils). It marks the token as unclosed, so `from-markdown.js` makes the error without running the grammar, which could only fail on it:

```
{
  type: "enscribeTagError",
  source: "<b | …",       // the whole span, opener and content: an error writes back as typed
  form: "short",
  content: " …",          // what followed the opener: the always-render recovery reads it as flow
  contentPlaces: [{ at: 0, line, column, offset }, …],  // where `content` stands in the document
  error: "tag has no closing `>`",         // a sigil names its own closer: "sigil has no closing `$$>`";
                                           // Markdown's `$$` names what was written: "opens a formula with no closing `$$`"
  endsAtBlankLine: true,  // only for Markdown's `$$`: a blank line ends it (#1049)
  position: { ... }
}
```

Multi-line sigil tags themselves parse cleanly: a sigil opener with a matching closer is handled across line endings in both flow and text positions (`<# heading\n   spans lines #>`, `<$$\n...\n$$>`, etc.). The error arises only when no closer is found at all. The recovery (`plugins/recover-unclosed-tags.js`) then splits it into the opener's page warning — it shows the opener alone — and the content read again as document flow after it, so the error covers only the unterminated opener (#562).

One unclosed tag gets no page warning: the long form of a tag opened alone on its line that is whole with no closer (§"Long-form tags", "A long form whose closer starts a later line"; "An opener with no closer"). Its tag holds no words, or its opener gives it something else to show, so it is the tag with no content, as it is written with its slash: in a line of text, where `<cite @key>` and `<a https://example.org>` are written with no closer on purpose, or as a block, where `<fig src=cup.png>` is (#1112). The recovery puts that tag in the page warning's place, with the arguments it was written with, and reads the rest again as it reads it after a page warning (#596); on the document's last line there is no rest. Such an opener with nothing else to show (`<note>`, `<b>`, `<b .warn>`, `<aside .x>`) is unfinished, and gets a page warning like any unclosed tag (#1096).

**Long-form error node.** When the micromark finder recognizes a long-form opener but reaches end-of-document without finding the matching `</tagname>` closer, the long-form node has already had its opener parsed (so its `enscribeTag` fields are populated) before the missing closer is detected. The node's `type` is flipped from `enscribeTag` to `enscribeTagError` and an `error` field is added, but the rest of the node's fields are retained:

```
{
  type: "enscribeTagError",
  form: "long",
  tagname: "csv",
  positional: [],
  booleans: {},
  kwargs: {},
  id: null,
  classes: [],
  content: "...",          // the verbatim content captured before EOF
  isOpaqueContent: true,   // or false, per the tag's content handler
  contentHandler: "csv",   // the resolved handler for the opener's tag name
  error: "long-form tag has no closing tag",
  opener: "<csv>",         // the opening tag as typed (#967)
  endsAtBlankLine: true,   // only for a formula tag opened in a line that held lines: a blank line ends it (#967, #1049)
  contentPlaces: [{ at: 0, line, column, offset }, …],  // where `content` stands in the document (#562, #524)
  position: { ... }
}
```

The recovery reads a long form's content as it stands, on the lines after its opener, unless words follow its opener on its line, as after a formula tag opened in a line (#967): then it reads them behind the opener, as typed (`opener`), as it reads a short form's, so they go on with the opener's line. Where no block may stand (a heading, for one), such a long form is not split: its page warning stands at its opener, and the words it took are read as the words of that line, behind the opener, as in a paragraph, so the heading's text and its address keep them, read. A Markdown table's cell is not such a place: its words are read by the one cell reader, as a paragraph's are (`interpreter.md` §3.1.5).

**A tag that a blank line ends** (#1049). Markdown's `$$`, a formula tag opened in a line that held lines, and an opener's settings (#1152), hold their paragraph's lines up to a blank line, which ends them; their error node carries `endsAtBlankLine: true`. An opener left open in its settings names its `<` and name as its opener (`opener`), the characters the reading below marks, and the recovery puts them back as typed, as it does an HTML opener left open, with the opener's warning for the run (`recover-unclosed-tags.js`, `shownFor`). What they took is not enough to read again: the blocks after the blank line were read without the lines they held, so a fence or a long form opened there was cut. So the recovery reads the document again from where the top-level block that holds the page warning begins to its end (in a tag's words, those words), and tells that reading, by place, which openers it found unclosed: at each such place the reading reads the opener whole as the page warning's place, ahead of every other construct, and nothing else there. The text is read as it is: nothing in it is replaced and no place moves. So the opener reads as a word whose characters mean nothing: for `$$` that is the reading of `\$\$`; nothing inside a formula tag's opening tag reads as Markdown, and inside another tag's words its `>` stays its own, as the finder read it, so it does not close the outer tag. The page warning stands where the opener stands, and the words beside it keep their places. The reading starts at a top-level block so that the parser takes a quotation's or a list item's marks off as always, and where that block begins, which may be after a closing tag on the same line. Only a page warning in a paragraph is read so: in a heading, which is one line, it held nothing, and its page warning keeps its whole source, as before, though a formula tag's words there are read after its page warning ("In a line", above). A table's cell is not one line: the one cell reader reads its words as a paragraph's. The recovery first finds every such page warning in the text, then reads the document again once, from the block that holds the first of them, told the places of all of them; it reads again only if that reading finds a page warning it was not told of, and a page warning found again at a place it was told of is left to the walk, so the reading always ends (`marked-reading-once`, `design-marked-reading-1.md`, accepted in reply 74 to session 41). A document with many page warnings is read again once, but an opener that hid another adds one reading for what it hid, which the reading before could not see: an HTML block left open that took the rest of its container, an HTML opener in the words a `$$` held. One with none pays nothing. The text read again is the characters micromark read: a byte order mark at the start of a file is not one of them, so the reading is given the text without it, and its places agree with the tree's. **Each text is read again right after it is read, with its own characters** (`marked-reading-per-text`, `design-marked-reading-1.md`, step 1; #1094, #1100, #1091), before anything places its tree in a file or puts it together with other files. So the tree the recovery is given was always read from the text it is given. A document put together from several files is read so file by file: the page reader (`readPage`, `website.md`, "One reading of a page") recovers the main file's tree before it looks for the parts to put together (`master-document.md`), and each file it puts together as it reads it, through the one reading every assembly takes (`resolveAssemblyStrict`, which the live book and the browser's reading use too). A page warning in the main file keeps the parts after it; a page warning in a chapter's or an included part's own file is read again in that file; and a tag left open no longer hides a chapter or an include from assembly. A minipage's words, a tag's words and a cell's words are read so too, each with its own words. A tree is recovered once, by the reader that read it: the run's own step leaves a tree its reader has recovered (the run is handed it placed, or put together, and its file's text is not the text it was read from), and recovers only a tree the run read itself. A website's page with the menu's text after it is read the same way: its files are recovered before the menu's text is added.

There is no `source` field on the long-form error node — the long-form path does not go through the catch block that sets it. Downstream consumers should branch on `form` (`"long"` or `"short"`, an unclosed tag) and on `tagname` versus `source` when they need to read shape-specific fields.

**Every error node gives a run warning too** (`principles.md`, "Always both channels"; #512). The compile step's handler for an error node (`interpreter/handlers/parser-errors.js`) draws its page warning and puts one warning on the run's file, at the node's place and in the page warning's own words: `enscribe:parse-error` for an `enscribeParseError`, `enscribe:tag-error` for an `enscribeTagError`. So `enscribe render` and `enscribe build` print it as they print every warning, with its line where its node has a place, and the page's record of warnings holds it, which the browser writes to its console. Three paths do not say it yet: a warning about a data table's cell has no line, a book shown live writes no warning made while a chapter is drawn to its console (both #958), and the JATS export drops an error node and says nothing (`shape-tokens.md`). A page warning made by a check that has already given its own run warning carries `warnedAs`, and is drawn only, so no mistake is said twice: the content model's page warning (`shape-tokens.md`, "What the author sees"), an exhibit's second caption (`frameable.md`, "What a frameable holds beside its caption"), and a statement's `<title>` or second name (`interpreter.md`, #850).

## Worked examples

The examples below are paired with their parsed structure. The structure is shown as the relevant fields of the produced node. Fields not shown are at their default (empty array, empty object, or null).

### Example 1: Simple inline tag with positional and content

```
<a https://google.com | Google>
```

```
{
  tagname: "a",
  positional: ["https://google.com"],
  content: ["Google"]
}
```

### Example 2: Tag with no content

```
<cite @jones2001>
```

```
{
  tagname: "cite",
  atRefs: ["jones2001"],
  positional: []
}
```

### Example 3: Bracketed list as atref keys

```
<cite [@smith2017, @jones2023]>
```

```
{
  tagname: "cite",
  atRefs: [],
  positional: [["@smith2017", "@jones2023"]]
}
```

Note: `@` is preserved in bracketed-list items — the grammar parses `[@smith2017, @jones2023]`
as a bracketed list (each item is a string including the `@`). It is stripped from
free-standing atref attributes only (`<cite @smith2017>` → `atRefs: ["smith2017"]`).
The cite resolver handles both forms.

### Example 4: Mixed attributes

```
<figure src=elephant.jpg #adult-elephant align=right +wrap | An elephant.>
```

```
{
  tagname: "figure",
  id: "adult-elephant",
  kwargs: { src: "elephant.jpg", align: "right" },
  booleans: { wrap: true },
  content: ["An elephant."]
}
```

### Example 5: Multiple classes

```
<div .container .featured .dark-mode | Hello>
```

```
{
  tagname: "div",
  classes: ["container", "featured", "dark-mode"],
  content: ["Hello"]
}
```

### Example 6: Quoted keyword value

```
<figure caption="An adult African elephant, photographed in Tanzania.">
```

```
{
  tagname: "figure",
  kwargs: { caption: "An adult African elephant, photographed in Tanzania." }
}
```

### Example 7: Multi-line attributes

```
<figure
    src=elephant.jpg
    #adult-elephant
    align=right
    +wrap
    | An adult elephant.>
```

```
{
  tagname: "figure",
  id: "adult-elephant",
  kwargs: { src: "elephant.jpg", align: "right" },
  booleans: { wrap: true },
  content: ["An adult elephant."]
}
```

### Example 8: Nested tag in content

```
<figure src=elephant.jpg | An <em | adult> elephant.>
```

```
{
  tagname: "figure",
  kwargs: { src: "elephant.jpg" },
  content: [
    "An ",
    { tagname: "em", content: ["adult"] },
    " elephant."
  ]
}
```

### Example 9: Sigil tag (heading)

```
<# Introduction #>
```

```
{
  tagname: "#",
  isOpaqueContent: false,
  contentHandler: "default",
  content: " Introduction "
}
```

(Note: hash sigils are prose-bearing — `contentHandler: "default"`, `isOpaqueContent: false`. Their content is recursively parsed. Math and code sigils are opaque — `contentHandler: "math"` / `"code"`, `isOpaqueContent: true`. The body between opener and mirrored closer is the raw content string; no `|` separator is used for sigil tags. See the Resolved Decisions section for the settled rule.)

### Example 10: Sigil tag with id

```
<# #intro | Introduction #>
```

```
{
  tagname: "#",
  id: "intro",
  isOpaqueContent: false,
  contentHandler: "default",
  content: " Introduction "
}
```

### Example 11: Inline math

```
<$ \frac{1}{\sqrt{2}} $>
```

```
{
  tagname: "$",
  isOpaqueContent: true,
  content: " \\frac{1}{\\sqrt{2}} "
}
```

### Example 12: Display math

```
<$$ \int_0^1 x^2 \, dx $$>
```

```
{
  tagname: "$$",
  isOpaqueContent: true,
  content: " \\int_0^1 x^2 \\, dx "
}
```

### Example 13: Inline code

```
<` const x = 1 `>
```

```
{
  tagname: "`",
  isOpaqueContent: true,
  content: "const x = 1"
}
```

With its language right after the back-tick:

```
<`js | const x = 1 `>
```

```
{
  tagname: "`",
  positional: ["js"],
  isOpaqueContent: true,
  content: "const x = 1"
}
```

### Example 14: Long-form DSL tag (CSV)

```
<csv>
A, B, C
1, 2, 3
4, 5, 6
</csv>
```

```
{
  tagname: "csv",
  isOpaqueContent: true,
  content: "\nA, B, C\n1, 2, 3\n4, 5, 6\n"
}
```

### Example 15: Qualifying-tag pattern (table with CSV)

```
<table csv>
A, B, C
1, 2, 3
</table>
```

```
{
  tagname: "table",
  positional: ["csv"],
  isOpaqueContent: true,
  content: "\nA, B, C\n1, 2, 3\n"
}
```

(The parser knows `table` with `csv` as first positional is opaque-content. The DSL registry handles this dispatch.)

### Example 16: Long-form theorem environment

```
<theorem>
For every prime $p$, there are infinitely many primes congruent to $1 \pmod{p}$.
</theorem>
```

```
{
  tagname: "theorem",
  isOpaqueContent: true,
  content: "\nFor every prime $p$, there are infinitely many primes congruent to $1 \\pmod{p}$.\n"
}
```

### Example 17: Long-form matrix

```
<matrix>
1 & 0 \\
0 & 1
</matrix>
```

```
{
  tagname: "matrix",
  isOpaqueContent: true,
  content: "\n1 & 0 \\\\\n0 & 1\n"
}
```

(The gate then reads it as the shorthand it is: `<display-math matrix>`.)

### Example 18: Cite with switches

```
<cite [@perez1975, @Noori1992] +link +preview>
```

```
{
  tagname: "cite",
  atRefs: [],
  positional: [["@perez1975", "@Noori1992"]],
  booleans: { link: true, preview: true }
}
```

### Example 19: Reference with switches

```
<xref @fig:body-cross-section +link +preview +title>
```

```
{
  tagname: "xref",
  id: null,
  atRefs: ["fig:body-cross-section"],
  booleans: { link: true, preview: true, title: true }
}
```

### Example 20: List with the ordered positional and item markers

```
<list ordered>
<li> First item
<li> Second item
<li> Third item
</list>
```

```
{
  tagname: "list",
  positional: ["ordered"],
  content: [ /* parsed children: the <li> marker nodes and the flow that follows each */ ]
}
```

(Items are **bare markers** — `<li>` here, or the `<->` / `<*>` sigils, or `-` / `*` in markdown. An item's content is the flow that follows its marker, peer-closed by the next marker, a nested `<list>`, or `</list>`; there is no pipe and no per-item wrapper. The marker is only the marker: `First item` is read as a line of its own would be, so it is the item's first paragraph, which a line directly under it would continue. In the parser's output each marker is an empty `list-item` node (`content: ''`) followed by its item's blocks. The `ordered` positional selects `<ol>` (a bare `<list>` is `<ul>`). See `notes/specs/lists.md`.)

### Example 21: Anchor with positional URL and class

```
<a https://example.com .normal-link | Example>
```

```
{
  tagname: "a",
  positional: ["https://example.com"],
  classes: ["normal-link"],
  content: ["Example"]
}
```

### Example 22: Image with positional and dimensions

```
<img puppy.jpg width=240 height=240>
```

```
{
  tagname: "img",
  positional: ["puppy.jpg"],
  kwargs: { width: "240", height: "240" }
}
```

### Example 23: Note with positional placement and content

```
<note margin +preview .footnote | text of the note>
```

```
{
  tagname: "note",
  positional: ["margin"],
  booleans: { preview: true },
  classes: ["footnote"],
  content: ["text of the note"]
}
```

### Example 24: Empty tag with id and classes only

```
<div #spacer .clear .tall>
```

```
{
  tagname: "div",
  id: "spacer",
  classes: ["clear", "tall"]
}
```

### Example 25: Nested figure with caption

```
<figure src=elephant.jpg #elephant |
    An adult African elephant.
    <figure-caption | Photographed in Tanzania, 2019.>
>
```

```
{
  tagname: "figure",
  id: "elephant",
  kwargs: { src: "elephant.jpg" },
  content: [
    "\n    An adult African elephant.\n    ",
    {
      tagname: "figure-caption",
      content: ["Photographed in Tanzania, 2019."]
    },
    "\n"
  ]
}
```

## Resolved decisions

These were open questions that were settled during implementation.

- **Sigil tags without `|`: no attribute parsing; body type follows the sigil family.** When no `|` is present, the entire body between the opening sigil and the mirrored closer becomes the node's `content` and no attribute parsing occurs. Attributes on a heading or code sign always require `|`; a math sign takes none, and every `|` in it is the formula's (#482). Whether that body is opaque depends on the sigil family — math (`$`, `$$`) and code (`` ` ``, `` ``` ``) sigils carry opaque content (`isOpaqueContent: true`); hash sigils (`#`, `##`, `###`) carry prose-bearing content that is recursively parsed (`isOpaqueContent: false`). Examples: `<# Introduction #>` → `content: " Introduction "`, `isOpaqueContent: false`, content recursively parsed (no attributes). `<# #intro | Introduction #>` → `id: "intro"`, `content: " Introduction "`, same opacity rule. `<$ x + y $>` → `content: " x + y "`, `isOpaqueContent: true` (no attributes).

- **Unquoted keyword values: any character of a value may begin it** (#849, ruled 2026-12-18). After `=`, an unquoted value may begin with, and contain, `-`, `+` or `@` as literal data, as it may `#` and `.` (#291): `href=-notes.pdf`, `n=+5`, `data=@x`, `src=my-file.jpg`, `key=a+b`. The value begins straight after the `=` and ends at the first space; with spaces round the `=` (`title = x`) there is no setting. Until #849 a value beginning with `-`, `+` or `@` was not admitted: the `key=value` fell through and was misread as one positional (`<a href=-5>` → `href="href=-5"`), and on a tag that takes no positional it vanished (a figure's `src=-pic.png` lost its picture), with no message. A value still may not begin with `[` (a bracketed list), `=`, or a quote mark (a quoted value).

- **`[` terminates a value; `key=[…]` is not a bracketed-value form (by design).** `[` is a structural delimiter, so after `=` it ends the value — `<a href=[#x]>` does **not** bind `[#x]` to `href` (the value comes out empty: `href="href="`). A literal value containing `[` must be **quoted**: `href="[#x]"`. There is deliberately no `key=[…]` list-value syntax: multi-value attributes use comma/space-separated tokens (e.g. `<cite smith2024, jones2024>`), and the bracketed-list form `<cite [a, b]>` is a **positional**, not a keyword value. Closed by design (#303): bracket-as-list-value is a data-format idiom (YAML/TOML), not an attribute-syntax one, no use case drove it, and enscribe already has the comma/space multi-value convention — no grammar change.

- **Long-form restricted to DSL-registry tags.** *Superseded 2026-05-27 by the DSL/long-form parser bug fix (see "Three-form grammar; local disambiguation" above). The registry gate described here was removed: every named tag is long-form-eligible at the parser level, regardless of registry membership, and the registry no longer gates long-form admission — see "DSL registry purpose" below. The original (now-historical) decision read: long-form (`<name>...</name>`) is only valid for tags listed in the DSL registry; the parser checked the registry immediately after reading the tag name and fell through to short-form for non-registry names. This conflated long-form authoring with handler dispatch and is no longer how the parser works.*

- **Multi-word positionals: comma or space separated.** Multiple naked tokens in the attribute section each become separate entries in the `positional` array. Both spaces and commas (with optional surrounding whitespace) are valid separators. `<cite jones2001 smith2022>`, `<cite jones2001,smith2022>`, and `<cite jones2001, smith2022>` all produce `positional: ["jones2001", "smith2022"]`. Commas are never part of identifier values; they act purely as separators. The comma separator applies universally between all attribute types, not just positionals — `<fig #id, caption="...">` also works.

- **Positional tokens and id/keyword values use the permissive `identifier` rule.** Once a positional is detected (i.e., the token does not start with `#`, `.`, `+`, `-`, or `[`, and is not followed by `=`), reading continues until a structural delimiter (whitespace, `|`, `>`, `<`, `[`, `]`, `,`, `"`, `'`). The same character class applies to id values (after `#`) and unquoted keyword values (after `=`), except that an unquoted keyword value may *additionally* begin with `#` or `.` (e.g. `href=#section-2`, `href=.foo`) to match the quoted form, whereas id values and positionals may not (#291). This allows file paths (`puppy.jpg`), URLs with query strings (`https://example.com?q=value`), hyphenated identifiers (`my-file.jpg`), colon-prefixed ids (`fig:body-cross-section`), and numbers without quoting. The asymmetric `=` rule — excluded from `identifier_start`, allowed in `identifier_cont` — keeps keyword syntax (`key=value`) unambiguous while letting `=` appear freely inside identifier tokens. `src=my-photo.jpg` correctly parses as keyword `src` with value `my-photo.jpg`; `https://example.com?q=value` correctly parses as a single positional identifier.

- **`>` in content: rule B (tag-looking openers only).** The content scanner increments depth when it encounters `<` only if the immediately following character is an ASCII letter, a registered sigil character, or `/` (for `</closing>` tags). A `<` followed by anything else — space, digit, punctuation — is treated as literal and does **not** affect depth. This means `<figure | a < b>` works correctly (the `< ` does not increment depth, so the `>` closes the figure with content `a < b`). Bare `>` without a preceding tag-like `<` still closes the construct early — `<figure | 1 > 0>` gives content `1 ` — authors write `\>` (or `&gt;`) for a literal `>` in tag content. The whole content rule, with escapes, opaque spans and nested sigils, is stated under §"Closing rules — Short form".

- **Whitespace inside attribute brackets.** Allowed and ignored. Confirmed.

- **Attribute order.** Free, but if conflicting attributes are present (e.g., two `#id` attributes), the parser takes the last and may report a warning.

- **DSL registry purpose.** The registry is the handler-dispatch list for DSL tags (foreign-language tags interpreted by external processors). The default registry is listed above; users or downstream packages can extend it to add new DSL handlers. The registry does **not** gate parser-time long-form admission — every named tag is long-form-eligible at the parser level — so adding or removing a registry entry does not affect what authoring forms a tag supports; it only affects what handler the interpreter dispatches the tag's content to.

- **Tag name normalization.** The parser preserves case as written. Whether the interpreter normalizes is a downstream decision.

- **Content shape: homogeneous `Node[]` with text as a node type.** Named-tag content is always an array of child nodes after the recursive-content pass, never a bare string. Plain text in content becomes `{ type: 'text', value: '...' }`. This matches mdast and hast conventions and means downstream consumers (interpreter, JATS exporter, any future plugin) treat content uniformly without type-checking. (At the @enscribejs/enscribe/parser parser layer, a tag whose words are prose already holds the children the one reading made of them (`recursive-content-spec.md`, "A tag's words are read once"), and a tag whose words are kept as typed holds them as a string; the recursive-content plugin, which runs in the interpreter pipeline, applies the paragraph rule and reads what is still a string.)

- **`|` in short-form content: subsequent `|` characters are literal.** The "exactly one `|` per construct" rule means only the first `|` separates attributes from content. Any further `|` characters in the content section are stored as literal content; no escaping is needed. Example: `<aside | first | second>` produces `content: " first | second"`. A sign whose body is all content has no separating `|`: in a math sign, and in an inline code sign with a space after its back-tick, every `|` is literal (§"Short form").

## Open questions

Remaining open questions flagged for resolution as implementation proceeds.

- **Registered sigil characters in `identifier_start` position.** `$` and `` ` `` are registered sigil characters but are not currently excluded from `identifier_start` (the exclusion list covers `#` and `.` and `+`/`-` but not all registered sigils). This means `<figure $weird>` parses `$weird` as a positional. The behavior is consistent between spec and grammar; the design intent is unsettled. Revisit when identifier rules are next touched or when another sigil family is added.

- **No-`|` examples for `$` and `` ` `` sigils.** Examples 11–13 show only the `|` form for dollar and backtick sigils. The no-`|` form is supported and documented in prose; worked examples for it should be added to the Examples section when it is next touched.

(The earlier open question about `|` in short-form content — *"after the first `|` separator, subsequent `|` characters in content are treated as literal content"* — is settled and now appears as a Resolved Decision above.)

## Inline TeX shortcuts: `^{...}` and `_{...}`

Two short-form constructs sit alongside the tag shorthand, both for the common case of superscript and subscript in academic prose:

- `^{X}` is a superscript: `1^{st}`, `x^{2}`, `^{12}C`. The parser produces a `<sup>` element containing the brace contents (recursively parsed).
- `_{X}` is a subscript: `H_{2}O`, `x_{i}`. The parser produces a `<sub>` element containing the brace contents (recursively parsed).

**Braced form only.** Bare `^` or `_` not immediately followed by `{` is **ordinary literal text** — not a parse error. `snake_case`, `a^b`, URLs containing `^` or `_`, and similar everyday cases pass through untouched. Only `^{` and `_{` trigger a shortcut. This rule is the difference between a useful shortcut and an authoring hazard.

**Edge cases.** `^{}` (empty braces) and `^{abc` (unmatched opener with no closer) are parse errors — the syntax is well-defined only when the braces are matched and non-empty.

**Escapes.** `\^` and `\_` produce literal `^` and `_` (suppressing the shortcut even before a `{`); `\{` and `\}` produce literal braces. The four characters are in the enscribe-significant escape class, and each escape is read once, by the parse that reads the text as prose (see `escape-rules-spec.md`).

**One reading, where prose is read** (#799). A shortcut is read where the words around it are read as prose: in a paragraph by the parser's own tokenizer, and in a tag's pipe content or a heading sign's title by the same tokenizer, in the one reading of the file (`recursive-content-spec.md`, "A tag's words are read once"). The finder keeps a shortcut there as one piece of the tag's words, as it keeps an escape (#482, Q4), so the words on both sides of it are read together: `<note | see <i>H_{2}O</i>>` holds its italic, as `<note>see <i>H_{2}O</i></note>` does. The same shortcut works whether the author writes `<aside | H_{2}O>`, `<# H_{2}O #>` or `H_{2}O` in a bare paragraph. A `>` still ends a tag's pipe content inside an open `^{` (§"Closing rules — Short form"), and a sign's closer ends its title there; what is left open is an unterminated shortcut where the prose is read.

**One line.** A shortcut's braces close on the line they open, in a paragraph as in a tag's content or a sign's title: one whose `}` is on a later line is an unterminated shortcut (`syntax.js`, the shortcut tokenizer). Until #799 the grammar read a shortcut in pipe content across a line break; it is now read by the one rule.

## Coexistence with raw HTML

Enscribe's text-position (inline) tokenizers — for both named tags and sigil tags — run before remark-parse's built-in HTML inline tokenizer. This means `<tagname ...>` and `<$...$>`, `` <`...`> ``, `<#...#>` constructs appearing inside paragraphs are consumed by enscribe, not treated as raw HTML.

**What works:** Most common HTML inline tags happen to round-trip correctly. `<em | text>`, `<strong | text>`, `<a href="url" | link>` all parse correctly with enscribe syntax. For HTML-style `<a href="url">link</a>`, enscribe parses `<a href="url">` as an enscribe tag with no content (kwarg `href`, no `|`), and `link</a>` becomes trailing text including a raw closing tag. This is imperfect but usually harmless if authors use enscribe idioms.

**What doesn't work:**

- **HTML's switches written bare.** `<input type="checkbox" disabled>` — enscribe parses `disabled` as a positional, not as a switch. Use `+disabled` for an Enscribe switch instead.
- **Self-closing syntax.** `<br />`, `<img src="x" />` — the trailing `/>` is recognized as a self-closing marker. The parser emits a `selfClosing: true` flag on the AST node. The content field is `null`; no pipe content is allowed in self-closing form. Self-closing is valid for any named tag. Example: `<library src="refs.bib" />` → `{ tagname: 'library', selfClosing: true, kwargs: { src: 'refs.bib' } }`. The slash must be the last character before `>`, but for spaces or tabs on the same line (`<br / >`, #482), with no pipe. Technically, `<br/>` (no space before `/`) is also valid. The lookahead that recognizes self-closing is precise: a bare `/` positional is still accepted when it is not in the `/ >` position — e.g., `<tag /path>` parses `positional: ['/path']` without `selfClosing: true`.
- **Closing tags as standalone constructs.** `</em>` starts with `</`. The enscribe tokenizer rejects this (requires an alpha char after `<`, not `/`), so the built-in HTML tokenizer handles it, producing a raw `html` node. What that node becomes is decided by the interpreter (next paragraph): a closing tag for a vocabulary element (`</em>`) passes through; a closing tag for a non-vocabulary tag (`</glurp>`) is escaped to literal text.

**Interpreter-level resolution of raw HTML.** The notes above describe what the
*parser* claims; the *interpreter* then decides what each author-written raw
`html` node becomes (the `html` handler in `interpret-plugin.js`; see
`interpreter.md` §4.1). A tag **in the vocabulary** passes through as HTML; a
**non-vocabulary** tag (`<div>`, `<glurp>`, a stray `</glurp>`) is **escaped to
literal text** — there is no HTML passthrough for tags enscribe does not
recognize; and an **HTML comment** (`<!-- … -->`) is **stripped** from the
output entirely. An unrecognized opening tag that enscribe *did* tokenize
(e.g. `<glurp>`) is likewise escaped to literal text by the unknown-tag
fallback, rather than rendering an error or a placeholder span.

**Guidance for authors:** Use enscribe shorthand for semantic markup. Because
non-vocabulary tags now display literally rather than passing through, an
author who types unsupported raw HTML simply sees it as text; raw HTML for a
*vocabulary* element still works.

## Markdown links and images are not read

Enscribe does not read Markdown's link syntax, in any register. A bracket link
`[text](url)`, an image `![alt](url)`, a reference link `[text][label]` and a
definition line `[label]: url` are ordinary text: their characters show as
typed, and what stands in them is read as any text is. Emphasis in them is
emphasis, an address in them is a link (`idioms.md`, "An address in text is a
link"), and a `<` in them starts a tag (ruled 2026-12-08). The link form is the
`<a>` tag, whose target is its first positional argument —
`<a https://example.com | text>` — or the `href=` kwarg; images are `<fig>` /
`<figure>`. The reader's constructs for this syntax (micromark's
`labelStartLink`, `labelStartImage`, `labelEnd` and `definition`) are switched
off, so a bracket never changes how the text around it is read: an address
inside `[…]` is a link like an address anywhere. (GFM footnotes, `[^1]` and
`[^1]: body`, are read, and the gate prints them as typed: `idioms.md`.)

## What this enables

The parser has a clear target: a micromark extension recognizes the syntax above and produces the structured nodes described; a remark plugin wraps it and emits mdast nodes. The interpreter consumes those nodes against a per-tag vocabulary schema, turning generic `enscribeTag` nodes into specific HTML. New tags are added by registering vocabulary entries, never by modifying the parser.
