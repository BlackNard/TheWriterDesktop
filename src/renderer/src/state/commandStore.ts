import type { Idea } from '@shared/types'
import { create } from 'zustand'

export type CommandWindow = 'palette' | 'help' | 'newProject' | 'capture'

interface CommandState {
  open: CommandWindow | null
  idea: Idea | null
  show(window: CommandWindow): void
  capture(idea?: Idea): void
  close(): void
}

export const useCommands = create<CommandState>()((set) => ({
  open: null,
  idea: null,
  show: (open) => set({ open, idea: null }),
  capture: (idea) => set({ open: 'capture', idea: idea ?? null }),
  close: () => set({ open: null, idea: null })
}))
