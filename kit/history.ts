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

// Undo and redo for annotations, with no React so it is tested on its own (tests/history.test.mjs).

/** The most steps kept: older ones are forgotten. */
export const HISTORY_MAX = 200

/** Steps to undo and redo. A new step ends what could be redone. */
export class UndoHistory<T> {
  private undos: T[] = []
  private redos: T[] = []
  /** Adds a step that was just done. */
  push(step: T): void {
    this.undos = [...this.undos.slice(-(HISTORY_MAX - 1)), step]
    this.redos = []
  }
  /** The step to undo, which can then be redone; nothing when there is none. */
  undo(): T | undefined {
    const s = this.undos.pop()
    if (s !== undefined) this.redos.push(s)
    return s
  }
  /** The step to redo, which can then be undone again. */
  redo(): T | undefined {
    const s = this.redos.pop()
    if (s !== undefined) this.undos.push(s)
    return s
  }
  get canUndo(): boolean { return this.undos.length > 0 }
  get canRedo(): boolean { return this.redos.length > 0 }
}
