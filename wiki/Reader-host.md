# Reader host

A Witty reader view talks to the server only through the view bridge (`witty.js`, the SDK's `sdk/ts/bridge.js`). The SDK's
`readerHost(witty)` (`sdk/ts/reader.js`) builds from it the book's side of a host: `key`, `book`, `format`, `start`, `saveProgress`, the
PDF's file address, a comic's pages, an EPUB's chapters and search. WittyInk's `adaptHost` adds what the reader module keeps for itself.

```ts
import { connect } from './witty.js'
import { readerHost } from './witty-reader.js'
import { adaptHost, HostContext } from '@wittywilla/wittyink'

const witty = await connect()
const host = await adaptHost(witty, await readerHost(witty))
// <HostContext.Provider value={host}> ... </HostContext.Provider>
```

## What the adapter adds

| Field | What it is |
|---|---|
| `annotations` | `list`, `add`, `update`, `remove`: calls of the reader module's own routes (`witty.call`, by operation id). |
| `settings` | `get()` answers at once, from what was read when the host was made; `save(values)` merges and sends it. One object: the reader's own choices and the study tools' (handwriting, what each colour means). |
| `define` | Only there when the module has a dictionary. |
| `local` | What the kit keeps on this device for this person: `get('ink' \| 'labels')`, `set(key, value)`. |
| `copy(text)`, `open(url)` | Copy to the clipboard and open an address outside the app. Answer `false` until the bridge has `witty.copy` and `witty.open`. |
| `save(file)` | Saves a file the person asked for (notes as Markdown), through `witty.save`. |

## The routes every reader module has

| Operation id (`OP`) | Route | Request | Answer |
|---|---|---|---|
| `listAnnotations` | `GET /reader/{item}/annotations` | | `{ annotations }` |
| `addAnnotation` | `POST /reader/{item}/annotations` | the annotation without `id` and `created` | `{ annotation }` |
| `updateAnnotation` | `PUT /reader/{item}/annotations/{id}` | the fields to change | `{}` |
| `removeAnnotation` | `DELETE /reader/{item}/annotations/{id}` | | `{}` |
| `getReaderSettings` | `GET /reader/settings` | | `{ values, define? }` |
| `putReaderSettings` | `PUT /reader/settings` | `{ values }` | `{ values }` |
| `define` | `GET /reader/define?word=` | | `{ definitions }` |

The reader module merges WittyInk's choices into `/reader/settings` through the shared feature `reader.ink` (see `docs/RUST-PORT.md`).

## Positions

`start` and `saveProgress` use one number whose meaning depends on the reader:

- **WittyEbook:** chapter index plus how far into the chapter's *text* (0 to 1). `total` is the number of chapters.
- **WittyPDF:** page index plus how far down the page. `total` is the page count.
- **WittyComics:** the page index. `total` is the page count.

## Annotations

An `Ann` is a bookmark, highlight or handwritten stroke: `id`, `kind` (`bookmark`, `highlight`, `ink`), `chapter` (a chapter or a
page, 0-based), `pos`, `quote`, `prefix`, `suffix`, `color` (`yellow`, `green`, `blue`, `pink` or `#rrggbb`), `note`, `data` and `created`
(Unix seconds). Treat `data` as opaque: highlights in WittyPDF hold the boxes they cover, ink holds the stroke as JSON `{ t, w, o, a, pts }`
with `pts` a flat `[x, y, pressure, ...]` list. A stroke is at most 256 KB.
