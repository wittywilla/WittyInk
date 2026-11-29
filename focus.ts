// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 WittyWilla and contributors
// Where focus goes when a reader's panel (Sheet) opens, so a keyboard or a TV remote is inside
// it at once: the current item (the chapter being read, the chosen setting), then a field that
// asks for it (the search box), then the first thing in its body, then its close button.

type Box = { querySelector(selectors: string): unknown } | null | undefined

export const FOCUSABLE = ['button:not([disabled])', 'input:not([disabled])', 'select:not([disabled])', 'textarea:not([disabled])', 'a[href]', '[tabindex]:not([tabindex="-1"])']
const ANY = FOCUSABLE.join(', ')
const ON = 'button.on, a[href].on, [tabindex].on'

export function panelFocus<T>(panel: Box, body: Box): T | null {
  if (!panel) return null
  return (panel.querySelector(ON) || panel.querySelector('[autofocus]') || body?.querySelector(ANY) || panel.querySelector(ANY) || null) as T | null
}
