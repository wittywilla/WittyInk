// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 WittyWilla and contributors

use super::*;
use serde_json::json;

#[test]
fn a_put_asks_for_what_it_may() {
    let ok = wanted(&json!({ "values": { "pressure": false, "meaningBlue": " Question " } })).unwrap();
    assert_eq!(ok["meaningBlue"], "Question");
    assert_eq!(ok.len(), 2);
}

#[test]
fn a_put_that_is_wrong_is_refused_whole() {
    for bad in [
        json!({}),
        json!({ "values": {} }),
        json!({ "values": { "font": "serif" } }),
        json!({ "values": { "snap": 1 } }),
        json!({ "values": { "snap": true, "meaningPink": "x".repeat(41) } }),
    ] {
        let p = wanted(&bad).unwrap_err();
        assert_eq!((p.status, p.code.as_str()), (400, "INK400"), "{bad}");
    }
}

#[test]
fn the_feature_is_the_one_in_the_manifest() {
    let manifest: Value = serde_json::from_str(include_str!("../../../witty.json")).unwrap();
    assert_eq!(manifest["provides"][0]["name"], FEATURE);
    assert_eq!(manifest["build"]["main"]["main"], "wittyink");
    assert_eq!(manifest["processes"]["main"]["run"], "on-demand");
}

// ------------------------------------------------------------ the notes page

use crate::host::{gather, who_of};
use std::collections::HashMap;
use std::sync::Mutex;
use witty::module::{Person, PersonKindsOff};
use witty_ink::file::{Book, File};
use witty_ink::notes::Note;
use witty_ink::settings::Features;

/// Readers that answer what they are told, and keep what they were asked.
#[derive(Default)]
struct Fake {
    list: HashMap<&'static str, Result<Value, u16>>,
    asked: Mutex<Vec<(String, String, Value)>>,
}

impl Features for Fake {
    type Error = Problem;

    async fn call(&self, name: &str, call: &str, body: &Value) -> Result<Value, Problem> {
        self.asked.lock().unwrap().push((name.into(), call.into(), body.clone()));
        let at = self.list.get(name).cloned().unwrap_or(Err(404)).map_err(|s| Problem::new(s, "X", "no", ""))?;
        match call {
            "list" => Ok(at),
            "remove" if body["id"] == 1 => Ok(json!({})),
            "remove" => Err(Problem::new(404, "X", "no", "")),
            _ => Ok(json!({ "found": body["book"]["title"] == "Tides", "added": 2 })),
        }
    }

    fn absent(p: &Problem) -> bool {
        p.status == 404
    }
}

fn shelf() -> Value {
    let note = Note { id: 1, kind: "highlight".into(), quote: "the tide".into(), note: "Look up".into(), ..Note::default() };
    let mark = Note { id: 2, kind: "bookmark".into(), chapter: 3, pos: 3.0, ..Note::default() };
    json!({ "books": [Book { item: "b1".into(), title: "Tides".into(), format: "pdf".into(), notes: vec![note, mark], ..Book::default() }] })
}

fn fake() -> Fake {
    Fake { list: [("notes.pdf", Ok(shelf()))].into(), ..Fake::default() }
}

fn person() -> Who {
    Who { id: "ann".into(), limited: false }
}

async fn ask(f: &Fake, name: &str, params: Value) -> SourceAnswer {
    let lately = Lately::default();
    let page = Page { readers: f, who: &person(), lately: &lately, settings: Values::new() };
    let r: SourceRequest = serde_json::from_value(json!({ "type": format!("wittyink.{name}"), "params": params })).unwrap();
    page.answer(name, &r).await.unwrap()
}

#[test]
fn nobody_and_a_profile_that_may_not_read_are_not_somebody() {
    assert_eq!(who_of(None), None);
    assert_eq!(who_of(Some(&Person::default())), None);
    let reads = Person { id: "ann".into(), ..Person::default() };
    assert_eq!(who_of(Some(&reads)), Some(person()));
    assert_eq!(who_of(Some(&Person { kinds_off: vec![PersonKindsOff::Read], ..reads })), None);
}

#[tokio::test]
async fn the_page_narrows_and_each_note_can_be_removed() {
    let f = fake();
    assert_eq!(ask(&f, "notes", json!({})).await.items.len(), 2);
    let rows = ask(&f, "notes", json!({ "kind": "highlight", "filter": { "search": "LOOK" } })).await.items;
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0]["title"], "the tide");
    assert_eq!(rows[0]["subtitle"], "Look up · Tides · Page 1 · Yellow");
    assert_eq!(rows[0]["actions"][1]["action"]["params"]["note"], "1");
    assert_eq!(ask(&f, "notes", json!({ "item": "other" })).await.items.len(), 0);
    assert_eq!(ask(&f, "noteFiles", json!({ "item": "other" })).await.items.len(), 0, "nothing to save");
    assert_eq!(ask(&f, "noteBooks", json!({ "item": "b1" })).await.items.len(), 2, "and the way back");
}

#[tokio::test]
async fn a_reader_that_is_not_there_is_left_out_but_a_file_is_never_short() {
    let mut f = fake();
    assert_eq!(gather(&f, "", false).await.unwrap().len(), 1);
    f.list.insert("notes.ebook", Err(500));
    assert_eq!(gather(&f, "", false).await.unwrap().len(), 1, "a page shows what there is");
    assert_eq!(gather(&f, "", true).await.unwrap_err().status, 500, "a file doesn't leave notes out");
}

#[tokio::test]
async fn a_limited_profile_is_asked_about_every_time() {
    let (f, lately) = (fake(), Lately::default());
    let limited = Who { limited: true, ..person() };
    for _ in 0..2 {
        lately.notes(&f, &limited).await.unwrap();
    }
    assert_eq!(f.asked.lock().unwrap().iter().filter(|(n, _, _)| n == "notes.pdf").count(), 2);
}

#[tokio::test]
async fn a_note_is_removed_by_its_reader_and_only_when_it_has_it() {
    let f = fake();
    assert!(crate::host::remove(&f, "b1", 1).await.is_ok());
    assert_eq!(crate::host::remove(&f, "b1", 9).await.unwrap_err().status, 404);
}

#[tokio::test]
async fn a_file_goes_out_without_ids_and_comes_back() {
    let f = fake();
    let (name, text) = page::export(&f, &Values::new(), 5, "json", |_| String::new()).await.unwrap();
    assert_eq!(name, "notes.json");
    let (mut file, left) = File::read(text.as_bytes()).unwrap();
    assert_eq!((left, file.books[0].item.as_str(), file.books[0].notes[0].id), (0, "", 0));
    file.books.push(Book { title: "Nobody has it".into(), format: "pdf".into(), ..Book::default() });
    file.meanings.insert("yellow".into(), "Key".into());
    let lately = Lately::default();
    let page = Page { readers: &f, who: &person(), lately: &lately, settings: Values::new() };
    let r: CommandRequest = serde_json::from_value(json!({ "screen": "wittyink" })).unwrap();
    let (_, said) = page.run("notes.import", &r, Some(file.write().into_bytes())).await.unwrap();
    assert_eq!(said["meaningYellow"], "Key", "a colour with no meaning takes the file's");
    assert_eq!(page.run("notes.import", &r, Some(b"{}".to_vec())).await.unwrap_err().status, 400);
    let none = page::export(&f, &Values::new(), 5, "md", |k| if k == "q" { "nowhere".into() } else { String::new() }).await;
    assert_eq!(none.unwrap().1, "", "nothing to save is an empty file");
    let none = page::export(&f, &Values::new(), 5, "md", |k| match k {
        "item" => "b1".into(),
        "q" => "nowhere".into(),
        _ => String::new(),
    })
    .await;
    assert_eq!(none.unwrap_err().status, 404);
}

#[test]
fn every_source_and_command_of_the_screens_is_answered() {
    let screens: Value = serde_json::from_str(include_str!("../../../screens.json")).unwrap();
    let names = |list: &str, key: &str, cut: &str| -> Vec<String> {
        screens[list].as_array().unwrap().iter().map(|s| s[key].as_str().unwrap().trim_start_matches(cut).to_owned()).collect()
    };
    assert_eq!(names("sources", "type", "wittyink."), SOURCES);
    assert_eq!(names("commands", "op", "wittyink:"), COMMANDS);
}
