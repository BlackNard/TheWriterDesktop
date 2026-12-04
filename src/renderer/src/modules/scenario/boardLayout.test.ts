import { BOARD_LIMIT } from '@shared/manuscript'
import type { ManuscriptItem } from '@shared/types'
import { describe, expect, it } from 'vitest'
import { boardSpots, CARD } from './boardLayout'

const cards = (count: number) =>
  Array.from(
    { length: count },
    (_, index) => ({ id: `e${index}`, boardX: null, boardY: null }) as ManuscriptItem
  )

describe('placing cards on the board', () => {
  it('leaves room for a whole card between rows and columns', () => {
    const spots = [...boardSpots(cards(7)).values()]
    for (const [index, spot] of spots.entries()) {
      for (const other of spots.slice(index + 1)) {
        expect(
          Math.abs(spot.x - other.x) >= CARD.width || Math.abs(spot.y - other.y) >= CARD.height
        ).toBe(true)
      }
    }
    expect(CARD.height).toBeGreaterThanOrEqual(320)
  })

  it('never places a card outside the board, however many there are', () => {
    for (const spot of boardSpots(cards(400)).values()) {
      expect(spot.x).toBeLessThanOrEqual(BOARD_LIMIT)
      expect(spot.y).toBeLessThanOrEqual(BOARD_LIMIT)
    }
  })
})
