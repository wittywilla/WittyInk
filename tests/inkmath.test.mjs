// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 WittyWilla and contributors
// The arithmetic of handwriting (kit/inkmath.ts): pressure to width, a stroke's outline, hit testing.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { centerline, hits, outline, pointPressure, pressureScale } from '../kit/inkmath.ts'

test('pressure sets the width between 0.3 and 1.7 times the chosen one, and 0.5 is exactly it', () => {
  assert.equal(pressureScale(0.5), 1)
  assert.ok(Math.abs(pressureScale(0) - 0.3) < 1e-9)
  assert.ok(Math.abs(pressureScale(1) - 1.7) < 1e-9)
  assert.equal(pressureScale(-3), pressureScale(0), 'a reading below nothing is nothing')
  assert.equal(pressureScale(9), pressureScale(1))
})

test('only a pen reports pressure, and only when the person wants it', () => {
  const pen = { pointerType: 'pen', pressure: 0.8, tiltX: 0, tiltY: 0 }
  assert.equal(pointPressure(pen, 'pen', true), 0.8)
  assert.equal(pointPressure(pen, 'pen', false), 0.5)
  assert.equal(pointPressure({ pointerType: 'mouse', pressure: 0.9 }, 'pen', true), 0.5)
  assert.equal(pointPressure({ pointerType: 'touch', pressure: 1 }, 'marker', true), 0.5)
  assert.equal(pointPressure({ pointerType: 'pen', pressure: 0 }, 'pen', true), 0.5, 'a pen that reports none draws at the chosen width')
})

test('tilt widens a pencil line, up to the most, and not a pen line', () => {
  const flat = { pointerType: 'pen', pressure: 0.4, tiltX: 0, tiltY: 0 }
  const tilted = { pointerType: 'pen', pressure: 0.4, tiltX: 60, tiltY: 0 }
  assert.ok(pointPressure(tilted, 'pencil', true) > pointPressure(flat, 'pencil', true))
  assert.equal(pointPressure(tilted, 'pen', true), 0.4)
  assert.equal(pointPressure({ pointerType: 'pen', pressure: 1, tiltX: 90, tiltY: 90 }, 'pencil', true), 1, 'never past full pressure')
})

test('the centre line of a stroke is a path from its first point to its last', () => {
  assert.equal(centerline([0, 0, 0.5, 10, 0, 0.5]), 'M0,0L10,0')
  assert.equal(centerline([0, 0, 0.5, 5, 5, 0.5, 10, 0, 0.5]), 'M0,0Q5,5 7.5,2.5L10,0')
  assert.match(centerline([4, 4, 0.5]), /^M4,4L4\.01,4$/, 'a dot still has a length')
})

test('the outline is a closed shape, round for one point, and wider where pressed harder', () => {
  assert.equal(outline([], 4, true), '')
  const dot = outline([10, 10, 0.5], 4, true)
  assert.ok(dot.startsWith('M8,10a2,2') && dot.endsWith('Z'))
  const line = (p) => outline([0, 0, p, 10, 0, p, 20, 0, p], 4, true)
  assert.ok(line(0.5).endsWith('Z'))
  assert.notEqual(line(0.2), line(0.9))
  assert.equal(outline([0, 0, 0.2, 10, 0, 0.2], 4, false), outline([0, 0, 0.9, 10, 0, 0.9], 4, false), 'without pressure the width is the chosen one')
  // A line along x at pressure 0.5 (scale 1), width 4: the edge runs at y of plus and minus 2.
  const flat = outline([0, 0, 0.5, 10, 0, 0.5], 4, true)
  assert.ok(flat.startsWith('M0,2') || flat.startsWith('M0,-2'), flat)
})

test('a point touches a stroke within the tolerance and half its width', () => {
  const stroke = [0, 0, 0.5, 100, 0, 0.5]
  assert.equal(hits(stroke, 4, 50, 2, 0), true)
  assert.equal(hits(stroke, 4, 50, 2.1, 0), false)
  assert.equal(hits(stroke, 4, 50, 5, 3), true, 'the eraser reaches a little further')
  assert.equal(hits(stroke, 4, 120, 0, 3), false, 'past the end it is the end point that counts')
  assert.equal(hits(stroke, 4, 101, 0, 0), true)
  assert.equal(hits([5, 5, 0.5], 2, 5, 5.5, 0), true, 'a dot is hit like any stroke')
  assert.equal(hits([], 2, 0, 0, 5), false)
})
