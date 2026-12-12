import { randomUUID } from 'node:crypto'
import { mkdirSync, rmSync, statSync } from 'node:fs'
import { copyFile } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import {
  AUDIO_EXTENSIONS,
  embedUrl,
  type LinkDetails,
  MUSIC_LIMITS,
  type MusicLibrary,
  oembedUrl,
  type Playlist,
  siteName,
  type Track
} from '@shared/music'
import { rejectNull, ValidationError } from '@shared/validation'
import type { Db } from '../db/db'
import { NotFoundError } from '../services/errors'
import { requireId } from '../services/ids'

const LARGEST_FILE = 500 * 1024 * 1024
const LONGEST_REPLY = 64 * 1024
const LOOKUP_TIMEOUT_MS = 5000
const LONGEST_TRACK_SECONDS = 24 * 60 * 60

interface TrackRow {
  id: string
  title: string
  artist: string
  duration: number | null
  file: string | null
  url: string | null
}

const TRACK_COLUMNS = 'id, title, artist, duration, file, url'

function textOf(raw: unknown, limit: number, name: string): string {
  const text = typeof raw === 'string' ? rejectNull(raw).trim() : ''
  if (!text || text.length > limit) {
    throw new ValidationError(`${name} must be 1 to ${limit} characters`)
  }
  return text
}

function optionalText(raw: unknown, limit: number, name: string): string {
  if (raw === undefined || raw === null) return ''
  const text = typeof raw === 'string' ? rejectNull(raw).trim() : null
  if (text === null || text.length > limit) {
    throw new ValidationError(`${name} must be at most ${limit} characters`)
  }
  return text
}

function clipped(raw: unknown, limit: number): string {
  return typeof raw === 'string' ? raw.replace(/\0/g, '').trim().slice(0, limit) : ''
}

async function readLimited(response: Response, limit: number): Promise<string | null> {
  const reader = response.body?.getReader()
  if (!reader) return null
  const decoder = new TextDecoder()
  let text = ''
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return text + decoder.decode()
    size += value.byteLength
    if (size > limit) {
      await reader.cancel()
      return null
    }
    text += decoder.decode(value, { stream: true })
  }
}

export class MusicService {
  constructor(
    private readonly db: Db,
    private readonly folder: string,
    private readonly choose: () => Promise<string[]>,
    private readonly fetcher: typeof fetch = (input, init) => fetch(input, init)
  ) {}

  library(): MusicLibrary {
    const tracks = this.db
      .all<TrackRow>(`SELECT ${TRACK_COLUMNS} FROM tracks ORDER BY rowid`)
      .map(({ id, title, artist, duration, url }): Track => ({ id, title, artist, duration, url }))
    const members = this.db.all<{ playlistId: string; trackId: string }>(
      `SELECT playlist_id AS playlistId, track_id AS trackId FROM playlist_tracks
       ORDER BY playlist_id, position, rowid`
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

  addLink(link: unknown, title?: unknown, artist?: unknown): MusicLibrary {
    const url = textOf(link, MUSIC_LIMITS.url, 'A link')
    if (!embedUrl(url)) throw new ValidationError('Only YouTube and SoundCloud links work')
    const name = optionalText(title, MUSIC_LIMITS.title, 'A title') || siteName(url)
    const by = optionalText(artist, MUSIC_LIMITS.artist, 'An artist')
    this.requireRoom('tracks', MUSIC_LIMITS.tracks)
    this.db.run(
      'INSERT INTO tracks (id, title, artist, url) VALUES (?, ?, ?, ?)',
      randomUUID(),
      name,
      by,
      url
    )
    return this.library()
  }

  async lookupLink(link: unknown): Promise<LinkDetails | null> {
    const address = typeof link === 'string' ? oembedUrl(link.trim()) : null
    if (!address) return null
    try {
      const response = await this.fetcher(address, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        redirect: 'error',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
        signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS)
      })
      if (!response.ok) return null
      const text = await readLimited(response, LONGEST_REPLY)
      if (text === null) return null
      const found: unknown = JSON.parse(text)
      if (typeof found !== 'object' || found === null) return null
      const { title, author_name: author } = found as Record<string, unknown>
      const name = clipped(title, MUSIC_LIMITS.title)
      return name ? { title: name, artist: clipped(author, MUSIC_LIMITS.artist) } : null
    } catch {
      return null
    }
  }

  editTrack(id: string, title: unknown, artist: unknown): MusicLibrary {
    const track = this.require(id)
    this.db.run(
      'UPDATE tracks SET title = ?, artist = ? WHERE id = ?',
      textOf(title, MUSIC_LIMITS.title, 'A title'),
      optionalText(artist, MUSIC_LIMITS.artist, 'An artist'),
      track.id
    )
    return this.library()
  }

  setDuration(id: string, seconds: unknown): MusicLibrary {
    const track = this.require(id)
    if (
      typeof seconds !== 'number' ||
      !Number.isFinite(seconds) ||
      seconds <= 0 ||
      seconds > LONGEST_TRACK_SECONDS
    ) {
      throw new ValidationError('A length must be a positive number of seconds')
    }
    this.db.run('UPDATE tracks SET duration = ? WHERE id = ?', seconds, track.id)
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

  renamePlaylist(id: string, name: unknown): MusicLibrary {
    const playlist = requireId(id)
    const text = textOf(name, MUSIC_LIMITS.name, 'A name')
    if (!this.db.get('SELECT 1 FROM playlists WHERE id = ?', playlist)) {
      throw new NotFoundError('Unknown playlist')
    }
    this.db.run('UPDATE playlists SET name = ? WHERE id = ?', text, playlist)
    return this.library()
  }

  reorderPlaylist(id: string, trackIds: unknown): MusicLibrary {
    const playlist = requireId(id)
    if (!this.db.get('SELECT 1 FROM playlists WHERE id = ?', playlist)) {
      throw new NotFoundError('Unknown playlist')
    }
    const current = this.db
      .all<{ trackId: string }>(
        'SELECT track_id AS trackId FROM playlist_tracks WHERE playlist_id = ?',
        playlist
      )
      .map((row) => row.trackId)
    if (
      !Array.isArray(trackIds) ||
      trackIds.length !== current.length ||
      new Set(trackIds).size !== trackIds.length ||
      !trackIds.every((track) => typeof track === 'string' && current.includes(track))
    ) {
      throw new ValidationError('The order must list each track of the playlist once')
    }
    trackIds.forEach((track, position) => {
      this.db.run(
        'UPDATE playlist_tracks SET position = ? WHERE playlist_id = ? AND track_id = ?',
        position,
        playlist,
        track
      )
    })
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
    if (on) {
      this.db.run(
        `INSERT INTO playlist_tracks (playlist_id, track_id, position)
         VALUES (?, ?, (SELECT coalesce(max(position) + 1, 0) FROM playlist_tracks WHERE playlist_id = ?))
         ON CONFLICT DO NOTHING`,
        playlistId,
        track.id,
        playlistId
      )
    } else {
      this.db.run(
        'DELETE FROM playlist_tracks WHERE playlist_id = ? AND track_id = ?',
        playlistId,
        track.id
      )
    }
    return this.library()
  }

  fileOf(id: string): string | null {
    const track = this.db.get<TrackRow>(`SELECT ${TRACK_COLUMNS} FROM tracks WHERE id = ?`, id)
    return track ? this.pathOf(track) : null
  }

  private pathOf(track: TrackRow): string | null {
    return track.file && basename(track.file) === track.file ? join(this.folder, track.file) : null
  }

  private require(id: string): TrackRow {
    const track = this.db.get<TrackRow>(
      `SELECT ${TRACK_COLUMNS} FROM tracks WHERE id = ?`,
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
