# Library pages and the bookshelf

WittyInk carries the pages a WittyMediaServer shows for books, in its own `screens.json`. They are made of the server's own sources, so
every app draws them the same, a television included.

| Page | What it shows |
|---|---|
| A books library (`wittyink-library`) | **Continue reading**, a finder, then the **bookshelf**. |
| Books (`wittyink-books`) | **Continue reading**, then what's new in each books and audiobooks library. |
| A book (`wittyink-book`) | Its cover and details, Read or Continue reading, the formats it is in, then more like it. |

An administrator can change any of them in **Settings → Pages**, or replace one with a page of their own; the page editor's gallery also has
**Continue reading** and **New books in each library**.

## The bookshelf

- **Books, Series and Authors.** A series opens in its own order; an author's books go by series, then number. Books with no series
  or author are grouped last.
- **Format** narrows the shelf to books, PDFs or comics, and **Reading** to what you are reading, have finished or have not started.
- **Order** by title or by when it was added.
- **Find** opens the search page.
- Each cover shows how far you are and a tick when you have finished.

The server asks for the books with your own access, so a profile's limits apply to it as to everything else.

## For developers

The page is `screens.json` (`wittyink-library`); `tests/module.test.mjs` checks its structure, and `witty check --strict` checks it against
the catalogue. Sorting and grouping are the server's `books` source, with its `bookSeries` and `bookAuthors` lists.
