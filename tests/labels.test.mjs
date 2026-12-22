// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 WittyWilla and contributors
// What each highlight colour means (kit/labels.ts), and the key of each meaning setting.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MEANING_MAX, NAMED_COLORS, meaningKey, readLabels, withLabel } from '../kit/labels.ts'
import { INK_SETTING_KEYS } from '../kit/settings.ts'

test('each named colour has a setting, and they are the ones settings.json lists', () => {
  assert.deepEqual(NAMED_COLORS.map(meaningKey), ['meaningYellow', 'meaningGreen', 'meaningBlue', 'meaningPink'])
  for (const k of NAMED_COLORS.map(meaningKey)) assert.ok(INK_SETTING_KEYS.includes(k), k)
})

test('the device\'s meanings are read, trimmed and cut at 40 characters', () => {
  assert.deepEqual(readLabels({ yellow: ' Key ', '#ff00ff': 'Mine', blue: '', green: 4, pink: 'x'.repeat(60) }, {}), { yellow: 'Key', '#ff00ff': 'Mine', pink: 'x'.repeat(MEANING_MAX) })
  assert.deepEqual(readLabels('junk', undefined), {})
})

test('the person\'s settings win for the named colours, and an empty one clears the meaning', () => {
  const out = readLabels({ yellow: 'Old', green: 'Keep', '#ff00ff': 'Mine' }, { meaningYellow: 'Important', meaningGreen: '  ', meaningBlue: 'Question', meaningPink: 3 })
  assert.deepEqual(out, { yellow: 'Important', blue: 'Question', '#ff00ff': 'Mine' })
})

test('giving a colour a meaning saves the setting for a named colour only', () => {
  assert.deepEqual(withLabel({}, 'blue', 'Question'), { labels: { blue: 'Question' }, setting: { meaningBlue: 'Question' } })
  assert.deepEqual(withLabel({ blue: 'Q', pink: 'P' }, 'blue', ''), { labels: { pink: 'P' }, setting: { meaningBlue: '' } })
  assert.deepEqual(withLabel({}, '#ff00ff', 'Mine'), { labels: { '#ff00ff': 'Mine' } })
  assert.equal(withLabel({}, 'green', 'y'.repeat(50)).setting.meaningGreen.length, MEANING_MAX)
})
