// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 WittyWilla and contributors

//! The `reader.ink` shared feature: what a person has chosen for handwriting (pen pressure, only a pen
//! draws, a pen writes at once, the highlighter makes text highlights) and for what each highlight
//! colour means. The choices are WittyInk's person settings (`settings.json`), the same in every reader.
//! WittyInk answers the feature with a program that runs only while a reader asks; a reader module
//! (WittyEbook, WittyComics, WittyPDF) uses this crate to merge the choices into its own
//! `/reader/settings` and to send changed ones on, so the view sees one settings object and never
//! knows which module keeps which key.
//!
//! A reader module lists the feature in its `witty.json`:
//!
//! ```json
//! "permissions": [ { "capability": "features.use", "why": "...", "features": ["reader.ink"] } ],
//! "uses": [ { "name": "reader.ink", "range": ">=1.0.0 <2.0.0", "optional": true } ]
//! ```
//!
//! `optional` is what keeps a reader working when WittyInk is not installed: [`fetch`] then answers
//! nothing and [`store`] drops the choices.

use serde_json::{Map, Value, json};
use std::collections::BTreeMap;
use witty::{HostClient, Problem};

/// The feature's name.
pub const FEATURE: &str = "reader.ink";
/// The versions of the contract a reader module works with.
pub const RANGE: &str = ">=1.0.0 <2.0.0";
/// The contract's own version.
pub const VERSION: &str = "1.0.0";

/// The longest meaning a person may give a highlight colour, in characters.
pub const MEANING_MAX: usize = 40;

/// What the pen does, which are booleans.
pub const BEHAVIOUR: [&str; 4] = ["pressure", "penOnly", "autoPen", "snap"];
/// What each of the four named highlight colours means to the person, which are text.
pub const MEANINGS: [&str; 4] = ["meaningYellow", "meaningGreen", "meaningBlue", "meaningPink"];

/// Settings by key.
pub type Values = BTreeMap<String, Value>;

/// Whether a key of a reader's settings is one of the study tools'.
pub fn is_ink_key(key: &str) -> bool {
    BEHAVIOUR.contains(&key) || MEANINGS.contains(&key)
}

/// What the person has when they chose nothing.
pub fn defaults() -> Values {
    let mut v: Values = BEHAVIOUR.iter().map(|k| ((*k).to_owned(), Value::Bool(matches!(*k, "pressure" | "autoPen" | "snap")))).collect();
    v.extend(MEANINGS.iter().map(|k| ((*k).to_owned(), Value::String(String::new()))));
    v
}

/// What a person has chosen, with the defaults where they chose nothing. Keys that are not the study tools' are dropped,
/// and so is a value of the wrong kind.
pub fn complete(chosen: &Values) -> Values {
    let mut v = defaults();
    for (k, c) in chosen {
        if let Ok(c) = check(k, c) {
            v.insert(k.clone(), c);
        }
    }
    v
}

/// One value, as it is kept: a boolean, or a meaning without the spaces around it.
fn check(key: &str, value: &Value) -> Result<Value, String> {
    if BEHAVIOUR.contains(&key) {
        return value.as_bool().map(Value::Bool).ok_or_else(|| format!("{key} is on or off"));
    }
    if MEANINGS.contains(&key) {
        let text = value.as_str().ok_or_else(|| format!("{key} is text"))?.trim();
        return if text.chars().count() <= MEANING_MAX {
            Ok(Value::String(text.to_owned()))
        } else {
            Err(format!("{key} is at most {MEANING_MAX} characters"))
        };
    }
    Err(format!("{key} is not one of the study tools' choices"))
}

/// The choices of a `put` call, checked: at least one, and every one a choice with a value that fits.
/// Nothing is kept when one is wrong, so the answer is the first thing that is.
pub fn clean(values: &Values) -> Result<Values, String> {
    if values.is_empty() {
        return Err("there is nothing to keep".to_owned());
    }
    values.iter().map(|(k, v)| check(k, v).map(|c| (k.clone(), c))).collect()
}

/// A reader's settings split in two: the study tools' choices, and the reader's own.
pub fn split(all: Values) -> (Values, Values) {
    all.into_iter().partition(|(k, _)| is_ink_key(k))
}

/// The answer of the `get` call, or of `put`: `{"values": {...}}`.
pub fn answer(values: &Values) -> Value {
    json!({ "values": values })
}

/// Reads the `values` of an answer of `get` or `put`.
pub fn values_of(answer: &Value) -> Option<Values> {
    let map: &Map<String, Value> = answer.get("values")?.as_object()?;
    Some(map.iter().map(|(k, v)| (k.clone(), v.clone())).collect())
}

/// The person's choices, from WittyInk, as the person who asks. Nothing when no module provides the
/// feature or it can't answer: a reader then shows its own settings alone.
pub async fn fetch(host: &HostClient) -> Option<Values> {
    values_of(&host.call_feature(FEATURE, "get", &json!({})).await.ok()?)
}

/// Keeps changed choices with WittyInk, and answers what the person has now. Nothing when no
/// module provides the feature; a problem when it refuses a value (400), which a reader passes on.
pub async fn store(host: &HostClient, changes: &Values) -> Result<Option<Values>, Problem> {
    if changes.is_empty() {
        return Ok(None);
    }
    match host.call_feature(FEATURE, "put", &json!({ "values": changes })).await {
        Ok(a) => Ok(values_of(&a)),
        Err(p) if p.status == 404 => Ok(None),
        Err(p) => Err(p),
    }
}

#[cfg(test)]
mod tests;
