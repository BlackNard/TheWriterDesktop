import { randomUUID } from 'node:crypto'
import { serializeDoc } from '@shared/doc'
import { hashTags, mentionIds, NOTE_LIMITS } from '@shared/notes'
import { SEARCH_LIMITS } from '@shared/find'
import { countWords, plainText } from '@shared/text'
import type {
  Backlink,
  BibleType,
  DocNode,
  LinkTarget,
  NewNote,
  NoteDocument,
  NoteEntry,
  NotesGraph,
  NoteType
} from '@shared/types'
import { isRecord, normalizeTitle, ValidationError } from '@shared/validation'
import type { Db } from '../db/db'
import { ItemLinksRepo } from '../repos/itemLinksRepo'
import { ItemsRepo, type ItemRow } from '../repos/itemsRepo'
import { ItemTagsRepo } from '../repos/itemTagsRepo'
import { NoteFilingsRepo } from '../repos/noteFilingsRepo'
import { ProjectsRepo } from '../repos/projectsRepo'
import { NotFoundError } from './errors'
import { requireId } from './ids'
import { relabelMentions } from './mentions'
import { homeOf, isNote, noteProfiles } from './noteHomes'

const NOTE_TYPES: readonly NoteType[] = ['note', 'folder']

function requireFolderId(raw: unknown): string | null {
  if (raw === null || typeof raw === 'string') return raw
  throw new ValidationError('A folder must be an id or empty')
}

export class NotesService {
  private readonly items: ItemsRepo
  private readonly tagRows: ItemTagsRepo
  private readonly linkRows: ItemLinksRepo
  private readonly filings: NoteFilingsRepo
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
    this.filings = new NoteFilingsRepo(db)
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
      const byId = this.byId(existing)
      const mine = existing.filter((row) => homeOf(row, byId) === owner.id)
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

  general(projectId: string): NoteEntry[] {
    const project = this.requireProject(projectId)
    const rows = this.noteRows(project.id)
    const byId = this.byId(rows)
    const tags = this.tagRows.forProject(project.id)
    const profiles = noteProfiles(this.db, project.id, rows)
    return rows.flatMap((row) => {
      const home = homeOf(row, byId)
      if (row.typeKey === 'folder' && home !== '') return []
      const entry = this.entryOf(row, home, tags, profiles)
      return [home === '' ? entry : { ...entry, folderId: null }]
    })
  }

  createGeneral(projectId: string, input: unknown): { id: string; notes: NoteEntry[] } {
    const project = this.requireProject(projectId)
    if (!isRecord(input)) throw new ValidationError('Note input must be an object')
    if (!NOTE_TYPES.includes(input.typeKey as NoteType)) throw new ValidationError('Unknown kind of note')
    const typeKey = input.typeKey as NoteType
    const title = normalizeTitle(input.title)
    const folderId = requireFolderId(input.folderId)
    const created = input as Partial<NewNote>
    const prepared = created.body === undefined ? null : serializeDoc(created.body)
    if (typeKey === 'folder' && prepared) throw new ValidationError('A folder holds no text')
    return this.db.transaction(() => {
      const rows = this.noteRows(project.id)
      const byId = this.byId(rows)
      this.requireGeneralFolder(byId, folderId)
      if (typeKey === 'folder' && this.depthOf(folderId, byId) >= NOTE_LIMITS.generalDepth) {
        throw new ValidationError('Folders are too deep')
      }
      const limit = typeKey === 'folder' ? NOTE_LIMITS.generalFolders : NOTE_LIMITS.general
      const held = rows.filter((row) => row.typeKey === typeKey && homeOf(row, byId) === '')
      if (held.length >= limit) throw new ValidationError(`There is a limit of ${limit} here`)
      const timestamp = this.timestamp()
      const id = this.newId()
      this.items.insert({
        id,
        projectId: project.id,
        kind: 'note',
        typeKey,
        parentId: folderId,
        position: this.items.childIds(project.id, 'note', folderId).length,
        title,
        attributes: '{}',
        direction: project.language === 'ar' ? 'rtl' : 'ltr',
        wordCount: 0,
        createdAt: timestamp,
        updatedAt: timestamp
      })
      if (prepared) this.writeBody(id, project.id, prepared.doc, prepared.json, timestamp)
      this.projects.touch(project.id, timestamp)
      return { id, notes: this.general(project.id) }
    })
  }

  file(id: string, profileId: unknown): NoteEntry[] {
    const row = this.requireText(id)
    const profile = this.requireOwner(typeof profileId === 'string' ? profileId : '')
    if (profile.projectId !== row.projectId) throw new ValidationError('That is another novel')
    return this.db.transaction(() => {
      if (homeOf(row, this.byId(this.noteRows(row.projectId))) !== profile.id) {
        this.filings.add(row.id, profile.id)
        this.projects.touch(row.projectId, this.timestamp())
      }
      return this.general(row.projectId)
    })
  }

  unfile(id: string, profileId: unknown): NoteEntry[] {
    const row = this.requireText(id)
    const profile = this.requireOwner(typeof profileId === 'string' ? profileId : '')
    return this.db.transaction(() => {
      if (homeOf(row, this.byId(this.noteRows(row.projectId))) === profile.id) {
        this.relocate(row, null)
      }
      this.filings.remove(row.id, profile.id)
      this.projects.touch(row.projectId, this.timestamp())
      return this.general(row.projectId)
    })
  }

  place(id: string, folderId: unknown): NoteEntry[] {
    const row = this.requireNote(id)
    const target = requireFolderId(folderId)
    return this.db.transaction(() => {
      const byId = this.byId(this.noteRows(row.projectId))
      const home = homeOf(row, byId)
      this.requireGeneralFolder(byId, target)
      if (row.typeKey === 'folder') {
        if (home !== '') throw new ValidationError('A folder stays with its profile')
        for (let at = target; at; at = byId.get(at)?.parentId ?? null) {
          if (at === row.id) throw new ValidationError('A folder cannot go inside itself')
        }
      }
      const stays = home === '' ? row.parentId === target : target === null
      if (!stays) {
        if (home !== '') this.filings.add(row.id, home)
        this.relocate(row, target)
        this.projects.touch(row.projectId, this.timestamp())
      }
      return this.general(row.projectId)
    })
  }

  search(projectId: string, query: unknown): string[] {
    const project = this.requireProject(projectId)
    if (typeof query !== 'string' || [...query].length > SEARCH_LIMITS.query) {
      throw new ValidationError(`A search must be text of at most ${SEARCH_LIMITS.query} characters`)
    }
    const known = new Set(
      this.noteRows(project.id)
        .filter((row) => row.typeKey === 'note')
        .map((row) => row.id)
    )
    return this.items.search(project.id, query, ['note']).filter((id) => known.has(id))
  }

  graph(projectId: string): NotesGraph {
    const project = this.requireProject(projectId)
    const rows = this.noteRows(project.id)
    const notes = rows.filter((row) => row.typeKey === 'note')
    const entities = this.items.list(project.id, 'entity')
    const sources = new Set(notes.map((row) => row.id))
    const profileIds = new Set(entities.map((row) => row.id))
    const links = this.linkRows
      .mentionLinks(project.id)
      .filter(
        (link) =>
          sources.has(link.sourceId) && (sources.has(link.targetId) || profileIds.has(link.targetId))
      )
      .map((link) => ({ source: link.sourceId, target: link.targetId, filed: false }))
    const profiles = noteProfiles(this.db, project.id, rows)
    const filed = notes.flatMap((row) =>
      (profiles.get(row.id) ?? []).map((target) => ({ source: row.id, target, filed: true }))
    )
    const edges = [...links, ...filed]
    const reached = new Set(edges.map((edge) => edge.target))
    return {
      nodes: [
        ...notes.map((row) => ({ id: row.id, title: row.title, kind: 'note' as const })),
        ...entities
          .filter((row) => reached.has(row.id))
          .map((row) => ({ id: row.id, title: row.title, kind: row.typeKey as BibleType }))
      ],
      edges
    }
  }

  get(id: string): NoteDocument {
    const row = this.requireNote(id)
    const stored = this.items.body(row.id)
    return {
      ...this.noteEntry(row),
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
      return this.noteEntry(this.requireNote(id))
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
        this.filings.remove(row.id, to.id)
        this.projects.touch(row.projectId, this.timestamp())
      }
      return this.entries(from)
    })
  }

  delete(id: string): NoteEntry[] {
    const row = this.requireNote(id)
    const home = homeOf(row, this.byId(this.noteRows(row.projectId)))
    return this.db.transaction(() => {
      if (row.typeKey === 'folder') {
        const inside = this.items.childIds(row.projectId, 'note', row.id)
        if (home === '') {
          for (const child of inside) this.relocate(this.requireNote(child), row.parentId)
        } else {
          this.keepFiled(row.projectId, inside)
        }
      }
      this.items.delete(row.id)
      if (row.parentId) {
        this.items.arrange(row.parentId, this.items.childIds(row.projectId, 'note', row.parentId))
      }
      this.projects.touch(row.projectId, this.timestamp())
      return home === '' ? this.general(row.projectId) : this.entries(this.requireOwner(home))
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
    const notes = this.noteRows(project.id)
    const held = this.byId(notes)
    const targets: LinkTarget[] = entities.map((row) => ({
      id: row.id,
      title: row.title,
      typeKey: row.typeKey as BibleType,
      ownerId: row.id,
      ownerTitle: row.title
    }))
    for (const note of notes.filter((row) => row.typeKey === 'note')) {
      const ownerId = homeOf(note, held)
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
    const notes = this.byId(this.noteRows(row.projectId))
    const owners = new Map(this.items.list(row.projectId, 'entity').map((owner) => [owner.id, owner]))
    return this.linkRows.mentioning(row.id).flatMap((sourceId) => {
      const source = notes.get(sourceId)
      if (!source) return []
      const owner = owners.get(homeOf(source, notes))
      return [
        {
          noteId: source.id,
          noteTitle: source.title,
          ownerId: owner?.id ?? '',
          ownerTitle: owner?.title ?? ''
        }
      ]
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
    const rows = this.noteRows(owner.projectId)
    const byId = this.byId(rows)
    const tags = this.tagRows.forProject(owner.projectId)
    const profiles = noteProfiles(this.db, owner.projectId, rows)
    return rows.flatMap((row) => {
      const home = homeOf(row, byId)
      if (home === owner.id) return [this.entryOf(row, home, tags, profiles)]
      if (row.typeKey !== 'note' || !profiles.get(row.id)?.includes(owner.id)) return []
      return [{ ...this.entryOf(row, home, tags, profiles), folderId: null }]
    })
  }

  private noteEntry(row: ItemRow): NoteEntry {
    const rows = this.noteRows(row.projectId)
    return this.entryOf(
      row,
      homeOf(row, this.byId(rows)),
      this.tagRows.forProject(row.projectId),
      noteProfiles(this.db, row.projectId, rows)
    )
  }

  private noteRows(projectId: string): ItemRow[] {
    return this.items.list(projectId, 'note').filter(isNote)
  }

  private byId(rows: ItemRow[]): Map<string, ItemRow> {
    return new Map(rows.map((row) => [row.id, row]))
  }

  private relocate(row: ItemRow, parentId: string | null): void {
    const position = this.items.childIds(row.projectId, 'note', parentId).length
    this.db.run('UPDATE items SET parent_id = ?, position = ? WHERE id = ?', parentId, position, row.id)
  }

  private keepFiled(projectId: string, ids: string[]): void {
    const filed = this.filings.forProject(projectId)
    for (const id of ids) {
      if (filed.has(id)) this.relocate(this.requireNote(id), null)
    }
  }

  private depthOf(folderId: string | null, notes: Map<string, ItemRow>): number {
    let depth = 0
    for (let at = folderId; at; at = notes.get(at)?.parentId ?? null) depth += 1
    return depth
  }

  private requireGeneralFolder(notes: Map<string, ItemRow>, folderId: string | null): void {
    if (folderId === null) return
    const folder = notes.get(folderId)
    if (!folder || folder.typeKey !== 'folder' || homeOf(folder, notes) !== '') {
      throw new NotFoundError(`Unknown folder: ${folderId}`)
    }
  }

  private requireProject(id: string) {
    const project = this.projects.find(requireId(id))
    if (!project) throw new NotFoundError(`Unknown project: ${id}`)
    return project
  }

  private requireText(id: string): ItemRow {
    const row = this.requireNote(id)
    if (row.typeKey !== 'note') throw new ValidationError('Only a note can be filed')
    return row
  }

  private entryOf(
    row: ItemRow,
    ownerId: string,
    tags: Map<string, string[]>,
    profiles: Map<string, string[]>
  ): NoteEntry {
    return {
      id: row.id,
      ownerId,
      folderId: row.parentId === ownerId ? null : row.parentId,
      filedUnder: profiles.get(row.id) ?? [],
      typeKey: row.typeKey as NoteType,
      position: row.position,
      title: row.title,
      wordCount: row.wordCount,
      tags: tags.get(row.id) ?? [],
      updatedAt: row.updatedAt
    }
  }

  private ownerOf(row: ItemRow): ItemRow {
    return this.requireOwner(homeOf(row, this.byId(this.noteRows(row.projectId))))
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
