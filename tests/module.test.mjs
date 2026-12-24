// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 WittyWilla and contributors
// The module's files agree with each other and with the kit, checked without a server:
//  - witty.json provides reader.ink with the contract in schemas/, runs nothing but one on-demand process,
//    and its version is the one package.json and Cargo.toml say;
//  - settings.json is the study tools' settings the kit names, each the person's own;
//  - screens.json has the books library page with something on it when nothing is there and a stop for a
//    TV remote, and every FilterBar filters a Grid of the same list.
// `witty check --strict` checks the same files against the SDK's schemas on the build machine; when
// WITTY_SDK names a WittyModule checkout this also checks sources and icons against its catalogue.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { INK_SETTING_KEYS } from '../kit/settings.ts'
import { OP } from '../kit/host.ts'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const json = (f) => JSON.parse(readFileSync(join(root, f), 'utf8'))
const manifest = json('witty.json')
const screens = json('screens.json')
const settings = json('settings.json')
const contract = json('schemas/reader.ink.json')

const walk = (sections, f) => sections.forEach((s) => (f(s), walk(s.children ?? [], f)))
const pages = Object.fromEntries(screens.pages.map((p) => [p.id, p]))

test('the version is one number in every file', () => {
  assert.equal(json('package.json').version, manifest.version)
  assert.match(readFileSync(join(root, 'Cargo.toml'), 'utf8'), new RegExp(`^version = "${manifest.version}"$`, 'm'))
  assert.equal(json('package.json').name, '@wittywilla/wittyink')
})

test('the manifest provides reader.ink and runs one process, only when a reader asks', () => {
  assert.equal(manifest.api, '7')
  assert.deepEqual(Object.keys(manifest.processes), ['main'])
  assert.equal(manifest.processes.main.run, 'on-demand')
  assert.ok(manifest.processes.main.limits.memory.endsWith('MB') && parseInt(manifest.processes.main.limits.memory) <= 96)
  assert.deepEqual(manifest.provides, [{ name: 'reader.ink', version: contract.version, contract: 'schemas/reader.ink.json', process: 'main', label: manifest.provides[0].label }])
  assert.equal(contract.name, 'reader.ink')
  assert.deepEqual(manifest.permissions.map((p) => p.capability), ['features.provide', 'features.use'])
  assert.deepEqual(manifest.permissions[0].features, ['reader.ink'])
  const readers = ['notes.ebook', 'notes.comic', 'notes.pdf']
  assert.deepEqual(manifest.permissions[1].features, readers)
  assert.deepEqual(manifest.uses.map((u) => [u.name, u.optional]), readers.map((n) => [n, true]), 'a reader that is not there is left out')
  for (const n of readers) assert.equal(json(`schemas/${n}.json`).name, n)
  assert.equal(manifest.views, undefined, 'the bookshelf is screens, not a web view')
  for (const f of [manifest.settings, ...manifest.ui.documents, manifest.routes, manifest.provides[0].contract, manifest.description]) assert.ok(existsSync(join(root, f)), f)
})

test('the settings are the kit\'s study tools, each the person\'s own, on the page the manifest names', () => {
  assert.deepEqual(Object.keys(settings.properties), [...INK_SETTING_KEYS])
  assert.equal(settings.additionalProperties, false)
  const pageIds = manifest.settingsPages.map((p) => p.id)
  for (const [k, p] of Object.entries(settings.properties)) {
    assert.equal(p['x-witty-scope'], 'person', k)
    assert.ok(pageIds.includes(p['x-witty-page']), k)
    assert.ok(p.title && p.description, k)
    if (p.type === 'string') assert.equal(p.maxLength, 40, k)
  }
})

test('the contract names the same settings, with the same limits and defaults', () => {
  const [get, put] = contract.calls
  assert.deepEqual([get.name, put.name], ['get', 'put'])
  for (const call of [get.response, put.request.properties.values, put.response.properties.values]) {
    const props = call.properties?.values?.properties ?? call.properties
    assert.deepEqual(Object.keys(props), [...INK_SETTING_KEYS])
    for (const [k, p] of Object.entries(settings.properties)) {
      assert.equal(props[k].type, p.type, k)
      assert.equal(props[k].maxLength, p.maxLength, k)
    }
  }
  const example = get.examples[0].response.values
  for (const [k, p] of Object.entries(settings.properties)) assert.equal(example[k], p.default, k)
})

test('the kit\'s operation ids are documented where the reader modules will find them', () => {
  const doc = readFileSync(join(root, 'docs/RUST-PORT.md'), 'utf8')
  for (const id of Object.values(OP)) assert.ok(doc.includes('`' + id + '`'), id)
})

test('the library page: continue reading first, then the shelf, with a stop for a remote and something when empty', () => {
  const lib = pages['wittyink-library']
  assert.deepEqual(lib.match, { libraryKind: 'books' })
  assert.deepEqual(lib.sections[0].source, { type: 'continueWatching', media: 'read' })
  const kinds = []
  walk(lib.sections, (s) => kinds.push(s.component))
  assert.ok(kinds.includes('SearchBox') && kinds.includes('FilterBar') && kinds.includes('Tabs'))
  const find = lib.sections.find((s) => s.component === 'SearchBox')
  assert.equal(find.props.target, 'all', 'finding narrows the shelf in place')
  const grid = []
  walk(lib.sections, (s) => s.component === 'Grid' && grid.push(s))
  assert.deepEqual(grid.map((g) => g.id), ['all', 'comics-all', 'documents-all'], 'one shelf for each kind of library')
  for (const g of grid) {
    assert.deepEqual(g.source, { type: 'books', library: '$library', filterable: true })
    assert.equal(g.props.empty, 'message')
    assert.ok(g.props.emptyText && g.props.emptyHint)
  }
})

test('the library narrows to books, PDFs and comics, sorts by title, author, when it was added and year, and groups by series and author', () => {
  const lib = pages['wittyink-library']
  let bar, series, authors
  walk(lib.sections, (s) => {
    if (s.component === 'FilterBar') bar = s
    if (s.source?.series === '$each') series = s
    if (s.source?.author === '$each') authors = s
  })
  assert.ok(bar.props.fields.includes('format') && bar.props.fields.includes('reading'))
  assert.deepEqual(bar.props.sorts, ['title', 'creator', 'added', 'year'])
  assert.equal(series.repeat.over, 'bookSeries')
  assert.equal(authors.repeat.over, 'bookAuthors')
  assert.equal(authors.source.sort, 'series', 'an author\'s books go by series, then number')
})

test('every FilterBar names a Grid of its page, and ids are not used twice in a page', () => {
  for (const p of screens.pages) {
    const ids = []
    walk(p.sections, (s) => ids.push(s.id))
    assert.equal(new Set(ids).size, ids.length, `${p.id}: ids are unique`)
    walk(p.sections, (s) => {
      if (s.component !== 'FilterBar') return
      const target = []
      walk(p.sections, (t) => t.id === s.props.target && target.push(t))
      assert.equal(target.length, 1, `${p.id}: ${s.id} filters ${s.props.target}`)
      assert.equal(target[0].component, 'Grid')
      assert.equal(target[0].source.filterable, true)
    })
  }
})

test('there is no theme scope of its own: the kit is drawn on the view tokens', () => {
  assert.equal(screens.theme, undefined)
  for (const p of screens.pages) assert.equal(p.scope, undefined, p.id)
  for (const name of ['kit.css', 'reader.css']) {
    const css = readFileSync(join(root, 'kit', name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    assert.ok(!/#[0-9a-f]{3,8}\b(?!\s*\{)|\b(?:rgb|hsl|hwb|oklch|oklab|lab|lch)a?\(/i.test(css), `${name} has no colours of its own`)
    if (name === 'kit.css') for (const t of ['--surface', '--surface-raised', '--text', '--text-muted', '--accent', '--on-accent', '--field', '--focus']) assert.ok(css.includes(`var(${t}`), t)
  }
})

test('every page and section has a prefix of the module, and the pages a remote can reach have cards', () => {
  for (const p of screens.pages) assert.ok(p.id.startsWith('wittyink'), p.id)
  for (const p of screens.pages) {
    let cards = 0
    walk(p.sections, (s) => s.source && ['Shelf', 'Grid', 'List'].includes(s.component) && cards++)
    assert.ok(cards > 0, `${p.id} has cards to select`)
  }
  assert.equal(screens.navigation[0].page, 'wittyink-books')
  assert.ok(pages[screens.navigation[0].page])
})

test('the notes page: narrowed by kind, a written note, book and colour, saved and brought back', () => {
  const page = pages['wittyink-notes']
  const lists = [], own = new Set(screens.sources.map((s) => s.type))
  let bring
  walk(page.sections, (s) => {
    if (s.component === 'List') lists.push(s)
    if (s.component === 'Button') bring = s.props
  })
  for (const l of lists) assert.ok(own.has(l.source.type), l.source.type)
  const notes = lists.filter((l) => l.source.type === 'wittyink.notes')
  assert.deepEqual(notes.map((l) => l.source.noted ? 'noted' : l.source.kind), [undefined, 'highlight', 'noted', 'bookmark', 'ink'])
  for (const l of notes) {
    assert.ok(l.props.emptyText, l.id)
    let finds = 0
    walk(page.sections, (s) => s.component === 'SearchBox' && s.props.target === l.id && finds++)
    assert.equal(finds, 1, l.id)
  }
  assert.equal(bring.op, 'wittyink:notes.import')
  assert.deepEqual(bring.upload.accept, ['.json'])
  assert.ok(screens.commands.some((c) => c.op === bring.op))
})

const sdk = process.env.WITTY_SDK
test('with the SDK checkout: every source, card style and icon the screens use is in its catalogue', { skip: !sdk }, () => {
  const cat = (f) => JSON.parse(readFileSync(join(sdk, 'schemas/sdui/9/catalogue', f), 'utf8'))
  const sources = new Set(cat('sources.json').map((s) => s.type))
  const icons = new Set(Object.keys(cat('icons.json').icons ?? {}).concat((cat('icons.json').icons ?? []).map?.((i) => i.name ?? i) ?? []))
  const used = { sources: new Set(), icons: new Set() }
  const scan = (s) => {
    if (s.source?.type) used.sources.add(s.source.type)
    if (s.props?.icon) used.icons.add(s.props.icon)
  }
  for (const p of screens.pages) { used.icons.add(p.icon); walk(p.sections, scan) }
  for (const n of screens.navigation) used.icons.add(n.icon)
  for (const s of screens.sources) sources.add(s.type)
  for (const s of used.sources) assert.ok(sources.has(s), `source ${s}`)
  for (const i of used.icons) assert.ok(icons.has(i), `icon ${i}`)
})
