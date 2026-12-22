// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 WittyWilla and contributors

//! A person's notes in Markdown, to read or to keep somewhere else: a heading for each chapter or page, highlights as quotes
//! with what their colour means and what was written on them, bookmarks, and how many strokes of handwriting there are.

use crate::file::Book;
use crate::filter::shown;
use std::collections::BTreeMap;

/// What each colour means to the person, by the colour's name.
pub type Meanings = BTreeMap<String, String>;

/// Text on one line, with what Markdown would read as its own marks escaped.
fn line(s: &str) -> String {
    let mut out = String::new();
    for c in s.split_whitespace().collect::<Vec<_>>().join(" ").chars() {
        if matches!(c, '\\' | '`' | '*' | '_' | '[' | ']' | '<' | '>' | '#' | '|') {
            out.push('\\');
        }
        out.push(c);
    }
    out
}

/// The notes of one book. `heading` names a chapter or page by its number, from 0.
pub fn book(b: &Book, meanings: &Meanings, heading: impl Fn(i64) -> String) -> String {
    let title = if b.title.trim().is_empty() { "Untitled" } else { &b.title };
    let mut out = format!("# {}\n", line(title));
    if !b.author.trim().is_empty() {
        out.push_str(&format!("\n*{}*\n", line(&b.author)));
    }
    let mut chapter = None;
    let mut strokes = 0usize;
    for n in &b.notes {
        if n.kind == "ink" && !n.noted() {
            strokes += 1;
            continue;
        }
        if chapter != Some(n.chapter) {
            chapter = Some(n.chapter);
            out.push_str(&format!("\n## {}\n", line(&heading(n.chapter))));
        }
        match n.kind.as_str() {
            "bookmark" if n.quote.trim().is_empty() => out.push_str("\n- Bookmark\n"),
            "bookmark" => out.push_str(&format!("\n- Bookmark: {}\n", line(&n.quote))),
            "ink" => {
                strokes += 1;
                out.push_str("\n- Handwriting\n");
            }
            _ if n.quote.trim().is_empty() => out.push_str("\n- Highlight\n"),
            _ => out.push_str(&format!("\n> {}\n", line(&n.quote))),
        }
        if n.kind == "highlight"
            && let Some(m) = meanings.get(&shown(n)).filter(|m| !m.trim().is_empty())
        {
            out.push_str(&format!("\n— **{}**\n", line(m)));
        }
        if n.noted() {
            let words: Vec<String> = n.note.lines().map(line).filter(|l| !l.is_empty()).collect();
            out.push_str(&format!("\n{}\n", words.join("\n\n")));
        }
    }
    if strokes > 0 {
        out.push_str(&format!(
            "\n*{strokes} handwritten {} kept in the reader.*\n",
            if strokes == 1 { "stroke is" } else { "strokes are" }
        ));
    }
    out
}

/// What a chapter is called when it has no name of its own: a page in a book of pages.
pub fn place_name(format: &str, chapter: i64) -> String {
    let word = if matches!(format, "pdf" | "cbz" | "cbr" | "cb7" | "cbt") { "Page" } else { "Chapter" };
    format!("{word} {}", chapter + 1)
}

/// A file name every system takes: `Title - notes.md`.
pub fn file_name(title: &str, ending: &str) -> String {
    let safe: String = title
        .chars()
        .map(|c| if c.is_control() || matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|') { ' ' } else { c })
        .collect();
    let safe: String = safe.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(80).collect();
    let safe = safe.trim_matches(['.', ' ']);
    if safe.is_empty() { format!("notes.{ending}") } else { format!("{safe} - notes.{ending}") }
}
