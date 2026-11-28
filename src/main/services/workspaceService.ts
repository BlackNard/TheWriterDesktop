import { randomUUID } from 'node:crypto'
import { getBlueprint } from '@shared/blueprints'
import { getModule } from '@shared/modules'
import { BUILT_IN_TEMPLATES } from '@shared/templates'
import type { LayoutTemplate, ModuleId, Project, WorkspaceLayout } from '@shared/types'
import { isRecord, normalizeTitle, ValidationError } from '@shared/validation'
import { addModule, createLayout, normalizeLayout, requiredEntityTypeKeys } from '@shared/workspace'
import type { Db } from '../db/db'
import { EntityTypesRepo } from '../repos/entityTypesRepo'
import { ProjectsRepo } from '../repos/projectsRepo'
import { WorkspacesRepo, type StoredTemplate } from '../repos/workspacesRepo'
import { NotFoundError } from './errors'
import { requireId } from './ids'

function requireModuleId(raw: unknown): ModuleId {
  if (typeof raw !== 'string') throw new ValidationError('Module id must be text')
  return getModule(raw as ModuleId).id
}

function isListOf(raw: unknown, isItem: (item: unknown) => boolean): boolean {
  return Array.isArray(raw) && raw.findIndex((item) => !isItem(item)) === -1
}

function isGroupShaped(raw: unknown): boolean {
  return isRecord(raw) && typeof raw.id === 'string' && typeof raw.label === 'string'
}

function isEntryShaped(raw: unknown): boolean {
  return isRecord(raw) && typeof raw.moduleId === 'string'
}

function isLayoutShaped(raw: unknown): boolean {
  if (!isRecord(raw) || raw.version !== 1) return false
  return isListOf(raw.groups, isGroupShaped) && isListOf(raw.modules, isEntryShaped)
}

function toUserTemplates({ id, name, layout }: StoredTemplate): LayoutTemplate[] {
  if (!isLayoutShaped(layout)) return []
  return [{ id, name, builtIn: false, layout: normalizeLayout(layout, createLayout([])) }]
}

function findBuiltIn(id: string): LayoutTemplate | undefined {
  return BUILT_IN_TEMPLATES.find((template) => template.id === id)
}

export class WorkspaceService {
  private readonly projects: ProjectsRepo
  private readonly entityTypes: EntityTypesRepo
  private readonly workspaces: WorkspacesRepo
  private readonly now: () => Date
  private readonly newId: () => string

  constructor(
    private readonly db: Db,
    deps: { now?: () => Date; newId?: () => string } = {}
  ) {
    this.projects = new ProjectsRepo(db)
    this.entityTypes = new EntityTypesRepo(db)
    this.workspaces = new WorkspacesRepo(db)
    this.now = deps.now ?? (() => new Date())
    this.newId = deps.newId ?? (() => randomUUID())
  }

  get(projectId: string): WorkspaceLayout {
    const fallback = this.blueprintLayout(projectId)
    return normalizeLayout(this.workspaces.findLayout(projectId), fallback)
  }

  save(projectId: string, layout: unknown): WorkspaceLayout {
    return this.db.transaction(() => {
      const fallback = this.blueprintLayout(projectId)
      if (!isLayoutShaped(layout)) throw new ValidationError('Not a version 1 workspace layout')
      const cleaned = normalizeLayout(layout, fallback)
      this.store(projectId, cleaned)
      return cleaned
    })
  }

  enableModule(projectId: string, moduleId: unknown): WorkspaceLayout {
    return this.db.transaction(() => {
      const current = this.get(projectId)
      const id = requireModuleId(moduleId)
      if (current.modules.some((entry) => entry.moduleId === id)) {
        this.installRequiredEntityTypes(projectId, current)
        return current
      }
      const next = addModule(current, id)
      this.store(projectId, next)
      return next
    })
  }

  listTemplates(): LayoutTemplate[] {
    const userTemplates = this.workspaces.listTemplates().flatMap(toUserTemplates)
    return [...structuredClone(BUILT_IN_TEMPLATES), ...userTemplates]
  }

  saveTemplate(projectId: string, name: unknown): LayoutTemplate {
    const template: LayoutTemplate = {
      id: this.newId(),
      name: normalizeTitle(name),
      builtIn: false,
      layout: this.get(projectId)
    }
    this.workspaces.insertTemplate(template.id, template.name, template.layout, this.timestamp())
    return template
  }

  deleteTemplate(id: string): void {
    if (findBuiltIn(requireId(id))) throw new ValidationError('Built-in templates cannot be deleted')
    if (!this.workspaces.deleteTemplate(id)) throw new NotFoundError(`Unknown template: ${id}`)
  }

  applyTemplate(projectId: string, templateId: string): WorkspaceLayout {
    return this.db.transaction(() => {
      this.requireProject(projectId)
      const { layout } = this.requireTemplate(templateId)
      this.store(projectId, layout)
      return layout
    })
  }

  private requireProject(id: string): Project {
    const project = this.projects.find(requireId(id))
    if (!project) throw new NotFoundError(`Unknown project: ${id}`)
    return project
  }

  private blueprintLayout(projectId: string): WorkspaceLayout {
    return getBlueprint(this.requireProject(projectId).blueprintId).layout
  }

  private requireTemplate(id: string): LayoutTemplate {
    const builtIn = findBuiltIn(id)
    if (builtIn) return structuredClone(builtIn)
    const stored = this.workspaces.findTemplate(requireId(id))
    const [template] = stored ? toUserTemplates(stored) : []
    if (!template) throw new NotFoundError(`Unknown template: ${id}`)
    return template
  }

  private store(projectId: string, layout: WorkspaceLayout): void {
    this.workspaces.saveLayout(projectId, layout, this.timestamp())
    this.installRequiredEntityTypes(projectId, layout)
  }

  private installRequiredEntityTypes(projectId: string, layout: WorkspaceLayout): void {
    this.entityTypes.install(projectId, requiredEntityTypeKeys(layout))
  }

  private timestamp(): string {
    return this.now().toISOString()
  }
}
