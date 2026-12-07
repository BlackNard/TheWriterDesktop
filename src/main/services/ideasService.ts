import { IDEA_LIMIT, isIdeaId } from '@shared/ideas'
import type { Idea } from '@shared/types'
import { rejectNull, ValidationError } from '@shared/validation'
import type { Db } from '../db/db'
import { IdeasRepo } from '../repos/ideasRepo'
import { ProjectsRepo } from '../repos/projectsRepo'
import { NotFoundError } from './errors'
import { requireId } from './ids'

export class IdeasService {
  private readonly repo: IdeasRepo
  private readonly projects: ProjectsRepo
  private readonly now: () => Date

  constructor(db: Db, deps: { now?: () => Date } = {}) {
    this.repo = new IdeasRepo(db)
    this.projects = new ProjectsRepo(db)
    this.now = deps.now ?? (() => new Date())
  }

  list(): Idea[] {
    return this.repo.list()
  }

  keep(id: unknown, project: unknown, text: unknown): Idea | null {
    if (!isIdeaId(id)) throw new ValidationError('An idea needs a proper id')
    if (typeof text !== 'string' || text.length > IDEA_LIMIT) {
      throw new ValidationError(`An idea must be text of at most ${IDEA_LIMIT} characters`)
    }
    rejectNull(text)
    const projectId = project === null ? null : requireId(project)
    if (text.trim() === '') {
      this.repo.remove(id)
      return null
    }
    if (projectId !== null && !this.projects.find(projectId)) {
      throw new NotFoundError(`Unknown project: ${projectId}`)
    }
    const time = this.now().toISOString()
    const previous = this.repo.get(id)
    const createdAt = previous?.createdAt ?? time
    if (previous && previous.projectId !== projectId) this.repo.detach(id)
    const idea: Idea = { id, projectId, text, createdAt, updatedAt: time }
    this.repo.put(idea)
    return idea
  }
}
