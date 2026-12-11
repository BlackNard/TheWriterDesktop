import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, type Db } from '../db'
import { currentVersion, runMigrations } from '../migrate'
import { MIGRATIONS } from './index'
import { rowsOf } from './rowsOf'

const SCHEMA_7 = readFileSync(join(__dirname, '../fixtures/schema-7.sql'), 'utf8')
const PROJECT = '11111111-1111-4111-8111-111111111111'

let folder: string
let db: Db

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'thewriter-008-'))
  const seeded = new DatabaseSync(join(folder, 'library.db'))
  seeded.exec(SCHEMA_7)
  seeded.close()
  db = openDatabase(join(folder, 'library.db'))
})

afterEach(() => {
  db.close()
  rmSync(folder, { recursive: true, force: true })
})

const everything = () =>
  ['projects', 'items', 'assets', 'writing_days', 'settings', 'workspaces', 'ideas', 'snapshots'].map(
    (table) => rowsOf(db, table)
  )

const note = (id: string, project: string) =>
  db.run(
    "INSERT INTO tasks (id, project_id, text, created_at, updated_at) VALUES (?, ?, 'x', 'now', 'now')",
    id,
    project
  )

const noted = () => db.all('SELECT id, done FROM tasks')

describe('migration 008', () => {
  it('adds an empty to-do list without rewriting anything', async () => {
    const before = everything()
    await runMigrations(db, MIGRATIONS)
    expect(currentVersion(db)).toBe(MIGRATIONS.length)
    expect(everything()).toEqual(before)
    expect(noted()).toEqual([])
    expect(db.all('PRAGMA foreign_key_check')).toEqual([])
    expect(db.all("SELECT name FROM sqlite_schema WHERE type = 'index' AND tbl_name = 'tasks'")).toContainEqual(
      { name: 'tasks_by_project' }
    )
  })

  it('keeps only to-dos of a real novel, open at first', async () => {
    await runMigrations(db, MIGRATIONS)
    note('first', PROJECT)
    expect(noted()).toEqual([{ id: 'first', done: 0 }])
    expect(() => note('lost', 'no-such-novel')).toThrow('FOREIGN KEY')
    expect(() => note('first', PROJECT)).toThrow('UNIQUE')
  })

  it('removes to-dos with their novel', async () => {
    await runMigrations(db, MIGRATIONS)
    note('first', PROJECT)
    db.run('DELETE FROM projects WHERE id = ?', PROJECT)
    expect(noted()).toEqual([])
  })
})
