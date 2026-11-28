import { isAbsolute, join, resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { getUserDataFolder, getUserDataOverride, isHeadless } from './launchOptions'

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

describe('getUserDataFolder', () => {
  const roaming = resolve('Roaming')
  const installed = () => join(roaming, 'TheWriter')

  it.each([{}, { THEWRITER_USER_DATA: '' }])(
    'gives an unpackaged run its own sibling folder for %j',
    (env) => {
      expect(getUserDataFolder(env, false, installed)).toBe(join(roaming, 'TheWriter-dev'))
    }
  )

  it('names the sibling the same whatever the default folder is called', () => {
    expect(getUserDataFolder({}, false, () => join(roaming, 'Electron'))).toBe(
      join(roaming, 'TheWriter-dev')
    )
  })

  it('leaves a packaged run on its default folder without asking for it', () => {
    const asked = vi.fn(installed)
    expect(getUserDataFolder({}, true, asked)).toBeNull()
    expect(asked).not.toHaveBeenCalled()
  })

  it.each([true, false])('lets the override win when packaged is %s', (packaged) => {
    const folder = resolve('chosen')
    const asked = vi.fn(installed)
    expect(getUserDataFolder({ THEWRITER_USER_DATA: folder }, packaged, asked)).toBe(folder)
    expect(asked).not.toHaveBeenCalled()
  })
})
