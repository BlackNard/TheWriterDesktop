import { describe, expect, it } from 'vitest'
import {
  createSim,
  energy,
  nodeRadius,
  reheat,
  setPull,
  settle,
  syncSim,
  tickSim,
  isAsleep
} from './forceSim'

const ring = (count: number) => Array.from({ length: count }, (_, at) => `n${at}`)
const chain = (ids: string[]) => ids.slice(1).map((id, at) => ({ source: ids[at], target: id }))
const gap = (sim: ReturnType<typeof createSim>, a: string, b: string) => {
  const first = sim.nodes.get(a)!
  const second = sim.nodes.get(b)!
  return Math.hypot(first.x - second.x, first.y - second.y)
}

describe('force simulation', () => {
  it('places every node and counts connections', () => {
    const sim = createSim()
    const ids = ring(4)
    syncSim(sim, ids, chain(ids))
    expect(sim.nodes.size).toBe(4)
    expect(sim.nodes.get('n1')!.degree).toBe(2)
    expect(sim.nodes.get('n0')!.degree).toBe(1)
    for (const node of sim.nodes.values()) {
      expect(Number.isFinite(node.x) && Number.isFinite(node.y)).toBe(true)
    }
  })

  it('settles smoothly: energy falls and the simulation goes to sleep', () => {
    const sim = createSim()
    const ids = ring(12)
    syncSim(sim, ids, chain(ids))
    settle(sim, 20)
    const moving = energy(sim)
    expect(moving).toBeGreaterThan(0)
    settle(sim, 600)
    expect(energy(sim)).toBeLessThan(moving)
    expect(isAsleep(sim)).toBe(true)
  })

  it('keeps linked nodes closer than unlinked ones', () => {
    const sim = createSim()
    const ids = ring(6)
    syncSim(sim, ids, [{ source: 'n0', target: 'n1' }])
    settle(sim, 600)
    expect(gap(sim, 'n0', 'n1')).toBeLessThan(gap(sim, 'n0', 'n4'))
  })

  it('never lets nodes sit on top of each other', () => {
    const sim = createSim()
    const ids = ring(20)
    syncSim(sim, ids, [])
    settle(sim, 400)
    for (const a of ids) for (const b of ids) if (a < b) expect(gap(sim, a, b)).toBeGreaterThan(8)
  })

  it('pulls a dragged node toward the pointer with a spring and moves its neighbour', () => {
    const sim = createSim()
    const ids = ring(3)
    syncSim(sim, ids, chain(ids))
    settle(sim, 500)
    const before = { x: sim.nodes.get('n1')!.x, y: sim.nodes.get('n1')!.y }
    const first = { x: sim.nodes.get('n0')!.x, y: sim.nodes.get('n0')!.y }
    setPull(sim, 'n0', first.x + 300, first.y)
    tickSim(sim)
    const step = sim.nodes.get('n0')!.x - first.x
    expect(step).toBeGreaterThan(0)
    expect(step).toBeLessThan(300)
    for (let count = 0; count < 60; count += 1) tickSim(sim)
    expect(Math.abs(sim.nodes.get('n0')!.x - (first.x + 300))).toBeLessThan(60)
    const after = sim.nodes.get('n1')!
    expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeGreaterThan(20)
  })

  it('keeps moving after release and then settles again', () => {
    const sim = createSim()
    const ids = ring(5)
    syncSim(sim, ids, chain(ids))
    settle(sim, 500)
    const node = sim.nodes.get('n2')!
    setPull(sim, 'n2', node.x + 200, node.y)
    for (let count = 0; count < 30; count += 1) tickSim(sim)
    setPull(sim, 'n2', null)
    const released = { x: node.x, y: node.y }
    tickSim(sim)
    expect(Math.hypot(node.x - released.x, node.y - released.y)).toBeGreaterThan(0)
    settle(sim, 800)
    expect(isAsleep(sim)).toBe(true)
  })

  it('keeps positions of staying nodes when the set changes and starts new ones near a neighbour', () => {
    const sim = createSim()
    const ids = ring(4)
    syncSim(sim, ids, chain(ids))
    settle(sim, 400)
    const kept = { x: sim.nodes.get('n1')!.x, y: sim.nodes.get('n1')!.y }
    syncSim(sim, [...ids, 'extra'], [...chain(ids), { source: 'n1', target: 'extra' }])
    expect(sim.nodes.get('n1')!.x).toBe(kept.x)
    expect(gap(sim, 'extra', 'n1')).toBeLessThan(80)
    syncSim(sim, ['n0', 'n1'], [{ source: 'n0', target: 'n1' }])
    expect(sim.nodes.size).toBe(2)
    expect(isAsleep(sim)).toBe(false)
  })

  it('wakes up on reheat and sizes nodes by their connections', () => {
    const sim = createSim()
    const ids = ring(3)
    syncSim(sim, ids, chain(ids))
    settle(sim, 800)
    expect(isAsleep(sim)).toBe(true)
    reheat(sim)
    expect(isAsleep(sim)).toBe(false)
    expect(nodeRadius(5)).toBeGreaterThan(nodeRadius(1))
    expect(nodeRadius(0)).toBeGreaterThan(4)
  })
})
