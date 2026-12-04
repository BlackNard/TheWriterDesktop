import { afterEach, describe, expect, it } from 'vitest'
import { scrollNearEdge } from './dragFloat'

function scroller() {
  const element = document.createElement('div')
  element.getBoundingClientRect = () => ({ top: 0, bottom: 600 }) as DOMRect
  let top = 500
  Object.defineProperty(element, 'scrollTop', { get: () => top, set: (value) => (top = value) })
  document.body.append(element)
  return element
}

const travelled = (y: number, elapsed: number): number => {
  const element = scroller()
  scrollNearEdge(element, y, elapsed)
  return element.scrollTop - 500
}

afterEach(() => document.body.replaceChildren())

describe('scrolling while carrying a card near an edge', () => {
  it('goes the same distance in the same time on any screen', () => {
    expect(travelled(590, 16) * 2).toBeCloseTo(travelled(590, 32))
    expect(travelled(590, 16)).toBeGreaterThan(8)
    expect(travelled(10, 16)).toBeLessThan(-8)
  })

  it('never jumps far after a slow frame', () => {
    expect(travelled(590, 1000)).toBe(travelled(590, 100))
  })

  it('stays put away from the edges', () => {
    expect(travelled(300, 16)).toBe(0)
  })
})
