import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, type Db } from '../db'
import { currentVersion, runMigrations } from '../migrate'
import { MIGRATIONS } from './index'
import { rowsOf } from './rowsOf'

const SCHEMA_5 = readFileSync(join(__dirname, '../fixtures/schema-5.sql'), 'utf8')
const PROJECT = '11111111-1111-4111-8111-111111111111'

let folder: string
let db: Db

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'thewriter-006-'))
  const seeded = new DatabaseSync(join(folder, 'library.db'))
  seeded.exec(SCHEMA_5)
  seeded.close()
  db = openDatabase(join(folder, 'library.db'))
})

afterEach(() => {
  db.close()
  rmSync(folder, { recursive: true, force: true })
})

const everything = () =>
  ['projects', 'items', 'assets', 'writing_days', 'settings', 'workspaces'].map((table) =>
    rowsOf(db, table)
  )

const add = (id: string, project: string | null) =>
  db.run(
    "INSERT INTO ideas (id, project_id, text, created_at, updated_at) VALUES (?, ?, 'x', 'now', 'now')",
    id,
    project
  )

describe('migration 006', () => {
  it('adds an empty inbox without rewriting anything', async () => {
    const before = everything()
    await runMigrations(db, MIGRATIONS)
    expect(currentVersion(db)).toBe(MIGRATIONS.length)
    expect(everything()).toEqual(before)
    expect(db.all('SELECT * FROM ideas')).toEqual([])
    expect(db.all('PRAGMA foreign_key_check')).toEqual([])
  })

  it('keeps general ideas when a novel is deleted and removes its own', async () => {
    await runMigrations(db, MIGRATIONS)
    add('general', null)
    add('owned', PROJECT)
    expect(() => add('lost', 'no-such-novel')).toThrow()
    db.run('DELETE FROM projects WHERE id = ?', PROJECT)
    expect(db.all('SELECT id FROM ideas')).toEqual([{ id: 'general' }])
  })
})
