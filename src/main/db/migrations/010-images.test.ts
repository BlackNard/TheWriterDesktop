import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, type Db } from '../db'
import { currentVersion, runMigrations } from '../migrate'
import { MIGRATIONS } from './index'
import { rowsOf } from './rowsOf'

const SCHEMA_9 = readFileSync(join(__dirname, '../fixtures/schema-9.sql'), 'utf8')
const PROJECT = '11111111-1111-4111-8111-111111111111'

let folder: string
let db: Db

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'thewriter-010-'))
  const seeded = new DatabaseSync(join(folder, 'library.db'))
  seeded.exec(SCHEMA_9)
  seeded.close()
  db = openDatabase(join(folder, 'library.db'))
})

afterEach(() => {
  db.close()
  rmSync(folder, { recursive: true, force: true })
})

const TABLES = [
  'projects',
  'items',
  'item_tags',
  'item_links',
  'assets',
  'writing_days',
  'settings',
  'workspaces',
  'ideas',
  'snapshots',
  'tasks',
  'sprints'
]

const everything = () => TABLES.map((table) => rowsOf(db, table))

const entity = (id: string) =>
  db.run(
    `INSERT INTO items (id, project_id, kind, type_key, position, title, created_at, updated_at)
     VALUES (?, ?, 'entity', 'character', 0, 'Mara', 'now', 'now')`,
    id,
    PROJECT
  )

const picture = (id: string, item: string) =>
  db.run(
    `INSERT INTO item_images (id, item_id, mime, bytes, position, created_at)
     VALUES (?, ?, 'image/png', x'89504e47', 0, 'now')`,
    id,
    item
  )

describe('migration 010', () => {
  it('adds empty profile pictures without rewriting anything', async () => {
    const before = everything()
    await runMigrations(db, MIGRATIONS)
    expect(currentVersion(db)).toBe(MIGRATIONS.length)
    expect(everything()).toEqual(before)
    expect(db.all('SELECT * FROM item_images')).toEqual([])
    expect(db.all('PRAGMA foreign_key_check')).toEqual([])
  })

  it('removes the pictures with their profile and with their novel', async () => {
    await runMigrations(db, MIGRATIONS)
    entity('e1')
    entity('e2')
    picture('i1', 'e1')
    picture('i2', 'e2')
    db.run('DELETE FROM items WHERE id = ?', 'e1')
    expect(db.all('SELECT id FROM item_images')).toEqual([{ id: 'i2' }])
    db.run('DELETE FROM projects WHERE id = ?', PROJECT)
    expect(db.all('SELECT id FROM item_images')).toEqual([])
  })

  it('refuses a picture of an item that does not exist', async () => {
    await runMigrations(db, MIGRATIONS)
    expect(() => picture('i1', 'missing')).toThrow()
  })
})
