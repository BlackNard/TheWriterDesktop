import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, type Db } from '../db'
import { currentVersion, runMigrations } from '../migrate'
import { MIGRATIONS } from './index'

let folder: string
let db: Db

const item = (id: string, kind: string, type: string, parent: string | null) =>
  db.run(
    `INSERT INTO items (id, project_id, kind, type_key, parent_id, title, body_json, created_at, updated_at)
     VALUES (?, 'p', ?, ?, ?, ?, '{"type":"doc"}', 'now', 'now')`,
    id,
    kind,
    type,
    parent,
    id
  )

beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'thewriter-017-'))
  db = openDatabase(join(folder, 'library.db'))
  await runMigrations(db, MIGRATIONS.slice(0, 16))
  db.run(
    `INSERT INTO projects (id, title, blueprint_id, summary, language, created_at, updated_at)
     VALUES ('p', 'Kept', 'novel', '', 'en', 'now', 'now')`
  )
  item('mara', 'entity', 'character', null)
  item('folder', 'note', 'folder', 'mara')
  item('note', 'note', 'note', 'folder')
})

afterEach(() => {
  db.close()
  rmSync(folder, { recursive: true, force: true })
})

describe('migration 017', () => {
  it('leaves every existing note exactly where it was', async () => {
    const before = db.all('SELECT * FROM items ORDER BY seq')
    await runMigrations(db, MIGRATIONS)
    expect(currentVersion(db)).toBe(MIGRATIONS.length)
    expect(db.all('SELECT * FROM items ORDER BY seq')).toEqual(before)
    expect(db.all('SELECT * FROM note_filings')).toEqual([])
    expect(db.all('SELECT * FROM note_sources')).toEqual([])
    expect(db.all('PRAGMA foreign_key_check')).toEqual([])
  })

  it('adds the Notes section to existing workspaces once', async () => {
    const layout = {
      version: 1,
      groups: [],
      modules: [{ moduleId: 'manuscript', groupId: null, hidden: false, label: 'Book' }]
    }
    db.run(
      "INSERT INTO workspaces (project_id, layout, updated_at) VALUES ('p', ?, 'now')",
      JSON.stringify(layout)
    )
    await runMigrations(db, MIGRATIONS)
    const stored = db.get<{ layout: string }>("SELECT layout FROM workspaces WHERE project_id = 'p'")!
    expect(JSON.parse(stored.layout).modules).toEqual([
      layout.modules[0],
      { moduleId: 'notebook', groupId: null, hidden: false, label: null }
    ])
  })

  it('drops filings and sources with the note or the profile', async () => {
    await runMigrations(db, MIGRATIONS)
    item('loose', 'note', 'note', null)
    db.run("INSERT INTO note_filings (note_id, profile_id) VALUES ('loose', 'mara')")
    db.run(
      `INSERT INTO note_sources (note_id, project_id, source_key, source_hash, body_hash)
       VALUES ('loose', 'p', 'V/a.md', 'x', 'y')`
    )
    db.run("DELETE FROM items WHERE id = 'loose'")
    expect(db.all('SELECT * FROM note_filings')).toEqual([])
    expect(db.all('SELECT * FROM note_sources')).toEqual([])
  })
})
