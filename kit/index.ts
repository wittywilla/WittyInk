// SPDX-License-Identifier: AGPL-3.0-or-later
//
// WittyInk - What every reader shares: annotations, notes, definitions, citations and handwriting.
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

// WittyInk's kit: what the WittyEbook, WittyPDF and WittyComics readers share. The
// reader host adapter, annotations with undo, highlight colours and their
// meanings, the notes panel, definitions, citations, and handwriting with pen
// pressure (pen, pencil, highlighter, eraser).
import './reader.css'

export * from './host'
export * from './context'
export * from './history'
export * from './labels'
export * from './icons'
export * from './ink'
export * from './tools'
export * from './settings'
export { remoteKey, roveKey } from './roving'
