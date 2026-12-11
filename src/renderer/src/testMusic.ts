import type { WriterApi } from '@shared/ipc'
import { siteName, type MusicLibrary } from '@shared/music'
import { vi } from 'vitest'

type Api = WriterApi['music']

export function fakeMusic() {
  const state: MusicLibrary = { tracks: [], playlists: [] }
  let created = 0
  const copy = () => structuredClone(state)
  const add = (title: string, url: string | null, artist = '') => {
    created += 1
    state.tracks.push({ id: `track-${created}`, title, artist, duration: null, url })
    return copy()
  }
  const track = (id: string) => state.tracks.find((candidate) => candidate.id === id)!
  const list = (id: string) => state.playlists.find((candidate) => candidate.id === id)!
  return {
    library: vi.fn<Api['library']>(async () => copy()),
    addFiles: vi.fn<Api['addFiles']>(async () => add(created === 0 ? 'Rain' : `Rain ${created + 1}`, null)),
    addLink: vi.fn<Api['addLink']>(async (url, title, artist) =>
      add(title?.trim() || siteName(url), url, artist ?? '')
    ),
    lookupLink: vi.fn<Api['lookupLink']>(async () => null),
    editTrack: vi.fn<Api['editTrack']>(async (id, title, artist) => {
      Object.assign(track(id), { title, artist })
      return copy()
    }),
    setDuration: vi.fn<Api['setDuration']>(async (id, seconds) => {
      track(id).duration = seconds
      return copy()
    }),
    removeTrack: vi.fn<Api['removeTrack']>(async (id) => {
      state.tracks = state.tracks.filter((candidate) => candidate.id !== id)
      return copy()
    }),
    createPlaylist: vi.fn<Api['createPlaylist']>(async (name) => {
      state.playlists.push({ id: `list-${state.playlists.length + 1}`, name, trackIds: [] })
      return copy()
    }),
    renamePlaylist: vi.fn<Api['renamePlaylist']>(async (id, name) => {
      list(id).name = name
      return copy()
    }),
    reorderPlaylist: vi.fn<Api['reorderPlaylist']>(async (id, trackIds) => {
      list(id).trackIds = [...trackIds]
      return copy()
    }),
    removePlaylist: vi.fn<Api['removePlaylist']>(async (id) => {
      state.playlists = state.playlists.filter((playlist) => playlist.id !== id)
      return copy()
    }),
    setInPlaylist: vi.fn<Api['setInPlaylist']>(async (id, trackId, on) => {
      const playlist = list(id)
      playlist.trackIds = playlist.trackIds.filter((other) => other !== trackId)
      if (on) playlist.trackIds.push(trackId)
      return copy()
    })
  }
}
