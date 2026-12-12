import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const css = readFileSync(join(__dirname, 'base.css'), 'utf8')

function rule(selector: string): string {
  const start = css.lastIndexOf(`${selector} {`)
  expect(start).toBeGreaterThanOrEqual(0)
  return css.slice(start, css.indexOf('}', start))
}

describe('frame styles', () => {
  it('place the drawer and toasts with logical positions so they follow the writing direction', () => {
    for (const selector of ['.drawer', '.toasts']) {
      const body = rule(selector)
      expect(body).toMatch(/inset-inline-(start|end)/)
      expect(body).not.toMatch(/\b(left|right):/)
    }
  })
})

describe('event order', () => {
  it('points an arrow into every event after the first in the list', () => {
    expect(rule('.timeline .plan-card:not(:first-child)::after')).toContain('clip-path: polygon')
  })
})

describe('event arrows', () => {
  it('are drawn behind the cards', () => {
    expect(rule('.event-arrows')).toContain('z-index: 0')
    expect(rule('.events-board .plan-card,\n.timeline .plan-card')).toContain('z-index: 1')
  })
})

describe('scrollbars', () => {
  it('follow the app theme everywhere', () => {
    expect(rule('::-webkit-scrollbar-thumb')).toContain('var(--color-')
    expect(rule('::-webkit-scrollbar-track,\n::-webkit-scrollbar-corner')).toContain('transparent')
    expect(css).not.toContain('scrollbar-width')
    expect(css).not.toContain('scrollbar-color')
  })
})

describe('the note editor', () => {
  it('draws no outline around the text while writing', () => {
    const notes = readFileSync(join(__dirname, 'bible.css'), 'utf8').replace(/\r\n/g, '\n')
    expect(notes).toContain(
      '.web-scope .bw-editor-area .ProseMirror:focus-visible {\n  outline: none;\n}'
    )
  })
})
