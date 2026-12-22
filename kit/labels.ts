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

// What each highlight colour means to a reader ("Definition", "Question"), with no React so it is tested
// on its own (tests/labels.test.mjs). The same in every book: this device keeps what was typed, and the
// person's settings (WittyInk's "What each highlight colour means") say the four named colours.

/** The longest meaning a person may give a colour. */
export const MEANING_MAX = 40
/** The setting that names what a highlight colour means (INK_SETTING_KEYS has the four). */
export const meaningKey = (colour: string) => 'meaning' + colour[0].toUpperCase() + colour.slice(1)

/** The four named highlight colours, in the order the selection bar shows them. */
export const NAMED_COLORS = ['yellow', 'green', 'blue', 'pink'] as const

/** The meanings: the device's, then the settings' for the named colours (an empty one clears it). */
export function readLabels(kept: unknown, settings: Record<string, unknown> | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  if (typeof kept === 'object' && kept !== null && !Array.isArray(kept)) {
    for (const [k, v] of Object.entries(kept)) if (typeof v === 'string' && v.trim()) out[k] = v.trim().slice(0, MEANING_MAX)
  }
  for (const c of NAMED_COLORS) {
    const v = settings?.[meaningKey(c)]
    if (typeof v !== 'string') continue
    if (v.trim()) out[c] = v.trim().slice(0, MEANING_MAX)
    else delete out[c]
  }
  return out
}

/** The meanings after one colour is given a meaning (or none), and the setting to save when it is a named colour. */
export function withLabel(cur: Record<string, string>, color: string, label: string): { labels: Record<string, string>; setting?: Record<string, string> } {
  const labels = { ...cur, [color]: label }
  if (!label) delete labels[color]
  return { labels, ...((NAMED_COLORS as readonly string[]).includes(color) && { setting: { [meaningKey(color)]: label.slice(0, MEANING_MAX) } }) }
}
