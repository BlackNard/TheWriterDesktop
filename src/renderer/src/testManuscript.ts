import { WriterError, type WriterApi } from '@shared/ipc'
import { branchIds, childrenOf } from '@shared/outline'
import { countWords, plainText } from '@shared/text'
import type { DocNode, ManuscriptDocument, ManuscriptItem } from '@shared/types'
import { vi } from 'vitest'

type Api = WriterApi['manuscript']

export function fakeManuscript() {
  let items: ManuscriptItem[] = []
  const bodies = new Map<string, DocNode>()
  let created = 0

  const require = (id: string): ManuscriptItem => {
    const found = items.find((item) => item.id === id)
    if (!found) throw new WriterError('not_found', `Unknown manuscript item: ${id}`)
    return found
  }
  const ordered = (projectId: string, parentId: string | null = null): ManuscriptItem[] =>
    childrenOf(
      items.filter((item) => item.projectId === projectId),
      parentId
    ).flatMap((item) => [{ ...item }, ...ordered(projectId, item.id)])
  const arrange = (parentId: string | null, ids: string[]) => {
    ids.forEach((id, position) => Object.assign(require(id), { parentId, position }))
  }
  const siblings = (projectId: string, parentId: string | null) =>
    childrenOf(
      items.filter((item) => item.projectId === projectId),
      parentId
    ).map((item) => item.id)

  return {
    list: vi.fn<Api['list']>(async (projectId) => ordered(projectId)),
    get: vi.fn<Api['get']>(async (id): Promise<ManuscriptDocument> => ({
      ...require(id),
      body: bodies.get(id) ?? null
    })),
    create: vi.fn<Api['create']>(async (projectId, input) => {
      created += 1
      const id = `item-${created}`
      items.push({
        id,
        projectId,
        ...input,
        position: siblings(projectId, input.parentId).length,
        status: 'draft',
        synopsis: '',
        purpose: '',
        emotionalGoal: '',
        direction: 'ltr',
        wordCount: 0,
        createdAt: '2026-11-29T10:00:00.000Z',
        updatedAt: '2026-11-29T10:00:00.000Z'
      })
      return { id, items: ordered(projectId) }
    }),
    update: vi.fn<Api['update']>(async (id, patch) => ({ ...Object.assign(require(id), patch) })),
    move: vi.fn<Api['move']>(async (id, parentId, index) => {
      const item = require(id)
      const from = item.parentId
      const next = siblings(item.projectId, parentId).filter((other) => other !== id)
      next.splice(index, 0, id)
      arrange(parentId, next)
      if (from !== parentId) arrange(from, siblings(item.projectId, from))
      return ordered(item.projectId)
    }),
    delete: vi.fn<Api['delete']>(async (id) => {
      const item = require(id)
      const gone = branchIds(items, id)
      items = items.filter((other) => !gone.includes(other.id))
      arrange(item.parentId, siblings(item.projectId, item.parentId))
      return ordered(item.projectId)
    }),
    saveBody: vi.fn<Api['saveBody']>(async (id, body) => {
      const item = require(id)
      bodies.set(id, structuredClone(body))
      item.wordCount = countWords(plainText(body))
      return { wordCount: item.wordCount, updatedAt: '2026-11-29T11:00:00.000Z' }
    })
  }
}
