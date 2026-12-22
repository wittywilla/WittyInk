// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 WittyWilla and contributors

//! What the module asks of the server: the readers' notes, always as the person who is looking at them, so each reader gives
//! what that person may see and nothing else.

use serde_json::Value;
use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use witty::{Cx, HostClient, Problem, module::PersonKindsOff};
use witty_ink::file::Book;
use witty_ink::settings::Features;
use witty_ink::shared::{Add, Added, List, Listed, READERS, Remove};

/// The readers, over the client of the person who asks.
#[derive(Clone)]
pub struct Readers(pub HostClient);

impl Features for Readers {
    type Error = Problem;

    async fn call(&self, name: &str, call: &str, body: &Value) -> Result<Value, Problem> {
        self.0.call_feature(name, call, body).await
    }

    fn absent(p: &Problem) -> bool {
        p.status == 404
    }
}

/// A person who may look at their notes.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Who {
    /// The account's id.
    pub id: String,
    /// The profile has limits: what it may see can change from one moment to the next.
    pub limited: bool,
}

/// The person behind a call. None: nobody, or a profile that may not read; both are given nothing.
pub fn who(cx: &Cx) -> Option<Who> {
    who_of(cx.person())
}

/// [`who`], for a person the host named.
pub fn who_of(p: Option<&witty::module::Person>) -> Option<Who> {
    let p = p.filter(|p| !p.id.is_empty() && !p.kinds_off.contains(&PersonKindsOff::Read))?;
    Some(Who { id: p.id.clone(), limited: p.limited })
}

/// The Problem for a call that can't be answered.
pub fn refused(detail: impl Into<String>) -> Problem {
    Problem::new(400, "INK400", "WittyInk can't do that", detail)
}

/// Nothing there, or nothing the person may see.
pub fn not_found() -> Problem {
    Problem::new(404, "INK404", "not found", "")
}

/// More than a file may be.
pub fn too_much() -> Problem {
    Problem::new(413, "INK413", "These are more notes than one file holds", "Save the notes of one book at a time.")
}

fn unread(e: impl std::fmt::Display) -> Problem {
    Problem::new(502, "INK502", "A reader's notes couldn't be read", e.to_string())
}

/// The most of a person's notes that are held at once, in bytes of strokes and words.
pub const MOST_HELD: usize = 24 << 20;

/// Every note of the person's, from every reader that is there, or of one book. `full`: with what a file for keeping
/// needs, and then a reader that can't answer is an error, because a file must never leave notes out without a word.
pub async fn gather<F: Features<Error = Problem>>(readers: &F, item: &str, full: bool) -> Result<Vec<Book>, Problem> {
    let mut books: Vec<Book> = vec![];
    let mut held = 0usize;
    for name in READERS {
        let mut from = 0;
        loop {
            let ask = serde_json::to_value(List { item: item.to_owned(), from, full }).map_err(unread)?;
            let got: Listed = match readers.call(name, "list", &ask).await {
                Ok(v) => serde_json::from_value(v).map_err(unread)?,
                Err(p) if F::absent(&p) => break,
                Err(p) if full => return Err(p),
                Err(p) => {
                    tracing::warn!(cat = "library", feature = name, status = p.status, "a reader's notes couldn't be read");
                    break;
                }
            };
            for b in got.books {
                held += b.notes.iter().map(|n| n.data.len() + n.quote.len() + n.note.len() + 200).sum::<usize>();
                // A book whose notes came in two parts is one book.
                match books.last_mut().filter(|l| l.item == b.item) {
                    Some(l) => l.notes.extend(b.notes),
                    None => books.push(b),
                }
            }
            if held > MOST_HELD {
                return Err(too_much());
            }
            match got.next {
                Some(n) if n > from => from = n,
                _ => break,
            }
        }
    }
    books.retain(|b| !b.notes.is_empty() || (full && b.place.is_some()));
    books.sort_by_cached_key(|b| (b.title.to_lowercase(), b.item.clone()));
    Ok(books)
}

/// Removes one note: the reader that keeps the book is the one that has it.
pub async fn remove<F: Features<Error = Problem>>(readers: &F, item: &str, id: i64) -> Result<(), Problem> {
    let ask = serde_json::to_value(Remove { item: item.to_owned(), id }).map_err(unread)?;
    for name in READERS {
        match readers.call(name, "remove", &ask).await {
            Ok(_) => return Ok(()),
            // Not there, or not this reader's book.
            Err(p) if p.status == 404 => {}
            Err(p) => return Err(p),
        }
    }
    Err(not_found())
}

/// Adds a book's notes from a file, with whichever reader has the book.
pub async fn add<F: Features<Error = Problem>>(readers: &F, book: &Book) -> Result<Added, Problem> {
    let mut answer = Added::default();
    for part in batches(book) {
        let ask = serde_json::to_value(Add { book: part }).map_err(unread)?;
        let mut found = false;
        for name in readers_of(&book.format) {
            let got: Added = match readers.call(name, "add", &ask).await {
                Ok(v) => serde_json::from_value(v).map_err(unread)?,
                Err(p) if F::absent(&p) => continue,
                Err(p) => return Err(p),
            };
            if got.found {
                found = true;
                answer.found = true;
                answer.added += got.added;
                break;
            }
        }
        if !found {
            break;
        }
    }
    Ok(answer)
}

/// The readers a book of a format may be with: a file says which, and one that doesn't is offered to each.
fn readers_of(format: &str) -> &'static [&'static str] {
    match format {
        "" => &READERS,
        "pdf" => &READERS[2..],
        "cbz" | "cbr" | "cb7" | "cbt" => &READERS[1..2],
        _ => &READERS[..1],
    }
}

/// A book in parts that each fit in one message.
fn batches(book: &Book) -> Vec<Book> {
    let mut out = vec![];
    let mut from = 0;
    loop {
        let p = witty_ink::shared::part(vec![book.clone()], from);
        out.extend(p.books);
        match p.next {
            Some(n) => from = n,
            None => break,
        }
    }
    // A book with a place and no notes still has something to keep.
    if out.is_empty() {
        out.push(book.clone());
    }
    out
}

/// How long the notes of a page are used again: a page asks several sources at once.
const KEPT_FOR: Duration = Duration::from_secs(5);

/// The notes of the people who looked at theirs a moment ago.
#[derive(Default)]
pub struct Lately(Mutex<HashMap<String, (Instant, std::sync::Arc<Vec<Book>>)>>);

impl Lately {
    fn kept(&self) -> std::sync::MutexGuard<'_, HashMap<String, (Instant, std::sync::Arc<Vec<Book>>)>> {
        self.0.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
    }

    /// Forgets them: something changed.
    pub fn clear(&self) {
        self.kept().clear();
    }

    /// Every note of the person's, as a page shows them.
    pub async fn notes<F: Features<Error = Problem>>(&self, readers: &F, who: &Who) -> Result<std::sync::Arc<Vec<Book>>, Problem> {
        {
            let mut kept = self.kept();
            kept.retain(|_, (at, _)| at.elapsed() < KEPT_FOR);
            if let Some((_, b)) = kept.get(&who.id).filter(|_| !who.limited) {
                return Ok(b.clone());
            }
        }
        let books = std::sync::Arc::new(gather(readers, "", false).await?);
        if !who.limited {
            self.kept().insert(who.id.clone(), (Instant::now(), books.clone()));
        }
        Ok(books)
    }
}
