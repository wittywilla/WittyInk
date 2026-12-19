# WittyInk

The study and handwriting toolkit behind WittyEbook, WittyPDF and WittyComics. You don't open it on its own: the readers use it, in [WittyMediaServer](https://github.com/wittywilla/WittyMediaServer) and in the [WittyReader](https://github.com/wittywilla/WittyReader) app.

It's a module of WittyMediaServer ([wittymediaserver.com](https://wittymediaserver.com)), on module API 7, and also the source of a library the readers bundle into their views.

<!-- pictures -->

![A book open in the reader that WittyInk adds notes and highlights to](docs/images/reader-epub.webp)

<sub>WittyEbook, which takes its study tools from here. Text and cover from [Standard Ebooks](https://standardebooks.org/), [CC0](https://creativecommons.org/publicdomain/zero/1.0/).</sub>

<!-- /pictures -->

## What it does

- **Highlights in any colour,** and you can name what each colour means. The names show in filters and exports.
- **A notes panel:** every highlight, note, bookmark and handwritten page, filtered by kind, colour or text.
- **Definitions and citations,** with citations in the form *"quote" (Author, Title (Year), p. 12)*.
- **Markdown export** of all your notes, grouped by chapter or page.
- **A pen with pressure:** pen, pencil, highlighter and eraser. The pen's eraser end and side button erase, and fingers turn pages once a pen has touched the screen.
- **Undo and redo** with Ctrl+Z and Ctrl+Y, for highlights and handwriting.
- **The reader host adapter:** `adaptHost` gives a reader view one host for its annotations, settings and definitions, which are routes of the reader module itself.
- **One setting for every reader:** how your pen behaves and what each highlight colour means are set once (Settings, Modules, WittyInk, Reading) and follow you into WittyEbook, WittyComics and WittyPDF.
- **The books library page:** what you are reading, then every book, series and author, narrowed to books, PDFs or comics.

How to use it is in **Help** inside WittyMediaServer: see Books, PDFs and comics.

## How to get it

An admin adds it from the module store inside WittyMediaServer: **Settings → Module store**, then **Browse**, then **Install** beside WittyInk. The store brings it on its own when you add a reader.

The range this version fits is in `witty.json`: WittyMediaServer 0.10.0-alpha, module API 7. The readers list the `reader.ink` feature as optional, so they open books without WittyInk too, but then keep the pen's choices on each reader's own device.

## What it needs

Nothing runs while nobody reads: the module's one program starts when a reader asks for your pen settings and stops half a minute later. The kit needs React 18 or newer, which the reader provides.

## Building and testing

You need Rust 1.95 or newer and Node.js 22 or newer.

```bash
cargo fmt --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
npm test
```

```bash
cargo install --git https://github.com/wittywilla/WittyModule --branch sdk/witty-0.10 witty-cli --locked
witty check --strict
witty test
```

`npm test` checks the kit's logic (the host adapter, handwriting maths, preferences, undo, notes, focus) and that `witty.json`, `settings.json`, `screens.json` and the `reader.ink` contract agree. What became what in the move from 0.9, the decision on where the shared settings live, and the routes every reader module has are in [docs/RUST-PORT.md](docs/RUST-PORT.md). The guide for developers is in [wiki/](wiki/Home.md).

To use the kit in a reader, depend on it by git tag and build the reader's host with `adaptHost(witty, await readerHost(witty))`, then wrap the reader in `HostContext.Provider`.

## In every app: its screens

`screens.json` is the module's screens file: a books library (Continue reading, a finder, then Books with filters for format and reading state, Series and Authors), the Books page, a book's page and two rows for the page editor's gallery. They are made of the server's own sources, so every app draws them the same, a television too. The Reading settings are in `settings.json`.

## Licence

GNU Affero General Public License v3.0 (or later): see [LICENSE](LICENSE) and [NOTICE](NOTICE). If you redistribute it or build on it, please keep the NOTICE attribution.

WittyInk is part of the WittyMediaServer project: [server repository](https://github.com/wittywilla/WittyMediaServer), [wittymediaserver.com](https://wittymediaserver.com).


<!-- module-kit -->
## Releasing

A version tag builds the program for every platform, signs the checksum list, and publishes a release that servers can install.

Versions move in small steps as work lands. `witty bump` raises it
everywhere it is written (add `-part minor` for a bigger step). A bump isn't a release: nothing is
tagged or published until you tag it. CI fails when code changed since the last tag and the version
didn't, because tags never move.

To release:

1. Check that `version` in `witty.json` is the one to publish, with the bump committed.
2. Tag that commit and push the tag: `git tag vX.Y.Z`, then `git push origin vX.Y.Z`. A tag with a
   suffix, such as `v1.2.0-beta`, is published as a prerelease.
3. Watch the *Actions* tab. The signing step uses the `WMS_SIGNING_KEY` secret of the `release` environment, and nothing is published without it.

To take a version back, run the *withdraw* workflow from the *Actions* tab. It adds the version to a signed list on the release tagged `withdrawals`, which servers read.

Licensed under AGPL-3.0-or-later: see [LICENSE](LICENSE) and [NOTICE](NOTICE).
<!-- /module-kit -->

## Legal

WittyInk is an independent open-source project. It isn't associated with, sponsored by or endorsed
by any publisher, rights holder, service or other media software project. It doesn't provide or
check the books you open with it. Any third-party names here only describe what it works with, and
belong to their owners. It's provided “as is”, with no warranty; see [LICENSE](LICENSE). Local law
applies to how you use it. This isn't legal advice.
