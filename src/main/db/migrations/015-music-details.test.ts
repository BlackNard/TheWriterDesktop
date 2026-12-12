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
  folder = mkdtempSync(join(tmpdir(), 'thewriter-015-'))
  db = openDatabase(join(folder, 'library.db'))
  await runMigrations(db, MIGRATIONS.slice(0, 14))
  db.run("INSERT INTO tracks (id, title, url) VALUES ('a', 'Rain', 'https://youtu.be/dQw4w9WgXcQ')")
  db.run("INSERT INTO tracks (id, title, file) VALUES ('b', 'Wind', 'b.mp3')")
  db.run("INSERT INTO tracks (id, title, file) VALUES ('c', 'Sea', 'c.mp3')")
  db.run("INSERT INTO playlists (id, name) VALUES ('l', 'Calm'), ('m', 'Other')")
  db.run("INSERT INTO playlist_tracks (playlist_id, track_id) VALUES ('l', 'c'), ('l', 'a'), ('m', 'b'), ('l', 'b')")
})

afterEach(() => {
  db.close()
  rmSync(folder, { recursive: true, force: true })
})

describe('migration 015', () => {
  it('keeps every track and playlist and gives them empty details', async () => {
    await runMigrations(db, MIGRATIONS)
    expect(currentVersion(db)).toBe(MIGRATIONS.length)
    expect(db.all('SELECT id, title, artist, duration FROM tracks ORDER BY rowid')).toEqual([
      { id: 'a', title: 'Rain', artist: '', duration: null },
      { id: 'b', title: 'Wind', artist: '', duration: null },
      { id: 'c', title: 'Sea', artist: '', duration: null }
    ])
    expect(db.all('SELECT name FROM playlists ORDER BY rowid')).toEqual([{ name: 'Calm' }, { name: 'Other' }])
    expect(db.all('PRAGMA foreign_key_check')).toEqual([])
  })

  it('numbers each playlist in the order tracks were added', async () => {
    await runMigrations(db, MIGRATIONS)
    expect(
      db.all(
        'SELECT playlist_id AS list, track_id AS track, position FROM playlist_tracks ORDER BY playlist_id, position'
      )
    ).toEqual([
      { list: 'l', track: 'c', position: 0 },
      { list: 'l', track: 'a', position: 1 },
      { list: 'l', track: 'b', position: 2 },
      { list: 'm', track: 'b', position: 0 }
    ])
  })
})
