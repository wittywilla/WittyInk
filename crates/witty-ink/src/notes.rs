// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 WittyWilla and contributors

//! What a person writes on a book: bookmarks, highlights with or without a note, and handwriting.
//!
//! A highlight is found again by the text it quotes, with a little before and after, whatever the font or screen. In a book
//! made of pages `chapter` is the page, counting from 0; in one made of chapters it is the chapter.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::collections::HashSet;

/// The most notes a person may have on one book.
pub const MOST_NOTES: usize = 20_000;
/// The most one stroke, or the boxes of a highlight, may be as JSON text, in bytes: a long, dense stroke is about 20 KB.
pub const MOST_DATA: usize = 256 << 10;
/// The most a request to add one note may be, in bytes.
pub const MOST_BODY: usize = MOST_DATA + (64 << 10);
/// The highest chapter or page.
pub const MOST_CHAPTER: i64 = 1_000_000;
/// The longest quote, in characters.
pub const MOST_QUOTE: usize = 4000;
/// The most text kept from before and after a quote, in characters.
pub const MOST_AROUND: usize = 200;
/// The longest note, in characters.
pub const MOST_WORDS: usize = 10_000;

/// The four colours with names, and what they are drawn as.
pub const COLOURS: [(&str, &str); 4] = [("yellow", "#ffd60a"), ("green", "#34c759"), ("blue", "#0a84ff"), ("pink", "#ff375f")];

/// One bookmark, highlight or stroke.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Note {
    /// Its number where it is kept; 0 in a file, where it has none.
    #[serde(skip_serializing_if = "is_zero")]
    pub id: i64,
    /// `bookmark`, `highlight` or `ink`.
    pub kind: String,
    /// The chapter or page it is on, from 0.
    pub chapter: i64,
    /// The chapter or page plus how far into it, as a fraction.
    pub pos: f64,
    /// The words it marks.
    pub quote: String,
    /// A little text before them.
    pub prefix: String,
    /// A little text after them.
    pub suffix: String,
    /// A named colour ([`COLOURS`]), `#rrggbb`, or nothing.
    pub color: String,
    /// What the person wrote.
    pub note: String,
    /// A stroke, or the boxes of a highlight on a page, as JSON text.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub data: String,
    /// When it was made, in Unix seconds.
    pub created: i64,
}

fn is_zero(n: &i64) -> bool {
    *n == 0
}

/// Why a note isn't taken.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Refused {
    /// It isn't a note: what is wrong.
    Bad(&'static str),
    /// It is larger than a note may be.
    TooLarge(&'static str),
}

impl Refused {
    /// What is wrong, in words for the person.
    pub fn why(self) -> &'static str {
        match self {
            Self::Bad(w) | Self::TooLarge(w) => w,
        }
    }
}

/// A named colour, `#rrggbb`, or none.
pub fn colour_ok(c: &str) -> bool {
    c.is_empty()
        || COLOURS.iter().any(|(n, _)| *n == c)
        || (c.len() == 7 && c.starts_with('#') && c[1..].bytes().all(|b| b.is_ascii_hexdigit()))
}

/// A colour by its name when it has one: `#FFD60A` is yellow.
pub fn colour_name(c: &str) -> String {
    let low = c.to_lowercase();
    COLOURS.iter().find(|(_, hex)| *hex == low).map_or(low, |(n, _)| (*n).to_owned())
}

/// At most `n` characters.
pub fn clip(s: &str, n: usize) -> String {
    s.chars().take(n).collect()
}

impl Note {
    /// Whether the person wrote something on it.
    pub fn noted(&self) -> bool {
        !self.note.trim().is_empty()
    }

    /// Checks it, and cuts its words to what is kept.
    pub fn check(mut self) -> Result<Self, Refused> {
        if !matches!(self.kind.as_str(), "bookmark" | "highlight" | "ink") {
            return Err(Refused::Bad("kind is bookmark, highlight or ink"));
        }
        if !(0..=MOST_CHAPTER).contains(&self.chapter) {
            return Err(Refused::Bad("chapter counts from 0"));
        }
        if !self.pos.is_finite() || !(0.0..=MOST_CHAPTER as f64 + 1.0).contains(&self.pos) {
            return Err(Refused::Bad("pos is a chapter or page plus how far into it"));
        }
        if !colour_ok(&self.color) {
            return Err(Refused::Bad("unknown colour"));
        }
        if self.kind == "bookmark" {
            self.data.clear();
        } else if self.data.len() > MOST_DATA {
            return Err(Refused::TooLarge("the stroke is too large"));
        } else if self.data.is_empty() {
            if self.kind == "ink" {
                return Err(Refused::Bad("handwriting has a stroke"));
            }
        } else if serde_json::from_str::<Value>(&self.data).is_err() {
            return Err(Refused::Bad("data is JSON text"));
        }
        self.quote = clip(&self.quote, MOST_QUOTE);
        self.prefix = clip(&self.prefix, MOST_AROUND);
        self.suffix = clip(&self.suffix, MOST_AROUND);
        self.note = clip(&self.note, MOST_WORDS);
        self.created = self.created.max(0);
        Ok(self)
    }

    /// What makes two notes the same one: what it is, where it is and what it marks, as a sum. The words written on it and
    /// its colour may have changed since a file was saved.
    pub fn key(&self) -> Key {
        let mut sum = Sha256::new();
        for part in [self.kind.as_str(), &self.quote, &self.data] {
            sum.update((part.len() as u64).to_le_bytes());
            sum.update(part.as_bytes());
        }
        sum.update(self.chapter.to_le_bytes());
        sum.update(((self.pos * 10_000.0).round() as i64).to_le_bytes());
        sum.finalize().into()
    }
}

/// A note's own sum ([`Note::key`]).
pub type Key = [u8; 32];

/// What is new among notes that come in: each once, without those whose keys are there already. At most as many as still
/// fit on the book. Only keys are asked for, so a book full of handwriting isn't held at once.
pub fn fresh(have: impl IntoIterator<Item = Key>, incoming: Vec<Note>) -> Vec<Note> {
    let mut seen: HashSet<Key> = have.into_iter().collect();
    let room = MOST_NOTES.saturating_sub(seen.len());
    incoming.into_iter().filter(|n| seen.insert(n.key())).map(|n| Note { id: 0, ..n }).take(room).collect()
}

/// Puts notes in the order of the book.
pub fn sort(notes: &mut [Note]) {
    notes.sort_by(|a, b| a.pos.total_cmp(&b.pos).then(a.id.cmp(&b.id)));
}
