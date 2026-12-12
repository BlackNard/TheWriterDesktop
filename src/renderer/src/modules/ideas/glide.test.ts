import { describe, expect, it } from 'vitest'
import { glide } from './glide'

describe('a card gliding after the pointer', () => {
  it('covers part of the way each frame and then lands exactly', () => {
    let at = { x: 0, y: 0 }
    const target = { x: 100, y: 40 }
    at = glide(at, target)
    expect(at.x).toBeGreaterThan(20)
    expect(at.x).toBeLessThan(80)
    for (let frame = 0; frame < 30; frame += 1) at = glide(at, target)
    expect(at).toBe(target)
  })
})
