import { randomUUID } from 'node:crypto'
import { getBlueprint } from '@shared/blueprints'
import type { Blueprint, BlueprintId, Project } from '@shared/types'
import { isRecord, normalizeTitle, ValidationError } from '@shared/validation'
import type { Db } from '../db/db'
import { EntityTypesRepo } from '../repos/entityTypesRepo'
import { ProjectsRepo } from '../repos/projectsRepo'
import { SettingsRepo } from '../repos/settingsRepo'
import { WorkspacesRepo } from '../repos/workspacesRepo'
import { NotFoundError } from './errors'
import { requireId } from './ids'

function requireBlueprint(raw: unknown): Blueprint {
  if (typeof raw !== 'string') throw new ValidationError('Blueprint id must be text')
  return getBlueprint(raw as BlueprintId)
}

function unknownProject(id: string): NotFoundError {
  return new NotFoundError(`Unknown project: ${id}`)
}

export class ProjectService {
  private readonly projects: ProjectsRepo
  private readonly entityTypes: EntityTypesRepo
  private readonly workspaces: WorkspacesRepo
  private readonly settings: Pick<SettingsRepo, 'get'>
  private readonly now: () => Date
  private readonly newId: () => string

  constructor(
    private readonly db: Db,
    deps: { now?: () => Date; newId?: () => string; settings?: Pick<SettingsRepo, 'get'> } = {}
  ) {
    this.projects = new ProjectsRepo(db)
    this.entityTypes = new EntityTypesRepo(db)
    this.workspaces = new WorkspacesRepo(db)
    this.settings = deps.settings ?? new SettingsRepo(db)
    this.now = deps.now ?? (() => new Date())
    this.newId = deps.newId ?? (() => randomUUID())
  }

  list(): Project[] {
    return this.projects.list()
  }

  get(id: string): Project {
    const project = this.projects.find(requireId(id))
    if (!project) throw unknownProject(id)
    return project
  }

  create(input: { title: unknown; blueprintId: unknown }): Project {
    if (!isRecord(input)) throw new ValidationError('Project input must be an object')
    const title = normalizeTitle(input.title)
    const blueprint = requireBlueprint(input.blueprintId)
    return this.db.transaction(() => {
      const timestamp = this.timestamp()
      const project: Project = {
        id: this.newId(),
        title,
        blueprintId: blueprint.id,
        summary: '',
        language: this.settings.get().language,
        createdAt: timestamp,
        updatedAt: timestamp
      }
      this.projects.insert(project)
      this.entityTypes.install(project.id, blueprint.entityTypeKeys)
      this.workspaces.saveLayout(project.id, blueprint.layout, timestamp)
      return project
    })
  }

  rename(id: string, title: unknown): Project {
    const renamed = this.projects.rename(requireId(id), normalizeTitle(title), this.timestamp())
    if (!renamed) throw unknownProject(id)
    return this.get(id)
  }

  delete(id: string): void {
    if (!this.projects.delete(requireId(id))) throw unknownProject(id)
  }

  private timestamp(): string {
    return this.now().toISOString()
  }
}
