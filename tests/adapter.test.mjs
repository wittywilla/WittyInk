// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 WittyWilla and contributors
// The reader host adapter (kit/host.ts): annotations, settings and definitions go to the reader module's
// own routes by operation id; copy, open and save go to the bridge when it has them.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { adaptHost, LOCAL_KEYS, OP, SETTINGS_MAX_BYTES } from '../kit/host.ts'

const book = { title: 'A made-up novel', author: 'Nobody', year: null }
const base = (more = {}) => ({ key: 'k1', book, format: 'epub', start: 3.5, saveProgress() {}, toast() {}, close() {}, report() {}, ...more })
const ann = (id, more = {}) => ({ id, kind: 'highlight', chapter: 1, pos: 2, quote: 'q', prefix: '', suffix: '', color: 'yellow', note: '', created: 5, ...more })
const later = () => new Promise((r) => setTimeout(r, 15))

/** A bridge that keeps every call and answers from `routes`, by operation id. */
function bridge(routes = {}, more = {}) {
  const calls = []
  const witty = {
    params: { item: '11', format: 'epub' },
    call: async (op, args = {}) => {
      calls.push({ op, ...args })
      if (!(op in routes)) throw Object.assign(new Error('no route ' + op), { problem: { code: 'WM4001', status: 404 } })
      return typeof routes[op] === 'function' ? routes[op](args) : routes[op]
    },
    notify: async () => ({}),
    close: async () => ({}),
    ...more,
  }
  return { witty, calls }
}

test('the operation ids are the names the reader modules put in api.json', () => {
  assert.deepEqual(Object.values(OP).sort(), ['addAnnotation', 'addNotesFile', 'define', 'getReaderSettings', 'listAnnotations', 'putReaderSettings', 'removeAnnotation', 'saveNotesFile', 'updateAnnotation'])
})

test('annotations go to the reader module, for the book this view was opened for', async () => {
  const { witty, calls } = bridge({
    listAnnotations: { annotations: [ann(1)] },
    addAnnotation: ({ body }) => ({ annotation: { ...body, id: 9, created: 7 } }),
    updateAnnotation: {},
    removeAnnotation: {},
    getReaderSettings: { values: {} },
  })
  const host = await adaptHost(witty, base())
  assert.deepEqual(await host.annotations.list(), [ann(1)])
  // The module makes the id and the time; a new annotation without a kind is a bookmark.
  const added = await host.annotations.add({ id: 0, created: 1, chapter: 4, quote: 'x' })
  assert.deepEqual(added, { kind: 'bookmark', chapter: 4, quote: 'x', id: 9, created: 7 })
  await host.annotations.update(ann(9), { id: 9, kind: 'highlight', created: 1, note: 'n', color: 'blue' })
  await host.annotations.remove(ann(9))
  assert.deepEqual(calls.slice(1), [
    { op: 'listAnnotations', path: { item: '11' } },
    { op: 'addAnnotation', path: { item: '11' }, body: { chapter: 4, quote: 'x', kind: 'bookmark' } },
    { op: 'updateAnnotation', path: { item: '11', id: 9 }, body: { note: 'n', color: 'blue' } },
    { op: 'removeAnnotation', path: { item: '11', id: 9 } },
  ])
})

test('a view with no book is refused', async () => {
  const { witty } = bridge()
  witty.params = {}
  await assert.rejects(adaptHost(witty, base()), /not opened for a book/)
})

test('the settings are read once, answer at once, and are saved one after the other', async () => {
  const saved = []
  let release
  const gate = new Promise((r) => (release = r))
  const { witty } = bridge({
    getReaderSettings: { values: { font: 'serif', pressure: false } },
    putReaderSettings: async ({ body }) => { saved.push(body.values); if (saved.length === 1) await gate; return { values: body.values } },
  })
  const host = await adaptHost(witty, base())
  assert.deepEqual(host.settings.get(), { font: 'serif', pressure: false })
  host.settings.save({ pressure: true })
  host.settings.save({ meaningBlue: 'Question' })
  assert.deepEqual(host.settings.get(), { font: 'serif', pressure: true, meaningBlue: 'Question' }, 'what was saved shows at once')
  await later()
  assert.equal(saved.length, 1, 'the second save waits for the first')
  release()
  await later()
  assert.equal(saved.length, 2)
  assert.deepEqual(saved[1], { font: 'serif', pressure: true, meaningBlue: 'Question' }, 'the last save holds everything')
})

test('settings that cannot be read start empty, and ones that cannot be saved are reported, not thrown', async () => {
  const reports = []
  const { witty } = bridge({ putReaderSettings: () => { throw new Error('refused') } })
  const host = await adaptHost(witty, base({ report: (...a) => reports.push(a) }))
  assert.deepEqual(host.settings.get(), {})
  host.settings.save({ a: 1 })
  await later()
  assert.deepEqual(reports, [['warn', 'the reader settings could not be saved', undefined]])
})

test("settings over the module's 16 KB are not sent", async () => {
  const reports = []
  const { witty, calls } = bridge({ getReaderSettings: { values: {} } })
  const host = await adaptHost(witty, base({ report: (...a) => reports.push(a) }))
  host.settings.save({ perBook: 'x'.repeat(SETTINGS_MAX_BYTES) })
  await later()
  assert.equal(calls.filter((c) => c.op === 'putReaderSettings').length, 0)
  assert.equal(reports[0][1], 'the reader settings are too large to save')
  assert.deepEqual(host.settings.get(), {}, 'and are not kept either')
})

test('Define is there only when the module says it has a dictionary', async () => {
  const none = await adaptHost(bridge({ getReaderSettings: { values: {} } }).witty, base())
  assert.equal(none.define, undefined)
  const { witty, calls } = bridge({ getReaderSettings: { values: {}, define: true }, define: { definitions: [{ word: 'fog' }] } })
  const host = await adaptHost(witty, base())
  assert.deepEqual(await host.define('fog'), [{ word: 'fog' }])
  assert.deepEqual(calls.at(-1), { op: 'define', query: { word: 'fog' } })
  assert.equal(calls.filter((c) => c.op === 'define').length, 1, 'asking whether there is a dictionary asks nobody outside')
})

test('what the kit keeps on this device is read once and written through', async () => {
  const store = { ink: { tool: 'pencil' } }
  const set = []
  const { witty } = bridge({ getReaderSettings: { values: {} } }, { storage: { get: async (k) => store[k], set: async (k, v) => { set.push([k, v]) } } })
  const host = await adaptHost(witty, base())
  assert.deepEqual(LOCAL_KEYS, ['ink', 'labels'])
  assert.deepEqual(host.local.get('ink'), { tool: 'pencil' })
  assert.equal(host.local.get('labels'), undefined)
  host.local.set('labels', { yellow: 'Key' })
  assert.deepEqual(host.local.get('labels'), { yellow: 'Key' })
  assert.deepEqual(set, [['labels', { yellow: 'Key' }]])
})

test('copy, open and save do nothing visible until the bridge has them, and then use it', async () => {
  const plain = await adaptHost(bridge({ getReaderSettings: { values: {} } }).witty, base())
  assert.equal(await plain.copy('x'), false)
  assert.equal(await plain.open('https://example.com/'), false)
  assert.equal(await plain.save({ name: 'a.md', type: 'text/markdown', data: 'x' }), false)

  const seen = []
  const { witty } = bridge({ getReaderSettings: { values: {} } }, {
    copy: async (w) => (seen.push(['copy', w]), { copied: true }),
    open: async (w) => (seen.push(['open', w]), { opened: true }),
    save: async (f) => (seen.push(['save', f.name]), {}),
  })
  const host = await adaptHost(witty, base())
  assert.equal(await host.copy('hello'), true)
  assert.equal(await host.open('https://example.com/a'), true)
  assert.equal(await host.open('mailto:a@example.com'), true)
  assert.equal(await host.open('javascript:alert(1)'), false, 'only web and mail addresses leave the app')
  assert.equal(await host.open('https://example.com/' + 'a'.repeat(2100)), false)
  assert.equal(await host.save({ name: 'n.md', type: 'text/markdown', data: 'x' }), true)
  assert.deepEqual(seen, [['copy', { text: 'hello' }], ['open', { url: 'https://example.com/a' }], ['open', { url: 'mailto:a@example.com' }], ['save', 'n.md']])
})

test("the base host's book, pages and progress are kept", async () => {
  const saveProgress = () => {}
  const epub = { info: { spine: [], toc: [], words: [] } }
  const host = await adaptHost(bridge({ getReaderSettings: { values: {} } }).witty, base({ saveProgress, epub }))
  assert.equal(host.key, 'k1')
  assert.equal(host.start, 3.5)
  assert.equal(host.saveProgress, saveProgress)
  assert.equal(host.epub, epub)
  assert.equal(host.book, book)
})

test('files of notes are there only when the module says so, and go to its own routes', async () => {
  assert.equal((await adaptHost(bridge({ getReaderSettings: { values: {} } }).witty, base())).notesFile, undefined)
  const file = { format: 'witty-notes', version: 1, books: [] }
  const { witty } = bridge({ getReaderSettings: { values: {}, files: true }, saveNotesFile: file, addNotesFile: { added: 3 } })
  const host = await adaptHost(witty, base())
  assert.deepEqual(JSON.parse(await host.notesFile.make()), file)
  assert.equal(await host.notesFile.add(JSON.stringify(file)), 3)
  await assert.rejects(host.notesFile.add('not one'), /file of notes/)
})
