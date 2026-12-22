// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 WittyWilla and contributors

// The reader host of a reader view: what the SDK's sdk/ts/reader.js builds from the view bridge
// (`readerHost(witty)`: the book, its pages and chapters, progress), extended here with what a
// reader module keeps for itself. Annotations, settings and definitions are routes of the reader
// module's own, which the view calls with `witty.call`, by the operation ids below. Every reader
// module (WittyEbook, WittyComics, WittyPDF) names its routes with these ids and answers with these
// shapes, so one kit serves all three.
//
//   import { connect } from './witty.js'
//   import { readerHost } from './witty-reader.js'
//   import { adaptHost } from '@wittywilla/wittyink'
//   const host = await adaptHost(witty, await readerHost(witty))

export type BookMeta = { title: string; author?: string; year?: number | null }

/** A bookmark, highlight or ink stroke. "Chapter" is a chapter in an EPUB and a page in a PDF or comic. */
export type Ann = {
  id: number; kind: 'bookmark' | 'highlight' | 'ink'; chapter: number; pos: number
  quote: string; prefix: string; suffix: string; color: string; note: string; data?: string; created: number
}

export type EpubInfo = { spine: string[]; toc: { title: string; href: string }[]; words: number[]; language?: string }
export type SearchHit = { chapter: number; snippet: string; quote: string; prefix: string }
export type Definition = { word?: string; phonetic?: string; meanings?: { partOfSpeech: string; definitions: { definition: string; example?: string }[] }[] }

/**
 * The operation ids of the routes every reader module has (api.json). The reader module's routes
 * are, with `{item}` the book's item id:
 *
 * | id | route | request | answer |
 * |---|---|---|---|
 * | listAnnotations | GET /reader/{item}/annotations | | `{ annotations: Ann[] }` |
 * | addAnnotation | POST /reader/{item}/annotations | the annotation without `id` and `created` | `{ annotation: Ann }` |
 * | updateAnnotation | PUT /reader/{item}/annotations/{id} | the fields to change | `{}` |
 * | removeAnnotation | DELETE /reader/{item}/annotations/{id} | | `{}` |
 * | getReaderSettings | GET /reader/settings | | `{ values, define?, files? }` |
 * | putReaderSettings | PUT /reader/settings | `{ values }` | `{ values }` |
 * | define | GET /reader/define?word= | | `{ definitions: Definition[] }` |
 * | saveNotesFile | GET /reader/{item}/notes.json | | the file of docs/FORMAT.md, for this book |
 * | addNotesFile | POST /reader/{item}/notes.json | such a file | `{ added: number }` |
 *
 * `define` in the settings answer says the module has a dictionary; the kit offers Define only then.
 * `files` says it answers the last two; the kit offers saving a file and bringing it back only then.
 */
export const OP = {
  listAnnotations: 'listAnnotations',
  addAnnotation: 'addAnnotation',
  updateAnnotation: 'updateAnnotation',
  removeAnnotation: 'removeAnnotation',
  getReaderSettings: 'getReaderSettings',
  putReaderSettings: 'putReaderSettings',
  define: 'define',
  saveNotesFile: 'saveNotesFile',
  addNotesFile: 'addNotesFile',
} as const

/** The most a module keeps of one person's reader settings, written out as JSON. */
export const SETTINGS_MAX_BYTES = 16 * 1024

/** The keys the kit keeps on this device, for this person (`witty.storage`). */
export const LOCAL_KEYS = ['ink', 'labels'] as const

/** A saved file, as `witty.save` takes it. */
export type SavedFile = { name: string; type: string; data: string | ArrayBuffer | Uint8Array | Blob }

/** What the kit needs of the view bridge (`connect()`'s answer in sdk/ts/bridge.js). */
export interface Bridge {
  params: Record<string, unknown>
  call(operation: string, args?: { path?: Record<string, string | number>; query?: Record<string, string | number>; body?: unknown }): Promise<any>
  notify(text: string, tone?: string): Promise<unknown>
  close(): Promise<unknown>
  storage?: { get(key: string): Promise<any>; set(key: string, value: unknown): Promise<unknown> }
  save?(file: SavedFile): Promise<unknown>
  /** Copies text (at most 1 MiB) to the clipboard. */
  copy?(what: { text: string }): Promise<{ copied: boolean }>
  /** Opens an http, https or mailto address outside the app. */
  open?(what: { url: string }): Promise<{ opened: boolean }>
}

/** What `readerHost(witty)` of sdk/ts/reader.js answers. The kit uses these and replaces the rest. */
export interface BaseHost {
  key: string
  book: BookMeta
  format: string
  reading?: string
  start: number
  saveProgress(position: number, total: number): void
  /** Saves a place that waits, now. */
  flushProgress?(): void
  /** Why the book can't be read, to say so: it is damaged, or a tool is missing. */
  failure?: { message: string; code?: string; status?: number; fix?: string }
  pdf?: { url?: string; data?: Uint8Array; wasmUrl?: string; iccUrl?: string }
  comic?: { pages: number; pageUrl(n: number): string | Promise<string> }
  epub?: { info: EpubInfo; chapterUrl(path: string): string | Promise<string>; chapterHtml?(path: string): Promise<string>; search(q: string): Promise<SearchHit[]> }
  toast(message: string): void
  close(): void
  report?(level: 'error' | 'warn', message: string, detail?: { stack?: string; page?: string }): void
}

/** The reader host a reader's components use: the base host and what the reader module keeps. */
export interface ReaderHost extends Omit<BaseHost, 'report'> {
  annotations: {
    list(): Promise<Ann[]>
    add(a: Partial<Ann>): Promise<Ann>
    update(a: Ann, patch: Partial<Ann>): Promise<void>
    remove(a: Ann): Promise<void>
  }
  /** Only when the reader module has a dictionary: the Define button is left out otherwise. */
  define?(word: string): Promise<Definition[]>
  /** Only when the reader module reads and writes files of notes (docs/FORMAT.md). */
  notesFile?: {
    /** This book's notes as such a file. */
    make(): Promise<string>
    /** Adds the notes of a file to this book and says how many were new. */
    add(text: string): Promise<number>
  }
  report(level: 'error' | 'warn', message: string, detail?: { stack?: string; page?: string }): void
  /**
   * The person's reader settings: the reader's own choices and the study tools' (handwriting, colour
   * meanings), as the module's /reader/settings has them. `get` answers at once, from what was read
   * when the host was made; `save` merges and sends them shortly after.
   */
  settings: { get(): Record<string, unknown>; save(values: Record<string, unknown>): void }
  /** What the kit keeps on this device for this person: handwriting tools, colour meanings. */
  local: { get(key: (typeof LOCAL_KEYS)[number]): unknown; set(key: (typeof LOCAL_KEYS)[number], value: unknown): void }
  /** Copies text. False when the app can't. The bridge takes at most 1 MiB. */
  copy(text: string): Promise<boolean>
  /** Opens an address outside the app. False when the app can't. */
  open(url: string): Promise<boolean>
  /** Saves a file the person asked for (notes as Markdown); false when the app can't. */
  save(file: SavedFile): Promise<boolean>
}

const quiet = (p: Promise<unknown>) => p.then(() => {}, () => {})
const byteLength = (v: unknown) => new TextEncoder().encode(JSON.stringify(v) ?? '').length

/**
 * The reader host of this view: `base` (from `readerHost(witty)`) with annotations, settings and
 * definitions from the reader module's own routes, and copy, open and save from the bridge.
 */
export async function adaptHost(witty: Bridge, base: BaseHost): Promise<ReaderHost> {
  const item = String(witty.params?.item ?? '')
  if (!item) throw Object.assign(new Error('This view was not opened for a book: it has no item'), { name: 'WittyError' })
  const path = { item }
  const report: ReaderHost['report'] = (level, message, detail) => base.report?.(level, message, detail)
  const { report: _report, ...rest } = base

  // The settings, and whether the module has a dictionary.
  let values: Record<string, unknown> = {}
  let dictionary = false
  let files = false
  try {
    const got = await witty.call(OP.getReaderSettings)
    values = got?.values ?? {}
    dictionary = got?.define === true
    files = got?.files === true
  } catch {
    // Nothing is saved, or the module can't say: the reader starts with its own defaults.
  }
  let saving: Promise<unknown> = Promise.resolve()

  // What the kit keeps on this device, read once so the components can ask at once.
  const kept: Record<string, unknown> = {}
  if (witty.storage) {
    await Promise.all(LOCAL_KEYS.map((k) => witty.storage!.get(k).then((v) => { if (v !== undefined) kept[k] = v }, () => {})))
  }

  const host: ReaderHost = {
    ...rest,
    report,
    annotations: {
      list: async () => (await witty.call(OP.listAnnotations, { path })).annotations ?? [],
      add: async (a) => {
        // The module makes the id and the time.
        const { id: _id, created: _created, ...fields } = a
        return (await witty.call(OP.addAnnotation, { path, body: { ...fields, kind: fields.kind ?? 'bookmark' } })).annotation
      },
      update: async (a, patch) => {
        const { id: _id, kind: _kind, created: _created, ...fields } = patch
        await witty.call(OP.updateAnnotation, { path: { item, id: a.id }, body: fields })
      },
      remove: async (a) => {
        await witty.call(OP.removeAnnotation, { path: { item, id: a.id } })
      },
    },
    settings: {
      get: () => ({ ...values }),
      save: (changes) => {
        const next = { ...values, ...changes }
        if (byteLength({ values: next }) > SETTINGS_MAX_BYTES) return report('warn', 'the reader settings are too large to save')
        values = next
        // One after the other, so the last save is the one that is kept.
        saving = saving.then(() => witty.call(OP.putReaderSettings, { body: { values: next } })).then(() => {}, () => report('warn', 'the reader settings could not be saved'))
      },
    },
    local: {
      get: (k) => kept[k],
      set: (k, v) => {
        kept[k] = v
        if (witty.storage) void quiet(witty.storage.set(k, v))
      },
    },
    copy: async (text) => {
      try {
        return (await witty.copy?.({ text }))?.copied === true
      } catch {
        return false
      }
    },
    open: async (url) => {
      // Only web and mail addresses leave the app, whatever a book links to.
      if (!/^(https?:\/\/|mailto:)/i.test(url) || url.length > 2048) return false
      try {
        return (await witty.open?.({ url }))?.opened === true
      } catch {
        // An address the app doesn't open, or it was refused.
        return false
      }
    },
    save: async (file) => (typeof witty.save === 'function' ? (await witty.save(file), true) : false),
  }
  if (dictionary) host.define = async (word) => (await witty.call(OP.define, { query: { word } })).definitions ?? []
  if (files) {
    host.notesFile = {
      make: async () => JSON.stringify(await witty.call(OP.saveNotesFile, { path }), null, 2) + '\n',
      add: async (text) => {
        let file: unknown
        try {
          file = JSON.parse(text)
        } catch {
          throw new Error('This isn’t a file of notes')
        }
        return Number((await witty.call(OP.addNotesFile, { path, body: file }))?.added) || 0
      },
    }
  }
  return host
}
