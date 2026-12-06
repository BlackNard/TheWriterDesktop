import { WriterError } from '@shared/ipc'
import type { Task, TaskPatch } from '@shared/types'
import { create } from 'zustand'
import { getApi } from '../api'
import { discardSaves } from './autosave'
import { registerFlush, trackSave } from './flush'

interface TasksState {
  projectId: string | null
  tasks: Task[] | null
  drafts: Record<string, string>
  load(projectId: string): Promise<void>
  setDraft(projectId: string, text: string): void
  addDraft(projectId: string): Promise<void>
  update(id: string, patch: TaskPatch): Promise<void>
  remove(id: string): Promise<void>
  reset(): void
}

const adding = new Map<string, Promise<void>>()
const waiting = new Map<string, () => void>()
let tail: Promise<unknown> = Promise.resolve()

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const result = tail.then(task)
  tail = result.catch(() => undefined)
  return result
}

function ordered(tasks: Task[]): Task[] {
  return [...tasks].sort(
    (first, second) =>
      Number(first.done) - Number(second.done) || first.createdAt.localeCompare(second.createdAt)
  )
}

export const useTasksStore = create<TasksState>()((set, get) => {
  function show(task: Task): void {
    const { projectId, tasks } = get()
    if (!tasks || task.projectId !== projectId) return
    const others = tasks.filter((other) => other.id !== task.id)
    set({ tasks: ordered([...others, task]) })
  }

  const draftOf = (projectId: string) => get().drafts[projectId] ?? ''

  async function addAll(projectId: string): Promise<void> {
    while (draftOf(projectId).trim()) await get().addDraft(projectId)
  }

  async function send(projectId: string, sent: string): Promise<void> {
    try {
      show(await enqueue(() => getApi().tasks.add(projectId, sent)))
    } catch (error) {
      if (!(error instanceof WriterError) || error.code !== 'not_found') throw error
      get().setDraft(projectId, '')
      return
    }
    const now = draftOf(projectId)
    if (now.startsWith(sent)) get().setDraft(projectId, now.slice(sent.length).trimStart())
  }

  return {
    projectId: null,
    tasks: null,
    drafts: {},
    async load(projectId) {
      if (get().projectId !== projectId) set({ projectId, tasks: null })
      await enqueue(async () => {
        const tasks = await getApi().tasks.list(projectId)
        if (get().projectId === projectId) set({ tasks })
      })
    },
    setDraft(projectId, text) {
      set({ drafts: { ...get().drafts, [projectId]: text } })
      if (!text.trim()) {
        waiting.get(projectId)?.()
        waiting.delete(projectId)
      } else if (!waiting.has(projectId)) {
        waiting.set(
          projectId,
          registerFlush(() => addAll(projectId))
        )
      }
    },
    addDraft(projectId) {
      const running = adding.get(projectId)
      if (running) return running.then(() => get().addDraft(projectId))
      const sent = draftOf(projectId)
      if (!sent.trim()) return Promise.resolve()
      const run = trackSave(send(projectId, sent)).finally(() => {
        adding.delete(projectId)
      })
      adding.set(projectId, run)
      return run
    },
    async update(id, patch) {
      show(await trackSave(enqueue(() => getApi().tasks.update(id, patch))))
    },
    async remove(id) {
      await trackSave(enqueue(() => getApi().tasks.remove(id)))
      discardSaves([id])
      const { tasks } = get()
      if (tasks) set({ tasks: tasks.filter((task) => task.id !== id) })
    },
    reset() {
      for (const unregister of waiting.values()) unregister()
      waiting.clear()
      adding.clear()
      tail = Promise.resolve()
      set({ projectId: null, tasks: null, drafts: {} })
    }
  }
})
