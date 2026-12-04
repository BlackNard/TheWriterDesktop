import type { LibraryOverview, Novel, NovelPatch } from '@shared/types'
import { create } from 'zustand'
import { getApi } from '../api'
import { trackSave } from './flush'
import { useIdeasStore } from './ideasStore'
import { useProjectsStore } from './projectsStore'

interface LibraryState {
  overview: LibraryOverview | null
  load(): Promise<void>
  update(id: string, patch: NovelPatch): Promise<void>
  setCover(id: string, bytes: Uint8Array | null): Promise<void>
  remove(id: string): Promise<void>
}

export const useLibraryStore = create<LibraryState>()((set, get) => {
  function replace(novel: Novel): void {
    const { overview } = get()
    if (!overview) return
    const novels = overview.novels.map((entry) => (entry.id === novel.id ? novel : entry))
    set({ overview: { ...overview, novels } })
  }

  return {
    overview: null,
    async load() {
      set({ overview: await getApi().library.overview() })
    },
    async update(id, patch) {
      replace(await trackSave(getApi().library.update(id, patch)))
    },
    async setCover(id, bytes) {
      replace(await trackSave(getApi().library.setCover(id, bytes)))
    },
    async remove(id) {
      await useProjectsStore.getState().remove(id)
      useIdeasStore.setState(({ ideas }) => ({
        ideas: ideas && ideas.filter((idea) => idea.projectId !== id)
      }))
      const { overview } = get()
      if (!overview) return
      set({ overview: { ...overview, novels: overview.novels.filter((entry) => entry.id !== id) } })
    }
  }
})
