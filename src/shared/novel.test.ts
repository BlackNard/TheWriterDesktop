import { describe, expect, it } from 'vitest'
import { dailyPace, isDay, localDay, streaks } from './novel'

describe('days', () => {
  it('names a day by the local calendar', () => {
    expect(localDay(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
  })

  it('accepts only real days', () => {
    expect(isDay('2028-02-29')).toBe(true)
    for (const value of ['2026-02-29', '2026-13-01', '2026-1-5', 'soon', '']) {
      expect(isDay(value)).toBe(false)
    }
  })
})

describe('writing streaks', () => {
  const days = ['2026-02-26', '2026-02-27', '2026-02-28', '2026-03-01', '2026-03-05', '2026-03-06']

  it('counts consecutive days up to today', () => {
    expect(streaks(days, '2026-03-06')).toEqual({ streak: 2, best: 4 })
  })

  it('keeps the streak until a whole day passes without writing', () => {
    expect(streaks(days, '2026-03-07')).toEqual({ streak: 2, best: 4 })
    expect(streaks(days, '2026-03-08')).toEqual({ streak: 0, best: 4 })
  })

  it('takes days in any order, once each', () => {
    expect(streaks(['2026-03-06', '2026-03-05', '2026-03-06'], '2026-03-06')).toEqual({
      streak: 2,
      best: 2
    })
    expect(streaks([], '2026-03-06')).toEqual({ streak: 0, best: 0 })
  })
})

describe('the pace to a deadline', () => {
  it('spreads the remaining words over the days left, counting today', () => {
    expect(dailyPace(1000, 400, '2026-03-12', '2026-03-10')).toBe(200)
    expect(dailyPace(1000, 400, '2026-03-10', '2026-03-10')).toBe(600)
    expect(dailyPace(1000, 999, '2026-03-12', '2026-03-10')).toBe(1)
  })

  it('has none without a target, a deadline, words left or days left', () => {
    expect(dailyPace(0, 0, '2026-03-12', '2026-03-10')).toBeNull()
    expect(dailyPace(1000, 0, '', '2026-03-10')).toBeNull()
    expect(dailyPace(1000, 1000, '2026-03-12', '2026-03-10')).toBeNull()
    expect(dailyPace(1000, 0, '2026-03-09', '2026-03-10')).toBeNull()
  })
})
