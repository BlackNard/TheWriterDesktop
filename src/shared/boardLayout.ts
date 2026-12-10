export const BOARD_CARD = { width: 264, height: 140, gap: 40, columns: 3, bleed: 10 } as const

export interface Spot {
  x: number
  y: number
}

export function autoSpots(heights: readonly number[]): Spot[] {
  const bottoms = Array.from({ length: BOARD_CARD.columns }, () => BOARD_CARD.gap as number)
  return heights.map((height, index) => {
    const column = index % BOARD_CARD.columns
    const spot = {
      x: BOARD_CARD.gap + column * (BOARD_CARD.width + BOARD_CARD.gap),
      y: bottoms[column]
    }
    bottoms[column] += height + BOARD_CARD.gap
    return spot
  })
}
