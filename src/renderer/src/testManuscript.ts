import { findFolded, snippet } from '@shared/find'
import { WriterError, type WriterApi } from '@shared/ipc'
import { branchIds, childrenOf, sequenceOf } from '@shared/outline'
import { countWords, plainText } from '@shared/text'
import type { DocNode, ManuscriptDocument, ManuscriptItem } from '@shared/types'
import { vi } from 'vitest'

type Api = WriterApi['manuscript']

export function fakeManuscript(
  day: { wordsToday: number } = { wordsToday: 0 },
  sprint: (projectId: string, gained: number) => number | null = () => null
) {
  let items: ManuscriptItem[] = []
  const bodies = new Map<string, DocNode>()
  let created = 0

  const require = (id: string): ManuscriptItem => {
    const found = items.find((item) => item.id === id)
    if (!found) throw new WriterError('not_found', `Unknown manuscript item: ${id}`)
    return found
  }
  const outlined = (projectId: string) =>
    items.filter((item) => item.projectId === projectId && item.typeKey !== 'freewrite')
  const ordered = (projectId: string, parentId: string | null = null): ManuscriptItem[] =>
    childrenOf(outlined(projectId), parentId).flatMap((item) => [{ ...item }, ...ordered(projectId, item.id)])
  const arrange = (parentId: string | null, ids: string[]) => {
    ids.forEach((id, position) => Object.assign(require(id), { parentId, position }))
  }
  const siblings = (projectId: string, parentId: string | null) =>
    childrenOf(outlined(projectId), parentId).map((item) => item.id)
  const card = {
    heading: '',
    characters: '',
    place: '',
    time: '',
    goal: '',
    conflict: '',
    outcome: '',
    readiness: 'idea',
    colour: 'none',
    boardX: null,
    boardY: null
  } as const
  const blank = (id: string, projectId: string): ManuscriptItem => ({
    ...card,
    id,
    projectId,
    typeKey: 'chapter',
    parentId: null,
    position: 0,
    title: '',
    status: 'draft',
    synopsis: '',
    purpose: '',
    emotionalGoal: '',
    direction: 'ltr',
    wordCount: 0,
    createdAt: '2026-11-29T10:00:00.000Z',
    updatedAt: '2026-11-29T10:00:00.000Z'
  })
  const free = (projectId: string) =>
    items.find((item) => item.projectId === projectId && item.typeKey === 'freewrite')

  const create = vi.fn<Api['create']>(async (projectId, input) => {
    created += 1
    const id = `item-${created}`
    items.push({
      ...card,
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
  })
  const write = (id: string, body: DocNode, typed: boolean) => {
    const item = require(id)
    bodies.set(id, structuredClone(body))
    const wordCount = countWords(plainText(body))
    const gained = typed ? Math.max(0, wordCount - item.wordCount) : 0
    item.wordCount = wordCount
    day.wordsToday += gained
    const sprintWords = typed ? sprint(item.projectId, gained) : null
    return {
      wordCount,
      updatedAt: '2026-11-29T11:00:00.000Z',
      gained,
      wordsToday: day.wordsToday,
      sprintWords
    }
  }
  const saveBody = vi.fn<Api['saveBody']>(async (id, body) => write(id, body, true))
  return {
    create,
    saveBody,
    place: (id: string, body: DocNode) => write(id, body, false),
    list: vi.fn<Api['list']>(async (projectId) => ordered(projectId)),
    get: vi.fn<Api['get']>(async (id): Promise<ManuscriptDocument> => ({
      ...require(id),
      body: bodies.get(id) ?? null
    })),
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
    freePage: vi.fn<Api['freePage']>(async (projectId) => {
      let page = free(projectId)
      if (!page) {
        page = { ...blank(`free-${projectId}`, projectId), typeKey: 'freewrite', title: 'freewrite' }
        items.push(page)
      }
      return { ...page, body: bodies.get(page.id) ?? null }
    }),
    groupScenes: vi.fn<Api['groupScenes']>(async (projectId, sceneIds, title) => {
      const sequence = sequenceOf(outlined(projectId))
      const chosen = sequence.filter((item) => sceneIds.includes(item.id)).map((item) => item.id)
      const top = siblings(projectId, null)
      const place = top.indexOf(chosen[0])
      const { id } = await create(projectId, { typeKey: 'scenegroup', parentId: null, title })
      const rest = top.filter((item) => !chosen.includes(item))
      rest.splice(place, 0, id)
      arrange(id, chosen)
      arrange(null, rest)
      return { id, items: ordered(projectId) }
    }),
    search: vi.fn<Api['search']>(async (projectId, query) =>
      ordered(projectId)
        .filter((item) => item.typeKey === 'chapter')
        .flatMap((item, index) => {
          const matches = plainText(bodies.get(item.id) ?? null)
            .split('\n')
            .flatMap((line) => findFolded(line, query).map((range) => snippet(line, range)))
            .map((found, occurrence) => ({ occurrence, ...found }))
          const inTitle = findFolded(item.title, query).length > 0
          if (!inTitle && matches.length === 0) return []
          return [
            {
              chapterId: item.id,
              number: index + 1,
              title: item.title,
              inTitle,
              matches,
              count: matches.length
            }
          ]
        })
    ),
    ungroup: vi.fn<Api['ungroup']>(async (id) => {
      const group = require(id)
      const top = siblings(group.projectId, null)
      top.splice(top.indexOf(id), 1, ...siblings(group.projectId, id))
      items = items.filter((item) => item.id !== id)
      arrange(null, top)
      return ordered(group.projectId)
    }),
    makeChapter: vi.fn<Api['makeChapter']>(async (projectId, title) => {
      const page = free(projectId)
      const body = page && bodies.get(page.id)
      if (!page || !body || !plainText(body).trim()) {
        throw new WriterError('validation', 'The free writing page is empty')
      }
      const { id } = await create(projectId, { typeKey: 'chapter', parentId: null, title })
      write(id, body, false)
      write(page.id, { type: 'doc', content: [{ type: 'paragraph' }] }, false)
      return { id, items: ordered(projectId) }
    })
  }
}
