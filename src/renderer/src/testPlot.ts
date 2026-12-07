import type { WriterApi } from '@shared/ipc'
import type { PlotBoard, PlotMark } from '@shared/plot'
import { vi } from 'vitest'

type Api = WriterApi['plot']

export function fakePlot() {
  const boards = new Map<string, PlotBoard>()
  let created = 0

  const board = (projectId: string): PlotBoard => {
    const found = boards.get(projectId) ?? { beats: [], threads: [], story: [] }
    boards.set(projectId, found)
    return found
  }
  const copy = (value: PlotBoard) => structuredClone(value)

  function owner(id: string): { found: PlotBoard; list: PlotMark[]; mark: PlotMark } {
    for (const found of boards.values()) {
      for (const list of [found.beats, found.threads]) {
        const mark = list.find((candidate) => candidate.id === id)
        if (mark) return { found, list, mark }
      }
    }
    throw new Error(`Unknown mark: ${id}`)
  }

  return {
    get: vi.fn<Api['get']>(async (projectId) => copy(board(projectId))),
    add: vi.fn<Api['add']>(async (projectId, kind, titles) => {
      const found = board(projectId)
      for (const title of titles) {
        created += 1
        found[kind === 'beat' ? 'beats' : 'threads'].push({
          id: `mark-${created}`,
          title,
          note: '',
          colour: 'none',
          itemIds: []
        })
      }
      return copy(found)
    }),
    update: vi.fn<Api['update']>(async (id, patch) => {
      const { found, mark } = owner(id)
      Object.assign(mark, patch)
      return copy(found)
    }),
    move: vi.fn<Api['move']>(async (id, step) => {
      const { found, list, mark } = owner(id)
      const from = list.indexOf(mark)
      if (list[from + step]) {
        list.splice(from, 1)
        list.splice(from + step, 0, mark)
      }
      return copy(found)
    }),
    remove: vi.fn<Api['remove']>(async (id) => {
      const { found, list, mark } = owner(id)
      list.splice(list.indexOf(mark), 1)
      return copy(found)
    }),
    assign: vi.fn<Api['assign']>(async (id, itemId, on) => {
      const { found, mark } = owner(id)
      mark.itemIds = mark.itemIds.filter((other) => other !== itemId)
      if (on) mark.itemIds.push(itemId)
      return copy(found)
    }),
    arrange: vi.fn<Api['arrange']>(async (projectId, itemIds) => {
      const found = board(projectId)
      found.story = itemIds.map((itemId) => ({
        itemId,
        moment: found.story.find((place) => place.itemId === itemId)?.moment ?? ''
      }))
      return copy(found)
    }),
    moment: vi.fn<Api['moment']>(async (itemId, text) => {
      for (const found of boards.values()) {
        const place = found.story.find((candidate) => candidate.itemId === itemId)
        if (place) {
          place.moment = text
          return copy(found)
        }
      }
      throw new Error(`Not placed: ${itemId}`)
    })
  }
}
