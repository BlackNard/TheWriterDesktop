import { describe, expect, it } from 'vitest'
import { directionOf } from './textDirection'

describe('the direction of a block of writing', () => {
  it('follows the script most of its letters are in', () => {
    expect(directionOf('لعبة طفلة ترمز إلى البراءة.')).toBe('rtl')
    expect(directionOf('A child’s toy.')).toBe('ltr')
    expect(directionOf('1. Diana ترمز إلى المستقبل والبراءة')).toBe('rtl')
    expect(directionOf('The word بيت means home in this chapter')).toBe('ltr')
  })

  it('leaves blocks without letters to their surroundings', () => {
    expect(directionOf('')).toBeNull()
    expect(directionOf('12 / 07 — ***')).toBeNull()
  })
})
