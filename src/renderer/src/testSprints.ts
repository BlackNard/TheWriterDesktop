import { WriterError, type WriterApi } from '@shared/ipc'
import { SPRINT_LIMITS, sprintDeadline } from '@shared/sprints'
import type { Sprint } from '@shared/types'
import { vi } from 'vitest'

type Api = WriterApi['sprints']

export function fakeSprints() {
  const kept: Sprint[] = []
  let created = 0

  const open = () => kept.find((sprint) => sprint.endedAt === null)

  return {
    wrote(projectId: string, gained: number): number | null {
      const sprint = open()
      if (!sprint || sprint.projectId !== projectId) return null
      if (Date.now() > sprintDeadline(sprint) + SPRINT_LIMITS.graceMs) return null
      sprint.words += gained
      return sprint.words
    },
    start: vi.fn<Api['start']>(async (projectId, plan) => {
      if (open()) throw new WriterError('validation', 'A sprint is already running')
      created += 1
      const sprint: Sprint = {
        id: `sprint-${created}`,
        projectId,
        startedAt: new Date().toISOString(),
        seconds: plan.minutes * 60,
        targetWords: plan.targetWords,
        words: 0,
        endedAt: null
      }
      kept.push(sprint)
      return { ...sprint }
    }),
    current: vi.fn<Api['current']>(async () => {
      const sprint = open()
      return sprint ? { ...sprint } : null
    }),
    finish: vi.fn<Api['finish']>(async (id) => {
      const sprint = kept.find((candidate) => candidate.id === id)
      if (!sprint) throw new WriterError('not_found', `Unknown sprint: ${id}`)
      sprint.endedAt ??= new Date(Math.min(Date.now(), sprintDeadline(sprint))).toISOString()
      return { ...sprint }
    }),
    list: vi.fn<Api['list']>(async (projectId) =>
      kept
        .filter((sprint) => sprint.projectId === projectId && sprint.endedAt !== null)
        .reverse()
        .slice(0, SPRINT_LIMITS.listed)
        .map((sprint) => ({ ...sprint }))
    )
  }
}
