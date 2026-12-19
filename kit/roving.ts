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

/** Moves focus among the enabled buttons, links and checkboxes of `root` for a key; true when it did. */
export function roveKey(root: HTMLElement, key: string, active: Element | null = document.activeElement): boolean {
  const all = [...root.querySelectorAll<HTMLElement>('button:not([disabled]), [role=radio], input[type=checkbox], input[type=color]')].filter((e) => e.offsetParent !== null)
  const to = step(all.length, all.indexOf(active as HTMLElement), key)
  if (to < 0) return false
  all[to].focus()
  return true
}
