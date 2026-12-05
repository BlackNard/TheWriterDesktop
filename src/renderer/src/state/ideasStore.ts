import type { Idea } from '@shared/types'
import { create } from 'zustand'
import { getApi } from '../api'
import { discardSaves, pendingValue, queueSave } from './autosave'
import { trackSave } from './flush'

interface IdeasState {
  ideas: Idea[] | null
  load(): Promise<void>
  keep(id: string, projectId: string | null, text: string): Promise<void>
  remove(id: string): Promise<void>
}

function replaced(ideas: Idea[], id: string, kept: Idea | null): Idea[] {
  if (!kept) return ideas.filter((idea) => idea.id !== id)
  if (!ideas.some((idea) => idea.id === id)) return [kept, ...ideas]
  return ideas.map((idea) => (idea.id === id ? kept : idea))
}

export const useIdeasStore = create<IdeasState>()((set, get) => ({
  ideas: null,
  async load() {
    set({ ideas: await getApi().ideas.list() })
  },
  async keep(id, projectId, text) {
    const kept = await getApi().ideas.keep(id, projectId, text)
    const { ideas } = get()
    if (ideas) set({ ideas: replaced(ideas, id, kept) })
  },
  async remove(id) {
    const key = `idea:${id}`
    const unsaved = pendingValue<{ projectId: string | null; text: string }>(key)
    discardSaves([id])
    try {
      await trackSave(get().keep(id, null, ''))
    } catch (error) {
      if (unsaved) {
        queueSave(key, unsaved, (latest) => get().keep(id, latest.projectId, latest.text))
      }
      throw error
    }
  }
}))
