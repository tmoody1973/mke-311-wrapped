// Every text/background pairing the Wax Pop surfaces use, checked with the WCAG 2.x formula against
// the hex values in tokens.css. Body text needs 4.5 : 1; large display type (≥ 24 px) needs 3 : 1.
// The same list, with the ratios, is the contrast table in docs/design/README.md.
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

const css = readFileSync(new URL('../../src/design/tokens.css', import.meta.url), 'utf8')
const hex = (token: string): string => {
  const v = css.match(new RegExp(`--${token}:\\s*(#[0-9a-f]{6})`))?.[1]
  if (!v) throw new Error(`no hex for --${token}`)
  return v
}

const luminance = (h: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const ratio = (a: string, b: string): number => {
  const [hi, lo] = [luminance(hex(a)), luminance(hex(b))].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

const BODY = 4.5
const LARGE = 3
// [text, background, minimum, where]
const PAIRS: [string, string, number, string][] = [
  ['ink', 'paper', BODY, 'paper sheet text; every chip, label and tape--name'],
  ['ink', 'cheese-yellow', BODY, 'yellow sheet text; yellow chips; primary buttons'],
  ['paper', 'ink', BODY, 'ink sheet text; tape; map popup; summary foot'],
  ['cheese-yellow', 'ink', BODY, 'ink sheet numbers and accents; title sticker; summary URL'],
  ['riso-blue', 'paper', LARGE, 'big numbers on paper (the "311")'],
  ['riso-blue-deep', 'cheese-yellow', LARGE, 'big number on yellow; chart and ranked bars'],
  ['wax-red', 'paper', LARGE, 'the red year on the title'],
  ['cheese-yellow-on-red', 'wax-red', LARGE, 'summary verdict; numbers on red'],
  ['cheese-yellow', 'riso-blue', LARGE, 'cheese name and hole count on blue'],
  ['paper', 'riso-blue', LARGE, '"What\'s your hood?" sticker'],
  ['paper', 'wax-red', LARGE, 'progress bars and outlines on red (non-text)'],
]

test.each(PAIRS)('%s on %s ≥ %s : 1 (%s)', (fg, bg, min) => {
  expect(ratio(fg, bg)).toBeGreaterThanOrEqual(min)
})

test('big yellow type on red keeps a margin over 3 : 1', () => {
  expect(ratio('cheese-yellow-on-red', 'wax-red')).toBeGreaterThanOrEqual(3.2)
})

test('the palette yellow itself misses 3 : 1 on wax red, which is why red sheets use the lifted yellow', () => {
  expect(ratio('cheese-yellow', 'wax-red')).toBeLessThan(LARGE)
})

test('red and blue sheets cannot carry body text, which is why small text there sits on chips', () => {
  for (const bg of ['wax-red', 'riso-blue']) {
    expect(Math.max(ratio('paper', bg), ratio('ink', bg))).toBeLessThan(BODY)
  }
})

test('grain opacity stays at or under 0.35, the value the rendered-contrast measurements were taken at', () => {
  const v = Number(css.match(/--grain-opacity:\s*([0-9.]+)/)?.[1])
  expect(v).toBeGreaterThan(0)
  expect(v).toBeLessThanOrEqual(0.35)
})
