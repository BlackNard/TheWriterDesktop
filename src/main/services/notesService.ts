import { randomUUID } from 'node:crypto'
import { serializeDoc } from '@shared/doc'
import { hashTags, mentionIds, NOTE_LIMITS } from '@shared/notes'
import { countWords, plainText } from '@shared/text'
import type {
  Backlink,
  BibleType,
  DocNode,
  LinkTarget,
  NewNote,
  NoteDocument,
  NoteEntry,
  NoteType
} from '@shared/types'
import { isRecord, normalizeTitle, ValidationError } from '@shared/validation'
import type { Db } from '../db/db'
import { ItemLinksRepo } from '../repos/itemLinksRepo'
import { ItemsRepo, type ItemRow } from '../repos/itemsRepo'
import { ItemTagsRepo } from '../repos/itemTagsRepo'
import { ProjectsRepo } from '../repos/projectsRepo'
import { NotFoundError } from './errors'
import { requireId } from './ids'
import { relabelMentions } from './mentions'

const NOTE_TYPES: readonly NoteType[] = ['note', 'folder']

function requireFolderId(raw: unknown): string | null {
  if (raw === null || typeof raw === 'string') return raw
  throw new ValidationError('A folder must be an id or empty')
}

export class NotesService {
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

  list(ownerId: string): NoteEntry[] {
    return this.entries(this.requireOwner(ownerId))
  }

  create(ownerId: string, input: unknown): { id: string; notes: NoteEntry[] } {
    const owner = this.requireOwner(ownerId)
    if (!isRecord(input)) throw new ValidationError('Note input must be an object')
    if (!NOTE_TYPES.includes(input.typeKey as NoteType)) throw new ValidationError('Unknown kind of note')
    const typeKey = input.typeKey as NoteType
    const title = normalizeTitle(input.title)
    const folderId = requireFolderId(input.folderId)
    const created = input as Partial<NewNote>
    const prepared = created.body === undefined ? null : serializeDoc(created.body)
    if (typeKey === 'folder' && (folderId !== null || prepared)) {
      throw new ValidationError('A folder holds notes, not text or other folders')
    }
    return this.db.transaction(() => {
      const folder = this.requireFolder(owner, folderId)
      const parentId = folder?.id ?? owner.id
      const existing = this.items.list(owner.projectId, 'note')
      const mine = existing.filter((row) => this.ownerIdOf(row, existing) === owner.id)
      const limit = typeKey === 'folder' ? NOTE_LIMITS.folders : NOTE_LIMITS.notes
      if (mine.filter((row) => row.typeKey === typeKey).length >= limit) {
        throw new ValidationError(`There is a limit of ${limit} ${typeKey === 'folder' ? 'folders' : 'notes'}`)
      }
      const timestamp = this.timestamp()
      const id = this.newId()
      this.items.insert({
        id,
        projectId: owner.projectId,
        kind: 'note',
        typeKey,
        parentId,
        position: this.items.childIds(owner.projectId, 'note', parentId).length,
        title,
        attributes: '{}',
        direction: owner.direction,
        wordCount: 0,
        createdAt: timestamp,
        updatedAt: timestamp
      })
      if (prepared) this.writeBody(id, owner.projectId, prepared.doc, prepared.json, timestamp)
      this.projects.touch(owner.projectId, timestamp)
      return { id, notes: this.entries(owner) }
    })
  }

  bulk(projectId: string) {
    const rows = this.items.list(projectId, 'note')
    const known = new Set([...this.items.list(projectId, 'entity'), ...rows].map((row) => row.id))
    const counts = new Map<string, number>()
    for (const row of rows.filter((candidate) => candidate.typeKey === 'note')) {
      const ownerId = this.ownerIdOf(row, rows)
      counts.set(ownerId, (counts.get(ownerId) ?? 0) + 1)
    }
    return {
      add: (ownerId: string, rawTitle: string): string => {
        const owner = this.requireOwner(ownerId)
        const count = counts.get(owner.id) ?? 0
        if (owner.projectId !== projectId) throw new ValidationError('That is another novel')
        if (count >= NOTE_LIMITS.notes) {
          throw new ValidationError(`There is a limit of ${NOTE_LIMITS.notes} notes`)
        }
        const timestamp = this.timestamp()
        const id = this.newId()
        this.items.insert({
          id,
          projectId,
          kind: 'note',
          typeKey: 'note',
          parentId: owner.id,
          position: this.items.childIds(projectId, 'note', owner.id).length,
          title: normalizeTitle(rawTitle),
          attributes: '{}',
          direction: owner.direction,
          wordCount: 0,
          createdAt: timestamp,
          updatedAt: timestamp
        })
        counts.set(owner.id, count + 1)
        known.add(id)
        return id
      },
      fill: (id: string, body: unknown): void => {
        const { doc, json } = serializeDoc(body)
        this.writeBody(id, projectId, doc, json, this.timestamp(), known)
      }
    }
  }

  get(id: string): NoteDocument {
    const row = this.requireNote(id)
    const owner = this.ownerOf(row)
    const stored = this.items.body(row.id)
    return {
      ...this.entryOf(row, owner.id, this.tagRows.forProject(row.projectId)),
      body: stored === null ? null : (JSON.parse(stored) as DocNode)
    }
  }

  rename(id: string, title: unknown): NoteEntry {
    const row = this.requireNote(id)
    const name = normalizeTitle(title)
    return this.db.transaction(() => {
      const timestamp = this.timestamp()
      this.items.update({ ...row, title: name, updatedAt: timestamp })
      relabelMentions(this.db, row.id, name)
      this.projects.touch(row.projectId, timestamp)
      return this.entryOf(
        this.requireNote(id),
        this.ownerOf(row).id,
        this.tagRows.forProject(row.projectId)
      )
    })
  }

  move(id: string, folderId: unknown): NoteEntry[] {
    const row = this.requireNote(id)
    const owner = this.ownerOf(row)
    const target = requireFolderId(folderId)
    if (row.typeKey === 'folder') throw new ValidationError('A folder cannot be moved into a folder')
    return this.db.transaction(() => {
      const folder = this.requireFolder(owner, target)
      const parentId = folder?.id ?? owner.id
      if (parentId !== row.parentId) {
        const from = this.items
          .childIds(row.projectId, 'note', row.parentId)
          .filter((sibling) => sibling !== row.id)
        this.items.arrange(row.parentId, from)
        this.items.arrange(parentId, [...this.items.childIds(row.projectId, 'note', parentId), row.id])
        this.projects.touch(row.projectId, this.timestamp())
      }
      return this.entries(owner)
    })
  }

  transfer(id: string, ownerId: unknown): NoteEntry[] {
    const row = this.requireNote(id)
    if (row.typeKey === 'folder') throw new ValidationError('A folder stays with its profile')
    const from = this.ownerOf(row)
    const to = this.requireOwner(typeof ownerId === 'string' ? ownerId : '')
    if (to.projectId !== from.projectId) throw new ValidationError('That is another novel')
    return this.db.transaction(() => {
      if (to.id !== from.id) {
        if (this.entries(to).filter((note) => note.typeKey === 'note').length >= NOTE_LIMITS.notes) {
          throw new ValidationError(`There is a limit of ${NOTE_LIMITS.notes} notes`)
        }
        const left = this.items
          .childIds(row.projectId, 'note', row.parentId)
          .filter((sibling) => sibling !== row.id)
        this.items.arrange(row.parentId, left)
        this.items.arrange(to.id, [...this.items.childIds(row.projectId, 'note', to.id), row.id])
        this.projects.touch(row.projectId, this.timestamp())
      }
      return this.entries(from)
    })
  }

  delete(id: string): NoteEntry[] {
    const row = this.requireNote(id)
    const owner = this.ownerOf(row)
    return this.db.transaction(() => {
      this.items.delete(row.id)
      const siblings = this.items.childIds(row.projectId, 'note', row.parentId)
      this.items.arrange(row.parentId, siblings)
      this.projects.touch(row.projectId, this.timestamp())
      return this.entries(owner)
    })
  }

  saveBody(id: string, raw: unknown): { wordCount: number; updatedAt: string } {
    const row = this.requireNote(id)
    if (row.typeKey === 'folder') throw new ValidationError('A folder holds no text')
    const { doc, json } = serializeDoc(raw)
    return this.db.transaction(() => {
      const timestamp = this.timestamp()
      const wordCount = this.writeBody(row.id, row.projectId, doc, json, timestamp)
      this.projects.touch(row.projectId, timestamp)
      return { wordCount, updatedAt: timestamp }
    })
  }

  linkables(projectId: string): LinkTarget[] {
    const project = this.projects.find(requireId(projectId))
    if (!project) throw new NotFoundError(`Unknown project: ${projectId}`)
    const entities = this.items.list(project.id, 'entity')
    const byId = new Map(entities.map((row) => [row.id, row]))
    const notes = this.items.list(project.id, 'note')
    const targets: LinkTarget[] = entities.map((row) => ({
      id: row.id,
      title: row.title,
      typeKey: row.typeKey as BibleType,
      ownerId: row.id,
      ownerTitle: row.title
    }))
    for (const note of notes.filter((row) => row.typeKey === 'note')) {
      const ownerId = this.ownerIdOf(note, notes)
      targets.push({
        id: note.id,
        title: note.title,
        typeKey: 'note',
        ownerId,
        ownerTitle: byId.get(ownerId)?.title ?? ''
      })
    }
    return targets
  }

  backlinks(itemId: string): Backlink[] {
    const row = this.items.find(requireId(itemId))
    if (!row || (row.kind !== 'entity' && row.kind !== 'note')) {
      throw new NotFoundError(`Unknown item: ${itemId}`)
    }
    const notes = this.items.list(row.projectId, 'note')
    const owners = new Map(this.items.list(row.projectId, 'entity').map((owner) => [owner.id, owner]))
    return this.linkRows.mentioning(row.id).flatMap((sourceId) => {
      const source = notes.find((note) => note.id === sourceId)
      if (!source) return []
      const owner = owners.get(this.ownerIdOf(source, notes))
      return owner
        ? [{ noteId: source.id, noteTitle: source.title, ownerId: owner.id, ownerTitle: owner.title }]
        : []
    })
  }

  private writeBody(
    id: string,
    projectId: string,
    doc: DocNode,
    json: string,
    timestamp: string,
    cached?: Set<string>
  ): number {
    const text = plainText(doc)
    const wordCount = countWords(text)
    this.items.saveBody(id, { json, text, wordCount, updatedAt: timestamp })
    this.tagRows.replaceText(id, hashTags(text))
    const known =
      cached ??
      new Set(
        [...this.items.list(projectId, 'entity'), ...this.items.list(projectId, 'note')].map(
          (row) => row.id
        )
      )
    this.linkRows.replaceMentions(
      id,
      mentionIds(doc).filter((target) => target !== id && known.has(target))
    )
    return wordCount
  }

  private entries(owner: ItemRow): NoteEntry[] {
    const rows = this.items.list(owner.projectId, 'note')
    const tags = this.tagRows.forProject(owner.projectId)
    return rows
      .filter((row) => this.ownerIdOf(row, rows) === owner.id)
      .map((row) => this.entryOf(row, owner.id, tags))
  }

  private entryOf(row: ItemRow, ownerId: string, tags: Map<string, string[]>): NoteEntry {
    return {
      id: row.id,
      ownerId,
      folderId: row.parentId === ownerId ? null : row.parentId,
      typeKey: row.typeKey as NoteType,
      position: row.position,
      title: row.title,
      wordCount: row.wordCount,
      tags: tags.get(row.id) ?? [],
      updatedAt: row.updatedAt
    }
  }

  private ownerIdOf(row: ItemRow, notes: ItemRow[]): string {
    const parent = notes.find((candidate) => candidate.id === row.parentId)
    return parent ? (parent.parentId ?? '') : (row.parentId ?? '')
  }

  private ownerOf(row: ItemRow): ItemRow {
    const notes = this.items.list(row.projectId, 'note')
    return this.requireOwner(this.ownerIdOf(row, notes))
  }

  private requireOwner(id: string): ItemRow {
    const row = this.items.find(requireId(id))
    if (!row || row.kind !== 'entity') throw new NotFoundError(`Unknown profile: ${id}`)
    return row
  }

  private requireNote(id: string): ItemRow {
    const row = this.items.find(requireId(id))
    if (!row || row.kind !== 'note') throw new NotFoundError(`Unknown note: ${id}`)
    return row
  }

  private requireFolder(owner: ItemRow, folderId: string | null): ItemRow | null {
    if (folderId === null) return null
    const folder = this.items.find(folderId)
    if (!folder || folder.kind !== 'note' || folder.typeKey !== 'folder' || folder.parentId !== owner.id) {
      throw new NotFoundError(`Unknown folder: ${folderId}`)
    }
    return folder
  }

  private timestamp(): string {
    return this.now().toISOString()
  }
}
