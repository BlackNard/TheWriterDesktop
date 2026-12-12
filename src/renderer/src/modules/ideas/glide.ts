import type { Spot } from '@shared/boardLayout'

const EASE = 0.35
const NEAR = 0.5

export function glide(at: Spot, target: Spot, ease = EASE): Spot {
  const x = at.x + (target.x - at.x) * ease
  const y = at.y + (target.y - at.y) * ease
  return Math.abs(target.x - x) < NEAR && Math.abs(target.y - y) < NEAR ? target : { x, y }
}
