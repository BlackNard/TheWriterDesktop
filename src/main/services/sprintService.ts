import { randomUUID } from 'node:crypto'
import { SPRINT_LIMITS, sprintDeadline } from '@shared/sprints'
import type { Sprint, SprintPlan } from '@shared/types'
import { isRecord, ValidationError } from '@shared/validation'
import type { Db } from '../db/db'
import { ProjectsRepo } from '../repos/projectsRepo'
import { SprintsRepo, type SprintRow } from '../repos/sprintsRepo'
import { NotFoundError } from './errors'
import { requireId } from './ids'

function requireWhole(raw: unknown, least: number, most: number, name: string): number {
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < least || raw > most) {
    throw new ValidationError(`${name} must be a whole number from ${least} to ${most}`)
  }
  return raw
}

function requirePlan(raw: unknown): SprintPlan {
  if (!isRecord(raw)) throw new ValidationError('A sprint needs its length and target')
  const { min, max } = SPRINT_LIMITS.minutes
  return {
    minutes: requireWhole(raw.minutes, min, max, 'Minutes'),
    targetWords: requireWhole(raw.targetWords, 0, SPRINT_LIMITS.targetWords, 'A word target')
  }
}

function toSprint({ seenAt: _seenAt, ...sprint }: SprintRow): Sprint {
  return sprint
}

export class SprintService {
  private readonly sprints: SprintsRepo
  private readonly projects: ProjectsRepo
  private readonly now: () => Date
  private readonly newId: () => string

  constructor(
    private readonly db: Db,
    deps: { now?: () => Date; newId?: () => string } = {}
  ) {
    this.sprints = new SprintsRepo(db)
    this.projects = new ProjectsRepo(db)
    this.now = deps.now ?? (() => new Date())
    this.newId = deps.newId ?? (() => randomUUID())
  }

  start(projectId: string, input: unknown): Sprint {
    const project = this.requireProject(projectId)
    const { minutes, targetWords } = requirePlan(input)
    return this.db.transaction(() => {
      if (this.sprints.open()) throw new ValidationError('A sprint is already running')
      const time = this.now().toISOString()
      const sprint: SprintRow = {
        id: this.newId(),
        projectId: project,
        startedAt: time,
        seconds: minutes * 60,
        targetWords,
        words: 0,
        seenAt: time,
        endedAt: null
      }
      this.sprints.insert(sprint)
      return toSprint(sprint)
    })
  }

  current(): Sprint | null {
    const open = this.sprints.open()
    return open ? toSprint(open) : null
  }

  finish(id: string): Sprint {
    return this.db.transaction(() => {
      const sprint = this.require(id)
      if (sprint.endedAt === null) this.endNow(sprint)
      return toSprint(this.require(sprint.id))
    })
  }

  list(projectId: string): Sprint[] {
    return this.sprints.finished(this.requireProject(projectId), SPRINT_LIMITS.listed).map(toSprint)
  }

  wrote(projectId: string, gained: number): number | null {
    const open = this.sprints.open()
    if (!open || open.projectId !== projectId) return null
    const time = this.now()
    if (time.getTime() > sprintDeadline(open) + SPRINT_LIMITS.graceMs) return null
    const words = open.words + gained
    this.sprints.count(open.id, words, time.toISOString())
    return words
  }

  close(): void {
    const open = this.sprints.open()
    if (open) this.endNow(open)
  }

  recover(): void {
    const open = this.sprints.open()
    if (open) this.endBy(open, Date.parse(open.seenAt))
  }

  private endNow(sprint: SprintRow): void {
    this.endBy(sprint, this.now().getTime())
  }

  private endBy(sprint: SprintRow, time: number): void {
    const ended = Math.min(time, sprintDeadline(sprint))
    this.sprints.end(sprint.id, new Date(ended).toISOString())
  }

  private requireProject(id: string): string {
    const project = this.projects.find(requireId(id))
    if (!project) throw new NotFoundError(`Unknown project: ${id}`)
    return project.id
  }

  private require(id: string): SprintRow {
    const sprint = this.sprints.find(requireId(id))
    if (!sprint) throw new NotFoundError(`Unknown sprint: ${id}`)
    return sprint
  }
}
