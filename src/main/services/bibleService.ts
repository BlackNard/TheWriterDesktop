import { randomUUID } from 'node:crypto'
import { BIBLE_TYPES, canContainEntry } from '@shared/bible'
import { SEARCH_LIMITS } from '@shared/find'
import type { BibleEntry, BibleType } from '@shared/types'
import { isRecord, normalizeTitle, ValidationError } from '@shared/validation'
import type { Db } from '../db/db'
import { ItemsRepo, type ItemRow } from '../repos/itemsRepo'
import { ItemTagsRepo } from '../repos/itemTagsRepo'
import { ProjectsRepo } from '../repos/projectsRepo'
import { NotFoundError } from './errors'
import { requireId } from './ids'

function requireType(raw: unknown): BibleType {
  if (!BIBLE_TYPES.includes(raw as BibleType)) throw new ValidationError('Unknown kind of profile')
  return raw as BibleType
}

function requireParentId(raw: unknown): string | null {
  if (raw === null || typeof raw === 'string') return raw
  throw new ValidationError('A parent must be an id or empty')
}

export class BibleService {
  private readonly items: ItemsRepo
  private readonly tagRows: ItemTagsRepo
  private readonly projects: ProjectsRepo
  private readonly now: () => Date
  private readonly newId: () => string

  constructor(
    private readonly db: Db,
    deps: { now?: () => Date; newId?: () => string } = {}
  ) {
    this.items = new ItemsRepo(db)
    this.tagRows = new ItemTagsRepo(db)
    this.projects = new ProjectsRepo(db)
    this.now = deps.now ?? (() => new Date())
    this.newId = deps.newId ?? (() => randomUUID())
  }

  list(projectId: string): BibleEntry[] {
    const project = this.requireProject(projectId)
    return this.entries(project.id)
  }

  create(projectId: string, input: unknown): { id: string; entries: BibleEntry[] } {
    const project = this.requireProject(projectId)
    if (!isRecord(input)) throw new ValidationError('Profile input must be an object')
    const typeKey = requireType(input.typeKey)
    const title = normalizeTitle(input.title)
    const parentId = requireParentId(input.parentId)
    return this.db.transaction(() => {
      this.requireParent(project.id, parentId, typeKey)
      const timestamp = this.timestamp()
      const id = this.newId()
      this.items.insert({
        id,
        projectId: project.id,
        kind: 'entity',
        typeKey,
        parentId,
        position: this.items.childIds(project.id, 'entity', parentId).length,
        title,
        attributes: '{}',
        direction: project.language === 'ar' ? 'rtl' : 'ltr',
        wordCount: 0,
        createdAt: timestamp,
        updatedAt: timestamp
      })
      this.projects.touch(project.id, timestamp)
      return { id, entries: this.entries(project.id) }
    })
  }

  rename(id: string, title: unknown): BibleEntry {
    const row = this.require(id)
    const name = normalizeTitle(title)
    return this.db.transaction(() => {
      const timestamp = this.timestamp()
      this.items.update({ ...row, title: name, updatedAt: timestamp })
      this.projects.touch(row.projectId, timestamp)
      return this.entry(row.id)
    })
  }

  move(id: string, parentId: unknown): BibleEntry[] {
    const row = this.require(id)
    const target = requireParentId(parentId)
    return this.db.transaction(() => {
      if (target === row.id) throw new ValidationError('A place cannot be its own region')
      if (this.items.childIds(row.projectId, 'entity', row.id).length > 0 && target !== null) {
        throw new ValidationError('A place that holds regions cannot become a region')
      }
      this.requireParent(row.projectId, target, row.typeKey as BibleType)
      if (target !== row.parentId) {
        const from = this.items
          .childIds(row.projectId, 'entity', row.parentId)
          .filter((sibling) => sibling !== row.id)
        this.items.arrange(row.parentId, from)
        const to = this.items.childIds(row.projectId, 'entity', target)
        this.items.arrange(target, [...to, row.id])
        const timestamp = this.timestamp()
        this.items.update({ ...row, updatedAt: timestamp })
        this.projects.touch(row.projectId, timestamp)
      }
      return this.entries(row.projectId)
    })
  }

  delete(id: string): BibleEntry[] {
    const row = this.require(id)
    return this.db.transaction(() => {
      const regions = this.items.childIds(row.projectId, 'entity', row.id)
      const siblings = this.items
        .childIds(row.projectId, 'entity', row.parentId)
        .filter((sibling) => sibling !== row.id)
      this.items.arrange(row.parentId, [...siblings, ...regions])
      this.items.delete(row.id)
      this.projects.touch(row.projectId, this.timestamp())
      return this.entries(row.projectId)
    })
  }

  search(projectId: string, query: unknown): string[] {
    const project = this.requireProject(projectId)
    if (typeof query !== 'string' || [...query].length > SEARCH_LIMITS.query) {
      throw new ValidationError(`A search must be text of at most ${SEARCH_LIMITS.query} characters`)
    }
    const known = new Set(this.items.list(project.id, 'entity').map((row) => row.id))
    return this.items.search(project.id, query).filter((id) => known.has(id))
  }

  private entries(projectId: string): BibleEntry[] {
    const tags = this.tagRows.forProject(projectId)
    return this.items
      .list(projectId, 'entity')
      .map((row) => toEntry(row, tags.get(row.id) ?? []))
  }

  private entry(id: string): BibleEntry {
    const row = this.require(id)
    return toEntry(row, this.tagRows.forProject(row.projectId).get(row.id) ?? [])
  }

  private requireProject(id: string) {
    const project = this.projects.find(requireId(id))
    if (!project) throw new NotFoundError(`Unknown project: ${id}`)
    return project
  }

  private require(id: string): ItemRow {
    const row = this.items.find(requireId(id))
    if (!row || row.kind !== 'entity') throw new NotFoundError(`Unknown profile: ${id}`)
    return row
  }

  private requireParent(projectId: string, parentId: string | null, typeKey: BibleType): void {
    if (parentId === null) return
    const parent = this.items.find(parentId)
    if (!parent || parent.kind !== 'entity') throw new NotFoundError(`Unknown profile: ${parentId}`)
    if (parent.projectId !== projectId) {
      throw new ValidationError('The parent must belong to the same novel')
    }
    if (parent.parentId !== null || !canContainEntry(parent.typeKey as BibleType, typeKey)) {
      throw new ValidationError('This profile cannot go inside that one')
    }
  }

  private timestamp(): string {
    return this.now().toISOString()
  }
}

function toEntry(row: ItemRow, tags: string[]): BibleEntry {
  return {
    id: row.id,
    projectId: row.projectId,
    typeKey: row.typeKey as BibleType,
    parentId: row.parentId,
    position: row.position,
    title: row.title,
    tags,
    updatedAt: row.updatedAt
  }
}
