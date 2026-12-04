import type { Language } from '@shared/types'
import { useSettingsStore } from './settingsStore'

export const OTHER_LANGUAGE: Record<Language, { value: Language; name: string; short: string }> = {
  en: { value: 'ar', name: 'العربية', short: 'ع' },
  ar: { value: 'en', name: 'English', short: 'EN' }
}

export function switchTheme(): Promise<void> {
  const showing = document.documentElement.getAttribute('data-theme')
  return useSettingsStore.getState().update({ theme: showing === 'dark' ? 'light' : 'dark' })
}

export function switchLanguage(): Promise<void> {
  const { settings, update } = useSettingsStore.getState()
  return update({ language: OTHER_LANGUAGE[settings?.language ?? 'en'].value })
}
