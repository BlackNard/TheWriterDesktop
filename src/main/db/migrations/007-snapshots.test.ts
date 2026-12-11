import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, type Db } from '../db'
import { currentVersion, runMigrations } from '../migrate'
import { MIGRATIONS } from './index'
import { rowsOf } from './rowsOf'

const SCHEMA_6 = readFileSync(join(__dirname, '../fixtures/schema-6.sql'), 'utf8')
const PROJECT = '11111111-1111-4111-8111-111111111111'
const CHAPTER = '33333333-3333-4333-8333-333333333333'

let folder: string
let db: Db

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'thewriter-007-'))
  const seeded = new DatabaseSync(join(folder, 'library.db'))
  seeded.exec(SCHEMA_6)
  seeded.close()
  db = openDatabase(join(folder, 'library.db'))
})

afterEach(() => {
  db.close()
  rmSync(folder, { recursive: true, force: true })
})

const everything = () =>
  ['projects', 'items', 'assets', 'writing_days', 'settings', 'workspaces', 'ideas'].map((table) =>
    rowsOf(db, table)
  )

const keep = (id: string, item: string, kind = 'manual') =>
  db.run(
    "INSERT INTO snapshots (id, item_id, kind, name, body_json, word_count, created_at) VALUES (?, ?, ?, 'x', '{}', 0, 'now')",
    id,
    item,
    kind
  )

const kept = () => db.all('SELECT id FROM snapshots')

describe('migration 007', () => {
  it('adds an empty snapshot shelf without rewriting anything', async () => {
    const before = everything()
    await runMigrations(db, MIGRATIONS)
    expect(currentVersion(db)).toBe(MIGRATIONS.length)
    expect(everything()).toEqual(before)
    expect(kept()).toEqual([])
    expect(db.all('PRAGMA foreign_key_check')).toEqual([])
  })

  it('keeps only snapshots of a real text and of a known kind', async () => {
    await runMigrations(db, MIGRATIONS)
    keep('manual', CHAPTER)
    keep('restore', CHAPTER, 'restore')
    expect(() => keep('lost', 'no-such-item')).toThrow('FOREIGN KEY')
    expect(() => keep('odd', CHAPTER, 'other')).toThrow('CHECK')
    expect(() => keep('manual', CHAPTER)).toThrow('UNIQUE')
  })

  it('removes snapshots with their chapter and with their novel', async () => {
    await runMigrations(db, MIGRATIONS)
    keep('first', CHAPTER)
    keep('second', '55555555-5555-4555-8555-555555555555')
    db.run('DELETE FROM items WHERE id = ?', CHAPTER)
    expect(kept()).toEqual([{ id: 'second' }])
    db.run('DELETE FROM projects WHERE id = ?', PROJECT)
    expect(kept()).toEqual([])
  })
})
