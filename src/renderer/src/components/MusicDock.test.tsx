import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { I18nextProvider } from 'react-i18next'
import { beforeEach, describe, expect, it } from 'vitest'
import { applyLanguage, i18n } from '../i18n'
import en from '../i18n/en.json'
import { setApi } from '../api'
import { fakeApi } from '../testApi'
import { MusicDock } from './MusicDock'

const m = en.music
const fill = (text: string, name: string) => text.replace('{{name}}', name)
let api: ReturnType<typeof fakeApi>

beforeEach(() => {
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
  await user.click(screen.getByRole('button', { name: m.title }))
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
    await user.click(screen.getByRole('button', { name: m.title }))
    expect(screen.getByLabelText('Rain', { selector: 'audio' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: m.stop }))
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
})
