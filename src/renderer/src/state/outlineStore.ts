import { create } from 'zustand'

export type OutlinePanel = 'search' | 'tasks'

interface OutlineState {
  panels: Record<string, OutlinePanel | null>
  queries: Record<string, string>
  showPanel(projectId: string, panel: OutlinePanel | null): void
  setQuery(projectId: string, query: string): void
  reset(): void
}

export const useOutlineStore = create<OutlineState>()((set) => ({
  panels: {},
  queries: {},
  showPanel: (projectId, panel) =>
    set((state) => ({ panels: { ...state.panels, [projectId]: panel } })),
  setQuery: (projectId, query) =>
    set((state) => ({ queries: { ...state.queries, [projectId]: query } })),
  reset: () => set({ panels: {}, queries: {} })
}))
