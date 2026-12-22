// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 WittyWilla and contributors
// Citations and the notes as Markdown (kit/notes.ts).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cite, notesMarkdown, notesName, wanted } from '../kit/notes.ts'

const book = { title: 'A Made-up Novel', author: 'Nobody Real', year: 2024 }
const a = (more) => ({ id: 1, kind: 'highlight', chapter: 0, pos: 0, quote: 'quote', prefix: '', suffix: '', color: 'yellow', note: '', created: 1, ...more })

test('a citation has the quote, the author, the title with its year and the place', () => {
  assert.equal(cite(book, '  A line\n  of text ', 'p. 12'), '“A line of text” (Nobody Real, A Made-up Novel (2024), p. 12)')
  assert.equal(cite({ title: 'Plain' }, 'x', ''), '“x” (Plain)')
})

test('notes are grouped by chapter, with the meaning of the colour and the note', () => {
  const md = notesMarkdown(book, [
    a({ chapter: 0, quote: 'first\nline', color: 'blue', note: 'Look again' }),
    a({ id: 2, chapter: 0, kind: 'bookmark', quote: 'Start' }),
    a({ id: 3, chapter: 2, quote: 'later', color: 'pink' }),
    a({ id: 4, kind: 'ink', chapter: 2 }), a({ id: 5, kind: 'ink', chapter: 2 }),
  ], { blue: 'Question' }, (c) => `Chapter ${c + 1}`)
  assert.equal(md, ['# A Made-up Novel', '*Nobody Real*', '', '## Chapter 1', '', '> first line', '', '— **Question**', '', 'Look again', '', '- Bookmark: Start…', '', '## Chapter 3', '', '> later', '', '*2 handwritten strokes are kept in the reader.*'].join('\n'))
})

test('a book with no author has no author line, and no notes is just the title', () => {
  assert.equal(notesMarkdown({ title: 'T' }, [], {}, String), '# T\n\n')
})

test('the panel narrows by kind, a written note, colour, chapter and words', () => {
  const all = [a({ note: 'Look' }), a({ id: 2, kind: 'bookmark', chapter: 1, quote: '' }), a({ id: 3, kind: 'ink', chapter: 2, quote: '' }), a({ id: 4, color: 'blue', chapter: 2 })]
  const ids = (f) => all.filter((x) => wanted(x, { kind: 'all', color: '', text: '', chapter: null, ...f }, { blue: 'Question' })).map((x) => x.id)
  assert.deepEqual(ids({}), [1, 2, 3, 4])
  assert.deepEqual(ids({ kind: 'note' }), [1])
  assert.deepEqual(ids({ kind: 'ink' }), [3])
  assert.deepEqual(ids({ color: 'yellow' }), [1])
  assert.deepEqual(ids({ chapter: 2 }), [3, 4])
  assert.deepEqual(ids({ text: 'question' }), [4])
})

test('a saved file has a name every system takes', () => {
  assert.equal(notesName({ title: 'A/B: c?' }, 'json'), 'A B c - notes.json')
  assert.equal(notesName({ title: '..' }, 'md'), 'notes.md')
})
