// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 WittyWilla and contributors

// Draws the kit's React components (InkBar, Sheet, NotesPanel, SelectionBar) in a headless Chrome and
// uses them as a person would, with real key presses and clicks: roles and names, the keyboard, where
// focus goes and comes back, and the notes of a long book. It needs Node 22 or later, Chrome (set
// CHROME to its program) and `npm ci`:
//
//   node scripts/browser.mjs [screenshots-folder]
//
// The page is built by esbuild from tests/browser/harness.tsx over a made-up reader host; no book, no
// network, no sound (--mute-audio). Chrome gets a profile that is thrown away.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const [shots] = process.argv.slice(2)
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const chrome = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium']
  .find((f) => f && existsSync(f))
assert(chrome, 'Chrome is missing. Set CHROME to its program.')

const out = mkdtempSync(join(tmpdir(), 'ink-page-'))
await build({
  entryPoints: { app: join(root, 'tests/browser/harness.tsx') }, outdir: out, bundle: true, format: 'esm', platform: 'browser', target: ['es2022'],
  jsx: 'automatic', loader: { '.css': 'css' }, minify: false, logLevel: 'warning',
  define: { 'process.env.NODE_ENV': '"production"' },
})
const THEME = ':root{--surface:#14161c;--surface-raised:#1d2028;--text:#f2f3f7;--text-muted:#b4b8c6;--accent:#6ea8ff;--on-accent:#08111f;--border:#3a3e4c;--field:#232630;--danger:#ff6b6b;--focus:#6ea8ff;--rd-fg:#f2f3f7}'
const files = {
  '/': ['text/html', `<!doctype html><meta charset="utf-8"><title>kit</title><style>${THEME}</style><link rel="stylesheet" href="/app.css"><div id="root" style="position:relative;height:100vh"></div><script type="module" src="/app.js"></script>`],
  '/app.js': ['text/javascript', readFileSync(join(out, 'app.js'))],
  '/app.css': ['text/css', readFileSync(join(out, 'app.css'))],
}
const server = createServer((req, res) => {
  if (req.url === '/favicon.ico') { res.writeHead(204); res.end(); return }
  const f = files[req.url.split('?')[0]]
  res.writeHead(f ? 200 : 404, { 'content-type': f?.[0] ?? 'text/plain', 'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'" })
  res.end(f?.[1] ?? '')
}).listen(0, '127.0.0.1')
await new Promise((ok) => server.on('listening', ok))
const page = `http://127.0.0.1:${server.address().port}/`

const profile = mkdtempSync(join(tmpdir(), 'ink-chrome-'))
const browser = spawn(chrome, ['--headless=new', '--mute-audio', '--no-first-run', '--no-sandbox', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1100,800', 'about:blank'], { stdio: ['ignore', 'pipe', 'pipe'] })
try {
  const wsUrl = await new Promise((ok, no) => {
    const late = setTimeout(() => no(new Error('Chrome never said where it listens')), 60_000)
    createInterface({ input: browser.stderr }).on('line', (l) => { const m = /(ws:\S+)/.exec(l); if (m) { clearTimeout(late); ok(m[1]) } })
  })
  const ws = new WebSocket(wsUrl)
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no })
  let last = 0
  const waiting = new Map()
  const bad = []
  const send = (method, params = {}, sessionId) => new Promise((ok, no) => {
    const id = ++last
    waiting.set(id, (m) => (m.error ? no(new Error(`${method}: ${m.error.message}`)) : ok(m.result)))
    ws.send(JSON.stringify({ id, method, params, sessionId }))
  })
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data)
    if (m.id) return waiting.get(m.id)(m)
    const p = m.params
    if (m.method === 'Runtime.exceptionThrown') bad.push(p.exceptionDetails.exception?.description ?? p.exceptionDetails.text)
    if (m.method === 'Log.entryAdded' && p.entry.level === 'error') bad.push(`${p.entry.text} ${p.entry.url ?? ''}`)
  }
  const { targetInfos } = await send('Target.getTargets')
  const { sessionId } = await send('Target.attachToTarget', { targetId: targetInfos.find((t) => t.type === 'page').targetId, flatten: true })
  await Promise.all([send('Runtime.enable', {}, sessionId), send('Log.enable', {}, sessionId), send('Page.enable', {}, sessionId)])

  const run = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId)
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
    return r.result.value
  }
  const until = async (what, f, ms = 10_000) => {
    const end = Date.now() + ms
    for (;;) {
      const v = await f().catch(() => null)
      if (v) return v
      if (Date.now() > end) throw new Error(`it never came: ${what}\n${bad.join('\n')}\n${await run('document.body.innerText').catch(() => '')}`)
      await new Promise((r) => setTimeout(r, 50))
    }
  }
  const open = async (name) => {
    await send('Page.navigate', { url: 'about:blank' }, sessionId) // a whole new page each time, not a change of hash
    await send('Page.navigate', { url: `${page}#${name}` }, sessionId)
    await until(`${name} is drawn`, () => run('document.getElementById("root").children.length > 0'))
  }
  const KEYS = { ArrowRight: 39, ArrowLeft: 37, ArrowDown: 40, Escape: 27, Tab: 9, Home: 36, End: 35, Enter: 13 }
  const press = async (key, shift = false) => {
    const o = { key, code: key, windowsVirtualKeyCode: KEYS[key], modifiers: shift ? 8 : 0 }
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...o }, sessionId)
    await send('Input.dispatchKeyEvent', { type: 'keyUp', ...o }, sessionId)
  }
  const focusName = () => run('document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent ?? ""')
  const click = (sel) => run(`document.querySelector(${JSON.stringify(sel)}).click()`)
  const log = () => run('JSON.stringify(window.__log)').then(JSON.parse)
  const shot = async (name) => {
    if (!shots) return
    mkdirSync(shots, { recursive: true })
    writeFileSync(join(shots, `${name}.png`), Buffer.from((await send('Page.captureScreenshot', {}, sessionId)).data, 'base64'))
  }

  // ---- InkBar
  await open('inkbar')
  assert.equal(await run("document.querySelector('[role=toolbar]').getAttribute('aria-label')"), 'Handwriting tools')
  assert.deepEqual(await run("[...document.querySelectorAll('.ink-row > .ink-tool[aria-pressed]')].map((b) => b.getAttribute('aria-label') + ':' + b.getAttribute('aria-pressed'))"), ['Pen:true', 'Pencil:false', 'Highlighter:false', 'Eraser:false'])
  await click('[aria-label=Pencil]')
  await until('the pencil is chosen', async () => (await run('window.__state.tool')) === 'pencil')
  assert.equal(await run("document.querySelector('[aria-label=Pencil]').getAttribute('aria-pressed')"), 'true')
  assert.equal(await run("document.querySelector('[aria-label=Undo]').disabled"), true, 'nothing to undo')
  assert.equal(await run("document.querySelector('[aria-label=Redo]').disabled"), false)
  await run("document.querySelector('[aria-label=Pen]').focus()")
  await press('ArrowRight')
  assert.equal(await focusName(), 'Pencil', 'the arrow moves to the next tool')
  await press('End')
  assert.equal(await focusName(), 'Done', 'End goes to the last control')
  await press('Home')
  assert.equal(await focusName(), 'Pen', 'Home goes to the first')
  // The colour is named in words, and Escape closes the grid and gives focus back.
  const swatch = await run("document.querySelector('.ink-swatch[aria-haspopup]').getAttribute('aria-label')")
  assert.match(swatch, /^Colour: [a-z ]+$/, swatch)
  assert.doesNotMatch(swatch, /#/, 'no hex in the name')
  await click('.ink-swatch[aria-haspopup]')
  await until('the colours show', () => run("!!document.querySelector('.ink-pop .ink-grid')"))
  assert.ok((await run("[...document.querySelectorAll('.ink-pop .ink-grid button')].every((b) => /^[a-z ]+$/.test(b.getAttribute('aria-label')))")), 'every colour has a name')
  await shot('inkbar-colours')
  await run("document.querySelector('.ink-pop .ink-grid button').focus()")
  await press('Escape')
  await until('Escape closes the colours', () => run("!document.querySelector('.ink-pop')"))
  assert.equal(await run("document.activeElement.getAttribute('aria-haspopup')"), 'true', 'focus is back on the colour button')
  await click('[aria-label="Pen settings"]')
  await until('the settings show', () => run("!!document.querySelector('.ink-more')"))
  await run("[...document.querySelectorAll('.ink-more .check-row input')].find((i) => /Only a pen/.test(i.parentElement.textContent)).click()")
  await until('Only a pen draws is set', () => run('window.__state.penOnly === true'))
  await click('.ink-done')
  assert.deepEqual((await log()).at(-1), ['done'])

  // ---- Sheet and NotesPanel
  await open('sheet')
  await run("document.getElementById('opener').focus()")
  await click('#opener')
  await until('the panel opens', () => run("!!document.querySelector('[role=dialog][aria-label=Notes]')"))
  assert.equal(await run("document.querySelector('[role=dialog]').contains(document.activeElement)"), true, 'focus goes into the panel')
  assert.equal(await run("document.querySelectorAll('.ep-ann').length"), 100, 'a long book draws its first hundred notes')
  assert.match(await run("document.querySelector('.ep-more').textContent"), /Show 100 more \(150 left\)/)
  await click('.ep-more')
  await until('the next hundred come', async () => (await run("document.querySelectorAll('.ep-ann').length")) === 200)
  await run("document.querySelectorAll('.ep-more').length === 1 || (() => { throw new Error('one more button') })()")
  await click('.ep-more')
  await until('all come', async () => (await run("document.querySelectorAll('.ep-ann').length")) === 250)
  assert.equal(await run("document.querySelectorAll('.ep-more').length"), 0, 'no button when all are shown')
  assert.match(await run("document.querySelector('[role=status]').textContent"), /^250 notes$/)
  // Filtering narrows, goes back to the first page, and says how many.
  await run("(() => { const i = document.querySelector('[aria-label=\"Filter notes\"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'Passage 17 '); i.dispatchEvent(new Event('input', { bubbles: true })) })()")
  await until('the filter narrows', async () => (await run("document.querySelectorAll('.ep-ann').length")) === 1)
  assert.match(await run("document.querySelector('.ep-del').getAttribute('aria-label')"), /^Delete highlight: Passage 17 about the/, 'a delete button says what it deletes')
  await shot('notes')
  // Tab stays inside the panel, however often it is pressed.
  for (let i = 0; i < 12; i++) {
    await press('Tab')
    assert.equal(await run("document.querySelector('[role=dialog]').contains(document.activeElement)"), true, `Tab ${i + 1} left the panel`)
  }
  await press('Tab', true)
  assert.equal(await run("document.querySelector('[role=dialog]').contains(document.activeElement)"), true, 'Shift+Tab stays inside')
  await run("document.querySelector('.ep-del').click()")
  assert.deepEqual((await log()).at(-1), ['remove', 17])
  await press('Escape')
  await until('Escape closes the panel', () => run("!document.querySelector('[role=dialog]')"))
  assert.equal(await run('document.activeElement.id'), 'opener', 'focus goes back to what opened it')

  // ---- SelectionBar
  await open('selection')
  assert.equal(await run("document.querySelector('[role=toolbar]').getAttribute('aria-label')"), 'Selected text')
  assert.deepEqual(await run("[...document.querySelectorAll('[role=toolbar] .ep-dot:not(.more)')].map((b) => b.getAttribute('aria-label'))"), ['Highlight yellow', 'Highlight green', 'Highlight blue', 'Highlight pink'])
  assert.ok((await run("[...document.querySelectorAll('[role=toolbar] button')].every((b) => (b.getAttribute('aria-label') || b.textContent).trim().length > 0)")), 'every button has a name')
  await click('[aria-label="Highlight green"]')
  assert.deepEqual((await log()).at(-1), ['highlight', 'green'])
  await run("document.querySelector('[aria-label=\"Highlight yellow\"]').focus()")
  await press('ArrowRight')
  assert.equal(await focusName(), 'Highlight green')
  await run("document.querySelector('[aria-label=\"More colours\"]').click()")
  assert.equal(await run("document.querySelector('[aria-label=\"More colours\"]').getAttribute('aria-expanded')"), 'true')
  assert.ok(await run("[...document.querySelectorAll('.ep-pop-more .ep-dot')].length > 4"), 'more colours show')
  assert.ok(await run("[...document.querySelectorAll('[role=toolbar] button')].some((b) => b.textContent === 'Define')"), 'two words can be looked up')
  await click('[title="Copy with author, title and place"]')
  await until('Cite asks for it and closes', async () => (await log()).some((e) => e[0] === 'cite') && (await log()).some((e) => e[0] === 'close'))
  await open('selection')
  await run("document.querySelector('[aria-label=\"Highlight blue\"]').focus()")
  await press('Escape')
  await until('Escape closes the bar', () => run("!!document.getElementById('gone')"))
  await open('selection')
  await run("[...document.querySelectorAll('[role=toolbar] button')].find((b) => b.textContent === 'Copy').click()")
  await until('Copy copies the words', async () => (await log()).some((e) => e[0] === 'copy' && e[1] === 'two words'))

  assert.deepEqual(bad, [], 'no error on the pages')
  console.log('WittyInk kit components work')
} finally {
  browser.kill('SIGINT')
  server.close()
  await new Promise((r) => (browser.exitCode !== null ? r() : browser.on('exit', r)))
  rmSync(profile, { recursive: true, force: true, maxRetries: 5 })
  rmSync(out, { recursive: true, force: true })
}
