// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 WittyWilla and contributors

//! The file a person's notes, highlights, bookmarks, handwriting and places are saved in and read from, the same on a server
//! and in an app. docs/FORMAT.md describes it.

use crate::markdown::Meanings;
use crate::notes::{MOST_NOTES, Note, sort};
use crate::places::Place;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::io::Read;

/// What a file says it is.
pub const FORMAT: &str = "witty-notes";
/// The version of the format this crate writes and the newest it reads.
pub const VERSION: u32 = 1;
/// The largest file that is read, in bytes.
pub const MOST_FILE: usize = 16 << 20;
/// The most books in one file.
pub const MOST_BOOKS: usize = 10_000;

/// Which copy of a book it is, by the bytes of its file.
#[derive(Debug, Clone, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(default)]
pub struct Fingerprint {
    /// SHA-256 of the whole file, in lower-case hexadecimal.
    pub sha256: String,
    /// Its size in bytes.
    pub size: u64,
}

impl Fingerprint {
    /// Of a book's file, read from its start to its end.
    pub fn of(mut file: impl Read) -> std::io::Result<Self> {
        let (mut sum, mut size, mut buf) = (Sha256::new(), 0u64, vec![0u8; 256 << 10]);
        loop {
            match file.read(&mut buf) {
                Ok(0) => break,
                Ok(n) => {
                    sum.update(&buf[..n]);
                    size += n as u64;
                }
                Err(e) if e.kind() == std::io::ErrorKind::Interrupted => {}
                Err(e) => return Err(e),
            }
        }
        Ok(Self { sha256: sum.finalize().iter().map(|b| format!("{b:02x}")).collect(), size })
    }

    fn sound(&self) -> bool {
        self.sha256.len() == 64 && self.sha256.bytes().all(|b| b.is_ascii_hexdigit())
    }
}

/// One book and what a person kept on it.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Book {
    /// The library's id of the book, where a list comes from a library. A file for keeping has none.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub item: String,
    /// Its title.
    pub title: String,
    /// Who wrote it.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub author: String,
    /// The year it came out.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub year: Option<i64>,
    /// Its format: `epub`, `pdf`, `cbz` and so on.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub format: String,
    /// Which copy of the book it is.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fingerprint: Option<Fingerprint>,
    /// Where the person is in it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub place: Option<Place>,
    /// The notes, in the order of the book.
    pub notes: Vec<Note>,
}

/// A whole file.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct File {
    /// Always [`FORMAT`].
    pub format: String,
    /// The version of the format.
    pub version: u32,
    /// When it was saved, in Unix seconds.
    #[serde(default)]
    pub saved: i64,
    /// What each highlight colour means to the person.
    #[serde(default, skip_serializing_if = "Meanings::is_empty")]
    pub meanings: Meanings,
    /// The books.
    #[serde(default)]
    pub books: Vec<Book>,
}

/// Why a file isn't read.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Unread {
    /// It is over [`MOST_FILE`], or has more books than [`MOST_BOOKS`].
    TooLarge,
    /// It isn't a file of notes.
    NotNotes,
    /// It was written by a newer version.
    Newer,
}

impl std::fmt::Display for Unread {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(match self {
            Self::TooLarge => "this file is too large to be notes",
            Self::NotNotes => "this isn't a file of notes",
            Self::Newer => "this file was saved by a newer version, so it can't be read here",
        })
    }
}

impl std::error::Error for Unread {}

impl File {
    /// A file of these books, saved at `now` (Unix seconds).
    pub fn new(now: i64, meanings: Meanings, books: Vec<Book>) -> Self {
        Self { format: FORMAT.into(), version: VERSION, saved: now, meanings, books }
    }

    /// The file as it is written.
    pub fn write(&self) -> String {
        let mut s = serde_json::to_string_pretty(self).unwrap_or_default();
        s.push('\n');
        s
    }

    /// Reads a file. A note that isn't one is left out, and counted in the second answer.
    pub fn read(bytes: &[u8]) -> Result<(Self, usize), Unread> {
        #[derive(Deserialize)]
        struct Says {
            format: String,
            version: u32,
        }
        if bytes.len() > MOST_FILE {
            return Err(Unread::TooLarge);
        }
        let bytes = bytes.strip_prefix(b"\xef\xbb\xbf").unwrap_or(bytes);
        // What it says it is comes first: a newer file may have another shape.
        let says: Says = serde_json::from_slice(bytes).map_err(|_| Unread::NotNotes)?;
        if says.format != FORMAT {
            return Err(Unread::NotNotes);
        }
        if says.version > VERSION {
            return Err(Unread::Newer);
        }
        let mut file: Self = serde_json::from_slice(bytes).map_err(|_| Unread::NotNotes)?;
        if file.books.len() > MOST_BOOKS {
            return Err(Unread::TooLarge);
        }
        let mut left = 0;
        for b in &mut file.books {
            left += b.tidy();
        }
        Ok((file, left))
    }
}

impl Book {
    /// Leaves out what can't be right, and says how many notes that were.
    pub fn tidy(&mut self) -> usize {
        self.fingerprint = self.fingerprint.take().filter(Fingerprint::sound).map(|f| Fingerprint { sha256: f.sha256.to_lowercase(), ..f });
        self.place = self.place.filter(Place::fits);
        let all = self.notes.len();
        self.notes = std::mem::take(&mut self.notes).into_iter().filter_map(|n| n.check().ok()).take(MOST_NOTES).collect();
        sort(&mut self.notes);
        all - self.notes.len()
    }
}

/// A book somebody has, to find the one a file's notes belong to.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Known {
    /// Its id where it is kept.
    pub id: String,
    /// Its title.
    pub title: String,
    /// Who wrote it.
    pub author: String,
    /// Its file's size in bytes.
    pub size: u64,
    /// SHA-256 of its file, when it is known.
    pub sha256: Option<String>,
}

/// How a book was found.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Found {
    /// The very same file.
    Same,
    /// Another copy, by its title and author.
    Title,
}

/// The books whose file has the size the fingerprint says: only these need their own fingerprint made.
pub fn candidates<'a>(b: &Book, shelf: &'a [Known]) -> Vec<&'a Known> {
    let Some(f) = &b.fingerprint else { return vec![] };
    shelf.iter().filter(|k| k.size == f.size && k.sha256.is_none()).collect()
}

/// The book a file's notes belong to: the same file, or else the one other copy with its title. Two that might be it are
/// none: notes never go on a guess.
pub fn find<'a>(b: &Book, shelf: &'a [Known]) -> Option<(&'a Known, Found)> {
    if let Some(f) = &b.fingerprint
        && let Some(k) = shelf.iter().find(|k| k.sha256.as_deref() == Some(f.sha256.as_str()))
    {
        return Some((k, Found::Same));
    }
    let fold = |s: &str| s.split_whitespace().collect::<Vec<_>>().join(" ").to_lowercase();
    let (title, author) = (fold(&b.title), fold(&b.author));
    if title.is_empty() {
        return None;
    }
    let mut same = shelf.iter().filter(|k| {
        let by = fold(&k.author);
        fold(&k.title) == title && (author.is_empty() || by.is_empty() || by == author)
    });
    match (same.next(), same.next()) {
        (Some(k), None) => Some((k, Found::Title)),
        _ => None,
    }
}
