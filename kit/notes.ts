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

/** The name of a saved file, on every system: "Title - notes.md". */
export function notesName(it: BookMeta, ending: string): string {
  const safe = it.title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80).replace(/^[. ]+|[. ]+$/g, '')
  return safe ? `${safe} - notes.${ending}` : `notes.${ending}`
}

/** What a person narrows the notes panel by. `kind` is all, highlight, note (anything written on), bookmark or ink. */
export type NoteFilter = { kind: string; color: string; text: string; chapter: number | null }

/** Whether a note is one of those asked for. */
export function wanted(a: Ann, f: NoteFilter, labels: Record<string, string>): boolean {
  if (f.kind === 'note' ? !a.note.trim() : f.kind !== 'all' && a.kind !== f.kind) return false
  if (f.color && (a.kind !== 'highlight' || a.color !== f.color)) return false
  if (f.chapter !== null && a.chapter !== f.chapter) return false
  return !f.text || `${a.quote} ${a.note} ${labels[a.color] || ''}`.toLowerCase().includes(f.text.toLowerCase())
}

// Notes as Markdown, grouped by chapter or page.
export function notesMarkdown(it: BookMeta, anns: Ann[], labels: Record<string, string>, heading: (c: number) => string): string {
  const lines = [`# ${it.title}`, it.author ? `*${it.author}*` : '', '']
  let last = -1
  for (const a of anns.filter((x) => x.kind !== 'ink')) {
    if (a.chapter !== last) { lines.push(`## ${heading(a.chapter)}`, ''); last = a.chapter }
    if (a.kind === 'bookmark') lines.push(a.quote.trim() ? `- Bookmark: ${a.quote}…` : '- Bookmark')
    else lines.push(`> ${a.quote.replace(/\s+/g, ' ').trim()}`, ...(labels[a.color] ? ['', `— **${labels[a.color]}**`] : []))
    if (a.note) lines.push('', a.note)
    lines.push('')
  }
  const strokes = anns.filter((x) => x.kind === 'ink').length
  if (strokes) lines.push(`*${strokes} handwritten ${strokes === 1 ? 'stroke is' : 'strokes are'} kept in the reader.*`)
  return lines.join('\n')
}
