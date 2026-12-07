import { randomUUID } from 'node:crypto'
import { serializeDoc } from '@shared/doc'
import { findFolded, SEARCH_LIMITS, snippet } from '@shared/find'
import {
  BOARD_LIMIT,
  canContain,
  COLOURS,
  holdsText,
  MANUSCRIPT_TYPES,
  READINESS,
  STATUSES,
  TEXT_LIMITS
} from '@shared/manuscript'
import { localDay } from '@shared/novel'
import { chaptersOf, sequenceOf } from '@shared/outline'
import { countWords, plainText } from '@shared/text'
import type {
  ChapterMatches,
  Direction,
  DocNode,
  ManuscriptDocument,
  ManuscriptFields,
  ManuscriptItem,
  ManuscriptType,
  Project,
  SavedBody,
  SearchMatch
} from '@shared/types'
import { isRecord, normalizeTitle, ValidationError } from '@shared/validation'
import type { Db } from '../db/db'
import { ItemsRepo, type ItemRow } from '../repos/itemsRepo'
import { LibraryRepo } from '../repos/libraryRepo'
import { ProjectsRepo } from '../repos/projectsRepo'
import { NotFoundError } from './errors'
import { requireId } from './ids'
import { SprintService } from './sprintService'

type TextField = keyof typeof TEXT_LIMITS

const TEXT_FIELDS = Object.keys(TEXT_LIMITS) as TextField[]
const PATCH_KEYS: readonly string[] = [
  'title',
  'status',
  'direction',
  'readiness',
  'colour',
  'boardX',
  'boardY',
  ...TEXT_FIELDS
]
const FREE_TYPE: ManuscriptType = 'freewrite'
const EMPTY_FIELDS: ManuscriptFields = {
  status: 'draft',
  synopsis: '',
  purpose: '',
  emotionalGoal: '',
  heading: '',
  characters: '',
  place: '',
  time: '',
  goal: '',
  conflict: '',
  outcome: '',
  readiness: 'idea',
  colour: 'none',
  boardX: null,
  boardY: null
}

function requireOneOf<T extends string>(raw: unknown, allowed: readonly T[], name: string): T {
  if (!allowed.includes(raw as T)) throw new ValidationError(`Unknown ${name}`)
  return raw as T
}

function requireCoordinate(raw: unknown): number | null {
  if (raw === null) return null
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0 || raw > BOARD_LIMIT) {
    throw new ValidationError(`A place on the board must be a whole number up to ${BOARD_LIMIT}`)
  }
  return raw
}

function requireParentId(raw: unknown): string | null {
  if (raw === null || typeof raw === 'string') return raw
  throw new ValidationError('A parent must be an id or empty')
}

function fieldsOf(row: ItemRow): ManuscriptFields {
  return { ...EMPTY_FIELDS, ...(JSON.parse(row.attributes) as Partial<ManuscriptFields>) }
}

function toItem(row: ItemRow): ManuscriptItem {
  return {
    ...fieldsOf(row),
    id: row.id,
    projectId: row.projectId,
    typeKey: row.typeKey as ManuscriptType,
    parentId: row.parentId,
    position: row.position,
    title: row.title,
    direction: row.direction,
    wordCount: row.wordCount,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  }
}

function readingOrder(rows: ItemRow[]): ItemRow[] {
  const children = new Map<string | null, ItemRow[]>()
  for (const row of rows) {
    const siblings = children.get(row.parentId)
    if (siblings) siblings.push(row)
    else children.set(row.parentId, [row])
  }
  const walk = (parentId: string | null): ItemRow[] =>
    (children.get(parentId) ?? []).flatMap((row) => [row, ...walk(row.id)])
  return walk(null)
}

export class ManuscriptService {
  private readonly items: ItemsRepo
  private readonly projects: ProjectsRepo
  private readonly library: LibraryRepo
  private readonly now: () => Date
  private readonly newId: () => string
  private readonly sprints: SprintService
  private readonly onSprintFailure: (error: unknown) => void

  constructor(
    private readonly db: Db,
    deps: { now?: () => Date; newId?: () => string; onSprintFailure?(error: unknown): void } = {}
  ) {
    this.items = new ItemsRepo(db)
    this.projects = new ProjectsRepo(db)
    this.library = new LibraryRepo(db)
    this.now = deps.now ?? (() => new Date())
    this.newId = deps.newId ?? (() => randomUUID())
    this.sprints = new SprintService(db, { now: this.now })
    this.onSprintFailure = deps.onSprintFailure ?? (() => undefined)
  }

  list(projectId: string): ManuscriptItem[] {
    return this.outline(this.requireProject(projectId).id)
  }

  get(id: string): ManuscriptDocument {
    const row = this.require(id)
    const body = this.items.body(row.id)
    return { ...toItem(row), body: body === null ? null : (JSON.parse(body) as DocNode) }
  }

  search(projectId: string, query: unknown): ChapterMatches[] {
    const project = this.requireProject(projectId)
    if (typeof query !== 'string' || [...query].length > SEARCH_LIMITS.query) {
      throw new ValidationError(`A search must be text of at most ${SEARCH_LIMITS.query} characters`)
    }
    let room: number = SEARCH_LIMITS.inAll
    return chaptersOf(this.outline(project.id)).flatMap((chapter, index) => {
      const inTitle = findFolded(chapter.title, query).length > 0
      const found = this.matchesIn(chapter.id, query, Math.min(SEARCH_LIMITS.perChapter, room))
      room -= found.matches.length
      if (!inTitle && found.count === 0) return []
      return [{ chapterId: chapter.id, number: index + 1, title: chapter.title, inTitle, ...found }]
    })
  }

  create(projectId: string, input: unknown): { id: string; items: ManuscriptItem[] } {
    const project = this.requireProject(projectId)
    if (!isRecord(input)) throw new ValidationError('Item input must be an object')
    const typeKey = requireOneOf(input.typeKey, MANUSCRIPT_TYPES, 'item type')
    const title = normalizeTitle(input.title)
    const parentId = requireParentId(input.parentId)
    return this.db.transaction(() => {
      const parent = this.requireParent(project.id, parentId, typeKey)
      const timestamp = this.timestamp()
      const id = this.newId()
      this.items.insert({
        id,
        projectId: project.id,
        kind: 'manuscript',
        typeKey,
        parentId,
        position: this.items.childIds(project.id, 'manuscript', parentId).length,
        title,
        attributes: JSON.stringify(EMPTY_FIELDS),
        direction: parent?.direction ?? (project.language === 'ar' ? 'rtl' : 'ltr'),
        wordCount: 0,
        createdAt: timestamp,
        updatedAt: timestamp
      })
      this.projects.touch(project.id, timestamp)
      return { id, items: this.outline(project.id) }
    })
  }

  update(id: string, patch: unknown): ManuscriptItem {
    const row = this.require(id)
    if (!isRecord(patch)) throw new ValidationError('Changes must be an object')
    if (Object.keys(patch).some((key) => !PATCH_KEYS.includes(key))) {
      throw new ValidationError('Unknown field')
    }
    const fields = fieldsOf(row)
    let { title, direction } = row
    if (patch.title !== undefined) title = normalizeTitle(patch.title)
    if (patch.direction !== undefined) {
      direction = requireOneOf<Direction>(patch.direction, ['ltr', 'rtl'], 'direction')
    }
    if (patch.status !== undefined) fields.status = requireOneOf(patch.status, STATUSES, 'status')
    if (patch.readiness !== undefined) {
      fields.readiness = requireOneOf(patch.readiness, READINESS, 'scene status')
    }
    if (patch.colour !== undefined) fields.colour = requireOneOf(patch.colour, COLOURS, 'colour')
    for (const key of ['boardX', 'boardY'] as const) {
      if (patch[key] !== undefined) fields[key] = requireCoordinate(patch[key])
    }
    for (const key of TEXT_FIELDS) {
      const value = patch[key]
      if (value === undefined) continue
      if (typeof value !== 'string' || value.length > TEXT_LIMITS[key]) {
        throw new ValidationError(`${key} must be text of at most ${TEXT_LIMITS[key]} characters`)
      }
      fields[key] = value
    }
    return this.db.transaction(() => {
      const updatedAt = this.timestamp()
      const attributes = JSON.stringify(fields)
      this.items.update({ id: row.id, title, direction, attributes, updatedAt })
      this.projects.touch(row.projectId, updatedAt)
      return toItem(this.require(row.id))
    })
  }

  saveBody(id: string, body: unknown): SavedBody {
    return this.write(id, body, true)
  }

  replaceBody(id: string, body: unknown): SavedBody {
    return this.write(id, body, false)
  }

  private write(id: string, body: unknown, typed: boolean): SavedBody {
    const row = this.require(id)
    if (!holdsText(row.typeKey as ManuscriptType)) throw new ValidationError('A planning card holds no text')
    const { doc, json } = serializeDoc(body)
    const text = plainText(doc)
    const wordCount = countWords(text)
    return this.db.transaction(() => {
      const updatedAt = this.timestamp()
      this.items.saveBody(row.id, { json, text, wordCount, updatedAt })
      if (row.typeKey === 'chapter') this.library.wrote(row.projectId, row.id)
      const gained = typed ? Math.max(0, wordCount - row.wordCount) : 0
      const day = localDay(this.now())
      if (gained > 0) this.library.addWords(row.projectId, day, gained)
      if (typed && row.typeKey === 'chapter') this.library.edited(day, row.id)
      this.projects.touch(row.projectId, updatedAt)
      const sprintWords = typed ? this.countInSprint(row.projectId, gained) : null
      return { wordCount, updatedAt, gained, wordsToday: this.library.wordsOn(day), sprintWords }
    })
  }

  private countInSprint(projectId: string, gained: number): number | null {
    try {
      return this.db.transaction(() => this.sprints.wrote(projectId, gained))
    } catch (error) {
      this.onSprintFailure(error)
      return null
    }
  }

  move(id: string, parentId: unknown, index: unknown): ManuscriptItem[] {
    const row = this.requireOutlined(id)
    const target = requireParentId(parentId)
    if (typeof index !== 'number' || !Number.isInteger(index) || index < 0) {
      throw new ValidationError('A place must be a whole number from 0')
    }
    return this.db.transaction(() => {
      this.requireParent(row.projectId, target, row.typeKey as ManuscriptType)
      const siblings = this.items
        .childIds(row.projectId, 'manuscript', target)
        .filter((sibling) => sibling !== row.id)
      siblings.splice(index, 0, row.id)
      this.items.arrange(target, siblings)
      if (row.parentId !== target) this.closeGap(row.projectId, row.parentId)
      this.projects.touch(row.projectId, this.timestamp())
      return this.outline(row.projectId)
    })
  }

  freePage(projectId: string): ManuscriptDocument {
    const project = this.requireProject(projectId)
    const existing = this.freeRow(project.id)
    if (existing) return this.get(existing.id)
    return this.db.transaction(() => {
      const timestamp = this.timestamp()
      const id = this.newId()
      this.items.insert({
        id,
        projectId: project.id,
        kind: 'note',
        typeKey: FREE_TYPE,
        parentId: null,
        position: 0,
        title: FREE_TYPE,
        attributes: JSON.stringify(EMPTY_FIELDS),
        direction: project.language === 'ar' ? 'rtl' : 'ltr',
        wordCount: 0,
        createdAt: timestamp,
        updatedAt: timestamp
      })
      return this.get(id)
    })
  }

  makeChapter(projectId: string, title: unknown): { id: string; items: ManuscriptItem[] } {
    const project = this.requireProject(projectId)
    const name = normalizeTitle(title)
    return this.db.transaction(() => {
      const free = this.freeRow(project.id)
      const stored = free ? this.items.body(free.id) : null
      if (!free || stored === null || plainText(JSON.parse(stored) as DocNode).trim() === '') {
        throw new ValidationError('The free writing page is empty')
      }
      const { id } = this.create(project.id, { typeKey: 'chapter', parentId: null, title: name })
      this.items.update({
        id,
        title: name,
        direction: free.direction,
        attributes: JSON.stringify(EMPTY_FIELDS),
        updatedAt: this.timestamp()
      })
      this.write(id, JSON.parse(stored), false)
      this.write(free.id, { type: 'doc', content: [{ type: 'paragraph' }] }, false)
      return { id, items: this.outline(project.id) }
    })
  }

  groupScenes(
    projectId: string,
    sceneIds: unknown,
    title: unknown
  ): { id: string; items: ManuscriptItem[] } {
    const project = this.requireProject(projectId)
    const name = normalizeTitle(title)
    if (!Array.isArray(sceneIds) || sceneIds.length === 0) {
      throw new ValidationError('Choose the scenes to group')
    }
    return this.db.transaction(() => {
      const sequence = sequenceOf(this.outline(project.id))
      const at = sequence.map((item, index) => (sceneIds.includes(item.id) ? index : -1))
      const chosen = at.filter((index) => index >= 0)
      const together =
        chosen.length === sceneIds.length &&
        chosen[chosen.length - 1] - chosen[0] === chosen.length - 1 &&
        chosen.every((index) => sequence[index].typeKey === 'scene')
      if (!together) throw new ValidationError('Only free scenes that follow each other form a group')
      const scenes = chosen.map((index) => sequence[index].id)
      const top = this.items.childIds(project.id, 'manuscript', null)
      const place = top.indexOf(scenes[0])
      const { id } = this.create(project.id, { typeKey: 'scenegroup', parentId: null, title: name })
      const rest = top.filter((item) => !scenes.includes(item))
      rest.splice(place, 0, id)
      this.items.arrange(id, scenes)
      this.items.arrange(null, rest)
      return { id, items: this.outline(project.id) }
    })
  }

  ungroup(id: string): ManuscriptItem[] {
    const row = this.require(id)
    if (row.typeKey !== 'scenegroup') throw new ValidationError('Only a group can be removed this way')
    return this.db.transaction(() => {
      const scenes = this.items.childIds(row.projectId, 'manuscript', row.id)
      const top = this.items.childIds(row.projectId, 'manuscript', null)
      top.splice(top.indexOf(row.id), 1, ...scenes)
      this.items.arrange(null, top)
      this.items.delete(row.id)
      this.closeGap(row.projectId, null)
      this.projects.touch(row.projectId, this.timestamp())
      return this.outline(row.projectId)
    })
  }

  delete(id: string): ManuscriptItem[] {
    const row = this.requireOutlined(id)
    return this.db.transaction(() => {
      this.items.delete(row.id)
      this.closeGap(row.projectId, row.parentId)
      this.projects.touch(row.projectId, this.timestamp())
      return this.outline(row.projectId)
    })
  }

  private matchesIn(id: string, query: string, most: number) {
    const body = this.items.body(id)
    const text = body === null ? '' : plainText(JSON.parse(body) as DocNode)
    const matches: SearchMatch[] = []
    let count = 0
    for (const line of text.split('\n')) {
      for (const range of findFolded(line, query)) {
        if (matches.length < most) matches.push({ occurrence: count, ...snippet(line, range) })
        count += 1
      }
    }
    return { matches, count }
  }

  private outline(projectId: string): ManuscriptItem[] {
    return readingOrder(this.items.list(projectId, 'manuscript')).map(toItem)
  }

  private closeGap(projectId: string, parentId: string | null): void {
    this.items.arrange(parentId, this.items.childIds(projectId, 'manuscript', parentId))
  }

  private require(id: string): ItemRow {
    const row = this.items.find(requireId(id))
    if (!row || (row.kind !== 'manuscript' && row.typeKey !== FREE_TYPE)) {
      throw new NotFoundError(`Unknown manuscript item: ${String(id)}`)
    }
    return row
  }

  private requireOutlined(id: string): ItemRow {
    const row = this.require(id)
    if (row.kind !== 'manuscript') throw new ValidationError('This page stays where it is')
    return row
  }

  private freeRow(projectId: string): ItemRow | undefined {
    return this.items.list(projectId, 'note').find((row) => row.typeKey === FREE_TYPE)
  }

  private requireProject(id: string): Project {
    const project = this.projects.find(requireId(id))
    if (!project) throw new NotFoundError(`Unknown project: ${id}`)
    return project
  }

  private requireParent(
    projectId: string,
    parentId: string | null,
    child: ManuscriptType
  ): ItemRow | null {
    const parent = parentId === null ? null : this.require(parentId)
    if (parent && parent.projectId !== projectId) {
      throw new NotFoundError(`Unknown manuscript item: ${parent.id}`)
    }
    if (!canContain((parent?.typeKey ?? null) as ManuscriptType | null, child)) {
      throw new ValidationError(`A ${child} cannot be placed there`)
    }
    return parent
  }

  private timestamp(): string {
    return this.now().toISOString()
  }
}
