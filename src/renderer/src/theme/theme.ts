import type { ThemeSetting } from '@shared/types'

const PREFERS_DARK = '(prefers-color-scheme: dark)'

let stopWatching: (() => void) | null = null

export function resolveTheme(setting: ThemeSetting, prefersDark: boolean): 'light' | 'dark' {
  if (setting !== 'system') return setting
  return prefersDark ? 'dark' : 'light'
}

export function applyTheme(setting: ThemeSetting): void {
  stopWatching?.()
  stopWatching = null
  const query = window.matchMedia?.(PREFERS_DARK)
  const paint = () => {
    const theme = resolveTheme(setting, query?.matches ?? false)
    document.documentElement.setAttribute('data-theme', theme)
  }
  paint()
  if (setting !== 'system' || !query) return
  query.addEventListener('change', paint)
  stopWatching = () => query.removeEventListener('change', paint)
}
