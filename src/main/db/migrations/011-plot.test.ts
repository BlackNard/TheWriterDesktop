import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, type Db } from '../db'
import { currentVersion, runMigrations } from '../migrate'
import { MIGRATIONS } from './index'

let folder: string
let db: Db

beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'thewriter-011-'))
  db = openDatabase(join(folder, 'library.db'))
  await runMigrations(db, MIGRATIONS.slice(0, 10))
  db.run(
    `INSERT INTO projects (id, title, blueprint_id, summary, language, created_at, updated_at)
     VALUES ('p', 'Kept', 'novel', '', 'en', 'now', 'now')`
  )
})

afterEach(() => {
  db.close()
  rmSync(folder, { recursive: true, force: true })
})

describe('migration 011', () => {
  it('adds empty plan tables and keeps what was there', async () => {
    await runMigrations(db, MIGRATIONS)
    expect(currentVersion(db)).toBe(MIGRATIONS.length)
    expect(db.all('SELECT title FROM projects')).toEqual([{ title: 'Kept' }])
    expect(db.all('SELECT * FROM plot_marks')).toEqual([])
    expect(db.all('SELECT * FROM story_places')).toEqual([])
    expect(db.all('PRAGMA foreign_key_check')).toEqual([])
  })

  it('removes the plan with its novel', async () => {
    await runMigrations(db, MIGRATIONS)
    db.run(
      "INSERT INTO plot_marks (id, project_id, kind, position, title) VALUES ('m', 'p', 'beat', 0, 'x')"
    )
    db.run('DELETE FROM projects')
    expect(db.all('SELECT * FROM plot_marks')).toEqual([])
  })
})
