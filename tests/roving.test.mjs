// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 WittyWilla and contributors
// The arrow keys inside a toolbar (kit/roving.ts).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { partFor, step } from '../kit/roving.ts'

test('right and down go on, left and up go back, and both go round the ends', () => {
  assert.equal(step(5, 1, 'ArrowRight'), 2)
  assert.equal(step(5, 4, 'ArrowRight'), 0)
  assert.equal(step(5, 0, 'ArrowLeft'), 4)
  assert.equal(step(5, 2, 'ArrowDown'), 3)
  assert.equal(step(5, 2, 'ArrowUp'), 1)
})

test('home and end go to the ends', () => {
  assert.equal(step(5, 3, 'Home'), 0)
  assert.equal(step(5, 0, 'End'), 4)
})

test('other keys, an empty toolbar and a control that is not in it do nothing', () => {
  assert.equal(step(5, 1, 'a'), -1)
  assert.equal(step(0, 0, 'ArrowRight'), -1)
  assert.equal(step(5, -1, 'ArrowRight'), -1)
  assert.equal(step(5, 9, 'ArrowRight'), -1)
})

test('a remote opens a reader’s bars, goes down through them and comes back to the page', () => {
  assert.equal(partFor('page', 'Enter'), 'top')
  assert.equal(partFor('page', 'ArrowUp'), 'top')
  assert.equal(partFor('top', 'ArrowDown'), 'foot')
  assert.equal(partFor('foot', 'ArrowDown'), 'page')
  assert.equal(partFor('foot', 'ArrowUp'), 'top')
  assert.equal(partFor('top', 'ArrowUp'), 'page')
})

test('left and right are the page’s own, and OK in a bar is the button’s', () => {
  for (const key of ['ArrowLeft', 'ArrowRight']) assert.equal(partFor('page', key), null)
  for (const at of ['top', 'foot']) assert.equal(partFor(at, 'Enter'), null)
})
