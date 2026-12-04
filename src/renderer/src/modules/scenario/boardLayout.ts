import { BOARD_LIMIT } from '@shared/manuscript'
import type { ManuscriptItem } from '@shared/types'

export interface Spot {
  x: number
  y: number
}

const SLOT = { x: 300, y: 340 }
const COLUMNS = 3

export const CARD = { width: 272, height: 320 }
export const NUDGE = 20

export const onBoard = (value: number): number =>
  Math.min(BOARD_LIMIT, Math.max(0, Math.round(value)))

export const isPlaced = (card: ManuscriptItem): boolean =>
  card.boardX !== null && card.boardY !== null

export function boardSpots(cards: ManuscriptItem[]): Map<string, Spot> {
  const spots = new Map<string, Spot>(
    cards.filter(isPlaced).map((card) => [card.id, { x: card.boardX!, y: card.boardY! }])
  )
  const free = (spot: Spot) =>
    [...spots.values()].every(
      (taken) => Math.abs(taken.x - spot.x) >= CARD.width || Math.abs(taken.y - spot.y) >= CARD.height
    )
  let slot = 0
  for (const card of cards) {
    if (spots.has(card.id)) continue
    let spot: Spot
    do {
      spot = { x: (slot % COLUMNS) * SLOT.x, y: Math.floor(slot / COLUMNS) * SLOT.y }
      slot += 1
    } while (!free(spot) && spot.y < BOARD_LIMIT)
    spots.set(card.id, { x: onBoard(spot.x), y: onBoard(spot.y) })
  }
  return spots
}
