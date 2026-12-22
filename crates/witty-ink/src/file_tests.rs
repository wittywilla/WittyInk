// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 WittyWilla and contributors

use crate::file::{Book, File, Fingerprint, Found, Known, Unread, find};
use crate::filter::Filter;
use crate::markdown::{self, Meanings};
use crate::notes::{Note, Refused, fresh};
use crate::places::Place;
use crate::shared::{MOST_LIST, part};

fn note(kind: &str, chapter: i64, quote: &str) -> Note {
    let data = if kind == "ink" { "[1]".to_owned() } else { String::new() };
    Note { kind: kind.into(), chapter, pos: chapter as f64, quote: quote.into(), data, ..Note::default() }
}

fn book() -> Book {
    let print = Fingerprint::of(&b"a book"[..]).unwrap();
    let mut marked = note("highlight", 1, "the tide");
    (marked.color, marked.note) = ("yellow".into(), "Look up".into());
    Book {
        title: "Tides".into(),
        author: "Ann Lee".into(),
        format: "pdf".into(),
        fingerprint: Some(print),
        place: Some(Place { position: 2.5, total: 9.0, done: false, at: 5 }),
        notes: vec![note("bookmark", 0, ""), marked, note("ink", 2, "")],
        ..Book::default()
    }
}

#[test]
fn a_file_is_read_as_it_was_written() {
    let f = File::new(7, Meanings::from([("yellow".into(), "Key".into())]), vec![book()]);
    assert_eq!(File::read(f.write().as_bytes()), Ok((f, 0)));
}

#[test]
fn what_is_not_a_file_of_notes_is_refused_and_a_bad_note_is_left_out() {
    for (s, why) in [
        ("", Unread::NotNotes),
        ("[]", Unread::NotNotes),
        (r#"{"format":"other","version":1}"#, Unread::NotNotes),
        (r#"{"format":"witty-notes","version":2,"books":7}"#, Unread::Newer),
    ] {
        assert_eq!(File::read(s.as_bytes()), Err(why), "{s}");
    }
    let bad = r#"{"format":"witty-notes","version":1,"books":[{"title":"T","notes":[{"kind":"flag"},{"kind":"bookmark","pos":-1},{"kind":"bookmark"}]}]}"#;
    let (f, left) = File::read(bad.as_bytes()).unwrap();
    assert_eq!((f.books[0].notes.len(), left), (1, 2));
}

#[test]
fn the_same_file_is_found_first_then_the_only_copy_with_the_title() {
    let known = |id: &str, title: &str, author: &str, sha: Option<String>| Known {
        id: id.into(),
        title: title.into(),
        author: author.into(),
        size: 6,
        sha256: sha,
    };
    let b = book();
    let sum = b.fingerprint.clone().unwrap().sha256;
    let shelf = [known("1", "tides", "ann lee", None), known("2", "Renamed", "", Some(sum))];
    assert_eq!(find(&b, &shelf).map(|(k, how)| (k.id.as_str(), how)), Some(("2", Found::Same)));
    assert_eq!(find(&b, &shelf[..1]).map(|(k, how)| (k.id.as_str(), how)), Some(("1", Found::Title)));
    assert_eq!(find(&b, &[known("1", "Tides", "Bo Park", None)]), None, "another author's");
    assert_eq!(find(&b, &[shelf[0].clone(), known("3", "Tides", "", None)]), None, "two that might be it");
}

#[test]
fn notes_are_not_added_twice() {
    let have = book().notes;
    let mut again = have.clone();
    again[1].note = "Changed since".into();
    again.extend([note("bookmark", 4, ""), note("bookmark", 4, "")]);
    let new = fresh(have.iter().map(Note::key), again);
    assert_eq!(new.iter().map(|n| n.chapter).collect::<Vec<_>>(), [4]);
}

#[test]
fn filters_narrow() {
    let b = book();
    let take = |pairs: &[(&str, &str)]| {
        let f = Filter::of(|k| pairs.iter().find(|(n, _)| *n == k).map_or(String::new(), |(_, v)| (*v).to_owned())).unwrap();
        b.notes.iter().filter(|n| f.takes(n)).map(|n| n.kind.as_str()).collect::<Vec<_>>()
    };
    assert_eq!(take(&[]).len(), 3);
    assert_eq!(take(&[("kind", "note")]), ["highlight"]);
    assert_eq!(take(&[("kind", "bookmark,ink")]), ["bookmark", "ink"]);
    assert_eq!(take(&[("colour", "#FFD60A")]), ["highlight"]);
    assert_eq!(take(&[("noted", "1")]), ["highlight"]);
    assert_eq!(take(&[("q", "LOOK tide")]), ["highlight"]);
    assert_eq!(take(&[("chapter", "2")]), ["ink"]);
    assert!(Filter::of(|k| if k == "kind" { "flag".into() } else { String::new() }).is_err());
}

#[test]
fn markdown_says_what_a_person_kept() {
    let text = markdown::book(&book(), &Meanings::from([("yellow".into(), "Key".into())]), |c| markdown::place_name("pdf", c));
    for part in ["# Tides", "*Ann Lee*", "## Page 1", "- Bookmark", "> the tide", "— **Key**", "Look up", "*1 handwritten stroke is"] {
        assert!(text.contains(part), "{part} in {text}");
    }
    assert_eq!(markdown::file_name("A/B: c?", "json"), "A B c - notes.json");
    assert_eq!(markdown::file_name("..", "md"), "notes.md");
}

#[test]
fn a_note_that_does_not_fit_is_refused() {
    let with = |f: fn(&mut Note)| {
        let mut n = note("ink", 0, "");
        f(&mut n);
        n.check()
    };
    assert!(with(|_| {}).is_ok());
    assert!(matches!(with(|n| n.data.clear()), Err(Refused::Bad(_))));
    assert!(matches!(with(|n| n.data = "{".into()), Err(Refused::Bad(_))));
    assert!(matches!(with(|n| n.data = format!("\"{}\"", "x".repeat(300 << 10))), Err(Refused::TooLarge(_))));
    assert!(matches!(with(|n| n.color = "red;".into()), Err(Refused::Bad(_))));
    assert!(matches!(with(|n| n.pos = f64::NAN), Err(Refused::Bad(_))));
}

#[test]
fn a_long_list_comes_in_parts() {
    let of = |t: &str, n: usize| Book { title: t.into(), notes: vec![note("bookmark", 0, ""); n], ..Book::default() };
    let all = || vec![of("a", 1500), of("b", 0), of("c", 1500)];
    let one = part(all(), 0);
    assert_eq!((one.books.len(), one.next), (2, Some(MOST_LIST)));
    let two = part(all(), MOST_LIST);
    assert_eq!((two.books[0].title.as_str(), two.books[0].notes.len(), two.next), ("c", 1000, None));
    assert_eq!(part(vec![], 0).next, None);
}
