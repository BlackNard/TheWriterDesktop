import type { WriterApi } from '@shared/ipc'
import type { Idea } from '@shared/types'
import { vi } from 'vitest'

export function fakeIdeas() {
  const stored: Idea[] = []
  let minute = 0
  const put = (id: string, projectId: string | null, text: string): Idea | null => {
    const at = stored.findIndex((idea) => idea.id === id)
    if (!text.trim()) {
      if (at >= 0) stored.splice(at, 1)
      return null
    }
    const time = new Date(Date.UTC(2026, 10, 20, 10, minute++)).toISOString()
    const idea = { id, projectId, text, createdAt: stored[at]?.createdAt ?? time, updatedAt: time }
    if (at >= 0) stored[at] = idea
    else stored.unshift(idea)
    return idea
  }
  return {
    put,
    stored: () => stored.map(({ projectId, text }) => ({ projectId, text })),
    list: vi.fn<WriterApi['ideas']['list']>(async () => [...stored]),
    keep: vi.fn<WriterApi['ideas']['keep']>(async (id, projectId, text) => put(id, projectId, text))
  }
}
