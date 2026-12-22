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

import { laterSaver } from './settings'
import type { ReaderHost } from './host'
import { centerline, INK_COLORS, MARKER_COLORS, outline, type DrawTool, type Stroke, type Tool } from './inkmath'
import { readInk, toKept, inkSettingsOf, type InkPrefs } from './inkprefs'
import { memo, useRef, useState, type ReactNode } from 'react'
import { colourWords } from './colornames'
import { roveKey } from './roving'
import { IconEraser, IconMarker, IconMore, IconPen, IconPencil, IconRedo, IconUndo } from './icons'

export * from './inkmath'
export * from './inkprefs'

// Handwriting for the readers: pen, pencil and highlighter strokes with pen
// pressure and tilt, an eraser, and the tool settings. Strokes are flat
// [x, y, pressure, ...] lists so a long stroke stays small on the wire and
// its outline is worked out once, then only moved with the page.

const TOOLS: [Tool, ReactNode, string][] = [['pen', <IconPen />, 'Pen'], ['pencil', <IconPencil />, 'Pencil'], ['marker', <IconMarker />, 'Highlighter'], ['eraser', <IconEraser />, 'Eraser']]
const SIZES: Record<DrawTool, number[]> = { pen: [0.75, 1.5, 2.5, 4, 6, 9], pencil: [0.5, 1, 1.5, 2.5, 4, 6], marker: [8, 12, 16, 22, 30, 40] }

// The handwriting preferences are in inkprefs.ts (no React, so they are tested on their own).
const inkSavers = new WeakMap<object, (values: Record<string, unknown>) => void>()
function inkSaver(host?: Pick<ReaderHost, 'settings'>) {
  if (!host?.settings) return null
  let s = inkSavers.get(host)
  if (!s) { const st = host.settings; s = laterSaver((v) => st.save(v)); inkSavers.set(host, s) }
  return s
}
/** The preferences: the tools as this device kept them, the pen's behaviour as the person's settings have it. */
export function loadInk(host?: Pick<ReaderHost, 'settings' | 'local'>): InkPrefs {
  return readInk(host?.local?.get('ink'), host?.settings?.get())
}
export function saveInk(p: InkPrefs, host?: Pick<ReaderHost, 'settings' | 'local'>) {
  host?.local?.set('ink', toKept(p))
  inkSaver(host)?.(inkSettingsOf(p))
}

// One stroke as SVG, in its own units; the caller positions and scales it.
export const InkStroke = memo(function InkStroke({ s, color, blend, grain = 'ink-grain' }: { s: Stroke; color: string; blend: boolean; grain?: string }) {
  if (s.t === 'marker') {
    return <path d={centerline(s.pts)} fill="none" stroke={color} strokeWidth={s.w} strokeLinecap="round" strokeLinejoin="round" opacity={s.o} style={blend ? { mixBlendMode: 'multiply' } : undefined} />
  }
  return <path d={outline(s.pts, s.w, true)} fill={color} opacity={s.o} filter={s.t === 'pencil' ? `url(#${grain})` : undefined} />
})

// Pencil grain. The frequency is per stroke unit: 9 suits strokes kept in
// ems (about 16 px each), 0.7 suits PDF points.
export const InkDefs = ({ id = 'ink-grain', freq = 9 }: { id?: string; freq?: number }) => (
  <defs>
    <filter id={id} x="-10%" y="-10%" width="120%" height="120%">
      <feTurbulence type="fractalNoise" baseFrequency={freq} numOctaves="1" seed="4" result="n" />
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -2 1.6" result="m" />
      <feComposite in="SourceGraphic" in2="m" operator="in" />
    </filter>
  </defs>
)

// A colour to pick, as the dot the style sheet draws.
const dot = (c: string) => ({ ['--dot' as string]: c })
// How full a range input's track is drawn (see .rd-range).
const pct = (v: number, min: number, max: number) => ({ ['--pct' as string]: `${((v - min) / (max - min)) * 100}%` })

// How large a thickness is drawn in its button, in pixels.
const dotSize = (s: number, t: DrawTool) => Math.min(22, Math.max(3, t === 'marker' ? s / 2 : s * 1.6))

// The ink toolbar: tools, colours, thickness, opacity and pen settings.
export function InkBar({ p, set, undo, redo, canUndo, canRedo, done, extra }: {
  p: InkPrefs; set: (v: Partial<InkPrefs>) => void; undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean; done: () => void; extra?: React.ReactNode
}) {
  const [open, setOpen] = useState<null | 'color' | 'more'>(null)
  const bar = useRef<HTMLDivElement | null>(null)
  const swatch = useRef<HTMLButtonElement | null>(null)
  const moreBtn = useRef<HTMLButtonElement | null>(null)
  const t: DrawTool = p.tool === 'eraser' ? 'pen' : p.tool
  const color = p.color[t]
  const pick = (c: string) => {
    set({ color: { ...p.color, [t]: c }, recent: [c, ...p.recent.filter((x) => x !== c)].slice(0, 10), tool: t })
    setOpen(null)
  }
  const palette = t === 'marker' ? MARKER_COLORS : INK_COLORS
  return (
    <div className="ink-bar" role="toolbar" aria-label="Handwriting tools" ref={bar} onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        const tag = (e.target as HTMLElement).tagName
        if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); const back = open === 'color' ? swatch.current : moreBtn.current; setOpen(null); back?.focus() }
        else if (!(e.target as HTMLElement).closest('.ink-pop') && tag !== 'INPUT' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End')) {
          const row = bar.current?.querySelector<HTMLElement>('.ink-row')
          if (row && roveKey(row, e.key)) e.preventDefault()
        }
      }}>
      <div className="ink-row">
        {TOOLS.map(([v, icon, label]) => (
          <button key={v} className={'ink-tool' + (p.tool === v ? ' on' : '')} aria-pressed={p.tool === v} title={`${label}${v === 'eraser' ? ' (e)' : ''}`} aria-label={label} onClick={() => set({ tool: v })}>{icon}</button>
        ))}
        <span className="ink-sep" />
        <button ref={swatch} className="ink-swatch" style={dot(color)} aria-label={`Colour: ${colourWords(color)}`} aria-haspopup="true" aria-expanded={open === 'color'} title="Colour" onClick={() => setOpen(open === 'color' ? null : 'color')} />
        {p.recent.filter((c) => c !== color).slice(0, 4).map((c) => <button key={c} className="ink-swatch sm" style={dot(c)} aria-label={`Colour: ${colourWords(c)}`} title={colourWords(c)} onClick={() => pick(c)} />)}
        <span className="ink-sep" />
        <div className="ink-sizes" role="radiogroup" aria-label="Thickness">
          {SIZES[t].map((s) => (
            <button key={s} role="radio" aria-checked={p.size[t] === s} className={p.size[t] === s ? 'on' : ''} title={`${s} px`} aria-label={`${s} pixels`} onClick={() => set({ size: { ...p.size, [t]: s }, tool: p.tool === 'eraser' ? t : p.tool })}>
              <i style={{ width: dotSize(s, t), height: dotSize(s, t) }} />
            </button>
          ))}
        </div>
        <span className="ink-sep" />
        <button className="ink-tool" onClick={undo} disabled={!canUndo} aria-label="Undo" title="Undo (Ctrl+Z)"><IconUndo /></button>
        <button className="ink-tool" onClick={redo} disabled={!canRedo} aria-label="Redo" title="Redo (Ctrl+Y)"><IconRedo /></button>
        <button ref={moreBtn} className={'ink-tool' + (open === 'more' ? ' on' : '')} aria-haspopup="true" onClick={() => setOpen(open === 'more' ? null : 'more')} aria-expanded={open === 'more'} aria-label="Pen settings" title="Pen settings"><IconMore /></button>
        {extra}
        <span className="ink-sep" />
        <button className="btn sm primary ink-done" onClick={done}>Done</button>
      </div>
      {open === 'color' && (
        <div className="ink-pop">
          <div className="ink-grid" role="group" aria-label="Colours">{palette.map((c) => <button key={c} className={'ink-swatch' + (c === color ? ' on' : '')} style={dot(c)} aria-label={colourWords(c)} title={colourWords(c)} aria-pressed={c === color} onClick={() => pick(c)} />)}</div>
          {t !== 'marker' && <div className="ink-grid">{MARKER_COLORS.slice(0, 6).map((c) => <button key={c} className="ink-swatch" style={dot(c)} aria-label={colourWords(c)} title={colourWords(c)} onClick={() => pick(c)} />)}</div>}
          <label className="ink-field">Any colour <input type="color" value={color} onChange={(e) => pick(e.target.value)} /></label>
        </div>
      )}
      {open === 'more' && (
        <div className="ink-pop ink-more">
          <label className="ink-field">Thickness <span className="muted">{p.size[t]} px</span>
            <input type="range" className="rd-range" style={pct(p.size[t], t === 'marker' ? 4 : 0.25, t === 'marker' ? 60 : 16)} min={t === 'marker' ? 4 : 0.25} max={t === 'marker' ? 60 : 16} step={0.25} value={p.size[t]} onChange={(e) => set({ size: { ...p.size, [t]: Number(e.target.value) } })} />
          </label>
          <label className="ink-field">Opacity <span className="muted">{Math.round(p.opacity[t] * 100)}%</span>
            <input type="range" className="rd-range" style={pct(p.opacity[t], 0.1, 1)} min={0.1} max={1} step={0.05} value={p.opacity[t]} onChange={(e) => set({ opacity: { ...p.opacity, [t]: Number(e.target.value) } })} />
          </label>
          <label className="check-row"><input type="checkbox" checked={p.pressure} onChange={(e) => set({ pressure: e.target.checked })} /> Pen pressure changes thickness</label>
          <label className="check-row"><input type="checkbox" checked={p.penOnly} onChange={(e) => set({ penOnly: e.target.checked })} /> Only a pen draws (fingers turn pages)</label>
          <label className="check-row"><input type="checkbox" checked={p.autoPen} onChange={(e) => set({ autoPen: e.target.checked })} /> Draw with a pen any time</label>
          <label className="check-row"><input type="checkbox" checked={p.snap} onChange={(e) => set({ snap: e.target.checked })} /> Highlighter over text makes a text highlight</label>
          <p className="muted small">A pen's eraser end or side button erases. Pencil lines widen when the pen is tilted.</p>
        </div>
      )}
    </div>
  )
}
