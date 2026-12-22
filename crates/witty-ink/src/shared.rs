// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 WittyWilla and contributors

//! The shared features a reader offers its notes with, so WittyInk can show the notes of every reader on one page. Each reader
//! answers under a name of its own ([`READERS`]) with the same three calls, written down in docs/FORMAT.md; a reader that
//! isn't there is left out. Everything is the notes of the person who asks, on books they may open.

use crate::file::Book;
use serde::{Deserialize, Serialize};

/// The features, one for each kind of book: ebooks, comics and PDFs.
pub const READERS: [&str; 3] = ["notes.ebook", "notes.comic", "notes.pdf"];
/// The versions of the contract WittyInk works with.
pub const RANGE: &str = ">=1.0.0 <2.0.0";
/// The contract's own version.
pub const VERSION: &str = "1.0.0";

/// The most notes one answer of `list` has.
pub const MOST_LIST: usize = 2000;
/// About the most the notes of one answer or one `add` may be, as JSON, in bytes: a message between modules is at most 8 MB.
pub const MOST_BATCH: usize = 4 << 20;

/// What `list` asks for.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct List {
    /// Only this book's.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub item: String,
    /// How many notes to pass over: what `next` of the answer before said.
    pub from: usize,
    /// With what a file for keeping needs: strokes, fingerprints and places.
    pub full: bool,
}

/// What `list` answers: books with their notes, by title. A book whose notes don't fit goes on in the next answer.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Listed {
    /// The books, each with its `item`.
    pub books: Vec<Book>,
    /// Where to go on; none at the end.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub next: Option<usize>,
}

/// What `remove` asks: the note `id` of the book `item`. It answers `{}`, and 404 when it isn't the person's.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Remove {
    /// The book.
    pub item: String,
    /// The note's number.
    pub id: i64,
}

/// What `add` asks: a book out of a file, to be put with the person's own copy.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Add {
    /// The book, with the notes to add.
    pub book: Book,
}

/// What `add` answers.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Added {
    /// The person has the book.
    pub found: bool,
    /// Notes that were added; the rest were there already.
    pub added: usize,
}

/// One part of a long list: the notes from the `from`th on, at most [`MOST_LIST`] and about [`MOST_BATCH`] bytes, still by
/// book, and where to go on.
pub fn part(books: Vec<Book>, from: usize) -> Listed {
    let (mut out, mut at, mut taken, mut bytes) = (vec![], 0usize, 0usize, 0usize);
    let total: usize = books.iter().map(|b| b.notes.len()).sum();
    for mut b in books {
        let count = b.notes.len();
        let skip = from.saturating_sub(at).min(count);
        at += count;
        if skip == count {
            continue;
        }
        let mut kept = vec![];
        for n in b.notes.drain(..).skip(skip) {
            let size = n.data.len() + n.quote.len() + n.note.len() + n.prefix.len() + n.suffix.len() + 200;
            if taken >= MOST_LIST || (taken > 0 && bytes + size > MOST_BATCH) {
                break;
            }
            taken += 1;
            bytes += size;
            kept.push(n);
        }
        if kept.is_empty() {
            break;
        }
        b.notes = kept;
        out.push(b);
        if from + taken < at {
            break;
        }
    }
    let end = from.saturating_add(taken);
    Listed { books: out, next: (taken > 0 && end < total).then_some(end) }
}
