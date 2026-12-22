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

//! WittyInk, a module for WittyMediaServer (module API 7). The books library page is `screens.json`
//! and needs no program. This program answers only the `reader.ink` shared feature, which the reader
//! modules call when a person opens a book or changes a pen setting: it reads and writes the
//! person's own settings (`settings.json`) and keeps nothing else, so it starts for a call and stops
//! half a minute after the last one.

#[cfg(test)]
mod tests;

use serde_json::Value;
use witty::{Cx, Module, Problem, host::PersonSettings};
use witty_ink::{FEATURE, Values, answer, clean, complete};

/// The Problem for a call that can't be answered.
fn refused(detail: impl Into<String>) -> Problem {
    Problem::new(400, "INK400", "WittyInk can't keep that", detail)
}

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

// One thread is enough for work that is mostly waiting, and it keeps the module small.
#[tokio::main(flavor = "current_thread")]
async fn main() -> std::process::ExitCode {
    Module::new().feature(FEATURE, "get", get).feature(FEATURE, "put", put).run().await
}
