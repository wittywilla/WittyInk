// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 WittyWilla and contributors
// A colour said in words (kit/colornames.ts), and every colour the pen offers has a name.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { colourWords } from '../kit/colornames.ts'
import { INK_COLORS, MARKER_COLORS } from '../kit/inkmath.ts'

test('the plain colours', () => {
  assert.equal(colourWords('#000000'), 'black')
  assert.equal(colourWords('#ffffff'), 'white')
  assert.equal(colourWords('#ff3b30'), 'red')
  assert.equal(colourWords('#34c759'), 'green')
  assert.equal(colourWords('#0a84ff'), 'blue')
  assert.equal(colourWords('#ffd60a'), 'yellow')
  assert.equal(colourWords('#af52de'), 'purple')
})

test('greys, dark and light shades', () => {
  assert.equal(colourWords('#8e8e93'), 'grey')
  assert.equal(colourWords('#3a3a3c'), 'dark grey')
  assert.equal(colourWords('#c7c7cc'), 'light grey')
  assert.equal(colourWords('#0a2a7a'), 'dark blue')
  assert.equal(colourWords('#4e342e'), 'dark brown')
})

test('capitals are read and a value that is not a colour is given back', () => {
  assert.equal(colourWords('#FF3B30'), 'red')
  assert.equal(colourWords('rebeccapurple'), 'rebeccapurple')
})

test('every colour of the pen has a name of letters, and the names help tell them apart', () => {
  for (const c of [...INK_COLORS, ...MARKER_COLORS]) assert.match(colourWords(c), /^[a-z ]+$/, c)
  assert.ok(new Set(INK_COLORS.map(colourWords)).size >= 12, 'a palette of 36 has many names')
})
