// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 WittyWilla and contributors

//! Ways to narrow notes down: by what they are, their colour, their chapter, a written note, and words.

use crate::notes::{Note, colour_name};

/// The kinds a person chooses from: a "note" is anything they wrote words on.
pub const KINDS: [&str; 4] = ["highlight", "note", "bookmark", "ink"];

/// What a person asks for; empty is everything.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Filter {
    /// Only these of [`KINDS`]; a note is of a kind when any of them fits.
    pub kinds: Vec<String>,
    /// Only these colours, by name or `#rrggbb`.
    pub colours: Vec<String>,
    /// Only with something written on it.
    pub noted: bool,
    /// Only on this chapter or page, from 0.
    pub chapter: Option<i64>,
    /// Only with every one of these words, in the quote or in what was written.
    pub words: String,
}

impl Filter {
    /// A filter from the values of an address, each a list separated by commas. A kind that isn't one is an error, so a
    /// mistake never saves less than was meant without a word.
    pub fn of(get: impl Fn(&str) -> String) -> Result<Self, &'static str> {
        let list =
            |name: &str| -> Vec<String> { get(name).split(',').map(str::trim).filter(|s| !s.is_empty()).map(str::to_lowercase).collect() };
        let kinds = list("kind");
        if !kinds.iter().all(|k| KINDS.contains(&k.as_str())) {
            return Err("kind is highlight, note, bookmark or ink");
        }
        let chapter = match get("chapter").trim() {
            "" => None,
            n => Some(n.parse().map_err(|_| "chapter is a number")?),
        };
        Ok(Self {
            kinds,
            colours: list("colour").iter().map(|c| colour_name(c)).collect(),
            noted: matches!(get("noted").trim(), "1" | "true"),
            chapter,
            words: get("q").trim().chars().take(200).collect(),
        })
    }

    /// Whether a note is one of those asked for.
    pub fn takes(&self, n: &Note) -> bool {
        let kind = |k: &String| if k == "note" { n.noted() } else { *k == n.kind };
        (self.kinds.is_empty() || self.kinds.iter().any(kind))
            // A bookmark has no colour; a highlight with none is drawn yellow.
            && (self.colours.is_empty() || (n.kind != "bookmark" && self.colours.contains(&shown(n))))
            && (!self.noted || n.noted())
            && self.chapter.is_none_or(|c| c == n.chapter)
            && self.says(n)
    }

    fn says(&self, n: &Note) -> bool {
        if self.words.is_empty() {
            return true;
        }
        let all = format!("{} {}", n.quote, n.note).to_lowercase();
        self.words.to_lowercase().split_whitespace().all(|w| all.contains(w))
    }
}

/// The colour a note is drawn in, by name when it has one.
pub fn shown(n: &Note) -> String {
    match colour_name(&n.color) {
        c if c.is_empty() && n.kind == "highlight" => "yellow".to_owned(),
        c => c,
    }
}
