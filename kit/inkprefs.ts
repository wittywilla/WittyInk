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

// The handwriting preferences, with no React so they are tested on their own (tests/inkprefs.test.mjs).
// Which tool, colour, thickness and opacity is what this device remembers (`host.local`); how the pen
// behaves (pressure, pen only, a pen writes at once, the highlighter makes text highlights) is the
// person's setting, the same in every reader.

import type { DrawTool, Tool } from './inkmath'
import type { INK_SETTING_KEYS } from './settings'

export type InkPrefs = {
  tool: Tool; color: Record<DrawTool, string>; size: Record<DrawTool, number>; opacity: Record<DrawTool, number>
  pressure: boolean // pen pressure changes thickness
  penOnly: boolean // palm rejection: fingers turn pages, only a pen draws
  autoPen: boolean // a pen draws without switching to the ink tools first
  snap: boolean // highlighter strokes over text become text highlights
  recent: string[]
}
export const INK_DEF: InkPrefs = {
  tool: 'pen', color: { pen: '#0a2a7a', pencil: '#3a3a3c', marker: '#ffd60a' }, size: { pen: 2.5, pencil: 1.5, marker: 16 },
  opacity: { pen: 1, pencil: 0.85, marker: 0.4 }, pressure: true, penOnly: false, autoPen: true, snap: true, recent: [],
}

const BEHAVIOUR = ['pressure', 'penOnly', 'autoPen', 'snap'] as const satisfies readonly (typeof INK_SETTING_KEYS)[number][]
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const colour = (v: unknown, d: string) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : d)
const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d)

/** The pen's behaviour out of the person's settings: only booleans count. */
export function inkFromSettings(v: Record<string, unknown> | undefined): Partial<InkPrefs> {
  const out: Partial<InkPrefs> = {}
  for (const k of BEHAVIOUR) if (v && typeof v[k] === 'boolean') out[k] = v[k] as boolean
  return out
}

/** The preferences from what this device kept (anything, since it is read back from storage) and the person's settings. */
export function readInk(kept: unknown, settings: Record<string, unknown> | undefined): InkPrefs {
  const v = isObj(kept) ? kept : {}
  const per = (k: 'color' | 'size' | 'opacity', fix: (x: unknown, d: any) => unknown) => {
    const m = isObj(v[k]) ? (v[k] as Record<string, unknown>) : {}
    return Object.fromEntries((['pen', 'pencil', 'marker'] as const).map((t) => [t, fix(m[t], INK_DEF[k][t])])) as any
  }
  const tool = v.tool === 'pen' || v.tool === 'pencil' || v.tool === 'marker' ? v.tool : 'pen' // a new session starts with something that writes
  const recent = Array.isArray(v.recent) ? v.recent.filter((c): c is string => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)).slice(0, 10) : []
  return {
    ...INK_DEF,
    tool,
    color: per('color', colour),
    size: per('size', (x, d) => num(x, 0.25, 60, d)),
    opacity: per('opacity', (x, d) => num(x, 0.1, 1, d)),
    recent,
    ...inkFromSettings(settings),
  }
}

/** What this device keeps: the tools, not the pen's behaviour (that is a setting). */
export function toKept(p: InkPrefs): Pick<InkPrefs, 'tool' | 'color' | 'size' | 'opacity' | 'recent'> {
  return { tool: p.tool, color: p.color, size: p.size, opacity: p.opacity, recent: p.recent }
}

/** What goes to the person's settings. */
export function inkSettingsOf(p: InkPrefs): Record<(typeof BEHAVIOUR)[number], boolean> {
  return { pressure: p.pressure, penOnly: p.penOnly, autoPen: p.autoPen, snap: p.snap }
}
