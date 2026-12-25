// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 WittyWilla and contributors
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Ann, BookMeta, ReaderHost } from './host'
import { notesMarkdown, notesName, wanted, type NoteFilter } from './notes'
import { HostContext, useHost } from './context'
import { laterSaver } from './settings'
import { UndoHistory } from './history'
import { NAMED_COLORS, readLabels, withLabel } from './labels'
import { IconClose, IconZoomIn } from './icons'
import { panelFocus } from './focus'
import { colourWords } from './colornames'
import { roveKey } from './roving'
import { MARKER_COLORS } from './inkmath'

export type { Ann } from './host'
export { cite, notesMarkdown, notesName } from './notes'

// What the EPUB and PDF readers share: the account's annotations with undo,
// highlight colours and their meanings, the notes panel, definitions,
// citations and Markdown export. "Chapter" is a chapter in an EPUB and a
// page in a PDF.

export const NAMED: Record<string, string> = { yellow: '#ffd60a', green: '#34c759', blue: '#0a84ff', pink: '#ff375f' }
export const QUICK: string[] = [...NAMED_COLORS]
export const hex = (c: string) => NAMED[c] || c || NAMED.yellow
// One name per colour, so labels and filters treat #ffd60a and "yellow" alike.
export const colorName = (c: string) => Object.keys(NAMED).find((k) => NAMED[k] === c.toLowerCase()) || c
// A highlight colour as a see-through fill.
export function fill(c: string, a = 0.38) {
  const h = hex(c)
  return `rgba(${parseInt(h.slice(1, 3), 16)},${parseInt(h.slice(3, 5), 16)},${parseInt(h.slice(5, 7), 16)},${a})`
}

// A highlight colour as the dot the style sheet draws.
const dot = (c: string) => ({ ['--dot' as string]: hex(c) })

// ---------------------------------------------------------------- annotations

type Op = { kind: 'add' | 'del'; ann: Ann }
const byPos = (a: Ann, b: Ann) => a.pos - b.pos || a.id - b.id

// The book's annotations (from the host), with undo and redo. Deletes show
// at once and come back if saving fails.
export function useAnnotations() {
  const host = useHost()
  const toast = host.toast
  const [anns, setAnns] = useState<Ann[]>([])
  // Whether they are here yet, and whether they couldn't be read: an empty list alone says neither.
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [, setHistory] = useState(0)
  const history = useRef(new UndoHistory<Op>())
  const read = async () => { setState('loading'); try { setAnns(await host.annotations.list()); setState('ready') } catch (e) { setState('failed'); throw e } }
  useEffect(() => { read().catch(() => {}) }, [host.key]) // eslint-disable-line react-hooks/exhaustive-deps

  const create = async (a: Partial<Ann>): Promise<Ann | null> => {
    try {
      const n = await host.annotations.add({ prefix: '', suffix: '', note: '', ...a, id: 0 })
      setAnns((x) => [...x, n].sort(byPos))
      return n
    } catch (e: any) { toast(e.message); return null }
  }
  const update = async (a: Ann, patch: Partial<Ann>) => {
    try { await host.annotations.update(a, patch); setAnns((x) => x.map((y) => (y.id === a.id ? { ...y, ...patch } : y))) } catch (e: any) { toast(e.message) }
  }
  const record = (op: Op) => { history.current.push(op); setHistory((h) => h + 1) }
  const remove = async (a: Ann, undoable = true) => {
    setAnns((x) => x.filter((y) => y.id !== a.id))
    try { await host.annotations.remove(a); if (undoable) record({ kind: 'del', ann: a }) } catch (e: any) { toast(e.message); setAnns((x) => [...x, a].sort(byPos)) }
  }
  const add = async (a: Partial<Ann>) => { const n = await create(a); if (n) record({ kind: 'add', ann: n }); return n }
  // A re-created annotation gets a new id; the op keeps the object, so
  // later steps follow it.
  const apply = async (op: Op, reverse: boolean) => {
    if ((op.kind === 'add') !== reverse) { const n = await create(op.ann); if (n) op.ann = n }
    else await remove(op.ann, false)
  }
  const undo = async () => { const op = history.current.undo(); if (!op) return; await apply(op, true); setHistory((h) => h + 1) }
  const redo = async () => { const op = history.current.redo(); if (!op) return; await apply(op, false); setHistory((h) => h + 1) }
  // The notes as they are kept now: after a file of notes was added.
  const reload = async () => { try { await read() } catch (e: any) { toast(e.message) } }
  return { anns, state, reload, create, add, update, remove, undo, redo, canUndo: history.current.canUndo, canRedo: history.current.canRedo }
}

// ---------------------------------------------------------------- labels

// What each highlight colour means to the reader ("Definition", "Question"…),
// the same in every book: kept on this device, and for the four named colours
// the person's settings (WittyInk's settings.json) too.
export function useColorLabels() {
  const host = useContext(HostContext)
  const [labels, setLabels] = useState<Record<string, string>>(() => readLabels(host?.local.get('labels'), host?.settings.get()))
  const save = useMemo(() => laterSaver(host ? (v) => host.settings.save(v) : undefined), [host])
  const set = (color: string, label: string) => setLabels((cur) => {
    const { labels: n, setting } = withLabel(cur, color, label)
    host?.local.set('labels', n)
    if (setting) save(setting)
    return n
  })
  return [labels, set] as const
}

// ---------------------------------------------------------------- pieces

// A side panel (contents, notes, search, settings): a header with its title
// and a close button, a body that scrolls, and a backdrop that closes it.
// The current entry (`.on`) is scrolled into view when it opens.
const FOCUS_SEL = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
/** A television's arrows in a panel: Up and Down go to the thing before or after, and Left and Right too, except in
 *  what uses those itself (a slider, a field). True when one did. */
function remoteStep(e: { key: string; defaultPrevented: boolean; target: EventTarget }, panel: HTMLElement | null): boolean {
  if (!panel || e.defaultPrevented || !document.documentElement.classList.contains('tv-mode')) return false
  const by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]
  const on = e.target as HTMLElement
  if (!by || (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && on.matches('input:not([type=checkbox], [type=radio]), textarea, select')) return false
  const all = [...panel.querySelectorAll<HTMLElement>(FOCUS_SEL)].filter((x) => x.offsetParent !== null)
  const next = all[all.indexOf(on) + by]
  next?.focus({ preventScroll: true })
  next?.scrollIntoView({ block: 'nearest' })
  return true
}

export function Sheet({ title, actions, onClose, children }: { title: string; actions?: ReactNode; onClose: () => void; children: ReactNode }) {
  const body = useRef<HTMLDivElement | null>(null)
  const panel = useRef<HTMLElement | null>(null)
  // Who opened the panel, read while it first draws: a field in it (the search box) may take
  // focus before any effect runs.
  const opener = useRef(typeof document === 'undefined' ? null : (document.activeElement as HTMLElement | null))
  useEffect(() => { body.current?.querySelector('.on')?.scrollIntoView({ block: 'center' }) }, [title])
  // Focus goes into the panel when it opens (focus.ts), unless something in it took it already,
  // and back to where it was when it closes, so a keyboard or a remote never loses its place.
  useEffect(() => {
    const p = panel.current
    const before = opener.current
    if (p && !p.contains(document.activeElement)) panelFocus<HTMLElement>(p, body.current)?.focus({ preventScroll: true })
    return () => {
      const now = document.activeElement
      if (before && before !== document.body && before.isConnected && (!now || now === document.body || p?.contains(now))) before.focus({ preventScroll: true })
    }
  }, [])
  return (
    <>
      <div className="rd-scrim" onClick={onClose} aria-hidden="true" />
      <aside className="rd-panel" role="dialog" aria-label={title} ref={panel} onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); e.stopPropagation(); onClose() }
        else if (remoteStep(e, panel.current)) e.preventDefault()
        else if (e.key === 'Tab' && panel.current) { // the panel is a dialog: Tab stays inside it
          const f = [...panel.current.querySelectorAll<HTMLElement>(FOCUS_SEL)].filter((x) => x.offsetParent !== null)
          if (!f.length) return
          const first = f[0], last = f[f.length - 1]
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
        }
      }}>
        <header className="rd-panel-head">
          <h2>{title}</h2>
          {actions}
          <button className="ibtn sm" onClick={onClose} aria-label="Close" title={document.documentElement.classList.contains('tv-mode') ? 'Close' : 'Close (Esc)'}><IconClose /></button>
        </header>
        <div className="rd-panel-body" ref={body}>{children}</div>
      </aside>
    </>
  )
}

// One setting: its name (and current value) over its control.
export function Field({ label, value, children }: { label: string; value?: ReactNode; children: ReactNode }) {
  return (
    <div className="rd-field" role="group" aria-label={label}>
      <div className="rd-field-head"><span>{label}</span>{value !== undefined && <span className="rd-value">{value}</span>}</div>
      {children}
    </div>
  )
}

// A range input whose filled part shows the value.
export function Range({ value, min, max, step, onChange, label, valueText, dir }: {
  value: number; min: number; max: number; step?: number; onChange: (v: number) => void; label: string; valueText?: string; dir?: 'ltr' | 'rtl'
}) {
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0
  return (
    <input type="range" className="rd-range" dir={dir} min={min} max={max} step={step} value={value} aria-label={label} aria-valuetext={valueText}
      style={{ ['--pct' as string]: `${pct}%` }} onChange={(e) => onChange(Number(e.target.value))} />
  )
}

export function Palette({ current, labels, onPick }: { current: string; labels: Record<string, string>; onPick: (c: string) => void }) {
  return (
    <div className="ep-palette" role="group" aria-label="Colors">
      {[...QUICK, ...MARKER_COLORS.filter((c) => !Object.values(NAMED).includes(c))].map((c) => (
        <button key={c} className={'ep-dot' + (current === c ? ' on' : '')} style={dot(c)} title={labels[c] || colourWords(c)} aria-label={labels[c] || colourWords(c)} aria-pressed={current === c} onClick={() => onPick(c)} />
      ))}
      <input type="color" aria-label="Any color" value={hex(current)} onChange={(e) => onPick(colorName(e.target.value))} />
    </div>
  )
}

// A word's definitions, from the host's dictionary.
export function Define({ word, onClose }: { word: string; onClose: () => void }) {
  const host = useHost()
  const [res, setRes] = useState<{ list: any[] | null; error?: string }>({ list: null })
  useEffect(() => {
    setRes({ list: null })
    if (!host.define) { setRes({ list: [], error: 'No dictionary is available here.' }); return }
    host.define(word).then((list) => setRes({ list })).catch((e) => setRes({ list: [], error: e.message }))
  }, [word]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="ep-define" role="dialog" aria-label={`Definition of ${word}`} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose() } }}>
      <div className="ep-head"><h3>{word}</h3><button className="ibtn sm" onClick={onClose} aria-label="Close"><IconClose /></button></div>
      {res.list === null && <div className="spinner" role="status" aria-label="Looking it up" />}
      {res.list?.length === 0 && <p className="muted">{res.error || 'No definition found.'}</p>}
      {res.list?.slice(0, 2).map((e: any, i: number) => (
        <div key={i}>
          {e.phonetic && <div className="muted">{e.phonetic}</div>}
          {e.meanings?.map((m: any, j: number) => (
            <div key={j} className="ep-sense"><i>{m.partOfSpeech}</i>
              <ol>{m.definitions.map((d: any, k: number) => <li key={k}>{d.definition}{d.example && <div className="muted">“{d.example}”</div>}</li>)}</ol>
            </div>
          ))}
        </div>
      ))}
      <button className="ep-more-link" onClick={() => void host.open(`https://en.wiktionary.org/wiki/${encodeURIComponent(word)}`)}>More on Wiktionary ↗</button>
    </div>
  )
}

/** Saves the notes as a Markdown file through the app (the view can't download by itself). */
export async function exportNotes(host: Pick<ReaderHost, 'save' | 'toast'>, it: BookMeta, anns: Ann[], labels: Record<string, string>, heading: (c: number) => string) {
  const name = notesName(it, 'md')
  const saved = await host.save({ name, type: 'text/markdown', data: notesMarkdown(it, anns, labels, heading) }).catch(() => false)
  if (!saved) host.toast('The notes could not be saved here')
}

// The notes panel: highlights, notes, bookmarks and handwriting, filtered by
// kind, colour or text, with colour meanings. The reader shows it in a
// Sheet, with Export in the header.
/** How many notes are drawn at first; a book may hold twenty thousand, and the rest come on request. */
export const NOTES_PAGE = 100

export function NotesPanel({ anns, labels, setLabel, place, open, remove, state = 'ready', retry }: {
  anns: Ann[]; labels: Record<string, string>; setLabel: (c: string, v: string) => void
  place: (chapter: number) => string; open: (a: Ann) => void; remove: (a: Ann) => void
  /** `useAnnotations`' own, so the panel can say that the notes are on their way or couldn't be read. */
  state?: 'loading' | 'ready' | 'failed'; retry?: () => void
}) {
  const [f, setF] = useState<NoteFilter>({ kind: 'all', color: '', text: '', chapter: null })
  const [limit, setLimit] = useState(NOTES_PAGE)
  const used = [...new Set(anns.filter((a) => a.kind === 'highlight').map((a) => a.color))]
  const chapters = [...new Set(anns.map((a) => a.chapter))].sort((a, b) => a - b)
  const all = anns.filter((a) => wanted(a, f, labels))
  const shown = all.filter((a) => a.kind !== 'ink') // handwriting is listed per chapter below
  const inkGroups = [...new Set(all.filter((a) => a.kind === 'ink').map((a) => a.chapter))]
  return (
    <>
      <div className="rd-chips" role="radiogroup" aria-label="Show">{([['all', 'All'], ['highlight', 'Highlights'], ['note', 'Notes'], ['bookmark', 'Bookmarks'], ['ink', 'Handwriting']] as const).map(([v, l]) => (
        <button key={v} role="radio" aria-checked={f.kind === v} className={f.kind === v ? 'active' : ''} onClick={() => { setF({ ...f, kind: v }); setLimit(NOTES_PAGE) }}>{l}</button>
      ))}</div>
      <input className="input rd-search" type="search" value={f.text} onChange={(e) => { setF({ ...f, text: e.target.value }); setLimit(NOTES_PAGE) }} placeholder="Filter notes" aria-label="Filter notes" />
      {chapters.length > 1 && (
        <select className="select rd-search" value={f.chapter ?? ''} aria-label="Show notes from" onChange={(e) => { setF({ ...f, chapter: e.target.value === '' ? null : Number(e.target.value) }); setLimit(NOTES_PAGE) }}>
          <option value="">The whole book</option>
          {chapters.map((c) => <option key={c} value={c}>{place(c)}</option>)}
        </select>
      )}
      {used.length > 0 && (
        <details className="ep-labels">
          <summary>Colors{f.color ? ' (filtered)' : ''}</summary>
          <p className="muted small">Name what each color means to you, like “Definition” or “Question”. Pick a color to show only that one.</p>
          {used.map((c) => (
            <div key={c} className="ep-label">
              <button className={'ep-dot' + (f.color === c ? ' on' : '')} style={dot(c)} aria-pressed={f.color === c} aria-label={`Only ${labels[c] || c}`} onClick={() => { setF({ ...f, color: f.color === c ? '' : c }); setLimit(NOTES_PAGE) }} />
              <input className="input" value={labels[c] || ''} placeholder="Name this color" aria-label={`Meaning of ${c}`} onChange={(e) => setLabel(c, e.target.value)} />
            </div>
          ))}
        </details>
      )}
      {state === 'loading' && <div className="spinner" role="status" aria-label="Loading the notes" />}
      {state === 'failed' && <div className="rd-empty" role="alert"><b>Your notes couldn’t be loaded</b><p>They are still kept.</p>{retry && <button className="btn sm" onClick={retry}>Try again</button>}</div>}
      {state === 'ready' && anns.length === 0 && (
        <div className="rd-empty">
          <b>No notes yet</b>
          <p>Select text to highlight it, add a note or look a word up. Write with the pen tools or any stylus, and bookmark pages to find them again.</p>
        </div>
      )}
      {anns.length > 0 && shown.length === 0 && !inkGroups.length && <p className="rd-empty">Nothing matches.</p>}
      {shown.length > 0 && <p className="sr-only" role="status" aria-live="polite">{shown.length} {shown.length === 1 ? 'note' : 'notes'}</p>}
      {shown.slice(0, limit).map((a) => (
        <div key={a.id} className={'ep-ann kind-' + a.kind}>
          <button onClick={() => open(a)}>
            <span className="ep-kind" style={a.kind === 'highlight' ? dot(a.color) : undefined} />
            <span className="ep-body">
              <span className="ep-where">{a.kind === 'bookmark' ? 'Bookmark · ' : ''}{place(a.chapter)}{labels[a.color] ? ` · ${labels[a.color]}` : ''}</span>
              <span className="ep-quote">{a.kind === 'bookmark' ? (a.quote || 'Bookmark') + '…' : `“${a.quote.slice(0, 220).trim()}”`}</span>
              {a.note && <span className="ep-note">{a.note}</span>}
            </span>
          </button>
          <button className="ibtn sm ep-del" onClick={() => remove(a)} aria-label={`Delete ${a.kind === 'bookmark' ? 'bookmark' : a.note ? 'note' : 'highlight'}: ${(a.quote || a.note || place(a.chapter)).slice(0, 60).trim()}`} title="Delete"><IconClose size={16} /></button>
        </div>
      ))}
      {shown.length > limit && <button className="btn sm ghost ep-more" onClick={() => setLimit(limit + NOTES_PAGE)}>Show {Math.min(NOTES_PAGE, shown.length - limit)} more ({(shown.length - limit).toLocaleString()} left)</button>}
      {inkGroups.map((c) => {
        const strokes = anns.filter((a) => a.kind === 'ink' && a.chapter === c)
        return (
          <div key={'ink' + c} className="ep-ann kind-ink">
            <button onClick={() => open(strokes[0])}>
              <span className="ep-kind" />
              <span className="ep-body">
                <span className="ep-where">Handwriting · {place(c)}</span>
                <span className="ep-quote">{strokes.length} {strokes.length === 1 ? 'stroke' : 'strokes'}</span>
              </span>
            </button>
          </div>
        )
      })}
    </>
  )
}

// Under the notes: saving them as Markdown, saving them as a file that comes back (docs/FORMAT.md), and
// bringing such a file back. What the app or the module can't do isn't shown; a TV has no files to pick.
export function NotesFiles({ it, anns, labels, heading, reload }: { it: BookMeta; anns: Ann[]; labels: Record<string, string>; heading: (c: number) => string; reload: () => Promise<void> }) {
  const host = useHost()
  const pick = useRef<HTMLInputElement | null>(null)
  const [busy, setBusy] = useState(false)
  const files = host.notesFile
  const tv = document.documentElement.classList.contains('tv-mode')
  const during = (work: () => Promise<void>) => {
    if (busy) return
    setBusy(true)
    work().catch((e: any) => host.toast(e?.message || 'That didn’t work')).finally(() => setBusy(false))
  }
  const keep = (f: NonNullable<ReaderHost['notesFile']>) => during(async () => {
    if (!(await host.save({ name: notesName(it, 'json'), type: 'application/json', data: await f.make() }))) host.toast('The notes could not be saved here')
  })
  const bring = (f: NonNullable<ReaderHost['notesFile']>, file: File) => during(async () => {
    if (file.size > 16 << 20) return host.toast('This file is too large to be notes')
    const n = await f.add(await file.text())
    await reload()
    host.toast(n === 0 ? 'Nothing new in this file' : `Added ${n} ${n === 1 ? 'note' : 'notes'}`)
  })
  const bringable = files && !tv
  if (!anns.length && !bringable) return null
  return (
    <div className="ep-files" role="group" aria-label="Notes as files">
      {anns.length > 0 && <button className="btn sm ghost" disabled={busy} onClick={() => during(() => exportNotes(host, it, anns, labels, heading))}>Save as Markdown</button>}
      {anns.length > 0 && files && <button className="btn sm ghost" disabled={busy} onClick={() => keep(files)} title="Everything, handwriting too, to bring back here or in another reader">Save as a file</button>}
      {bringable && <button className="btn sm ghost" disabled={busy} onClick={() => pick.current?.click()}>Bring back from a file</button>}
      {bringable && <input ref={pick} type="file" accept=".json,application/json" hidden tabIndex={-1} aria-hidden="true" onChange={(e) => {
        const file = e.target.files?.[0]
        e.target.value = '' // the same file can be picked again
        if (file) bring(files, file)
      }} />}
    </div>
  )
}

// Keeps a pop-up of the given half-width on screen, then nudges it once it
// has been measured (its width depends on the buttons it shows).
const clampX = (x: number, half: number) => Math.min(Math.max(Math.min(half, window.innerWidth / 2), x), window.innerWidth - Math.min(half, window.innerWidth / 2))
// Up and down it goes over what it is of, its foot at `above`, when it fits there, and otherwise from `below` on.
function useOnScreen<T extends HTMLElement>(deps: unknown[], above: number | null, below: number) {
  const ref = useRef<T | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.marginLeft = '0px'
    const r = el.getBoundingClientRect()
    const dx = r.left < 8 ? 8 - r.left : r.right > window.innerWidth - 8 ? window.innerWidth - 8 - r.right : 0
    el.style.marginLeft = `${dx}px`
    const over = above === null ? -1 : above - r.height
    el.style.top = `${over >= 8 ? over : Math.max(8, Math.min(below, window.innerHeight - r.height - 8))}px`
  }, deps) // eslint-disable-line react-hooks/exhaustive-deps
  return ref
}

// Says that a citation was copied, once it was: `onCite` answers what `host.copy` did.
function cited(done: unknown, toast: (m: string) => void) {
  Promise.resolve(done).then((ok) => { if (ok !== false) toast('Copied with citation') }, () => {})
}

// The toolbar over selected text, or under it (y2) when there is no room.
export function SelectionBar({ x, y, y2 = y + 24, quote, labels, onHighlight, onNote, onDefine, onCite, onSearch, onRead, onClose }: {
  x: number; y: number; y2?: number; quote: string; labels: Record<string, string>; onHighlight: (c: string) => void; onNote: () => void
  onDefine?: (w: string) => void; onCite: () => unknown; onSearch: (q: string) => void; onRead?: () => void; onClose: () => void
}) {
  const host = useHost()
  const { toast } = host
  const [more, setMore] = useState(false)
  const then = (f: () => void) => () => { f(); onClose() }
  const ref = useOnScreen<HTMLDivElement>([x, y, y2, quote, more], y - 12, y2 + 12)
  return (
    <div ref={ref} className="ep-pop" style={{ left: clampX(x, 210), top: y2 + 12 }} role="toolbar" aria-label="Selected text"
      onKeyDown={(e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose() }
        else if (ref.current && roveKey(ref.current, e.key)) e.preventDefault()
      }}>
      {QUICK.map((c) => <button key={c} className="ep-dot" style={dot(c)} onClick={() => onHighlight(c)} title={labels[c] || colourWords(c)} aria-label={`Highlight ${labels[c] || colourWords(c)}`} />)}
      <button className={'ep-dot more' + (more ? ' on' : '')} onClick={() => setMore(!more)} aria-expanded={more} aria-label="More colors" title="More colors"><IconZoomIn /></button>
      <span className="ep-sep" />
      <button onClick={onNote}>Note</button>
      {onDefine && quote.trim().split(/\s+/).length <= 3 && <button onClick={then(() => onDefine(quote.trim()))}>Define</button>}
      <button onClick={then(() => { void host.copy(quote).then((ok) => { if (ok) toast('Copied') }) })}>Copy</button>
      <button onClick={then(() => { cited(onCite(), toast) })} title="Copy with author, title and place">Cite</button>
      <button onClick={then(() => onSearch(quote.trim().slice(0, 80)))}>Search</button>
      {onRead && <button onClick={then(onRead)}>Read aloud</button>}
      {more && <div className="ep-pop-more"><Palette current="" labels={labels} onPick={onHighlight} /></div>}
    </div>
  )
}

// Colour, note, citation and removal for one highlight.
export function HighlightEditor({ ann, x, y, labels, onColor, onNote, onCite, onRemove, onDone }: {
  ann: Ann; x: number; y: number; labels: Record<string, string>; onColor: (c: string) => void; onNote: (n: string) => void
  onCite: () => unknown; onRemove: () => void; onDone: () => void
}) {
  const { toast } = useHost()
  const ref = useOnScreen<HTMLDivElement>([x, y], null, y + 10)
  return (
    <div ref={ref} className="ep-pop ep-edit" style={{ left: clampX(x, 182), top: y + 10 }} role="dialog" aria-label="Highlight" onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onDone() } }}>
      <Palette current={ann.color} labels={labels} onPick={onColor} />
      {labels[ann.color] && <div className="ep-label-name">{labels[ann.color]}</div>}
      <textarea className="input" rows={4} placeholder="Add a note…" defaultValue={ann.note} autoFocus
        onBlur={(e) => { if (e.target.value !== ann.note) onNote(e.target.value) }} aria-label="Note" />
      <div className="ep-colors">
        <button className="btn sm ghost" onClick={() => { cited(onCite(), toast) }}>Cite</button>
        <button className="btn sm danger" onClick={onRemove}>Remove</button>
        <span className="grow" />
        <button className="btn sm primary" onClick={onDone}>Done</button>
      </div>
    </div>
  )
}
