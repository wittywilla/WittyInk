// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 WittyWilla and contributors
// A colour in words, for a screen reader and for a tooltip: "dark blue", not "#0a2a7a". Worked out
// from the colour's hue, saturation and lightness, so any colour the person picks has a name.

function hsl(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return null
  const n = parseInt(m[1], 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((x) => x / 255)
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min
  const l = (max + min) / 2
  if (d === 0) return [0, 0, l]
  const s = d / (1 - Math.abs(2 * l - 1))
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [(h * 60 + 360) % 360, s, l]
}

/** The name of a `#rrggbb` colour; anything else is given back as it is. */
export function colourWords(hex: string): string {
  const c = hsl(hex)
  if (!c) return hex
  const [h, s, l] = c
  if (l < 0.1) return 'black'
  if (l > 0.95) return 'white'
  const shade = l < 0.28 ? 'dark ' : l > 0.78 ? 'light ' : ''
  if (s < 0.14) return l < 0.28 ? 'dark grey' : l > 0.78 ? 'light grey' : 'grey'
  if ((h < 45 || h >= 345) && ((s < 0.4 && l < 0.65) || (l < 0.45 && s < 0.5))) return `${shade}brown`.trim()
  const hue = h < 12 || h >= 345 ? 'red' : h < 40 ? 'orange' : h < 68 ? 'yellow' : h < 95 ? 'lime' : h < 165 ? 'green' : h < 190 ? 'teal' : h < 200 ? 'cyan' : h < 258 ? 'blue' : h < 292 ? 'purple' : 'pink'
  return `${shade}${hue}`
}
