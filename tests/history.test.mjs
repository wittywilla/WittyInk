// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 WittyWilla and contributors
// Undo and redo of annotations (kit/history.ts).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { HISTORY_MAX, UndoHistory } from '../kit/history.ts'

test('undo takes steps back in turn, and redo brings them forward', () => {
  const h = new UndoHistory()
  assert.deepEqual([h.canUndo, h.canRedo, h.undo(), h.redo()], [false, false, undefined, undefined])
  h.push('a'); h.push('b'); h.push('c')
  assert.equal(h.undo(), 'c')
  assert.equal(h.undo(), 'b')
  assert.equal(h.canRedo, true)
  assert.equal(h.redo(), 'b')
  assert.equal(h.undo(), 'b')
  assert.equal(h.undo(), 'a')
  assert.equal(h.canUndo, false)
  assert.equal(h.undo(), undefined)
})

test('a new step ends what could be redone', () => {
  const h = new UndoHistory()
  h.push(1); h.push(2)
  h.undo()
  assert.equal(h.canRedo, true)
  h.push(3)
  assert.equal(h.canRedo, false)
  assert.equal(h.undo(), 3)
  assert.equal(h.undo(), 1)
})

test('only the last 200 steps are kept', () => {
  const h = new UndoHistory()
  for (let i = 0; i < HISTORY_MAX + 25; i++) h.push(i)
  let n = 0, last
  for (let s = h.undo(); s !== undefined; s = h.undo()) { n++; last = s }
  assert.equal(n, HISTORY_MAX)
  assert.equal(last, 25)
})
