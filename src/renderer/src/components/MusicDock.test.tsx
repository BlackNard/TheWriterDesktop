import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { I18nextProvider } from 'react-i18next'
import { beforeEach, describe, expect, it } from 'vitest'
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
      await screen.findByRole('button', { name: fill(m.play, 'https://youtu.be/dQw4w9WgXcQ') })
    )
    expect(screen.getByTitle('https://youtu.be/dQw4w9WgXcQ', {})).toBeInTheDocument()
    expect(screen.getAllByText('youtu.be').length).toBeGreaterThan(0)
    expect(document.querySelector('iframe')).toHaveAttribute(
      'src',
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'
    )
    await user.type(screen.getByRole('textbox', { name: m.newPlaylist }), 'Calm{Enter}')
    await user.selectOptions(
      await screen.findByRole('combobox', {
        name: fill(m.addTo, 'https://youtu.be/dQw4w9WgXcQ')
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
