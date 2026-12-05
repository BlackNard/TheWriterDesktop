import type { Sprint } from './types'

export const SPRINT_LIMITS = {
  minutes: { min: 1, max: 180, initial: 15 },
  targetWords: 100_000,
  graceMs: 10_000,
  listed: 10
} as const

export const sprintDeadline = (sprint: Pick<Sprint, 'startedAt' | 'seconds'>): number =>
  Date.parse(sprint.startedAt) + sprint.seconds * 1000
