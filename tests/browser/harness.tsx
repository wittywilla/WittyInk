// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 WittyWilla and contributors
// The page scripts/browser.mjs opens: one of the kit's components at a time (chosen by the address's
// hash), over a made-up reader host, with what they were asked to do kept in window.__log.
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { HostContext, INK_DEF, InkBar, NotesPanel, SelectionBar, Sheet, type Ann, type InkPrefs, type ReaderHost } from '../../kit/index'
import '../../kit/kit.css'

declare global { interface Window { __log: unknown[]; __state: unknown } }
window.__log = []
const log = (...a: unknown[]) => { window.__log.push(a) }

const host = {
  key: 'book', book: { title: 'A made-up book' }, format: 'epub', start: 0, saveProgress() {}, close() {},
  toast: (m: string) => log('toast', m), report() {},
  annotations: { list: async () => [], add: async (a: Partial<Ann>) => a as Ann, update: async () => {}, remove: async () => {} },
  settings: { get: () => ({}), save() {} }, local: { get: () => undefined, set() {} },
  copy: async (t: string) => { log('copy', t); return true }, open: async () => true, save: async () => true,
} as unknown as ReaderHost

const words = ['quiet', 'river', 'lantern', 'orchard', 'window', 'harbour', 'meadow', 'compass']
const notes: Ann[] = Array.from({ length: 250 }, (_, i) => ({
  id: i + 1, kind: i % 10 === 0 ? 'bookmark' : 'highlight', chapter: i % 7, pos: i, quote: `Passage ${i + 1} about the ${words[i % 8]}`, prefix: '', suffix: '',
  color: ['yellow', 'green', 'blue', 'pink'][i % 4], note: i % 3 === 0 ? `Remember ${words[(i + 3) % 8]}` : '', created: 1_700_000_000 + i,
}))

function InkBarDemo() {
  const [p, setP] = useState<InkPrefs>(INK_DEF)
  window.__state = p
  return <InkBar p={p} set={(v) => setP((x) => ({ ...x, ...v }))} undo={() => log('undo')} redo={() => log('redo')} canUndo={false} canRedo done={() => log('done')} />
}

function SheetDemo() {
  const [open, setOpen] = useState(false)
  const [list, setList] = useState(notes)
  return (
    <>
      <button id="opener" onClick={() => setOpen(true)}>Open notes</button>
      {open && (
        <Sheet title="Notes" onClose={() => setOpen(false)}>
          <NotesPanel anns={list} labels={{}} setLabel={() => {}} place={(c) => `Chapter ${c + 1}`} open={(a) => log('open', a.id)} remove={(a) => { log('remove', a.id); setList((l) => l.filter((x) => x.id !== a.id)) }} />
        </Sheet>
      )}
    </>
  )
}

function SelectionDemo() {
  const [open, setOpen] = useState(true)
  return open
    ? <SelectionBar x={300} y={200} quote="two words" labels={{}} onHighlight={(c) => log('highlight', c)} onNote={() => log('note')} onDefine={(w) => log('define', w)}
        onCite={() => log('cite')} onSearch={(q) => log('search', q)} onClose={() => { log('close'); setOpen(false) }} />
    : <p id="gone">closed</p>
}

const which = location.hash.slice(1)
createRoot(document.getElementById('root')!).render(
  <HostContext.Provider value={host}>{which === 'inkbar' ? <InkBarDemo /> : which === 'sheet' ? <SheetDemo /> : <SelectionDemo />}</HostContext.Provider>,
)
