// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 WittyWilla and contributors
// The handwriting preferences (kit/inkprefs.ts): what the device keeps, what the person's settings say.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { INK_DEF, inkFromSettings, inkSettingsOf, readInk, toKept } from '../kit/inkprefs.ts'

test('nothing kept and nothing set is the defaults', () => {
  assert.deepEqual(readInk(undefined, undefined), INK_DEF)
  assert.deepEqual(readInk('junk', {}), INK_DEF)
  assert.deepEqual(readInk([], null ?? undefined), INK_DEF)
})

test('the pen\'s behaviour is the person\'s setting, which wins over anything the device kept', () => {
  const p = readInk({ pressure: true, penOnly: false }, { pressure: false, penOnly: true, autoPen: 'yes', snap: false })
  assert.equal(p.pressure, false)
  assert.equal(p.penOnly, true)
  assert.equal(p.autoPen, true, 'a setting that is not on or off is the default')
  assert.equal(p.snap, false)
  assert.deepEqual(inkFromSettings({ meaningBlue: 'x', pressure: true }), { pressure: true })
})

test('the tools are read back from what the device kept, field by field', () => {
  const p = readInk({ tool: 'pencil', color: { pen: '#112233', pencil: 'red', marker: 4 }, size: { pen: 99, pencil: 'big', marker: 0 }, opacity: { pen: 0.5, marker: 7 }, recent: ['#aabbcc', 'nope', 3, '#ABCDEF'] }, {})
  assert.equal(p.tool, 'pencil')
  assert.deepEqual(p.color, { pen: '#112233', pencil: INK_DEF.color.pencil, marker: INK_DEF.color.marker })
  assert.deepEqual(p.size, { pen: 60, pencil: INK_DEF.size.pencil, marker: 0.25 }, 'sizes stay in range')
  assert.deepEqual(p.opacity, { pen: 0.5, pencil: INK_DEF.opacity.pencil, marker: 1 })
  assert.deepEqual(p.recent, ['#aabbcc', '#ABCDEF'])
})

test('a new session starts with something that writes, never the eraser', () => {
  assert.equal(readInk({ tool: 'eraser' }, {}).tool, 'pen')
  assert.equal(readInk({ tool: 'laser' }, {}).tool, 'pen')
})

test('at most ten recent colours are kept', () => {
  const recent = Array.from({ length: 14 }, (_, i) => '#0000' + (10 + i).toString(16).padStart(2, '0'))
  assert.equal(readInk({ recent }, {}).recent.length, 10)
})

test('the device keeps the tools and the settings keep the behaviour, with nothing in both', () => {
  const p = { ...INK_DEF, tool: 'marker', pressure: false }
  assert.deepEqual(Object.keys(toKept(p)).sort(), ['color', 'opacity', 'recent', 'size', 'tool'])
  assert.deepEqual(inkSettingsOf(p), { pressure: false, penOnly: false, autoPen: true, snap: true })
  assert.deepEqual(readInk(toKept(p), inkSettingsOf(p)), p, 'what is written is what is read')
})
