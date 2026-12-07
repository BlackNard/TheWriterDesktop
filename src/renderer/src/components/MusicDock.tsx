import { embedUrl, MUSIC_LIMITS, MUSIC_SCHEME, type MusicLibrary, type Track } from '@shared/music'
import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { getApi } from '../api'
import { errorKey } from '../errors'
import { Icon } from './Icon'

function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  return online
}

export function MusicDock() {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [library, setLibrary] = useState<MusicLibrary | null>(null)
  const [playing, setPlaying] = useState<Track | null>(null)
  const [listId, setListId] = useState('')
  const [link, setLink] = useState('')
  const [name, setName] = useState('')
  const [failure, setFailure] = useState<string | null>(null)
  const online = useOnline()

  async function change(action: () => Promise<MusicLibrary>): Promise<boolean> {
    setFailure(null)
    try {
      setLibrary(await action())
      return true
    } catch (error) {
      setFailure(errorKey(error))
      return false
    }
  }

  function toggle() {
    if (!open && !library) void change(() => getApi().music.library())
    setOpen(!open)
  }

  const list = library?.playlists.find((candidate) => candidate.id === listId)
  const shown = list
    ? (library?.tracks.filter((track) => list.trackIds.includes(track.id)) ?? [])
    : (library?.tracks ?? [])
  const frame = playing?.url ? embedUrl(playing.url) : null

  function playNext() {
    const at = shown.findIndex((track) => track.id === playing?.id)
    const next = shown.slice(at + 1).find((track) => !track.url)
    setPlaying(next ?? null)
  }

  function addLink(event: FormEvent) {
    event.preventDefault()
    if (!link.trim()) return
    void change(() => getApi().music.addLink(link)).then((added) => {
      if (added) setLink('')
    })
  }

  function addPlaylist(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) return
    void change(() => getApi().music.createPlaylist(name)).then((added) => {
      if (added) setName('')
    })
  }

  return (
    <aside className="music-dock" aria-label={t('music.title')}>
      {open && (
        <div className="music-panel">
          {failure && (
            <p className="banner error" role="alert">
              {t('music.failed')} {t(failure)}
            </p>
          )}
          <div className="plot-row">
            <button type="button" onClick={() => void change(() => getApi().music.addFiles())}>
              {t('music.addFiles')}
            </button>
            <select
              aria-label={t('music.playlist')}
              value={listId}
              onChange={(event) => setListId(event.target.value)}
            >
              <option value="">{t('music.allTracks')}</option>
              {library?.playlists.map((playlist) => (
                <option key={playlist.id} value={playlist.id}>
                  {playlist.name}
                </option>
              ))}
            </select>
            {list && (
              <button
                type="button"
                className="quiet"
                onClick={() => {
                  setListId('')
                  void change(() => getApi().music.removePlaylist(list.id))
                }}
              >
                {t('music.removePlaylist')}
              </button>
            )}
          </div>
          <form className="plot-row" onSubmit={addLink}>
            <input
              type="text"
              dir="ltr"
              aria-label={t('music.link')}
              placeholder={t('music.link')}
              maxLength={MUSIC_LIMITS.url}
              value={link}
              onChange={(event) => setLink(event.target.value)}
            />
            <button type="submit">{t('music.addLink')}</button>
          </form>
          <form className="plot-row" onSubmit={addPlaylist}>
            <input
              type="text"
              dir="auto"
              aria-label={t('music.newPlaylist')}
              placeholder={t('music.newPlaylist')}
              maxLength={MUSIC_LIMITS.name}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            <button type="submit">{t('music.create')}</button>
          </form>
          {shown.length === 0 && <p className="muted">{t('music.none')}</p>}
          <ul className="plot-list">
            {shown.map((track) => {
              const labels = { name: track.title }
              return (
                <li key={track.id} className="plot-row">
                  <button
                    type="button"
                    className="quiet plot-name"
                    dir="auto"
                    aria-label={t('music.play', labels)}
                    aria-pressed={playing?.id === track.id}
                    onClick={() => setPlaying(track)}
                  >
                    {track.title}
                  </button>
                  {!list && library && library.playlists.length > 0 && (
                    <select
                      aria-label={t('music.addTo', labels)}
                      value=""
                      onChange={(event) => {
                        const id = event.target.value
                        if (id) {
                          void change(() => getApi().music.setInPlaylist(id, track.id, true))
                        }
                      }}
                    >
                      <option value="">{t('music.addToShort')}</option>
                      {library.playlists.map((playlist) => (
                        <option key={playlist.id} value={playlist.id}>
                          {playlist.name}
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    className="quiet"
                    aria-label={t(list ? 'music.takeOut' : 'music.remove', labels)}
                    title={t(list ? 'music.takeOut' : 'music.remove', labels)}
                    onClick={() => {
                      if (list) {
                        void change(() => getApi().music.setInPlaylist(list.id, track.id, false))
                        return
                      }
                      if (playing?.id === track.id) setPlaying(null)
                      void change(() => getApi().music.removeTrack(track.id))
                    }}
                  >
                    <Icon name={list ? 'x' : 'trash-2'} size={14} />
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
      {playing && !playing.url && (
        <audio
          key={playing.id}
          controls
          autoPlay
          aria-label={playing.title}
          src={`${MUSIC_SCHEME}://track/${playing.id}`}
          onEnded={playNext}
        />
      )}
      {frame &&
        (online ? (
          <iframe
            key={playing!.id}
            className="music-frame"
            title={playing!.title}
            src={frame}
            sandbox="allow-scripts allow-same-origin allow-presentation"
            allow="autoplay; encrypted-media"
          />
        ) : (
          <p className="banner error" role="alert">
            {t('music.offline')}
          </p>
        ))}
      <div className="music-bar">
        {playing && (
          <>
            <bdi className="music-now">{playing.title}</bdi>
            <button type="button" className="quiet" onClick={() => setPlaying(null)}>
              {t('music.stop')}
            </button>
          </>
        )}
        <button type="button" aria-expanded={open} onClick={toggle}>
          {t('music.title')}
        </button>
      </div>
    </aside>
  )
}
