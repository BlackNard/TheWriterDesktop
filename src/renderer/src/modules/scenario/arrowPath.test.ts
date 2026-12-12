import { describe, expect, it } from 'vitest'
import { arrowPath } from './arrowPath'

const box = (x: number, y: number) => ({ x, y, width: 100, height: 200 })

describe('the line from one event to the next', () => {
  it('runs from the facing side when the next card is beside it', () => {
    expect(arrowPath(box(0, 0), box(300, 0))).toBe('M 100 100 C 200 100 200 100 300 100')
    expect(arrowPath(box(300, 0), box(0, 0))).toBe('M 300 100 C 200 100 200 100 100 100')
  })

  it('runs from the bottom or top when the cards are stacked', () => {
    expect(arrowPath(box(0, 0), box(20, 400))).toBe('M 50 200 C 50 300 70 300 70 400')
    expect(arrowPath(box(20, 400), box(0, 0))).toBe('M 70 400 C 70 300 50 300 50 200')
  })
})
