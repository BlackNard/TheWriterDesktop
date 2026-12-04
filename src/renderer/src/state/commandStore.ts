import { create } from 'zustand'

export type CommandWindow = 'palette' | 'help' | 'newProject'

interface CommandState {
  open: CommandWindow | null
  show(window: CommandWindow): void
  close(): void
}

export const useCommands = create<CommandState>()((set) => ({
  open: null,
  show: (open) => set({ open }),
  close: () => set({ open: null })
}))
