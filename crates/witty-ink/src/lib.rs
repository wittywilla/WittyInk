// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 WittyWilla and contributors

//! What every reader shares, with no server in it: the study tools' choices ([`settings`]), what a person writes on a
//! book ([`notes`]) and where they are in it ([`places`]), ways to narrow notes down ([`filter`]), and the one file all of
//! it is saved in and read from ([`file`], described in docs/FORMAT.md), with a Markdown copy for people
//! ([`markdown`]). A reader module and a reader app use it alike. The one thing that needs a server, WittyInk's shared
//! settings, is asked for through a trait the caller supplies ([`Features`]).

pub mod file;
pub mod filter;
pub mod markdown;
pub mod notes;
pub mod places;
pub mod settings;
pub mod shared;

pub use file::{Book, File, Fingerprint};
pub use filter::Filter;
pub use notes::Note;
pub use places::Place;
pub use settings::*;

#[cfg(test)]
mod file_tests;
#[cfg(test)]
mod tests;
