# The Rust port (module API 7)

WittyInk 0.5 was a module API 6 package of TypeScript the readers imported (`module.json`, `integration.json`,
`sdui.json`, a web bundle built by the Go kit). On module API 7 it is two things in one repository:

1. **The kit**: TypeScript source in `kit/` that WittyEbook, WittyComics and WittyPDF bundle into their reader views at build
   time, by git tag as an npm dependency (`@wittywilla/wittyink`, as in 0.9). It is not part of the package a server installs.
2. **The module** (`witty.json`): the books library page as SDUI 9 screens, the person settings for handwriting and highlight
   meanings, and one small Rust program that answers the `reader.ink` shared feature, so those settings are the same in every reader, and draws the notes page.

`module.json`, `integration.json`, `sdui.json`, `sdui/kit`, `shelf.tsx`, `shelf.css`, `shelfsort.ts` and the Go-kit nightly workflow are gone.
Nothing in the 0.9 shape is kept for compatibility.

## Where the shared study-tool settings live: a shared feature (a), not each reader's settings (b)

In 0.9 one profile setting (pen pressure, only a pen draws, a pen writes at once, highlighter makes highlights, what each of four
colours means) covered every reader, because the host kept it. On API 7 a reader view reads only its own module's settings
(`witty.settings`, `/reader/settings`), and one module cannot read another's. Two ways to keep one setting:

- **(a) a feature contract**, `reader.ink` (`schemas/reader.ink.json`, version 1.0.0), answered by WittyInk's on-demand process. The
  person's values are WittyInk's own `x-witty-scope: person` settings (`settings.json`, Settings, Modules, WittyInk, Reading). A
  reader module's `GET /reader/settings` merges them in with `witty_ink::fetch`, and its `PUT /reader/settings` sends the study-tool
  keys on with `witty_ink::store` and keeps the rest itself.
- **(b)** the same eight settings in each reader's own settings, defaults from the kit.

**Chosen: (a).** It keeps 0.9's behaviour (set once, every reader follows, whichever of Ebook, Comics or PDF is open), the settings
page is the host's native one with the host's own validation, and the readers' stored data holds none of it (so a backup, an export or a
`user.deleted` of a reader forgets nothing of WittyInk's, and the reverse). With (b) a person would set the pen three times and the
three would drift apart, which is the first thing 0.9 users would call a regression.

**Idle cost is nothing.** WittyInk has no `run: always` process. `main` is `on-demand` with `idleStop` 30 s, 16 MB and 0.1 CPU
(`witty test` at SDK `ac2013e` measured 1.7 MB idle, 1.8 MB at most, of 16 MB, 0 ms of CPU to start and 0.00% of a core idle), it starts when a reader opens a book (one `get`, answered from the
host's own settings call) or a person changes a pen setting (one `put`), and stops half a minute later. For the notes page it also starts when somebody opens that page (up to 96 MB, for a
person with very many strokes to save). It keeps no data of its own
(no `data` capability, no database, no backup part). WittyInk's process never calls the network, a file or a library.

**If WittyInk is not installed**, the readers list the feature as `optional: true`: `fetch` answers nothing and the readers show their
own settings; `store` drops the study-tool keys. The kit then keeps the pen's tools on the device (`witty.storage`) and the behaviour
at its defaults. A reader module never fails to open a book for lack of WittyInk.

If the owner prefers (b) later it is a small change: the eight keys move into each reader's `settings.json`, `witty_ink::split` stops
being used, and the contract is deleted. The kit does not change, because it only ever sees `/reader/settings`.

### What a reader module does (Ebook, Comics, PDF)

- `witty.json`: `permissions` gets `{"capability": "features.use", "features": ["reader.ink"], "why": "..."}` and
  `"uses": [{"name": "reader.ink", "range": ">=1.0.0 <2.0.0", "optional": true}]`.
- `Cargo.toml`: `witty-ink = { git = "https://github.com/wittywilla/WittyInk", rev = "<sha>" }` (crate `witty-ink`; pin the rev like the SDK).
- `GET /reader/settings` (`getReaderSettings`): `{ values: <own stored> + witty_ink::fetch(&features), define: <module has a dictionary>, files: <module has the two routes for files of notes> }`.
- `features` is the reader's own `witty_ink::Features`: one call to the host's `call_feature`, and which failure means that nobody
  provides the feature (404). The crate itself has no SDK in it, so a reader app uses it too.
- `PUT /reader/settings` (`putReaderSettings`): `let (ink, own) = witty_ink::split(values)`; keep `own` (16 KB limit); `witty_ink::store(&features, &ink)`;
  answer the merged values. A refused value (400 from the feature) is passed on as the reader's own 400.

## The kit's routes: operation ids every reader module uses

Exported as `OP` from `kit/host.ts`; `adaptHost(witty, await readerHost(witty))` returns the host the reader components use.
The SDK's `readerHost` still supplies the book, progress, pages, chapters and file; the kit replaces annotations, settings and
define (the host bridge is losing `reader.annotations/settings/define`), and adds `copy`, `open`, `save` and `local`.

| Operation id | Route | Request | Answer |
|---|---|---|---|
| `listAnnotations` | `GET /reader/{item}/annotations` | | `{ annotations: Ann[] }` |
| `addAnnotation` | `POST /reader/{item}/annotations` | the annotation without `id` and `created` | `{ annotation: Ann }` |
| `updateAnnotation` | `PUT /reader/{item}/annotations/{id}` | the fields to change (no `id`, `kind`, `created`) | `{}` |
| `removeAnnotation` | `DELETE /reader/{item}/annotations/{id}` | | `{}` |
| `getReaderSettings` | `GET /reader/settings` | | `{ values, define? }` (`define: true` when the module has a dictionary, `files: true` when it answers the last two) |
| `putReaderSettings` | `PUT /reader/settings` | `{ values }` (at most 16 KB) | `{ values }` |
| `define` | `GET /reader/define?word=` | | `{ definitions: Definition[] }` |
| `saveNotesFile` | `GET /reader/{item}/notes.json` | | the file of `docs/FORMAT.md`, for this book |
| `addNotesFile` | `POST /reader/{item}/notes.json` | such a file (at most 16 MB) | `{ added: number }` |

Limits are the reader module's (20000 annotations per person and book, 256 KB of ink data, 16 KB of settings; the kit checks the 16 KB
before it sends). `copy`, `open` and `save` are the bridge's `witty.copy`, `witty.open` and `witty.save`; `copy` and `open` answer
`false` when the app can't, or for an address that isn't on the web or a mail address.

## Names: 0.9 to 0.10

| 0.9 | 0.10 |
|---|---|
| `host.tsx` `ReaderHost`, `HostContext`, `useHost` | `kit/host.ts` `ReaderHost`, `adaptHost`, `OP`; `kit/context.ts` `HostContext`, `useHost` |
| `ReaderHost.settings.get(module)` / `save(module, values)` | `settings.get()` / `save(values)`: one object, `/reader/settings` |
| `localStorage` (`wms.ink`, `wms.reader.labels`) | `host.local` (`witty.storage`, keys `ink`, `labels`) |
| `ink.tsx` maths: `pressureScale`, `pointPressure`, `curve`, `centerline`, `outline`, `hits` | `kit/inkmath.ts` (no React); `kit/inkprefs.ts`: `readInk`, `toKept`, `inkSettingsOf` |
| `tools.tsx` undo stacks in `useAnnotations` | `kit/history.ts` `UndoHistory` |
| `tools.tsx` `useColorLabels` logic | `kit/labels.ts` `readLabels`, `withLabel` |
| `tools.tsx` `cite`, `exportNotes` (a blob download) | `kit/notes.ts` `cite`, `notesMarkdown`; `exportNotes(host, ...)` saves with `witty.save` |
| `navigator.clipboard`, `<a href>` to the dictionary site | `host.copy`, `host.open` |
| `focus.ts`, `settings.ts`, `icons.tsx`, `reader.css` | `kit/` (same code; `INK_SETTING_KEYS` added) |
| `kit.css` dark palette | `kit/kit.css` on the view tokens (`--surface`, `--text`, ...); no theme scope |
| `shelf.tsx`, `shelfsort.ts`, view `wittyink.bookshelf` | `screens.json` page `wittyink-library` (host sources `books`, `bookSeries`, `bookAuthors`) |
| `sdui.json` pages, presets, navigation | `screens.json` |
| `sdui.json` settings rows | `settings.json` (person scope, page "Reading") |
| (the host kept the profile setting) | `reader.ink` contract, `crates/witty-ink`, `crates/wittyink` |

## The books library page

`screens.json` replaces the web view with host sources, so every app draws it the same, a television included (INK-063: a view is
used only if the catalogue can't do it; here it can). The page `wittyink-library` (match `libraryKind: books`):

- **Continue reading**: a Shelf of the `continueWatching` source (`media: read`), book cards with progress.
- **Find**: a SearchBox, which opens the search page.
- **Books** tab: a FilterBar (format: books, PDFs, comics; reading state: reading, finished, not started; sort: title, recently added) over one
  Grid of the `books` source with `filterable: true`. An empty library says why, with a Scan button for administrators only.
- **Series** tab: a Shelf per series (`repeat over bookSeries`), each in the series' own order.
- **Authors** tab: a Shelf per author (`repeat over bookAuthors`, `sort: series`).

The page `wittyink-books` (kind `books`, in the menu on a server with a books library), the detail page for a book (now with its
Formats from the `formats` source) and the two page-editor presets are 0.9's. No web view: the grid is not a fallback, it is the page.

**Gaps (named for the SDK/catalogue):** the FilterBar's `sorts` take `title, added, newest, oldest, rating, shuffle` only, so the
bookshelf cannot sort the Books grid by author or year as 0.9's did (an author is reached through the Authors tab, which lists
authors in order); and a SearchBox on a library page opens the search page rather than narrowing the shelf as you type.

## The notes page

`wittyink-notes` ("Your notes", in the menu with a books library) shows what the person marked and wrote in every reader. WittyInk keeps
none of it: each reader module offers its notes as a shared feature (`notes.ebook`, `notes.comic`, `notes.pdf`, one contract, described
in [FORMAT.md](FORMAT.md)), and all three are optional, so a reader that isn't installed is simply not on the page. The calls are made as
the person who looks, and each reader decides itself what that person may see. The page is catalogue parts only: tabs with a search box
and a list each, lists of books and colours that open the page narrowed (its address carries `item`, `name` and `of`), downloads
(`GET /notes.json`, `GET /notes.md`) and an upload button, which an app without files leaves out.

A file is never short without a word: when a reader that is there can't answer, saving fails; the page itself shows what there is.

## Tests: 0.9 to 0.10 (52 in `npm test`, one of them skipped without `WITTY_SDK`; 11 in cargo)

| 0.9 | 0.10 |
|---|---|
| `tests/focus.test.mjs` | same, `tests/focus.test.mjs` |
| `tests/shelf.test.mjs` (the shelf's order, filters and groups) | the host's `books` source sorts and groups now; `tests/module.test.mjs` checks the page asks for them (format, reading, title, added, series, author) |
| | `tests/adapter.test.mjs` (10): operation ids, annotations, settings read/merge/queue/16 KB, define only with a dictionary, local keys, copy/open/save |
| | `tests/inkmath.test.mjs` (6), `tests/inkprefs.test.mjs` (6), `tests/history.test.mjs` (3), `tests/labels.test.mjs` (4), `tests/notes.test.mjs` (3), `tests/settings.test.mjs` (5) |
| | `tests/module.test.mjs` (11, one of them runs only with `WITTY_SDK=<WittyModule checkout>`, the catalogue): manifest, settings, contract, page structure |
| | `crates/witty-ink` `tests` (8): keys and defaults equal `settings.json`, the contract equals the manifest and its examples are what the code answers, `clean` all-or-nothing, `split`, `fetch`/`store` answers |
| | `crates/wittyink` `tests` (3): what a `put` may ask, refusal whole, manifest agrees |
| | `witty check --strict` and `witty test` on the build machine: the program starts, idles at 1.7 MB and 0.00% of a core, and answers every example of the contract (`get`; `put` with nobody to keep it for, 403 WM4003: `witty test` calls with no person and an example must fit the request schema, so a successful `put` and a refused value (400) are covered by the Rust tests instead) |

## Not built here, and why

- The React components (`InkBar`, `NotesPanel`, `SelectionBar`, `Sheet`, ...) are drawn in a real browser by `scripts/browser.mjs` (`npm run browser`, needs Chrome: set `CHROME`); each reader's own browser check still draws them in the book.
- `book: true` and the book routes are the readers' (Ebook, Comics), not WittyInk's: WittyInk reads no book.
- Read aloud is the readers' (`speechSynthesis`), reached through the `onRead` prop of the kit's selection bar.

## Beyond the port (0.10 improvements)

- **Browser tests for the kit's UI** (`scripts/browser.mjs`, `tests/browser/harness.tsx`): InkBar, Sheet, NotesPanel and SelectionBar are drawn in headless Chrome over a made-up reader host and used with real key presses: roles and names, tool choice, the settings, Tab kept inside a panel, Escape, focus given back, 250 notes drawn a hundred at a time, delete buttons that name their note, the selection bar's buttons and keys.
- **Colours in words** (`kit/colornames.ts`, `tests/colornames.test.mjs`): "dark blue", not "#0a2a7a", in every swatch's name and tooltip, for any colour the person picks.
- **Arrow keys in toolbars** (`kit/roving.ts`, `tests/roving.test.mjs`): the ink bar and the selection bar; Escape closes a pop-up and gives focus back; Sheet closes on Escape and keeps Tab inside; the definition and highlight pop-ups close on Escape.
- **Long books:** the notes panel draws 100 notes and a "Show more" button; filtering starts again from the first hundred; the count is in a live region.
- `release` builds use `opt-level = 3`.

Removed with the rule that 0.10 reads nothing of 0.9: the test that no 0.9 file is left. The kit holds no code that reads 0.9 data (its device keys `ink` and `labels` are 0.10's own).

Gaps in the host or SDK, not worked around: the FilterBar's `sorts` have no author or year; a SearchBox on a library page opens the search page and does not narrow the shelf in place; `witty test` calls a feature's examples with no person, so a successful `put` of `reader.ink` is covered by Rust tests only.
