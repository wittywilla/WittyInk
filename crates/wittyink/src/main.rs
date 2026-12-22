// SPDX-License-Identifier: AGPL-3.0-or-later
//
// WittyInk - What every reader shares: handwriting and highlight choices, and the books library page.
// Copyright (C) 2026 WittyWilla and contributors
//
// This program is free software: you can redistribute it and/or modify
// it under the terms of the GNU Affero General Public License as published
// by the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// This program is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
// GNU Affero General Public License for more details.
//
// You should have received a copy of the GNU Affero General Public License
// along with this program. If not, see <https://www.gnu.org/licenses/>.

//! WittyInk, a module for WittyMediaServer (module API 7). The books library page is `screens.json` alone. This program
//! answers the `reader.ink` shared feature, which the reader modules call when a person opens a book or changes a pen
//! setting, and draws the notes page out of what the readers give it (`notes.ebook`, `notes.comic`, `notes.pdf`). It
//! keeps nothing but the person's own settings, so it starts for a call and stops half a minute after the last one.

mod host;
mod page;
#[cfg(test)]
mod tests;

use host::{Lately, Readers, Who, not_found, refused, who};
use page::{COMMANDS, MOST_UPLOAD, Page, SOURCES};
use serde_json::Value;
use std::sync::Arc;
use witty::{
    Cx, Module, Problem,
    host::PersonSettings,
    module::{CommandRequest, SourceAnswer, SourceRequest},
    web::{IntoResponse, Query, Response, Router, StatusCode, get as on_get, header},
};
use witty_ink::{FEATURE, Values, answer, clean, complete};

/// What the person has chosen, with the defaults where they chose nothing.
async fn current(cx: &Cx) -> Result<Values, Problem> {
    Ok(complete(&cx.host().get_settings().await?.person))
}

/// `get`: the person's choices.
async fn get(cx: Cx, _request: Value) -> Result<Value, Problem> {
    Ok(answer(&current(&cx).await?))
}

/// What a `put` call asks to keep, checked.
fn wanted(request: &Value) -> Result<Values, Problem> {
    let values = witty_ink::values_of(request).ok_or_else(|| refused("the call has no values"))?;
    clean(&values).map_err(refused)
}

/// `put`: keeps choices, all or none, and answers what the person has now.
async fn put(cx: Cx, request: Value) -> Result<Value, Problem> {
    let values = wanted(&request)?;
    cx.host().put_my_settings(&PersonSettings { values }).await?;
    Ok(answer(&current(&cx).await?))
}

/// The bytes of the file a command came with.
async fn upload(cx: &Cx, r: &CommandRequest) -> Result<Vec<u8>, Problem> {
    let mut file = cx.upload(r).await?;
    let mut out = vec![];
    while let Some(part) = file.next().await {
        out.extend_from_slice(&part?);
        if out.len() > MOST_UPLOAD {
            return Err(Problem::new(413, "INK413", "This file is too large to be notes", ""));
        }
    }
    Ok(out)
}

async fn source(cx: Cx, lately: Arc<Lately>, name: &str, r: SourceRequest) -> Result<SourceAnswer, Problem> {
    let Some(who) = who(&cx) else { return Ok(SourceAnswer::default()) };
    let page = Page { readers: &Readers(cx.host().clone()), who: &who, lately: &lately, settings: current(&cx).await? };
    page.answer(name, &r).await
}

async fn command(cx: Cx, lately: Arc<Lately>, name: &str, r: CommandRequest) -> Result<witty::Answer, Problem> {
    let who: Who = who(&cx).ok_or_else(not_found)?;
    let file = if name == "notes.import" { Some(upload(&cx, &r).await?) } else { None };
    let page = Page { readers: &Readers(cx.host().clone()), who: &who, lately: &lately, settings: current(&cx).await? };
    let (answer, values) = page.run(name, &r, file).await?;
    if !values.is_empty() {
        cx.host().put_my_settings(&PersonSettings { values }).await?;
    }
    Ok(answer)
}

type Params = Query<Vec<(String, String)>>;

/// `GET /notes.json` and `GET /notes.md`: the person's notes as a file.
async fn save(cx: Cx, ending: &str, q: Vec<(String, String)>) -> Result<Response, Problem> {
    if cx.person().is_none_or(|p| p.id.is_empty()) {
        return Err(Problem::new(401, "INK401", "sign in first", ""));
    }
    who(&cx).ok_or_else(not_found)?;
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs() as i64);
    let first = |k: &str| q.iter().find(|(n, _)| n == k).map_or(String::new(), |(_, v)| v.clone());
    let (name, text) = page::export(&Readers(cx.host().clone()), &current(&cx).await?, now, ending, first).await?;
    let ascii: String = name.chars().map(|c| if c.is_ascii_graphic() && !matches!(c, '"' | '\\') || c == ' ' { c } else { '_' }).collect();
    let mime = if ending == "json" { "application/json" } else { "text/markdown; charset=utf-8" };
    let h = [
        (header::CONTENT_TYPE, mime.to_owned()),
        (header::CONTENT_DISPOSITION, format!("attachment; filename=\"{ascii}\"; filename*=UTF-8''{}", page::escape(&name))),
        (header::CACHE_CONTROL, "no-store".to_owned()),
        (header::X_CONTENT_TYPE_OPTIONS, "nosniff".to_owned()),
    ];
    Ok((StatusCode::OK, h, text).into_response())
}

// One thread is enough for work that is mostly waiting, and it keeps the module small.
#[tokio::main(flavor = "current_thread")]
async fn main() -> std::process::ExitCode {
    let lately = Arc::new(Lately::default());
    let routes = Router::new()
        .route("/notes.json", on_get(|cx: Cx, Query(q): Params| save(cx, "json", q)))
        .route("/notes.md", on_get(|cx: Cx, Query(q): Params| save(cx, "md", q)));
    let mut m = Module::new().routes(routes).feature(FEATURE, "get", get).feature(FEATURE, "put", put);
    for name in SOURCES {
        let lately = lately.clone();
        m = m.source(&format!("wittyink.{name}"), move |cx, r| source(cx, lately.clone(), name, r));
    }
    for name in COMMANDS {
        let lately = lately.clone();
        m = m.command(name, move |cx, r| command(cx, lately.clone(), name, r));
    }
    m.run().await
}
