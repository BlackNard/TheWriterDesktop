import {
  embedUrl,
  MUSIC_LIMITS,
  MUSIC_SCHEME,
  siteName,
  type MusicLibrary,
  type Track
} from '@shared/music'
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { getApi } from '../api'
import { errorKey } from '../errors'
import { useMusicPanel } from '../state/musicPanel'
import { Button } from './Button'
import { Icon } from './Icon'

type Repeat = 'off' | 'all' | 'one'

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

function clock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const whole = Math.floor(seconds)
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

export function MusicDock() {
  const { t } = useTranslation()
  const open = useMusicPanel((state) => state.open)
  const close = useMusicPanel((state) => state.close)
  const toggle = useMusicPanel((state) => state.toggle)
  const reportPlaying = useMusicPanel((state) => state.setPlaying)
  const [library, setLibrary] = useState<MusicLibrary | null>(null)
  const [current, setCurrent] = useState<Track | null>(null)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [length, setLength] = useState(0)
  const [volume, setVolume] = useState(0.8)
  const [shuffle, setShuffle] = useState(false)
  const [repeat, setRepeat] = useState<Repeat>('off')
  const [listId, setListId] = useState('')
  const [link, setLink] = useState('')
  const [name, setName] = useState('')
  const [failure, setFailure] = useState<string | null>(null)
  const [prepared, setPrepared] = useState('')
  const [linkTitle, setLinkTitle] = useState('')
  const [linkArtist, setLinkArtist] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editArtist, setEditArtist] = useState('')
  const [renaming, setRenaming] = useState(false)
  const [renameText, setRenameText] = useState('')
  const [dragging, setDragging] = useState<string | null>(null)
  const audio = useRef<HTMLAudioElement>(null)
  const preparedRef = useRef('')
  const touched = useRef({ title: false, artist: false })
  const refocus = useRef<string[]>([])
  const body = useRef<HTMLDivElement>(null)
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

  useEffect(() => {
    if (open && !library) void change(() => getApi().music.library())
  }, [open, library])

  useEffect(() => {
    if (audio.current) audio.current.volume = volume
  }, [volume, current])

  useEffect(() => {
    reportPlaying(current !== null && (current.url ? true : playing))
    return () => reportPlaying(false)
  }, [current, playing, reportPlaying])

  useEffect(() => {
    const candidates = refocus.current
    if (candidates.length === 0) return
    refocus.current = []
    for (const key of candidates) {
      const target = body.current?.querySelector<HTMLButtonElement>(`[data-focus="${key}"]`)
      if (target && !target.disabled) {
        target.focus()
        return
      }
    }
  }, [library, editing, renaming])

  const list = library?.playlists.find((candidate) => candidate.id === listId)
  const shown = list
    ? list.trackIds
        .map((id) => library?.tracks.find((track) => track.id === id))
        .filter((track): track is Track => track !== undefined)
    : (library?.tracks ?? [])
  const frame = current?.url ? embedUrl(current.url) : null
  const label = (track: Track) => (track.url && track.title === track.url ? siteName(track.url) : track.title)
  const showDetails = prepared !== '' && link.trim() === prepared

  function prepare(value: string) {
    const text = value.trim()
    if (!embedUrl(text) || text === preparedRef.current) return
    preparedRef.current = text
    touched.current = { title: false, artist: false }
    setPrepared(text)
    setLinkTitle(siteName(text))
    setLinkArtist('')
    if (!online) return
    getApi()
      .music.lookupLink(text)
      .then(
        (found) => {
          if (!found || preparedRef.current !== text) return
          if (!touched.current.title) setLinkTitle(found.title)
          if (!touched.current.artist) setLinkArtist(found.artist)
        },
        () => undefined
      )
  }

  function reorder(from: number, to: number, focus: string[]) {
    if (!list || from === to || to < 0 || to >= shown.length) return
    const ids = shown.map((track) => track.id)
    const [moved] = ids.splice(from, 1)
    ids.splice(to, 0, moved)
    refocus.current = focus
    void change(() => getApi().music.reorderPlaylist(list.id, ids)).then((moved) => {
      if (!moved) refocus.current = []
    })
  }

  function move(index: number, delta: -1 | 1, focus: string[]) {
    reorder(index, index + delta, focus)
  }

  function arrowMove(event: KeyboardEvent, index: number, id: string) {
    if (!list || !event.altKey) return
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
    event.preventDefault()
    move(index, event.key === 'ArrowUp' ? -1 : 1, [`${id}:play`])
  }

  function stopEscape(event: KeyboardEvent, cancel: () => void) {
    if (event.key !== 'Escape') return
    event.stopPropagation()
    cancel()
  }

  function startEdit(track: Track) {
    setEditing(track.id)
    setEditTitle(track.title)
    setEditArtist(track.artist)
  }

  function saveEdit(event: FormEvent, track: Track) {
    event.preventDefault()
    if (!editTitle.trim()) return
    void change(() => getApi().music.editTrack(track.id, editTitle, editArtist)).then((saved) => {
      if (saved) closeEdit(track.id)
    })
  }

  function closeEdit(id: string) {
    refocus.current = [`${id}:edit`]
    setEditing(null)
  }

  function closeRename() {
    refocus.current = ['rename']
    setRenaming(false)
  }

  function saveRename(event: FormEvent) {
    event.preventDefault()
    if (!list || !renameText.trim()) return
    void change(() => getApi().music.renamePlaylist(list.id, renameText)).then((saved) => {
      if (saved) closeRename()
    })
  }

  function play(track: Track | null) {
    if (track && track.id === current?.id && !track.url) {
      toggleAudio()
      return
    }
    setCurrent(track)
    setTime(0)
    setLength(0)
    setPlaying(false)
  }

  function step(direction: 1 | -1, auto = false) {
    if (shown.length === 0) return
    const at = shown.findIndex((track) => track.id === current?.id)
    if (auto && repeat === 'one' && at >= 0) {
      if (audio.current) {
        audio.current.currentTime = 0
        void audio.current.play()
      }
      return
    }
    let next = at
    if (shuffle && shown.length > 1) {
      do next = Math.floor(Math.random() * shown.length)
      while (next === at)
    } else {
      next = at + direction
      if (next >= shown.length || next < 0) {
        if (auto && repeat === 'off') {
          play(null)
          return
        }
        next = (next + shown.length) % shown.length
      }
    }
    play(shown[next])
  }

  function toggleAudio() {
    const element = audio.current
    if (!element) return
    if (element.paused) void element.play()
    else element.pause()
  }

  function addLink(event: FormEvent) {
    event.preventDefault()
    if (!link.trim()) return
    const details = showDetails
    void change(() =>
      getApi().music.addLink(link.trim(), details ? linkTitle : undefined, details ? linkArtist : undefined)
    ).then((added) => {
      if (!added) return
      setLink('')
      setPrepared('')
      preparedRef.current = ''
    })
  }

  function addPlaylist(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) return
    void change(() => getApi().music.createPlaylist(name)).then((added) => {
      if (added) setName('')
    })
  }

  const isFile = current !== null && !current.url

  return (
    <>
      {isFile && (
        <audio
          key={current.id}
          ref={audio}
          autoPlay
          aria-label={current.title}
          src={`${MUSIC_SCHEME}://track/${current.id}`}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
          onLoadedMetadata={(event) => {
            const seconds = event.currentTarget.duration
            setLength(seconds)
            event.currentTarget.volume = volume
            const known = library?.tracks.find((track) => track.id === current.id)
            if (
              known &&
              Number.isFinite(seconds) &&
              seconds > 0 &&
              (known.duration === null || Math.abs(known.duration - seconds) > 1)
            ) {
              void change(() => getApi().music.setDuration(known.id, seconds))
            }
          }}
          onError={() => setPlaying(false)}
          onEnded={() => step(1, true)}
        />
      )}
      <aside
        className="music-dock web-scope"
        aria-label={t('music.title')}
        data-open={open}
        aria-hidden={!open}
        inert={!open}
        onKeyDown={(event) => {
          if (event.key === 'Escape') close()
        }}
      >
        <header className="mp-head">
          <h2>
            <Icon name="music" size={18} />
            {t('music.title')}
          </h2>
          <Button variant="ghost" icon aria-label={t('music.close')} onClick={close}>
            <Icon name="x" size={16} />
          </Button>
        </header>
        <div className="mp-body" ref={body}>
          {failure && (
            <p className="mp-error" role="alert">
              {t('music.failed')} {t(failure)}
            </p>
          )}
          <section className="mp-now" aria-label={t('music.nowPlaying')}>
            <div className="mp-art" aria-hidden="true">
              <Icon name="music" size={30} />
            </div>
            <div className="mp-meta">
              <bdi className="mp-title">{current ? label(current) : t('music.nothing')}</bdi>
              <span className="muted">
                {current ? t(current.url ? 'music.fromLink' : 'music.fromFile') : t('music.pickOne')}
              </span>
            </div>
            {frame &&
              (online ? (
                <iframe
                  key={current!.id}
                  className="music-frame"
                  title={current!.title}
                  src={frame}
                  sandbox="allow-scripts allow-same-origin allow-presentation"
                  allow="autoplay; encrypted-media"
                />
              ) : (
                <p className="mp-error" role="alert">
                  {t('music.offline')}
                </p>
              ))}
            {isFile && (
              <div className="mp-progress">
                <span dir="ltr">{clock(time)}</span>
                <input
                  type="range"
                  aria-label={t('music.seek')}
                  min={0}
                  max={Math.max(length, 1)}
                  step={0.5}
                  value={Math.min(time, Math.max(length, 1))}
                  onChange={(event) => {
                    if (audio.current) audio.current.currentTime = Number(event.target.value)
                    setTime(Number(event.target.value))
                  }}
                />
                <span dir="ltr">{clock(length)}</span>
              </div>
            )}
            <div className="mp-controls" dir="ltr">
              <Button
                variant="ghost"
                icon
                size="sm"
                aria-label={t('music.shuffle')}
                aria-pressed={shuffle}
                className={shuffle ? 'on' : ''}
                onClick={() => setShuffle(!shuffle)}
              >
                <Icon name="shuffle" size={15} />
              </Button>
              <Button
                variant="ghost"
                icon
                aria-label={t('music.previous')}
                disabled={shown.length === 0}
                onClick={() => step(-1)}
              >
                <Icon name="skip-back" size={18} />
              </Button>
              <Button
                variant="primary"
                icon
                aria-label={t(playing ? 'music.pause' : 'music.playPause')}
                disabled={!isFile}
                onClick={toggleAudio}
              >
                <Icon name={playing ? 'pause' : 'play'} size={18} />
              </Button>
              <Button
                variant="ghost"
                icon
                aria-label={t('music.next')}
                disabled={shown.length === 0}
                onClick={() => step(1)}
              >
                <Icon name="skip-forward" size={18} />
              </Button>
              <Button
                variant="ghost"
                icon
                size="sm"
                aria-label={t('music.repeat', { mode: t(`music.repeatMode.${repeat}`) })}
                className={repeat === 'off' ? '' : 'on'}
                onClick={() => setRepeat(repeat === 'off' ? 'all' : repeat === 'all' ? 'one' : 'off')}
              >
                <Icon name={repeat === 'one' ? 'repeat-one' : 'repeat'} size={15} />
              </Button>
            </div>
            <div className="mp-volume">
              <Icon name={volume === 0 ? 'volume-off' : 'volume'} size={16} />
              <input
                type="range"
                aria-label={t('music.volume')}
                min={0}
                max={1}
                step={0.05}
                value={volume}
                onChange={(event) => setVolume(Number(event.target.value))}
              />
              {current && (
                <Button variant="ghost" size="sm" onClick={() => play(null)}>
                  {t('music.stop')}
                </Button>
              )}
            </div>
          </section>
          <section className="mp-add" aria-label={t('music.add')}>
            <Button variant="primary" onClick={() => void change(() => getApi().music.addFiles())}>
              <Icon name="upload" size={16} />
              {t('music.addFiles')}
            </Button>
            <form className="mp-link" onSubmit={addLink}>
              <div className="mp-row">
                <input
                  type="text"
                  dir="ltr"
                  aria-label={t('music.link')}
                  placeholder={t('music.link')}
                  maxLength={MUSIC_LIMITS.url}
                  value={link}
                  onChange={(event) => setLink(event.target.value)}
                  onPaste={(event) => prepare(event.clipboardData.getData('text'))}
                  onBlur={() => prepare(link)}
                />
                <Button type="submit">{t('music.addLink')}</Button>
              </div>
              {showDetails && (
                <div className="mp-details">
                  <input
                    type="text"
                    dir="auto"
                    aria-label={t('music.titleField')}
                    placeholder={t('music.titleField')}
                    maxLength={MUSIC_LIMITS.title}
                    value={linkTitle}
                    onChange={(event) => {
                      touched.current.title = true
                      setLinkTitle(event.target.value)
                    }}
                  />
                  <input
                    type="text"
                    dir="auto"
                    aria-label={t('music.artist')}
                    placeholder={t('music.artist')}
                    maxLength={MUSIC_LIMITS.artist}
                    value={linkArtist}
                    onChange={(event) => {
                      touched.current.artist = true
                      setLinkArtist(event.target.value)
                    }}
                  />
                </div>
              )}
            </form>
          </section>
          <section className="mp-lists" aria-label={t('music.playlist')}>
            <div className="mp-row">
              <select
                aria-label={t('music.playlist')}
                value={listId}
                onChange={(event) => {
                  setListId(event.target.value)
                  setRenaming(false)
                  setEditing(null)
                }}
              >
                <option value="">{t('music.allTracks')}</option>
                {library?.playlists.map((playlist) => (
                  <option key={playlist.id} value={playlist.id}>
                    {playlist.name}
                  </option>
                ))}
              </select>
              {list && (
                <Button
                  variant="ghost"
                  icon
                  size="sm"
                  data-focus="rename"
                  aria-label={t('music.renamePlaylist')}
                  title={t('music.renamePlaylist')}
                  onClick={() => {
                    setRenameText(list.name)
                    setRenaming(true)
                  }}
                >
                  <Icon name="pencil" size={14} />
                </Button>
              )}
              {list && (
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    setListId('')
                    void change(() => getApi().music.removePlaylist(list.id))
                  }}
                >
                  <Icon name="trash-2" size={14} />
                  {t('music.removePlaylist')}
                </Button>
              )}
            </div>
            {list && renaming && (
              <form
                className="mp-row"
                onSubmit={saveRename}
                onKeyDown={(event) => stopEscape(event, closeRename)}
              >
                <input
                  type="text"
                  dir="auto"
                  autoFocus
                  aria-label={t('music.playlistName')}
                  maxLength={MUSIC_LIMITS.name}
                  value={renameText}
                  onChange={(event) => setRenameText(event.target.value)}
                />
                <Button type="submit">{t('music.save')}</Button>
                <Button type="button" variant="ghost" onClick={closeRename}>
                  {t('music.cancel')}
                </Button>
              </form>
            )}
            <form className="mp-row" onSubmit={addPlaylist}>
              <input
                type="text"
                dir="auto"
                aria-label={t('music.newPlaylist')}
                placeholder={t('music.newPlaylist')}
                maxLength={MUSIC_LIMITS.name}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
              <Button type="submit">
                <Icon name="plus" size={15} />
                {t('music.create')}
              </Button>
            </form>
          </section>
          <section className="mp-tracks" aria-label={t('music.tracks')}>
            <h3>{t('music.tracks')}</h3>
            {shown.length === 0 && <p className="muted">{t('music.none')}</p>}
            <ul>
              {shown.map((track, index) => {
                const labels = { name: track.title }
                const active = current?.id === track.id
                if (editing === track.id) {
                  return (
                    <li key={track.id} className="mp-track editing">
                      <form
                        className="mp-edit"
                        onSubmit={(event) => saveEdit(event, track)}
                        onKeyDown={(event) => stopEscape(event, () => closeEdit(track.id))}
                      >
                        <input
                          type="text"
                          dir="auto"
                          autoFocus
                          aria-label={t('music.titleField')}
                          maxLength={MUSIC_LIMITS.title}
                          value={editTitle}
                          onChange={(event) => setEditTitle(event.target.value)}
                        />
                        <input
                          type="text"
                          dir="auto"
                          aria-label={t('music.artist')}
                          placeholder={t('music.artist')}
                          maxLength={MUSIC_LIMITS.artist}
                          value={editArtist}
                          onChange={(event) => setEditArtist(event.target.value)}
                        />
                        <div className="mp-row">
                          <Button type="submit" size="sm">
                            {t('music.save')}
                          </Button>
                          <Button type="button" variant="ghost" size="sm" onClick={() => closeEdit(track.id)}>
                            {t('music.cancel')}
                          </Button>
                        </div>
                      </form>
                    </li>
                  )
                }
                return (
                  <li
                    key={track.id}
                    className={`mp-track${active ? ' active' : ''}${dragging === track.id ? ' dragging' : ''}`}
                    draggable={list !== undefined}
                    onDragStart={(event) => {
                      if (!list) return
                      setDragging(track.id)
                      event.dataTransfer.effectAllowed = 'move'
                      event.dataTransfer.setData('text/plain', track.id)
                    }}
                    onDragOver={(event) => {
                      if (!dragging) return
                      event.preventDefault()
                      event.dataTransfer.dropEffect = 'move'
                    }}
                    onDrop={(event) => {
                      if (!dragging) return
                      event.preventDefault()
                      const from = shown.findIndex((candidate) => candidate.id === dragging)
                      setDragging(null)
                      reorder(from, index, [`${dragging}:play`])
                    }}
                    onDragEnd={() => setDragging(null)}
                  >
                    {list && <Icon name="grip-vertical" size={14} className="mp-grip" />}
                    <button
                      type="button"
                      className="mp-track-play"
                      data-focus={`${track.id}:play`}
                      aria-label={t('music.play', labels)}
                      aria-pressed={active}
                      onClick={() => play(track)}
                      onKeyDown={(event) => arrowMove(event, index, track.id)}
                    >
                      <Icon name={active && playing ? 'pause' : 'play'} size={14} />
                      <span className="mp-track-text">
                        <span className="mp-track-title" dir="auto">
                          {label(track)}
                        </span>
                        {(track.artist || track.duration !== null) && (
                          <span className="mp-track-by">
                            {track.artist && <bdi>{track.artist}</bdi>}
                            {track.artist && track.duration !== null && (
                              <span aria-hidden="true">·</span>
                            )}
                            {track.duration !== null && <span dir="ltr">{clock(track.duration)}</span>}
                          </span>
                        )}
                      </span>
                    </button>
                    {list && (
                      <>
                        <Button
                          variant="ghost"
                          icon
                          size="sm"
                          data-focus={`${track.id}:up`}
                          aria-label={t('music.moveUp', labels)}
                          title={t('music.moveUp', labels)}
                          disabled={index === 0}
                          onClick={() => move(index, -1, [`${track.id}:up`, `${track.id}:down`])}
                        >
                          <Icon name="chevron-up" size={14} />
                        </Button>
                        <Button
                          variant="ghost"
                          icon
                          size="sm"
                          data-focus={`${track.id}:down`}
                          aria-label={t('music.moveDown', labels)}
                          title={t('music.moveDown', labels)}
                          disabled={index === shown.length - 1}
                          onClick={() => move(index, 1, [`${track.id}:down`, `${track.id}:up`])}
                        >
                          <Icon name="chevron-down" size={14} />
                        </Button>
                      </>
                    )}
                    {!list && library && library.playlists.length > 0 && (
                      <select
                        aria-label={t('music.addTo', labels)}
                        value=""
                        onChange={(event) => {
                          const id = event.target.value
                          if (id) void change(() => getApi().music.setInPlaylist(id, track.id, true))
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
                    <Button
                      variant="ghost"
                      icon
                      size="sm"
                      data-focus={`${track.id}:edit`}
                      aria-label={t('music.edit', labels)}
                      title={t('music.edit', labels)}
                      onClick={() => startEdit(track)}
                    >
                      <Icon name="pencil" size={14} />
                    </Button>
                    <Button
                      variant="ghost"
                      icon
                      size="sm"
                      aria-label={t(list ? 'music.takeOut' : 'music.remove', labels)}
                      title={t(list ? 'music.takeOut' : 'music.remove', labels)}
                      onClick={() => {
                        if (list) {
                          void change(() => getApi().music.setInPlaylist(list.id, track.id, false))
                          return
                        }
                        if (current?.id === track.id) play(null)
                        void change(() => getApi().music.removeTrack(track.id))
                      }}
                    >
                      <Icon name={list ? 'x' : 'trash-2'} size={14} />
                    </Button>
                  </li>
                )
              })}
            </ul>
          </section>
        </div>
      </aside>
      {!open && current && (
        <div className="mp-mini web-scope" role="group" aria-label={t('music.mini')}>
          <bdi className="mp-mini-title">{label(current)}</bdi>
          {isFile && (
            <Button
              variant="ghost"
              icon
              size="sm"
              aria-label={t(playing ? 'music.pause' : 'music.playPause')}
              onClick={toggleAudio}
            >
              <Icon name={playing ? 'pause' : 'play'} size={15} />
            </Button>
          )}
          <Button variant="ghost" icon size="sm" aria-label={t('music.open')} onClick={toggle}>
            <Icon name="chevron-left" size={15} className="flip" />
          </Button>
          <Button variant="ghost" size="sm" onClick={() => play(null)}>
            {t('music.stop')}
          </Button>
        </div>
      )}
    </>
  )
}
