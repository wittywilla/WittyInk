// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 WittyWilla and contributors
// Where focus goes when a reader's panel opens (focus.ts), with stand-ins for the panel.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FOCUSABLE, panelFocus } from '../kit/focus.ts'

// An element that matches the selectors it's given, and a box that finds the first match.
const el = (...is) => ({ is })
const box = (...els) => ({ querySelector: (sel) => els.find((e) => e.is.some((x) => sel.split(',').map((s) => s.trim()).includes(x))) || null })

test('the current item comes first: a remote starts on the chapter being read', () => {
  const close = el(FOCUSABLE[0]), on = el('button.on'), field = el('[autofocus]')
  assert.equal(panelFocus(box(close, field, on), box(field, on)), on)
})

test('then a field that asks for focus, such as the search box', () => {
  const close = el(FOCUSABLE[0]), field = el('[autofocus]', FOCUSABLE[0])
  assert.equal(panelFocus(box(close, field), box(field)), field)
})

test('then the first thing in the body, then anything in the panel (its close button)', () => {
  const close = el(FOCUSABLE[0]), first = el(FOCUSABLE[0])
  assert.equal(panelFocus(box(close, first), box(first)), first)
  assert.equal(panelFocus(box(close), box()), close)
})

test('a panel with nothing to focus gives nothing', () => {
  assert.equal(panelFocus(box(), box()), null)
  assert.equal(panelFocus(null, null), null)
})
