import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { DocNode } from '@shared/types'
import { ValidationError } from '@shared/validation'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, type Db } from '../db/db'
import { runMigrations } from '../db/migrate'
import { MIGRATIONS } from '../db/migrations'
import { exportNovel, importNovel } from '../export/novelFile'
import { SettingsRepo } from '../repos/settingsRepo'
import { BibleService } from './bibleService'
import { NotesService } from './notesService'
import { ProjectService } from './projectService'

let folder: string
let db: Db
let bible: BibleService
let notes: NotesService
let project: string
let mara: string
let pier: string

const doc = (text: string, link?: { id: string; label: string }): DocNode => ({
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        { type: 'text', text },
        ...(link ? [{ type: 'wikiLink', attrs: link } as DocNode] : [])
      ]
    }
  ]
})

const profile = (typeKey: 'character' | 'location', title: string) =>
  bible.create(project, { typeKey, title, parentId: null }).id

const make = (title: string, folderId: string | null = null, body?: DocNode) =>
  notes.createGeneral(project, { typeKey: 'note', folderId, title, ...(body ? { body } : {}) }).id

const makeFolder = (title: string, folderId: string | null = null) =>
  notes.createGeneral(project, { typeKey: 'folder', folderId, title }).id

const general = (id: string) => notes.general(project).find((entry) => entry.id === id)!
const titles = (ownerId: string) => notes.list(ownerId).map((entry) => entry.title)

beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'thewriter-general-'))
  db = openDatabase(join(folder, 'library.db'))
  await runMigrations(db, MIGRATIONS)
  bible = new BibleService(db)
  notes = new NotesService(db)
  project = new ProjectService(db, { settings: new SettingsRepo(db) }).create({
    title: 'Tides',
    blueprintId: 'novel'
  }).id
  mara = profile('character', 'Mara')
  pier = profile('location', 'Pier')
})

afterEach(() => {
  db.close()
  rmSync(folder, { recursive: true, force: true })
})

describe('general notes', () => {
  it('writes, links, tags, searches and backlinks without any profile', () => {
    const tide = make('Tide tables')
    const storm = make('Storm', null, doc('Black #weather ', { id: tide, label: 'Tide tables' }))
    expect(general(storm)).toMatchObject({ filedUnder: [], tags: ['weather'], folderId: null })
    expect(notes.get(storm).ownerId).toBe('')
    expect(notes.backlinks(tide)).toEqual([
      { noteId: storm, noteTitle: 'Storm', ownerId: '', ownerTitle: '' }
    ])
    expect(notes.search(project, 'black')).toEqual([storm])
    expect(notes.linkables(project).map((target) => target.id)).toContain(storm)
    notes.saveBody(storm, doc('calm'))
    expect(notes.backlinks(tide)).toEqual([])
  })

  it('shows a filed note in the profile as the same note, under several at once', () => {
    const id = make('Rumour', null, doc('#gossip'))
    notes.file(id, mara)
    notes.file(id, pier)
    notes.file(id, pier)
    expect(general(id).filedUnder).toEqual([mara, pier])
    expect(notes.list(mara).map((entry) => entry.id)).toEqual([id])
    expect(notes.list(pier).map((entry) => entry.id)).toEqual([id])
    expect(bible.list(project).find((entry) => entry.id === mara)!.tags).toContain('gossip')
    expect(bible.search(project, 'rumour').sort()).toEqual([mara, pier].sort())
    expect(db.all("SELECT id FROM items WHERE kind = 'note'")).toHaveLength(1)
  })

  it('unfiles without deleting, also from the profile the note was written in', () => {
    const id = notes.create(mara, { typeKey: 'note', folderId: null, title: 'Born here' }).id
    expect(general(id).filedUnder).toEqual([mara])
    notes.file(id, pier)
    notes.unfile(id, mara)
    expect(titles(mara)).toEqual([])
    expect(titles(pier)).toEqual(['Born here'])
    notes.unfile(id, pier)
    expect(general(id).filedUnder).toEqual([])
    expect(notes.get(id).title).toBe('Born here')
  })

  it('keeps folders from profiles out of the general list', () => {
    const inside = notes.create(mara, { typeKey: 'folder', folderId: null, title: 'Voice' }).id
    const id = notes.create(mara, { typeKey: 'note', folderId: inside, title: 'Speech' }).id
    expect(notes.general(project).map((entry) => entry.id)).toEqual([id])
    expect(general(id).folderId).toBeNull()
    const kept = makeFolder('Kept')
    notes.place(id, kept)
    expect(general(id)).toMatchObject({ folderId: kept, filedUnder: [mara] })
    expect(titles(mara)).toContain('Speech')
  })

  it('nests general folders and deletes one without losing what is in it', () => {
    const outer = makeFolder('Outer')
    const inner = makeFolder('Inner', outer)
    const id = make('Deep', inner)
    expect(() => notes.place(outer, inner)).toThrow(ValidationError)
    expect(() => notes.place(id, mara)).toThrow()
    notes.delete(inner)
    expect(general(id).folderId).toBe(outer)
    notes.delete(outer)
    expect(general(id).folderId).toBeNull()
  })

  it('keeps filed notes when the profile folder holding them is deleted', () => {
    const inside = notes.create(mara, { typeKey: 'folder', folderId: null, title: 'Voice' }).id
    const id = notes.create(mara, { typeKey: 'note', folderId: inside, title: 'Speech' }).id
    notes.file(id, pier)
    notes.delete(inside)
    expect(general(id).filedUnder).toContain(pier)
    expect(titles(pier)).toEqual(['Speech'])
  })

  it('keeps a note that is filed elsewhere when its profile is deleted', () => {
    const shared = notes.create(mara, { typeKey: 'note', folderId: null, title: 'Shared' }).id
    notes.create(mara, { typeKey: 'note', folderId: null, title: 'Only Mara' })
    const loose = make('Loose')
    notes.file(shared, pier)
    notes.file(loose, mara)
    bible.delete(mara)
    expect(notes.general(project).map((entry) => entry.title).sort()).toEqual(['Loose', 'Shared'])
    expect(titles(pier)).toEqual(['Shared'])
    expect(general(loose).filedUnder).toEqual([])
    expect(db.all('SELECT * FROM note_filings')).toEqual([])
  })

  it('refuses another novel and anything that is not a profile', () => {
    const other = new ProjectService(db, { settings: new SettingsRepo(db) }).create({
      title: 'Other',
      blueprintId: 'novel'
    }).id
    const stranger = bible.create(other, { typeKey: 'character', title: 'X', parentId: null }).id
    const id = make('Mine')
    expect(() => notes.file(id, stranger)).toThrow(ValidationError)
    expect(() => notes.file(id, make('Another'))).toThrow()
    expect(() => notes.file(makeFolder('F'), mara)).toThrow(ValidationError)
  })

  it('draws notes, the profiles they are filed under and their links', () => {
    const a = make('A')
    const b = make('B', null, doc('see ', { id: a, label: 'A' }))
    notes.file(a, mara)
    const graph = notes.graph(project)
    expect(graph.nodes.map((node) => node.title).sort()).toEqual(['A', 'B', 'Mara'])
    expect(graph.edges).toEqual(
      expect.arrayContaining([
        { source: b, target: a, filed: false },
        { source: a, target: mara, filed: true }
      ])
    )
  })

  it('goes into the novel file and comes back filed and unfiled', () => {
    const shelf = makeFolder('Shelf')
    const filed = make('Filed', shelf)
    make('Unfiled')
    notes.file(filed, mara)
    const copy = importNovel(db, exportNovel(db, project))
    const byTitle = new Map(notes.general(copy).map((entry) => [entry.title, entry]))
    const newMara = bible.list(copy).find((entry) => entry.title === 'Mara')!.id
    expect(newMara).not.toBe(mara)
    expect(byTitle.get('Filed')).toMatchObject({
      filedUnder: [newMara],
      folderId: byTitle.get('Shelf')!.id
    })
    expect(byTitle.get('Unfiled')!.filedUnder).toEqual([])
    expect(notes.list(newMara).map((entry) => entry.title)).toEqual(['Filed'])
  })

  it('adds the Notes section to a novel file made before it existed', () => {
    const file = JSON.parse(exportNovel(db, project))
    const layout = JSON.parse(file.tables.workspaces[0].layout)
    layout.modules = layout.modules.filter(
      (entry: { moduleId: string }) => entry.moduleId !== 'notebook'
    )
    file.tables.workspaces[0].layout = JSON.stringify(layout)
    file.version = 16
    const copy = importNovel(db, JSON.stringify(file))
    const stored = db.all<{ layout: string }>(
      'SELECT layout FROM workspaces WHERE project_id = ?',
      copy
    )[0].layout
    expect(JSON.parse(stored).modules.at(-1).moduleId).toBe('notebook')
  })
})
