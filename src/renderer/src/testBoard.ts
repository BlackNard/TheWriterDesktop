import type { WriterApi } from '@shared/ipc'
import type { IdeaBoard, IdeaCard } from '@shared/ideaBoard'
import type { Idea } from '@shared/types'
import { vi } from 'vitest'

type Api = WriterApi['board']

export function fakeBoard(ideas: () => Promise<Idea[]>) {
  const cards = new Map<string, Partial<IdeaCard>>()
  let links: [string, string][] = []

  async function board(projectId: string): Promise<IdeaBoard> {
    const mine = (await ideas()).filter((idea) => idea.projectId === projectId).reverse()
    return {
      cards: mine.map((idea) => ({
        x: null,
        y: null,
        colour: 'none',
        group: '',
        became: null,
        ...cards.get(idea.id),
        id: idea.id,
        text: idea.text
      })),
      links: links.map(([first, second]) => [first, second])
    }
  }

  async function boardOf(ideaId: string) {
    const idea = (await ideas()).find((candidate) => candidate.id === ideaId)
    return board(idea?.projectId ?? '')
  }

  const change = (id: string, patch: Partial<IdeaCard>) =>
    cards.set(id, { ...cards.get(id), ...patch })

  return {
    get: vi.fn<Api['get']>(board),
    place: vi.fn<Api['place']>(async (id, patch) => {
      change(id, patch)
      return boardOf(id)
    }),
    link: vi.fn<Api['link']>(async (first, second, on) => {
      const pair = [first, second].sort() as [string, string]
      links = links.filter(([a, b]) => a !== pair[0] || b !== pair[1])
      if (on) links.push(pair)
      return boardOf(first)
    }),
    turn: vi.fn<Api['turn']>(async (id, kind, ownerId) => {
      change(id, { became: { id: ownerId ?? `made-${id}`, kind } })
      return boardOf(id)
    })
  }
}
