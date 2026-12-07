import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { embedUrl } from '@shared/music'
import { ValidationError } from '@shared/validation'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, type Db } from '../db/db'
import { runMigrations } from '../db/migrate'
import { MIGRATIONS } from '../db/migrations'
import { audioResponse } from './audioResponse'
import { MusicService } from './musicService'

let folder: string
let db: Db
let chosen: string[]
let music: MusicService

beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'thewriter-music-'))
  db = openDatabase(join(folder, 'writer.db'))
  await runMigrations(db, MIGRATIONS)
  chosen = [join(folder, 'Rain.mp3')]
  writeFileSync(chosen[0], '0123456789')
  music = new MusicService(db, join(folder, 'music'), async () => chosen)
})

afterEach(() => {
  db.close()
  rmSync(folder, { recursive: true, force: true })
})

describe('embedded players', () => {
  it('accepts only YouTube and SoundCloud links', () => {
    expect(embedUrl('https://youtu.be/dQw4w9WgXcQ')).toBe(
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'
    )
    expect(embedUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=2')).toBe(
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'
    )
    expect(embedUrl('https://soundcloud.com/a/b')).toBe(
      'https://w.soundcloud.com/player/?url=https%3A%2F%2Fsoundcloud.com%2Fa%2Fb'
    )
    for (const bad of [
      'http://youtu.be/dQw4w9WgXcQ',
      'https://youtube.com.evil.test/watch?v=dQw4w9WgXcQ',
      'https://youtu.be/../x',
      'file:///c:/x',
      'nonsense'
    ]) {
      expect(embedUrl(bad), bad).toBeNull()
    }
  })
})

describe('MusicService', () => {
  it('copies files into the data folder, keeps playlists and deletes the copy', async () => {
    const [track] = (await music.addFiles()).tracks
    expect(track).toMatchObject({ title: 'Rain', url: null })
    const copy = music.fileOf(track.id)!
    rmSync(chosen[0])
    expect(existsSync(copy)).toBe(true)
    const [list] = music.createPlaylist('Storms').playlists
    expect(music.setInPlaylist(list.id, track.id, true).playlists[0].trackIds).toEqual([track.id])
    expect(music.removeTrack(track.id)).toEqual({
      tracks: [],
      playlists: [{ id: list.id, name: 'Storms', trackIds: [] }]
    })
    expect(existsSync(copy)).toBe(false)
  })

  it('adds nothing when one of the chosen files is not audio', async () => {
    chosen = [chosen[0], join(folder, 'writer.db')]
    await expect(music.addFiles()).rejects.toThrow(ValidationError)
    expect(music.library().tracks).toEqual([])
  })

  it('refuses other files and links', async () => {
    chosen = [join(folder, 'writer.db')]
    await expect(music.addFiles()).rejects.toThrow(ValidationError)
    expect(() => music.addLink('https://example.com/song')).toThrow(ValidationError)
    expect(music.addLink('https://youtu.be/dQw4w9WgXcQ').tracks).toHaveLength(1)
  })
})

describe('audio responses', () => {
  it('serves whole files and ranges, and nothing for unknown tracks', async () => {
    const whole = audioResponse(chosen[0], null)
    expect([whole.status, await whole.text()]).toEqual([200, '0123456789'])
    const part = audioResponse(chosen[0], 'bytes=2-4')
    expect([part.status, part.headers.get('content-range'), await part.text()]).toEqual([
      206,
      'bytes 2-4/10',
      '234'
    ])
    expect(await audioResponse(chosen[0], 'bytes=-3').text()).toBe('789')
    expect(audioResponse(chosen[0], 'bytes=20-').status).toBe(416)
    expect(audioResponse(null, null).status).toBe(404)
  })
})
