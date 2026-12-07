import { randomUUID } from 'node:crypto'
import { mkdirSync, rmSync, statSync } from 'node:fs'
import { copyFile } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import {
  AUDIO_EXTENSIONS,
  embedUrl,
  MUSIC_LIMITS,
  type MusicLibrary,
  type Playlist,
  type Track
} from '@shared/music'
import { rejectNull, ValidationError } from '@shared/validation'
import type { Db } from '../db/db'
import { NotFoundError } from '../services/errors'
import { requireId } from '../services/ids'

const LARGEST_FILE = 500 * 1024 * 1024

interface TrackRow {
  id: string
  title: string
  file: string | null
  url: string | null
}

function textOf(raw: unknown, limit: number, name: string): string {
  const text = typeof raw === 'string' ? rejectNull(raw).trim() : ''
  if (!text || text.length > limit) {
    throw new ValidationError(`${name} must be 1 to ${limit} characters`)
  }
  return text
}

export class MusicService {
  constructor(
    private readonly db: Db,
    private readonly folder: string,
    private readonly choose: () => Promise<string[]>
  ) {}

  library(): MusicLibrary {
    const tracks = this.db
      .all<TrackRow>('SELECT id, title, url FROM tracks ORDER BY rowid')
      .map(({ id, title, url }): Track => ({ id, title, url }))
    const members = this.db.all<{ playlistId: string; trackId: string }>(
      'SELECT playlist_id AS playlistId, track_id AS trackId FROM playlist_tracks ORDER BY rowid'
    )
    const playlists = this.db
      .all<{ id: string; name: string }>('SELECT id, name FROM playlists ORDER BY rowid')
      .map(
        ({ id, name }): Playlist => ({
          id,
          name,
          trackIds: members.filter((row) => row.playlistId === id).map((row) => row.trackId)
        })
      )
    return { tracks, playlists }
  }

  async addFiles(): Promise<MusicLibrary> {
    const chosen = await this.choose()
    mkdirSync(this.folder, { recursive: true })
    const room = MUSIC_LIMITS.tracks - this.library().tracks.length
    if (chosen.length > room) {
      throw new ValidationError(`There is a limit of ${MUSIC_LIMITS.tracks}`)
    }
    const wanted = chosen.map((source) => {
      const extension = extname(source).slice(1).toLowerCase()
      if (!(AUDIO_EXTENSIONS as readonly string[]).includes(extension)) {
        throw new ValidationError('That is not an audio file')
      }
      if (statSync(source).size > LARGEST_FILE) throw new ValidationError('The file is too large')
      return { source, extension }
    })
    for (const { source, extension } of wanted) {
      const id = randomUUID()
      const file = `${id}.${extension}`
      await copyFile(source, join(this.folder, file))
      const title = basename(source, extname(source)).slice(0, MUSIC_LIMITS.title) || file
      this.db.run('INSERT INTO tracks (id, title, file) VALUES (?, ?, ?)', id, title, file)
    }
    return this.library()
  }

  addLink(link: unknown): MusicLibrary {
    const url = textOf(link, MUSIC_LIMITS.url, 'A link')
    if (!embedUrl(url)) throw new ValidationError('Only YouTube and SoundCloud links work')
    this.requireRoom('tracks', MUSIC_LIMITS.tracks)
    this.db.run('INSERT INTO tracks (id, title, url) VALUES (?, ?, ?)', randomUUID(), url, url)
    return this.library()
  }

  removeTrack(id: string): MusicLibrary {
    const track = this.require(id)
    this.db.run('DELETE FROM tracks WHERE id = ?', track.id)
    const path = this.pathOf(track)
    if (path) {
      try {
        rmSync(path, { force: true })
      } catch (error) {
        console.error('A music file could not be deleted', error)
      }
    }
    return this.library()
  }

  createPlaylist(name: unknown): MusicLibrary {
    this.requireRoom('playlists', MUSIC_LIMITS.playlists)
    this.db.run(
      'INSERT INTO playlists (id, name) VALUES (?, ?)',
      randomUUID(),
      textOf(name, MUSIC_LIMITS.name, 'A name')
    )
    return this.library()
  }

  removePlaylist(id: string): MusicLibrary {
    this.db.run('DELETE FROM playlists WHERE id = ?', requireId(id))
    return this.library()
  }

  setInPlaylist(playlistId: string, trackId: unknown, on: unknown): MusicLibrary {
    if (typeof on !== 'boolean') throw new ValidationError('In the list or not')
    if (!this.db.get('SELECT 1 FROM playlists WHERE id = ?', requireId(playlistId))) {
      throw new NotFoundError('Unknown playlist')
    }
    const track = this.require(typeof trackId === 'string' ? trackId : '')
    this.db.run(
      on
        ? 'INSERT INTO playlist_tracks (playlist_id, track_id) VALUES (?, ?) ON CONFLICT DO NOTHING'
        : 'DELETE FROM playlist_tracks WHERE playlist_id = ? AND track_id = ?',
      playlistId,
      track.id
    )
    return this.library()
  }

  fileOf(id: string): string | null {
    const track = this.db.get<TrackRow>('SELECT id, title, file, url FROM tracks WHERE id = ?', id)
    return track ? this.pathOf(track) : null
  }

  private pathOf(track: TrackRow): string | null {
    return track.file && basename(track.file) === track.file ? join(this.folder, track.file) : null
  }

  private require(id: string): TrackRow {
    const track = this.db.get<TrackRow>(
      'SELECT id, title, file, url FROM tracks WHERE id = ?',
      requireId(id)
    )
    if (!track) throw new NotFoundError(`Unknown track: ${id}`)
    return track
  }

  private requireRoom(table: 'tracks' | 'playlists', limit: number): void {
    if (this.db.get<{ count: number }>(`SELECT count(*) AS count FROM ${table}`)!.count >= limit) {
      throw new ValidationError(`There is a limit of ${limit}`)
    }
  }
}
