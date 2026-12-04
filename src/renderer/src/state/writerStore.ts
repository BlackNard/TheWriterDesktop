import type { Writer } from '@shared/types'
import { create } from 'zustand'
import { getApi } from '../api'
import { trackSave } from './flush'
import { useLibraryStore } from './libraryStore'

interface WriterState {
  writer: Writer | null
  load(): Promise<void>
  update(patch: Partial<Omit<Writer, 'photo'>>): Promise<void>
  setPhoto(bytes: Uint8Array | null): Promise<void>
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
    },
    async setPhoto(bytes) {
      adopt(await trackSave(getApi().library.setPhoto(bytes)))
    }
  }
})
