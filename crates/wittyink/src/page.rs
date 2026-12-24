// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 WittyWilla and contributors

//! The notes page (`screens.json`): a person's highlights, notes, bookmarks and handwriting from every reader, narrowed by
//! book, kind, colour and words, with ways to save them, bring them back from a file, and remove one.

use crate::host::{self, Lately, Who, gather, not_found, refused};
use serde_json::{Value, json};
use std::collections::BTreeMap;
use witty::{
    Answer, Problem,
    module::{CommandRequest, SourceAnswer, SourceRequest},
};
use witty_ink::file::{Book, File, MOST_FILE};
use witty_ink::filter::{Filter, shown};
use witty_ink::markdown::{self, Meanings, place_name};
use witty_ink::notes::{COLOURS, Note};
use witty_ink::settings::{Features, Values};

/// The sources, by the names `screens.json` gives them after the module's.
pub const SOURCES: &[&str] = &["notes", "noteBooks", "noteColours", "noteFiles"];
/// The commands, by the names `screens.json` gives them after the module's.
pub const COMMANDS: &[&str] = &["note.remove", "notes.import"];

/// The page's own address.
const PAGE: &str = "/page/wittyink-notes";

type Row = BTreeMap<String, Value>;

fn word(v: Option<&Value>) -> String {
    match v {
        Some(Value::String(s)) => s.trim().chars().take(300).collect(),
        Some(v @ (Value::Number(_) | Value::Bool(_))) => v.to_string(),
        _ => String::new(),
    }
}

/// Escapes a text for an address's query.
pub fn escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for b in s.bytes() {
        if b.is_ascii_alphanumeric() || b"-._~".contains(&b) {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

/// An address with the values that aren't empty.
fn address(path: &str, pairs: &[(&str, &str)]) -> String {
    let q: Vec<String> = pairs.iter().filter(|(_, v)| !v.is_empty()).map(|(k, v)| format!("{k}={}", escape(v))).collect();
    if q.is_empty() { path.to_owned() } else { format!("{path}?{}", q.join("&")) }
}

fn row(id: &str, title: &str, subtitle: &str, icon: &str) -> Row {
    let mut r: Row = [("id", id), ("kind", "view"), ("title", title), ("icon", icon)].map(|(k, v)| (k.to_owned(), json!(v))).into();
    if !subtitle.is_empty() {
        r.insert("subtitle".into(), json!(subtitle));
    }
    r
}

fn count(n: usize) -> String {
    format!("{n} {}", if n == 1 { "note" } else { "notes" })
}

/// What each colour means to the person, by the colour's name.
pub fn meanings(settings: &Values) -> Meanings {
    let of = |name: &str| {
        let key = format!("meaning{}{}", name[..1].to_uppercase(), &name[1..]);
        settings.get(&key).and_then(Value::as_str).map(str::trim).filter(|m| !m.is_empty()).map(str::to_owned)
    };
    COLOURS.iter().filter_map(|(n, _)| of(n).map(|m| ((*n).to_owned(), m))).collect()
}

/// A colour in words: what it means to the person, or its name.
fn colour_words(colour: &str, meanings: &Meanings) -> String {
    if let Some(m) = meanings.get(colour) {
        return m.clone();
    }
    let mut c = colour.chars();
    c.next().map_or(String::new(), |f| f.to_uppercase().collect::<String>() + c.as_str())
}

/// The page, for one person.
pub struct Page<'a, F> {
    /// The readers, as the person.
    pub readers: &'a F,
    /// The person.
    pub who: &'a Who,
    /// What they looked at a moment ago.
    pub lately: &'a Lately,
    /// What they chose for the study tools.
    pub settings: Values,
}

impl<F: Features<Error = Problem>> Page<'_, F> {
    /// Answers a source by its name after the module's.
    pub async fn answer(&self, name: &str, r: &SourceRequest) -> Result<SourceAnswer, Problem> {
        let get = |k: &str| word(r.params.get(k));
        let own = |k: &str| word(r.params.get("filter").and_then(|f| f.get(k)));
        let books = self.lately.notes(self.readers, self.who).await?;
        let item = get("item");
        let filter = Filter::of(|k| match k {
            "q" => [own("search"), own("q")].into_iter().find(|s| !s.is_empty()).unwrap_or_default(),
            k => get(k),
        })
        .map_err(refused)?;
        let meanings = meanings(&self.settings);
        let rows = match name {
            "notes" => {
                let mut rows = vec![];
                for b in books.iter().filter(|b| item.is_empty() || b.item == item) {
                    rows.extend(b.notes.iter().filter(|n| filter.takes(n)).map(|n| note_row(b, n, &meanings)));
                }
                rows
            }
            "noteBooks" => book_rows(&books, &item, &get("colour"), &filter),
            "noteColours" => colour_rows(&books, &item, &get("colour"), &meanings),
            "noteFiles" => file_rows(&books, &item, &get("colour"), &filter),
            _ => return Err(not_found()),
        };
        let from = r.cursor.as_deref().and_then(|c| c.parse().ok()).unwrap_or(0usize);
        let most = r.limit.filter(|l| *l > 0).map_or(200, |l| l.min(200) as usize);
        let end = from.saturating_add(most).min(rows.len());
        Ok(SourceAnswer {
            next: (end < rows.len()).then(|| end.to_string()),
            total: Some(rows.len() as i64),
            items: rows.get(from..end).unwrap_or_default().to_vec(),
            ..Default::default()
        })
    }

    /// Runs a command by its name after the module's. `file` is what an upload brought.
    pub async fn run(&self, name: &str, r: &CommandRequest, file: Option<Vec<u8>>) -> Result<(Answer, Values), Problem> {
        match name {
            "note.remove" => {
                let item = r.item.as_deref().filter(|i| !i.is_empty() && i.len() <= 128).ok_or_else(not_found)?;
                let id = word(r.params.get("note")).parse().map_err(|_| not_found())?;
                host::remove(self.readers, item, id).await?;
                self.lately.clear();
                Ok((Answer::refresh().with_message("Note removed", "success"), Values::new()))
            }
            "notes.import" => {
                let (file, left) = File::read(&file.ok_or_else(|| refused("there is no file"))?).map_err(|e| refused(e.to_string()))?;
                let came = self.import(&file, left).await;
                // Some of it may be in, whatever came of the rest.
                self.lately.clear();
                came
            }
            _ => Err(not_found()),
        }
    }

    /// Puts a file's notes with the person's books. What a colour means in it is taken only where the person said nothing.
    async fn import(&self, file: &File, left: usize) -> Result<(Answer, Values), Problem> {
        let (mut added, mut into, mut missing) = (0, 0, vec![]);
        for b in &file.books {
            let got = host::add(self.readers, b).await?;
            if !got.found {
                missing.push(if b.title.trim().is_empty() { "a book with no title" } else { b.title.trim() });
            } else if got.added > 0 {
                added += got.added;
                into += 1;
            }
        }
        let mine = meanings(&self.settings);
        let said: Values = file
            .meanings
            .iter()
            .filter(|(c, m)| COLOURS.iter().any(|(n, _)| n == c) && !mine.contains_key(*c) && !m.trim().is_empty())
            .map(|(c, m)| (format!("meaning{}{}", c[..1].to_uppercase(), &c[1..]), json!(m.trim())))
            .collect();
        let said = witty_ink::clean(&said).unwrap_or_default();
        let mut words = match (added, into) {
            (0, _) => "Nothing new in this file.".to_owned(),
            (n, 1) => format!("Added {} to one book.", count(n)),
            (n, b) => format!("Added {} to {b} books.", count(n)),
        };
        if !missing.is_empty() {
            let names: String = missing[0].chars().take(80).collect();
            words.push_str(&match missing.len() {
                1 => format!(" This book isn't here: {names}."),
                n => format!(" {n} books aren't here, {names} among them."),
            });
        }
        if left > 0 {
            words.push_str(&format!(" {} in it couldn't be read.", count(left)));
        }
        let tone = if missing.is_empty() && left == 0 { "success" } else { "warning" };
        Ok((Answer::refresh().with_message(&words, tone), said))
    }
}

/// One note: what it says, then what was written on it, the book and the place.
fn note_row(b: &Book, n: &Note, meanings: &Meanings) -> Row {
    let what = match n.kind.as_str() {
        "bookmark" => "Bookmark",
        "ink" => "Handwriting",
        _ => "Highlight",
    };
    let quote = n.quote.trim();
    let title = if quote.is_empty() || n.kind == "ink" { what } else { quote };
    let colour = if n.kind == "highlight" { colour_words(&shown(n), meanings) } else { String::new() };
    let place = place_name(&b.format, n.chapter);
    let line = [n.note.trim(), &b.title, &place, &colour].into_iter().filter(|s| !s.is_empty()).collect::<Vec<_>>().join(" · ");
    let icon = if n.kind == "bookmark" { "book" } else { "list" };
    let mut r = row(&format!("{}-{}", b.item, n.id), title, &line, icon);
    let read = json!({"type": "navigate", "to": format!("/read/{}", escape(&b.item))});
    r.insert("action".into(), read.clone());
    let remove = json!({
        "type": "command", "op": "wittyink:note.remove", "item": b.item, "params": {"note": n.id.to_string()},
        "confirm": "Remove this note? It can't be brought back."
    });
    r.insert(
        "actions".into(),
        json!([
            {"id": "read", "label": "Open the book", "icon": "book", "action": read},
            {"id": "remove", "label": "Remove", "icon": "close", "action": remove}
        ]),
    );
    r
}

/// The way back to everything, first in a list of what to narrow by.
fn all(narrowed: bool, title: &str, to: String) -> Option<Row> {
    narrowed.then(|| {
        let mut r = row("all", title, "", "list");
        r.insert("route".into(), json!(to));
        r
    })
}

/// The books that have notes, each opening the page on its own.
fn book_rows(books: &[Book], item: &str, colour: &str, filter: &Filter) -> Vec<Row> {
    let mut rows: Vec<Row> = all(!item.is_empty(), "Every book", address(PAGE, &[("of", colour)])).into_iter().collect();
    for b in books {
        let n = b.notes.iter().filter(|n| filter.takes(n)).count();
        if n == 0 {
            continue;
        }
        let chosen = b.item == item;
        let mut r = row(
            &b.item,
            &b.title,
            &[b.author.as_str(), &count(n)].into_iter().filter(|s| !s.is_empty()).collect::<Vec<_>>().join(" · "),
            if chosen { "check" } else { "book" },
        );
        r.insert("route".into(), json!(address(PAGE, &[("item", &b.item), ("name", &b.title), ("of", colour)])));
        rows.push(r);
    }
    rows
}

/// The colours the notes have, each with what it means and how many there are.
fn colour_rows(books: &[Book], item: &str, colour: &str, meanings: &Meanings) -> Vec<Row> {
    let mut found: BTreeMap<String, usize> = BTreeMap::new();
    let mut name = "";
    for b in books.iter().filter(|b| item.is_empty() || b.item == item) {
        if !item.is_empty() {
            name = &b.title;
        }
        for n in b.notes.iter().filter(|n| n.kind == "highlight") {
            *found.entry(shown(n)).or_default() += 1;
        }
    }
    let mut rows: Vec<Row> =
        all(!colour.is_empty(), "Every colour", address(PAGE, &[("item", item), ("name", name)])).into_iter().collect();
    // The four with names first, in the order every reader shows them.
    let order = |c: &str| COLOURS.iter().position(|(n, _)| *n == c).unwrap_or(COLOURS.len());
    let mut found: Vec<(String, usize)> = found.into_iter().collect();
    found.sort_by_key(|(c, _)| order(c));
    for (c, n) in found {
        let icon = if c == colour { "check" } else { "sparkles" };
        let mut r = row(&c, &colour_words(&c, meanings), &count(n), icon);
        r.insert("route".into(), json!(address(PAGE, &[("item", item), ("name", name), ("of", &c)])));
        rows.push(r);
    }
    rows
}

/// The ways to save what the page shows; none when there is nothing to save.
fn file_rows(books: &[Book], item: &str, colour: &str, filter: &Filter) -> Vec<Row> {
    let of: Vec<&Book> = books.iter().filter(|b| (item.is_empty() || b.item == item) && b.notes.iter().any(|n| filter.takes(n))).collect();
    if of.is_empty() {
        return vec![];
    }
    let title = if item.is_empty() { "" } else { &of[0].title };
    [
        ("md", "", "Save as Markdown", "Highlights, notes and bookmarks by chapter, to read or print."),
        ("json", "", "Save as a file to bring back", "Everything, handwriting too. Any reader or app of ours reads it."),
        ("md", "1", "Save only what you wrote", "The notes with something written on them, as Markdown."),
    ]
    .into_iter()
    .map(|(ending, noted, name, about)| {
        let url = address(&format!("/api/v2/modules/wittyink/notes.{ending}"), &[("item", item), ("colour", colour), ("noted", noted)]);
        let mut r = row(&format!("{ending}{noted}"), name, about, "download");
        r.insert("action".into(), json!({"type": "download", "url": url, "params": {"filename": markdown::file_name(title, ending)}}));
        r
    })
    .collect()
}

/// A file of the person's notes: its name and what is in it.
pub async fn export<F: Features<Error = Problem>>(
    readers: &F,
    settings: &Values,
    now: i64,
    ending: &str,
    get: impl Fn(&str) -> String,
) -> Result<(String, String), Problem> {
    let filter = Filter::of(&get).map_err(refused)?;
    let item = get("item");
    let mut books = gather(readers, &item, true).await?;
    let everything = filter == Filter::default();
    for b in &mut books {
        b.notes.retain(|n| filter.takes(n));
        // A file goes to other libraries, where these numbers mean nothing.
        b.item.clear();
        b.notes.iter_mut().for_each(|n| n.id = 0);
    }
    books.retain(|b| !b.notes.is_empty() || (everything && b.place.is_some()));
    // Someone without notes gets an empty file; a book they have none of isn't there.
    if books.is_empty() && !item.is_empty() {
        return Err(not_found());
    }
    let name = markdown::file_name(if item.is_empty() { "" } else { &books[0].title }, ending);
    let meanings = meanings(settings);
    let text = if ending == "json" {
        let text = File::new(now, meanings, books).write();
        if text.len() > MOST_FILE {
            return Err(host::too_much());
        }
        text
    } else {
        let parts = books.iter().filter(|b| !b.notes.is_empty());
        parts.map(|b| markdown::book(b, &meanings, |c| place_name(&b.format, c))).collect::<Vec<_>>().join("\n")
    };
    Ok((name, text))
}

/// The most an upload may be: what [`File::read`] takes.
pub const MOST_UPLOAD: usize = MOST_FILE;
