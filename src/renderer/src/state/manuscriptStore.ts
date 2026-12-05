import type { Place } from '@shared/outline'
import { branchIds } from '@shared/outline'
import type { ManuscriptItem, ManuscriptPatch, NewManuscriptItem, SavedBody } from '@shared/types'
import { create } from 'zustand'
import { getApi } from '../api'
import { errorKey } from '../errors'
import { discardSaves } from './autosave'
import { trackSave } from './flush'

interface ManuscriptState {
  projectId: string | null
  items: ManuscriptItem[] | null
  failure: string | null
  load(projectId: string): Promise<void>
  create(input: NewManuscriptItem): Promise<string>
  makeChapter(title: string): Promise<string>
  groupScenes(sceneIds: string[], title: string): Promise<string>
  ungroup(id: string): Promise<void>
  update(id: string, patch: ManuscriptPatch): Promise<void>
  move(id: string, place: Place): Promise<void>
  remove(id: string): Promise<void>
  bodySaved(id: string, saved: SavedBody): void
  reset(): void
}

let tail: Promise<unknown> = Promise.resolve()

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const result = tail.then(task)
  tail = result.catch(() => undefined)
  return result
}

export const useManuscriptStore = create<ManuscriptState>()((set, get) => {
  function current(): string {
    const { projectId } = get()
    if (!projectId) throw new Error('No manuscript is loaded')
    return projectId
  }

  async function change<T>(
    send: () => Promise<T>,
    apply: (result: T, items: ManuscriptItem[]) => ManuscriptItem[]
  ): Promise<T> {
    const projectId = current()
    set({ failure: null })
    try {
      const result = await trackSave(enqueue(send))
      const { items } = get()
      if (get().projectId === projectId && items) set({ items: apply(result, items) })
      return result
    } catch (error) {
      const key = errorKey(error)
      if (get().projectId === projectId && key !== 'error.not_found') set({ failure: key })
      throw error
    }
  }

  return {
    projectId: null,
    items: null,
    failure: null,
    async load(projectId) {
      if (get().projectId !== projectId) set({ projectId, items: null, failure: null })
      await tail
      const items = await getApi().manuscript.list(projectId)
      if (get().projectId === projectId) set({ items })
    },
    async create(input) {
      const projectId = current()
      const created = await change(
        () => getApi().manuscript.create(projectId, input),
        (result) => result.items
      )
      return created.id
    },
    async makeChapter(title) {
      const projectId = current()
      const made = await change(
        () => getApi().manuscript.makeChapter(projectId, title),
        (result) => result.items
      )
      return made.id
    },
    async groupScenes(sceneIds, title) {
      const projectId = current()
      const made = await change(
        () => getApi().manuscript.groupScenes(projectId, sceneIds, title),
        (result) => result.items
      )
      return made.id
    },
    async ungroup(id) {
      await change(
        () => getApi().manuscript.ungroup(id),
        (items) => items
      )
      discardSaves([id])
    },
    async update(id, patch) {
      await change(
        () => getApi().manuscript.update(id, patch),
        (changed, items) => items.map((item) => (item.id === id ? changed : item))
      )
    },
    async move(id, place) {
      await change(
        () => getApi().manuscript.move(id, place.parentId, place.index),
        (items) => items
      )
    },
    async remove(id) {
      const gone = branchIds(get().items ?? [], id)
      await change(
        () => getApi().manuscript.delete(id),
        (items) => items
      )
      discardSaves(gone)
    },
    bodySaved(id, { wordCount, updatedAt }) {
      const items = get().items?.map((item) =>
        item.id === id ? { ...item, wordCount, updatedAt } : item
      )
      if (items) set({ items })
    },
    reset() {
      tail = Promise.resolve()
      set({ projectId: null, items: null, failure: null })
    }
  }
})
