export interface SimNode {
  id: string
  x: number
  y: number
  vx: number
  vy: number
  degree: number
  pullX: number | null
  pullY: number | null
}

export interface SimLink {
  source: string
  target: string
}

export interface Sim {
  nodes: Map<string, SimNode>
  links: SimLink[]
  alpha: number
}

const LINK_DISTANCE = 90
const LINK_STRENGTH = 0.07
const REPULSION = 2600
const REPULSION_RANGE = 260
const GRAVITY = 0.012
const DAMPING = 0.84
const COOLING = 0.988
const SLEEP_ALPHA = 0.004
const PULL_STRENGTH = 0.16
const MAX_SPEED = 40

export function nodeRadius(degree: number): number {
  return 7 + 3 * Math.sqrt(Math.max(0, degree))
}

export function createSim(): Sim {
  return { nodes: new Map(), links: [], alpha: 1 }
}

export function isAsleep(sim: Sim): boolean {
  if (sim.alpha > SLEEP_ALPHA) return false
  for (const node of sim.nodes.values()) if (node.pullX !== null) return false
  return true
}

export function reheat(sim: Sim, alpha = 0.7): void {
  sim.alpha = Math.max(sim.alpha, alpha)
}

export function syncSim(sim: Sim, ids: readonly string[], links: readonly SimLink[]): void {
  const wanted = new Set(ids)
  for (const id of [...sim.nodes.keys()]) if (!wanted.has(id)) sim.nodes.delete(id)
  const known = new Set(ids)
  sim.links = links.filter(
    (link) => known.has(link.source) && known.has(link.target) && link.source !== link.target
  )
  for (const node of sim.nodes.values()) node.degree = 0
  const neighbours = new Map<string, string[]>()
  for (const link of sim.links) {
    neighbours.set(link.source, [...(neighbours.get(link.source) ?? []), link.target])
    neighbours.set(link.target, [...(neighbours.get(link.target) ?? []), link.source])
  }
  let added = 0
  ids.forEach((id, at) => {
    if (sim.nodes.has(id)) return
    const near = (neighbours.get(id) ?? []).map((other) => sim.nodes.get(other)).find(Boolean)
    const angle = (2 * Math.PI * (at + 1)) / (ids.length + 1)
    const baseX = near ? near.x : Math.cos(angle) * 140
    const baseY = near ? near.y : Math.sin(angle) * 140
    const jitter = near ? 30 : 0
    sim.nodes.set(id, {
      id,
      x: baseX + Math.cos(angle * 3) * jitter,
      y: baseY + Math.sin(angle * 3) * jitter,
      vx: 0,
      vy: 0,
      degree: 0,
      pullX: null,
      pullY: null
    })
    added += 1
  })
  for (const link of sim.links) {
    sim.nodes.get(link.source)!.degree += 1
    sim.nodes.get(link.target)!.degree += 1
  }
  reheat(sim, added > 0 || ids.length !== sim.nodes.size ? 0.8 : 0.5)
}

export function setPull(sim: Sim, id: string, x: number | null, y: number | null = null): void {
  const node = sim.nodes.get(id)
  if (!node) return
  node.pullX = x
  node.pullY = x === null ? null : y
  if (x !== null) reheat(sim, 0.35)
}

export function tickSim(sim: Sim): void {
  const nodes = [...sim.nodes.values()]
  const count = nodes.length
  if (count === 0) return
  sim.alpha *= COOLING
  const heat = sim.alpha

  for (let first = 0; first < count; first += 1) {
    const a = nodes[first]
    for (let second = first + 1; second < count; second += 1) {
      const b = nodes[second]
      let dx = b.x - a.x
      let dy = b.y - a.y
      let distance = Math.hypot(dx, dy)
      if (distance > REPULSION_RANGE) continue
      if (distance < 0.01) {
        dx = (first - second) * 0.1 + 0.1
        dy = (second - first) * 0.1 - 0.1
        distance = Math.hypot(dx, dy)
      }
      const push = (REPULSION / (distance * distance)) * Math.max(heat, 0.25)
      const fx = (dx / distance) * push
      const fy = (dy / distance) * push
      a.vx -= fx
      a.vy -= fy
      b.vx += fx
      b.vy += fy
    }
  }

  for (const link of sim.links) {
    const a = sim.nodes.get(link.source)!
    const b = sim.nodes.get(link.target)!
    const dx = b.x - a.x
    const dy = b.y - a.y
    const distance = Math.max(Math.hypot(dx, dy), 0.01)
    const pull = (distance - LINK_DISTANCE) * LINK_STRENGTH * Math.max(heat, 0.25)
    const fx = (dx / distance) * pull
    const fy = (dy / distance) * pull
    a.vx += fx
    a.vy += fy
    b.vx -= fx
    b.vy -= fy
  }

  for (const node of nodes) {
    node.vx -= node.x * GRAVITY * Math.max(heat, 0.25)
    node.vy -= node.y * GRAVITY * Math.max(heat, 0.25)
    if (node.pullX !== null && node.pullY !== null) {
      node.vx += (node.pullX - node.x) * PULL_STRENGTH
      node.vy += (node.pullY - node.y) * PULL_STRENGTH
    }
    node.vx *= DAMPING
    node.vy *= DAMPING
    const speed = Math.hypot(node.vx, node.vy)
    if (speed > MAX_SPEED) {
      node.vx = (node.vx / speed) * MAX_SPEED
      node.vy = (node.vy / speed) * MAX_SPEED
    }
    node.x += node.vx
    node.y += node.vy
  }

  if (sim.alpha < 0.5 && !nodes.some((node) => node.pullX !== null) && energy(sim) < 0.004 * count) {
    sim.alpha = 0
  }
}

export function settle(sim: Sim, ticks: number): void {
  for (let step = 0; step < ticks; step += 1) tickSim(sim)
}

export function energy(sim: Sim): number {
  let total = 0
  for (const node of sim.nodes.values()) total += node.vx * node.vx + node.vy * node.vy
  return total
}
