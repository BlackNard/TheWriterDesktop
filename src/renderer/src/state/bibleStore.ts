import type { BibleEntry, NewBibleEntry } from '@shared/types'
import { create } from 'zustand'
import { getApi } from '../api'
import { discardSaves } from './autosave'
import { trackSave } from './flush'

interface BibleState {
  projectId: string | null
  entries: BibleEntry[] | null
  load(projectId: string): Promise<void>
  create(input: NewBibleEntry): Promise<string>
  rename(id: string, title: string): Promise<void>
  move(id: string, parentId: string | null): Promise<void>
  remove(id: string): Promise<void>
  tagged(id: string, tags: string[]): void
  reset(): void
}

let tail: Promise<unknown> = Promise.resolve()

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const result = tail.then(task)
  tail = result.catch(() => undefined)
  return result
}

export const useBibleStore = create<BibleState>()((set, get) => {
  function current(): string {
    const { projectId } = get()
    if (!projectId) throw new Error('No story bible is loaded')
    return projectId
  }

  async function change<T>(
    send: () => Promise<T>,
    apply: (result: T, entries: BibleEntry[]) => BibleEntry[]
  ): Promise<T> {
    const projectId = current()
    const result = await trackSave(enqueue(send))
    const { entries } = get()
    if (get().projectId === projectId && entries) set({ entries: apply(result, entries) })
    return result
  }

  return {
    projectId: null,
    entries: null,
    async load(projectId) {
      if (get().projectId !== projectId) set({ projectId, entries: null })
      await tail
      const entries = await getApi().bible.list(projectId)
      if (get().projectId === projectId) set({ entries })
    },
    async create(input) {
      const projectId = current()
      const created = await change(
        () => getApi().bible.create(projectId, input),
        (result) => result.entries
      )
      return created.id
    },
    async rename(id, title) {
      await change(
        () => getApi().bible.rename(id, title),
        (changed, entries) => entries.map((entry) => (entry.id === id ? changed : entry))
      )
    },
    async move(id, parentId) {
      await change(
        () => getApi().bible.move(id, parentId),
        (entries) => entries
      )
    },
    async remove(id) {
      await change(
        () => getApi().bible.delete(id),
        (entries) => entries
      )
      discardSaves([id])
    },
    tagged(id, tags) {
      const { entries } = get()
      if (entries) set({ entries: entries.map((entry) => (entry.id === id ? { ...entry, tags } : entry)) })
    },
    reset() {
      tail = Promise.resolve()
      set({ projectId: null, entries: null })
    }
  }
})
