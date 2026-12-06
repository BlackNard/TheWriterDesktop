export interface GraphEdge {
  source: string
  target: string
}

export interface Placed {
  id: string
  x: number
  y: number
}

export const GRAPH_SIZE = { width: 800, height: 520, margin: 48 } as const

const ROUNDS = 220

export function layoutGraph(
  ids: readonly string[],
  edges: readonly GraphEdge[],
  size: { width: number; height: number; margin: number } = GRAPH_SIZE
): Placed[] {
  const count = ids.length
  if (count === 0) return []
  const centreX = size.width / 2
  const centreY = size.height / 2
  if (count === 1) return [{ id: ids[0], x: centreX, y: centreY }]

  const index = new Map(ids.map((id, at) => [id, at]))
  const pairs = edges
    .map((edge) => [index.get(edge.source), index.get(edge.target)] as const)
    .filter((pair): pair is readonly [number, number] => pair[0] !== undefined && pair[1] !== undefined && pair[0] !== pair[1])

  const radius = Math.min(size.width, size.height) / 2 - size.margin
  const xs = ids.map((_, at) => centreX + radius * Math.cos((2 * Math.PI * at) / count))
  const ys = ids.map((_, at) => centreY + radius * Math.sin((2 * Math.PI * at) / count))
  const ideal = Math.max(60, Math.sqrt((size.width * size.height) / count) * 0.8)

  for (let round = 0; round < ROUNDS; round += 1) {
    const cooling = 1 - round / ROUNDS
    const fx = new Array<number>(count).fill(0)
    const fy = new Array<number>(count).fill(0)
    for (let first = 0; first < count; first += 1) {
      for (let second = first + 1; second < count; second += 1) {
        let dx = xs[first] - xs[second]
        let dy = ys[first] - ys[second]
        let distance = Math.hypot(dx, dy)
        if (distance < 0.01) {
          dx = Math.cos(first + second)
          dy = Math.sin(first + second)
          distance = 1
        }
        const push = (ideal * ideal) / distance
        fx[first] += (dx / distance) * push
        fy[first] += (dy / distance) * push
        fx[second] -= (dx / distance) * push
        fy[second] -= (dy / distance) * push
      }
    }
    for (const [from, to] of pairs) {
      const dx = xs[from] - xs[to]
      const dy = ys[from] - ys[to]
      const distance = Math.max(Math.hypot(dx, dy), 0.01)
      const pull = (distance * distance) / ideal
      fx[from] -= (dx / distance) * pull
      fy[from] -= (dy / distance) * pull
      fx[to] += (dx / distance) * pull
      fy[to] += (dy / distance) * pull
    }
    for (let at = 0; at < count; at += 1) {
      fx[at] += (centreX - xs[at]) * 0.4
      fy[at] += (centreY - ys[at]) * 0.4
      const force = Math.hypot(fx[at], fy[at])
      const step = Math.min(force, 40 * cooling + 1)
      if (force > 0) {
        xs[at] += (fx[at] / force) * step
        ys[at] += (fy[at] / force) * step
      }
      xs[at] = Math.min(size.width - size.margin, Math.max(size.margin, xs[at]))
      ys[at] = Math.min(size.height - size.margin, Math.max(size.margin, ys[at]))
    }
  }

  return ids.map((id, at) => ({ id, x: Math.round(xs[at] * 10) / 10, y: Math.round(ys[at] * 10) / 10 }))
}
