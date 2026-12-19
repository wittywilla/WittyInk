// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 WittyWilla and contributors
// Reading settings with care, and saving a moment after the last change (kit/settings.ts).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { INK_SETTING_KEYS, laterSaver, settingBool, settingEnum, settingInt } from '../kit/settings.ts'

test('a choice that is not one of the allowed is the fallback', () => {
  assert.equal(settingEnum('rtl', ['ltr', 'rtl', 'webtoon'], 'ltr'), 'rtl')
  assert.equal(settingEnum('up', ['ltr', 'rtl'], 'ltr'), 'ltr')
  assert.equal(settingEnum(3, ['ltr'], 'ltr'), 'ltr')
})

test('a number is rounded and kept in range, and anything else is the fallback', () => {
  assert.equal(settingInt(12.6, 8, 40, 16), 13)
  assert.equal(settingInt(1, 8, 40, 16), 8)
  assert.equal(settingInt(500, 8, 40, 16), 40)
  for (const bad of ['12', NaN, Infinity, null, undefined]) assert.equal(settingInt(bad, 8, 40, 16), 16)
  assert.equal(settingBool(false, true), false)
  assert.equal(settingBool('no', true), true)
})

test('the saver sends the last values once, after a quiet moment, merged', async () => {
  const sent = []
  const save = laterSaver((v) => sent.push(v), 15)
  save({ a: 1 }); save({ b: 2 }); save({ a: 3 })
  assert.deepEqual(sent, [])
  await new Promise((r) => setTimeout(r, 40))
  assert.deepEqual(sent, [{ a: 3, b: 2 }])
  save({ c: 1 })
  await new Promise((r) => setTimeout(r, 40))
  assert.deepEqual(sent, [{ a: 3, b: 2 }, { c: 1 }], 'what was sent is not sent again')
})

test('a host that cannot save gives a saver that does nothing', () => {
  assert.doesNotThrow(() => laterSaver(undefined)({ a: 1 }))
})

test('the study tools\' settings are eight, four on or off and four meanings', () => {
  assert.equal(INK_SETTING_KEYS.length, 8)
  assert.equal(new Set(INK_SETTING_KEYS).size, 8)
})
