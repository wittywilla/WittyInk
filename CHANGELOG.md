# Changelog

What changed in WittyInk, newest first. What changed before it had a repository of its own is in the
[WittyMediaServer changelog](https://github.com/wittywilla/WittyMediaServer/blob/master/CHANGELOG.md).

## Unreleased

- **Your notes and Books say what they are for**, sit under More instead of beside each reader's own entry, and Books says how to start when there is no library.

## 0.6.0-alpha

### What's new

- Buttons, chips and segmented controls take the look's button corner.
- **Made for WittyMediaServer 0.10, module API 7.** `witty.json`, `screens.json` and `settings.json` replace `module.json`, `integration.json` and `sdui.json`; a Rust program (on demand, 16 MB, stopped half a minute after the last call) answers the new `reader.ink` shared feature.
- **One handwriting and highlight setting for every reader.** The pen's behavior and what each highlight color means are WittyInk's person settings, and the readers merge them into their own reader settings through `reader.ink` (`crates/witty-ink` is what a reader module links). `docs/RUST-PORT.md` says why this and not a copy in each reader.
- **Your notes, on one page.** Highlights, notes, bookmarks and handwriting from every reader that is installed: tabs by kind and for what has a note, a search, a list of books and one of colors, and a way to remove one.
- **Notes as a file, out and back in.** Save them as Markdown to read, or as a file that any of the readers or a reader app takes back, with handwriting and places. It finds the same book by its content, or the only copy with its title, and adds nothing twice. `docs/FORMAT.md` describes the file.
- **In a reader, the notes panel** also narrows by chapter or page, and has the same ways to save and bring back.
- **The books library is screens, not a web view.** Continue reading, a finder that narrows the shelf as you type, Books (filters for format and reading state, order by title, author, when added or year), Series and Authors, drawn by every app the same.

### Changed

- The kit is source the readers bundle, in `kit/`: `adaptHost` builds the reader host from the SDK's `readerHost` and sends annotations, settings and definitions to the reader module's own routes (`OP`: `listAnnotations`, `addAnnotation`, `updateAnnotation`, `removeAnnotation`, `getReaderSettings`, `putReaderSettings`, `define`). Copying and opening a link use `witty.copy` and `witty.open`; Export notes saves through `witty.save`.
- What a reader keeps on the device (pen tools, color meanings) goes through the bridge's storage, not `localStorage`.
- The kit's colors come from the view tokens the bridge sets; there is no theme scope.
- **The kit's looks are the app's own throughout:** colors, spaces, sizes and text come from the shared tokens, with states for hover, focus, press, off, loading, empty and failed, 44 pixel targets (56 on a TV), right-to-left, text at 200% and less motion. `--rd-*` is gone; `useAnnotations` also gives `state`, and `NotesPanel` takes `state` and `retry`. `roveKey` is exported, `IconDown` is new, and TypeScript 7 finds the styles through `kit/css.d.ts`.
- Handwriting math, handwriting preferences, undo history, color meanings and the notes' Markdown are plain modules with tests.

- `crates/witty-ink` is a plain library with no SDK in it, for a reader module and a reader app alike: settings, notes, places, filters, the file of notes, Markdown. `fetch` and `store` take a small trait (`Features`) the caller fills in, in place of the SDK's client.
- "Copied with citation" shows only when the text was copied.

### Removed

- The bookshelf view (`shelf.tsx`, `shelf.css`, `shelfsort.ts`), the Go kit's workflows and the 0.9 manifest files.

## 0.5.0

### What's new

- **Made for WittyMediaServer 0.9.** Module API 6, built with WittyModule 0.6.0, for servers 0.9.0-alpha to 0.9.x. Servers 0.8.x keep the 0.4.x line.

### Changed and fixed

- **A reader's panel takes focus when it opens, and gives it back when it closes** (#16), in every reader that uses WittyInk: Contents starts on the chapter being read, the display settings on the choice in use, Search on its box; closing any of them (Search too, which used to drop focus to the page) returns to the button that opened it. A keyboard or TV remote never has to find its way into the panel or back.
- **In TV mode** the panel's close button doesn't name the Esc key.
- **Colour meanings saved by the first e-reader release are no longer read** (#18): only this reader's own saved meanings and the profile's settings count.
- **The page slider shows a focus ring** when it is reached with Tab or a remote, like every other control (#20). Before, only its thumb glowed faintly. On a TV it is a 48-high target, like every control there.

### Developer notes

- `focus.ts` (`panelFocus`) picks what a panel focuses; tested in `tests/focus.test.mjs`. `Sheet` records who opened it while it first draws, since a field in it may take focus before effects run.

## 0.4.2

- The README's pictures are retaken from WittyMediaServer 0.8.0-alpha.

## 0.4.1

- The first release on module API 5. The tag v0.4.0 was made before these build changes and was never published.

- Built on WittyModule 0.5.4 and module API 5: its workflows and SDUI kit are WittyModule 0.5.4's.
- **WittyInk 0.4.0: module API 5.** It carries `integration.json` (no hooks of its own: it is the kit the readers share, which the app loads before any reader that claims a format with the readers hook). Its exports, the bookshelf view and its pages are unchanged.
- Built with WittyModule's one builder (`kit/web/build-bundle.mjs`, Vite 8); this repository's own copy of the builder is gone.
- **Settings in every app's Settings, under Modules** (`sdui.json`, each profile's own): handwriting (pen pressure, only a pen draws, a pen writes straight away, highlighter over text) and what each highlight colour means. `ReaderHost.settings` (optional) gives a reader the profile's settings of any module and saves changes made in the reader; `settingEnum`, `settingInt`, `settingBool` and `laterSaver` help read and save them.
- **A book's own page** (`wittyink-book`, for every book, PDF and comic): its cover and details, Read, Continue reading or Read again, Download and Share, and more like it.
- The bookshelf filters by **Reading** and **Finished**, as well as by kind.
- **Readers can report what goes wrong:** `ReaderHost` has an optional `report(level, message, detail)`, so a reader's failures reach the app's log (WittyMediaServer's server log). Fixed messages only, never anything from the book or a token; hosts without it still work.
- **Module API 4**, for WittyMediaServer 0.8.0-alpha and later: the module carries its own server-driven UI in `sdui.json`, which `wittymodule pack` puts in every archive.
- **Its own server-driven pages** (`sdui.json`): the page of every books library and the Books page, made of the server's catalogue so every app draws them. On the web and desktop apps a books library shows the new **bookshelf** (`wittyink.bookshelf`, `shelf.tsx`): Books, Series and Authors, sorted by title, author, date added or year, narrowed to books, PDFs or comics, with a quick find and how far you are; televisions and phones get every cover in a grid. Series are grouped from the books themselves.
- **WittyInk 0.3.0:** Fits WittyMediaServer 0.8.x.

- Module API 3 and WittyMediaServer 0.6.0-alpha: this is how a server gets it now, with no copy compiled in.
- The host can tell a PDF reader where pdf.js's decoders are.
- WittyInk is now a project of its own, developed and released from this repository.
