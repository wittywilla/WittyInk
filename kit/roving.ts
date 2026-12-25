// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 WittyWilla and contributors
// Arrow keys inside a toolbar: Left and Right (or Up and Down) move to the next and previous control, round
// the ends; Home and End go to the first and last. Pure, so it is tested without a page.

/** The index to move to from `at` among `count` controls, or -1 when the key is not one that moves. */
export function step(count: number, at: number, key: string): number {
  if (count <= 0 || at < 0 || at >= count) return -1
  switch (key) {
    case 'ArrowRight': case 'ArrowDown': return (at + 1) % count
    case 'ArrowLeft': case 'ArrowUp': return (at + count - 1) % count
    case 'Home': return 0
    case 'End': return count - 1
    default: return -1
  }
}

/** Where a television's remote goes in a reader: its pages, the bar above them and the bar below. */
export type Part = 'page' | 'top' | 'foot'

/** The part an arrow or OK leads to from `at`, or null when the key stays where it is. OK and Up open the
 *  upper bar, Down goes from it to the lower one and from there back to the page. */
export function partFor(at: Part, key: string): Part | null {
  if (at === 'page') return key === 'Enter' || key === 'ArrowUp' ? 'top' : null
  if (at === 'top') return key === 'ArrowDown' ? 'foot' : key === 'ArrowUp' ? 'page' : null
  return key === 'ArrowDown' ? 'page' : key === 'ArrowUp' ? 'top' : null
}

const inBar = 'button:not([disabled]), input:not([disabled])'

/** What a remote's arrows and OK do in a reader's bars. `keepUp`: Up is the page's own, as where it scrolls.
 *  `show` brings the bars back, `page` gives the page the focus. True when the key was used. */
export function remoteKey(e: KeyboardEvent, show: () => void, page: () => void, keepUp = false): boolean {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return false
  const on = e.target as HTMLElement
  const box = on.closest?.<HTMLElement>('.reader-bar, .reader-foot')
  // OK on a link or a button of the page is that thing's own.
  if (!box && (on.closest?.('a[href], button, input, textarea, select, [role=dialog], [data-rove]') || keepUp && e.key === 'ArrowUp')) return false
  const to = partFor(!box ? 'page' : box.matches('.reader-bar') ? 'top' : 'foot', e.key)
  if (to === 'page') { page(); return true }
  if (to) {
    show()
    // The bars are there once they are drawn.
    requestAnimationFrame(() => document.querySelector<HTMLElement>(to === 'top' ? '.reader-bar' : '.reader-foot')?.querySelector<HTMLElement>(inBar)?.focus({ preventScroll: true }))
    return true
  }
  if (!box || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return false
  show()
  const all = [...box.querySelectorAll<HTMLElement>(inBar)].filter((x) => x.offsetParent !== null)
  const next = all[all.indexOf(on) + (e.key === 'ArrowRight' ? 1 : -1)]
  // A slider moves with the arrows itself; Up and Down leave it.
  if (on.matches('input[type=range]')) return false
  next?.focus({ preventScroll: true })
  return true
}

/** Moves focus among the enabled buttons, links and checkboxes of `root` for a key; true when it did. */
export function roveKey(root: HTMLElement, key: string, active: Element | null = document.activeElement): boolean {
  const all = [...root.querySelectorAll<HTMLElement>('button:not([disabled]), [role=radio], input[type=checkbox], input[type=color]')].filter((e) => e.offsetParent !== null)
  const to = step(all.length, all.indexOf(active as HTMLElement), key)
  if (to < 0) return false
  all[to].focus()
  return true
}
