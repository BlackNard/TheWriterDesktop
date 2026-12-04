import type { Writer } from '@shared/types'
import { create } from 'zustand'
import { getApi } from '../api'
import { trackSave } from './flush'

interface WriterState {
  writer: Writer | null
  load(): Promise<void>
  update(patch: Partial<Omit<Writer, 'photo'>>): Promise<void>
  setPhoto(bytes: Uint8Array | null): Promise<void>
}

export const useWriterStore = create<WriterState>()((set) => ({
  writer: null,
  async load() {
    set({ writer: await getApi().library.writer() })
  },
  async update(patch) {
    set({ writer: await getApi().library.setWriter(patch) })
  },
  async setPhoto(bytes) {
    set({ writer: await trackSave(getApi().library.setPhoto(bytes)) })
  }
}))
