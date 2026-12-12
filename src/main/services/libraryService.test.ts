import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '../db/db'
import { createTestDatabase, failInsertsInto } from '../db/testDatabase'
import { NotFoundError } from './errors'
import { LibraryService } from './libraryService'
import { ManuscriptService } from './manuscriptService'
import { ProjectService } from './projectService'
import { jpegOf, pngOf } from './testPictures'

const PNG = pngOf(6, 9)
const JPEG = jpegOf(6, 9)

let db: Db
let dispose: () => void
let time: Date
let projects: ProjectService
let manuscript: ManuscriptService
let library: LibraryService
let novel: string

beforeEach(async () => {
  ;({ db, dispose } = await createTestDatabase())
  time = new Date(2026, 2, 10, 9, 0, 0)
  const now = () => time
  projects = new ProjectService(db, { now })
  manuscript = new ManuscriptService(db, { now })
  library = new LibraryService(db, { now })
  novel = projects.create({ title: 'Story', blueprintId: 'novel' }).id
})

afterEach(() => dispose())

const text = (words: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: words ? [{ type: 'text', text: words }] : [] }]
})
const chapter = (title: string) =>
  manuscript.create(novel, { typeKey: 'chapter', parentId: null, title }).id
const only = () => library.overview().novels[0]
const later = (days: number) => {
  time = new Date(time.getFullYear(), time.getMonth(), time.getDate() + days, 9)
}

describe('the library overview', () => {
  it('describes a novel nobody has started', () => {
    expect(library.overview()).toMatchObject({ today: '2026-03-10', wordsToday: 0, streak: 0, best: 0 })
    expect(only()).toMatchObject({
      id: novel,
      title: 'Story',
      genre: '',
      period: '',
      targetWords: 0,
      deadline: '',
      pageSize: 'a4',
      words: 0,
      chapters: 0,
      continueAt: null,
      cover: null
    })
  })

  it('totals chapter words only', () => {
    manuscript.saveBody(chapter('One'), text('a b c'))
    manuscript.saveBody(manuscript.freePage(novel).id, text('d e'))
    manuscript.create(novel, { typeKey: 'event', parentId: null, title: 'Event' })
    expect(only()).toMatchObject({ words: 3, chapters: 1 })
  })

  it('continues at the chapter last written, numbered by its place', () => {
    const first = chapter('One')
    const second = chapter('Two')
    manuscript.saveBody(second, text('a'))
    manuscript.saveBody(first, text('b'))
    later(0)
    manuscript.update(second, { synopsis: 'renamed later' })
    expect(only().continueAt).toEqual({ id: first, title: 'One', number: 1 })
    manuscript.move(first, null, 1)
    expect(only().continueAt).toEqual({ id: first, title: 'One', number: 2 })
  })

  it('falls back to the first chapter when the last written one is gone', () => {
    const first = chapter('One')
    const second = chapter('Two')
    manuscript.saveBody(second, text('a'))
    manuscript.delete(second)
    expect(only().continueAt).toEqual({ id: first, title: 'One', number: 1 })
  })
})

describe('words written each day', () => {
  it('adds what each save gains and never subtracts', () => {
    const id = chapter('One')
    manuscript.saveBody(id, text('a b c'))
    manuscript.saveBody(id, text('a'))
    manuscript.saveBody(id, text('a b'))
    expect(library.overview().wordsToday).toBe(4)
  })

  it('counts free writing once, also after it becomes a chapter', () => {
    manuscript.saveBody(manuscript.freePage(novel).id, text('a b'))
    manuscript.makeChapter(novel, 'One')
    expect(library.overview().wordsToday).toBe(2)
    expect(only()).toMatchObject({ words: 2 })
  })

  it('starts a new count each day and follows the streak', () => {
    const id = chapter('One')
    manuscript.saveBody(id, text('a'))
    later(1)
    expect(library.overview()).toMatchObject({ wordsToday: 0, streak: 1, best: 1 })
    manuscript.saveBody(id, text('a b'))
    expect(library.overview()).toMatchObject({ today: '2026-03-11', wordsToday: 1, streak: 2, best: 2 })
    later(2)
    expect(library.overview()).toMatchObject({ streak: 0, best: 2 })
  })

  it('keeps the history of a deleted novel', () => {
    manuscript.saveBody(chapter('One'), text('a b'))
    projects.delete(novel)
    expect(library.overview()).toMatchObject({ wordsToday: 2, streak: 1, novels: [] })
  })

  it('saves nothing when the count cannot be stored', () => {
    const id = chapter('One')
    failInsertsInto(db, 'writing_days')
    expect(() => manuscript.saveBody(id, text('a'))).toThrow('forced failure')
    expect(manuscript.get(id)).toMatchObject({ wordCount: 0, body: null })
  })
})

describe('today for the writing page', () => {
  it('gives the words of today and the daily goal', () => {
    expect(library.today()).toEqual({ wordsToday: 0, dailyGoal: 0 })
    library.setWriter({ dailyGoal: 500 })
    manuscript.saveBody(chapter('One'), text('a b'))
    expect(library.today()).toEqual({ wordsToday: 2, dailyGoal: 500 })
    later(1)
    expect(library.today()).toEqual({ wordsToday: 0, dailyGoal: 500 })
  })
})

describe('editing a novel', () => {
  it('stores its details and moves it to the front', () => {
    later(1)
    projects.create({ title: 'Newer', blueprintId: 'novel' })
    later(1)
    const saved = library.update(novel, {
      title: '  Salt  ',
      genre: 'Literary',
      period: '1880s',
      targetWords: 80000,
      deadline: '2026-05-01',
      summary: 'A harbour.'
    })
    expect(saved).toMatchObject({
      title: 'Salt',
      genre: 'Literary',
      period: '1880s',
      targetWords: 80000,
      deadline: '2026-05-01',
      summary: 'A harbour.'
    })
    expect(library.overview().novels.map((entry) => entry.title)).toEqual(['Salt', 'Newer'])
    expect(library.update(novel, { deadline: '' })).toMatchObject({ deadline: '', genre: 'Literary' })
  })

  it.each<[string, unknown]>([
    ['a list', []],
    ['an unknown field', { colour: 'red' }],
    ['an empty title', { title: ' ' }],
    ['a long genre', { genre: 'g'.repeat(101) }],
    ['a long summary', { summary: 's'.repeat(2001) }],
    ['a negative target', { targetWords: -1 }],
    ['a fractional target', { targetWords: 1.5 }],
    ['a target as text', { targetWords: '5' }],
    ['a huge target', { targetWords: 10_000_001 }],
    ['an impossible day', { deadline: '2026-02-30' }],
    ['an unknown page size', { pageSize: 'a5' }],
    ['a page size as a number', { pageSize: 4 }],
    ['a null character', { period: 'a\u0000' }]
  ])('refuses %s and changes nothing', (_name, patch) => {
    const before = only()
    expect(() => library.update(novel, patch)).toThrow()
    expect(only()).toEqual(before)
  })

  it('switches between A4 and Letter', () => {
    expect(library.update(novel, { pageSize: 'letter' }).pageSize).toBe('letter')
    expect(only().pageSize).toBe('letter')
    expect(library.update(novel, { pageSize: 'a4' }).pageSize).toBe('a4')
  })

  it('refuses an unknown novel', () => {
    expect(() => library.update('11111111-1111-4111-8111-111111111111', {})).toThrow(NotFoundError)
  })
})

describe('covers', () => {
  const stored = () => db.get<{ n: number }>('SELECT count(*) AS n FROM assets')!.n

  it('stores, replaces and removes a picture', () => {
    expect(library.setCover(novel, PNG).cover).toBe(`data:image/png;base64,${Buffer.from(PNG).toString('base64')}`)
    expect(library.setCover(novel, JPEG).cover).toMatch(/^data:image\/jpeg;base64,/)
    expect(stored()).toBe(1)
    expect(library.setCover(novel, null).cover).toBeNull()
    expect(stored()).toBe(0)
  })

  it('goes with its novel', () => {
    library.setCover(novel, PNG)
    projects.delete(novel)
    expect(stored()).toBe(0)
  })

  it('keeps what the preparer returns', () => {
    const shrinking = new LibraryService(db, { prepareImage: () => JPEG })
    expect(shrinking.setCover(novel, PNG).cover).toMatch(/^data:image\/jpeg/)
  })

  it.each<[string, unknown]>([
    ['text', 'picture'],
    ['an empty file', new Uint8Array()],
    ['another kind of file', new Uint8Array([1, 2, 3, 4])],
    ['a file above 10 MB', new Uint8Array(10 * 1024 * 1024 + 1)]
  ])('refuses %s', (_name, bytes) => {
    expect(() => library.setCover(novel, bytes)).toThrow()
    expect(stored()).toBe(0)
  })

  it('refuses a picture the preparer cannot read', () => {
    const failing = new LibraryService(db, { prepareImage: () => null })
    expect(() => failing.setCover(novel, PNG)).toThrow('picture')
  })
})

describe('the writer', () => {
  const stored = () => db.get<{ n: number }>("SELECT count(*) AS n FROM assets WHERE kind = 'photo'")!.n

  it('starts unnamed and with no goal', () => {
    expect(library.writer()).toEqual({ name: '', dailyGoal: 0 })
  })

  it('leaves a profile photo from an earlier build untouched', () => {
    db.run(
      "INSERT INTO assets (id, project_id, kind, mime, bytes, created_at) VALUES ('old', NULL, 'photo', 'image/png', ?, '2026-11-20T10:00:00.000Z')",
      PNG
    )
    expect(library.setWriter({ name: 'Sara' })).toEqual({ name: 'Sara', dailyGoal: 0 })
    expect(library.overview().writer).toEqual({ name: 'Sara', dailyGoal: 0 })
    projects.delete(novel)
    expect(stored()).toBe(1)
  })
})
