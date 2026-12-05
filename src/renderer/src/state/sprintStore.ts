import { WriterError } from '@shared/ipc'
import type { Sprint, SprintPlan } from '@shared/types'
import { create } from 'zustand'
import { getApi } from '../api'
import { i18n } from '../i18n'
import { sprintWords } from '../modules/manuscript/sprintText'
import { retrySaves } from './autosave'
import { trackSave } from './flush'
import { useToasts } from './toasts'

export const SPRINT_RETRY_MS = 5000

interface SprintState {
  sprint: Sprint | null
  ended: number
  load(): Promise<void>
  start(projectId: string, plan: SprintPlan): Promise<void>
  finish(): Promise<void>
  saved(words: number | null): void
  reset(): void
}

let turn = 0
let finishing: Promise<void> | null = null
let retry: ReturnType<typeof setTimeout> | undefined

export const useSprintStore = create<SprintState>()((set, get) => {
  async function end(): Promise<void> {
    const running = get().sprint
    if (!running) return
    await retrySaves()
    let result: Sprint | null = null
    try {
      result = await getApi().sprints.finish(running.id)
    } catch (error) {
      if (!(error instanceof WriterError) || error.code !== 'not_found') throw error
    }
    turn += 1
    set((state) => ({
      sprint: state.sprint?.id === running.id ? null : state.sprint,
      ended: state.ended + 1
    }))
    if (!result) return
    const key = result.targetWords ? 'sprint.finishedOfTarget' : 'sprint.finished'
    useToasts.getState().show(sprintWords(i18n.t, i18n.language, key, result))
  }

  return {
    sprint: null,
    ended: 0,
    async load() {
      const asked = ++turn
      clearTimeout(retry)
      try {
        const sprint = await getApi().sprints.current()
        if (asked === turn) set({ sprint })
      } catch {
        if (asked !== turn) return
        retry = setTimeout(() => {
          if (asked === turn) void get().load()
        }, SPRINT_RETRY_MS)
      }
    },
    async start(projectId, plan) {
      const sprint = await trackSave(getApi().sprints.start(projectId, plan))
      turn += 1
      set({ sprint })
    },
    finish() {
      finishing ??= end().finally(() => {
        finishing = null
      })
      return finishing
    },
    saved(words) {
      const { sprint } = get()
      if (words !== null && sprint) set({ sprint: { ...sprint, words } })
    },
    reset() {
      turn += 1
      clearTimeout(retry)
      finishing = null
      set({ sprint: null, ended: 0 })
    }
  }
})
