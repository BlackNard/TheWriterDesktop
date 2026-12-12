export const MUSIC_SCHEME = 'twmusic'

export const PLAYER_ORIGINS = ['https://www.youtube-nocookie.com', 'https://w.soundcloud.com'] as const

export const AUDIO_EXTENSIONS = ['mp3', 'm4a', 'aac', 'ogg', 'opus', 'wav', 'flac'] as const

export const MUSIC_LIMITS = {
  title: 200,
  artist: 100,
  url: 500,
  name: 100,
  tracks: 1000,
  playlists: 100
} as const

export const OEMBED_ENDPOINTS = {
  youtube: 'https://www.youtube.com/oembed',
  soundcloud: 'https://soundcloud.com/oembed'
} as const

export interface Track {
  id: string
  title: string
  artist: string
  duration: number | null
  url: string | null
}

export interface LinkDetails {
  title: string
  artist: string
}

export interface Playlist {
  id: string
  name: string
  trackIds: string[]
}

export interface MusicLibrary {
  tracks: Track[]
  playlists: Playlist[]
}

const VIDEO_ID = /^[A-Za-z0-9_-]{6,20}$/
const LIST_ID = /^[A-Za-z0-9_-]{10,60}$/

export function embedUrl(link: string): string | null {
  let url: URL
  try {
    url = new URL(link)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null
  const host = url.hostname.replace(/^(www|m|music)\./, '')
  const [player, frames] = PLAYER_ORIGINS
  if (host === 'youtube.com' || host === 'youtu.be') {
    const parts = url.pathname.split('/').filter(Boolean)
    const video =
      host === 'youtu.be'
        ? parts[0]
        : parts[0] === 'shorts' || parts[0] === 'live' || parts[0] === 'embed'
          ? parts[1]
          : url.searchParams.get('v')
    if (video && VIDEO_ID.test(video)) return `${player}/embed/${video}`
    const list = url.searchParams.get('list')
    return list && LIST_ID.test(list) ? `${player}/embed/videoseries?list=${list}` : null
  }
  if (host === 'soundcloud.com' && url.pathname.length > 1) {
    return `${frames}/player/?url=${encodeURIComponent(`https://soundcloud.com${url.pathname}`)}`
  }
  return null
}

export function oembedUrl(link: string): string | null {
  const embed = embedUrl(link)
  if (!embed) return null
  const endpoint = embed.startsWith(PLAYER_ORIGINS[0])
    ? OEMBED_ENDPOINTS.youtube
    : OEMBED_ENDPOINTS.soundcloud
  return `${endpoint}?format=json&url=${encodeURIComponent(link)}`
}

export function siteName(link: string): string {
  try {
    return new URL(link).hostname.replace(/^(www|m|music)\./, '')
  } catch {
    return link
  }
}
