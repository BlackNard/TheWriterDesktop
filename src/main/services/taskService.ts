import { randomUUID } from 'node:crypto'
import { TASK_LIMIT } from '@shared/tasks'
import type { Task } from '@shared/types'
import { isRecord, rejectNull, ValidationError } from '@shared/validation'
import type { Db } from '../db/db'
import { ProjectsRepo } from '../repos/projectsRepo'
import { TasksRepo } from '../repos/tasksRepo'
import { NotFoundError } from './errors'
import { requireId } from './ids'

function requireTaskText(raw: unknown): string {
  const text = typeof raw === 'string' ? rejectNull(raw).trim() : ''
  const length = [...text].length
  if (length === 0 || length > TASK_LIMIT) {
    throw new ValidationError(`A to-do must be text of 1 to ${TASK_LIMIT} characters`)
  }
  return text
}

export class TaskService {
  private readonly tasks: TasksRepo
  private readonly projects: ProjectsRepo
  private readonly now: () => Date
  private readonly newId: () => string

  constructor(db: Db, deps: { now?: () => Date; newId?: () => string } = {}) {
    this.tasks = new TasksRepo(db)
    this.projects = new ProjectsRepo(db)
    this.now = deps.now ?? (() => new Date())
    this.newId = deps.newId ?? (() => randomUUID())
  }

  list(projectId: string): Task[] {
    return this.tasks.list(this.requireProject(projectId))
  }

  add(projectId: string, text: unknown): Task {
    const project = this.requireProject(projectId)
    const time = this.now().toISOString()
    const task: Task = {
      id: this.newId(),
      projectId: project,
      text: requireTaskText(text),
      done: false,
      createdAt: time,
      updatedAt: time
    }
    this.tasks.insert(task)
    return task
  }

  update(id: string, patch: unknown): Task {
    const task = this.require(id)
    if (!isRecord(patch) || Object.keys(patch).some((key) => key !== 'text' && key !== 'done')) {
      throw new ValidationError('Only the text and the tick of a to-do can change')
    }
    const { text, done } = patch
    if (done !== undefined && typeof done !== 'boolean') {
      throw new ValidationError('A tick is either set or not')
    }
    const changed: Task = {
      ...task,
      text: text === undefined ? task.text : requireTaskText(text),
      done: done ?? task.done,
      updatedAt: this.now().toISOString()
    }
    this.tasks.update(changed)
    return changed
  }

  remove(id: string): void {
    this.tasks.delete(this.require(id).id)
  }

  private requireProject(id: string): string {
    const project = this.projects.find(requireId(id))
    if (!project) throw new NotFoundError(`Unknown project: ${id}`)
    return project.id
  }

  private require(id: string): Task {
    const task = this.tasks.find(requireId(id))
    if (!task) throw new NotFoundError(`Unknown to-do: ${id}`)
    return task
  }
}
