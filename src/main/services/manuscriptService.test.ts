import type { DocNode, ManuscriptType } from '@shared/types'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '../db/db'
import { createTestDatabase, failInsertsInto, NON_STRING_IDS } from '../db/testDatabase'
import { ItemsRepo } from '../repos/itemsRepo'
import { ManuscriptService } from './manuscriptService'
import { ProjectService } from './projectService'

let db: Db
let dispose: () => void
let projects: ProjectService
let manuscript: ManuscriptService
let search: ItemsRepo
let clock: number
let project: string

beforeEach(async () => {
  const database = await createTestDatabase()
  db = database.db
  dispose = database.dispose
  clock = 0
  const now = () => new Date(Date.UTC(2026, 10, 29, 12, 0, clock++))
  projects = new ProjectService(db, { now })
  manuscript = new ManuscriptService(db, { now })
  search = new ItemsRepo(db)
  project = projects.create({ title: 'Book', blueprintId: 'novel' }).id
})

afterEach(() => dispose())

function add(typeKey: ManuscriptType, title: string, parentId: string | null = null): string {
  return manuscript.create(project, { typeKey, parentId, title }).id
}

function outline(): string[] {
  const items = manuscript.list(project)
  return items.map((item) => {
    const parent = items.find((other) => other.id === item.parentId)
    return `${parent ? `${parent.title}/` : ''}${item.title}@${item.position}`
  })
}

const body = (...lines: string[]): DocNode => ({
  type: 'doc',
  content: lines.map((line) => ({ type: 'paragraph', content: [{ type: 'text', text: line }] }))
})

const found = (query: string) => search.search(project, query)

const failing = (code: 'validation' | 'not_found') => expect.objectContaining({ code })

describe('creating', () => {
  it('returns the new item and the whole manuscript', () => {
    const result = manuscript.create(project, { typeKey: 'chapter', parentId: null, title: '  One  ' })
    expect(result.items).toHaveLength(1)
    expect(result.items[0]).toEqual({
      id: result.id,
      projectId: project,
      typeKey: 'chapter',
      parentId: null,
      position: 0,
      title: 'One',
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
      boardY: null,
      direction: 'ltr',
      wordCount: 0,
      createdAt: result.items[0].createdAt,
      updatedAt: result.items[0].createdAt
    })
    expect(manuscript.get(result.id).body).toBeNull()
  })

  it('lists labels with their scene cards in order', () => {
    const first = add('scenegroup', 'G1')
    const second = add('scenegroup', 'G2')
    add('scene', 'S2', second)
    add('scene', 'S1', first)
    expect(outline()).toEqual(['G1@0', 'G1/S1@0', 'G2@1', 'G2/S2@0'])
  })

  it('takes the direction of the parent, or of the project language', () => {
    const group = add('scenegroup', 'G')
    manuscript.update(group, { direction: 'rtl' })
    expect(manuscript.get(add('scene', 'S', group)).direction).toBe('rtl')
    db.run("UPDATE projects SET language = 'ar' WHERE id = ?", project)
    expect(manuscript.get(add('chapter', 'عربي')).direction).toBe('rtl')
  })

  it.each<[ManuscriptType, ManuscriptType | null]>([
    ['chapter', 'chapter'],
    ['chapter', 'scenegroup'],
    ['scene', 'chapter'],
    ['scene', 'scene'],
    ['event', 'scenegroup'],
    ['scenegroup', 'scenegroup']
  ])('refuses a %s inside %s', (type, parentType) => {
    let parent: string | null = null
    if (parentType) parent = add(parentType, 'P')
    const before = manuscript.list(project).length
    expect(() => add(type, 'X', parent)).toThrow(failing('validation'))
    expect(manuscript.list(project)).toHaveLength(before)
  })

  it.each(['part', 'freewrite'])('refuses to create a %s', (typeKey) => {
    expect(() => manuscript.create(project, { typeKey, parentId: null, title: 'T' })).toThrow(
      failing('validation')
    )
  })

  it('refuses a parent from another project', () => {
    const other = projects.create({ title: 'Other', blueprintId: 'blank' }).id
    const foreign = manuscript.create(other, { typeKey: 'scenegroup', parentId: null, title: 'F' }).id
    expect(() => add('scene', 'X', foreign)).toThrow(failing('not_found'))
  })

  it.each<[string, unknown]>([
    ['nothing', undefined],
    ['text', 'chapter'],
    ['an unknown type', { typeKey: 'poem', parentId: null, title: 'T' }],
    ['an empty title', { typeKey: 'chapter', parentId: null, title: ' ' }],
    ['a numeric parent', { typeKey: 'chapter', parentId: 7, title: 'T' }]
  ])('refuses %s as input', (_name, input) => {
    expect(() => manuscript.create(project, input)).toThrow()
    expect(manuscript.list(project)).toEqual([])
  })

  it('refuses an unknown project', () => {
    expect(() => manuscript.list('missing')).toThrow(failing('not_found'))
    expect(() =>
      manuscript.create('missing', { typeKey: 'chapter', parentId: null, title: 'P' })
    ).toThrow(failing('not_found'))
  })

  it('moves the project up in the library', () => {
    const before = projects.get(project).updatedAt
    add('chapter', 'C')
    expect(projects.get(project).updatedAt > before).toBe(true)
  })

  it('leaves nothing behind when writing fails', () => {
    failInsertsInto(db, 'items')
    const before = projects.get(project).updatedAt
    expect(() => add('chapter', 'C')).toThrow('forced failure')
    expect(projects.get(project).updatedAt).toBe(before)
  })
})

describe('updating', () => {
  it('changes only the given fields', () => {
    const id = add('chapter', 'C')
    manuscript.update(id, { synopsis: 'ملخص', purpose: 'Setup' })
    const changed = manuscript.update(id, { status: 'final', emotionalGoal: 'Dread', title: 'New' })
    expect(changed).toMatchObject({
      title: 'New',
      status: 'final',
      synopsis: 'ملخص',
      purpose: 'Setup',
      emotionalGoal: 'Dread',
      direction: 'ltr'
    })
    expect(manuscript.list(project)[0]).toEqual(changed)
    expect(found('new')).toEqual([id])
  })

  it.each<[string, unknown]>([
    ['nothing', null],
    ['an unknown field', { wordCount: 9 }],
    ['an unknown status', { status: 'done' }],
    ['a numeric synopsis', { synopsis: 1 }],
    ['a huge synopsis', { synopsis: 'a'.repeat(20001) }],
    ['a huge purpose', { purpose: 'a'.repeat(2001) }],
    ['an unknown direction', { direction: 'up' }],
    ['an empty title', { title: '' }]
  ])('refuses %s', (_name, patch) => {
    const id = add('chapter', 'C')
    const before = manuscript.get(id)
    expect(() => manuscript.update(id, patch)).toThrow(failing('validation'))
    expect(manuscript.get(id)).toEqual(before)
  })

  it.each(NON_STRING_IDS)('reports %s as an unknown item', (_name, bad) => {
    const id = add('chapter', 'C')
    const given = bad(id) as string
    for (const call of [
      () => manuscript.get(given),
      () => manuscript.update(given, { title: 'x' }),
      () => manuscript.move(given, null, 0),
      () => manuscript.saveBody(given, body('x')),
      () => manuscript.delete(given)
    ]) {
      expect(call).toThrow(failing('not_found'))
    }
    expect(manuscript.list(project)).toHaveLength(1)
  })
})

describe('saving text', () => {
  it('stores the document, counts words and indexes the text', () => {
    const id = add('chapter', 'C')
    const text = body('The lantern swung.', 'قَالَ الكَاتِبُ')
    const saved = manuscript.saveBody(id, text)
    expect(saved).toEqual({
      wordCount: 5,
      updatedAt: manuscript.get(id).updatedAt,
      gained: 5,
      wordsToday: 5,
      sprintWords: null
    })
    expect(manuscript.get(id).body).toEqual(text)
    expect(db.get<{ body_text: string }>('SELECT body_text FROM items WHERE id = ?', id)!.body_text).toBe(
      'The lantern swung.\nقَالَ الكَاتِبُ'
    )
    expect(found('lant')).toEqual([id])
    expect(found('الكاتب')).toEqual([id])
    expect(found('قال')).toEqual([id])
  })

  it('forgets words that were removed, in both languages', () => {
    const id = add('chapter', 'C')
    manuscript.saveBody(id, body('lantern الفانوس'))
    manuscript.saveBody(id, body('candle شمعة'))
    expect(found('lantern')).toEqual([])
    expect(found('الفانوس')).toEqual([])
    expect(found('candle')).toEqual([id])
    expect(found('شمعة')).toEqual([id])
    manuscript.delete(id)
    expect(found('candle')).toEqual([])
    expect(found('شمعة')).toEqual([])
  })

  it('searches one project and ignores queries without words', () => {
    const other = projects.create({ title: 'Other', blueprintId: 'blank' }).id
    manuscript.create(other, { typeKey: 'chapter', parentId: null, title: 'Lantern' })
    const mine = add('chapter', 'Lantern')
    expect(found('lantern')).toEqual([mine])
    expect(found('"')).toEqual([])
    expect(found('AND OR NOT')).toEqual([])
  })

  it.each<[string, unknown]>([
    ['nothing', undefined],
    ['text', 'hello'],
    ['a node that is not a document', { type: 'paragraph' }],
    ['a child without a type', { type: 'doc', content: [{}] }],
    ['content that is not a list', { type: 'doc', content: {} }],
    ['text that is not text', { type: 'doc', content: [{ type: 'text', text: 5 }] }]
  ])('refuses %s and keeps the old text', (_name, value) => {
    const id = add('chapter', 'C')
    manuscript.saveBody(id, body('kept'))
    expect(() => manuscript.saveBody(id, value)).toThrow(failing('validation'))
    expect(manuscript.get(id).body).toEqual(body('kept'))
  })

  it('refuses absurdly deep or large documents', () => {
    const id = add('chapter', 'C')
    let deep: DocNode = { type: 'paragraph' }
    for (let level = 0; level < 200; level += 1) deep = { type: 'blockquote', content: [deep] }
    expect(() => manuscript.saveBody(id, { type: 'doc', content: [deep] })).toThrow('deep')
    expect(() => manuscript.saveBody(id, body('a'.repeat(10_000_001)))).toThrow('large')
  })

  it('refuses a document that repeats the same part endlessly', () => {
    const id = add('chapter', 'C')
    let shared: DocNode = { type: 'paragraph' }
    for (let level = 0; level < 90; level += 1) shared = { type: 'blockquote', content: [shared, shared] }
    expect(() => manuscript.saveBody(id, { type: 'doc', content: [shared] })).toThrow(failing('validation'))
  })

  it.each<[string, () => Record<string, unknown>]>([
    ['a loop', () => {
      const attrs: Record<string, unknown> = {}
      attrs.self = attrs
      return attrs
    }],
    ['a huge whole number', () => ({ size: 1n })]
  ])('refuses attributes holding %s', (_name, attrs) => {
    const id = add('chapter', 'C')
    const value = { type: 'doc', content: [{ type: 'paragraph', attrs: attrs() }] }
    expect(() => manuscript.saveBody(id, value)).toThrow(failing('validation'))
  })

  it('refuses a title containing a null character', () => {
    expect(() => add('chapter', 'ab\u0000cd')).toThrow(failing('validation'))
  })

  it('refuses text for a scene card', () => {
    const scene = add('scene', 'S', add('scenegroup', 'G'))
    expect(() => manuscript.saveBody(scene, body('x'))).toThrow(failing('validation'))
  })
})

describe('words gained by a save', () => {
  it('reports what the save added and the total of the day', () => {
    const id = add('chapter', 'C')
    expect(manuscript.saveBody(id, body('one two three'))).toMatchObject({ gained: 3, wordsToday: 3 })
    expect(manuscript.saveBody(id, body('one two three four'))).toMatchObject({ gained: 1, wordsToday: 4 })
    expect(manuscript.saveBody(id, body('one two three four'))).toMatchObject({ gained: 0, wordsToday: 4 })
  })

  it('never lowers today when words are deleted', () => {
    const id = add('chapter', 'C')
    manuscript.saveBody(id, body('one two three'))
    expect(manuscript.saveBody(id, { type: 'doc' })).toMatchObject({ wordCount: 0, gained: 0, wordsToday: 3 })
    expect(manuscript.saveBody(id, body('again'))).toMatchObject({ gained: 1, wordsToday: 4 })
  })

  it('totals today across every novel and free writing', () => {
    manuscript.saveBody(add('chapter', 'C'), body('one two'))
    const other = projects.create({ title: 'Other', blueprintId: 'blank' }).id
    const page = manuscript.freePage(other)
    expect(manuscript.saveBody(page.id, body('three'))).toMatchObject({ gained: 1, wordsToday: 3 })
  })

  it('counts nothing twice when free writing becomes a chapter', () => {
    const page = manuscript.freePage(project)
    manuscript.saveBody(page.id, body('loose thoughts'))
    const { id } = manuscript.makeChapter(project, 'C')
    expect(manuscript.saveBody(id, body('loose thoughts'))).toMatchObject({ gained: 0, wordsToday: 2 })
  })
})

describe('moving', () => {
  let one: string
  let two: string
  let three: string

  beforeEach(() => {
    one = add('chapter', '1')
    two = add('chapter', '2')
    three = add('chapter', '3')
  })

  it('reorders among siblings and keeps positions without gaps', () => {
    manuscript.move(three, null, 0)
    expect(outline()).toEqual(['3@0', '1@1', '2@2'])
    manuscript.move(three, null, 99)
    expect(outline()).toEqual(['1@0', '2@1', '3@2'])
  })

  it('moves a scene card into a label, closing the gap left behind', () => {
    const group = add('scenegroup', 'G')
    const first = add('scene', 'A', group)
    add('scene', 'B', group)
    const loose = add('scene', 'L')
    manuscript.move(first, null, 99)
    manuscript.move(loose, group, 0)
    expect(outline()).toEqual(['1@0', '2@1', '3@2', 'G@3', 'G/L@0', 'G/B@1', 'A@4'])
  })

  it.each<[string, () => [string, unknown, unknown]]>([
    ['a chapter inside a chapter', () => [two, one, 0]],
    ['a chapter inside itself', () => [one, one, 0]],
    ['a negative place', () => [three, null, -1]],
    ['a fractional place', () => [one, null, 0.5]],
    ['a missing place', () => [one, null, undefined]]
  ])('refuses %s', (_name, args) => {
    const [id, parent, index] = args()
    const before = outline()
    expect(() => manuscript.move(id, parent, index)).toThrow(failing('validation'))
    expect(outline()).toEqual(before)
  })
})

describe('scene cards', () => {
  const ids = (...titles: string[]) =>
    titles.map((title) => manuscript.list(project).find((item) => item.title === title)!.id)

  it('groups free scenes that follow each other, in their place', () => {
    add('scene', 'A')
    add('chapter', 'C')
    add('scene', 'B')
    add('event', 'E')
    add('scene', 'D')
    add('scene', 'F')
    manuscript.groupScenes(project, ids('D', 'B'), 'Act')
    expect(outline()).toEqual(['A@0', 'C@1', 'Act@2', 'Act/B@0', 'Act/D@1', 'E@3', 'F@4'])
  })

  it('removes a label and keeps its scenes where it was', () => {
    add('scene', 'A')
    const group = add('scenegroup', 'G')
    add('scene', 'B', group)
    add('scene', 'D', group)
    add('scene', 'F')
    manuscript.ungroup(group)
    expect(outline()).toEqual(['A@0', 'B@1', 'D@2', 'F@3'])
  })

  it('refuses to group scenes that are apart, grouped or unknown', () => {
    add('scene', 'A')
    add('scene', 'B')
    add('scene', 'D')
    const group = add('scenegroup', 'G')
    add('scene', 'H', group)
    const before = outline()
    for (const chosen of [ids('A', 'D'), ids('H'), ids('G'), ['missing'], [], 'A']) {
      expect(() => manuscript.groupScenes(project, chosen, 'Act')).toThrow(failing('validation'))
    }
    expect(() => manuscript.ungroup(ids('A')[0])).toThrow(failing('validation'))
    expect(outline()).toEqual(before)
  })

  it('keeps a place on the board and refuses places off it', () => {
    const event = add('event', 'E')
    manuscript.update(event, { boardX: 120, boardY: 0 })
    expect(manuscript.get(event)).toMatchObject({ boardX: 120, boardY: 0 })
    manuscript.update(event, { boardX: null })
    expect(manuscript.get(event).boardX).toBeNull()
    for (const boardX of [-1, 1.5, 20001, '3', Number.NaN]) {
      expect(() => manuscript.update(event, { boardX })).toThrow(failing('validation'))
    }
  })

  it('keeps the planning fields of a card', () => {
    const scene = add('scene', 'S')
    const patch = {
      heading: 'The harbour',
      characters: 'Mara',
      place: 'Docks',
      time: 'Night',
      goal: 'Find him',
      conflict: 'Fog',
      outcome: 'Lost',
      readiness: 'written',
      colour: 'violet'
    }
    manuscript.update(scene, patch)
    expect(manuscript.get(scene)).toMatchObject(patch)
  })

  it.each<[string, unknown]>([
    ['an unknown status', { readiness: 'done' }],
    ['an unknown colour', { colour: '#fff' }],
    ['a heading that is too long', { heading: 'x'.repeat(201) }],
    ['a goal that is not text', { goal: 7 }]
  ])('refuses %s', (_name, patch) => {
    const scene = add('scene', 'S')
    expect(() => manuscript.update(scene, patch)).toThrow(failing('validation'))
  })
})

describe('deleting', () => {
  it('removes a label with its scene cards and closes the gap', () => {
    const group = add('scenegroup', 'G')
    manuscript.update(add('scene', 'S', group), { synopsis: 'plan' })
    const chapter = add('chapter', 'After')
    manuscript.saveBody(chapter, body('lantern'))
    expect(manuscript.delete(group).map((item) => item.title)).toEqual(['After'])
    expect(outline()).toEqual(['After@0'])
    expect(found('lantern')).toHaveLength(1)
  })

  it('removes everything when the project goes', () => {
    const chapter = add('chapter', 'C')
    manuscript.saveBody(chapter, body('lantern'))
    add('scene', 'S', add('scenegroup', 'G'))
    manuscript.saveBody(manuscript.freePage(project).id, body('stray'))
    projects.delete(project)
    expect(db.all('SELECT id FROM items')).toEqual([])
    expect(db.all('SELECT rowid FROM items_fts')).toEqual([])
  })
})

describe('free writing', () => {
  it('keeps one page for each project, outside the manuscript', () => {
    const page = manuscript.freePage(project)
    expect(page).toMatchObject({ typeKey: 'freewrite', body: null, direction: 'ltr' })
    manuscript.saveBody(page.id, body('loose thoughts'))
    expect(manuscript.freePage(project)).toMatchObject({ id: page.id, wordCount: 2 })
    expect(manuscript.list(project)).toEqual([])
    db.run("UPDATE projects SET language = 'ar' WHERE id = ?", project)
    const other = projects.create({ title: 'Other', blueprintId: 'blank' }).id
    expect(manuscript.freePage(other).id).not.toBe(page.id)
  })

  it('cannot be moved or deleted', () => {
    const { id } = manuscript.freePage(project)
    expect(() => manuscript.move(id, null, 0)).toThrow(failing('validation'))
    expect(() => manuscript.delete(id)).toThrow(failing('validation'))
  })

  it('turns into a new chapter at the end and starts empty again', () => {
    add('chapter', 'First')
    const page = manuscript.freePage(project)
    manuscript.update(page.id, { direction: 'rtl' })
    manuscript.saveBody(page.id, body('loose thoughts'))
    const { id, items } = manuscript.makeChapter(project, '  Second  ')
    expect(items.map((item) => item.title)).toEqual(['First', 'Second'])
    expect(manuscript.get(id)).toMatchObject({ body: body('loose thoughts'), wordCount: 2, direction: 'rtl' })
    expect(manuscript.freePage(project)).toMatchObject({ id: page.id, wordCount: 0 })
    expect(found('loose')).toEqual([id])
  })

  it('refuses to make a chapter from an empty page or without a title', () => {
    expect(() => manuscript.makeChapter(project, 'C')).toThrow(failing('validation'))
    const page = manuscript.freePage(project)
    expect(() => manuscript.makeChapter(project, 'C')).toThrow(failing('validation'))
    manuscript.saveBody(page.id, body('text'))
    expect(() => manuscript.makeChapter(project, ' ')).toThrow(failing('validation'))
    expect(manuscript.list(project)).toEqual([])
    expect(manuscript.freePage(project).wordCount).toBe(1)
  })

  it('keeps the page and adds nothing when making the chapter fails', () => {
    const page = manuscript.freePage(project)
    manuscript.saveBody(page.id, body('text'))
    failInsertsInto(db, 'items')
    expect(() => manuscript.makeChapter(project, 'C')).toThrow('forced failure')
    expect(manuscript.list(project)).toEqual([])
    expect(manuscript.get(page.id).wordCount).toBe(1)
  })
})
