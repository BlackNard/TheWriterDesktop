import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, type Db } from '../db'
import { currentVersion, runMigrations } from '../migrate'
import { MIGRATIONS } from './index'
import { rowsOf } from './rowsOf'

const SCHEMA_8 = readFileSync(join(__dirname, '../fixtures/schema-8.sql'), 'utf8')
const PROJECT = '11111111-1111-4111-8111-111111111111'

let folder: string
let db: Db

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'thewriter-009-'))
  const seeded = new DatabaseSync(join(folder, 'library.db'))
  seeded.exec(SCHEMA_8)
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
  'assets',
  'writing_days',
  'settings',
  'workspaces',
  'ideas',
  'snapshots',
  'tasks'
]

const everything = () => TABLES.map((table) => rowsOf(db, table))

const sprint = (id: string, ended: string | null, project = PROJECT) =>
  db.run(
    "INSERT INTO sprints (id, project_id, started_at, seconds, target_words, seen_at, ended_at) VALUES (?, ?, 'now', 900, 0, 'now', ?)",
    id,
    project,
    ended
  )

const kept = () => db.all('SELECT id, words FROM sprints ORDER BY seq')

describe('migration 009', () => {
  it('adds an empty list of sprints without rewriting anything', async () => {
    const before = everything()
    await runMigrations(db, MIGRATIONS)
    expect(currentVersion(db)).toBe(MIGRATIONS.length)
    expect(everything()).toEqual(before)
    expect(kept()).toEqual([])
    expect(db.all('PRAGMA foreign_key_check')).toEqual([])
  })

  it('allows one open sprint at a time and any number of finished ones', async () => {
    await runMigrations(db, MIGRATIONS)
    sprint('done', 'then')
    sprint('also', 'then')
    sprint('open', null)
    expect(() => sprint('second', null)).toThrow('UNIQUE')
    db.run("UPDATE sprints SET ended_at = 'then' WHERE id = 'open'")
    sprint('next', null)
    expect(kept()).toEqual(['done', 'also', 'open', 'next'].map((id) => ({ id, words: 0 })))
  })

  it('keeps only sprints of a real novel and removes them with it', async () => {
    await runMigrations(db, MIGRATIONS)
    expect(() => sprint('lost', null, 'no-such-novel')).toThrow('FOREIGN KEY')
    sprint('mine', null)
    db.run('DELETE FROM projects WHERE id = ?', PROJECT)
    expect(kept()).toEqual([])
  })
})
