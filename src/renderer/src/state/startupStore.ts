import { create } from 'zustand'
import { getApi } from '../api'

interface StartupState {
  count: number | null
  load(): Promise<void>
  dismiss(): void
}

export const useStartupStore = create<StartupState>()((set, get) => ({
  count: null,
  async load() {
    if (get().count !== null) return
    const warnings = await getApi().startup.warnings()
    if (get().count === null) set({ count: warnings.length })
  },
  dismiss() {
    set({ count: 0 })
  }
}))
