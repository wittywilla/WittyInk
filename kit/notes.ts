// SPDX-License-Identifier: AGPL-3.0-or-later
//
// WittyInk - What every reader shares: annotations, notes, definitions, citations and handwriting.
// Copyright (C) 2026 WittyWilla and contributors
//
// This program is free software: you can redistribute it and/or modify
// it under the terms of the GNU Affero General Public License as published
// by the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// This program is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
// GNU Affero General Public License for more details.
//
// You should have received a copy of the GNU Affero General Public License
// along with this program. If not, see <https://www.gnu.org/licenses/>.

// Citations and the notes as Markdown, with no React so they are tested on their own (tests/notes.test.mjs).

import type { Ann, BookMeta } from './host'

// "Quote" (Author, Title (Year), place) — place is a chapter or "p. 12".
export function cite(it: BookMeta, quote: string, place: string) {
  return `“${quote.trim().replace(/\s+/g, ' ')}” (${[it.author, `${it.title}${it.year ? ` (${it.year})` : ''}`, place].filter(Boolean).join(', ')})`
}

// Notes as Markdown, grouped by chapter or page.
export function notesMarkdown(it: BookMeta, anns: Ann[], labels: Record<string, string>, heading: (c: number) => string): string {
  const lines = [`# ${it.title}`, it.author ? `*${it.author}*` : '', '']
  let last = -1
  for (const a of anns.filter((x) => x.kind !== 'ink')) {
    if (a.chapter !== last) { lines.push(`## ${heading(a.chapter)}`, ''); last = a.chapter }
    if (a.kind === 'bookmark') lines.push(`- Bookmark: ${a.quote}…`)
    else lines.push(`> ${a.quote.replace(/\s+/g, ' ').trim()}`, ...(labels[a.color] ? ['', `— **${labels[a.color]}**`] : []))
    if (a.note) lines.push('', a.note)
    lines.push('')
  }
  const strokes = anns.filter((x) => x.kind === 'ink').length
  if (strokes) lines.push(`*${strokes} handwritten strokes are kept in the reader.*`)
  return lines.join('\n')
}
