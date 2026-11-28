import { isAbsolute, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { getUserDataOverride, isHeadless } from './launchOptions'

describe('isHeadless', () => {
  it('is on only when the variable is exactly 1', () => {
    expect(isHeadless({ THEWRITER_HEADLESS: '1' })).toBe(true)
  })

  it.each([undefined, '', '0', 'true', 'yes', ' 1', '1 ', '01'])('is off for %j', (value) => {
    expect(isHeadless({ THEWRITER_HEADLESS: value })).toBe(false)
  })

  it('is off when the variable is missing', () => {
    expect(isHeadless({})).toBe(false)
  })
})

describe('getUserDataOverride', () => {
  it('returns nothing when the variable is missing or empty', () => {
    expect(getUserDataOverride({})).toBeNull()
    expect(getUserDataOverride({ THEWRITER_USER_DATA: '' })).toBeNull()
  })

  it('keeps an absolute folder with spaces and Arabic characters', () => {
    const folder = resolve('temp data', 'مجلد')
    expect(getUserDataOverride({ THEWRITER_USER_DATA: folder })).toBe(folder)
  })

  it('makes a relative folder absolute', () => {
    const result = getUserDataOverride({ THEWRITER_USER_DATA: 'relative-data' })
    expect(result).toBe(resolve('relative-data'))
    expect(isAbsolute(result ?? '')).toBe(true)
  })
})
