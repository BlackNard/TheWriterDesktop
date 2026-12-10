import { describe, expect, it } from 'vitest'
import { autoSpots, BOARD_CARD } from './boardLayout'

const { width, gap } = BOARD_CARD

describe('default board layout', () => {
  it('fills three columns from the top left', () => {
    expect(autoSpots([100, 100, 100])).toEqual([
      { x: gap, y: gap },
      { x: gap * 2 + width, y: gap },
      { x: gap * 3 + width * 2, y: gap }
    ])
  })

  it('puts the next card below the one above it, however tall that is', () => {
    const spots = autoSpots([320, 90, 90, 90, 90])
    expect(spots[3]).toEqual({ x: gap, y: gap + 320 + gap })
    expect(spots[4]).toEqual({ x: gap * 2 + width, y: gap + 90 + gap })
  })
})
