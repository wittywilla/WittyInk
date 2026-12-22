# WittyInk

The study and handwriting tools that WittyEbook, WittyPDF and WittyComics share: highlights, notes, bookmarks, citations, definitions and a pen with pressure. It is a module of [WittyMediaServer](https://github.com/wittywilla/WittyMediaServer), with the books library's pages, a page of all your notes, and one setting for the pen and the highlight colours in every reader.

The Rust version (0.10, module API 7) is in the making on the `testing` branch. It is built but not tested yet, so expect rough edges.

| Where | What |
|---|---|
| `kit/` | The TypeScript the readers build into their views |
| `crates/witty-ink` | Notes, places, filters, Markdown and the file of notes as a plain library, with no server in it |
| `crates/wittyink` | The module's own small program |
| [docs/FORMAT.md](docs/FORMAT.md) | The file of notes, the same for the server and for apps |
| [docs/RUST-PORT.md](docs/RUST-PORT.md) | The routes and calls between WittyInk and the readers |

## Licence

GNU Affero General Public License v3.0 (or later): see [LICENSE](LICENSE) and [NOTICE](NOTICE). If you redistribute it or build on it, please keep the NOTICE attribution.

## Legal

WittyInk is an independent open-source project. It isn't associated with, sponsored by or endorsed
by any publisher, rights holder, service or other media software project. It doesn't provide or
check the books you open with it. Any third-party names here only describe what it works with, and
belong to their owners. It's provided “as is”, with no warranty; see [LICENSE](LICENSE). Local law
applies to how you use it. This isn't legal advice.
