import { WriterError, type WriterApi } from '@shared/ipc'
import { canContainEntry } from '@shared/bible'
import type { BibleEntry, BibleType } from '@shared/types'
import { vi } from 'vitest'

type Api = WriterApi['bible']

export function fakeBible() {
  let entries: BibleEntry[] = []
  let created = 0

  const require = (id: string): BibleEntry => {
    const found = entries.find((entry) => entry.id === id)
    if (!found) throw new WriterError('not_found', `Unknown profile: ${id}`)
    return found
  }
  const forProject = (projectId: string) =>
    entries.filter((entry) => entry.projectId === projectId).map((entry) => ({ ...entry }))
  const siblings = (projectId: string, parentId: string | null) =>
    entries.filter((entry) => entry.projectId === projectId && entry.parentId === parentId)

  const create = vi.fn<Api['create']>(async (projectId, input) => {
    const title = input.title.trim()
    if (title === '') throw new WriterError('validation', 'Title must be 1 to 200 characters')
    const parent = input.parentId === null ? null : require(input.parentId)
    if (!canContainEntry((parent?.typeKey as BibleType | undefined) ?? null, input.typeKey)) {
      throw new WriterError('validation', 'This profile cannot go inside that one')
    }
    created += 1
    const id = `bible-${created}`
    entries.push({
      id,
      projectId,
      typeKey: input.typeKey,
      parentId: input.parentId,
      position: siblings(projectId, input.parentId).length,
      title,
      tags: [],
      updatedAt: '2026-12-06T10:00:00.000Z'
    })
    return { id, entries: forProject(projectId) }
  })

  const rename = vi.fn<Api['rename']>(async (id, title) => {
    const name = title.trim()
    if (name === '') throw new WriterError('validation', 'Title must be 1 to 200 characters')
    const entry = require(id)
    entry.title = name
    return { ...entry }
  })

  const move = vi.fn<Api['move']>(async (id, parentId) => {
    const entry = require(id)
    entry.parentId = parentId
    return forProject(entry.projectId)
  })

  const remove = vi.fn<Api['delete']>(async (id) => {
    const entry = require(id)
    for (const region of entries.filter((other) => other.parentId === id)) region.parentId = null
    entries = entries.filter((other) => other.id !== id)
    return forProject(entry.projectId)
  })

  const search = vi.fn<Api['search']>(async (projectId, query) => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    return forProject(projectId)
      .filter((entry) =>
        words.every((word) =>
          [entry.title, ...entry.tags].some((text) =>
            text.toLowerCase().split(/\s+/).some((part) => part.startsWith(word))
          )
        )
      )
      .map((entry) => entry.id)
  })

  return {
    list: vi.fn<Api['list']>(async (projectId) => forProject(projectId)),
    create,
    rename,
    move,
    delete: remove,
    search,
    state: {
      entries: () => entries,
      seed(entry: Partial<BibleEntry> & Pick<BibleEntry, 'id' | 'projectId' | 'title'>) {
        entries.push({
          typeKey: 'character',
          parentId: null,
          position: siblings(entry.projectId, entry.parentId ?? null).length,
          tags: [],
          updatedAt: '2026-12-06T10:00:00.000Z',
          ...entry
        })
      }
    }
  }
}
