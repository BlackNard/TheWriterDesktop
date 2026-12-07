import type { WriterApi } from '@shared/ipc'
import type { MusicLibrary } from '@shared/music'
import { vi } from 'vitest'

type Api = WriterApi['music']

export function fakeMusic() {
  const state: MusicLibrary = { tracks: [], playlists: [] }
  let created = 0
  const copy = () => structuredClone(state)
  const add = (title: string, url: string | null) => {
    created += 1
    state.tracks.push({ id: `track-${created}`, title, url })
    return copy()
  }
  return {
    library: vi.fn<Api['library']>(async () => copy()),
    addFiles: vi.fn<Api['addFiles']>(async () => add('Rain', null)),
    addLink: vi.fn<Api['addLink']>(async (url) => add(url, url)),
    removeTrack: vi.fn<Api['removeTrack']>(async (id) => {
      state.tracks = state.tracks.filter((track) => track.id !== id)
      return copy()
    }),
    createPlaylist: vi.fn<Api['createPlaylist']>(async (name) => {
      state.playlists.push({ id: `list-${state.playlists.length + 1}`, name, trackIds: [] })
      return copy()
    }),
    removePlaylist: vi.fn<Api['removePlaylist']>(async (id) => {
      state.playlists = state.playlists.filter((playlist) => playlist.id !== id)
      return copy()
    }),
    setInPlaylist: vi.fn<Api['setInPlaylist']>(async (id, trackId, on) => {
      const playlist = state.playlists.find((candidate) => candidate.id === id)!
      playlist.trackIds = playlist.trackIds.filter((other) => other !== trackId)
      if (on) playlist.trackIds.push(trackId)
      return copy()
    })
  }
}
