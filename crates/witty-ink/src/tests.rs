// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 WittyWilla and contributors

use super::*;
use serde_json::{Value, json};

const SETTINGS: &str = include_str!("../../../settings.json");
const CONTRACT: &str = include_str!("../../../schemas/reader.ink.json");
const MANIFEST: &str = include_str!("../../../witty.json");

fn values(v: Value) -> Values {
    v.as_object().unwrap().iter().map(|(k, v)| (k.clone(), v.clone())).collect()
}

fn json_of(text: &str) -> Value {
    serde_json::from_str(text).unwrap()
}

#[test]
fn the_keys_are_the_settings_of_settings_json() {
    let settings = json_of(SETTINGS);
    let mut in_file: Vec<&str> = settings["properties"].as_object().unwrap().keys().map(String::as_str).collect();
    let mut here: Vec<&str> = BEHAVIOUR.iter().chain(MEANINGS.iter()).copied().collect();
    in_file.sort_unstable();
    here.sort_unstable();
    assert_eq!(in_file, here);
    for (k, p) in settings["properties"].as_object().unwrap() {
        assert_eq!(p["x-witty-scope"], "person", "{k} is each person's own");
    }
}

#[test]
fn the_defaults_are_those_of_settings_json() {
    let settings = json_of(SETTINGS);
    for (k, v) in defaults() {
        assert_eq!(settings["properties"][&k]["default"], v, "{k}");
    }
    assert_eq!(MEANING_MAX as u64, settings["properties"]["meaningBlue"]["maxLength"].as_u64().unwrap());
}

#[test]
fn the_contract_is_the_one_the_manifest_provides() {
    let contract = json_of(CONTRACT);
    let manifest = json_of(MANIFEST);
    let provided = &manifest["provides"][0];
    assert_eq!(contract["name"], FEATURE);
    assert_eq!(provided["name"], FEATURE);
    assert_eq!(contract["version"], VERSION);
    assert_eq!(provided["version"], VERSION);
    assert_eq!(provided["contract"], "schemas/reader.ink.json");
    let calls: Vec<&str> = contract["calls"].as_array().unwrap().iter().map(|c| c["name"].as_str().unwrap()).collect();
    assert_eq!(calls, ["get", "put"]);
    // The contract names the same keys, with the same limits.
    let named = &contract["calls"][1]["request"]["properties"]["values"]["properties"];
    let mut keys: Vec<&str> = named.as_object().unwrap().keys().map(String::as_str).collect();
    keys.sort_unstable();
    let mut mine: Vec<&str> = BEHAVIOUR.iter().chain(MEANINGS.iter()).copied().collect();
    mine.sort_unstable();
    assert_eq!(keys, mine);
    assert_eq!(named["meaningPink"]["maxLength"].as_u64().unwrap(), MEANING_MAX as u64);
}

#[test]
fn the_examples_of_the_contract_are_what_the_code_answers() {
    let contract = json_of(CONTRACT);
    let get = &contract["calls"][0]["examples"][0];
    assert_eq!(answer(&complete(&Values::new())), get["response"]);
    // A put answers with every choice, the ones sent over the ones the person had.
    let mut now = complete(&Values::new());
    now.extend(clean(&values(json!({ "pressure": false, "meaningBlue": " Question " }))).unwrap());
    assert_eq!(
        answer(&now),
        json!({ "values": { "pressure": false, "penOnly": false, "autoPen": true, "snap": true, "meaningYellow": "", "meaningGreen": "", "meaningBlue": "Question", "meaningPink": "" } })
    );
    // The example that witty test tries (it calls with no person, and an example must fit the request schema).
    let examples = contract["calls"][1]["examples"].as_array().unwrap();
    let tried: Vec<&Value> = examples.iter().map(|e| &e["problem"]["status"]).collect();
    assert_eq!(tried, [403]);
}

#[test]
fn what_a_person_chose_is_kept_over_the_defaults() {
    let v =
        complete(&values(json!({ "pressure": false, "meaningBlue": "  Question ", "penOnly": "yes", "font": "serif", "meaningPink": 7 })));
    assert_eq!(v["pressure"], false);
    assert_eq!(v["penOnly"], false, "a value of the wrong kind is the default");
    assert_eq!(v["meaningBlue"], "Question");
    assert_eq!(v["meaningPink"], "");
    assert!(!v.contains_key("font"), "a reader's own choice is not the study tools'");
    assert_eq!(v.len(), 8);
}

#[test]
fn a_put_is_all_or_nothing() {
    assert!(clean(&Values::new()).is_err());
    assert_eq!(
        clean(&values(json!({ "snap": false, "meaningGreen": " Definition " }))).unwrap(),
        values(json!({ "snap": false, "meaningGreen": "Definition" }))
    );
    assert_eq!(clean(&values(json!({ "meaningGreen": "" }))).unwrap()["meaningGreen"], "", "an empty meaning clears it");
    assert!(clean(&values(json!({ "snap": true, "pressure": 1 }))).unwrap_err().contains("pressure"));
    assert!(clean(&values(json!({ "font": "serif" }))).unwrap_err().contains("font"));
    let long = "é".repeat(MEANING_MAX + 1);
    assert!(clean(&values(json!({ "meaningYellow": long }))).is_err());
    let fits = "é".repeat(MEANING_MAX);
    assert!(clean(&values(json!({ "meaningYellow": fits }))).is_ok(), "the limit is characters, not bytes");
}

#[test]
fn a_readers_settings_split_into_the_study_tools_and_its_own() {
    let (ink, own) = split(values(json!({ "pressure": true, "font": "serif", "meaningYellow": "Key", "perBook": { "a": 1 } })));
    assert_eq!(ink.keys().map(String::as_str).collect::<Vec<_>>(), ["meaningYellow", "pressure"]);
    assert_eq!(own.keys().map(String::as_str).collect::<Vec<_>>(), ["font", "perBook"]);
    assert!(is_ink_key("autoPen") && !is_ink_key("font"));
}

#[test]
fn an_answer_is_read_back() {
    let a = answer(&complete(&Values::new()));
    assert_eq!(values_of(&a).unwrap(), complete(&Values::new()));
    assert_eq!(values_of(&json!({})), None);
    assert_eq!(values_of(&json!({ "values": 3 })), None);
}
