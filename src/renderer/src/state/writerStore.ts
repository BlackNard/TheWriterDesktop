import type { Writer } from '@shared/types'
import { create } from 'zustand'
import { getApi } from '../api'
import { useLibraryStore } from './libraryStore'

interface WriterState {
  writer: Writer | null
  load(): Promise<void>
  update(patch: Partial<Writer>): Promise<void>
}

export const useWriterStore = create<WriterState>()((set) => {
  function adopt(writer: Writer): void {
    set({ writer })
    useLibraryStore.setState(({ overview }) => ({ overview: overview && { ...overview, writer } }))
  }

  return {
    writer: null,
    async load() {
      set({ writer: await getApi().library.writer() })
    },
    async update(patch) {
      adopt(await getApi().library.setWriter(patch))
    }
  }
})
