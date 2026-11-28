import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyTheme, resolveTheme } from './theme'

function fakeSystem(dark: boolean) {
  const listeners = new Set<() => void>()
  const query = {
    matches: dark,
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener)
  }
  vi.stubGlobal('matchMedia', () => query)
  return {
    change(next: boolean) {
      query.matches = next
      for (const listener of listeners) listener()
    }
  }
}

const theme = () => document.documentElement.getAttribute('data-theme')

afterEach(() => {
  applyTheme('light')
  vi.unstubAllGlobals()
})

describe('resolveTheme', () => {
  it('follows the system preference only for the system setting', () => {
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('system', false)).toBe('light')
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
  })
})

describe('applyTheme', () => {
  it('sets the theme on the document', () => {
    applyTheme('dark')
    expect(theme()).toBe('dark')
  })

  it('works without system preference support', () => {
    applyTheme('system')
    expect(theme()).toBe('light')
  })

  it('tracks system changes while the setting is system', () => {
    const system = fakeSystem(true)
    applyTheme('system')
    expect(theme()).toBe('dark')
    system.change(false)
    expect(theme()).toBe('light')
  })

  it('stops tracking the system after an explicit choice', () => {
    const system = fakeSystem(false)
    applyTheme('system')
    applyTheme('light')
    system.change(true)
    expect(theme()).toBe('light')
  })
})
