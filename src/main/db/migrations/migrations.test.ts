import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, type Db } from '../db'
import { runMigrations } from '../migrate'
import { MIGRATIONS } from './index'

let folder: string
let db: Db

beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'thewriter-schema-'))
  db = openDatabase(join(folder, 'library.db'))
  await runMigrations(db, MIGRATIONS)
})

afterEach(() => {
  db.close()
  rmSync(folder, { recursive: true, force: true })
})

const NOW = '2026-11-24T10:00:00.000Z'

function addProject(id: string): void {
  db.run(
    'INSERT INTO projects (id, title, blueprint_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    id,
    'رواية',
    'novel',
    NOW,
    NOW
  )
}

function addEntityType(projectId: string, key: string): void {
  db.run(
    'INSERT INTO entity_types (project_id, key, label_key, icon) VALUES (?, ?, ?, ?)',
    projectId,
    key,
    `entityType.${key}.label`,
    'user'
  )
}

function addWorkspace(projectId: string): void {
  db.run('INSERT INTO workspaces (project_id, layout, updated_at) VALUES (?, ?, ?)', projectId, '{}', NOW)
}

function owners(table: 'entity_types' | 'workspaces'): string[] {
  return db
    .all<{ project_id: string }>(`SELECT project_id FROM ${table} ORDER BY project_id`)
    .map((row) => row.project_id)
}

function columns(table: string): string[] {
  return db
    .all<{ name: string; type: string; notnull: number; dflt_value: string | null; pk: number }>(
      `PRAGMA table_info(${table})`
    )
    .map((column) =>
      [
        column.name,
        column.type,
        column.notnull ? 'NOT NULL' : '',
        column.dflt_value === null ? '' : `DEFAULT ${column.dflt_value}`,
        column.pk ? `PK${column.pk}` : ''
      ]
        .filter(Boolean)
        .join(' ')
    )
}

describe('MIGRATIONS', () => {
  it('starts with version 1 named core', () => {
    expect(MIGRATIONS.map(({ version, name }) => ({ version, name }))).toEqual([{ version: 1, name: 'core' }])
  })

  it.each<[string, string[]]>([
    [
      'projects',
      [
        'id TEXT NOT NULL PK1',
        'title TEXT NOT NULL',
        'blueprint_id TEXT NOT NULL',
        "summary TEXT NOT NULL DEFAULT ''",
        "language TEXT NOT NULL DEFAULT 'en'",
        "settings TEXT NOT NULL DEFAULT '{}'",
        'created_at TEXT NOT NULL',
        'updated_at TEXT NOT NULL'
      ]
    ],
    [
      'entity_types',
      [
        'project_id TEXT NOT NULL PK1',
        'key TEXT NOT NULL PK2',
        'label_key TEXT NOT NULL',
        'icon TEXT NOT NULL',
        'parent_key TEXT',
        "fields TEXT NOT NULL DEFAULT '[]'"
      ]
    ],
    ['workspaces', ['project_id TEXT NOT NULL PK1', 'layout TEXT NOT NULL', 'updated_at TEXT NOT NULL']],
    [
      'layout_templates',
      ['id TEXT NOT NULL PK1', 'name TEXT NOT NULL', 'layout TEXT NOT NULL', 'created_at TEXT NOT NULL']
    ],
    ['settings', ['key TEXT NOT NULL PK1', 'value TEXT NOT NULL']]
  ])('creates the %s table', (table, expected) => {
    expect(columns(table)).toEqual(expected)
  })

  it('deletes the entity types and workspace of a deleted project only', () => {
    for (const id of ['gone', 'kept']) {
      addProject(id)
      addEntityType(id, 'character')
      addWorkspace(id)
    }

    db.run('DELETE FROM projects WHERE id = ?', 'gone')

    expect(owners('entity_types')).toEqual(['kept'])
    expect(owners('workspaces')).toEqual(['kept'])
  })

  it('refuses an entity type for a missing project', () => {
    expect(() => addEntityType('missing', 'character')).toThrow('FOREIGN KEY')
  })

  it('refuses a workspace for a missing project', () => {
    expect(() => addWorkspace('missing')).toThrow('FOREIGN KEY')
  })

  it('keeps entity type keys unique within a project only', () => {
    addProject('first')
    addProject('second')
    addEntityType('first', 'character')
    addEntityType('second', 'character')
    expect(() => addEntityType('first', 'character')).toThrow('UNIQUE')
  })

  it('changes nothing when run again', async () => {
    addProject('kept')
    await expect(runMigrations(db, MIGRATIONS)).resolves.toEqual({ from: 1, to: 1 })
    expect(db.all('SELECT id FROM projects')).toEqual([{ id: 'kept' }])
  })
})
