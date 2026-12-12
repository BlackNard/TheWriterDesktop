import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const css = readFileSync(join(__dirname, 'tokens.css'), 'utf8').split(String.fromCharCode(13)).join('')

const COLOURS = [
  'paper',
  'sheet',
  'raised',
  'ink',
  'pencil',
  'faint',
  'rule',
  'accent',
  'accent-ink',
  'accent-soft',
  'ochre',
  'madder'
] as const

type Colour = (typeof COLOURS)[number]

function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`)
  if (start === -1) throw new Error(`No block for ${selector}`)
  const body = css.slice(start, css.indexOf('}', start))
  return Object.fromEntries(
    [...body.matchAll(/--([a-z-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()])
  )
}

function luminance(hex: string): number {
  const channels = hex
    .replace('#', '')
    .match(/../g)!
    .map((pair) => parseInt(pair, 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
}

function contrast(first: string, second: string): number {
  const [light, dark] = [luminance(first), luminance(second)].sort((a, b) => b - a)
  return (light + 0.05) / (dark + 0.05)
}

const themes = {
  light: block(":root,\n[data-theme='light']"),
  dark: block("[data-theme='dark']")
}

const TEXT: [Colour, Colour[]][] = [
  ['ink', ['paper', 'sheet', 'raised']],
  ['pencil', ['paper', 'sheet', 'raised']],
  ['faint', ['paper', 'sheet', 'raised']],
  ['accent', ['paper', 'sheet', 'raised']],
  ['ochre', ['paper', 'sheet']],
  ['madder', ['paper', 'sheet']],
  ['accent-ink', ['accent']],
  ['ink', ['accent-soft']],
  ['accent', ['accent-soft']]
]

describe.each(Object.entries(themes))('the %s palette', (_name, palette) => {
  it('defines every colour as a plain hex value', () => {
    for (const colour of COLOURS) expect(palette[colour], colour).toMatch(/^#[0-9A-F]{6}$/i)
  })

  it.each(TEXT)('keeps %s readable on its backgrounds', (text, backgrounds) => {
    for (const background of backgrounds) {
      expect(contrast(palette[text], palette[background]), `${text} on ${background}`).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('keeps the rule visible against the page', () => {
    expect(contrast(palette.rule, palette.paper)).toBeGreaterThan(1.15)
  })
})

describe('the light palette', () => {
  it('stays calm: no surface near pure white', () => {
    for (const surface of ['paper', 'sheet', 'raised'] as const) {
      expect(luminance(themes.light[surface]), surface).toBeLessThan(0.89)
    }
    expect(luminance(themes.light.paper)).toBeLessThan(0.77)
  })
})

describe('type', () => {
  const shared = block(':root')

  it('uses the interface and writing families with Arabic partners', () => {
    expect(shared['font-ui']).toMatch(/^'IBM Plex Sans', 'IBM Plex Sans Arabic'/)
    expect(shared['font-page']).toMatch(/^'Literata Variable', 'Noto Naskh Arabic'/)
  })
})
