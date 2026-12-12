import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const css = readFileSync(join(__dirname, 'page.css'), 'utf8')
const fonts = readFileSync(join(__dirname, 'pageFonts.css'), 'utf8')

describe('page typography', () => {
  it('sets the page text size and line height exactly', () => {
    expect(css).toContain("font: 16px/24px 'Page'")
  })

  it('never adds space above a block inside the page text', () => {
    const tops = [...css.matchAll(/margin-(?:block-start|top):\s*([^;]+);/g)].map((match) => match[1])
    expect(tops.every((value) => value.trim() === '0')).toBe(true)
    for (const [, value] of css.matchAll(/margin-block:\s*([^;]+);/g)) {
      expect(value.trim().split(/\s+/)[0]).toBe('0')
    }
  })

  it('uses no colour literals', () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(css).not.toMatch(/\b(rgb|rgba|hsl|hsla)\(/)
  })

  it('uses only logical properties for sides', () => {
    expect(css).not.toMatch(/\b(margin|padding)-(left|right|top|bottom)\b/)
    expect(css).not.toMatch(/(?<![-\w])(left|right):/)
  })

  it('declares the page faces from static font files', () => {
    expect(fonts.match(/font-family: 'Page'/g)).toHaveLength(6)
    expect(fonts).not.toContain('Variable')
    expect(fonts.match(/literata-latin-(400|700)-(normal|italic)\.woff2/g)).toHaveLength(4)
    expect(fonts.match(/noto-naskh-arabic-arabic-(400|700)-normal\.woff2/g)).toHaveLength(2)
  })
})
