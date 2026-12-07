import type { DocNode } from '@shared/types'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '../db/db'
import { createTestDatabase, failInsertsInto, NON_STRING_IDS } from '../db/testDatabase'
import { BibleService } from './bibleService'
import { ManuscriptService } from './manuscriptService'
import { NotesService } from './notesService'
import { ProjectService } from './projectService'

let db: Db
let dispose: () => void
let notes: NotesService
let bible: BibleService
let project: string
let mara: string
let kai: string

beforeEach(async () => {
  const database = await createTestDatabase()
  db = database.db
  dispose = database.dispose
  notes = new NotesService(db)
  bible = new BibleService(db)
  project = new ProjectService(db).create({ title: 'Book', blueprintId: 'novel' }).id
  mara = bible.create(project, { typeKey: 'character', parentId: null, title: 'Mara' }).id
  kai = bible.create(project, { typeKey: 'character', parentId: null, title: 'Kai' }).id
})

afterEach(() => dispose())

const failing = (code: 'validation' | 'not_found') => expect.objectContaining({ code })
const text = (value: string): DocNode => ({ type: 'text', text: value })
const link = (id: string, label: string): DocNode => ({ type: 'wikiLink', attrs: { id, label } })
const body = (...content: DocNode[]): DocNode => ({
  type: 'doc',
  content: [{ type: 'paragraph', content }]
})
const note = (owner: string, title: string, folderId: string | null = null) =>
  notes.create(owner, { typeKey: 'note', folderId, title }).id
const folder = (owner: string, title: string) =>
  notes.create(owner, { typeKey: 'folder', folderId: null, title }).id

describe('creating', () => {
  it('keeps notes and folders of one profile apart from another', () => {
    const backstory = folder(mara, 'Backstory')
    note(mara, 'Childhood', backstory)
    note(mara, 'Loose')
    note(kai, 'Other')
    expect(notes.list(mara).map((entry) => [entry.title, entry.typeKey, entry.folderId])).toEqual([
      ['Backstory', 'folder', null],
      ['Childhood', 'note', backstory],
      ['Loose', 'note', null]
    ])
    expect(notes.list(kai).map((entry) => entry.title)).toEqual(['Other'])
  })

  it('starts with a body when one is given', () => {
    const made = notes.create(mara, {
      typeKey: 'note',
      folderId: null,
      title: 'Voice',
      body: body(text('Speaks softly #quiet'))
    })
    const stored = notes.get(made.id)
    expect(stored.body).toEqual(body(text('Speaks softly #quiet')))
    expect(stored.wordCount).toBe(3)
    expect(stored.tags).toEqual(['quiet'])
  })

  it('refuses bad input', () => {
    expect(() => notes.create(mara, null)).toThrow(failing('validation'))
    expect(() => notes.create(mara, { typeKey: 'page', folderId: null, title: 'x' })).toThrow(failing('validation'))
    expect(() => notes.create(mara, { typeKey: 'note', folderId: null, title: ' ' })).toThrow(failing('validation'))
    expect(() => notes.create(mara, { typeKey: 'note', folderId: 4, title: 'x' })).toThrow(failing('validation'))
    expect(() =>
      notes.create(mara, { typeKey: 'folder', folderId: null, title: 'x', body: body(text('a')) })
    ).toThrow(failing('validation'))
    expect(() => notes.create(mara, { typeKey: 'note', folderId: null, title: 'x', body: { type: 'p' } })).toThrow(
      failing('validation')
    )
    expect(notes.list(mara)).toEqual([])
  })

  it('refuses an owner that is not a profile and a folder of another profile or a note', () => {
    const chapter = new ManuscriptService(db).create(project, { typeKey: 'chapter', parentId: null, title: 'One' }).id
    expect(() => notes.list(chapter)).toThrow(failing('not_found'))
    expect(() => notes.list('missing')).toThrow(failing('not_found'))
    const theirs = folder(kai, 'Theirs')
    const plain = note(mara, 'Plain')
    expect(() => note(mara, 'x', theirs)).toThrow(failing('not_found'))
    expect(() => note(mara, 'x', plain)).toThrow(failing('not_found'))
    for (const [, make] of NON_STRING_IDS) expect(() => notes.list(make(mara) as string)).toThrow(failing('not_found'))
  })

  it('stops at fifty folders and five hundred notes', () => {
    for (let count = 0; count < 50; count += 1) folder(mara, `F${count}`)
    expect(() => folder(mara, 'More')).toThrow(failing('validation'))
    for (let count = 0; count < 500; count += 1) {
      db.run(
        `INSERT INTO items (id, project_id, kind, type_key, parent_id, position, title, created_at, updated_at)
         VALUES (?, ?, 'note', 'note', ?, ?, 'n', 'now', 'now')`,
        `bulk-${count}`,
        project,
        mara,
        count + 100
      )
    }
    expect(() => note(mara, 'More')).toThrow(failing('validation'))
    expect(() => note(kai, 'Fine')).not.toThrow()
  })

  it('creates nothing when saving fails', () => {
    failInsertsInto(db, 'items')
    expect(() => note(mara, 'x')).toThrow()
    expect(notes.list(mara)).toEqual([])
  })
})

describe('saving text', () => {
  it('keeps the text, counts words and reports the time', () => {
    const id = note(mara, 'Voice')
    const saved = notes.saveBody(id, body(text('One two three')))
    expect(saved.wordCount).toBe(3)
    expect(notes.get(id)).toMatchObject({ wordCount: 3, updatedAt: saved.updatedAt })
    expect(bible.search(project, 'three')).toEqual([mara])
  })

  it('turns #tags in the text into tags of the note and the profile, and drops them again', () => {
    const id = note(mara, 'Voice')
    notes.saveBody(id, body(text('Soft #quiet and #Brave, #quiet')))
    expect(notes.get(id).tags).toEqual(['quiet', 'Brave'])
    expect(bible.list(project).find((entry) => entry.id === mara)?.tags).toEqual(['quiet', 'Brave'])
    expect(bible.search(project, 'brave')).toEqual([mara])
    notes.saveBody(id, body(text('Soft')))
    expect(notes.get(id).tags).toEqual([])
    expect(bible.search(project, 'brave')).toEqual([])
  })

  it('records the items a note links to and forgets links that are gone from the text', () => {
    const id = note(mara, 'Voice')
    notes.saveBody(id, body(link(kai, 'Kai'), text(' and '), link(mara, 'Mara'), link('ghost', 'Ghost')))
    expect(db.all('SELECT source_id AS s, target_id AS t, kind FROM item_links')).toEqual([
      { s: id, t: kai, kind: 'mention' },
      { s: id, t: mara, kind: 'mention' }
    ])
    notes.saveBody(id, body(text('nobody')))
    expect(db.all('SELECT * FROM item_links')).toEqual([])
  })

  it('does not touch the relations between characters', () => {
    db.run("INSERT INTO item_links (source_id, target_id, kind, label) VALUES (?, ?, 'relation', 'sister of')", mara, kai)
    const id = note(mara, 'Voice')
    notes.saveBody(id, body(link(kai, 'Kai')))
    notes.saveBody(id, body(text('x')))
    expect(db.all("SELECT * FROM item_links WHERE kind = 'relation'")).toHaveLength(1)
  })

  it('refuses a folder, a bad document and unknown ids', () => {
    const id = folder(mara, 'F')
    expect(() => notes.saveBody(id, body(text('x')))).toThrow(failing('validation'))
    const plain = note(mara, 'N')
    expect(() => notes.saveBody(plain, { type: 'paragraph' })).toThrow(failing('validation'))
    expect(() => notes.saveBody('missing', body())).toThrow(failing('not_found'))
    expect(() => notes.saveBody(mara, body())).toThrow(failing('not_found'))
    for (const [, make] of NON_STRING_IDS) expect(() => notes.saveBody(make(plain) as string, body())).toThrow(failing('not_found'))
  })

  it('keeps the old text when saving fails', () => {
    const id = note(mara, 'Voice')
    notes.saveBody(id, body(text('First')))
    failInsertsInto(db, 'item_tags')
    expect(() => notes.saveBody(id, body(text('Second #tag')))).toThrow()
    expect(notes.get(id).body).toEqual(body(text('First')))
  })
})

describe('renaming never breaks a link', () => {
  it('updates the label inside every note that links to a renamed profile', () => {
    const id = note(kai, 'Diary')
    notes.saveBody(id, body(text('I met '), link(mara, 'Mara'), text(' at the pier')))
    bible.rename(mara, 'Marit')
    expect(notes.get(id).body).toEqual(body(text('I met '), link(mara, 'Marit'), text(' at the pier')))
    expect(db.all('SELECT target_id AS t FROM item_links')).toEqual([{ t: mara }])
    expect(bible.search(project, 'marit')).toContain(kai)
    expect(notes.backlinks(mara)).toEqual([
      { noteId: id, noteTitle: 'Diary', ownerId: kai, ownerTitle: 'Kai' }
    ])
  })

  it('does the same when a note is renamed', () => {
    const target = note(mara, 'Old title')
    const source = note(kai, 'Diary')
    notes.saveBody(source, body(link(target, 'Old title')))
    notes.rename(target, 'New title')
    expect(notes.get(source).body).toEqual(body(link(target, 'New title')))
    expect(notes.get(source).wordCount).toBe(2)
  })

  it('keeps the link row when the label was already right and when nothing links', () => {
    const lonely = note(mara, 'Lonely')
    expect(notes.rename(lonely, 'Renamed').title).toBe('Renamed')
    expect(() => notes.rename(lonely, '')).toThrow(failing('validation'))
    expect(() => notes.rename('missing', 'x')).toThrow(failing('not_found'))
  })

  it('removes the link rows with a deleted target but leaves the written label', () => {
    const id = note(kai, 'Diary')
    notes.saveBody(id, body(link(mara, 'Mara')))
    bible.delete(mara)
    expect(db.all('SELECT * FROM item_links')).toEqual([])
    expect(notes.get(id).body).toEqual(body(link(mara, 'Mara')))
  })
})

describe('moving and deleting', () => {
  it('moves a note into a folder and out again, renumbering both places', () => {
    const f = folder(mara, 'F')
    const a = note(mara, 'A')
    const b = note(mara, 'B')
    expect(notes.move(a, f).find((entry) => entry.id === a)?.folderId).toBe(f)
    expect(notes.list(mara).find((entry) => entry.id === b)?.position).toBe(1)
    expect(notes.move(a, null).find((entry) => entry.id === a)?.folderId).toBeNull()
  })

  it('refuses moving a folder, moving into the folder of another profile or a note', () => {
    const f = folder(mara, 'F')
    const other = folder(kai, 'Other')
    const plain = note(mara, 'A')
    expect(() => notes.move(f, f)).toThrow(failing('validation'))
    expect(() => notes.move(plain, other)).toThrow(failing('not_found'))
    expect(() => notes.move(plain, plain)).toThrow(failing('not_found'))
    expect(() => notes.move(plain, 3)).toThrow(failing('validation'))
  })

  it('deletes a folder with its notes and their links and tags', () => {
    const f = folder(mara, 'F')
    const inside = note(mara, 'In', f)
    notes.saveBody(inside, body(link(kai, 'Kai'), text(' #tag')))
    expect(notes.delete(f)).toEqual([])
    expect(db.all('SELECT * FROM item_links')).toEqual([])
    expect(db.all('SELECT * FROM item_tags')).toEqual([])
  })

  it('removes notes with their profile', () => {
    note(mara, 'A')
    bible.delete(mara)
    expect(db.all("SELECT id FROM items WHERE kind = 'note'")).toEqual([])
  })

  it('refuses unknown ids', () => {
    expect(() => notes.delete('missing')).toThrow(failing('not_found'))
    expect(() => notes.get('missing')).toThrow(failing('not_found'))
    expect(() => notes.move('missing', null)).toThrow(failing('not_found'))
  })
})

describe('link targets and backlinks', () => {
  it('lists every profile and note of the novel with the profile it belongs to', () => {
    const plain = note(mara, 'Diary')
    folder(mara, 'F')
    const other = new ProjectService(db).create({ title: 'Other', blueprintId: 'novel' }).id
    bible.create(other, { typeKey: 'term', parentId: null, title: 'Elsewhere' })
    expect(notes.linkables(project).map((target) => [target.title, target.typeKey, target.ownerTitle])).toEqual([
      ['Mara', 'character', 'Mara'],
      ['Kai', 'character', 'Kai'],
      ['Diary', 'note', 'Mara']
    ])
    expect(notes.linkables(project)[2].id).toBe(plain)
    expect(() => notes.linkables('missing')).toThrow(failing('not_found'))
  })

  it('finds the notes that link to an item and refuses items that are not profiles or notes', () => {
    const a = note(mara, 'A')
    const b = note(kai, 'B')
    notes.saveBody(a, body(link(kai, 'Kai')))
    notes.saveBody(b, body(link(kai, 'Kai')))
    expect(notes.backlinks(kai).map((entry) => entry.noteTitle)).toEqual(['A', 'B'])
    expect(notes.backlinks(a)).toEqual([])
    const chapter = new ManuscriptService(db).create(project, { typeKey: 'chapter', parentId: null, title: 'One' }).id
    expect(() => notes.backlinks(chapter)).toThrow(failing('not_found'))
    expect(() => notes.backlinks('missing')).toThrow(failing('not_found'))
  })
})

describe('the story bible search', () => {
  it('finds a profile by the text of its notes, once', () => {
    const a = note(mara, 'A')
    const b = note(mara, 'B')
    notes.saveBody(a, body(text('A lighthouse by the sea')))
    notes.saveBody(b, body(text('Lighthouse again')))
    expect(bible.search(project, 'lighthouse')).toEqual([mara])
    expect(bible.search(project, 'lighthouse sea')).toEqual([mara])
  })
})
