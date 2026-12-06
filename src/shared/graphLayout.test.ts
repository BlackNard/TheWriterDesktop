import { describe, expect, it } from 'vitest'
import { GRAPH_SIZE, layoutGraph } from './graphLayout'

const ids = ['a', 'b', 'c', 'd', 'e', 'f']
const edges = [
  { source: 'a', target: 'b' },
  { source: 'b', target: 'c' },
  { source: 'c', target: 'a' },
  { source: 'd', target: 'e' }
]

describe('layoutGraph', () => {
  it('places nothing for no profiles and the centre for one', () => {
    expect(layoutGraph([], [])).toEqual([])
    expect(layoutGraph(['a'], [])).toEqual([{ id: 'a', x: GRAPH_SIZE.width / 2, y: GRAPH_SIZE.height / 2 }])
  })

  it('gives the same answer every time', () => {
    expect(layoutGraph(ids, edges)).toEqual(layoutGraph(ids, edges))
  })

  it('keeps every profile inside the picture and apart from the others', () => {
    const placed = layoutGraph(ids, edges)
    for (const spot of placed) {
      expect(spot.x).toBeGreaterThanOrEqual(GRAPH_SIZE.margin)
      expect(spot.x).toBeLessThanOrEqual(GRAPH_SIZE.width - GRAPH_SIZE.margin)
      expect(spot.y).toBeGreaterThanOrEqual(GRAPH_SIZE.margin)
      expect(spot.y).toBeLessThanOrEqual(GRAPH_SIZE.height - GRAPH_SIZE.margin)
    }
    for (let first = 0; first < placed.length; first += 1) {
      for (let second = first + 1; second < placed.length; second += 1) {
        expect(Math.hypot(placed[first].x - placed[second].x, placed[first].y - placed[second].y)).toBeGreaterThan(20)
      }
    }
  })

  it('draws linked profiles closer than unlinked ones', () => {
    const placed = new Map(layoutGraph(ids, edges).map((spot) => [spot.id, spot]))
    const distance = (first: string, second: string) =>
      Math.hypot(placed.get(first)!.x - placed.get(second)!.x, placed.get(first)!.y - placed.get(second)!.y)
    expect(distance('d', 'e')).toBeLessThan(distance('d', 'a'))
  })

  it('ignores edges to unknown profiles and edges from a profile to itself', () => {
    expect(() =>
      layoutGraph(['a', 'b'], [{ source: 'a', target: 'zzz' }, { source: 'a', target: 'a' }])
    ).not.toThrow()
  })

  it('handles profiles that start at the same place', () => {
    const placed = layoutGraph(['a', 'b', 'c'], [])
    expect(new Set(placed.map((spot) => `${spot.x},${spot.y}`)).size).toBe(3)
  })
})
