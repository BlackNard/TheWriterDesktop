import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ItemsRepo } from '../../repos/itemsRepo'
import { openDatabase, type Db } from '../db'
import { runMigrations } from '../migrate'
import { MIGRATIONS } from './index'

const NOW = '2026-12-02T10:00:00.000Z'
const PLOT = { moduleId: 'plot', groupId: null, hidden: false, label: null }
const MANUSCRIPT = { moduleId: 'manuscript', groupId: null, hidden: false, label: null }

let folder: string
let db: Db
let items: ItemsRepo

beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'thewriter-scenario-'))
  db = openDatabase(join(folder, 'library.db'))
  await runMigrations(db, MIGRATIONS.slice(0, 3))
  items = new ItemsRepo(db)
})

afterEach(() => {
  db.close()
  rmSync(folder, { recursive: true, force: true })
})

function project(id: string, modules: unknown[] = [MANUSCRIPT], layout?: string): void {
  db.run(
    'INSERT INTO projects (id, title, blueprint_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    id,
    id,
    'blank',
    NOW,
    NOW
  )
  db.run(
    'INSERT INTO workspaces (project_id, layout, updated_at) VALUES (?, ?, ?)',
    id,
    layout ?? JSON.stringify({ version: 1, groups: [], modules }),
    NOW
  )
}

function add(
  projectId: string,
  id: string,
  typeKey: string,
  parentId: string | null,
  position: number,
  options: { title?: string; synopsis?: string; direction?: 'ltr' | 'rtl' } = {}
): void {
  items.insert({
    id,
    projectId,
    kind: 'manuscript',
    typeKey,
    parentId,
    position,
    title: options.title ?? id,
    attributes: JSON.stringify({ status: 'draft', synopsis: options.synopsis ?? '', place: 'Docks' }),
    direction: options.direction ?? 'ltr',
    wordCount: 0,
    createdAt: NOW,
    updatedAt: NOW
  })
}

interface Row {
  id: string
  typeKey: string
  parentId: string | null
  position: number
  title: string
  direction: string
  attributes: string
}

const rows = (projectId: string, parentId: string | null) =>
  db.all<Row>(
    `SELECT id, type_key AS typeKey, parent_id AS parentId, position, title, direction, attributes
     FROM items WHERE project_id = ? AND parent_id IS ? AND kind = 'manuscript'
     ORDER BY position, seq`,
    projectId,
    parentId
  )

const modulesOf = (projectId: string) =>
  JSON.parse(
    db.get<{ layout: string }>('SELECT layout FROM workspaces WHERE project_id = ?', projectId)!.layout
  ).modules

const migrate = () => runMigrations(db, MIGRATIONS.slice(0, 4))

describe('moving scene cards to the scenario', () => {
  it('puts each chapter’s cards under a label named after the chapter', async () => {
    project('p')
    add('p', 'c1', 'chapter', null, 0, { title: 'الوصول', direction: 'rtl' })
    add('p', 'loose', 'scene', null, 1, { synopsis: 'idea' })
    add('p', 'c2', 'chapter', null, 2)
    add('p', 'c3', 'chapter', null, 3, { title: 'Storm' })
    add('p', 'b', 'scene', 'c1', 1, { synopsis: 'second' })
    add('p', 'a', 'scene', 'c1', 0, { synopsis: 'first' })
    add('p', 'z', 'scene', 'c3', 0, { synopsis: 'third' })
    await migrate()

    const top = rows('p', null)
    expect(top.map((row) => [row.typeKey, row.title, row.position])).toEqual([
      ['chapter', 'c1'.replace('c1', 'الوصول'), 0],
      ['chapter', 'c2', 1],
      ['chapter', 'Storm', 2],
      ['scenegroup', 'الوصول', 3],
      ['scenegroup', 'Storm', 4],
      ['scene', 'loose', 5]
    ])
    expect(top[3].direction).toBe('rtl')
    expect(rows('p', top[3].id).map((row) => [row.id, row.position])).toEqual([
      ['a', 0],
      ['b', 1]
    ])
    expect(rows('p', top[4].id).map((row) => row.id)).toEqual(['z'])
    expect(JSON.parse(rows('p', top[3].id)[0].attributes)).toMatchObject({
      synopsis: 'first',
      place: 'Docks'
    })
    expect(rows('p', 'c1')).toEqual([])
    expect(
      db.get<{ n: number }>("SELECT count(*) AS n FROM items_fts WHERE items_fts MATCH 'storm'")!.n
    ).toBe(2)
    expect(db.all('PRAGMA foreign_key_check')).toEqual([])
  })

  it('adds the scenario page to the menu only where there are cards', async () => {
    project('with')
    add('with', 'w1', 'chapter', null, 0)
    add('with', 'ws', 'scene', 'w1', 0)
    project('loose')
    add('loose', 'ls', 'scene', null, 0)
    project('without')
    add('without', 'o1', 'chapter', null, 0)
    project('hidden', [MANUSCRIPT, { ...PLOT, hidden: true, label: 'Mine' }])
    add('hidden', 'hs', 'scene', null, 0)
    project('broken', [], 'not json')
    add('broken', 'bs', 'scene', null, 0)
    await migrate()

    expect(modulesOf('with')).toEqual([MANUSCRIPT, PLOT])
    expect(modulesOf('loose')).toEqual([MANUSCRIPT, PLOT])
    expect(modulesOf('without')).toEqual([MANUSCRIPT])
    expect(modulesOf('hidden')).toEqual([MANUSCRIPT, { ...PLOT, label: 'Mine' }])
    expect(
      db.get('SELECT layout FROM workspaces WHERE project_id = ?', 'broken')
    ).toEqual({ layout: 'not json' })
    expect(rows('loose', null).map((row) => row.id)).toEqual(['ls'])
  })

  it('installs the event type with the scenario page', async () => {
    project('with')
    add('with', 'ws', 'scene', null, 0)
    project('without')
    await migrate()
    expect(db.all('SELECT * FROM entity_types')).toEqual([
      {
        project_id: 'with',
        key: 'event',
        label_key: 'entityType.event.label',
        icon: 'calendar',
        parent_key: null,
        fields: '[]'
      }
    ])
  })

  it('changes nothing in a library without cards', async () => {
    project('p')
    add('p', 'c1', 'chapter', null, 0)
    const before = rows('p', null)
    await migrate()
    expect(rows('p', null)).toEqual(before)
  })
})
