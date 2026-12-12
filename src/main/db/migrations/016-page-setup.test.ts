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
  folder = mkdtempSync(join(tmpdir(), 'thewriter-016-'))
  db = openDatabase(join(folder, 'library.db'))
  await runMigrations(db, MIGRATIONS.slice(0, 15))
  for (const id of ['p', 'q']) {
    db.run(
      `INSERT INTO projects (id, title, blueprint_id, summary, language, created_at, updated_at)
       VALUES (?, 'Kept', 'novel', '', 'en', 'now', 'now')`,
      id
    )
  }
})

afterEach(() => {
  db.close()
  rmSync(folder, { recursive: true, force: true })
})

describe('migration 016', () => {
  it('gives every existing novel A4 and keeps what was there', async () => {
    await runMigrations(db, MIGRATIONS)
    expect(currentVersion(db)).toBe(MIGRATIONS.length)
    expect(db.all('SELECT id, title, page_size AS pageSize FROM projects ORDER BY id')).toEqual([
      { id: 'p', title: 'Kept', pageSize: 'a4' },
      { id: 'q', title: 'Kept', pageSize: 'a4' }
    ])
    expect(db.all('PRAGMA foreign_key_check')).toEqual([])
  })

  it('accepts Letter and refuses other sizes', async () => {
    await runMigrations(db, MIGRATIONS)
    db.run("UPDATE projects SET page_size = 'letter' WHERE id = 'p'")
    expect(() => db.run("UPDATE projects SET page_size = 'a5' WHERE id = 'p'")).toThrow()
    expect(db.get("SELECT page_size AS pageSize FROM projects WHERE id = 'p'")).toEqual({
      pageSize: 'letter'
    })
  })
})
