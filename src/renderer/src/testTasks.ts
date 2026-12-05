import { WriterError, type WriterApi } from '@shared/ipc'
import type { Task } from '@shared/types'
import { vi } from 'vitest'

type Api = WriterApi['tasks']

export function fakeTasks() {
  let kept: Task[] = []
  let created = 0

  const require = (id: string): Task => {
    const found = kept.find((task) => task.id === id)
    if (!found) throw new WriterError('not_found', `Unknown to-do: ${id}`)
    return found
  }

  return {
    list: vi.fn<Api['list']>(async (projectId) =>
      kept
        .filter((task) => task.projectId === projectId)
        .sort((first, second) => Number(first.done) - Number(second.done))
        .map((task) => ({ ...task }))
    ),
    add: vi.fn<Api['add']>(async (projectId, text) => {
      created += 1
      const time = new Date(Date.UTC(2026, 11, 5, 10, 0, created)).toISOString()
      const task: Task = {
        id: `task-${created}`,
        projectId,
        text: text.trim(),
        done: false,
        createdAt: time,
        updatedAt: time
      }
      kept.push(task)
      return { ...task }
    }),
    update: vi.fn<Api['update']>(async (id, patch) => ({ ...Object.assign(require(id), patch) })),
    remove: vi.fn<Api['remove']>(async (id) => {
      require(id)
      kept = kept.filter((task) => task.id !== id)
    })
  }
}
