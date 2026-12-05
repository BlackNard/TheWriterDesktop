import { getBlueprint } from '@shared/blueprints'
import { ValidationError } from '@shared/validation'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '../db/db'
import { createTestDatabase, failInsertsInto, NON_STRING_IDS } from '../db/testDatabase'
import { SettingsRepo } from '../repos/settingsRepo'
import { NotFoundError } from './errors'
import { ProjectService } from './projectService'

let db: Db
let dispose: () => void

beforeEach(async () => {
  ;({ db, dispose } = await createTestDatabase())
})

afterEach(() => dispose())

const TABLES = ['projects', 'entity_types', 'workspaces'] as const

function rowCounts(): number[] {
  return TABLES.map((table) => db.get<{ total: number }>(`SELECT count(*) AS total FROM ${table}`)!.total)
}

function entityTypeKeys(projectId: string): string[] {
  return db
    .all<{ key: string }>('SELECT key FROM entity_types WHERE project_id = ? ORDER BY rowid', projectId)
    .map((row) => row.key)
}

function storedLayout(projectId: string): unknown {
  const row = db.get<{ layout: string }>('SELECT layout FROM workspaces WHERE project_id = ?', projectId)
  return row && JSON.parse(row.layout)
}

function clock(...times: string[]): () => Date {
  let next = 0
  return () => new Date(times[next++])
}

describe('ProjectService create', () => {
  it('stores the five entity types and the four section layout of a novel', () => {
    const project = new ProjectService(db).create({ title: 'Novel', blueprintId: 'novel' })

    expect(entityTypeKeys(project.id)).toEqual(['character', 'world', 'location', 'event', 'term'])
    expect(storedLayout(project.id)).toEqual(getBlueprint('novel').layout)
    expect(getBlueprint('novel').layout.modules).toHaveLength(4)
  })

  it('stores each entity type definition', () => {
    const project = new ProjectService(db).create({ title: 'Novel', blueprintId: 'novel' })

    const location = db.get(
      'SELECT label_key, icon, parent_key, fields FROM entity_types WHERE project_id = ? AND key = ?',
      project.id,
      'location'
    )

    expect(location).toEqual({
      label_key: 'entityType.location.label',
      icon: 'map-pin',
      parent_key: 'world',
      fields: '[]'
    })
  })

  it('stores no entity types and 2 modules for a blank project', () => {
    const project = new ProjectService(db).create({ title: 'Blank', blueprintId: 'blank' })

    expect(entityTypeKeys(project.id)).toEqual([])
    expect(storedLayout(project.id)).toEqual(getBlueprint('blank').layout)
    expect(getBlueprint('blank').layout.modules).toHaveLength(2)
  })

  it('trims the title and round-trips Arabic text and emoji', () => {
    const projects = new ProjectService(db)
    const created = projects.create({ title: '  رواية 😀  ', blueprintId: 'novel' })

    expect(created.title).toBe('رواية 😀')
    expect(projects.get(created.id)).toEqual(created)
  })

  it('returns the stored project using the injected clock and ids', () => {
    const projects = new ProjectService(db, {
      now: clock('2026-11-28T08:30:00.000Z'),
      newId: () => 'project-1'
    })

    const created = projects.create({ title: 'Draft', blueprintId: 'blank' })

    expect(created).toStrictEqual({
      id: 'project-1',
      title: 'Draft',
      blueprintId: 'blank',
      summary: '',
      language: 'en',
      createdAt: '2026-11-28T08:30:00.000Z',
      updatedAt: '2026-11-28T08:30:00.000Z'
    })
    expect(projects.get('project-1')).toStrictEqual(created)
    expect(projects.list()).toStrictEqual([created])
  })

  it('creates UUID ids and ISO timestamps by default', () => {
    const created = new ProjectService(db).create({ title: 'Draft', blueprintId: 'blank' })

    expect(created.id).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
    expect(new Date(created.createdAt).toISOString()).toBe(created.createdAt)
  })

  it('takes the language from the stored settings', () => {
    new SettingsRepo(db).set({ language: 'ar' })

    const created = new ProjectService(db).create({ title: 'Draft', blueprintId: 'blank' })

    expect(created.language).toBe('ar')
    expect(new ProjectService(db).get(created.id).language).toBe('ar')
  })

  it('takes the language from the defaults of the given settings', () => {
    const settings = new SettingsRepo(db, { language: 'ar', theme: 'system' })
    const projects = new ProjectService(db, { settings })

    expect(projects.create({ title: 'First', blueprintId: 'blank' }).language).toBe('ar')
    settings.set({ language: 'en' })
    expect(projects.create({ title: 'Second', blueprintId: 'blank' }).language).toBe('en')
  })

  it.each<[string, { title: unknown; blueprintId: unknown }]>([
    ['a blank title', { title: '   ', blueprintId: 'novel' }],
    ['a title that is not text', { title: 7, blueprintId: 'novel' }],
    ['an unknown blueprint', { title: 'Draft', blueprintId: 'screenplay' }],
    ['a missing blueprint', { title: 'Draft', blueprintId: undefined }],
    ['a blueprint that is not text', { title: 'Draft', blueprintId: { toString: null, valueOf: null } }]
  ])('rejects %s and inserts nothing', (_label, input) => {
    expect(() => new ProjectService(db).create(input)).toThrow(ValidationError)
    expect(rowCounts()).toEqual([0, 0, 0])
  })

  it.each<[string, unknown]>([
    ['undefined', undefined],
    ['null', null],
    ['text', 'novel'],
    ['a number', 7],
    ['a list carrying the fields', Object.assign([], { title: 'Draft', blueprintId: 'novel' })]
  ])('rejects %s as the input and inserts nothing', (_label, input) => {
    const projects = new ProjectService(db)

    expect(() => projects.create(input as { title: unknown; blueprintId: unknown })).toThrow(
      ValidationError
    )
    expect(rowCounts()).toEqual([0, 0, 0])
  })

  it.each(TABLES)('leaves nothing behind when writing to %s fails', (table) => {
    failInsertsInto(db, table)

    expect(() => new ProjectService(db).create({ title: 'Draft', blueprintId: 'novel' })).toThrow(
      'forced failure'
    )
    expect(rowCounts()).toEqual([0, 0, 0])
  })

  it('leaves nothing behind when a later entity type fails', () => {
    failInsertsInto(db, 'entity_types', "NEW.key = 'term'")

    expect(() => new ProjectService(db).create({ title: 'Draft', blueprintId: 'novel' })).toThrow(
      'forced failure'
    )
    expect(rowCounts()).toEqual([0, 0, 0])
  })
})

describe('ProjectService get', () => {
  it('throws NotFoundError for an unknown project', () => {
    const projects = new ProjectService(db)

    expect(() => projects.get('missing')).toThrow(NotFoundError)
    expect(() => projects.get('missing')).toThrow(expect.objectContaining({ code: 'not_found' }))
  })
})

describe('ProjectService list', () => {
  it('is empty without projects', () => {
    expect(new ProjectService(db).list()).toEqual([])
  })

  it('orders by the latest update first', () => {
    const projects = new ProjectService(db, {
      now: clock(
        '2026-11-02T00:00:00.000Z',
        '2026-11-03T00:00:00.000Z',
        '2026-11-01T00:00:00.000Z',
        '2026-11-04T00:00:00.000Z'
      )
    })
    const first = projects.create({ title: 'second', blueprintId: 'blank' })
    projects.create({ title: 'first', blueprintId: 'blank' })
    projects.create({ title: 'third', blueprintId: 'blank' })

    expect(projects.list().map((project) => project.title)).toEqual(['first', 'second', 'third'])

    projects.rename(first.id, 'renamed')

    expect(projects.list().map((project) => project.title)).toEqual(['renamed', 'first', 'third'])
  })
})

describe('ProjectService rename', () => {
  it('changes the title and updatedAt only', () => {
    const projects = new ProjectService(db, {
      now: clock('2026-11-01T00:00:00.000Z', '2026-11-05T12:00:00.000Z')
    })
    const created = projects.create({ title: 'Old', blueprintId: 'novel' })

    const renamed = projects.rename(created.id, '  عنوان جديد  ')

    expect(renamed).toEqual({ ...created, title: 'عنوان جديد', updatedAt: '2026-11-05T12:00:00.000Z' })
    expect(projects.get(created.id)).toEqual(renamed)
  })

  it('rejects an invalid title and changes nothing', () => {
    const projects = new ProjectService(db)
    const created = projects.create({ title: 'Old', blueprintId: 'blank' })

    expect(() => projects.rename(created.id, ' ')).toThrow(ValidationError)
    expect(projects.get(created.id)).toEqual(created)
  })

  it('throws NotFoundError for an unknown project', () => {
    expect(() => new ProjectService(db).rename('missing', 'Title')).toThrow(NotFoundError)
  })
})

describe('ProjectService ids that are not text', () => {
  const calls: [string, (projects: ProjectService, id: string) => unknown][] = [
    ['get', (projects, id) => projects.get(id)],
    ['rename', (projects, id) => projects.rename(id, 'Changed')],
    ['delete', (projects, id) => projects.delete(id)]
  ]

  describe.each(calls)('%s', (_method, call) => {
    it.each(NON_STRING_IDS)('throws NotFoundError for %s and changes nothing', (_label, build) => {
      const projects = new ProjectService(db)
      const kept = projects.create({ title: 'Kept', blueprintId: 'novel' })

      expect(() => call(projects, build(kept.id) as string)).toThrow(NotFoundError)
      expect(projects.list()).toEqual([kept])
      expect(rowCounts()).toEqual([1, 5, 1])
    })
  })
})

describe('ProjectService delete', () => {
  it('removes the project with its entity types and workspace and keeps the others', () => {
    const projects = new ProjectService(db)
    const gone = projects.create({ title: 'Gone', blueprintId: 'novel' })
    const kept = projects.create({ title: 'Kept', blueprintId: 'novel' })

    projects.delete(gone.id)

    expect(projects.list()).toEqual([kept])
    expect(entityTypeKeys(gone.id)).toEqual([])
    expect(storedLayout(gone.id)).toBeUndefined()
    expect(entityTypeKeys(kept.id)).toHaveLength(5)
    expect(storedLayout(kept.id)).toEqual(getBlueprint('novel').layout)
    expect(rowCounts()).toEqual([1, 5, 1])
  })

  it('throws NotFoundError for an unknown project and deletes nothing', () => {
    const projects = new ProjectService(db)
    projects.create({ title: 'Kept', blueprintId: 'novel' })

    expect(() => projects.delete('missing')).toThrow(NotFoundError)
    expect(rowCounts()).toEqual([1, 5, 1])
  })
})
