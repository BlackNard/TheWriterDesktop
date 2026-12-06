import type { SavedBody } from '@shared/types'
import { create } from 'zustand'
import { getApi } from '../api'

interface WritingState {
  session: number
  today: number | null
  goal: number
  load(): Promise<void>
  saved(saved: SavedBody): void
  reset(): void
}

let saves = 0

export const useWritingStore = create<WritingState>()((set) => ({
  session: 0,
  today: null,
  goal: 0,
  async load() {
    const before = saves
    try {
      const { wordsToday, dailyGoal } = await getApi().writing.today()
      set(saves === before ? { today: wordsToday, goal: dailyGoal } : { goal: dailyGoal })
    } catch {
      return
    }
  },
  saved({ gained, wordsToday }) {
    saves += 1
    set((state) => ({ session: state.session + gained, today: wordsToday }))
  },
  reset() {
    set({ session: 0, today: null, goal: 0 })
  }
}))
