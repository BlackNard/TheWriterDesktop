import { describe, expect, it } from 'vitest'
import { fitView } from './fitView'

describe('fitting a graph into its window', () => {
  it('centres the points and shrinks until they all fit', () => {
    const view = fitView([{ x: -900, y: 0 }, { x: 1100, y: 100 }], 800, 520, 0.1, 1.4)
    expect(view.k).toBeLessThan(0.4)
    expect(view.x).toBeCloseTo(-100 * view.k)
    expect(view.y).toBeCloseTo(-50 * view.k)
  })

  it('does not blow a small graph up or fail on none', () => {
    expect(fitView([{ x: 5, y: 5 }], 800, 520, 0.1, 1.4).k).toBe(1.4)
    expect(fitView([], 800, 520, 0.1, 1.4)).toEqual({ x: 0, y: 0, k: 1 })
  })
})
