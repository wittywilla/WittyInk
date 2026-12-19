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

// The arithmetic of handwriting, with no React so it is tested on its own (tests/inkmath.test.mjs):
// pressure to width, a stroke's outline, and which stroke a point touches. Strokes are flat
// [x, y, pressure, ...] lists so a long stroke stays small on the wire and its outline is worked out
// once, then only moved with the page.

export type Tool = 'pen' | 'pencil' | 'marker' | 'eraser'
export type DrawTool = Exclude<Tool, 'eraser'>
// t: tool, w: thickness, o: opacity, a: where the stroke is anchored (the
// reader decides what that means), pts: points in the same units as w.
export type Stroke = { t: DrawTool; w: number; o: number; a: number; pts: number[] }

export const INK_COLORS = [
  '#000000', '#3a3a3c', '#636366', '#8e8e93', '#c7c7cc', '#ffffff',
  '#7f1d1d', '#c0262d', '#ff3b30', '#ff6b6b', '#ff8a00', '#ffb340',
  '#7a5c00', '#d4a000', '#ffd60a', '#1b5e20', '#2e9d4a', '#34c759',
  '#0b5d5e', '#00a6a6', '#5ac8fa', '#0a2a7a', '#0a5bd8', '#0a84ff',
  '#3d1a78', '#6e3bd8', '#af52de', '#8a1c4a', '#d6336c', '#ff6fa8',
  '#4e342e', '#8d6e63', '#c8a27a', '#1f3a4d', '#4b6a88', '#9fb4c7',
]
export const MARKER_COLORS = [
  '#ffd60a', '#fff176', '#ffe08a', '#ffb340', '#ff9f0a', '#ff8a65',
  '#ff6b6b', '#ff6fa8', '#f48fb1', '#e0a0ff', '#b39ddb', '#9fa8ff',
  '#5ac8fa', '#80deea', '#64ffda', '#69f0ae', '#b2ff59', '#d4e157',
]

/** What of a pointer event the pressure needs (a PointerEvent has all of it). */
export type PointerLike = { pointerType: string; pressure: number; tiltX?: number; tiltY?: number }

// Width multiplier for a pressure reading. Mice and fingers report 0.5 while
// pressed, which gives exactly the chosen thickness.
export const pressureScale = (p: number) => 0.3 + 1.4 * Math.min(1, Math.max(0, p))

// The pressure to store for a point: real pressure from pens only, and for
// the pencil, tilt widens the line like the side of a lead.
export function pointPressure(e: PointerLike, tool: DrawTool, usePressure: boolean): number {
  if (e.pointerType !== 'pen' || !usePressure) return 0.5
  let p = e.pressure || 0.5
  if (tool === 'pencil') p = Math.min(1, p * (1 + Math.min(1, Math.hypot(e.tiltX || 0, e.tiltY || 0) / 90) * 1.2))
  return p
}

const f = (n: number) => Math.round(n * 1000) / 1000
// A smooth curve through flat [x, y, ...] points (quadratics through the
// midpoints), continuing from the current point at xy[0], xy[1].
function curve(xy: number[]): string {
  let s = ''
  for (let i = 2; i < xy.length - 2; i += 2) s += `Q${f(xy[i])},${f(xy[i + 1])} ${f((xy[i] + xy[i + 2]) / 2)},${f((xy[i + 1] + xy[i + 3]) / 2)}`
  return s + `L${f(xy[xy.length - 2])},${f(xy[xy.length - 1])}`
}

// The centre line of a stroke (for the highlighter, drawn with a flat width).
export function centerline(pts: number[]): string {
  const xy: number[] = []
  for (let i = 0; i < pts.length; i += 3) xy.push(pts[i], pts[i + 1])
  if (xy.length === 2) xy.push(xy[0] + 0.01, xy[1])
  return `M${f(xy[0])},${f(xy[1])}` + curve(xy)
}

// The outline of a pen or pencil stroke as a filled shape whose width
// follows the pressure, with round ends.
export function outline(pts: number[], w: number, varying: boolean): string {
  const n = pts.length / 3
  const rad = (i: number) => (w / 2) * (varying ? pressureScale(pts[i * 3 + 2]) : 1)
  if (n === 0) return ''
  if (n === 1) {
    const r = rad(0), x = pts[0], y = pts[1]
    return `M${f(x - r)},${f(y)}a${f(r)},${f(r)} 0 1 0 ${f(2 * r)},0a${f(r)},${f(r)} 0 1 0 ${f(-2 * r)},0Z`
  }
  const L: number[] = [], R: number[] = []
  let r = rad(0)
  const r0 = r
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1)
    const dx = pts[b * 3] - pts[a * 3], dy = pts[b * 3 + 1] - pts[a * 3 + 1]
    const len = Math.hypot(dx, dy) || 1
    r = r * 0.5 + rad(i) * 0.5 // eases pressure spikes so they don't knot
    const nx = (-dy / len) * r, ny = (dx / len) * r
    L.push(pts[i * 3] + nx, pts[i * 3 + 1] + ny)
    R.push(pts[i * 3] - nx, pts[i * 3 + 1] - ny)
  }
  const back: number[] = []
  for (let i = R.length - 2; i >= 0; i -= 2) back.push(R[i], R[i + 1])
  return `M${f(L[0])},${f(L[1])}${curve(L)}A${f(r)},${f(r)} 0 0 0 ${f(back[0])},${f(back[1])}${curve(back)}A${f(r0)},${f(r0)} 0 0 0 ${f(L[0])},${f(L[1])}Z`
}

// Whether (x, y) is within tol of the stroke (same units as the stroke).
export function hits(pts: number[], w: number, x: number, y: number, tol: number): boolean {
  const lim = tol + w / 2
  for (let i = 0; i < pts.length; i += 3) {
    const ax = pts[i], ay = pts[i + 1]
    const bx = i + 3 < pts.length ? pts[i + 3] : ax, by = i + 3 < pts.length ? pts[i + 4] : ay
    const vx = bx - ax, vy = by - ay
    const t = vx || vy ? Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy))) : 0
    if (Math.hypot(ax + t * vx - x, ay + t * vy - y) <= lim) return true
  }
  return false
}

