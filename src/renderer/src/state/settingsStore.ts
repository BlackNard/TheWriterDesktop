import type { AppSettings } from '@shared/types'
import { create } from 'zustand'
import { getApi } from '../api'
import { applyLanguage } from '../i18n'
import { applyTheme } from '../theme/theme'
import { trackSave } from './flush'

interface SettingsState {
  settings: AppSettings | null
  load(): Promise<void>
  update(patch: Partial<AppSettings>): Promise<void>
}

export const useSettingsStore = create<SettingsState>()((set) => {
  const adopt = (settings: AppSettings) => {
    set({ settings })
    applyLanguage(settings.language)
    applyTheme(settings.theme)
  }
  return {
    settings: null,
    async load() {
      adopt(await getApi().settings.get())
    },
    async update(patch) {
      adopt(await trackSave(getApi().settings.set(patch)))
    }
  }
})
