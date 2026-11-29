import type { DocNode, ManuscriptItem, ManuscriptType } from '@shared/types'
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
      direction: 'ltr',
      wordCount: 0,
      createdAt: result.items[0].createdAt,
      updatedAt: result.items[0].createdAt
    })
    expect(manuscript.get(result.id).body).toBeNull()
  })

  it('lists items in reading order', () => {
    const part = add('part', 'P1')
    const loose = add('chapter', 'Loose')
    const inside = add('chapter', 'C1', part)
    add('scene', 'S2', inside)
    add('scene', 'S1', loose)
    add('chapter', 'C2', part)
    expect(outline()).toEqual(['P1@0', 'P1/C1@0', 'C1/S2@0', 'P1/C2@1', 'Loose@1', 'Loose/S1@0'])
  })

  it('takes the direction of the parent, or of the project language', () => {
    const chapter = add('chapter', 'C')
    manuscript.update(chapter, { direction: 'rtl' })
    expect(manuscript.get(add('scene', 'S', chapter)).direction).toBe('rtl')
    db.run("UPDATE projects SET language = 'ar' WHERE id = ?", project)
    expect(manuscript.get(add('chapter', 'عربي')).direction).toBe('rtl')
  })

  it.each<[ManuscriptType, ManuscriptType | null]>([
    ['part', 'part'],
    ['part', 'chapter'],
    ['chapter', 'chapter'],
    ['chapter', 'scene'],
    ['scene', null],
    ['scene', 'part'],
    ['scene', 'scene']
  ])('refuses a %s inside %s', (type, parentType) => {
    let parent: string | null = null
    if (parentType === 'part') parent = add('part', 'P')
    if (parentType === 'chapter') parent = add('chapter', 'C')
    if (parentType === 'scene') parent = add('scene', 'S', add('chapter', 'C'))
    const before = manuscript.list(project).length
    expect(() => add(type, 'X', parent)).toThrow(failing('validation'))
    expect(manuscript.list(project)).toHaveLength(before)
  })

  it('refuses a parent from another project', () => {
    const other = projects.create({ title: 'Other', blueprintId: 'blank' }).id
    const foreign = manuscript.create(other, { typeKey: 'part', parentId: null, title: 'F' }).id
    expect(() => add('chapter', 'X', foreign)).toThrow(failing('not_found'))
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
      manuscript.create('missing', { typeKey: 'part', parentId: null, title: 'P' })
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
    ['a huge synopsis', { synopsis: 'a'.repeat(5001) }],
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
    expect(saved).toEqual({ wordCount: 5, updatedAt: manuscript.get(id).updatedAt })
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

  it('refuses text for a part', () => {
    expect(() => manuscript.saveBody(add('part', 'P'), body('x'))).toThrow(failing('validation'))
  })
})

describe('moving', () => {
  let part: string
  let one: string
  let two: string
  let three: string

  beforeEach(() => {
    part = add('part', 'P')
    one = add('chapter', '1')
    two = add('chapter', '2')
    three = add('chapter', '3')
  })

  it('reorders among siblings and keeps positions without gaps', () => {
    manuscript.move(three, null, 1)
    expect(outline()).toEqual(['P@0', '3@1', '1@2', '2@3'])
    manuscript.move(three, null, 99)
    expect(outline()).toEqual(['P@0', '1@1', '2@2', '3@3'])
  })

  it('nests and un-nests, closing the gap left behind', () => {
    manuscript.move(one, part, 0)
    manuscript.move(two, part, 0)
    expect(outline()).toEqual(['P@0', 'P/2@0', 'P/1@1', '3@1'])
    const items = manuscript.move(two, null, 0)
    expect(items.map((item: ManuscriptItem) => item.title)).toEqual(['2', 'P', '1', '3'])
    expect(outline()).toEqual(['2@0', 'P@1', 'P/1@0', '3@2'])
  })

  it.each<[string, () => [string, unknown, unknown]]>([
    ['a part inside a chapter', () => [part, one, 0]],
    ['a chapter inside itself', () => [one, one, 0]],
    ['a negative place', () => [one, null, -1]],
    ['a fractional place', () => [one, null, 0.5]],
    ['a missing place', () => [one, null, undefined]]
  ])('refuses %s', (_name, args) => {
    const [id, parent, index] = args()
    const before = outline()
    expect(() => manuscript.move(id, parent, index)).toThrow(failing('validation'))
    expect(outline()).toEqual(before)
  })
})

describe('deleting', () => {
  it('removes the whole branch and closes the gap', () => {
    const part = add('part', 'P')
    const chapter = add('chapter', 'C', part)
    const scene = add('scene', 'S', chapter)
    manuscript.saveBody(scene, body('lantern'))
    add('chapter', 'After')
    expect(manuscript.delete(part).map((item) => item.title)).toEqual(['After'])
    expect(outline()).toEqual(['After@0'])
    expect(found('lantern')).toEqual([])
  })

  it('removes everything when the project goes', () => {
    manuscript.saveBody(add('scene', 'S', add('chapter', 'C', add('part', 'P'))), body('lantern'))
    projects.delete(project)
    expect(db.all('SELECT id FROM items')).toEqual([])
    expect(db.all('SELECT rowid FROM items_fts')).toEqual([])
  })
})
