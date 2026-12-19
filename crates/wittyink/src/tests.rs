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
