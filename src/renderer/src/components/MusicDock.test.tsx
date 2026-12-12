import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { I18nextProvider } from 'react-i18next'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { applyLanguage, i18n } from '../i18n'
import en from '../i18n/en.json'
import { setApi } from '../api'
import { fakeApi } from '../testApi'
import { useMusicPanel } from '../state/musicPanel'
import { MusicDock } from './MusicDock'

const m = en.music
const fill = (text: string, name: string) => text.replace('{{name}}', name)
let api: ReturnType<typeof fakeApi>

beforeEach(() => {
  useMusicPanel.setState({ open: false, playing: false })
  api = fakeApi()
  applyLanguage('en')
})

async function open() {
  const user = userEvent.setup()
  setApi(api)
  render(
    <I18nextProvider i18n={i18n}>
      <MusicDock />
    </I18nextProvider>
  )
  useMusicPanel.getState().toggle()
  await screen.findByRole('complementary', { name: m.title })
  return user
}

describe('the music dock', () => {
  it('keeps the play icon on the same side whatever language a title is in', async () => {
    const user = await open()
    await user.click(await screen.findByRole('button', { name: m.addFiles }))
    const play = await screen.findByRole('button', { name: fill(m.play, 'Rain') })
    expect(play).not.toHaveAttribute('dir')
    expect(within(play).getByText('Rain')).toHaveAttribute('dir', 'auto')
  })

  it('plays an added file, keeps playing when closed and stops', async () => {
    const user = await open()
    await user.click(await screen.findByRole('button', { name: m.addFiles }))
    await user.click(await screen.findByRole('button', { name: fill(m.play, 'Rain') }))
    expect(screen.getByLabelText('Rain', { selector: 'audio' })).toHaveAttribute(
      'src',
      'twmusic://track/track-1'
    )
    await act(async () => useMusicPanel.getState().close())
    expect(screen.getByLabelText('Rain', { selector: 'audio' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: m.mini })).toBeVisible()
    await user.click(screen.getByRole('button', { name: m.open }))
    await user.click(screen.getAllByRole('button', { name: m.stop })[0])
    expect(screen.queryByLabelText('Rain', { selector: 'audio' })).not.toBeInTheDocument()
  })

  it('shows an embedded player for a link and puts tracks in playlists', async () => {
    const user = await open()
    await user.type(
      screen.getByRole('textbox', { name: m.link }),
      'https://youtu.be/dQw4w9WgXcQ{Enter}'
    )
    await user.click(
      await screen.findByRole('button', { name: fill(m.play, 'youtu.be') })
    )
    expect(screen.getByTitle('youtu.be', {})).toBeInTheDocument()
    expect(screen.getAllByText('youtu.be').length).toBeGreaterThan(0)
    expect(document.querySelector('iframe')).toHaveAttribute(
      'src',
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'
    )
    await user.type(screen.getByRole('textbox', { name: m.newPlaylist }), 'Calm{Enter}')
    await user.selectOptions(
      await screen.findByRole('combobox', {
        name: fill(m.addTo, 'youtu.be')
      }),
      'Calm'
    )
    await waitFor(async () =>
      expect((await api.music.library()).playlists[0].trackIds).toHaveLength(1)
    )
  })

  it('moves between tracks, shuffles and repeats', async () => {
    const user = await open()
    await user.click(await screen.findByRole('button', { name: m.addFiles }))
    await user.click(await screen.findByRole('button', { name: fill(m.play, 'Rain') }))
    expect(screen.getByRole('button', { name: m.shuffle })).toHaveAttribute('aria-pressed', 'false')
    await user.click(screen.getByRole('button', { name: m.shuffle }))
    expect(screen.getByRole('button', { name: m.shuffle })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: m.repeat.replace('{{mode}}', m.repeatMode.off) }))
    expect(screen.getByRole('button', { name: m.repeat.replace('{{mode}}', m.repeatMode.all) })).toBeVisible()
    expect(screen.getByRole('slider', { name: m.volume })).toBeVisible()
    expect(screen.getByRole('slider', { name: m.seek })).toBeVisible()
    await user.click(screen.getByRole('button', { name: m.next }))
    expect(screen.getByLabelText('Rain', { selector: 'audio' })).toBeInTheDocument()
  })
})

const RICK = 'https://youtu.be/dQw4w9WgXcQ'

async function addFiles(user: Awaited<ReturnType<typeof open>>, times = 1) {
  for (let count = 0; count < times; count += 1) {
    await user.click(await screen.findByRole('button', { name: m.addFiles }))
  }
}

describe('link titles', () => {
  it('prefills the title and artist from the lookup, lets them be changed, and saves them', async () => {
    api.music.lookupLink.mockResolvedValue({ title: 'Never Gonna', artist: 'Rick' })
    const user = await open()
    await user.click(screen.getByRole('textbox', { name: m.link }))
    await user.paste(RICK)
    expect(await screen.findByDisplayValue('Never Gonna')).toBeVisible()
    expect(screen.getByRole('textbox', { name: m.artist })).toHaveValue('Rick')
    expect(api.music.lookupLink).toHaveBeenCalledTimes(1)
    expect(api.music.lookupLink).toHaveBeenCalledWith(RICK)
    await user.clear(screen.getByRole('textbox', { name: m.titleField }))
    await user.type(screen.getByRole('textbox', { name: m.titleField }), 'My pick')
    await user.click(screen.getByRole('button', { name: m.addLink }))
    expect(api.music.addLink).toHaveBeenCalledWith(RICK, 'My pick', 'Rick')
    expect(await screen.findByRole('button', { name: fill(m.play, 'My pick') })).toBeVisible()
    expect(screen.getByRole('textbox', { name: m.link })).toHaveValue('')
    expect(screen.queryByRole('textbox', { name: m.titleField })).not.toBeInTheDocument()
  })

  it('does not overwrite a title the writer already typed when the lookup answers late', async () => {
    let answer: (found: { title: string; artist: string }) => void = () => {}
    api.music.lookupLink.mockImplementation(() => new Promise((resolve) => (answer = resolve)))
    const user = await open()
    await user.click(screen.getByRole('textbox', { name: m.link }))
    await user.paste(RICK)
    const title = await screen.findByRole('textbox', { name: m.titleField })
    expect(title).toHaveValue('youtu.be')
    await user.clear(title)
    await user.type(title, 'Mine')
    await act(async () => answer({ title: 'Theirs', artist: 'Rick' }))
    expect(title).toHaveValue('Mine')
    expect(screen.getByRole('textbox', { name: m.artist })).toHaveValue('Rick')
  })

  it('falls back to the site name offline and asks nothing from the network', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const user = await open()
    await user.click(screen.getByRole('textbox', { name: m.link }))
    await user.paste(RICK)
    expect(await screen.findByRole('textbox', { name: m.titleField })).toHaveValue('youtu.be')
    expect(api.music.lookupLink).not.toHaveBeenCalled()
    vi.restoreAllMocks()
  })

  it('keeps the site name when the lookup finds nothing, and ignores other links', async () => {
    const user = await open()
    await user.click(screen.getByRole('textbox', { name: m.link }))
    await user.paste('https://example.com/song')
    expect(screen.queryByRole('textbox', { name: m.titleField })).not.toBeInTheDocument()
    expect(api.music.lookupLink).not.toHaveBeenCalled()
    await user.clear(screen.getByRole('textbox', { name: m.link }))
    await user.paste(RICK)
    expect(await screen.findByRole('textbox', { name: m.titleField })).toHaveValue('youtu.be')
    expect(api.music.lookupLink).toHaveBeenCalledTimes(1)
  })

  it('looks a link up once, not on every key', async () => {
    const user = await open()
    const box = screen.getByRole('textbox', { name: m.link })
    await user.type(box, RICK)
    await user.tab()
    await user.click(box)
    await user.tab()
    expect(api.music.lookupLink).toHaveBeenCalledTimes(1)
  })
})

describe('track details', () => {
  it('edits the title and artist of a track', async () => {
    const user = await open()
    await addFiles(user)
    await user.click(await screen.findByRole('button', { name: fill(m.edit, 'Rain') }))
    await user.type(screen.getByRole('textbox', { name: m.artist }), 'The Gutters')
    await user.click(screen.getByRole('button', { name: m.save }))
    expect(api.music.editTrack).toHaveBeenCalledWith('track-1', 'Rain', 'The Gutters')
    expect(await screen.findByText('The Gutters')).toBeVisible()
  })

  it('returns focus to the edit button after saving and after cancelling', async () => {
    const user = await open()
    await addFiles(user)
    const edit = () => screen.getByRole('button', { name: fill(m.edit, 'Rain') })
    await user.click(edit())
    await user.click(screen.getByRole('button', { name: m.save }))
    await waitFor(() => expect(edit()).toHaveFocus())
    await user.click(edit())
    await user.click(screen.getByRole('button', { name: m.cancel }))
    await waitFor(() => expect(edit()).toHaveFocus())
  })

  it('cancels an edit with Escape without closing the player', async () => {
    const user = await open()
    await addFiles(user)
    await user.click(await screen.findByRole('button', { name: fill(m.edit, 'Rain') }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('button', { name: m.save })).not.toBeInTheDocument()
    expect(screen.getByRole('complementary', { name: m.title })).toHaveAttribute('data-open', 'true')
  })

  it('saves the length once the audio reports it, and shows it', async () => {
    const user = await open()
    await addFiles(user)
    await user.click(await screen.findByRole('button', { name: fill(m.play, 'Rain') }))
    const audio = screen.getByLabelText('Rain', { selector: 'audio' }) as HTMLAudioElement
    Object.defineProperty(audio, 'duration', { value: 183.4, configurable: true })
    await act(async () => audio.dispatchEvent(new Event('loadedmetadata')))
    expect(api.music.setDuration).toHaveBeenCalledWith('track-1', 183.4)
    const tracks = screen.getByRole('region', { name: m.tracks })
    expect(await within(tracks).findByText('3:03')).toBeVisible()
    await act(async () => audio.dispatchEvent(new Event('loadedmetadata')))
    expect(api.music.setDuration).toHaveBeenCalledTimes(1)
  })

  it('ignores a length that is not a number', async () => {
    const user = await open()
    await addFiles(user)
    await user.click(await screen.findByRole('button', { name: fill(m.play, 'Rain') }))
    const audio = screen.getByLabelText('Rain', { selector: 'audio' }) as HTMLAudioElement
    Object.defineProperty(audio, 'duration', { value: Infinity, configurable: true })
    await act(async () => audio.dispatchEvent(new Event('loadedmetadata')))
    expect(api.music.setDuration).not.toHaveBeenCalled()
  })
})

describe('playlists', () => {
  async function playlist(user: Awaited<ReturnType<typeof open>>) {
    await addFiles(user, 3)
    await user.type(screen.getByRole('textbox', { name: m.newPlaylist }), 'Calm{Enter}')
    for (const name of ['Rain', 'Rain 2', 'Rain 3']) {
      await user.selectOptions(await screen.findByRole('combobox', { name: fill(m.addTo, name) }), 'Calm')
    }
    await user.selectOptions(await screen.findByRole('combobox', { name: m.playlist }), 'Calm')
  }

  const order = () => screen.getAllByRole('listitem').map((item) => within(item).getByRole('button', { name: /^Play / }).textContent)

  it('renames the open playlist', async () => {
    const user = await open()
    await playlist(user)
    await user.click(screen.getByRole('button', { name: m.renamePlaylist }))
    const box = screen.getByRole('textbox', { name: m.playlistName })
    expect(box).toHaveValue('Calm')
    await user.clear(box)
    await user.type(box, 'Storms{Enter}')
    expect(api.music.renamePlaylist).toHaveBeenCalledWith('list-1', 'Storms')
    expect(await screen.findByRole('option', { name: 'Storms' })).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: m.playlistName })).not.toBeInTheDocument()
  })

  it('returns focus to the rename button after renaming or cancelling', async () => {
    const user = await open()
    await playlist(user)
    await user.click(screen.getByRole('button', { name: m.renamePlaylist }))
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.getByRole('button', { name: m.renamePlaylist })).toHaveFocus())
    await user.click(screen.getByRole('button', { name: m.renamePlaylist }))
    await user.type(screen.getByRole('textbox', { name: m.playlistName }), 'x{Enter}')
    await waitFor(() => expect(screen.getByRole('button', { name: m.renamePlaylist })).toHaveFocus())
  })

  it('does not grab focus later when a move failed', async () => {
    const user = await open()
    await playlist(user)
    api.music.reorderPlaylist.mockRejectedValueOnce(new Error('internal'))
    await user.click(screen.getByRole('button', { name: fill(m.moveDown, 'Rain') }))
    await screen.findByRole('alert')
    await user.click(screen.getByRole('button', { name: m.addFiles }))
    await waitFor(() => expect(api.music.addFiles).toHaveBeenCalledTimes(4))
    await act(async () => {})
    expect(screen.getByRole('button', { name: fill(m.moveDown, 'Rain') })).not.toHaveFocus()
  })

  it('moves tracks with the buttons and keeps focus on the moved track', async () => {
    const user = await open()
    await playlist(user)
    await user.click(screen.getByRole('button', { name: fill(m.moveDown, 'Rain') }))
    expect(api.music.reorderPlaylist).toHaveBeenLastCalledWith('list-1', ['track-2', 'track-1', 'track-3'])
    await waitFor(() => expect(screen.getAllByRole('listitem')[1]).toContainElement(document.activeElement as HTMLElement))
    expect(screen.getAllByRole('button', { name: fill(m.moveUp, 'Rain') })[0]).toBeEnabled()
  })

  it('moves a track with Alt and the arrow keys', async () => {
    const user = await open()
    await playlist(user)
    const rows = screen.getAllByRole('button', { name: fill(m.play, 'Rain') })
    rows[0].focus()
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}')
    expect(api.music.reorderPlaylist).toHaveBeenLastCalledWith('list-1', ['track-2', 'track-1', 'track-3'])
    await waitFor(() => expect(screen.getByRole('button', { name: fill(m.play, 'Rain') })).toHaveFocus())
    await user.keyboard('{Alt>}{ArrowUp}{/Alt}')
    expect(api.music.reorderPlaylist).toHaveBeenLastCalledWith('list-1', ['track-1', 'track-2', 'track-3'])
  })

  it('moves a track by dragging it', async () => {
    const user = await open()
    await playlist(user)
    const items = screen.getAllByRole('listitem')
    const data = { setData: vi.fn(), effectAllowed: '', dropEffect: '' }
    fireEvent.dragStart(items[0], { dataTransfer: data })
    fireEvent.dragOver(items[2], { dataTransfer: data })
    fireEvent.drop(items[2], { dataTransfer: data })
    await waitFor(() =>
      expect(api.music.reorderPlaylist).toHaveBeenLastCalledWith('list-1', ['track-2', 'track-3', 'track-1'])
    )
    expect(order().length).toBe(3)
  })

  it('offers no moving on the all tracks list', async () => {
    const user = await open()
    await addFiles(user)
    expect(screen.queryByRole('button', { name: fill(m.moveDown, 'Rain') })).not.toBeInTheDocument()
  })
})
