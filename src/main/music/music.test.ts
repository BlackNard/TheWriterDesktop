import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { embedUrl, oembedUrl, siteName } from '@shared/music'
import { ValidationError } from '@shared/validation'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openDatabase, type Db } from '../db/db'
import { runMigrations } from '../db/migrate'
import { MIGRATIONS } from '../db/migrations'
import { audioResponse } from './audioResponse'
import { MusicService } from './musicService'

let folder: string
let db: Db
let chosen: string[]
let music: MusicService
let fetcher: ReturnType<typeof vi.fn<typeof fetch>>

beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'thewriter-music-'))
  db = openDatabase(join(folder, 'writer.db'))
  await runMigrations(db, MIGRATIONS)
  chosen = [join(folder, 'Rain.mp3')]
  writeFileSync(chosen[0], '0123456789')
  fetcher = vi.fn<typeof fetch>()
  music = new MusicService(db, join(folder, 'music'), async () => chosen, fetcher)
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

describe('track details', () => {
  it('starts with no artist and no length, and keeps what is saved', async () => {
    const [track] = (await music.addFiles()).tracks
    expect(track).toMatchObject({ title: 'Rain', artist: '', duration: null })
    music.setDuration(track.id, 183.4)
    music.editTrack(track.id, 'Rain on glass', 'The Gutters')
    expect(music.library().tracks[0]).toMatchObject({
      title: 'Rain on glass',
      artist: 'The Gutters',
      duration: 183.4
    })
  })

  it('refuses bad lengths, empty titles and unknown tracks', async () => {
    const [track] = (await music.addFiles()).tracks
    for (const bad of [-1, 0, Number.NaN, Infinity, '12', 360000]) {
      expect(() => music.setDuration(track.id, bad), String(bad)).toThrow(ValidationError)
    }
    expect(() => music.editTrack(track.id, '  ', 'x')).toThrow(ValidationError)
    expect(() => music.editTrack(track.id, 'x', 'y'.repeat(101))).toThrow(ValidationError)
    expect(() => music.editTrack('nope', 'x', '')).toThrow()
  })

  it('stores the title and artist given with a link, or the site name', () => {
    music.addLink('https://youtu.be/dQw4w9WgXcQ', 'Never Gonna', 'Rick')
    music.addLink('https://soundcloud.com/a/b')
    expect(music.library().tracks.map(({ title, artist }) => ({ title, artist }))).toEqual([
      { title: 'Never Gonna', artist: 'Rick' },
      { title: 'soundcloud.com', artist: '' }
    ])
  })
})

describe('link titles', () => {
  const reply = (body: unknown, init?: ResponseInit) =>
    new Response(typeof body === 'string' ? body : JSON.stringify(body), init)

  it('asks only the matching free oEmbed service, with no cookies or redirects', async () => {
    fetcher.mockResolvedValue(reply({ title: 'Never Gonna', author_name: 'Rick' }))
    await expect(music.lookupLink('https://youtu.be/dQw4w9WgXcQ')).resolves.toEqual({
      title: 'Never Gonna',
      artist: 'Rick'
    })
    const [url, init] = fetcher.mock.calls[0]
    expect(String(url)).toBe(oembedUrl('https://youtu.be/dQw4w9WgXcQ'))
    expect(String(url).startsWith('https://www.youtube.com/oembed?')).toBe(true)
    expect(init).toMatchObject({ redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer' })
    fetcher.mockResolvedValue(reply({ title: 'Flickermood by Forss', author_name: 'Forss' }))
    await music.lookupLink('https://soundcloud.com/forss/flickermood')
    expect(String(fetcher.mock.calls[1][0]).startsWith('https://soundcloud.com/oembed?')).toBe(true)
  })

  it('never contacts anything for other links', async () => {
    await expect(music.lookupLink('https://example.com/song')).resolves.toBeNull()
    await expect(music.lookupLink('http://youtu.be/dQw4w9WgXcQ')).resolves.toBeNull()
    await expect(music.lookupLink(42)).resolves.toBeNull()
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('gives nothing when offline, refused, malformed or too large', async () => {
    const link = 'https://youtu.be/dQw4w9WgXcQ'
    fetcher.mockRejectedValueOnce(new TypeError('fetch failed'))
    await expect(music.lookupLink(link)).resolves.toBeNull()
    fetcher.mockResolvedValueOnce(reply('nope', { status: 404 }))
    await expect(music.lookupLink(link)).resolves.toBeNull()
    fetcher.mockResolvedValueOnce(reply('<html>'))
    await expect(music.lookupLink(link)).resolves.toBeNull()
    fetcher.mockResolvedValueOnce(reply({ title: 'x'.repeat(300_000) }))
    await expect(music.lookupLink(link)).resolves.toBeNull()
    fetcher.mockResolvedValueOnce(reply({ title: 42 }))
    await expect(music.lookupLink(link)).resolves.toBeNull()
  })

  it('trims long titles and ignores a missing artist', async () => {
    fetcher.mockResolvedValue(reply({ title: `  ${'t'.repeat(250)}  `, author_name: 5 }))
    const found = await music.lookupLink('https://youtu.be/dQw4w9WgXcQ')
    expect(found?.title).toHaveLength(200)
    expect(found?.artist).toBe('')
  })

  it('names the site for the offline fallback', () => {
    expect(siteName('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('youtube.com')
    expect(siteName('https://soundcloud.com/a/b')).toBe('soundcloud.com')
  })
})

describe('playlists', () => {
  async function three() {
    const ids: string[] = []
    for (const name of ['One', 'Two', 'Three']) {
      chosen = [join(folder, `${name}.mp3`)]
      writeFileSync(chosen[0], '0')
      ids.push((await music.addFiles()).tracks.at(-1)!.id)
    }
    const list = music.createPlaylist('Calm').playlists[0].id
    return { ids, list }
  }

  it('renames, and refuses empty names and unknown lists', async () => {
    const { list } = await three()
    expect(music.renamePlaylist(list, '  Storms ').playlists[0].name).toBe('Storms')
    expect(() => music.renamePlaylist(list, ' ')).toThrow(ValidationError)
    expect(() => music.renamePlaylist('nope', 'x')).toThrow()
  })

  it('keeps the order it was given and puts new tracks last', async () => {
    const { ids, list } = await three()
    for (const id of [ids[2], ids[0], ids[1]]) music.setInPlaylist(list, id, true)
    expect(music.library().playlists[0].trackIds).toEqual([ids[2], ids[0], ids[1]])
    music.reorderPlaylist(list, [ids[1], ids[2], ids[0]])
    expect(music.library().playlists[0].trackIds).toEqual([ids[1], ids[2], ids[0]])
    music.setInPlaylist(list, ids[2], false)
    music.setInPlaylist(list, ids[2], true)
    expect(music.library().playlists[0].trackIds).toEqual([ids[1], ids[0], ids[2]])
  })

  it('orders each playlist on its own', async () => {
    const { ids, list } = await three()
    const other = music.createPlaylist('Other').playlists[1].id
    for (const id of ids) music.setInPlaylist(list, id, true)
    for (const id of [...ids].reverse()) music.setInPlaylist(other, id, true)
    music.reorderPlaylist(list, [ids[1], ids[0], ids[2]])
    const [first, second] = music.library().playlists
    expect(first.trackIds).toEqual([ids[1], ids[0], ids[2]])
    expect(second.trackIds).toEqual([ids[2], ids[1], ids[0]])
  })

  it('refuses an order that adds, drops or repeats tracks', async () => {
    const { ids, list } = await three()
    music.setInPlaylist(list, ids[0], true)
    music.setInPlaylist(list, ids[1], true)
    for (const bad of [[ids[0]], [ids[0], ids[0]], [ids[0], ids[2]], [ids[0], ids[1], ids[2]], 'x', [1, 2]]) {
      expect(() => music.reorderPlaylist(list, bad), JSON.stringify(bad)).toThrow(ValidationError)
    }
    expect(music.library().playlists[0].trackIds).toEqual([ids[0], ids[1]])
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
