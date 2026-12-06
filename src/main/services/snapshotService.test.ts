import { WriterError } from '@shared/ipc'
import type { DocNode } from '@shared/types'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '../db/db'
import { createTestDatabase, failInsertsInto, NON_STRING_IDS } from '../db/testDatabase'
import { LibraryService } from './libraryService'
import { ManuscriptService } from './manuscriptService'
import { ProjectService } from './projectService'
import { SnapshotService } from './snapshotService'

let db: Db
let dispose: () => void
let projects: ProjectService
let manuscript: ManuscriptService
let library: LibraryService
let snapshots: SnapshotService
let project: string
let chapter: string
let clock: number

const doc = (text: string): DocNode => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }]
})

const empty: DocNode = { type: 'doc', content: [{ type: 'paragraph' }] }

const now = () => new Date(Date.UTC(2026, 11, 5, 10, 0, clock++))

const add = (typeKey: 'chapter' | 'scene', title: string) =>
  manuscript.create(project, { typeKey, parentId: null, title }).id

const body = () => manuscript.get(chapter).body

beforeEach(async () => {
  const database = await createTestDatabase()
  db = database.db
  dispose = database.dispose
  clock = 0
  projects = new ProjectService(db)
  manuscript = new ManuscriptService(db, { now })
  library = new LibraryService(db, { now })
  snapshots = new SnapshotService(db, manuscript, { now })
  project = projects.create({ title: 'Story', blueprintId: 'blank' }).id
  chapter = add('chapter', 'Arrival')
})

afterEach(() => dispose())

describe('taking a snapshot', () => {
  it('keeps the stored text under a name, newest first', () => {
    manuscript.saveBody(chapter, doc('The quiet harbour'))
    const first = snapshots.create(chapter, '  Calm  ')
    manuscript.saveBody(chapter, doc('The storm'))
    const second = snapshots.create(chapter, 'عاصفة')
    expect(first).toEqual({
      id: first.id,
      itemId: chapter,
      kind: 'manual',
      name: 'Calm',
      wordCount: 3,
      createdAt: first.createdAt
    })
    expect(snapshots.list(chapter)).toEqual([second, first])
    expect(snapshots.get(first.id)).toEqual({ ...first, body: doc('The quiet harbour') })
    expect(body()).toEqual(doc('The storm'))
  })

  it('keeps an empty page for a text never written', () => {
    const taken = snapshots.create(chapter, 'Blank')
    expect(snapshots.get(taken.id)).toMatchObject({ wordCount: 0, body: empty })
  })

  it('keeps the free writing page too', () => {
    const page = manuscript.freePage(project).id
    manuscript.saveBody(page, doc('Loose words'))
    expect(snapshots.create(page, 'Loose')).toMatchObject({ itemId: page, wordCount: 2 })
  })

  it.each<[string, unknown]>([
    ['nothing', undefined],
    ['a number', 7],
    ['spaces', '   '],
    ['too long', 'x'.repeat(201)],
    ['a null character', 'a\u0000b']
  ])('refuses %s as a name', (_case, name) => {
    expect(() => snapshots.create(chapter, name)).toThrow(
      expect.objectContaining({ code: 'validation' })
    )
    expect(snapshots.list(chapter)).toEqual([])
  })

  it('allows a name of 200 characters', () => {
    expect(snapshots.create(chapter, 'ب'.repeat(200)).name).toHaveLength(200)
  })

  it('refuses a planning card, which holds no text', () => {
    const scene = add('scene', 'Letter')
    expect(() => snapshots.create(scene, 'x')).toThrow(
      expect.objectContaining({ code: 'validation' })
    )
    expect(() => snapshots.list(scene)).toThrow(expect.objectContaining({ code: 'validation' }))
  })

  it.each(NON_STRING_IDS)('treats %s as an unknown id', (_case, junk) => {
    const taken = snapshots.create(chapter, 'x')
    for (const call of [
      () => snapshots.list(junk(chapter) as string),
      () => snapshots.create(junk(chapter) as string, 'x'),
      () => snapshots.get(junk(taken.id) as string),
      () => snapshots.remove(junk(taken.id) as string),
      () => snapshots.restore(junk(taken.id) as string)
    ]) {
      expect(call).toThrow(expect.not.objectContaining({ code: 'internal' }) as unknown as WriterError)
    }
    expect(snapshots.list(chapter)).toEqual([taken])
  })

  it('removes one snapshot', () => {
    const gone = snapshots.create(chapter, 'Gone')
    const kept = snapshots.create(chapter, 'Kept')
    snapshots.remove(gone.id)
    expect(snapshots.list(chapter)).toEqual([kept])
    expect(() => snapshots.get(gone.id)).toThrow(expect.objectContaining({ code: 'not_found' }))
    expect(() => snapshots.remove(gone.id)).toThrow(expect.objectContaining({ code: 'not_found' }))
  })

  it('loses its snapshots with the chapter and with the novel', () => {
    const other = add('chapter', 'Departure')
    snapshots.create(chapter, 'x')
    snapshots.create(other, 'y')
    manuscript.delete(chapter)
    expect(db.all('SELECT name FROM snapshots')).toEqual([{ name: 'y' }])
    projects.delete(project)
    expect(db.all('SELECT name FROM snapshots')).toEqual([])
  })
})

describe('restoring a snapshot', () => {
  it('keeps the current text first, then puts the old text back', () => {
    manuscript.saveBody(chapter, doc('The quiet harbour'))
    const taken = snapshots.create(chapter, 'Calm')
    manuscript.saveBody(chapter, doc('Gone'))
    const restored = snapshots.restore(taken.id)
    expect(body()).toEqual(doc('The quiet harbour'))
    expect(restored.body).toEqual(doc('The quiet harbour'))
    expect(restored.saved).toMatchObject({ wordCount: 3, gained: 0 })
    expect(restored.backup).toMatchObject({ itemId: chapter, kind: 'restore', wordCount: 1 })
    expect(snapshots.get(restored.backup.id).body).toEqual(doc('Gone'))
    expect(snapshots.list(chapter)).toEqual([restored.backup, taken])
    expect(manuscript.get(chapter).wordCount).toBe(3)
  })

  it('counts no words as written', () => {
    manuscript.saveBody(chapter, doc('one two three four'))
    const taken = snapshots.create(chapter, 'Long')
    manuscript.saveBody(chapter, doc('one'))
    const before = library.today().wordsToday
    expect(snapshots.restore(taken.id).saved).toMatchObject({ gained: 0, wordsToday: before })
    expect(library.today().wordsToday).toBe(before)
  })

  it('keeps an empty page as the backup of a text never written', () => {
    const other = add('chapter', 'Departure')
    manuscript.saveBody(other, doc('Elsewhere'))
    const taken = snapshots.create(chapter, 'Blank')
    const restored = snapshots.restore(taken.id)
    expect(snapshots.get(restored.backup.id).body).toEqual(empty)
    db.run('UPDATE items SET body_json = NULL WHERE id = ?', chapter)
    expect(snapshots.get(snapshots.restore(taken.id).backup.id).body).toEqual(empty)
  })

  it('can be undone through the backup', () => {
    manuscript.saveBody(chapter, doc('Old'))
    const taken = snapshots.create(chapter, 'Old')
    manuscript.saveBody(chapter, doc('New words'))
    snapshots.restore(snapshots.restore(taken.id).backup.id)
    expect(body()).toEqual(doc('New words'))
  })

  it.each<[string, () => void]>([
    ['the current text cannot be kept', () => failInsertsInto(db, 'snapshots')],
    [
      'the old text cannot be written',
      () =>
        db.exec(
          "CREATE TRIGGER fail_text BEFORE UPDATE OF body_json ON items BEGIN SELECT RAISE(ABORT, 'forced failure'); END"
        )
    ],
    [
      'a later step fails',
      () =>
        db.exec(
          "CREATE TRIGGER fail_touch BEFORE UPDATE ON projects BEGIN SELECT RAISE(ABORT, 'forced failure'); END"
        )
    ]
  ])('leaves everything unchanged when %s', (_case, sabotage) => {
    manuscript.saveBody(chapter, doc('Old'))
    const taken = snapshots.create(chapter, 'Old')
    manuscript.saveBody(chapter, doc('New words'))
    const state = () => [db.all('SELECT * FROM items'), db.all('SELECT * FROM snapshots')]
    const before = state()
    sabotage()
    expect(() => snapshots.restore(taken.id)).toThrow('forced failure')
    expect(state()).toEqual(before)
  })

  it('changes nothing when the stored snapshot is damaged', () => {
    manuscript.saveBody(chapter, doc('Current'))
    const taken = snapshots.create(chapter, 'x')
    db.run('UPDATE snapshots SET body_json = ? WHERE id = ?', '{"type":"paragraph"}', taken.id)
    expect(() => snapshots.restore(taken.id)).toThrow(expect.objectContaining({ code: 'validation' }))
    expect(body()).toEqual(doc('Current'))
    expect(snapshots.list(chapter)).toHaveLength(1)
  })
})
