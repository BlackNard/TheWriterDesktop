import { randomUUID } from 'node:crypto'
import { BIBLE_TYPES, canContainEntry } from '@shared/bible'
import { appearsIn, matcherFor } from '@shared/appearances'
import { SEARCH_LIMITS } from '@shared/find'
import { fieldKeys, fieldLimit, namesOf, PROFILE_LIMITS, QUESTIONS } from '@shared/profiles'
import { foldForSearch } from '@shared/text'
import type {
  Appearance,
  BibleEntry,
  BibleGraph,
  BibleProfile,
  BibleType,
  Direction,
  ItemLink
} from '@shared/types'
import { isRecord, normalizeTitle, rejectNull, ValidationError } from '@shared/validation'
import type { Db } from '../db/db'
import { ItemsRepo, type ItemRow } from '../repos/itemsRepo'
import { ItemLinksRepo } from '../repos/itemLinksRepo'
import { ItemTagsRepo } from '../repos/itemTagsRepo'
import { ProjectsRepo } from '../repos/projectsRepo'
import { NotFoundError } from './errors'
import { relabelMentions } from './mentions'
import { requireId } from './ids'

function requireType(raw: unknown): BibleType {
  if (!BIBLE_TYPES.includes(raw as BibleType)) throw new ValidationError('Unknown kind of profile')
  return raw as BibleType
}

function requireParentId(raw: unknown): string | null {
  if (raw === null || typeof raw === 'string') return raw
  throw new ValidationError('A parent must be an id or empty')
}

const PATCH_KEYS: readonly string[] = ['direction', 'fields', 'answers']

type Texts = Record<string, string>

function storedOf(row: ItemRow): { fields: Texts; answers: Texts } {
  const parsed = JSON.parse(row.attributes) as { fields?: Texts; answers?: Texts }
  return { fields: parsed.fields ?? {}, answers: parsed.answers ?? {} }
}

function requireDirection(raw: unknown): Direction {
  if (raw === 'ltr' || raw === 'rtl') return raw
  throw new ValidationError('Unknown writing direction')
}

function requireTexts(raw: unknown, allowed: readonly string[], limit: (key: string) => number): Texts {
  if (!isRecord(raw)) throw new ValidationError('Fields must be an object')
  const texts: Texts = {}
  for (const [key, value] of Object.entries(raw)) {
    if (!allowed.includes(key)) throw new ValidationError('Unknown field')
    if (typeof value !== 'string') throw new ValidationError('A field must be text')
    if ([...value].length > limit(key)) {
      throw new ValidationError(`A field can be at most ${limit(key)} characters`)
    }
    if (rejectNull(value).trim() !== '') texts[key] = value
  }
  return texts
}

export class BibleService {
  private readonly items: ItemsRepo
  private readonly tagRows: ItemTagsRepo
  private readonly linkRows: ItemLinksRepo
  private readonly projects: ProjectsRepo
  private readonly now: () => Date
  private readonly newId: () => string

  constructor(
    private readonly db: Db,
    deps: { now?: () => Date; newId?: () => string } = {}
  ) {
    this.items = new ItemsRepo(db)
    this.tagRows = new ItemTagsRepo(db)
    this.linkRows = new ItemLinksRepo(db)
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

  get(id: string): BibleProfile {
    return this.profile(this.require(id))
  }

  update(id: string, patch: unknown): BibleProfile {
    const row = this.require(id)
    if (!isRecord(patch)) throw new ValidationError('Changes must be an object')
    if (Object.keys(patch).some((key) => !PATCH_KEYS.includes(key))) {
      throw new ValidationError('Unknown change')
    }
    const type = row.typeKey as BibleType
    const stored = storedOf(row)
    const fields =
      patch.fields === undefined
        ? stored.fields
        : requireTexts(patch.fields, fieldKeys(type), (key) => fieldLimit(type, key))
    const answers =
      patch.answers === undefined
        ? stored.answers
        : requireTexts(patch.answers, QUESTIONS[type], () => PROFILE_LIMITS.answer)
    const direction =
      patch.direction === undefined ? row.direction : requireDirection(patch.direction)
    return this.db.transaction(() => {
      const timestamp = this.timestamp()
      this.items.update({
        ...row,
        attributes: JSON.stringify({ fields, answers }),
        direction,
        updatedAt: timestamp
      })
      this.items.saveText(row.id, [...Object.values(fields), ...Object.values(answers)].join('\n'))
      this.projects.touch(row.projectId, timestamp)
      return this.get(row.id)
    })
  }

  rename(id: string, title: unknown): BibleEntry {
    const row = this.require(id)
    const name = normalizeTitle(title)
    return this.db.transaction(() => {
      const timestamp = this.timestamp()
      this.items.update({ ...row, title: name, updatedAt: timestamp })
      relabelMentions(this.db, row.id, name)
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

  appearances(id: string): Appearance[] {
    const row = this.require(id)
    const aliases = storedOf(row).fields.aliases ?? ''
    const matcher = matcherFor([row.title, ...namesOf(aliases)])
    return this.items
      .manuscriptTexts(row.projectId)
      .filter((text) => appearsIn(foldForSearch(text.title) + ' ' + text.searchBody, matcher))
      .map((text, index) => ({ id: text.id, title: text.title, typeKey: text.typeKey, position: index + 1 }))
  }

  graph(projectId: string): BibleGraph {
    const project = this.requireProject(projectId)
    const entities = this.items.list(project.id, 'entity')
    const known = new Set(entities.map((row) => row.id))
    const notes = this.items.list(project.id, 'note')
    const ownerOf = (id: string): string | null => {
      if (known.has(id)) return id
      let current = notes.find((note) => note.id === id)
      while (current && !known.has(current.parentId ?? '')) {
        current = notes.find((note) => note.id === current?.parentId)
      }
      return current?.parentId ?? null
    }
    const relations = this.linkRows
      .relations(project.id)
      .filter((link) => known.has(link.sourceId) && known.has(link.targetId))
    const seen = new Set<string>()
    const mentions: ItemLink[] = []
    for (const link of this.linkRows.mentionLinks(project.id)) {
      const source = ownerOf(link.sourceId)
      const target = ownerOf(link.targetId)
      if (!source || !target || source === target) continue
      const key = `${source}>${target}`
      if (seen.has(key)) continue
      seen.add(key)
      mentions.push({ sourceId: source, targetId: target, kind: 'mention', label: '' })
    }
    return { relations, mentions }
  }

  search(projectId: string, query: unknown): string[] {
    const project = this.requireProject(projectId)
    if (typeof query !== 'string' || [...query].length > SEARCH_LIMITS.query) {
      throw new ValidationError(`A search must be text of at most ${SEARCH_LIMITS.query} characters`)
    }
    const known = new Set(this.items.list(project.id, 'entity').map((row) => row.id))
    const notes = this.items.list(project.id, 'note')
    const owners = new Map(
      notes.map((note) => {
        const parent = notes.find((candidate) => candidate.id === note.parentId)
        return [note.id, parent ? parent.parentId : note.parentId] as const
      })
    )
    const found = this.items
      .search(project.id, query, ['entity', 'note'])
      .map((id) => (known.has(id) ? id : owners.get(id)))
    return [...new Set(found)].filter((id): id is string => id !== undefined && id !== null && known.has(id))
  }

  private profile(row: ItemRow): BibleProfile {
    const { fields, answers } = storedOf(row)
    return {
      ...toEntry(row, this.tagRows.forProject(row.projectId).get(row.id) ?? []),
      direction: row.direction,
      fields,
      answers
    }
  }

  private entries(projectId: string): BibleEntry[] {
    const tags = this.tagRows.forProject(projectId)
    const notes = this.items.list(projectId, 'note')
    const heldBy = (row: ItemRow): string | null => {
      const parent = notes.find((candidate) => candidate.id === row.parentId)
      return parent ? parent.parentId : row.parentId
    }
    return this.items.list(projectId, 'entity').map((row) => {
      const all = [
        ...(tags.get(row.id) ?? []),
        ...notes.filter((note) => heldBy(note) === row.id).flatMap((note) => tags.get(note.id) ?? [])
      ]
      const unique = all.filter(
        (tag, index) => all.findIndex((other) => other.toLowerCase() === tag.toLowerCase()) === index
      )
      return toEntry(row, unique)
    })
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
