# The file of notes

One file holds what a person keeps on their books: highlights and notes, bookmarks, handwriting, and how far they have read. It is
the same everywhere: WittyInk's "Your notes" page, the readers (WittyEbook, WittyComics, WittyPDF) and a reader app with no server all
write it and read it. The code is the Rust crate `witty-ink` (`crates/witty-ink/src/file.rs`), which needs no server and no SDK.

The file is JSON in UTF-8, named `<title> - notes.json` for one book and `notes.json` for several.

```json
{
  "format": "witty-notes",
  "version": 1,
  "saved": 1790000000,
  "meanings": { "yellow": "Definition" },
  "books": [
    {
      "title": "A Made-up Book",
      "author": "Nobody Real",
      "year": 2024,
      "format": "pdf",
      "fingerprint": { "sha256": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08", "size": 48213 },
      "place": { "position": 12.4, "total": 80, "done": false, "at": 1790000000 },
      "notes": [
        {
          "kind": "highlight", "chapter": 3, "pos": 3.25,
          "quote": "the marked words", "prefix": "a little before ", "suffix": " a little after",
          "color": "yellow", "note": "What I think of it", "created": 1789990000
        }
      ]
    }
  ]
}
```

## The file

| Field | What it is |
|---|---|
| `format` | Always `witty-notes`. A file that says anything else isn't read. |
| `version` | `1`. A file with a higher number was saved by a newer version and is refused with that reason, never read in part. |
| `saved` | When it was saved. Every time in the file is in Unix seconds. |
| `meanings` | What a highlight colour means to the person, by the colour's name (`yellow`, `green`, `blue`, `pink`), at most 40 characters. Left out when there are none. |
| `books` | The books, at most 10,000. |

## A book

| Field | What it is |
|---|---|
| `title`, `author`, `year` | As the library or the book's file names it. Only `title` is always there. |
| `format` | `epub`, `pdf`, `cbz` and so on: which reader it belongs to, and whether a chapter is called a page. |
| `fingerprint` | Which copy of the book it is: SHA-256 of the whole file (`sha256`, 64 lower-case hexadecimal digits) and its `size` in bytes. Left out when it isn't known. |
| `place` | How far the person is: `position` is the chapter or page (from 0) plus how far into it, `total` how many there are (0: not known), `done` that it is read to the end, `at` when. Left out when it isn't known. |
| `notes` | At most 20,000, in the order of the book. |

A file for keeping never has a library's own numbers in it. (`item` on a book and `id` on a note exist only in what readers answer
WittyInk with, below, and are ignored in a file.)

## A note

| Field | What it is |
|---|---|
| `kind` | `highlight`, `bookmark` or `ink` (one stroke of handwriting). |
| `chapter` | The chapter, or the page in a book made of pages, from 0. |
| `pos` | The chapter or page plus how far into it, from 0 up to 1. |
| `quote` | The marked words, at most 4,000 characters. A highlight is found again by them, whatever the font or screen. |
| `prefix`, `suffix` | A little text before and after, at most 200 characters each, to tell the same words in two places apart. |
| `color` | `yellow` (`#ffd60a`), `green` (`#34c759`), `blue` (`#0a84ff`), `pink` (`#ff375f`), any `#rrggbb`, or empty. |
| `note` | What the person wrote, at most 10,000 characters. |
| `data` | JSON as text, at most 256 KB. For `ink` the stroke: `{"t": "pen", "w": 1.5, "o": 1, "a": 0, "pts": [x, y, pressure, ...]}`, where `t` is `pen`, `pencil` or `marker`, `w` the width and `o` the opacity. In a book with text that flows, `a` is the character it hangs on and the units are ems from that character; on a page `a` is 0 and the units are points from the page's corner. For a highlight on a page, its boxes on that page. |
| `created` | When it was made. |

## Reading a file

- A file over 16 MB, or one that isn't this format, is refused whole.
- A note that breaks a rule above is left out and counted, and the person is told how many. The rest is read. Text over its limit is cut.
- **Which book**: the same file by its fingerprint; else the only book whose title is the same (and whose author is, where both are
  known), ignoring case and spaces. When two could be it, none is: notes never go on a guess, and the person is told which book isn't here.
- **Nothing twice**: a note of the same kind, at the same place, with the same quote and data is already there and stays as it is, with
  its own colour and words.
- A place is taken only when it is newer than the person's own. A colour's meaning is taken only when the person gave it none.

Fields that aren't in this document are ignored. A change that an older reader would get wrong raises `version`.

## The same notes in Markdown

`<title> - notes.md` is for reading, not for bringing back: the title and author, a heading for each chapter or page, highlights as
quotes with what their colour means and what was written on them, bookmarks, and how many strokes of handwriting there are.

## Shared features: every reader's notes on one page

A reader module offers its notes as a shared feature, and WittyInk's "Your notes" page is made of whichever are there:
`notes.ebook`, `notes.comic` and `notes.pdf`, one contract each in `schemas/`, all three alike. The types are `witty_ink::shared`.

| Call | Request | Answer |
|---|---|---|
| `list` | `item` (one book), `from` (go on where `next` said), `full` (with strokes, fingerprints and places) | `books`, each as above with its `item` and its notes' `id`s, and `next` when there are more |
| `remove` | `item`, `id` | `{}`; 404 when it isn't the person's |
| `add` | `book`, out of a file | `found` (the person has the book) and `added` (how many were new) |

The reader answers for the person who asks and nobody else: only their own notes, only on books they may open at that moment. Nobody is
refused with 401. A profile that may not read, or a book it may not see, gives nothing, as if there were no such notes.
