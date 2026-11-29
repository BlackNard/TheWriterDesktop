import { create } from 'zustand'

interface WritingModes {
  typewriter: boolean
  focus: boolean
  toggleTypewriter(): void
  setFocus(focus: boolean): void
  reset(): void
}

export const useWritingModes = create<WritingModes>()((set) => ({
  typewriter: false,
  focus: false,
  toggleTypewriter: () => set((state) => ({ typewriter: !state.typewriter })),
  setFocus: (focus) => set({ focus }),
  reset: () => set({ typewriter: false, focus: false })
}))
