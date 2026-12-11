import { describe, expect, it } from 'vitest'
import { isPageSize, PAGE_SIZES, pageMetrics } from './pageSetup'

describe('page metrics', () => {
  it('computes A4', () => {
    const m = pageMetrics('a4')
    expect(m.widthPx).toBeCloseTo(793.7, 1)
    expect(m.heightPx).toBeCloseTo(1122.5, 1)
    expect(m.marginPx).toBeCloseTo(96, 5)
    expect(m.contentWidthPx).toBeCloseTo(601.7, 1)
    expect(m.contentHeightPx).toBeCloseTo(930.5, 1)
    expect([m.widthTwips, m.heightTwips, m.marginTwips]).toEqual([11906, 16838, 1440])
  })

  it('computes Letter', () => {
    const m = pageMetrics('letter')
    expect([m.widthPx, m.heightPx]).toEqual([816, 1056])
    expect([m.widthTwips, m.heightTwips]).toEqual([12240, 15840])
  })

  it('shares the page text numbers', () => {
    for (const size of PAGE_SIZES) {
      const m = pageMetrics(size)
      expect([m.fontPx, m.linePx, m.indentPx, m.gapPx]).toEqual([16, 24, 24, 32])
      expect(m.size).toBe(size)
    }
  })

  it('knows which values are page sizes', () => {
    expect(PAGE_SIZES).toEqual(['a4', 'letter'])
    expect(isPageSize('a4')).toBe(true)
    expect(isPageSize('a5')).toBe(false)
    expect(isPageSize(null)).toBe(false)
  })
})
